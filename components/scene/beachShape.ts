import * as THREE from "three";

// The beach's sand, shaped into a shore: once, on the model's own vertices, as it arrives
// (SceneEncounters.tsx) and where its waterline is measured (sea/shore.test.ts).

/** Where the sea meets the beach, in the model's units above its lowest point (placement y = −this × scale). */
const BEACH_WATERLINE = 0.011;
/** The lowest the sand lies inside: just above the sea (0.3 units at its scale), never level with it. */
const BEACH_FLATS = 0.0012;
/** How far inward from its edge the sand runs down into the sea, and how deep it goes there. */
const BEACH_SHORE = 0.03;
const BEACH_SINK = 0.003;

const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

/**
 * The beach's sand meets the sea as a shore. The scan is a bare sheet of sand
 * with no sides, its rim as high as its middle: sunk until the rim met the sea,
 * half its surface went under and the sea showed in every hollow; raised, its
 * edge would hang in the air. So, once, on the model's own vertices: hollows
 * below the sea are lifted just above it into flat wet sand (a smooth maximum,
 * no crease), and within BEACH_SHORE of the edge the sand runs down under the
 * sea. Normals are worked out again where the shape changed. The file is
 * untouched; the geometry is shared by every copy, so it's shaped only once.
 */
export function shapeBeach(model: THREE.Object3D) {
  model.updateWorldMatrix(true, true);
  const toModel = new THREE.Matrix4().copy(model.matrixWorld).invert();
  model.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || mesh.geometry.userData.shore) return;
    const geometry = mesh.geometry;
    geometry.userData.shore = true;
    const matrix = new THREE.Matrix4().multiplyMatrices(toModel, mesh.matrixWorld);
    const back = matrix.clone().invert();
    const position = geometry.getAttribute("position") as THREE.BufferAttribute;
    const normal = geometry.getAttribute("normal") as THREE.BufferAttribute | undefined;
    const index = geometry.getIndex();
    if (!index) return;
    const count = position.count;

    // Positions in the model's space, and one id per place (texture seams split vertices).
    const points: THREE.Vector3[] = [];
    const ids = new Int32Array(count);
    const byPlace = new Map<string, number>();
    for (let i = 0; i < count; i++) {
      const p = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(matrix);
      points.push(p);
      const key = `${Math.round(p.x * 1e5)},${Math.round(p.y * 1e5)},${Math.round(p.z * 1e5)}`;
      let id = byPlace.get(key);
      if (id === undefined) byPlace.set(key, (id = byPlace.size));
      ids[i] = id;
    }

    // The edge: sides of exactly one triangle, counted between places.
    const sides = new Map<string, number>();
    const side = (a: number, b: number) => (a < b ? `${a},${b}` : `${b},${a}`);
    for (let t = 0; t < index.count; t += 3) {
      const a = ids[index.getX(t)], b = ids[index.getX(t + 1)], c = ids[index.getX(t + 2)];
      for (const key of [side(a, b), side(b, c), side(c, a)]) sides.set(key, (sides.get(key) ?? 0) + 1);
    }
    const onEdge = new Set<number>();
    for (const [key, n] of sides) {
      if (n !== 1) continue;
      const [a, b] = key.split(",").map(Number);
      onEdge.add(a).add(b);
    }
    const edgeAt = new Map<number, THREE.Vector3>();
    for (let i = 0; i < count; i++) if (onEdge.has(ids[i])) edgeAt.set(ids[i], points[i]);
    const edge = [...edgeAt.values()];
    if (edge.length === 0) return;

    // The model's origin is its lowest point (scripts/optimize-models.mjs), as the placement assumes.
    const sea = BEACH_WATERLINE;
    const flats = sea + BEACH_FLATS;
    const k = 0.002; // how gently the hollows round into the flats

    const moved = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const p = points[i];
      let near = Infinity;
      for (const e of edge) near = Math.min(near, (e.x - p.x) ** 2 + (e.z - p.z) ** 2);
      const lifted = (p.y + flats + Math.sqrt((p.y - flats) ** 2 + k * k)) / 2;
      const shore = 1 - smoothstep(0, BEACH_SHORE, Math.sqrt(near));
      const y = lifted + (sea - BEACH_SINK - lifted) * shore;
      moved[i] = Math.abs(y - p.y);
      p.y = y;
    }

    for (let i = 0; i < count; i++) {
      const local = points[i].clone().applyMatrix4(back);
      position.setXYZ(i, local.x, local.y, local.z);
    }
    position.needsUpdate = true;

    // Normals where the sand moved: from the new faces, shared across seams.
    if (normal) {
      const sums = Array.from({ length: byPlace.size }, () => new THREE.Vector3());
      const ab = new THREE.Vector3(), ac = new THREE.Vector3(), face = new THREE.Vector3();
      for (let t = 0; t < index.count; t += 3) {
        const a = index.getX(t), b = index.getX(t + 1), c = index.getX(t + 2);
        ab.subVectors(points[b], points[a]);
        ac.subVectors(points[c], points[a]);
        face.crossVectors(ab, ac);
        sums[ids[a]].add(face);
        sums[ids[b]].add(face);
        sums[ids[c]].add(face);
      }
      const toLocal = new THREE.Matrix3().getNormalMatrix(back);
      const current = new THREE.Vector3();
      for (let i = 0; i < count; i++) {
        const blend = smoothstep(0, 0.0005, moved[i]);
        if (blend === 0) continue;
        const fresh = sums[ids[i]].clone().normalize();
        if (fresh.y < 0) fresh.negate();
        fresh.applyMatrix3(toLocal).normalize();
        current.fromBufferAttribute(normal, i).lerp(fresh, blend).normalize();
        normal.setXYZ(i, current.x, current.y, current.z);
      }
      normal.needsUpdate = true;
    }
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  });
}
