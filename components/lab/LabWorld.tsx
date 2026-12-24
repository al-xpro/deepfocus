"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { float, fract, instancedBufferAttribute, length, pow, sin, smoothstep, uniform, uv, vec3 } from "three/tsl";
import { createStarPositions, LookControls, Moon, photoCamera, PhotoCamera, SceneClock, ViewTracker } from "../scene/OceanScene";
import { EncounterLightRig } from "../scene/SceneEncounters";
import { addPromontoryCore, BeachPalms, Landmark, PLACEMENTS, shapeBeach, Volcano } from "../scene/landscape";
import { getFrameSnapshot, getWeather } from "../scene/sceneFrame";
import { dressLand } from "./land";
import { LabScene, SKY_LAYER } from "./labScene";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Node = any;

/** Out of the mirror's sight. */
function SkyLayer({ children }: { children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  useEffect(() => {
    group.current?.traverse((object) => object.layers.set(SKY_LAYER));
  }, []);
  return <group ref={group}>{children}</group>;
}

/** A field of stars: soft round points, each twinkling at its own pace. */
class StarField {
  readonly sprite: THREE.Sprite;
  private readonly opacity = uniform(0);
  private readonly clock = uniform(0);

  constructor(count: number, seed: number, size: number, spread?: number) {
    const material = new THREE.PointsNodeMaterial({ transparent: true, depthWrite: false, sizeAttenuation: false });
    const at: Node = instancedBufferAttribute(new THREE.InstancedBufferAttribute(createStarPositions(count, seed, spread), 3));
    material.fog = false;
    material.positionNode = at;
    material.sizeNode = float(size) as Node;
    const phase = fract(sin(at.x.mul(12.9898).add(at.y.mul(78.233)).add(at.z.mul(45.164))).mul(43758.5453)) as Node;
    const twinkle = sin((this.clock as Node).mul(phase.mul(2.6).add(1.2)).add(phase.mul(6.2832))).mul(0.5).add(0.5).mul(-0.35).add(1);
    material.colorNode = vec3(0.75, 0.83, 1).mul(2.2) as Node;
    material.opacityNode = pow(smoothstep(0, 0.5, length((uv() as Node).sub(0.5))).oneMinus(), 1.8).mul(this.opacity).mul(twinkle) as Node;
    this.sprite = new THREE.Sprite(material as unknown as THREE.SpriteMaterial);
    this.sprite.count = count;
    this.sprite.frustumCulled = false;
  }

  update(time: number) {
    this.clock.value = time;
    this.opacity.value = Math.min(1, getFrameSnapshot().starsOpacity * 1.25) * (1 - getWeather().cloud);
    this.sprite.visible = this.opacity.value > 0.01;
  }
}

function Stars() {
  const fields = useMemo(() => [new StarField(3_500, 1_337, 2.6), new StarField(240, 3_211, 4.6, 0.42)], []);
  useFrame((state) => {
    for (const field of fields) field.update(state.clock.elapsedTime);
  });
  return fields.map((field, i) => <primitive key={i} object={field.sprite} />);
}

/** The land as in the live scene: same models, places and colors; its materials changed for this renderer. */
function Land() {
  const group = useRef<THREE.Group>(null);
  const [beach, setBeach] = useState<THREE.Object3D | null>(null);
  const onBeach = useCallback((model: THREE.Object3D) => {
    shapeBeach(model);
    setBeach(model);
  }, []);
  useFrame(() => {
    if (group.current) dressLand(group.current);
  }, -8);
  return (
    <group ref={group}>
      <Suspense fallback={null}>
        <Landmark placement={PLACEMENTS.promontory} onModel={addPromontoryCore} />
      </Suspense>
      <Suspense fallback={null}>
        <Volcano />
      </Suspense>
      <Suspense fallback={null}>
        <Landmark placement={PLACEMENTS.beach} onModel={onBeach}>
          <BeachPalms beach={beach} />
        </Landmark>
      </Suspense>
      <Suspense fallback={null}>
        <Landmark placement={PLACEMENTS.cliffRock} />
        <Landmark placement={PLACEMENTS.seaStacks} />
        <Landmark placement={PLACEMENTS.seaStacksSmall} />
      </Suspense>
    </group>
  );
}

export default function LabWorld() {
  const renderer = useThree((state) => state.gl) as unknown as THREE.WebGPURenderer;
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const lab = useMemo(() => new LabScene(), []);

  useEffect(() => lab.attach(renderer, scene, camera), [lab, renderer, scene, camera]);
  useFrame((state, delta) => {
    lab.update(renderer, state.camera as THREE.PerspectiveCamera, state.size.height * state.viewport.dpr, delta, state.clock.elapsedTime);
  }, -6);
  // Priority 1: this draws the frame (React Three Fiber stops drawing on its own).
  useFrame((state) => {
    const { width, height } = state.gl.domElement;
    lab.render(renderer, state.scene as unknown as THREE.Scene, state.camera, width, height);
  }, 1);

  return (
    <>
      <SceneClock />
      <ViewTracker />
      <SkyLayer>
        <primitive object={lab.sky.dome} />
        <Stars />
        <Moon />
      </SkyLayer>
      <EncounterLightRig />
      <primitive object={lab.sun} />
      <primitive object={lab.sea.level} />
      <primitive object={lab.sea.mesh} />
      <Land />
      {photoCamera ? <PhotoCamera shot={photoCamera} /> : <LookControls />}
    </>
  );
}
