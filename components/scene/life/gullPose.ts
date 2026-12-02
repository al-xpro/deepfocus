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

import * as THREE from "three";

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

const WING_DECLARATIONS = /* glsl */ `
  uniform vec3 uShoulder;
  uniform vec3 uNodeOffset;
  uniform float uNodeScale;
  uniform float uBase;
  uniform float uElbow;
  uniform float uWrist;
  // Each pair: (the right wing, x > 0; the left wing).
  uniform vec2 uRoll;
  uniform vec2 uArmTurn;
  uniform vec2 uForearmTurn;
  uniform vec2 uHandTurn;
  uniform vec2 uHandLift;
  uniform vec2 uChord;
  uniform vec2 uThick;
  uniform vec2 uSpan;
  uniform vec2 uDroop;
  uniform vec2 uLayer;
  uniform float uSpanLength;
  varying float vMantle;
  varying float vTip;

  mat3 turnY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
  mat3 turnX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
  mat3 turnZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }

  // Poses one point of a wing, in the model's own space; \`turn\` gets the blended
  // rotation, for the normal. Mirrored: the left wing is posed as a right one.
  vec3 poseWing(vec3 p, out mat3 turn, out float side) {
    side = p.x >= 0.0 ? 1.0 : -1.0;
    bool right = side > 0.0;
    vec3 rel = vec3(abs(p.x) - uShoulder.x, p.y - uShoulder.y, p.z - uShoulder.z);
    // The model's raised wing, levelled: x along the span, y its thickness, z the chord.
    mat3 level = turnZ(-uBase);
    vec3 r = level * rel;
    float s = r.x;
    float root = smoothstep(-0.04, 0.14, s);
    r.z *= mix(1.0, right ? uChord.x : uChord.y, root);
    r.y *= mix(1.0, right ? uThick.x : uThick.y, root);
    float toForearm = smoothstep(uElbow - 0.07, uElbow + 0.07, s);
    float toHand = smoothstep(uWrist - 0.07, uWrist + 0.07, s);
    float wArm = 1.0 - toForearm;
    float wForearm = toForearm - toHand;
    float wHand = toHand;
    // Folding, the wing shortens as its feathers slide over one another.
    float k = right ? uSpan.x : uSpan.y;
    r.x *= mix(1.0, k, root);
    float elbowAt = uElbow * k;
    float wristAt = uWrist * k;
    mat3 arm = turnX(right ? uDroop.x : uDroop.y) * turnZ(right ? uRoll.x : uRoll.y) * turnY(right ? uArmTurn.x : uArmTurn.y);
    mat3 forearm = arm * turnY(right ? uForearmTurn.x : uForearmTurn.y);
    mat3 hand = forearm * turnY(right ? uHandTurn.x : uHandTurn.y) * turnZ(right ? uHandLift.x : uHandLift.y);
    vec3 elbow = arm * vec3(elbowAt, 0.0, 0.0);
    vec3 wrist = elbow + forearm * vec3(wristAt - elbowAt, 0.0, 0.0);
    // Folded, the bones lie over one another: each a little further out.
    float layer = right ? uLayer.x : uLayer.y;
    vec3 q = wArm * (arm * r)
      + wForearm * (elbow + forearm * (r - vec3(elbowAt, 0.0, 0.0) + vec3(0.0, 0.012 * layer, 0.0)))
      + wHand * (wrist + hand * (r - vec3(wristAt, 0.0, 0.0) + vec3(0.0, 0.03 * layer, 0.0)));
    turn = (wArm * arm + wForearm * forearm + wHand * hand) * level;
    turn = mat3(1.0) + (turn - mat3(1.0)) * root;
    vec3 posed = vec3(uShoulder.x + q.x, uShoulder.y + q.y, uShoulder.z + q.z);
    vec3 result = mix(vec3(abs(p.x), p.y, p.z), posed, root);
    result.x *= side;
    return result;
  }

  // The model's quantized positions carry a scale and an offset on their node:
  // the wing is posed in the model's own space.
  vec3 toModel(vec3 local) { return local * uNodeScale + uNodeOffset; }
`;

const WING_NORMAL = /* glsl */ `
  #include <beginnormal_vertex>
  {
    mat3 turn;
    float side;
    poseWing(toModel(position), turn, side);
    vec3 n = objectNormal;
    n.x *= side;
    n = turn * n;
    n.x *= side;
    objectNormal = n;
  }
`;

const WING_POSE = /* glsl */ `
  #include <begin_vertex>
  {
    mat3 turn;
    float side;
    vec3 model = toModel(transformed);
    // Where on the wing (for its colour): the wing itself, not the body or the tail, and its tip.
    vec3 rel = vec3(abs(model.x) - uShoulder.x, model.y - uShoulder.y, model.z - uShoulder.z);
    float span = (turnZ(-uBase) * rel).x;
    vMantle = smoothstep(-0.04, 0.14, span);
    vTip = smoothstep(0.74, 0.97, span / uSpanLength);
    vec3 p = poseWing(model, turn, side);
    transformed = (p - uNodeOffset) / uNodeScale;
  }
`;

/**
 * The model's wings are as white as its body; a gull's are not: a pale grey
 * mantle over the wing and dark tips to the primaries. Folded, that grey is
 * what shows the wing against the white body.
 */
const WING_COLOR = /* glsl */ `
  #include <map_fragment>
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.66, 0.71, 0.78), vMantle) * mix(1.0, 0.28, vTip);
`;

const FOOT_DECLARATIONS = /* glsl */ `
  uniform vec3 uNodeOffset;
  uniform float uNodeScale;
  uniform vec2 uAnkle;
  uniform float uFoot;
  vec3 poseFoot(vec3 p, out float w) {
    // Below the ankle, the foot turns about it (an axis along x).
    w = 1.0 - smoothstep(uAnkle.x - 0.035, uAnkle.x + 0.015, p.y);
    float a = uFoot * w;
    float c = cos(a), s = sin(a);
    vec2 yz = p.yz - uAnkle;
    p.yz = uAnkle + vec2(yz.x * c - yz.y * s, yz.x * s + yz.y * c);
    return p;
  }
`;

const FOOT_NORMAL = /* glsl */ `
  #include <beginnormal_vertex>
  {
    float w;
    poseFoot(position * uNodeScale + uNodeOffset, w);
    float a = uFoot * w;
    float c = cos(a), s = sin(a);
    objectNormal.yz = vec2(objectNormal.y * c - objectNormal.z * s, objectNormal.y * s + objectNormal.z * c);
  }
`;

const FOOT_POSE = /* glsl */ `
  #include <begin_vertex>
  {
    float w;
    transformed = (poseFoot(transformed * uNodeScale + uNodeOffset, w) - uNodeOffset) / uNodeScale;
  }
`;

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
  /** Every material, for fading into the haze. */
  materials: THREE.Material[];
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
export function rigGull(model: THREE.Object3D): GullRig {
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

  const materials: THREE.Material[] = [];
  for (const mesh of meshes) {
    mesh.frustumCulled = false;
    // Solid until it fades into the haze (Gulls.tsx turns blending on then).
    // Feathers are matte: the file's glossy finish (roughness 0.3 to 0.45)
    // mirrored the bright sky and washed the bird out to a pale sheen.
    const material = (mesh.material as THREE.MeshStandardMaterial).clone();
    material.transparent = false;
    if (!/^eye/.test(mesh.name)) material.roughness = Math.max(material.roughness, 0.8);
    material.envMapIntensity = 0.85;
    // Captured before the feet move under the hips pivot: the shaders work in the model's space.
    const node = { uNodeScale: { value: mesh.scale.x }, uNodeOffset: { value: mesh.position.clone() } };
    if (/^(wings_feeathers_0|body1_wing_0)/.test(mesh.name)) {
      material.side = THREE.DoubleSide;
      material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, wings, node);
        shader.vertexShader = `${WING_DECLARATIONS}\n${shader.vertexShader}`
          .replace("#include <beginnormal_vertex>", WING_NORMAL)
          .replace("#include <begin_vertex>", WING_POSE);
        shader.fragmentShader = `varying float vMantle;\nvarying float vTip;\n${shader.fragmentShader}`.replace("#include <map_fragment>", WING_COLOR);
      };
    } else if (/^feet_feet1_0/.test(mesh.name)) {
      material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, foot, node);
        shader.vertexShader = `${FOOT_DECLARATIONS}\n${shader.vertexShader}`
          .replace("#include <beginnormal_vertex>", FOOT_NORMAL)
          .replace("#include <begin_vertex>", FOOT_POSE);
      };
    }
    mesh.material = material;
    materials.push(material);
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
  const neckBall = new THREE.Mesh(NECK_BALL.geometry, new THREE.MeshStandardMaterial({ color: NECK_BALL.color, roughness: 0.85, envMapIntensity: 0.85 }));
  neckBall.position.copy(neck.position);
  neckBall.scale.set(0.42 * (head.max.x - head.min.x), 0.36 * (head.max.y - head.min.y), 0.42 * (head.max.x - head.min.x));
  neckBall.frustumCulled = false;
  model.add(neckBall);
  materials.push(neckBall.material);
  // And one on the head's own opening, travelling with it.
  const headBall = new THREE.Mesh(NECK_BALL.geometry, neckBall.material);
  headBall.position.set(0, (head.min.y + head.max.y) / 2 - neck.position.y, head.min.z + 0.02 - neck.position.z);
  headBall.scale.copy(neckBall.scale);
  headBall.frustumCulled = false;
  neck.add(headBall);

  return { wings, foot, neck, neckRest: neck.position.clone(), hips, feet: Number.isFinite(sole) ? -sole : -feet.min.y, belly: -body.min.y, materials };
}

const mix = THREE.MathUtils.lerp;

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
  const center = mix(BEAT_CENTER, STRONG_CENTER, strong);
  const swing = mix(BEAT_SWING, STRONG_SWING, strong);
  // The open wing, from the glide (held up if raised) and the wingbeat.
  const held = mix(GLIDE_ARM, RAISED_ARM, pose.raise);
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
    set(w.uRoll, mix(arm, FOLD.roll - (0.3 + pose.shiver) * preened, fold));
    set(w.uArmTurn, mix(armTurn, FOLD.arm, Math.pow(fold, 0.8)));
    set(w.uForearmTurn, mix(forearmTurn, FOLD.forearm, fold));
    set(w.uHandTurn, mix(handTurn, FOLD.hand, Math.pow(fold, 1.2)));
    set(w.uHandLift, handLift * (1 - fold));
    set(w.uChord, mix(1, FOLD.chord, fold));
    set(w.uThick, mix(1, FOLD.thick, fold));
    set(w.uSpan, mix(1, FOLD.span, fold));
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
