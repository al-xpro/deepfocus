// The gull's poses, without a rig. Julian Johnson-Mortimer's "seagull v1" (CC BY,
// CREDITS.md) is a still model in parts: the wings, the body, the head and its
// eye, the feet; optimize-models.mjs bakes it head to +z, 3.7 units across the
// wings. Here it moves:
//
// - The wings, in the vertex shader, as a three-bone wing would: the arm
//   (shoulder to elbow), the forearm (elbow to wrist) and the hand. The model
//   holds them raised in a V; each vertex is taken back to a level wing, turned
//   with the bone it belongs to (blended across the joints), and put back on
//   the body. Folding swings the wing back along the side and turns it on
//   edge, its feathers sliding over one another (it grows shorter and
//   narrower), the hand reaching in so the primaries cross over the tail. On
//   the way the wing passes up through the raised pose, as a gull's does when
//   it settles. A wingbeat raises and lowers the arm, the hand following a
//   moment later and tucking in on the upstroke. (A true three-way fold, the
//   forearm forward between them, stacked this model's feathers into a ragged
//   heap: checked by rendering it.)
// - The head and its eye turn on a pivot at the neck (feeding, preening,
//   looking round); the legs on one at the hips (tucked under the tail in
//   flight, reaching forward to land); the feet, in the vertex shader, on the
//   ankle: trailing in flight, flat on the ground when the gull stands.
//
// Each wing is posed on its own (a preening gull lifts one wing from its side).
// Checked by rendering the poses from the side, behind, above and three quarters.

import * as THREE from "three/webgpu";
import { cameraPosition, float, Fn, materialColor, mix, normalize, normalLocal, output, positionLocal, positionWorld, select, smoothstep, varyingProperty, vec3, vec4 } from "three/tsl";
import { farness, perObject, toNodeMaterial, turnX, turnY, turnZ, type Node } from "../nodes";
import type { SkyLight } from "../skyLight";

/** Gliding: the arm a little above level (radians). */
const GLIDE_ARM = 0.06;
/** A wingbeat: the arm swings about this angle, this far up and down; the hand follows, later. */
const BEAT_CENTER = 0.12;
const BEAT_SWING = 0.6;
/** Taking off: deeper strokes, the wings swept forward on the downstroke. */
const STRONG_CENTER = 0.22;
const STRONG_SWING = 0.82;
const HAND_SWING = 0.3;
const HAND_LAG = 0.9;
/** Wings held up (landing, about to take off): the arm high, the hand a little higher. */
const RAISED_ARM = 1.05;
/**
 * Folded: the wing turned on edge about the body's axis (`roll`), swung back
 * in its own plane (`arm`), the hand a little further in (`hand`); its span,
 * chord and thickness shortened as the feathers slide together; tilted down
 * along the back toward the tail (`droop`).
 */
const FOLD = { roll: 1.2, arm: 1.6, forearm: 0, hand: 0.4, chord: 0.4, thick: 0.3, span: 0.5, droop: -0.3 };
/** The legs tucked: turned back under the tail, and a little smaller (into the belly feathers). */
const LEGS_TUCK = 1.3;
const LEGS_TUCKED_SCALE = 0.75;
/** Reaching forward to land (radians at the hips). */
const LEGS_REACH = -0.35;
/**
 * Preening, three places the bill goes: into the folded wing (the head turned
 * round over the shoulder), along the back (right round, higher), and into the
 * breast (down). For each: how far the head turns, reaches down and tilts
 * (radians), and how far the neck carries it (x to the preened side, y up, z
 * forward; model units): a bird's neck bends, so the head travels back over
 * the shoulder rather than only pivoting where it meets the body.
 */
export const PREEN_REACH = [
  { turn: 2.25, down: 0.55, tilt: 0.35, shift: [0.07, 0.0, -0.13] },
  { turn: 2.7, down: 0.2, tilt: 0.5, shift: [0.04, 0.05, -0.2] },
  { turn: 0.3, down: 1.15, tilt: 0.1, shift: [0.0, -0.03, -0.04] },
] as const;
/** Which of PREEN_REACH: the wing, the back, the breast. */
export type PreenSpot = 0 | 1 | 2;
/** Resting, the head lifted on the neck (radians): the model holds it low and forward, for flight. */
const HEAD_UP = 0.22;
/** The feet turned on the ankle from trailing (as modelled) to flat, toes forward. */
const FOOT_FLAT = -2.2;

const rigOf = (object: THREE.Object3D) => object.userData.rig as GullRig;

/**
 * Poses one point of a wing and its normal, in the model's own space (the left
 * wing is posed as a right one, mirrored): levelled, then turned at the shoulder,
 * the elbow and the wrist, each blending into the next.
 */
const wingPose = () => {
  const wing = (read: (wings: WingUniforms) => THREE.Vector2) => perObject(new THREE.Vector2(), (object) => read(rigOf(object).wings));
  const measure = (read: (wings: WingUniforms) => number) => perObject(0, (object) => read(rigOf(object).wings));
  const shoulder = perObject(new THREE.Vector3(), (object) => rigOf(object).wings.uShoulder.value);
  const base = measure((w) => w.uBase.value);
  const elbow = measure((w) => w.uElbow.value);
  const wrist = measure((w) => w.uWrist.value);
  const length = measure((w) => w.uSpanLength.value);
  const pairs = {
    roll: wing((w) => w.uRoll.value), armTurn: wing((w) => w.uArmTurn.value), forearmTurn: wing((w) => w.uForearmTurn.value),
    handTurn: wing((w) => w.uHandTurn.value), handLift: wing((w) => w.uHandLift.value), chord: wing((w) => w.uChord.value),
    thick: wing((w) => w.uThick.value), span: wing((w) => w.uSpan.value), droop: wing((w) => w.uDroop.value), layer: wing((w) => w.uLayer.value),
  };
  return (p: Node, n: Node) => {
    const right = p.x.greaterThanEqual(0).toVar();
    const side = select(right, float(1), float(-1)).toVar();
    // Each pair: (the right wing, x > 0; the left wing).
    const own = (pair: Node): Node => select(right, pair.x, pair.y).toVar();
    const o = Object.fromEntries(Object.entries(pairs).map(([name, pair]) => [name, own(pair)])) as Record<keyof typeof pairs, Node>;
    const flat = vec3(p.x.abs(), p.y, p.z).toVar();
    // The model's raised wing, levelled: x along the span, y its thickness, z the chord.
    const r = turnZ(flat.sub(shoulder), base.negate()).toVar();
    const s = r.x.toVar();
    const root = smoothstep(-0.04, 0.14, s).toVar();
    r.z.mulAssign(mix(float(1), o.chord, root));
    r.y.mulAssign(mix(float(1), o.thick, root));
    const toForearm = smoothstep(elbow.sub(0.07), elbow.add(0.07), s).toVar();
    const toHand = smoothstep(wrist.sub(0.07), wrist.add(0.07), s).toVar();
    // Folding, the wing shortens as its feathers slide over one another.
    r.x.mulAssign(mix(float(1), o.span, root));
    const elbowAt = elbow.mul(o.span).toVar();
    const wristAt = wrist.mul(o.span).toVar();
    const arm = (v: Node): Node => turnX(turnZ(turnY(v, o.armTurn), o.roll), o.droop);
    const forearm = (v: Node): Node => arm(turnY(v, o.forearmTurn));
    const hand = (v: Node): Node => forearm(turnY(turnZ(v, o.handLift), o.handTurn));
    const elbowPoint = arm(vec3(elbowAt, 0, 0)).toVar();
    const wristPoint = elbowPoint.add(forearm(vec3(wristAt.sub(elbowAt), 0, 0))).toVar();
    const blend = (a: Node, b: Node, c: Node): Node => a.mul(toForearm.oneMinus()).add(b.mul(toForearm.sub(toHand))).add(c.mul(toHand));
    // Folded, the bones lie over one another: each a little further out.
    const posed = blend(
      arm(r),
      elbowPoint.add(forearm(r.add(vec3(elbowAt.negate(), o.layer.mul(0.012), 0)))),
      wristPoint.add(hand(r.add(vec3(wristAt.negate(), o.layer.mul(0.03), 0))))
    ).add(shoulder);
    const point = mix(flat, posed, root).toVar();
    const level = turnZ(vec3(n.x.mul(side), n.y, n.z), base.negate()).toVar();
    const facing = mix(vec3(n.x.mul(side), n.y, n.z), blend(arm(level), forearm(level), hand(level)), root).toVar();
    return {
      point: vec3(point.x.mul(side), point.y, point.z),
      normal: vec3(facing.x.mul(side), facing.y, facing.z),
      // Where on the wing (for its color): the wing itself, not the body or the tail, and its tip.
      mantle: root,
      tip: smoothstep(0.74, 0.97, s.div(length)),
    };
  };
};

/** The model's quantized positions carry a scale and an offset on their node: posed in the model's own space. */
const nodeScale = () => perObject(1, (object) => object.userData.nodeScale as number);
const nodeOffset = () => perObject(new THREE.Vector3(), (object) => object.userData.nodeOffset as THREE.Vector3);

/**
 * The model's wings are as white as its body; a gull's are not: a pale grey
 * mantle over the wing and dark tips to the primaries. Folded, that grey is
 * what shows the wing against the white body.
 */
function dressWing(material: THREE.MeshStandardNodeMaterial) {
  const pose = wingPose();
  const scale = nodeScale();
  const offset = nodeOffset();
  const vMantle: Node = varyingProperty("float", "vMantle");
  const vTip: Node = varyingProperty("float", "vTip");
  material.side = THREE.DoubleSide;
  material.positionNode = Fn(() => {
    const { point, normal, mantle, tip } = pose((positionLocal as Node).mul(scale).add(offset).toVar(), (normalLocal as Node).toVar());
    vMantle.assign(mantle);
    vTip.assign(tip);
    normalLocal.assign(normal);
    return point.sub(offset).div(scale);
  })();
  material.colorNode = (materialColor as Node).mul(mix(vec3(1), vec3(0.66, 0.71, 0.78), vMantle)).mul(mix(float(1), float(0.28), vTip));
}

/** Below the ankle, the foot turns about it (an axis along x). */
function dressFoot(material: THREE.MeshStandardNodeMaterial) {
  const scale = nodeScale();
  const offset = nodeOffset();
  const ankle = perObject(new THREE.Vector2(), (object) => rigOf(object).foot.uAnkle.value);
  const turn = perObject(0, (object) => rigOf(object).foot.uFoot.value);
  material.positionNode = Fn(() => {
    const p = (positionLocal as Node).mul(scale).add(offset).toVar();
    const a = turn.mul(smoothstep(ankle.x.sub(0.035), ankle.x.add(0.015), p.y).oneMinus()).toVar();
    const pivot = vec3(0, ankle.x, ankle.y).toVar();
    normalLocal.assign(turnX((normalLocal as Node).toVar(), a));
    return turnX(p.sub(pivot), a).add(pivot).sub(offset).div(scale);
  })();
}

/** Far out, a gull fades into the sky behind it: `fade`, how much of it is left. */
function addFade(material: THREE.MeshStandardNodeMaterial, sky: SkyLight) {
  const fade = perObject(1, (object) => rigOf(object).fade);
  material.outputNode = Fn(() => {
    const drawn = (output as Node).toVar();
    const behind = sky.mirrored(normalize((positionWorld as Node).sub(cameraPosition)), float(0.01));
    return vec4(mix(behind, drawn.rgb, fade), farness);
  })();
}

/** One material per part, for the whole flock: each gull's own pose comes with it (perObject). */
export type GullMaterials = Map<string, THREE.Material>;

type Pair = { value: THREE.Vector2 };

interface WingUniforms {
  uShoulder: { value: THREE.Vector3 };
  uBase: { value: number };
  uElbow: { value: number };
  uWrist: { value: number };
  uRoll: Pair;
  uArmTurn: Pair;
  uForearmTurn: Pair;
  uHandTurn: Pair;
  uHandLift: Pair;
  uChord: Pair;
  uThick: Pair;
  uSpan: Pair;
  uDroop: Pair;
  uLayer: Pair;
  uSpanLength: { value: number };
}

export interface GullRig {
  wings: WingUniforms;
  foot: { uAnkle: { value: THREE.Vector2 }; uFoot: { value: number } };
  neck: THREE.Group;
  /** Where the neck pivot sits at rest (preening carries it). */
  neckRest: THREE.Vector3;
  hips: THREE.Group;
  /**
   * Below the model's origin, at scale 1: the soles when standing (feet flat),
   * the belly with the legs tucked.
   */
  feet: number;
  belly: number;
  /** 1 near … 0 gone into the haze. */
  fade: number;
}

export interface GullPose {
  /** 0 gliding … 1 a full wingbeat; `phase` is where in the beat (radians). */
  beat: number;
  phase: number;
  /** 0 an ordinary wingbeat … 1 the deep strokes of a take-off. */
  strong: number;
  /** 0 … 1: the wings held up (just landed, about to take off). */
  raise: number;
  /** 0 open … 1 folded, each wing (right, left). */
  fold: number;
  /** Gliding: 0 wings open … 1 swept back at the wrists. */
  flex: number;
  /** The wind in the feathers: a small lift of the hands, signed. */
  ripple: number;
  /** 0 tucked … 1 down; `reach` swings them forward to land; `stand` sets the feet flat. */
  legs: number;
  reach: number;
  stand: number;
  dip: number;
  /** 0 … 1: preening, on one side (`preenSide`), at one spot (PREEN_REACH): the wing is lifted from the side for it. */
  preen: number;
  preenSide: number;
  preenSpot: PreenSpot;
  /** Small quick turns of the head (nibbling, preening), and the preened wing's shiver (radians). */
  nibble: number;
  shiver: number;
  /** 0 … 1: resting (perched or floating), the head held up. */
  rest: number;
  /** Small turns of the head while resting (looking round), radians. */
  look: number;
}

/**
 * Prepares one gull: its own materials (each gull fades on its own), the wing
 * and foot shaders, and the pivots. Measures the parts, so nothing depends on
 * the file's exact numbers. Call on a fresh clone, all in one place (built in
 * the same memo).
 */
export function rigGull(model: THREE.Object3D, shared: GullMaterials, sky: SkyLight): GullRig {
  const meshes: THREE.Mesh[] = [];
  model.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) meshes.push(child as THREE.Mesh);
  });
  model.updateMatrixWorld(true);
  // three makes repeated names unique ("feet_feet1_0", "feet_feet1_0_1").
  const named = (name: string) => meshes.filter((mesh) => mesh.name === name || mesh.name.startsWith(`${name}_`));
  const bounds = (name: string) => named(name).reduce((box, mesh) => box.union(new THREE.Box3().setFromObject(mesh)), new THREE.Box3());
  const body = bounds("body1_body_0");
  const head = bounds("body1_head_0");
  const feet = bounds("feet_feet1_0");
  const point = new THREE.Vector3();
  const pointsOf = (name: string, each: (p: THREE.Vector3) => void) => {
    for (const mesh of named(name)) {
      const position = mesh.geometry.getAttribute("position");
      for (let i = 0; i < position.count; i++) each(point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrix));
    }
  };

  // The shoulder at the body's side, at the wing's height there, on its leading
  // edge; the wing's raise and its length (to the primaries' tips) from its points.
  const shoulderX = body.max.x * 0.8;
  let shoulderY = 0;
  let shoulderZ = -Infinity;
  let atShoulder = 0;
  let tipX = 0;
  const wingPoints: Array<[number, number]> = [];
  pointsOf("body1_wing_0", (p) => {
    const x = Math.abs(p.x);
    wingPoints.push([x, p.y]);
    tipX = Math.max(tipX, x);
    if (Math.abs(x - shoulderX) < 0.05) {
      shoulderY += p.y;
      shoulderZ = Math.max(shoulderZ, p.z);
      atShoulder++;
    }
  });
  shoulderY = atShoulder ? shoulderY / atShoulder : body.max.y;
  if (!Number.isFinite(shoulderZ)) shoulderZ = 0;
  const tip = wingPoints.filter(([x]) => x > tipX - 0.08);
  const tipY = tip.reduce((sum, [, y]) => sum + y, 0) / Math.max(1, tip.length);
  const base = Math.atan2(tipY - shoulderY, tipX - shoulderX);
  let span = 0;
  pointsOf("wings_feeathers_0", (p) => {
    span = Math.max(span, (Math.abs(p.x) - shoulderX) * Math.cos(base) + (p.y - shoulderY) * Math.sin(base));
  });

  const pair = () => ({ value: new THREE.Vector2() });
  const wings: WingUniforms = {
    uShoulder: { value: new THREE.Vector3(shoulderX, shoulderY, shoulderZ) },
    uBase: { value: base },
    // A gull's wing: the arm about a quarter of its length, the forearm a little
    // more, the hand and its primaries the rest.
    uElbow: { value: span * 0.25 },
    uWrist: { value: span * 0.53 },
    uRoll: pair(),
    uArmTurn: pair(),
    uForearmTurn: pair(),
    uHandTurn: pair(),
    uHandLift: pair(),
    uChord: { value: new THREE.Vector2(1, 1) },
    uThick: { value: new THREE.Vector2(1, 1) },
    uSpan: { value: new THREE.Vector2(1, 1) },
    uDroop: pair(),
    uLayer: pair(),
    uSpanLength: { value: span },
  };
  wings.uRoll.value.set(base, base);

  // The ankle: where the leg's shank meets the foot, a third of the way up from the toes.
  const ankleY = feet.min.y + 0.36 * (feet.max.y - feet.min.y);
  let ankleZ = 0;
  let atAnkle = 0;
  pointsOf("feet_feet1_0", (p) => {
    if (Math.abs(p.y - ankleY) < 0.025) {
      ankleZ += p.z;
      atAnkle++;
    }
  });
  ankleZ = atAnkle ? ankleZ / atAnkle : feet.min.z;
  const foot = { uAnkle: { value: new THREE.Vector2(ankleY, ankleZ) }, uFoot: { value: 0 } };

  for (const mesh of meshes) {
    mesh.frustumCulled = false;
    // Captured before the feet move under the hips pivot: the shaders work in the model's space.
    mesh.userData.nodeScale = mesh.scale.x;
    mesh.userData.nodeOffset = mesh.position.clone();
    const part = /^(wings_feeathers_0|body1_wing_0)/.test(mesh.name) ? "wing" : /^feet_feet1_0/.test(mesh.name) ? "foot" : /^eye/.test(mesh.name) ? "eye" : "body";
    const source = mesh.material as THREE.MeshStandardMaterial;
    const key = `${part}|${source.name}|${source.uuid}`;
    let material = shared.get(key);
    if (!material) {
      const made = toNodeMaterial(source);
      made.transparent = false;
      // Feathers are matte: the file's glossy finish (roughness 0.3 to 0.45)
      // mirrored the bright sky and washed the bird out to a pale sheen.
      if (part !== "eye") made.roughness = Math.max(made.roughness, 0.8);
      made.envMapIntensity = 0.85;
      if (part === "wing") dressWing(made);
      if (part === "foot") dressFoot(made);
      addFade(made, sky);
      shared.set(key, (material = made));
    }
    mesh.material = material;
  }

  // The standing gull's soles: the lowest point of the feet once turned flat.
  let sole = Infinity;
  pointsOf("feet_feet1_0", (p) => {
    const a = FOOT_FLAT * (1 - THREE.MathUtils.smoothstep(p.y, ankleY - 0.035, ankleY + 0.015));
    sole = Math.min(sole, ankleY + (p.y - ankleY) * Math.cos(a) - (p.z - ankleZ) * Math.sin(a));
  });

  // The pivots: the neck (low at the back of the head) and the hips (the top of the legs).
  const neck = new THREE.Group();
  neck.position.set(0, head.min.y + 0.3 * (head.max.y - head.min.y), head.min.z + 0.08 * (head.max.z - head.min.z));
  const hips = new THREE.Group();
  hips.position.set(0, feet.max.y, feet.max.z - 0.12 * (feet.max.z - feet.min.z));
  model.add(neck, hips);
  model.updateMatrixWorld(true);
  // attach() keeps each part where it is, its quantization transform included.
  for (const mesh of [...named("body1_head_0"), ...named("eye_eye1_0")]) neck.attach(mesh);
  for (const mesh of named("feet_feet1_0")) hips.attach(mesh);
  neck.rotation.order = "YXZ";
  // The head is a separate part, open where it meets the body: turned far round
  // (preening) the opening showed. A small ball of feathers at the joint, on the
  // body, fills it, as a neck would.
  let neckMaterial = shared.get("neck");
  if (!neckMaterial) {
    const made = new THREE.MeshStandardNodeMaterial({ color: NECK_BALL.color, roughness: 0.85, envMapIntensity: 0.85 });
    addFade(made, sky);
    shared.set("neck", (neckMaterial = made));
  }
  const neckBall = new THREE.Mesh(NECK_BALL.geometry, neckMaterial);
  neckBall.position.copy(neck.position);
  neckBall.scale.set(0.42 * (head.max.x - head.min.x), 0.36 * (head.max.y - head.min.y), 0.42 * (head.max.x - head.min.x));
  neckBall.frustumCulled = false;
  model.add(neckBall);
  // And one on the head's own opening, travelling with it.
  const headBall = new THREE.Mesh(NECK_BALL.geometry, neckMaterial);
  headBall.position.set(0, (head.min.y + head.max.y) / 2 - neck.position.y, head.min.z + 0.02 - neck.position.z);
  headBall.scale.copy(neckBall.scale);
  headBall.frustumCulled = false;
  neck.add(headBall);

  const rig: GullRig = { wings, foot, neck, neckRest: neck.position.clone(), hips, feet: Number.isFinite(sole) ? -sole : -feet.min.y, belly: -body.min.y, fade: 1 };
  model.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) child.userData.rig = rig;
  });
  return rig;
}

const lerp = THREE.MathUtils.lerp;

/** The neck's ball: one shape for every gull, in the body's own colour (its texture's mean). */
const NECK_BALL = {
  get geometry() {
    neckBallGeometry ??= new THREE.SphereGeometry(1, 14, 10);
    return neckBallGeometry;
  },
  color: new THREE.Color("#bcb3a3"),
};
let neckBallGeometry: THREE.SphereGeometry | null = null;

/** Sets a gull's pose for this frame. */
export function poseGull(rig: GullRig, pose: GullPose) {
  const w = rig.wings;
  const beat = pose.beat;
  const strong = pose.strong;
  const up = Math.cos(pose.phase); // > 0 on the upstroke
  const center = lerp(BEAT_CENTER, STRONG_CENTER, strong);
  const swing = lerp(BEAT_SWING, STRONG_SWING, strong);
  // The open wing, from the glide (held up if raised) and the wingbeat.
  const held = lerp(GLIDE_ARM, RAISED_ARM, pose.raise);
  const arm = held * (1 - beat) + (center + swing * Math.sin(pose.phase)) * beat;
  const handLift = (HAND_SWING * Math.sin(pose.phase - HAND_LAG) * beat + 0.18 * pose.raise) + pose.ripple;
  // The upstroke tucks the hand in a little (elbow forward, hand back); taking
  // off, the downstroke reaches forward. Gliding, the wrists sweep back.
  const tuck = beat * Math.max(0, up) * (0.55 - 0.2 * strong);
  const reachForward = beat * strong * Math.max(0, -up) * 0.3;
  const armTurn = -0.12 * pose.flex - reachForward;
  const forearmTurn = -0.3 * tuck;
  const handTurn = 0.45 * pose.flex + 0.75 * tuck;

  for (let side = 0; side < 2; side++) {
    // side 0: the right wing (x > 0, preenSide +1).
    // (Into the breast, the wings stay folded.)
    const preened = pose.preen * (pose.preenSpot === 2 ? 0 : 1) * (side === 0 ? (pose.preenSide > 0 ? 1 : 0) : pose.preenSide < 0 ? 1 : 0);
    // A preened wing comes a little away from the body, its tip lowered, and
    // shivers as the bill works through the feathers.
    const fold = pose.fold * (1 - 0.08 * preened);
    const set = (pair: Pair, value: number) => (side === 0 ? (pair.value.x = value) : (pair.value.y = value));
    set(w.uRoll, lerp(arm, FOLD.roll - (0.3 + pose.shiver) * preened, fold));
    set(w.uArmTurn, lerp(armTurn, FOLD.arm, Math.pow(fold, 0.8)));
    set(w.uForearmTurn, lerp(forearmTurn, FOLD.forearm, fold));
    set(w.uHandTurn, lerp(handTurn, FOLD.hand, Math.pow(fold, 1.2)));
    set(w.uHandLift, handLift * (1 - fold));
    set(w.uChord, lerp(1, FOLD.chord, fold));
    set(w.uThick, lerp(1, FOLD.thick, fold));
    set(w.uSpan, lerp(1, FOLD.span, fold));
    set(w.uDroop, FOLD.droop * fold);
    set(w.uLayer, fold);
  }

  // The legs: tucked, down, reaching forward to land; the feet flat to stand.
  rig.hips.rotation.x = LEGS_TUCK * (1 - pose.legs) + LEGS_REACH * pose.reach;
  rig.hips.scale.setScalar(LEGS_TUCKED_SCALE + (1 - LEGS_TUCKED_SCALE) * pose.legs);
  rig.foot.uFoot.value = FOOT_FLAT * Math.max(pose.stand, 0.45 * pose.reach);
  // Resting, the head is held up on its neck; feeding, it goes under.
  // Preening, the neck carries the head back over the shoulder (or down to the
  // breast), the head turns round, tilts and reaches into the feathers, and
  // works through them in small quick turns and twists (not nods).
  const headUp = HEAD_UP * pose.rest * (1 - pose.preen) * (1 - pose.dip);
  const side = pose.preenSide;
  const reach = PREEN_REACH[pose.preenSpot];
  const p = pose.preen;
  rig.neck.position.set(
    rig.neckRest.x + side * reach.shift[0] * p,
    rig.neckRest.y + reach.shift[1] * p,
    rig.neckRest.z + reach.shift[2] * p
  );
  rig.neck.rotation.set(
    0.85 * pose.dip + reach.down * p + 0.2 * pose.nibble - headUp,
    side * reach.turn * p + 0.8 * pose.nibble + pose.look,
    side * reach.tilt * p + 0.6 * pose.nibble
  );
}
