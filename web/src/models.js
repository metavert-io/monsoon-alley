// The scanned models (CC0, Poly Haven; tools/models.mjs fetches them): loaded once each, drawn as instances wherever the
// city puts them. Outdoors they are wet: darker where they soak it up, glossier where water beads on them.
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { textureWanted, textureHad } from './progress.js';
import { bakeImpostors, impostorNodes, handoff, ditherKeep } from 'daedala/nodes/impostor';
import { attribute, varying, transformNormalToView, vec3, float, cos, sin } from 'three/tsl';

const loader = new GLTFLoader(), cache = new Map();
export function loadModel(id) {
  if (!cache.has(id)) {
    textureWanted(1);
    cache.set(id, loader.loadAsync(`./models/${id}/${id}.gltf`).then(g => { textureHad(); g.scene.updateMatrixWorld(true); g.box = new THREE.Box3().setFromObject(g.scene); return g; })
      .catch(e => { textureHad(); console.warn(`model ${id}: ${e.message}`); return null; }));
  }
  return cache.get(id);
}

// wet: soaks (darker) and beads (glossier); `soak` 0 for plastic and metal, up to 1 for card and cloth
function wetted(mat, soak) {
  const m = mat.clone();
  if (m.color) m.color.multiplyScalar(1 - 0.35 * soak);
  if (m.roughness !== undefined) m.roughness = Math.max(0.08, m.roughness * (0.45 + 0.25 * soak));
  return m;
}

// every mesh of model `id` once per matrix (each matrix places the model's own frame in the world)
//   far: { at, band } draws the copies beyond `at` metres as Daedala impostors of the model (baked at load from these same
//   materials) and hands each over from its mesh pixel by pixel across `band`; only the copies in view are drawn. For
//   models placed upright and turned about y only (units, pots); updateFar(camera) each frame.
export async function instances(id, matrices, { wet = 0, soak = 0, shadows = true, name = id, far = null } = {}) {
  const g = await loadModel(id);
  const group = new THREE.Group(); group.name = name;
  if (!g || !matrices.length) return group;
  if (far && RENDERER) return farInstances(g, matrices, { wet, soak, shadows, group, far });
  g.scene.traverse(o => {
    if (!o.isMesh) return;
    const mat = Array.isArray(o.material) ? o.material.map(x => wet ? wetted(x, soak) : x) : (wet ? wetted(o.material, soak) : o.material);
    const im = new THREE.InstancedMesh(o.geometry, mat, matrices.length), m = new THREE.Matrix4();
    matrices.forEach((M, k) => { m.multiplyMatrices(M, o.matrixWorld); im.setMatrixAt(k, m); });
    im.castShadow = im.receiveShadow = shadows; im.frustumCulled = false;
    group.add(im);
  });
  return group;
}

// ---- far copies as impostors
let RENDERER = null;
const FAR_SETS = [];
export const useRenderer = r => { RENDERER = r; };
export function updateFar(camera) { for (const f of FAR_SETS) f(camera); }
function farInstances(g, matrices, { wet, soak, shadows, group, far }) {
  const parts = [], bakeObj = new THREE.Group(), n = matrices.length;
  g.scene.updateMatrixWorld(true);
  g.scene.traverse(o => {
    if (!o.isMesh || Array.isArray(o.material)) return;
    const src = wet ? wetted(o.material, soak) : o.material;
    const bakeMat = RENDERER.library.fromMaterial(src), mat = RENDERER.library.fromMaterial(src.clone());
    // (the mesh keeps or drops each pixel by its copy's fade; the impostor the rest)
    mat.maskNode = mat.maskNode ? mat.maskNode.and(ditherKeep(attribute('iFade', 'float'))) : ditherKeep(attribute('iFade', 'float'));
    const geo = o.geometry.clone(); geo.setAttribute('iFade', new THREE.InstancedBufferAttribute(new Float32Array(n), 1));
    const im = new THREE.InstancedMesh(geo, mat, n); im.count = 0; im.castShadow = im.receiveShadow = shadows; im.frustumCulled = false;
    parts.push({ im, local: o.matrixWorld.clone() }); group.add(im);
    const b = new THREE.Mesh(o.geometry, bakeMat); b.matrixAutoUpdate = false; b.matrix.copy(o.matrixWorld); bakeObj.add(b);
  });
  const c = new THREE.Vector3(), size = new THREE.Vector3(); g.box.getCenter(c); g.box.getSize(size);
  const R = size.length() / 2 * 1.02;
  const atlas = bakeImpostors(RENDERER, [{ object: bakeObj, center: [c.x, c.y, c.z], radius: R }], { frames: 8, size: far.size ?? 64 });
  const imp = impostorSet(atlas, n, far.cut ?? 0.45); imp.mesh.castShadow = false; group.add(imp.mesh);
  // each copy: where it stands (its matrix), its scale and turn, and its middle for the distance
  const P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), M4 = new THREE.Matrix4();
  const copies = matrices.map(M => { M.decompose(P, Q, S); const e = M.elements, mid = c.clone().applyMatrix4(M); return { M, x: P.x, y: P.y, z: P.z, s: S.x, yaw: Math.atan2(-e[2], e[0]), mid, r: R * S.x }; });
  const fr = new THREE.Frustum(), PV = new THREE.Matrix4(), sp = new THREE.Sphere(), last = new THREE.Vector3(1e9, 0, 0), lastQ = new THREE.Quaternion(0, 0, 0, 0);
  FAR_SETS.push(camera => {
    if (camera.position.distanceToSquared(last) < 0.04 && camera.quaternion.angleTo(lastQ) < 0.03) return;
    last.copy(camera.position); lastQ.copy(camera.quaternion);
    camera.updateMatrixWorld(); PV.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); fr.setFromProjectionMatrix(PV);
    for (const p of parts) p.im.count = 0;
    let ni = 0;
    for (const k of copies) {
      sp.center.copy(k.mid); sp.radius = k.r + 1; if (!fr.intersectsSphere(sp)) continue;
      const fade = handoff(camera.position.distanceTo(k.mid), far);
      if (fade < 1) for (const p of parts) { M4.multiplyMatrices(k.M, p.local); p.im.setMatrixAt(p.im.count, M4); p.im.geometry.getAttribute('iFade').array[p.im.count] = fade; p.im.count++; }
      if (fade > 0) imp.set(ni++, k.x, k.y, k.z, k.s, k.yaw, fade);
    }
    for (const p of parts) for (const [a, w] of [[p.im.instanceMatrix, 16], [p.im.geometry.getAttribute('iFade'), 1]]) { a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(1, p.im.count) * w); a.needsUpdate = true; }
    imp.commit(ni);
  });
  return group;
}
// one quad per far copy (Daedala's impostorNodes), lit by the scene through the baked normals
function impostorSet(atlas, cap, cut) {
  const quad = new THREE.PlaneGeometry(1, 1), geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index; geo.setAttribute('position', quad.getAttribute('position')); geo.setAttribute('uv', quad.getAttribute('uv'));
  const A = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4), B = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2);
  geo.setAttribute('iA', A); geo.setAttribute('iB', B); geo.instanceCount = 0; geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const q = atlas.slots[0], ia = attribute('iA', 'vec4'), ib = attribute('iB', 'vec2'), c = cos(ib.x), s = sin(ib.x);
  const center = ia.xyz.add(vec3(float(q.center[0]).mul(c).add(float(q.center[2]).mul(s)), float(q.center[1]), float(q.center[2]).mul(c).sub(float(q.center[0]).mul(s))).mul(ia.w));
  const N = impostorNodes({ atlas, center, radius: float(q.radius).mul(ia.w), slot: 0, turn: ib.x, parallax: 6 });
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0, side: THREE.DoubleSide });
  m.positionNode = N.position; m.colorNode = N.albedo; m.normalNode = transformNormalToView(N.normal); m.roughnessNode = N.roughness;
  m.maskNode = N.alpha.greaterThan(cut).and(ditherKeep(varying(ib.y, 'vFarFade'), true));
  const mesh = new THREE.Mesh(geo, m); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.name = 'far_impostors';
  return {
    mesh,
    set(k, x, y, z, scale, yaw, fade) { A.array.set([x, y, z, scale], k * 4); B.array.set([yaw, fade], k * 2); },
    commit(count) { geo.instanceCount = count; for (const [a, w] of [[A, 4], [B, 2]]) { a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(1, count) * w); a.needsUpdate = true; } },
  };
}

// a matrix from a position, a turn about y, a uniform scale, and an optional lift so the model's lowest point sits at y
export async function placeOnGround(id, x, y, z, yaw = 0, scale = 1, extra = null) {
  const g = await loadModel(id), lift = g ? -g.box.min.y * scale : 0;
  const M = new THREE.Matrix4().compose(new THREE.Vector3(x, y + lift, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(scale, scale, scale));
  return extra ? M.multiply(extra) : M;
}

// the settled rubbish: per piece its model, scale, rotation and position from the bake
// (skip(x, z): pieces drawn elsewhere, such as the ones the surge floats away)
export async function settledJunk(pack, manifest, { skip = null } = {}) {
  const ids = manifest.junkModels, per = 14, byModel = new Map(), P = pack.place;
  for (let o = 0; o < P.length; o += per) {
    const m = P[o], s = P[o + 1], R = P.subarray(o + 2, o + 11), t = P.subarray(o + 11, o + 14);
    if (skip?.(t[0], t[2])) continue;
    const g = await loadModel(ids[m]); if (!g) continue;
    // world = R (s (v - lift)) + t, the lift putting the model's lowest point at 0 as the bake did
    const M = new THREE.Matrix4().set(R[0] * s, R[1] * s, R[2] * s, t[0], R[3] * s, R[4] * s, R[5] * s, t[1], R[6] * s, R[7] * s, R[8] * s, t[2], 0, 0, 0, 1)
      .multiply(new THREE.Matrix4().makeTranslation(0, -g.box.min.y, 0));
    (byModel.get(m) ?? byModel.set(m, []).get(m)).push(M);
  }
  const SOAK = { cardboard_box_01: 1, wooden_crate_01: 0.6 };
  const groups = await Promise.all([...byModel].map(([m, Ms]) => instances(ids[m], Ms, { wet: 1, soak: SOAK[ids[m]] ?? 0 })));
  const all = new THREE.Group(); groups.forEach(g => all.add(g)); all.name = 'junk_models';
  return all;
}

// the air conditioners: a scanned outdoor unit wherever the facade hung one (backed onto the wall, facing out) and on the
// roofs where it put plant
// (only those on the walls facing the street, which are seen up close: the scan has 19,000 triangles; the rest stay boxes)
export const scannedUnit = (U, k) => { const [x, , , nx] = U.slice(k, k + 6); return Math.abs(x) < 7.5 && Math.abs(nx) > 0.9 && Math.sign(nx) === -Math.sign(x); };
export async function airConditioners(manifest) {
  const id = 'exterior_aircon_unit', g = await loadModel(id); if (!g) return new THREE.Group();
  const size = new THREE.Vector3(), c = new THREE.Vector3(); g.box.getSize(size); g.box.getCenter(c);
  const Ms = [], U = manifest.units ?? [], Pl = manifest.plant ?? [];
  for (let k = 0; k < U.length; k += 6) {
    if (!scannedUnit(U, k)) continue;
    const [x, y, z, nx, nz, w] = U.slice(k, k + 6), s = (w * 1.1) / size.x, back = 0.25 - 0.03 - size.z * s / 2;
    Ms.push(new THREE.Matrix4().compose(new THREE.Vector3(x - nx * back, y, z - nz * back), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(nx, nz)), new THREE.Vector3(s, s, s)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z)));
  }
  for (let k = 0; k < Pl.length; k += 6) {
    const [x, y, z, w, h, d] = Pl.slice(k, k + 6), s = Math.min(w / size.x, h / size.y) * 1.2, yaw = (Math.round((x * 7 + z * 3) % 4) * Math.PI) / 2;
    Ms.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y - g.box.min.y * s + 0.02, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(s, s, s)).multiply(new THREE.Matrix4().makeTranslation(-c.x, 0, -c.z)));
  }
  return instances(id, Ms, { wet: 1, soak: 0.1, name: 'aircon', shadows: false, far: { at: 14, band: 4 } });
}

// plants: small pots on a share of the window sills facing the street (lower floors), a planter on some; big pots by a few
// shop doors. A sill: [x, y, z, nx, nz, width, depth]
export async function plants(manifest, groundAt) {
  const S = manifest.sills ?? [], small = [], boxes = [], hash = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
  for (let k = 0; k < S.length; k += 7) {
    const [x, y, z, nx, nz, w] = S.slice(k, k + 7), h = hash(x, z + y);
    if (!(Math.abs(x) < 7.5 && Math.abs(nx) > 0.9 && Math.sign(nx) === -Math.sign(x)) || y - groundAt(x, z) > 15 || h > 0.2) continue;
    const yaw = Math.atan2(nx, nz), along = new THREE.Vector3(nz, 0, -nx);
    if (h < 0.06 && w > 0.9) boxes.push(await placeOnGround('planter_box_01', x + nx * 0.12, y, z + nz * 0.12, yaw, Math.min(1, (w - 0.1) / 0.91)));
    else for (let q = 0, n = 1 + Math.floor(hash(z, x) * 3); q < n; q++) { const off = (q - (n - 1) / 2) * 0.24; small.push(await placeOnGround('potted_plant_04', x + along.x * off + nx * 0.02, y, z + along.z * off + nz * 0.02, yaw + q, 0.9 + hash(q, x) * 0.5)); }
  }
  const big = [];
  for (const [x, z, id] of manifest.plan.DOOR_PLANTS ?? []) big.push([id, await placeOnGround(id, x, groundAt(x, z), z, x * 3, 1)]);
  const g = new THREE.Group(); g.name = 'plants';
  g.add(await instances('potted_plant_04', small, { wet: 1, soak: 0.3, shadows: false, far: { at: 12, band: 4 } }), await instances('planter_box_01', boxes, { wet: 1, soak: 0.3, shadows: false, far: { at: 12, band: 4 } }));
  for (const id of ['potted_plant_01', 'potted_plant_02']) g.add(await instances(id, big.filter(b => b[0] === id).map(b => b[1]), { wet: 1, soak: 0.3, far: { at: 18, band: 4 } }));
  return g;
}

// the food cart under the tarp (a scanned cart turned to face the street), its gas bottle, and plastic chairs round it
export async function streetModels(manifest, groundAt) {
  const plan = manifest.plan, C = plan.CART, g = new THREE.Group(); g.name = 'street_models';
  g.add(await instances('CoffeeCart_01', [await placeOnGround('CoffeeCart_01', C.x, groundAt(C.x, C.z), C.z, Math.PI / 2, 0.75)], { wet: 1, soak: 0.3 }));
  g.add(await instances('propane_tank', [await placeOnGround('propane_tank', C.x - 0.15, groundAt(C.x, C.z + 1.0), C.z + 1.0, 0.4, 1)], { wet: 1 }));
  const chairs = []; for (const [k, st] of (plan.STOOLS ?? []).entries()) chairs.push(await placeOnGround('plastic_monobloc_chair_01', st.x, groundAt(st.x, st.z), st.z, -Math.PI / 2 + (k - 1) * 0.5, 1));
  g.add(await instances('plastic_monobloc_chair_01', chairs, { wet: 1 }));
  return g;
}
