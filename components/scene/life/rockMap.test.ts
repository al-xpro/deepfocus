import path from "node:path";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { NodeIO, type Node } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { SPOTS } from "../placements";
import { frontArcPosition } from "../random";
import { measureRock, perchesOn, rockHeightAt, rockTop, setRocksPresent, type RockField, type RockName } from "./rockMap";

// The gulls' map of the rocks is measured here, from the models in their places,
// and kept in rockMap.json for the page. A rock model or its place changed:
// `npx vitest run -u` measures it again.

const NAMES: RockName[] = ["cliffRock", "seaStacks", "seaStacksSmall"];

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

/** A rock model in its place, as Landmark puts it (landscape.tsx). */
async function placedRock(name: RockName) {
  const spot = SPOTS[name];
  const model = await loadModel(spot.url);
  const place = new THREE.Group();
  place.position.copy(frontArcPosition(spot.radius, spot.angle, spot.y));
  const turn = new THREE.Group();
  turn.scale.setScalar(spot.scale);
  turn.rotation.set(0, spot.rotationY, 0);
  place.add(turn);
  turn.add(model);
  return model;
}

/** One rock a line. */
function format(fields: Record<RockName, RockField>) {
  const lines = NAMES.map((name) => `    "${name}": ${JSON.stringify(fields[name])}`);
  return `{\n  "rocks": {\n${lines.join(",\n")}\n  }\n}\n`;
}

describe("the gulls' map of the rocks", () => {
  it("is measured from the rock models in their places (npx vitest run -u measures it again)", async () => {
    const fields = {} as Record<RockName, RockField>;
    for (const name of NAMES) fields[name] = measureRock(await placedRock(name));
    await expect(format(fields)).toMatchFileSnapshot("./rockMap.json");
  }, 60_000);

  it("has spots to perch on the two stacks with flat tops (the tall cliff rock has none)", () => {
    for (const name of ["seaStacks", "seaStacksSmall"] as const) {
      const perches = perchesOn([name]);
      expect(perches.length).toBeGreaterThanOrEqual(1);
      for (const perch of perches) expect(perch.y).toBeGreaterThan(4);
    }
  });

  it("knows where rock stands, only for the rocks that have arrived", () => {
    setRocksPresent([]);
    const spot = SPOTS.cliffRock;
    const at = frontArcPosition(spot.radius, spot.angle, spot.y);
    expect(rockHeightAt(at.x, at.z)).toBe(-Infinity);
    setRocksPresent(NAMES);
    expect(rockHeightAt(at.x, at.z)).toBeGreaterThan(10);
    expect(rockTop()).toBeGreaterThan(10);
    // Open water, far from every rock.
    expect(rockHeightAt(0, -500)).toBe(-Infinity);
  });
});
