import * as THREE from "three";
import type { Weather } from "./weather";

// The atmosphere: one haze for the whole scene, whose color is the sky's own
// horizon, measured from the sky shader whenever the sky changes. It's mixed
// in before tone mapping, in the same light as the sky, so a distant island
// fades into exactly the color of the sky behind it at every hour and in every
// weather (a fixed haze color, mixed in after tone mapping, turned the
// promontory white under a dark storm sky).
//
// Two kinds of air, both read from the weather:
//   - haze: clear distance air, thickening with the square of the distance;
//   - mist: fog, rain, snow and hail, which closes in quickly and then slowly:
//     in fog the rocks nearby are faint, the islands barely there, the far sea
//     gone.
// The sea and the sky take the same color through their own shaders (Ocean.tsx,
// OceanScene.tsx): the sea fogs over by distance, the sky's lower band fills in.

/** A color that hands its raw (linear, possibly over 1) values to the shader in any color space. */
class RawColor extends THREE.Color {
  override getRGB(target: THREE.RGB) {
    target.r = this.r;
    target.g = this.g;
    target.b = this.b;
    return target;
  }
}

/**
 * The scene's fog. It's a THREE.Fog so three uploads its two numbers, but the
 * haze chunk below reads them as the haze density (`near`) and the mist
 * density (`far`), not as distances.
 */
export class Haze extends THREE.Fog {
  constructor() {
    super(0x000000, 0, 0);
    this.color = new RawColor(0.6, 0.7, 0.8);
  }
  get density() {
    return this.near;
  }
  set density(value: number) {
    this.near = value;
  }
  get mist() {
    return this.far;
  }
  set mist(value: number) {
    this.far = value;
  }
}

/**
 * The haze in GLSL, for a depth: 0 clear … 1 all air. `fogNear` is the haze
 * density, `fogFar` the mist density (see Haze).
 */
export const HAZE_GLSL = /* glsl */ `
  float hazeAt( float depth, float haze, float mist ) {
    float air = exp( - haze * haze * depth * depth );
    float fog = exp( - pow( mist * depth, 0.6 ) );
    return 1.0 - air * fog;
  }
`;

let installed = false;

/**
 * Moves fog before tone mapping, for every built-in material: the fog chunk
 * (after tone mapping and the sRGB conversion) does nothing, and the tone
 * mapping chunk mixes the haze in first. Runs once, before any shader compiles.
 */
export function installHaze() {
  if (installed) return;
  installed = true;
  THREE.ShaderChunk.fog_pars_fragment = THREE.ShaderChunk.fog_pars_fragment + `\n#ifdef USE_FOG\n${HAZE_GLSL}\n#endif\n`;
  THREE.ShaderChunk.fog_fragment = "";
  THREE.ShaderChunk.tonemapping_fragment = /* glsl */ `
    #ifdef USE_FOG
      #ifndef FOG_EXP2
        gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, hazeAt( vFogDepth, fogNear, fogFar ) );
      #endif
    #endif
    #if defined( TONE_MAPPING )
      gl_FragColor.rgb = toneMapping( gl_FragColor.rgb );
    #endif
  `;
}

/** How many directions around the horizon the haze is measured in. */
export const HAZE_RING = 8;

/** Uniforms shared by the sea and the sky shaders. */
export const atmosphere = {
  /** The haze color: the sky's horizon all around, averaged; linear and in the sky's own range. */
  uHazeColor: { value: new THREE.Color(0.6, 0.7, 0.8) },
  /**
   * The horizon's color in eight directions (index i faces the bearing
   * atan2(z, x) = i × 45°): brighter toward the sun, darker away from it.
   */
  uHazeRing: { value: Array.from({ length: HAZE_RING }, () => new THREE.Color(0.6, 0.7, 0.8)) },
  /** The sea's fog density (exp²): low in clear air, high in fog, so the horizon disappears. */
  uSeaFog: { value: 0 },
  /** The mist density (as the Haze's): the sea near the viewer fogs over as the rocks do. */
  uMist: { value: 0 },
  /** How much of the sky's lower band fills with the haze (fog, storms, snow). */
  uSkyFog: { value: 0 },
  /** How high that band reaches, as the sine of the elevation. */
  uSkyFogTop: { value: 0.05 },
  /** Summer's heat shimmer, 0 … 1 (skyLights.ts): the far sea's reflection and the far land waver. */
  uHeat: { value: 0 },
  /** Seconds, for the shimmer. */
  uHeatClock: { value: 0 },
};

/** Whether the haze has its first color (measured, or the fallback): the scene isn't drawn before. */
export const hazeMeasure = { settled: false };

/** At most this many landmarks can ask for the sky right behind them. */
const MAX_BEHIND = 4;

/**
 * The sky measured right behind a landmark, at its own height above the
 * horizon, for the few that need more than the haze ring: the ring is eight
 * directions blended over half the horizon, and at sunrise and sunset it
 * carried the sun's narrow red glow round to the volcano, 60° away, which
 * then glowed orange against a blue-grey sky.
 */
export const skyBehind: Array<{ bearing: number; low: number; high: number; color: THREE.Color }> = [];

/**
 * Asks the horizon probe to measure the sky toward a point on the water,
 * between two elevations (degrees). Returns the color it keeps up to date.
 */
export function watchSkyBehind(x: number, z: number, low: number, high: number) {
  const bearing = Math.atan2(z, x);
  const found = skyBehind.find((entry) => Math.abs(entry.bearing - bearing) < 1e-4 && entry.low === low && entry.high === high);
  if (found) return found.color;
  if (skyBehind.length >= MAX_BEHIND) throw new Error("watchSkyBehind: too many landmarks");
  const entry = { bearing, low, high, color: new THREE.Color(0.6, 0.7, 0.8) };
  hazeToward(x, z, entry.color);
  skyBehind.push(entry);
  return entry.color;
}

/**
 * The haze ring in GLSL: the horizon's color in a world direction. Between the
 * eight measured directions it follows a smooth curve (a cubic B-spline): with
 * straight lines between them, the corners showed as vertical seams in thick
 * fog, where the whole view is haze.
 */
export const HAZE_RING_GLSL = /* glsl */ `
  uniform vec3 uHazeRing[ ${HAZE_RING} ];
  vec3 hazeToward( vec3 direction ) {
    float bearing = atan( direction.z, direction.x );
    float f = ( bearing < 0.0 ? bearing + 6.2831853 : bearing ) / 6.2831853 * ${HAZE_RING}.0;
    int i = int( floor( f ) );
    float t = fract( f );
    float t2 = t * t;
    float t3 = t2 * t;
    float w0 = ( 1.0 - t ) * ( 1.0 - t ) * ( 1.0 - t ) / 6.0;
    float w1 = ( 3.0 * t3 - 6.0 * t2 + 4.0 ) / 6.0;
    float w2 = ( -3.0 * t3 + 3.0 * t2 + 3.0 * t + 1.0 ) / 6.0;
    float w3 = t3 / 6.0;
    return uHazeRing[ ( i + ${HAZE_RING - 1} ) % ${HAZE_RING} ] * w0 + uHazeRing[ i % ${HAZE_RING} ] * w1
      + uHazeRing[ ( i + 1 ) % ${HAZE_RING} ] * w2 + uHazeRing[ ( i + 2 ) % ${HAZE_RING} ] * w3;
  }
`;

/** The horizon's color toward a point on the water, from the viewer's pivot (the haze ring, as the shader reads it). */
export function hazeToward(x: number, z: number, target: THREE.Color) {
  const ring = atmosphere.uHazeRing.value;
  const bearing = Math.atan2(z, x);
  const f = ((bearing < 0 ? bearing + Math.PI * 2 : bearing) / (Math.PI * 2)) * HAZE_RING;
  const i = Math.floor(f);
  const t = f - i;
  // Called every frame: plain numbers, nothing allocated.
  const a = ring[(i + HAZE_RING - 1) % HAZE_RING];
  const b = ring[i % HAZE_RING];
  const c = ring[(i + 1) % HAZE_RING];
  const d = ring[(i + 2) % HAZE_RING];
  const w0 = (1 - t) ** 3 / 6;
  const w1 = (3 * t ** 3 - 6 * t * t + 4) / 6;
  const w2 = (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6;
  const w3 = t ** 3 / 6;
  target.r = a.r * w0 + b.r * w1 + c.r * w2 + d.r * w3;
  target.g = a.g * w0 + b.g * w1 + c.g * w2 + d.g * w3;
  target.b = a.b * w0 + b.b * w1 + c.b * w2 + d.b * w3;
  return target;
}

export interface HazeParams {
  density: number;
  mist: number;
  seaFog: number;
  skyFog: number;
  skyFogTop: number;
}

/**
 * The air for a weather: pure, so it's tested with the weather model. `heat`
 * is summer's heat shimmer (skyLights.ts): a milkier horizon, the far sea
 * paling into it.
 */
export function hazeFor(weather: Weather, target: HazeParams, heat = 0): HazeParams {
  const { cloud, rain, snow, fog, storm, hail } = weather;
  target.density = (0.000042 + cloud * 0.000014 + rain * 0.00003 + snow * 0.00004 + hail * 0.00003) * (1 + 0.35 * heat);
  // Mist densities: 1 / the distance where the air is about two thirds there.
  // Fog counts more the thicker it is (a little haze in rain, a wall in fog).
  target.mist = Math.pow(fog, 1.5) / 200 + rain / 15000 + storm / 2500 + snow / 2000 + hail / 3000;
  target.seaFog = 0.000018 + fog * 0.0009 + rain * 0.00005 + storm * 0.00012 + snow * 0.00014 + hail * 0.0001 + heat * 0.000014;
  // Under a cloud deck the horizon's bright band fills in too: the sea meets grey air, not a white line.
  const deck = Math.min(1, Math.max(0, (cloud - 0.6) / 0.4));
  target.skyFog = Math.min(1, fog + 0.45 * storm + 0.4 * snow + 0.35 * rain + 0.4 * hail + 0.35 * deck + 0.3 * heat);
  // In fog the haze climbs far up the sky: no blue, no cloud shapes, just grey air.
  target.skyFogTop = 0.04 + 0.6 * fog + 0.08 * storm + 0.07 * snow + 0.06 * hail + 0.02 * heat;
  return target;
}

/**
 * Reads the sky's color just above the horizon, all around, as the haze color:
 * the sky in eight directions at 2° and 6° (under a cloud deck the band right
 * at the horizon is much brighter than the sky an island stands against),
 * rendered into a 16 × 1 half-float target. Only when the sky changes (with
 * the environment map), never per frame.
 *
 * The pixels come back without stopping the page: they're copied into a
 * buffer on the GPU, and read a frame or two later, once a fence says the copy
 * is done (`poll`). Read at once, the page waited for the GPU to finish
 * everything before it, the environment map included, at every step of a
 * change of weather. A new request while one is on its way is kept and sent
 * when it lands, so the last sky asked for is always the one measured.
 */
export class HorizonProbe {
  private static readonly SAMPLES = HAZE_RING * 2;
  /** The ring's samples, then two (low and high) for each landmark that watches the sky behind it. */
  private static readonly WIDTH = HorizonProbe.SAMPLES + MAX_BEHIND * 2;
  private target = new THREE.WebGLRenderTarget(HorizonProbe.WIDTH, 1, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: false,
  });
  private camera = new THREE.PerspectiveCamera(2, 1, 1, 20_000);
  private pixels = new Float32Array(HorizonProbe.WIDTH * 4);
  private direction = new THREE.Vector3();
  private buffer: WebGLBuffer | null = null;
  private context: WebGL2RenderingContext | null = null;
  private fence: WebGLSync | null = null;
  /** How many samples the read on its way holds (the landmarks may have grown since). */
  private width = 0;
  /** A sky asked for while a read was on its way, and what to hide while it's measured. */
  private wanted: THREE.Scene | null = null;
  private wantedHidden: THREE.Object3D | null = null;
  private failed = false;
  /** Failed reads in a row: a stray miss shouldn't switch the haze off for good. */
  private misses = 0;
  private measured = false;

  /** Whether the haze has a measured color (false where the browser can't read floats back). */
  get ready() {
    return this.measured && !this.failed;
  }

  /** Whether this browser can't read the sky back (the haze falls back to a table). */
  get unavailable() {
    return this.failed;
  }

  /**
   * Renders the sky's samples and starts reading them back (`poll` delivers
   * them). `hidden` is left out of the measure (the environment's night dome).
   */
  request(renderer: THREE.WebGLRenderer, scene: THREE.Scene, hidden: THREE.Object3D | null = null) {
    if (this.failed) return;
    if (this.fence) {
      this.wanted = scene;
      this.wantedHidden = hidden;
      return;
    }
    const wasVisible = hidden?.visible ?? false;
    if (hidden) hidden.visible = false;
    const count = HorizonProbe.SAMPLES;
    const width = count + skyBehind.length * 2;
    const previous = renderer.getRenderTarget();
    this.target.scissorTest = true;
    for (let i = 0; i < width; i++) {
      const behind = i >= count ? skyBehind[(i - count) >> 1] : null;
      const azimuth = behind ? behind.bearing : ((i % HAZE_RING) / HAZE_RING) * Math.PI * 2;
      const elevation = THREE.MathUtils.degToRad(behind ? ((i - count) % 2 === 0 ? behind.low : behind.high) : i < HAZE_RING ? 2 : 6);
      this.direction.set(Math.cos(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.sin(azimuth) * Math.cos(elevation));
      this.camera.position.set(0, 0, 0);
      this.camera.lookAt(this.direction);
      this.camera.updateMatrixWorld();
      this.target.viewport.set(i, 0, 1, 1);
      this.target.scissor.set(i, 0, 1, 1);
      renderer.setRenderTarget(this.target);
      renderer.render(scene, this.camera);
    }
    this.target.scissorTest = false;
    if (hidden) hidden.visible = wasVisible;
    // Read as floats: WebGL 2 always allows RGBA/FLOAT from a float color buffer,
    // while half floats may not be readable (three would ask for HALF_FLOAT).
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (this.context !== gl || !this.buffer) {
      this.context = gl;
      this.buffer = gl.createBuffer();
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.buffer);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, this.pixels.byteLength, gl.STREAM_READ);
    } else {
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.buffer);
    }
    gl.readPixels(0, 0, width, 1, gl.RGBA, gl.FLOAT, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    renderer.setRenderTarget(previous);
    this.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    this.width = width;
  }

  /**
   * Once a frame: if the read has landed, the ring (atmosphere.uHazeRing), the
   * landmarks' skies and the average into `out`. "none" while it's on its way.
   */
  poll(renderer: THREE.WebGLRenderer, out: THREE.Color): "none" | "landed" | "missed" {
    const gl = this.context;
    if (!this.fence || !gl) return "none";
    // Never waits: zero timeout.
    const status = gl.clientWaitSync(this.fence, 0, 0);
    if (status === gl.TIMEOUT_EXPIRED) return "none";
    gl.deleteSync(this.fence);
    this.fence = null;
    let landed = false;
    if (status !== gl.WAIT_FAILED) {
      this.pixels.fill(0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.buffer);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, this.pixels, 0, this.width * 4);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      landed = this.read(out);
    }
    const wanted = this.wanted;
    const hidden = this.wantedHidden;
    this.wanted = null;
    this.wantedHidden = null;
    if (wanted) this.request(renderer, wanted, hidden);
    return landed ? "landed" : "missed";
  }

  private read(out: THREE.Color) {
    const count = HorizonProbe.SAMPLES;
    let r = 0;
    let g = 0;
    let b = 0;
    for (let i = 0; i < count; i++) {
      r += this.pixels[i * 4];
      g += this.pixels[i * 4 + 1];
      b += this.pixels[i * 4 + 2];
    }
    if (!(r + g + b > 0) || !Number.isFinite(r + g + b)) {
      // Three misses in a row: this browser can't read floats back (a failed read
      // leaves the buffer empty). Until then the last good measure stands (the
      // hand-tuned fallback is much paler).
      this.misses++;
      if (this.misses >= 3) this.failed = true;
      return false;
    }
    this.misses = 0;
    this.measured = true;
    out.setRGB(r / count, g / count, b / count, THREE.LinearSRGBColorSpace);
    // Each direction: its two elevations averaged.
    const px = this.pixels;
    atmosphere.uHazeRing.value.forEach((color, i) => {
      const j = (i + HAZE_RING) * 4;
      color.setRGB((px[i * 4] + px[j]) / 2, (px[i * 4 + 1] + px[j + 1]) / 2, (px[i * 4 + 2] + px[j + 2]) / 2, THREE.LinearSRGBColorSpace);
    });
    const behind = Math.min(skyBehind.length, (this.width - count) >> 1);
    for (let n = 0; n < behind; n++) {
      const a = (count + n * 2) * 4;
      const b2 = a + 4;
      skyBehind[n].color.setRGB((px[a] + px[b2]) / 2, (px[a + 1] + px[b2 + 1]) / 2, (px[a + 2] + px[b2 + 2]) / 2, THREE.LinearSRGBColorSpace);
    }
    return true;
  }

  dispose() {
    this.target.dispose();
    const gl = this.context;
    if (gl) {
      if (this.fence) gl.deleteSync(this.fence);
      if (this.buffer) gl.deleteBuffer(this.buffer);
    }
    this.fence = null;
    this.buffer = null;
  }
}
