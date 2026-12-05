import * as THREE from "three";

// The environment map (the sky's light on every model), rebuilt a slice at a
// time. three's PMREMGenerator.fromScene draws the sky six times over, then
// filters it into six levels of sharpness, six faces each, all in one frame,
// into a new texture each time. A change of weather rebuilds it about twenty
// times as the clouds fade in. Each filter draw loops over hundreds of texture
// reads per pixel, so even the smallest levels take about half a millisecond
// of GPU time (an Apple GPU, measured with timer queries): one map was about
// 18 ms of GPU work against 1.2 ms for a whole frame of the scene, and on a
// phone the scene hitched three times a second for several seconds.
//
// Here the same map (same size, same filters) is built in a texture of its
// own, one filter draw per frame (the sky's faces, which are cheap, a few at
// once), about half a second for a map. The texture the models read never
// changes: it eases toward the latest complete map (two of its six levels a
// frame, in turn, by blending: twelve small draws), so the light follows the
// sky smoothly instead of stepping at each new map, and at rest it is an exact
// copy of a fresh map: the same light as before. Nothing is allocated per
// rebuild. That is for a sky that changes slowly (a weather fading in); when
// it jumps (another time, season or place: the sun moves at once), the map is
// built whole and shown on the same frame, as the first one is, so the light
// on the land never trails the sky.
//
// The filters are three's own: their draws are recorded once from the
// generator and replayed face by face. Should a three update change the
// generator's insides, this falls back to a whole rebuild per change.

/** What one frame may spend on the next map, in filter draws. */
const FRAME_BUDGET = 1;
/** A face of the sky, and a face of the mirror level (a plain copy), in filter draws. */
const SKY_FACE_COST = 1 / 3;
const COPY_FACE_COST = 1 / 6;
/** The map's face size, as fromScene makes it. */
const SIZE = 256;
/** How quickly the light the models read follows a new map: the time constant, in seconds. */
const FOLLOW = 0.3;
/** Close enough: the last step of a blend copies the map exactly. */
const SETTLED = 0.01;
/** Levels blended per frame, in turn (each blend is six small draws, one per face). */
const LEVELS_PER_FRAME = 2;

/** The parts of PMREMGenerator this relies on (three r187). */
interface GeneratorInsides {
  _setSize(size: number): void;
  _allocateTarget(): THREE.WebGLCubeRenderTarget;
  _getSourceTarget(depthBuffer?: boolean): THREE.WebGLCubeRenderTarget;
  _applyPMREM(target: THREE.WebGLCubeRenderTarget): void;
  _renderCube(target: THREE.WebGLCubeRenderTarget, lod: number, material: THREE.ShaderMaterial): void;
}

function insidesOf(generator: THREE.PMREMGenerator): GeneratorInsides | null {
  const g = generator as unknown as Partial<GeneratorInsides>;
  const names = ["_setSize", "_allocateTarget", "_getSourceTarget", "_applyPMREM", "_renderCube"] as const;
  return names.every((name) => typeof g[name] === "function") ? (g as GeneratorInsides) : null;
}

/** One filter draw of the generator: a level, its material and its uniforms' values. */
interface FilterDraw {
  lod: number;
  material: THREE.ShaderMaterial;
  values: Record<string, number>;
  /** A plain copy (the mirror level), not a filter. */
  copy: boolean;
}

type Draw = { cost: number; run: () => void };

const clearColor = new THREE.Color();

/** Blends one level of a map into the same level of another (as three's filters draw: the inside of a box). */
function createBlendMaterial() {
  return new THREE.ShaderMaterial({
    name: "EnvironmentBlend",
    uniforms: { envMap: { value: null }, lod: { value: 0 }, amount: { value: 1 } },
    vertexShader: THREE.ShaderChunk.cube_vert,
    fragmentShader: /* glsl */ `
      varying vec3 vWorldDirection;
      uniform samplerCube envMap;
      uniform float lod;
      uniform float amount;
      void main() {
        gl_FragColor = vec4( textureLod( envMap, normalize( vWorldDirection ), lod ).rgb, amount );
      }
    `,
    side: THREE.BackSide,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    depthTest: false,
    depthWrite: false,
  });
}

export class EnvironmentBuilder {
  private readonly generator: THREE.PMREMGenerator;
  private readonly insides: GeneratorInsides | null;
  private source: THREE.WebGLCubeRenderTarget | null = null;
  /** The texture the models read. */
  private shown: THREE.WebGLCubeRenderTarget | null = null;
  /** The latest complete map, and the one being built (they swap). */
  private maps: THREE.WebGLCubeRenderTarget[] = [];
  private latest = 0;
  private filters: FilterDraw[] = [];
  private levels = 0;
  private readonly blend = createBlendMaterial();
  private readonly skyCamera = new THREE.CubeCamera(0.1, 100, null as unknown as THREE.WebGLCubeRenderTarget);
  private readonly filterCamera = new THREE.CubeCamera(1, 10, null as unknown as THREE.WebGLCubeRenderTarget);
  private readonly box = new THREE.Mesh(new THREE.BoxGeometry(5, 5, 5));
  /** The draws of a map, into each of `maps` (made once), the ones under way, and the next one. */
  private plans: Draw[][] = [];
  private queue: Draw[] = [];
  private next = 0;
  /** The sky being captured. */
  private sky: THREE.Scene | null = null;
  /** Per level, how far the texture shown still is from the latest map (1: all the way; 0: there). */
  private gaps: number[] = [];
  /** Per level, seconds since it was last blended. */
  private since: number[] = [];
  /** The level to blend next. */
  private turn = 0;
  /** A whole map per rebuild (the fallback). */
  private whole: THREE.WebGLRenderTarget | null = null;

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    this.generator = new THREE.PMREMGenerator(renderer);
    this.insides = insidesOf(this.generator);
  }

  /** The texture the models read: always the same one, null before the first map. */
  get texture(): THREE.Texture | null {
    if (!this.insides) return this.whole?.texture ?? null;
    return this.shown?.texture ?? null;
  }

  /** Whether a map is being built. */
  get building() {
    return this.next < this.queue.length;
  }

  /**
   * Starts a map of `scene` (the sky as it is now), built a slice per `update`
   * and eased in: for a sky that changes slowly (a weather fading in, the sun's
   * own course). The first map is built and shown at once.
   */
  start(scene: THREE.Scene) {
    if (!this.insides || this.maps.length === 0) {
      this.rebuild(scene);
      return;
    }
    this.sky = scene;
    this.queue = this.plans[1 - this.latest];
    this.next = 0;
  }

  /**
   * Builds a map of `scene` whole, now, and shows it at once: for a sky that
   * jumped (another time, season or place), whose light can't trail behind it.
   * A map under way is dropped.
   */
  rebuild(scene: THREE.Scene) {
    if (!this.insides) {
      this.whole?.dispose();
      this.whole = this.generator.fromScene(scene);
      return;
    }
    if (this.maps.length === 0) this.prepare(this.insides);
    this.sky = scene;
    this.queue = this.plans[1 - this.latest];
    this.next = 0;
    while (this.building) this.draw(this.queue[this.next++]);
    this.latest = 1 - this.latest;
    for (let lod = 0; lod < this.levels; lod++) this.blendLevel(lod, 1);
    this.gaps.fill(0);
  }

  /**
   * Once a frame: the next slice of the map being built, and a step of the
   * texture shown toward the latest map. `delta`: seconds since the last frame.
   */
  update(delta: number) {
    if (this.building) {
      let spent = 0;
      while (this.next < this.queue.length && (spent === 0 || spent + this.queue[this.next].cost <= FRAME_BUDGET + 1e-6)) {
        const draw = this.queue[this.next++];
        this.draw(draw);
        spent += draw.cost;
      }
      if (!this.building) {
        this.latest = 1 - this.latest;
        this.gaps.fill(1);
        // The ease starts now: a level at rest for a while would otherwise take the new map whole.
        this.since.fill(0);
      }
    }
    const step = Math.min(delta, 0.1);
    for (let lod = 0; lod < this.levels; lod++) this.since[lod] += step;
    // A few levels a frame, in turn, each by as much as the time since its last turn asks.
    for (let tries = 0, blended = 0; tries < this.levels && blended < LEVELS_PER_FRAME; tries++) {
      const lod = this.turn;
      this.turn = (this.turn + 1) % this.levels;
      if (this.gaps[lod] === 0) continue;
      const amount = 1 - Math.exp(-this.since[lod] / FOLLOW);
      this.gaps[lod] *= 1 - amount;
      if (this.gaps[lod] < SETTLED) this.gaps[lod] = 0;
      this.blendLevel(lod, this.gaps[lod] === 0 ? 1 : amount);
      blended++;
    }
  }

  /** Blends `amount` of the latest map's level `lod` into the texture shown (1: a copy), each face. */
  private blendLevel(lod: number, amount: number) {
    const renderer = this.renderer;
    const shown = this.shown!;
    const uniforms = this.blend.uniforms;
    uniforms.envMap.value = this.maps[this.latest].texture;
    uniforms.amount.value = amount;
    uniforms.lod.value = lod;
    this.box.material = this.blend;
    this.ready(this.filterCamera);
    const target = renderer.getRenderTarget();
    const activeFace = renderer.getActiveCubeFace();
    const activeLevel = renderer.getActiveMipmapLevel();
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    const size = shown.width >> lod;
    shown.viewport.set(0, 0, size, size);
    for (let face = 0; face < 6; face++) {
      renderer.setRenderTarget(shown, face, lod);
      renderer.render(this.box, this.filterCamera.children[face] as THREE.Camera);
    }
    shown.viewport.set(0, 0, shown.width, shown.height);
    renderer.autoClear = autoClear;
    renderer.setRenderTarget(target, activeFace, activeLevel);
    this.since[lod] = 0;
  }

  private draw(draw: Draw) {
    const renderer = this.renderer;
    const target = renderer.getRenderTarget();
    const face = renderer.getActiveCubeFace();
    const level = renderer.getActiveMipmapLevel();
    draw.run();
    renderer.setRenderTarget(target, face, level);
  }

  /** The source cube, the maps, and the generator's filter draws, recorded once. */
  private prepare(insides: GeneratorInsides) {
    insides._setSize(SIZE);
    this.source = insides._getSourceTarget(true);
    this.shown = insides._allocateTarget();
    this.maps = [insides._allocateTarget(), insides._allocateTarget()];
    this.levels = this.shown.texture.mipmaps.length;
    this.gaps = new Array<number>(this.levels).fill(0);
    this.since = new Array<number>(this.levels).fill(0);
    const record = insides._renderCube;
    const filters: FilterDraw[] = [];
    insides._renderCube = (_target, lod, material) => {
      const values: Record<string, number> = {};
      for (const [name, uniform] of Object.entries(material.uniforms)) {
        if (typeof uniform.value === "number") values[name] = uniform.value;
      }
      // The mirror level reads the sky once per pixel; the others hundreds of times.
      const copy = !("sourceLod" in material.uniforms) && (values.roughness ?? 0) < 0.001;
      filters.push({ lod, material, values, copy });
    };
    try {
      insides._applyPMREM(this.maps[0]);
    } finally {
      insides._renderCube = record;
    }
    this.filters = filters;
    this.plans = this.maps.map((map) => this.plan(map));
  }

  /** A map's draws: the sky into the source cube, face by face, then each filter level, face by face. */
  private plan(target: THREE.WebGLCubeRenderTarget): Draw[] {
    const draws: Draw[] = [];
    for (let face = 0; face < 6; face++) {
      draws.push({ cost: SKY_FACE_COST, run: () => this.drawSky(this.sky!, face) });
    }
    for (const filter of this.filters) {
      for (let face = 0; face < 6; face++) {
        draws.push({ cost: filter.copy ? COPY_FACE_COST : 1, run: () => this.drawFilter(target, filter, face) });
      }
    }
    return draws;
  }

  private ready(camera: THREE.CubeCamera) {
    if (camera.coordinateSystem !== this.renderer.coordinateSystem) {
      camera.coordinateSystem = this.renderer.coordinateSystem;
      camera.updateCoordinateSystem();
    }
    if (camera.parent === null) camera.updateMatrixWorld();
  }

  /** One face of the sky, as fromScene draws it (cleared, the clear color behind). */
  private drawSky(scene: THREE.Scene, face: number) {
    const renderer = this.renderer;
    const source = this.source!;
    this.ready(this.skyCamera);
    const autoClear = renderer.autoClear;
    const background = scene.background;
    renderer.autoClear = true;
    if (background === null) scene.background = renderer.getClearColor(clearColor);
    // The source's mip levels (the filters read them) are made once, after its last face.
    const mipmaps = source.texture.mipmapsAutoUpdate;
    source.texture.mipmapsAutoUpdate = face === 5;
    renderer.setRenderTarget(source, face, 0);
    renderer.render(scene, this.skyCamera.children[face] as THREE.Camera);
    source.texture.mipmapsAutoUpdate = mipmaps;
    scene.background = background;
    renderer.autoClear = autoClear;
  }

  /** One face of one filter level, as the generator draws it. */
  private drawFilter(target: THREE.WebGLCubeRenderTarget, filter: FilterDraw, face: number) {
    const uniforms = filter.material.uniforms;
    for (const name in filter.values) uniforms[name].value = filter.values[name];
    uniforms.envMap.value = this.source!.texture;
    this.box.material = filter.material;
    this.ready(this.filterCamera);
    const size = target.width >> filter.lod;
    target.viewport.set(0, 0, size, size);
    this.renderer.setRenderTarget(target, face, filter.lod);
    this.renderer.render(this.box, this.filterCamera.children[face] as THREE.Camera);
    target.viewport.set(0, 0, target.width, target.height);
  }

  dispose() {
    this.shown?.dispose();
    for (const map of this.maps) map.dispose();
    this.whole?.dispose();
    this.blend.dispose();
    this.box.geometry.dispose();
    this.generator.dispose();
  }
}
