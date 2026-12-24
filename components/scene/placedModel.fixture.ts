import path from "node:path";
import * as THREE from "three";
import { NodeIO, type Node } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import type { Spot } from "./placements";
import { frontArcPosition } from "./random";

// For the tests that measure the models where they stand (life/rockMap.test.ts, sea/shore.test.ts).

/** A glTF file's scene as three objects: its nodes' transforms, and each mesh's triangles. */
async function loadModel(url: string) {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
  const document = await io.read(path.join(process.cwd(), "public", url));
  const scene = document.getRoot().getDefaultScene() ?? document.getRoot().listScenes()[0];
  const build = (node: Node) => {
    const object = new THREE.Object3D();
    object.position.fromArray(node.getTranslation());
    object.quaternion.fromArray(node.getRotation());
    object.scale.fromArray(node.getScale());
    for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
      const position = primitive.getAttribute("POSITION");
      if (!position) continue;
      const vertices = new Float32Array(position.getCount() * 3);
      const element: number[] = [];
      for (let i = 0; i < position.getCount(); i++) vertices.set(position.getElement(i, element), i * 3);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(vertices, 3));
      const indices = primitive.getIndices()?.getArray();
      if (indices) geometry.setIndex(Array.from(indices));
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      const side = primitive.getMaterial()?.getDoubleSided() ? THREE.DoubleSide : THREE.FrontSide;
      object.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side })));
    }
    for (const child of node.listChildren()) object.add(build(child));
    return object;
  };
  const model = new THREE.Group();
  for (const node of scene.listChildren()) model.add(build(node));
  return model;
}

/** A model in its place, as Landmark puts it (landscape.tsx). */
export async function placedModel(spot: Spot, shape?: (model: THREE.Object3D) => void) {
  const model = await loadModel(spot.url);
  shape?.(model);
  const place = new THREE.Group();
  place.position.copy(frontArcPosition(spot.radius, spot.angle, spot.y));
  const turn = new THREE.Group();
  turn.scale.setScalar(spot.scale);
  turn.rotation.set(0, spot.rotationY, 0);
  place.add(turn);
  turn.add(model);
  return model;
}
