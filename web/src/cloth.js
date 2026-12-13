// Cloth in the street, live with Daedala's cloth solver, blown by the street's wind: striped canvas awnings over some shops
// (pinned to the wall, tied at the front), laundry on a line across the alley, long banners off the poles, and a blue
// tarp shelter on the west pavement that fills with rain, sags, and when a tie gives, dumps it all into the street.
import * as THREE from 'three/webgpu';
import { createCloth } from 'daedala/solvers/cloth';
import { attribute, vec3, float, mix, step, fract, positionWorld, smoothstep, select } from 'three/tsl';
import { fabric } from './fabric.js';

// a sheet of nu x nv points spanning corner c along du (nu points) and dv (nv points)
function sheet(c, du, dv, nu, nv) {
  const P = [], tris = [];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = i / (nu - 1), b = j / (nv - 1); P.push(c[0] + du[0] * a + dv[0] * b, c[1] + du[1] * a + dv[1] * b, c[2] + du[2] * a + dv[2] * b); }
  for (let j = 0; j + 1 < nv; j++) for (let i = 0; i + 1 < nu; i++) { const a = j * nu + i; tris.push(a, a + 1, a + nu + 1, a, a + nu + 1, a + nu); }
  return { P: Float32Array.from(P), tris: Int32Array.from(tris), nu, nv, idx: (i, j) => j * nu + i, lu: Math.hypot(...du), lv: Math.hypot(...dv) };
}

export function createStreetCloth(manifest, groundAt, windAt) {
  const plan = manifest.plan, items = [];
  const streetTowers = plan.TOWERS.filter(t => Math.abs(t.side < 0 ? t.x1 : t.x0) < plan.KERB_TO + 1.5);
  // what the cloth cannot pass through: the signs (shop signs on the fascias, blades) and the poles (utility and lamp), each
  // cloth only given those within a few metres of it
  const solid = [
    ...plan.SIGNS.map(s => ({ min: [s.x - s.d / 2, s.y - s.h / 2, s.z - s.w / 2], max: [s.x + s.d / 2, s.y + s.h / 2, s.z + s.w / 2] })),
    ...plan.POLES.map(p => ({ min: [p.x - 0.16, p.y0, p.z - 0.16], max: [p.x + 0.16, p.y0 + p.height, p.z + 0.16] })),
    ...plan.LAMPS.map(l => ({ min: [l.x - 0.09, groundAt(l.x, l.z), l.z - 0.09], max: [l.x + 0.09, groundAt(l.x, l.z) + l.height, l.z + 0.09] })),
  ];
  const near = P => { let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < P.length; i += 3) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], P[i + c]); hi[c] = Math.max(hi[c], P[i + c]); }
    return solid.filter(b => b.min.every((v, c) => v < hi[c] + 2.5) && b.max.every((v, c) => v > lo[c] - 2.5)); };
  const add = (s, opts, look) => {
    const sim = createCloth({ P: s.P, tris: s.tris, ground: groundAt, boxes: near(s.P), thickness: 0.02, drag: 0.7, ...opts });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(s.P), 3));
    geo.setAttribute('wet', new THREE.BufferAttribute(new Float32Array(s.P.length / 3), 1));
    const uvs = new Float32Array(s.nu * s.nv * 2); for (let j = 0; j < s.nv; j++) for (let i = 0; i < s.nu; i++) uvs.set([i / (s.nu - 1), j / (s.nv - 1)], (j * s.nu + i) * 2);
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute('uvm', new THREE.BufferAttribute(uvs.map((v, i) => v * (i % 2 ? s.lv : s.lu)), 2));   // metres along the cloth, for the weave
    geo.setIndex(new THREE.BufferAttribute(Uint32Array.from(s.tris), 1));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, look); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
    items.push({ sim, mesh, geo });
    return items[items.length - 1];
  };
  // canvas: stripes across the uv's first axis, darker where wet
  const canvas = (a, b) => { const u = attribute('uv', 'vec2'); return fabric('canvas', { colorNode: mix(vec3(...a), vec3(...b), step(0.5, fract(u.x.mul(7.0)))).mul(0.6) }); };
  // awnings over every third shop on the street: 3 m wide, 1.3 m out, pinned along the wall, the front corners tied down
  streetTowers.filter((_, k) => k % 3 === 1).forEach((t, k) => {
    const face = t.side < 0 ? t.x1 : t.x0, out = -t.side, z0 = t.z0 + 1.0, w = Math.min(3, t.z1 - t.z0 - 2), y = groundAt(face, z0) + 3.35;
    const s = sheet([face + out * 0.05, y, z0], [0, 0, w], [out * 1.35, -0.25, 0], 13, 7);
    const pinned = new Uint8Array(s.nu * s.nv); for (let i = 0; i < s.nu; i++) pinned[s.idx(i, 0)] = 1;
    const fx = face + out * 1.35, fy = y - 0.45;
    const ties = [[s.idx(0, s.nv - 1), [fx, fy, z0]], [s.idx(s.nu - 1, s.nv - 1), [fx, fy, z0 + w]]].map(([point, anchor]) => ({ point, anchor, length: 0.05, strength: 0 }));
    const cols = [[[0.8, 0.12, 0.1], [0.85, 0.82, 0.75]], [[0.1, 0.4, 0.22], [0.85, 0.82, 0.75]], [[0.12, 0.25, 0.6], [0.82, 0.8, 0.72]]][k % 3];
    add(s, { pinned, ties, density: 0.4, bend: 0.02, damping: 1.2 }, canvas(cols[0], cols[1]));
  });
  // laundry across the alley: a line between its walls, shirts and sheets pegged along it
  {
    const z = plan.ALLEY.z0 + 1.2, y = groundAt(9, z) + 6.2, x0 = plan.KERB_TO + 1.5;
    const colors = [[0.75, 0.72, 0.65], [0.15, 0.3, 0.55], [0.6, 0.15, 0.2], [0.8, 0.65, 0.2], [0.3, 0.5, 0.35], [0.85, 0.85, 0.85]];
    for (let k = 0; k < 6; k++) {
      const xa = x0 + 0.4 + k * 1.05, w = 0.55 + (k % 3) * 0.15, h = 0.7 + (k % 2) * 0.3;
      const s = sheet([xa, y, z], [w, 0, 0], [0, -h, 0], 5, 6);
      const pinned = new Uint8Array(s.nu * s.nv); pinned[s.idx(0, 0)] = 1; pinned[s.idx(s.nu - 1, 0)] = 1; pinned[s.idx(2, 0)] = 1;
      const m = fabric(['cotton', 'denim', 'cotton', 'canvas2', 'cotton', 'canvas2'][k], { color: colors[k].map(c => c * 0.55) });
      add(s, { pinned, density: 0.25, bend: 0.05, damping: 0.8 }, m);
    }
  }
  // banners hanging off two of the poles' crossarms
  for (const p of plan.POLES.filter((_, k) => k % 2 === 1)) {
    const top = p.y0 + p.height - 0.9, s = sheet([p.x + 0.15, top, p.z - 0.3], [0, 0, 0.6], [0, -2.4, 0], 5, 13);
    const pinned = new Uint8Array(s.nu * s.nv); for (let i = 0; i < s.nu; i++) pinned[s.idx(i, 0)] = 1;
    const u = attribute('uv', 'vec2');
    const m = fabric('canvas2', { colorNode: mix(vec3(0.55, 0.04, 0.05), vec3(0.75, 0.6, 0.1), step(0.9, u.y).add(step(u.y, 0.06)).min(1)) });
    add(s, { pinned, density: 0.3, bend: 0.05, damping: 0.6 }, m);
  }
  // the tarp shelter on the west pavement: tied to the facade high and to two stall poles low by the kerb, sloping to the
  // street; heavy rain pools in it. Its front-right tie is the weak one.
  const tt = streetTowers.find(t => t.side < 0 && t.z0 < 22 && t.z1 > 25.4) ?? streetTowers.find(t => t.side < 0 && t.z1 > 20);
  const zt = Math.max(tt.z0 + 0.4, 21.6), face = tt.x1, yF = groundAt(face, zt) + 2.75, xP = -(plan.ROAD + 0.55), yP = groundAt(xP, zt) + 2.5;
  // cut with slack: 12 % bigger than the span of its ties, so it droops and holds water in the middle
  const span = [xP - face, 0, 3.2], slack = 1.12, cx = (face + xP) / 2, cz = zt + 1.6;
  const ts = sheet([cx - span[0] * slack / 2, (yF + yP) / 2, cz - span[2] * slack / 2], [0, 0, span[2] * slack], [span[0] * slack, 0, 0], 14, 11);
  // a woven polyethylene tarp: the weave shows, rain beads on it, glossy only where the water stands
  const wet = attribute('wet', 'float');
  const tarpLook = fabric('nylon', { color: [0.05, 0.17, 0.45], pooled: smoothstep(0.02, 0.3, wet), tile: 0.22 });
  // held all round its frame: the wall side pinned to a batten, every other edge point tied to the frame (the bar between
  // the poles, the side rails), so the middle sags and holds water; the storm brings the front bar down
  const pinnedT = new Uint8Array(ts.nu * ts.nv); for (let i = 0; i < ts.nu; i++) pinnedT[ts.idx(i, 0)] = 1;
  const off = Math.sign(xP - face) * 0.05, rail = (i, j) => { const a = i / (ts.nu - 1), b = j / (ts.nv - 1); return [face + off + (xP - face - off) * b, yF + (yP - yF) * b, zt + 3.2 * a]; };
  const tieList = [];
  for (let i = 0; i < ts.nu; i++) tieList.push({ point: ts.idx(i, ts.nv - 1), anchor: rail(i, ts.nv - 1), length: 0.03, strength: 0, front: true });
  for (let j = 1; j < ts.nv - 1; j++) for (const i of [0, ts.nu - 1]) tieList.push({ point: ts.idx(i, j), anchor: rail(i, j), length: 0.03, strength: 0, front: j > ts.nv / 2 });
  // pin the wall side where the battens hold it
  for (let i = 0; i < ts.nu; i++) { const a = rail(i, 0), k = ts.idx(i, 0); ts.P[k * 3] = a[0]; ts.P[k * 3 + 1] = a[1]; ts.P[k * 3 + 2] = a[2]; }
  const tarp = add(ts, { pinned: pinnedT, ties: tieList.map(({ front, ...t }) => t), tethers: false, density: 0.18, bend: 0.03, damping: 1.4, rain: 0.05, capacity: 0.6, flow: 25 }, tarpLook);   // rain about twice the storm's, so the pool fills in under a minute
  const frontTies = tieList.map((t, k) => t.front ? k : -1).filter(k => k >= 0);
  // the stall's two poles
  const poleGeo = new THREE.CylinderGeometry(0.04, 0.04, 1, 8), poleMat = new THREE.MeshStandardNodeMaterial({ color: 0x2a2a2c, metalness: 0.7, roughness: 0.4 });
  const poles = [zt, zt + 3.2].map(z => { const g0 = groundAt(xP, z), m = new THREE.Mesh(poleGeo, poleMat); m.scale.y = yP - g0; m.position.set(xP, g0 + (yP - g0) / 2, z); return m; });
  // it has been raining a while: start with water already pooled in the middle
  for (let j = 3; j < ts.nv - 3; j++) for (let i = 4; i < ts.nu - 4; i++) tarp.sim.water[ts.idx(i, j)] = 0.6;   // (about 18 kg to start: a pool you can see fall when it goes; much more and the cloth's water runs away)
  let spills = [], spilledTotal = 0;
  return {
    meshes: [...items.map(i => i.mesh), ...poles], tarp,
    // the weak tie gives (the storm calls this); the water pours off that corner
    breakTarp() { for (const k of frontTies) tarp.sim.ties[k].strength = 1e-6; },
    get spills() { return spills; },
    get spilled() { return spilledTotal; }, get water() { return tarp.sim.waterTotal(); },
    step(dt, time) {
      spills = [];
      for (const it of items) {
        it.sim.step(dt, 12, (x, y, z) => windAt(x, y, z), time);
        if (it === tarp) for (const s of it.sim.spills) { spills.push(s); spilledTotal += s.mass; }
        const p = it.geo.attributes.position.array; for (let i = 0; i < p.length; i++) p[i] = it.sim.P[i];
        it.geo.attributes.position.needsUpdate = true; it.geo.computeVertexNormals();
        if (it === tarp) { const w = it.geo.attributes.wet.array; for (let i = 0; i < w.length; i++) w[i] = it.sim.water[i] * 20; it.geo.attributes.wet.needsUpdate = true; }
      }
    },
  };
}
