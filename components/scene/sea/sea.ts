import * as THREE from "three/webgpu";
import { cameraPosition, clamp, dFdx, dFdy, dot, exp, float, Fn, If, length, max, min, mix, normalize, positionLocal, positionWorld, pow, reflect, reflector, saturate, screenSize, screenUV, smoothstep, sqrt, texture, uniform, varyingProperty, vec2, vec3, vec4 } from "three/tsl";
import { cloudShade } from "../clouds";
import { hazeAt } from "../landMaterial";
import { shadeOnSea } from "../landShadows";
import { luma, noise, type Node } from "../nodes";
import { quality } from "../quality";
import { hazeToward, skyLights, type SkyLight } from "../skyLight";
import { SeaExtras } from "./extras";
import { sheltered } from "./shelter";
import { surfOn } from "./shoreNodes";
import { PATCHES } from "./spectrum";
import { RING_GROWTH, RING_SCALE, type Waves } from "./waves";

// The sea's surface: a disc of rings around the viewer, moved by the swell and the
// waves, and shaded in every pixel with all three fields. What a pixel is too big to
// show (far off, the ripples; farther, the waves) isn't dropped: its slopes widen the
// sun's glitter and blur the reflection, as they do at sea.
//
// Reflections: the sky, looked up in the direction each wave really mirrors, and in
// front of it the land, from a mirror image with nothing but the land in it.
//
// The water's color, its glitter and the light in its crests are those of vgpu's
// realistic-ocean example (microfacet-water; MIT, © 2025 Vercel, Inc.).

const { rings: RINGS, segments: SEGMENTS } = quality;

/** The example's deep blue-green water, and the paler water around foam (linear light). */
const SCATTER = [0.0028, 0.0145, 0.019] as const;
const BUBBLES = [0.02, 0.07, 0.065] as const;
/** Under a storm: sand and air stirred up in it. */
const CHURNED = [0.0042, 0.0165, 0.0135] as const;
const ROUGHNESS = 0.2;
/** The ripples, steeper than simulated: real water has finer ones still, which roughen it. */
const RIPPLES = 1.5;
/** How much of the slopes' spread the land's reflection is filtered by. */
const SOFTNESS = 1.3;
/** Half of the sea's own light is lost to the air at this distance. */
const HAZE_DISTANCE = 5000;

function rings() {
  const position = new Float32Array((RINGS + 1) * SEGMENTS * 3);
  for (let ring = 0; ring <= RINGS; ring++) {
    const radius = RING_SCALE * (Math.pow(RING_GROWTH, ring) - 1);
    for (let segment = 0; segment < SEGMENTS; segment++) {
      const angle = (segment / SEGMENTS) * Math.PI * 2;
      position.set([Math.cos(angle) * radius, 0, Math.sin(angle) * radius], (ring * SEGMENTS + segment) * 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geometry.setIndex(triangles(1));
  return geometry;
}

/** The rings' triangles, over every `step`th ring and point (both counts divide by 2). */
function triangles(step: 1 | 2) {
  const index = new Uint32Array((RINGS / step) * (SEGMENTS / step) * 6);
  const out = step * SEGMENTS;
  let i = 0;
  for (let ring = 0; ring < RINGS; ring += step) {
    for (let segment = 0; segment < SEGMENTS; segment += step) {
      const a = ring * SEGMENTS + segment;
      const b = ring * SEGMENTS + ((segment + step) % SEGMENTS);
      index.set([a, b, a + out, b, b + out, a + out], i);
      i += 6;
    }
  }
  return new THREE.BufferAttribute(index, 1);
}

export class SeaSurface {
  readonly mesh: THREE.Mesh;
  /** Where the mirror lies: the sea at rest. */
  readonly level = new THREE.Object3D();
  /** The light that glitters: the sun's, or at night the moon's. */
  readonly light = uniform(new THREE.Vector3());
  readonly toLight = uniform(new THREE.Vector3(0, 1, 0));
  readonly seaFog = uniform(0);
  readonly mist = uniform(0);
  /** The season's color in the water (season.ts), times the water's own. */
  readonly season = uniform(new THREE.Vector3(1, 1, 1));
  /** 0 … 1: churned up, the water goes a darker, murkier green. */
  readonly storm = uniform(0);
  /** Half the lens's height, as a tangent: how far a slope moves a reflection on screen. */
  readonly lens = uniform(0.52);
  /** The rain's rings, splashes, ice, summer's foam and plankton. */
  readonly extras = new SeaExtras();
  private readonly mirror: Node;

  constructor(waves: Waves, sky: SkyLight) {
    this.level.rotation.x = -Math.PI / 2;
    this.level.updateMatrixWorld(true);
    this.mirror = reflector({ target: this.level, resolutionScale: quality.mirror, generateMipmaps: true, bounces: false, samples: 4 });

    const vRest: Node = varyingProperty("vec2", "vRest");
    const vOpen: Node = varyingProperty("float", "vOpen");

    const material = new THREE.NodeMaterial();
    material.fog = false;
    material.positionNode = Fn(() => {
      const at = (positionLocal as Node).xz;
      const rest = at.add(waves.eye).toVar();
      vRest.assign(rest);
      vOpen.assign(sheltered(rest));
      return vec3(rest.x, 0, rest.y).add(waves.carried(rest, length(at)));
    })();
    material.colorNode = Fn(() => this.shade(waves, sky, vRest, vOpen))();

    this.mesh = new THREE.Mesh(rings(), material);
    this.mesh.frustumCulled = false;
  }

  /** The mirror sees the land alone: the sky is looked up, not mirrored. */
  mirrorOnly(camera: THREE.Camera, layer: number) {
    const { reflector: mirror } = this.mirror;
    const eye = mirror.getVirtualCamera(camera);
    eye.layers.set(layer);
    mirror.getRenderTarget(eye).texture.anisotropy = 16;
  }

  /** The mirror as the view `camera` sees it. */
  mirrorView(camera: THREE.Camera) {
    const { reflector: mirror } = this.mirror;
    const eye: THREE.Camera = mirror.getVirtualCamera(camera);
    return { camera: eye, target: mirror.getRenderTarget(eye) as THREE.RenderTarget };
  }

  /** A quarter of the points, before the first frame: for a browser with no GPU (softwareGpu.ts). */
  coarser() {
    this.mesh.geometry.setIndex(triangles(2));
  }

  /** Before `mirrorOnly`: the mirror's image is made there. */
  mirrorSamples(samples: number) {
    this.mirror.reflector.samples = samples;
  }

  private shade(waves: Waves, sky: SkyLight, vRest: Node, vOpen: Node): Node {
    const rest = vRest.toVar();
    const toEye = (cameraPosition as Node).sub(positionWorld).toVar();
    const distance = length(toEye).toVar();
    const view = toEye.div(distance).toVar();

    // How much water this pixel covers: across, along, and between.
    const across = length(dFdx(rest)).toVar();
    const along = length(dFdy(rest)).toVar();
    const long = max(across, along).toVar();
    const area = sqrt(max(across.mul(along), 1e-8)).toVar();
    const mean = sqrt(area.mul(long)).toVar();
    const texel = PATCHES.map((patch) => patch / 256);
    const weights = [
      smoothstep(texel[0] * 2, texel[0] * 6, mean).oneMinus().toVar(),
      smoothstep(texel[1] * 4, texel[1] * 32, area).oneMinus().toVar(),
      smoothstep(texel[2] * 4, texel[2] * 32, mean).oneMinus().toVar(),
    ];

    const slope = vec2(0).toVar();
    const squeeze = vec2(1).toVar();
    const lost = float(0).toVar();
    const reads: Array<{ slopes: Node; calm: Node; variance: Node }> = [];
    PATCHES.forEach((patch, field) => {
      const read = (texture(waves.slopes[field].texture, rest.div(patch).add(0.5 / 256)) as Node).toVar();
      const gain = field === 2 ? RIPPLES : 1;
      const calm: Node = field === 2 ? mix(float(0.6), float(1), vOpen) : vOpen;
      const weight = weights[field].mul(calm).toVar();
      slope.addAssign(read.xy.mul(weight).mul(gain));
      if (field < 2) squeeze.addAssign(read.zw.mul(weight).mul(waves.choppy));
      const variance = ([waves.slopeVariance.x, waves.slopeVariance.y, waves.slopeVariance.z][field] as Node).mul(gain * gain);
      reads.push({ slopes: read.xy.mul(gain), calm, variance });
      lost.addAssign(variance.mul(calm).mul(calm).mul(weights[field].mul(weights[field]).oneMinus()));
    });
    // Ice stills the water it lies on; rings spread on what's open.
    const ice = this.extras.ice(rest, mean).toVar();
    slope.mulAssign(ice.x.mul(0.85).oneMinus());
    const rain = this.extras.rainRings(rest, distance).toVar();
    // Surf where the sea meets the land.
    const surf = surfOn(rest, mean).mul(ice.x.oneMinus()).toVar();
    slope.addAssign(surf.yz);
    const rings = this.extras.ripples(rest).toVar();
    slope.subAssign(rings.add(rain.mul(0.45)).mul(ice.x.oneMinus()));
    slope.divAssign(max(squeeze, vec2(0.35)));
    const jacobian = squeeze.x.mul(squeeze.y).toVar();
    const normal = normalize(vec3(slope.x.negate(), 1, slope.y.negate())).toVar();
    const facing = max(dot(normal, view), 0.0).toVar();

    const schlick = (cosine: Node): Node => pow(cosine.oneMinus(), 5).mul(0.98).add(0.02);
    const fresnel = schlick(max(facing, 1e-4)).toVar();

    // The sky, mirrored by the pixel's own slope, and by facets leaning as far as the
    // slopes it doesn't show: far water scatters the sky instead of shining like glass.
    const skySlope = vec2(0).toVar();
    const skyLost = float(0).toVar();
    reads.forEach(({ slopes, calm, variance }, field) => {
      const early = [weights[0], smoothstep(texel[1], texel[1] * 3, area).oneMinus(), smoothstep(texel[2], texel[2] * 3, mean).oneMinus()][field] as Node;
      const keep = early.toVar();
      skySlope.addAssign(slopes.mul(calm).mul(keep));
      skyLost.addAssign(variance.mul(calm).mul(calm).mul(keep.mul(keep).oneMinus()));
    });
    const spread = sqrt(skyLost).toVar();
    const mean3 = normalize(vec3(skySlope.x.negate(), 1, skySlope.y.negate())).toVar();
    const reflection = vec3(0).toVar();
    const seenFacets = float(0).toVar();
    const wobble = max(length(dFdx(mean3)), length(dFdy(mean3)));
    // Looking down into the sea, its wrinkles mix a wide piece of sky: clouds keep no edges there.
    const blur = spread.add(wobble.mul(1.5)).add(smoothstep(0.05, 0.45, facing).mul(0.55)).add(0.006).toVar();
    for (const [x, z] of quality.facets) {
      const facet = normalize(mean3.sub(vec3(x, 0, z).mul(spread))).toVar();
      const toward = max(dot(facet, view), 0).toVar();
      const ray = (reflect(view.negate(), facet) as Node).toVar();
      const share = toward.add(0.001).toVar();
      reflection.addAssign(sky.mirrored(normalize(vec3(ray.x, max(ray.y, 0.01), ray.z)), blur).mul(schlick(max(toward, 1e-4))).mul(share));
      seenFacets.addAssign(share);
    }
    reflection.divAssign(seenFacets);
    // The rain roughens it too: it mirrors less of that sky.
    reflection.mulAssign(mix(vec3(1), vec3(0.62, 0.72, 0.68), this.storm as Node));

    // The land in front of that sky. A slope turns the reflected ray by twice its own
    // angle: up and down the picture for a face toward the eye, far less sideways.
    const ahead: Node = (normalize((view as Node).xz.negate().add(vec2(1e-5, 0))) as Node).toVar();
    const lean = dot(skySlope, ahead);
    const side: Node = dot(skySlope, vec2(ahead.y.negate(), ahead.x));
    const narrow: Node = (view.y as Node).mul((screenSize as Node).y.div((screenSize as Node).x));
    const shift: Node = vec2(side.mul(narrow).mul(-1), lean).div(this.lens).toVar();
    const mirrorAt: Node = ((screenUV as Node).flipX().add(shift) as Node).toVar();
    // As blurred as the slopes are spread, and as far as neighbouring pixels look apart (or it
    // sparkles): tall and narrow, as water draws a reflection out. Filtered along its length: a
    // square blur as wide averaged a rock into a texel or two, stronger or fainter as it met
    // their grid, and its reflection flickered when the view turned fast.
    const [right, down] = [dFdx(mirrorAt), dFdy(mirrorAt)] as Node[];
    const soft: Node = vec2(narrow, 1).mul(spread.div(this.lens).mul(SOFTNESS));
    const wide: Node = sqrt(right.mul(right).add(down.mul(down)).add(soft.mul(soft))).toVar();
    this.mirror.uvNode = mirrorAt;
    this.mirror.gradNode = [vec2(wide.x, 0), vec2(0, wide.y)];
    const mirrored = this.mirror.toVar();
    reflection.assign(reflection.mul(saturate(mirrored.a).oneMinus()).add(mirrored.rgb.mul(fresnel)));

    // Foam first: the water around it is paler, full of bubbles.
    const left = waves.foam.sample(rest.div(PATCHES[0])).x;
    const folding = saturate(float(0.68).sub(jacobian).div(0.2)).mul(waves.whitecaps);
    const broken = saturate(max(left, folding)).mul(vOpen).toVar();
    const density = max(broken, surf.x).toVar();

    // The sun's light, or at night the moon's, that gets here between the clouds and past the land.
    const shade = cloudShade(rest, waves.eye, this.toLight).mul(shadeOnSea(positionWorld as Node)).toVar();
    const sunlight = (this.light as Node).mul(shade).toVar();

    // The water itself: the light that goes in and comes back.
    const lit = saturate(dot(normal, this.toLight)).toVar();
    const churned = this.storm as Node;
    const scatter = mix(vec3(...SCATTER).mul(this.season), vec3(...CHURNED), churned).add(vec3(...BUBBLES).mul(saturate(max(broken, surf.x.mul(0.4)).mul(1.6))));
    const body = scatter.mul(sky.ambient.add(sunlight.mul(lit).div(Math.PI))).toVar();
    // At night the water keeps a deep blue of its own, as eyes used to the dark see it.
    body.addAssign(vec3(0.003, 0.0085, 0.02).mul(skyLights.night));
    // Light through the thin top of a crest, seen against a low sun: turquoise. The moon's too,
    // from higher up, and more of it: eyes used to the dark see it well.
    const level = normalize(vec3((this.toLight as Node).x, 1e-4, (this.toLight as Node).z));
    const against = saturate(dot(normalize(vec3(view.x, 1e-4, view.z)), level.negate())).toVar();
    const height = (positionWorld as Node).y;
    const rise = saturate(height.div(max(waves.crest, 0.3))).toVar();
    const thin = rise.mul(rise).mul(rise.mul(-2).add(3)).mul(saturate(float(0.92).sub(jacobian).mul(4))).mul(smoothstep(0.08, 0.38, view.y).oneMinus());
    const low = mix(smoothstep(0.15, 0.6, (this.toLight as Node).y).oneMinus(), float(2.4), skyLights.night);
    const near = smoothstep(150, 600, distance).oneMinus();
    body.addAssign(vec3(0.06, 0.42, 0.36).mul(0.12).mul(sunlight).mul(pow(against, 4)).mul(thin).mul(saturate(facing.mul(1.5))).mul(low).mul(near));

    const color = reflection.add(body.mul(fresnel.oneMinus())).toVar();

    // The sun's glitter (the moon's at night): GGX, widened by the slopes too small to show.
    const half = normalize(view.add(this.toLight)).toVar();
    const a2 = lost.mul(2).add(ROUGHNESS ** 4).min(1).toVar();
    const nh = saturate(dot(normal, half)).toVar();
    const nl = saturate(dot(normal, this.toLight)).toVar();
    const nv = max(facing, 1e-4);
    const bump = nh.mul(nh).mul(a2.sub(1)).add(1).toVar();
    // Looking down at the water near the viewer, a sheet of glare says less than its sparkle.
    const steep = mix(float(1), float(0.22), smoothstep(0.22, 0.62, view.y)).toVar();
    const facets = a2.div(bump.mul(bump).mul(Math.PI));
    const hidden = float(0.5).div(max(nl.mul(sqrt(nv.mul(nv).mul(a2.oneMinus()).add(a2))).add(nv.mul(sqrt(nl.mul(nl).mul(a2.oneMinus()).add(a2)))), 1e-5));
    color.addAssign((this.light as Node).mul(shade).mul(min(facets.mul(hidden).mul(schlick(max(dot(view, half), 0))).mul(nl).mul(steep), 2000)));

    // Whitecaps: where the crests fold, and the foam they leave, worn into lace. Worked out
    // only where there is some: most of the sea has none.
    const foam = float(0).toVar();
    If(density.greaterThan(0.01), () => {
      const fine = smoothstep(0.5, 4, mean).oneMinus();
      // Streaks along the wind, broken into threads.
      const { x: wx, y: wz } = waves.heading.clone().normalize();
      const streak = vec2(rest.x.mul(wx).add(rest.y.mul(wz)).mul(0.36), rest.y.mul(wx).sub(rest.x.mul(wz))).toVar();
      streak.addAssign(vec2(noise(rest.mul(0.21)), noise(rest.mul(0.21).add(31.7))).mul(1.8));
      const thread = (scale: number, from: number) => noise(streak.mul(scale).add(from)).mul(2).sub(1).abs();
      const ragged = thread(0.8, 0).mul(0.5).add(thread(2.1, 9.1).mul(0.32)).add(thread(5.7, 3.7).mul(0.18)).toVar();
      const lace = smoothstep(ragged.sub(0.05), ragged.add(0.45), density.mul(0.8)).toVar();
      foam.assign(mix(density.mul(density).mul(0.5), lace, fine).mul(smoothstep(0.01, 0.12, density)).mul(min(float(1), float(9).div(max(long, 1)))).mul(0.9));
      const foamLight = vec3(0.86, 0.89, 0.9).mul(sky.ambient.mul(1.05).add(sunlight.mul(saturate(dot(normal, this.toLight).mul(0.5).add(0.5))).div(Math.PI)));
      // Surf is the sea itself, paler with the air in it: only its thickest threads go white.
      const surfing = saturate(surf.x.sub(broken).mul(3)).toVar();
      const paler = body.mul(1.5).add(foamLight.mul(vec3(0.24, 0.35, 0.39))).toVar();
      paler.assign(mix(paler, vec3(luma(paler)), 0.3));
      const threads = smoothstep(0.55, 0.95, foam.mul(noise(rest.mul(0.9)).mul(0.7).add(0.55)));
      color.assign(mix(color, mix(foamLight, mix(paler, foamLight, threads.mul(0.5)), surfing), clamp(foam.mul(surfing.mul(-0.2).add(1)), 0, 1)));
    });

    color.assign(this.extras.over(color, { rest, distance, ice, rain, rings, slope, foam, land: surf.w, ambient: sky.ambient, view }));

    // Far off, the sea fades into the sky just over it, as the example's does: no hard line.
    const out = view.negate().toVar();
    color.assign(mix(color, sky.mirrored(normalize(vec3(out.x, 0.02, out.z)), float(0.012)), exp(distance.div(-HAZE_DISTANCE / Math.LN2)).oneMinus()));
    // And the weather's haze, in the horizon's color.
    const air = hazeAt(distance, this.seaFog, this.mist);
    color.assign(mix(color, hazeToward(view.negate()), air));
    // How far: the summer's heat shimmer moves only what's far (picture.ts).
    return vec4(max(color, vec3(0)), smoothstep(900, 1700, distance));
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mirror.dispose();
  }
}
