import * as THREE from "three";
import { atmosphere, HAZE_RING_GLSL } from "./atmosphere";
import { MAX_RINGS } from "./fx/waterPools";
import { ICE_LOBES, ICE_OPACITY, ICE_TINTS } from "./ice";
import { PLACEMENTS, placementPosition } from "./landscape";

// Our changes to three's Water shader, in one place. Each block names what it
// fixes or adds; Ocean.tsx sets the uniforms every frame.
//
// - Light: the shader lit the water with the sun's color squared (sunColor ×
//   diffuse × sunColor), so a low orange sun painted red streaks across the
//   sea at dusk and a maroon cast at night. The diffuse light is now its own,
//   unsquared color, and fades with the sun (or the moon) below the horizon.
// - Rings: ripples spreading from a splash or a gull. Each is a packet of a
//   few crests behind a front that slows as it spreads; the crests lengthen,
//   the packet widens and weakens with distance, and the swell bends it, so it
//   melts into the sea instead of being stamped on it.
// - Rain: tiny rings everywhere near the viewer while it rains (fewer, fainter
//   for snow), drawn procedurally: one drop per cell, each on its own clock.
// - Ice: a frozen bay (pack ice breaking into floes toward its edge), where
//   `ICE_LOBES` say, when the sea is frozen.
// - Foam: summer's lines of foam, long and lacy, lying along the current near
//   the viewer and drifting with it (what floats drifts with it too,
//   fx/SeasonDrift.tsx). The ocean beyond stays clear.
// - Bioluminescence: on summer nights, plankton lighting up blue where the
//   water moves: sparks on the crests near the viewer, drifting milky patches,
//   the surf around the near rocks, a little in the rain's rings.
// - Heat shimmer: on summer days, the far sea's reflection wavers.
// - Haze: the sea fogs over by distance into the horizon's color in that
//   direction (the haze ring), so in fog the horizon disappears.

export const waterUniforms = {
  uRipples: { value: Array.from({ length: MAX_RINGS }, () => new THREE.Vector4()) },
  /** Diffuse light on the water: the low sun or the moon, unsquared. */
  uWaterLight: { value: new THREE.Color(0, 0, 0) },
  /** Rain on the water, 0 … 1 (snow counts for less). */
  uRain: { value: 0 },
  /** Seconds, for the rain's rings (the water's own time runs slower). */
  uSeaClock: { value: 0 },
  /** How much of the sea is frozen, 0 … 1. */
  uIce: { value: 0 },
  /** Summer's foam lines, 0 … 1. */
  uFoam: { value: 0 },
  /** How far the current has carried the water (x, z), and the way it flows (unit x, z). */
  uDrift: { value: new THREE.Vector2() },
  uFlow: { value: new THREE.Vector2(1, 0) },
  /** Bioluminescence: its strength, already divided by the exposure (it's light, not a reflection). */
  uGlow: { value: 0 },
  /** Sunlight (or moonlight) on the ice, and its direction. */
  uIceSun: { value: new THREE.Color(0, 0, 0) },
  uIceSunDir: { value: new THREE.Vector3(0, 1, 0) },
  /** The ice at night: a dark light of its own, already divided by the exposure (it went black). */
  uIceNight: { value: 0 },
};

const f = (value: number) => value.toFixed(1);

/** The floes' tints, in linear light (the shader's own). */
const iceTints = ICE_TINTS.map((hex) => {
  const color = new THREE.Color(hex);
  return `vec3( ${color.r.toFixed(3)}, ${color.g.toFixed(3)}, ${color.b.toFixed(3)} )`;
});

const lobes = ICE_LOBES.map(
  (lobe) => `inside = max( inside, ${f(lobe.radius)} - length( xz - vec2( ${f(lobe.x)}, ${f(lobe.z)} ) ) );`
).join("\n    ");

/** The rocks near the viewer, where the sea breaks: their footprints, for the glowing surf. */
const shores = [PLACEMENTS.cliffRock, PLACEMENTS.seaStacks, PLACEMENTS.seaStacksSmall]
  .map((placement) => {
    const at = placementPosition(placement);
    return `shore = min( shore, length( xz - vec2( ${f(at.x)}, ${f(at.z)} ) ) - ${f(placement.halfExtent * placement.scale)} );`;
  })
  .join("\n    ");

const DECLARATIONS = /* glsl */ `
  uniform vec4 uRipples[ ${MAX_RINGS} ];
  uniform vec3 uWaterLight;
  uniform float uRain;
  uniform float uSeaClock;
  uniform float uIce;
  uniform vec3 uIceSun;
  uniform vec3 uIceSunDir;
  uniform float uIceNight;
  uniform float uFoam;
  uniform vec2 uDrift;
  uniform vec2 uFlow;
  uniform float uGlow;
  uniform float uHeat;
  uniform float uHeatClock;
  uniform vec3 uHazeColor;
  uniform float uSeaFog;
  uniform float uMist;
  ${HAZE_RING_GLSL}

  // A hash without sin(), steady at large coordinates on every GPU.
  vec2 seaHash( vec2 p ) {
    vec3 p3 = fract( p.xyx * vec3( 0.1031, 0.1030, 0.0973 ) );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.xx + p3.yz ) * p3.zy );
  }

  // Smooth value noise, 0 … 1.
  float seaNoise( vec2 p ) {
    vec2 i = floor( p );
    vec2 fr = fract( p );
    vec2 u = fr * fr * ( 3.0 - 2.0 * fr );
    return mix( mix( seaHash( i ).x, seaHash( i + vec2( 1.0, 0.0 ) ).x, u.x ),
                mix( seaHash( i + vec2( 0.0, 1.0 ) ).x, seaHash( i + vec2( 1.0, 1.0 ) ).x, u.x ), u.y );
  }

  // Summer's foam: long, thin lines along the current (windrows), broken here
  // and there, drifting with the water, near the viewer only. Lace, not paint:
  // bright filaments (the ridges of a fine noise) with the sea showing through,
  // half opaque at most.
  float seaFoam( vec2 xz, float eyeDistance ) {
    if ( uFoam <= 0.001 || eyeDistance > 700.0 ) return 0.0;
    vec2 p = xz - uDrift;
    // Warped, so the lines wander and bend instead of running ruler-straight.
    vec2 warp = vec2( seaNoise( p / 45.0 ), seaNoise( p / 45.0 + 17.0 ) ) - 0.5;
    vec2 q = p + warp * 38.0;
    float along = dot( q, uFlow );
    float across = dot( q, vec2( - uFlow.y, uFlow.x ) );
    float meander = ( seaNoise( vec2( along / 160.0, across / 300.0 ) ) - 0.5 ) * 70.0;
    float spacing = 70.0;
    float lane = ( across + meander ) / spacing;
    float laneId = floor( lane );
    float row = abs( fract( lane ) - 0.5 ) * spacing;
    float width = 0.4 + 1.5 * seaNoise( vec2( along / 35.0, laneId * 3.1 ) );
    float line = 1.0 - smoothstep( width * 0.3, width, row );
    // Long gaps: a line runs a while, breaks off, picks up again.
    float broken = smoothstep( 0.45, 0.72, seaNoise( vec2( along / 30.0, laneId * 7.7 ) + 11.0 ) );
    // Far off the filaments are finer than a pixel: an even, fainter share instead.
    float far = smoothstep( 80.0, 400.0, eyeDistance );
    float ridge = 1.0 - abs( seaNoise( p / 1.3 ) * 2.0 - 1.0 );
    float fine = 1.0 - abs( seaNoise( p / 0.55 + 7.3 ) * 2.0 - 1.0 );
    float lace = mix( pow( ridge, 4.0 ) * 0.75 + pow( fine, 5.0 ) * 0.45, 0.32, far );
    float near = smoothstep( 30.0, 70.0, eyeDistance ) * ( 1.0 - smoothstep( 300.0, 700.0, eyeDistance ) );
    return clamp( line * broken * lace, 0.0, 1.0 ) * uFoam * 0.6 * near;
  }

  // Bioluminescence: blue light from plankton where the water moves. Sparks on
  // the crests near the viewer, each on its own clock; milky patches drifting
  // with the current; the surf around the near rocks; the rain's rings.
  vec3 seaGlow( vec2 xz, float eyeDistance, float crest, float rain ) {
    if ( uGlow <= 0.001 || eyeDistance > 900.0 ) return vec3( 0.0 );
    vec2 p = xz - uDrift;
    vec2 cellAt = p / 1.7;
    vec2 cell = floor( cellAt );
    vec2 h = seaHash( cell + 13.7 );
    vec2 offset = fract( cellAt ) - 0.5 - ( h - 0.5 ) * 0.6;
    // Two cells in five can spark; each flashes briefly on its own clock.
    float flash = step( h.x, 0.4 ) * pow( max( 0.0, sin( uSeaClock * ( 0.5 + 1.3 * h.y ) + h.y * 40.0 ) ), 14.0 );
    float spark = smoothstep( 0.24, 0.0, length( offset ) ) * flash * smoothstep( 0.3, 0.75, crest );
    spark *= 1.0 - smoothstep( 90.0, 260.0, eyeDistance );
    float drifting = smoothstep( 0.5, 0.85, seaNoise( p / 60.0 + vec2( uSeaClock * 0.004, 0.0 ) ) );
    float milky = drifting * ( 0.35 + 0.65 * smoothstep( 0.2, 0.75, crest ) ) * ( 1.0 - smoothstep( 150.0, 450.0, eyeDistance ) );
    float shore = 1e5;
    ${shores}
    float surf = smoothstep( 26.0, 2.0, shore ) * smoothstep( -8.0, 1.0, shore );
    surf *= 0.725 + 0.275 * sin( uSeaClock * 0.9 - shore * 0.35 + seaNoise( xz / 9.0 ) * 6.0 );
    surf *= smoothstep( 0.3, 0.7, seaNoise( xz / 6.0 + uSeaClock * 0.05 ) );
    // The rain's rings glow a little (a downpour or hail doesn't set the whole sea alight).
    float rainLight = min( rain, 1.0 ) * 0.4 * ( 1.0 - 0.5 * smoothstep( 0.45, 1.0, uRain ) );
    float light = ( spark * 2.2 + milky * 0.1 + surf * 0.9 + rainLight ) * ( 1.0 - smoothstep( 300.0, 900.0, eyeDistance ) );
    return vec3( 0.06, 0.55, 1.0 ) * light * uGlow;
  }

  // Rain on the water: a ring per cell, in two offset layers.
  vec2 rainRings( vec2 xz, float eyeDistance ) {
    if ( uRain <= 0.001 || eyeDistance > 240.0 ) return vec2( 0.0 );
    vec2 sum = vec2( 0.0 );
    for ( int layer = 0; layer < 2; layer ++ ) {
      float cellSize = layer == 0 ? 2.6 : 3.9;
      vec2 p = xz / cellSize + float( layer ) * 17.31;
      vec2 cell = floor( p );
      vec2 h = seaHash( cell + float( layer ) * 41.7 );
      if ( h.y > uRain * 1.05 ) continue;
      float t = fract( uSeaClock * ( 0.8 + 0.6 * h.x ) + h.y * 7.0 );
      vec2 offset = fract( p ) - 0.5 - ( h - 0.5 ) * 0.4;
      float d = length( offset );
      float radius = t * 0.42;
      float ring = sin( ( d - radius ) * 48.0 ) * smoothstep( 0.1, 0.0, abs( d - radius ) );
      sum += offset / max( d, 1e-3 ) * ring * ( 1.0 - t ) * ( 1.0 - t );
    }
    return sum * ( 1.0 - smoothstep( 50.0, 240.0, eyeDistance ) );
  }

  // The frozen sea at a point: x = ice (0 … 1), y = the plate's rim, z = the plate's own random value.
  vec3 seaIce( vec2 xz ) {
    if ( uIce <= 0.001 ) return vec3( 0.0 );
    float inside = -1e5;
    ${lobes}
    if ( inside < -260.0 ) return vec3( 0.0 );
    float n1 = texture2D( normalSampler, xz / 1300.0 ).r;
    float n2 = texture2D( normalSampler, xz / 330.0 ).g;
    inside += ( n1 - 0.5 ) * 100.0 + ( n2 - 0.5 ) * 40.0 - ( 1.0 - uIce ) * 380.0;
    if ( inside < -70.0 ) return vec3( 0.0 );
    // Floes: Voronoi cells about 21 units across.
    vec2 p = xz / 21.0;
    vec2 cell = floor( p );
    vec2 fr = fract( p );
    float d1 = 8.0;
    float d2 = 8.0;
    vec2 nearest = cell;
    for ( int y = -1; y <= 1; y ++ ) {
      for ( int x = -1; x <= 1; x ++ ) {
        vec2 g = vec2( float( x ), float( y ) );
        vec2 r = g + seaHash( cell + g ) - fr;
        float d = dot( r, r );
        if ( d < d1 ) { d2 = d1; d1 = d; nearest = cell + g; }
        else if ( d < d2 ) { d2 = d; }
      }
    }
    float edge = sqrt( d2 ) - sqrt( d1 );
    float cellRandom = seaHash( nearest * 1.37 ).x;
    // Deep inside, one sheet of plates with thin seams of new ice between them;
    // toward the edge, floes with open water between, fewer and fewer.
    float pack = smoothstep( -70.0, 50.0, inside );
    float present = step( cellRandom, pack * 1.25 - 0.1 );
    float gap = mix( 0.26, 0.025, pack );
    float floe = present * smoothstep( gap, gap + 0.05, edge );
    float seam = present * pack * 0.6;
    float rim = floe * ( 1.0 - smoothstep( gap + 0.04, gap + 0.16, edge ) );
    return vec3( max( floe, seam ), rim, cellRandom );
  }

  // Ice in the light: clear ice the color of the water it floats in, like the
  // pancakes and floes adrift nearer (fx/SeasonDrift.tsx, ICE_TINTS), each
  // plate a little lighter or darker, paler along its rim (where it stands out
  // of the water), lit by the sky and the sun. It's laid over the sea at the
  // floes' own opacity (ICE_OPACITY): the water shows through, and the cracks
  // between the plates are open water. The sky's light is the horizon's
  // brightness, mostly without its color (the horizon is tinted by the sun's
  // glow; the dome over the ice is not), a little cool.
  vec3 iceLight( vec3 ice, vec2 xz ) {
    float n1 = texture2D( normalSampler, xz / 37.0 ).r;
    float n2 = texture2D( normalSampler, xz / 151.0 ).g;
    vec3 tint = ice.z < 0.34 ? ${iceTints[0]} : ice.z < 0.67 ? ${iceTints[1]} : ${iceTints[2]};
    tint *= 0.88 + 0.17 * fract( ice.z * 7.13 );
    tint = mix( tint, vec3( 0.84, 0.92, 0.95 ), 0.4 * ice.y );
    vec3 n = normalize( vec3( ( n1 - 0.5 ) * 0.3, 1.0, ( n2 - 0.5 ) * 0.3 ) );
    float sun = max( dot( n, uIceSunDir ), 0.0 );
    float skyBrightness = dot( uHazeColor, vec3( 0.2126, 0.7152, 0.0722 ) );
    vec3 skyLight = mix( vec3( skyBrightness ), uHazeColor, 0.3 ) * vec3( 0.86, 0.93, 1.0 );
    // At night, a dim grey-blue (as the land keeps its own dark color): lit only by the
    // night's sky and the moon, the frozen bay was black.
    vec3 nightLight = vec3( 0.8, 0.88, 1.0 ) * uIceNight;
    return tint * ( skyLight * 0.6 + uIceSun * sun + nightLight );
  }
`;

const NORMAL = /* glsl */ `
  vec3 surfaceNormal = noise.xzy * vec3( 1.5, 1.0, 1.5 );
  vec3 iceHere = seaIce( worldPosition.xz );
  float openWater = 1.0 - iceHere.x;
  float eyeDistance = length( eye - worldPosition.xyz );
  float swell = ( noise.x + noise.z ) * 0.9;
  for ( int i = 0; i < ${MAX_RINGS}; i ++ ) {
    vec4 ripple = uRipples[ i ];
    if ( ripple.w <= 0.0 ) continue;
    vec2 offset = worldPosition.xz - ripple.xy;
    float d = length( offset );
    float inside = ripple.z - d + swell;
    float width = 1.5 + ripple.z * 0.28;
    float x = ( inside - width ) / width;
    if ( abs( x ) > 3.0 ) continue;
    float wavelength = 2.4 + ripple.z * 0.06;
    surfaceNormal.xz += ( offset / max( d, 0.001 ) ) * sin( inside * 6.2832 / wavelength ) * exp( - x * x ) * ripple.w * openWater;
  }
  vec2 rainHere = rainRings( worldPosition.xz, eyeDistance );
  surfaceNormal.xz += rainHere * 0.45 * openWater;
  surfaceNormal = normalize( surfaceNormal );
`;

function replaceOnce(source: string, search: string, replacement: string) {
  if (!source.includes(search)) {
    console.warn(`waterShader: three's Water shader changed, "${search.slice(0, 40)}…" not found`);
    return source;
  }
  return source.replace(search, replacement);
}

/** Summer's heat shimmer: far out, the sky's reflection wavers, and the horizon with it. */
const HEAT = /* glsl */ `
  vec2 distortion = surfaceNormal.xz * ( 0.001 + 1.0 / distance ) * distortionScale;
  float heatFar = uHeat * smoothstep( 1200.0, 6000.0, distance );
  if ( heatFar > 0.0 ) {
    distortion += heatFar * 0.0035 * vec2(
      sin( worldPosition.x * 0.004 + uHeatClock * 4.1 ) + 0.5 * sin( worldPosition.z * 0.011 - uHeatClock * 6.3 ),
      0.6 * sin( worldPosition.z * 0.006 + uHeatClock * 5.2 )
    );
  }
`;

export function patchWater(material: THREE.ShaderMaterial) {
  Object.assign(material.uniforms, waterUniforms, {
    uHazeColor: atmosphere.uHazeColor,
    uHazeRing: atmosphere.uHazeRing,
    uSeaFog: atmosphere.uSeaFog,
    uMist: atmosphere.uMist,
    uHeat: atmosphere.uHeat,
    uHeatClock: atmosphere.uHeatClock,
  });
  let fragment = material.fragmentShader;
  fragment = replaceOnce(fragment, "varying vec4 worldPosition;", `varying vec4 worldPosition;\n${DECLARATIONS}`);
  fragment = replaceOnce(fragment, "vec3 surfaceNormal = normalize( noise.xzy * vec3( 1.5, 1.0, 1.5 ) );", NORMAL);
  fragment = replaceOnce(fragment, "vec2 distortion = surfaceNormal.xz * ( 0.001 + 1.0 / distance ) * distortionScale;", HEAT);
  fragment = replaceOnce(
    fragment,
    "vec3 albedo = mix( ( sunColor * diffuseLight * 0.3 + scatter ) * getShadowMask(), reflectionSample + specularLight, reflectance );",
    "vec3 albedo = mix( ( uWaterLight * max( dot( sunDirection, surfaceNormal ), 0.0 ) + scatter ) * getShadowMask(), reflectionSample + specularLight, reflectance );"
  );
  fragment = replaceOnce(
    fragment,
    "gl_FragColor = vec4( outgoingLight, alpha );",
    `float seaAlpha = alpha;
    // Summer's foam: white lace in the sky's light and the sun's.
    float foamHere = seaFoam( worldPosition.xz, eyeDistance );
    if ( foamHere > 0.001 ) {
      float skyBrightness = dot( uHazeColor, vec3( 0.2126, 0.7152, 0.0722 ) );
      vec3 foamLight = vec3( 0.93, 0.95, 0.96 ) * ( mix( vec3( skyBrightness ), uHazeColor, 0.3 ) * 0.62 + uIceSun * 0.5 );
      outgoingLight = mix( outgoingLight, foamLight, foamHere );
    }
    // Summer nights: the plankton's light, added (it shines; the haze below still veils it far off).
    float crest = clamp( length( surfaceNormal.xz ) * 2.2, 0.0, 1.0 );
    outgoingLight += seaGlow( worldPosition.xz, eyeDistance, crest, length( rainHere ) * uRain );
    if ( iceHere.x > 0.0 ) {
      float iceCover = iceHere.x * ${ICE_OPACITY.toFixed(2)};
      outgoingLight = mix( outgoingLight, iceLight( iceHere, worldPosition.xz ), iceCover );
      seaAlpha = mix( seaAlpha, 1.0, iceCover );
    }
    // The far sea by its own density (the horizon goes), the near sea by the mist, as the rocks.
    float seaHaze = 1.0 - exp( - uSeaFog * uSeaFog * distance * distance ) * exp( - pow( uMist * distance, 0.6 ) );
    if ( seaHaze > 0.001 ) outgoingLight = mix( outgoingLight, hazeToward( worldPosition.xyz - eye ), seaHaze );
    gl_FragColor = vec4( outgoingLight, mix( seaAlpha, 1.0, seaHaze ) );`
  );
  material.fragmentShader = fragment;
  material.needsUpdate = true;
}
