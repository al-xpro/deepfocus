import * as THREE from "three";
import { SPOTS } from "./placements";
import { frontArcPosition } from "./random";
import ground from "./palmGround.json";

// Where the palms stand on the beach, by hand: a close group, tall and short, leaning its
// own ways, and one alone farther along. Drawn at random, they stood in an even row, tall,
// short, short and tall, as the viewer sees them. Placed the way the viewer looks: `across`
// is to the right, `beyond` farther away, metres from the beach's middle.

export interface Palm {
  across: number;
  beyond: number;
  /** Which of the file's two trees: 0 the short, full one, 1 the tall, slim one. */
  tree: 0 | 1;
  size: number;
  /** Turned around its trunk, and leaning: to the right, and away (radians). */
  turn: number;
  lean: [across: number, beyond: number];
}

export const PALMS: Palm[] = [
  // The group: two tall ones leaning apart, a full one behind them, a young one at the edge.
  { across: -32, beyond: 1, tree: 1, size: 1.16, turn: 0.4, lean: [-0.24, 0.03] },
  { across: -20, beyond: -13, tree: 1, size: 0.88, turn: 2.6, lean: [0.14, -0.05] },
  { across: -36, beyond: 12, tree: 0, size: 0.96, turn: 4.1, lean: [-0.06, 0.06] },
  { across: -13, beyond: 5, tree: 0, size: 0.66, turn: 1.3, lean: [0.06, 0.08] },
  // And the one alone, on the higher sand.
  { across: 33, beyond: 2, tree: 1, size: 0.98, turn: 5.2, lean: [0.27, 0.02] },
];

const middle = frontArcPosition(SPOTS.beach.radius, SPOTS.beach.angle, SPOTS.beach.y);
const away = new THREE.Vector3(middle.x, 0, middle.z).normalize();
const right = new THREE.Vector3(-away.z, 0, away.x);

/** Its foot on the water's plane: x, z. */
export function palmAt({ across, beyond }: Palm) {
  return new THREE.Vector3(middle.x, 0, middle.z).addScaledVector(right, across).addScaledVector(away, beyond);
}

/** Puts a palm on the sand, which is measured ahead (palms.test.ts, palmGround.json). */
export function plant(palm: THREE.Object3D, i: number, scale: number) {
  const { size, turn, lean } = PALMS[i];
  palm.position.copy(palmAt(PALMS[i]));
  // A little into the sand: it leans.
  palm.position.y = ground[i] - 0.35;
  const top = new THREE.Vector3(0, 1, 0).addScaledVector(right, Math.tan(lean[0])).addScaledVector(away, Math.tan(lean[1])).normalize();
  palm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), top).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn));
  palm.scale.setScalar(scale * size);
}
