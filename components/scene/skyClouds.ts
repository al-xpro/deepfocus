import type * as THREE from "three";
import { extendShader } from "./models";

// The sky's clouds, for whatever is drawn in front of the sky dome but lies
// behind the clouds: the stars and the constellations. three's sky shader
// draws its clouds from noise; the same noise, read with the visible sky's own
// uniforms (shared, so they move together), tells how much cloud lies in a
// direction. Behind a cloud a star is hidden; in a partly cloudy night some
// constellations show between the clouds and others are covered (the clouds
// themselves faintly lit at night, OceanScene).

/** The visible sky's cloud uniforms: the sky's material takes these objects (OceanScene). */
export const skyClouds = {
  cloudScale: { value: 0.0002 },
  cloudSpeed: { value: 0.00002 },
  cloudCoverage: { value: 0 },
  cloudDensity: { value: 0 },
  cloudElevation: { value: 0.5 },
  time: { value: 0 },
};

/**
 * `cloudCover(direction)`: the clouds' opacity in a world direction, 0 … 1,
 * as three's sky shader (examples/jsm/objects/Sky.js) computes it, under our
 * own names so it can sit beside any shader's code.
 */
export const CLOUD_COVER_GLSL = /* glsl */ `
  uniform float cloudScale;
  uniform float cloudSpeed;
  uniform float cloudCoverage;
  uniform float cloudDensity;
  uniform float cloudElevation;
  uniform float time;
  vec2 coverGradient( vec2 i ) {
    vec3 p = fract( i.xyx * vec3( 0.1031, 0.1030, 0.0973 ) );
    p += dot( p, p.yzx + 33.33 );
    return fract( ( p.xx + p.yz ) * p.zy ) * 2.0 - 1.0;
  }
  float coverNoise( vec2 p ) {
    vec2 i = floor( p );
    vec2 f = fract( p );
    vec2 u = f * f * f * ( f * ( f * 6.0 - 15.0 ) + 10.0 );
    float a = dot( coverGradient( i ), f );
    float b = dot( coverGradient( i + vec2( 1.0, 0.0 ) ), f - vec2( 1.0, 0.0 ) );
    float c = dot( coverGradient( i + vec2( 0.0, 1.0 ) ), f - vec2( 0.0, 1.0 ) );
    float d = dot( coverGradient( i + vec2( 1.0, 1.0 ) ), f - vec2( 1.0, 1.0 ) );
    return mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y ) * 1.6;
  }
  float coverFbm( vec2 p, float drift ) {
    float result = 0.0;
    float amplitude = 1.0;
    for ( int i = 0; i < 4; i ++ ) {
      result += amplitude * coverNoise( p );
      amplitude *= 0.5;
      p = p * 2.0 + drift;
    }
    return result;
  }
  float cloudCover( vec3 direction ) {
    if ( direction.y <= 0.0 || cloudCoverage <= 0.0 ) return 0.0;
    float elevation = mix( 1.0, 0.1, cloudElevation );
    vec2 cloudUV = direction.xz / ( direction.y * elevation );
    cloudUV *= cloudScale;
    cloudUV += time * cloudSpeed;
    float evolve = time * cloudSpeed * 300.0;
    float density = clamp( coverFbm( cloudUV * 1000.0, evolve ) * 0.7 + 0.5, 0.0, 1.0 );
    float region = coverNoise( cloudUV * 300.0 ) * 0.37 + 0.5;
    float cov = clamp( cloudCoverage + ( region - 0.5 ) * 0.6, 0.0, 1.0 );
    float depth = max( 0.0, density - ( 1.0 - cov ) );
    float horizonFade = smoothstep( 0.0, 0.03 + 0.06 * cloudElevation, direction.y );
    // A little more opaque than the sky draws it: a thin veil still dims a star a lot.
    return clamp( ( 1.0 - exp( depth * cloudDensity * -16.0 ) ) * horizonFade * 1.15, 0.0, 1.0 );
  }
`;

/**
 * Hides a built-in material's points or lines behind the sky's clouds (per
 * vertex), or a sprite (by its center: a shooting star's head).
 */
export function addCloudMask(material: THREE.Material) {
  extendShader(material, "cloudMask", (shader) => {
    Object.assign(shader.uniforms, skyClouds);
    const sprite = !shader.vertexShader.includes("#include <project_vertex>");
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${CLOUD_COVER_GLSL}\nvarying float vClearSky;`)
      .replace(
        sprite ? "#include <fog_vertex>" : "#include <project_vertex>",
        `${sprite ? "#include <fog_vertex>" : "#include <project_vertex>"}
        vec4 cloudWorld = modelMatrix * vec4( ${sprite ? "vec3( 0.0 )" : "transformed"}, 1.0 );
        vClearSky = 1.0 - cloudCover( normalize( cloudWorld.xyz - cameraPosition ) );`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vClearSky;")
      .replace("#include <opaque_fragment>", "#include <opaque_fragment>\ngl_FragColor.a *= vClearSky;");
  });
}
