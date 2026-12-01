"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { MAX_FOAM, MAX_PARTICLES, foam, particles, stepWaterFx } from "./waterPools";
import { getFrameSnapshot, hazeColor } from "../sceneFrame";

// Draws the water-contact pools: droplets, and foam patches lying on the water
// (the ripples are in the water's own shader, waterShader.ts). All of it is
// water: transparent, in the sea's own color mixed with the air's, a little
// lighter, never white. At night it's as dark as the sea.

const WATER_Y = 0.3;

const particleVertex = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  uniform float uScale;
  varying float vAlpha;
  void main() {
    vAlpha = aAlpha;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = max(1.0, aSize * uScale / max(-mvPosition.z, 1.0));
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const particleFragment = /* glsl */ `
  uniform vec3 uColor;
  varying float vAlpha;
  void main() {
    // Small, fairly crisp droplets.
    float d = length(gl_PointCoord - 0.5);
    gl_FragColor = vec4(uColor, vAlpha * smoothstep(0.5, 0.25, d) * 0.3);
  }
`;

// Foam: each patch is an instance; its color carries (strength, age 0 … 1, seed).
// The texture drifts and wavers a little with the water, and as the patch ages
// only its densest parts stay: it breaks up into bits and is gone, rather than
// fading out as one flat decal.
const foamVertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vFoam;
  void main() {
    vUv = uv;
    #ifdef USE_INSTANCING_COLOR
      vFoam = instanceColor;
    #else
      vFoam = vec3(0.0);
    #endif
    #ifdef USE_INSTANCING
      gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
    #else
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    #endif
  }
`;

const foamFragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uColor;
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vFoam;
  void main() {
    float age = vFoam.y;
    vec2 uv = vUv - 0.5;
    uv += 0.025 * vec2(sin(uTime * 0.9 + vFoam.z * 6.0 + uv.y * 9.0), cos(uTime * 0.7 + vFoam.z * 4.0 + uv.x * 8.0));
    uv *= 1.0 - 0.08 * age;
    float density = texture2D(uMap, uv + 0.5).a;
    float threshold = age * 0.75;
    float foam = smoothstep(threshold, threshold + 0.25, density) * density;
    float fade = smoothstep(0.0, 0.08, age) * (1.0 - smoothstep(0.75, 1.0, age));
    gl_FragColor = vec4(uColor * foam * fade * vFoam.x * 0.45, 1.0);
  }
`;

/** An irregular foam texture: many soft blobs clustered toward the middle (density in alpha). */
function createFoamTexture() {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    for (let i = 0; i < 90; i++) {
      const r = Math.pow(Math.random(), 0.7) * size * 0.36;
      const a = Math.random() * Math.PI * 2;
      const x = size / 2 + Math.cos(a) * r;
      const y = size / 2 + Math.sin(a) * r;
      const blob = 3 + Math.random() * 12 * (1 - r / (size * 0.4));
      const g = ctx.createRadialGradient(x, y, 0, x, y, blob);
      g.addColorStop(0, `rgba(255,255,255,${0.35 + Math.random() * 0.4})`);
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x - blob, y - blob, blob * 2, blob * 2);
    }
  }
  return new THREE.CanvasTexture(canvas);
}

function hideAll(mesh: THREE.InstancedMesh, count: number) {
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const black = new THREE.Color(0, 0, 0);
  for (let i = 0; i < count; i++) {
    mesh.setMatrixAt(i, zero);
    mesh.setColorAt(i, black);
  }
}

export default function WaterFx() {
  const pointsRef = useRef<THREE.Points>(null);
  const foamRef = useRef<THREE.InstancedMesh>(null);
  const { size, camera } = useThree();
  const scratch = useRef({
    matrix: new THREE.Matrix4(),
    scale: new THREE.Vector3(),
    color: new THREE.Color(),
    light: new THREE.Color(),
    air: new THREE.Color(),
    zero: new THREE.Matrix4().makeScale(0, 0, 0),
  });

  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(particles.position, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aSize", new THREE.BufferAttribute(particles.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aAlpha", new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES), 1).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    return g;
  }, []);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uScale: { value: 1 }, uColor: { value: new THREE.Color("#ffffff") } },
        vertexShader: particleVertex,
        fragmentShader: particleFragment,
        transparent: true,
        depthWrite: false,
      }),
    []
  );

  const foamTexture = useMemo(() => createFoamTexture(), []);
  const foamGeometry = useMemo(() => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), []);
  const foamMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uMap: { value: foamTexture }, uColor: { value: new THREE.Color() }, uTime: { value: 0 } },
        vertexShader: foamVertex,
        fragmentShader: foamFragment,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [foamTexture]
  );

  useEffect(
    () => () => {
      [geometry, material, foamTexture, foamGeometry, foamMaterial].forEach((item) => item.dispose());
    },
    [geometry, material, foamTexture, foamGeometry, foamMaterial]
  );

  useFrame((state, delta) => {
    const s = scratch.current;
    stepWaterFx(Math.min(delta, 0.05));
    const snapshot = getFrameSnapshot();
    // Water's color: the sea's, mixed with the air it reflects, a shade lighter.
    s.light.setHex(snapshot.waterColorHex).lerp(hazeColor(snapshot, s.air), 0.7).multiplyScalar(1.2);

    const points = pointsRef.current;
    if (points) {
      const alpha = points.geometry.getAttribute("aAlpha") as THREE.BufferAttribute;
      const a = alpha.array as Float32Array;
      for (let i = 0; i < MAX_PARTICLES; i++) {
        const life = particles.life[i];
        a[i] = life <= 0 ? 0 : Math.min(1, (life / particles.maxLife[i]) * 2.5);
      }
      alpha.needsUpdate = true;
      points.geometry.getAttribute("position").needsUpdate = true;
      points.geometry.getAttribute("aSize").needsUpdate = true;
      const shader = points.material as THREE.ShaderMaterial;
      const fov = (camera as THREE.PerspectiveCamera).fov ?? 55;
      shader.uniforms.uScale.value = (size.height * 0.5) / Math.tan(THREE.MathUtils.degToRad(fov / 2));
      (shader.uniforms.uColor.value as THREE.Color).copy(s.light);
    }

    const foamMesh = foamRef.current;
    if (foamMesh) {
      const u = (foamMesh.material as THREE.ShaderMaterial).uniforms;
      (u.uColor.value as THREE.Color).copy(s.light);
      u.uTime.value = state.clock.elapsedTime;
      for (let i = 0; i < MAX_FOAM; i++) {
        const t = foam.life[i] > 0 ? foam.age[i] / foam.life[i] : 1;
        if (t >= 1) {
          foamMesh.setMatrixAt(i, s.zero);
          continue;
        }
        const spread = foam.size[i] * (0.7 + 0.9 * Math.sqrt(t)) * 2;
        s.matrix.makeRotationY(foam.angle[i]).scale(s.scale.set(spread, 1, spread)).setPosition(foam.x[i], WATER_Y, foam.z[i]);
        foamMesh.setMatrixAt(i, s.matrix);
        foamMesh.setColorAt(i, s.color.setRGB(foam.strength[i], t, (i * 0.618) % 1, THREE.LinearSRGBColorSpace));
      }
      foamMesh.instanceMatrix.needsUpdate = true;
      if (foamMesh.instanceColor) foamMesh.instanceColor.needsUpdate = true;
    }
  });

  return (
    <>
      <instancedMesh ref={foamRef} args={[foamGeometry, foamMaterial, MAX_FOAM]} frustumCulled={false} onUpdate={(mesh) => hideAll(mesh, MAX_FOAM)} />
      <points ref={pointsRef} geometry={geometry} material={material} frustumCulled={false} />
    </>
  );
}
