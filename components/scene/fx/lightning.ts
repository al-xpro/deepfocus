import * as THREE from "three/webgpu";
import { lightning, view } from "../sceneFrame";

// The storm's lightning. Most of it stays in the clouds and lights them from inside
// around where it strikes (skyLight.ts); some comes down to the sea, branching. The
// waves mirror both, each from its own side.
//
// Never more than three flashes in any one second (WCAG 2.3.1), and none under reduced
// motion (Precipitation.tsx).

const FLOOR = 900;
const MOST = 200;

/** A flash's strokes: when each comes, seconds after the first, and how strong. */
interface Strike {
  at: number;
  strokes: Array<[number, number]>;
  bolt: boolean;
}

export class Lightning {
  readonly bolt: THREE.Mesh;
  private readonly position = new Float32Array(MOST * 4 * 3);
  private readonly attribute = new THREE.BufferAttribute(this.position, 3);
  private readonly material = new THREE.MeshBasicMaterial({ color: new THREE.Color("#e4ebff").multiplyScalar(60), transparent: true, opacity: 0, fog: false, depthWrite: false, side: THREE.DoubleSide });
  private strike: Strike = { at: -10, strokes: [], bolt: false };
  private next = 5;
  private used = 0;

  constructor() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", this.attribute.setUsage(THREE.DynamicDrawUsage));
    const index: number[] = [];
    for (let i = 0; i < MOST; i++) index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
    geometry.setIndex(index);
    this.bolt = new THREE.Mesh(geometry, this.material);
    this.bolt.frustumCulled = false;
    this.draw();
  }

  /** Once a frame while it storms (`storm` 0 … 1). */
  update(time: number, storm: number, eye: THREE.Vector3) {
    if (storm > 0.25 && time >= this.next) this.begin(time, storm, eye);
    const since = time - this.strike.at;
    let flash = 0;
    let core = 0;
    for (const [at, strength] of this.strike.strokes) {
      const t = since - at;
      if (t < 0) continue;
      // Up at once; the channel fades fast, the cloud's glow a little after it.
      core = Math.max(core, strength * Math.exp(-t * 16));
      flash = Math.max(flash, strength * (0.75 * Math.exp(-t * 13) + 0.25 * Math.exp(-t * 3.6)));
    }
    lightning.flash = flash < 0.004 ? 0 : flash * Math.min(1, storm * 1.3);
    this.material.opacity = this.strike.bolt && core > 0.05 ? Math.min(1, core * 1.2) : 0;
  }

  quiet() {
    lightning.flash = 0;
    this.material.opacity = 0;
  }

  private begin(time: number, storm: number, eye: THREE.Vector3) {
    const random = Math.random;
    this.next = time + (3 + random() * 8) / Math.max(storm, 0.35);
    const strokes: Strike["strokes"] = [[0, 0.75 + 0.25 * random()]];
    if (random() < 0.75) strokes.push([0.11 + 0.08 * random(), 0.45 + 0.5 * random()]);
    if (random() < 0.35) strokes.push([0.42 + 0.2 * random(), 0.3 + 0.4 * random()]);
    this.strike = { at: time, strokes, bolt: random() < 0.5 };
    // Two times in three it's somewhere ahead: worth looking up for.
    const bearing = random() < 0.66 ? view.bearing + (random() - 0.5) * 1.7 : random() * Math.PI * 2;
    const distance = this.strike.bolt ? 1600 + random() * 2600 : 1200 + random() * 5000;
    const [x, z] = [Math.sin(bearing) * distance, -Math.cos(bearing) * distance];
    lightning.way.set(x, FLOOR + 250, z).normalize();
    lightning.near = THREE.MathUtils.lerp(1, 0.55, THREE.MathUtils.smoothstep(distance, 1200, 5500));
    if (!this.strike.bolt) return;
    this.bolt.position.set(eye.x + x, 0, eye.z + z);
    // It faces the eye.
    this.bolt.rotation.y = -bearing;
    this.draw();
  }

  /** A new shape: down from the clouds to the sea, bent by halves, with a few branches that die out. */
  private draw() {
    this.used = 0;
    const trunk = this.path(new THREE.Vector2(0, FLOOR + 60), new THREE.Vector2((Math.random() - 0.5) * 420, 0), 6, 130);
    this.ribbon(trunk, 7, 4.5);
    const branches = 3 + Math.floor(Math.random() * 3);
    for (let b = 0; b < branches; b++) {
      const from = trunk[Math.floor((0.12 + 0.6 * Math.random()) * trunk.length)];
      const side = Math.random() < 0.5 ? -1 : 1;
      const long = 160 + Math.random() * 300;
      this.ribbon(this.path(from, new THREE.Vector2(from.x + side * long * (0.5 + 0.5 * Math.random()), Math.max(0, from.y - long)), 4, 60), 3.6, 0.4);
    }
    this.bolt.geometry.setDrawRange(0, this.used * 6);
    this.attribute.needsUpdate = true;
  }

  private path(from: THREE.Vector2, to: THREE.Vector2, levels: number, spread: number) {
    let path = [from, to];
    for (let level = 0; level < levels; level++) {
      const next: THREE.Vector2[] = [];
      for (let i = 0; i < path.length - 1; i++) {
        const middle = path[i].clone().lerp(path[i + 1], 0.35 + 0.3 * Math.random());
        middle.x += (Math.random() - 0.5) * spread;
        middle.y += (Math.random() - 0.5) * spread * 0.25;
        next.push(path[i], middle);
      }
      next.push(path[path.length - 1]);
      path = next;
      spread *= 0.52;
    }
    return path;
  }

  /** A flat strip along a path, this wide at its start and at its end, meters. */
  private ribbon(path: THREE.Vector2[], start: number, end: number) {
    for (let i = 0; i < path.length - 1 && this.used < MOST; i++, this.used++) {
      const [a, b] = [path[i], path[i + 1]];
      const wide = (t: number) => (start + (end - start) * t) / 2;
      const [wa, wb] = [wide(i / (path.length - 1)), wide((i + 1) / (path.length - 1))];
      this.position.set([a.x - wa, a.y, 0, a.x + wa, a.y, 0, b.x - wb, b.y, 0, b.x + wb, b.y, 0], this.used * 12);
    }
  }

  dispose() {
    this.bolt.geometry.dispose();
    this.material.dispose();
  }
}
