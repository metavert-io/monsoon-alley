// The overhead cables, live: Daedala's XPBD cable solver (the same file its cables op uses) swinging the settled cables in
// the wind; and the big sign hung over the street on four cables, which a storm gust can tear loose.
import * as THREE from 'three/webgpu';
import { createCables } from 'daedala/solvers/cables';
import { LineSegments2 } from 'three/addons/lines/webgpu/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { perlin } from './noise.js';

export function createCablesLive(pack, plan, groundAt, { signMaterials = null, widths = null, windAt = null } = {}) {
  const P = [], inv = [], links = [], rest = [], lines = [], lineWidth = [];
  // the street's cables: their settled nodes, pinned at both ends, 0.6 kg per metre
  const ranges = [];
  for (let c = 0; c < pack.start.length; c++) {
    const s = pack.start[c], n = pack.count[c], base = P.length / 3;
    ranges.push([base, n]);
    for (let k = 0; k < n; k++) { P.push(pack.P[(s + k) * 3], pack.P[(s + k) * 3 + 1], pack.P[(s + k) * 3 + 2]); inv.push(k === 0 || k === n - 1 ? 0 : 1 / 0.25); }
    for (let k = 1; k < n; k++) { const a = base + k - 1, b = base + k; links.push(a, b); rest.push(Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2])); lines.push(a, b); lineWidth.push(widths?.[c] ?? 0.016); }
  }
  // the hanging sign: a rigid plate of four corner nodes (10 kg each), braced across both diagonals so it keeps its shape and
  // can tip over when it lands; its two top corners hung from one anchor on each side
  const H = plan.HANGING, half = H.w / 2;
  const node = (y, z) => { P.push(H.x, y, z); inv.push(1 / 10); return P.length / 3 - 1; };
  const cN = node(H.y + H.h / 2, H.z - half), cS = node(H.y + H.h / 2, H.z + half), bN = node(H.y - H.h / 2, H.z - half), bS = node(H.y - H.h / 2, H.z + half);
  const plate = [cN, cS, bN, bS];
  for (const [a, b, L] of [[cN, cS, H.w], [bN, bS, H.w], [cN, bN, H.h], [cS, bS, H.h], [cN, bS, Math.hypot(H.w, H.h)], [cS, bN, Math.hypot(H.w, H.h)]]) { links.push(a, b); rest.push(L); }
  const hangLinks = [];
  H.anchors.forEach((a, k) => {
    const to = k % 2 === 0 ? cN : cS, b = [P[to * 3], P[to * 3 + 1], P[to * 3 + 2]], segs = 10, base = P.length / 3;
    for (let s = 0; s <= segs; s++) { const t = s / segs; P.push(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t); inv.push(s === 0 ? 0 : 1 / 0.12); }
    const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * 1.03 / segs;
    for (let s = 0; s < segs; s++) { links.push(base + s, base + s + 1); rest.push(L); lines.push(base + s, base + s + 1); lineWidth.push(0.022); }
    links.push(base + segs, to); rest.push(0.01); hangLinks.push(links.length / 2 - 1);   // the cable's end tied to the sign's corner
  });
  // the sign is heavy for its size: the wind pushes it far less than it pushes a cable
  const dragScale = new Float32Array(P.length / 3).fill(1); for (const c of plate) dragScale[c] = 0.08;
  const sim = createCables({ P: Float32Array.from(P), invMass: Float32Array.from(inv), links: Int32Array.from(links), rest: Float32Array.from(rest), damping: 0.6, drag: 0.9, iterations: 3, dragScale });
  // drawing: lines with real widths (thin power lines, thicker steel, fat telecom bundles), updated from the solver each frame
  const bands = [[0, 0.014, 0.012], [0.014, 0.026, 0.018], [0.026, 1, 0.04]].map(([lo, hi, w]) => {
    const segs = []; for (let k = 0; k < lineWidth.length; k++) if (lineWidth[k] >= lo && lineWidth[k] < hi) segs.push(k);
    const geo = new LineSegmentsGeometry(); geo.setPositions(new Float32Array(segs.length * 6));
    const mat = new THREE.Line2NodeMaterial({ color: 0x0a0a0c, linewidth: w, worldUnits: true });
    const mesh = new LineSegments2(geo, mat); mesh.frustumCulled = false;
    return { segs, geo, mesh };
  });
  const lineMesh = new THREE.Group(); bands.forEach(b => lineMesh.add(b.mesh));
  const sign = new THREE.Mesh(new THREE.BoxGeometry(0.25, H.h, H.w), signMaterials ?? new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(H.color).multiplyScalar(2.2) }));
  sign.castShadow = true;
  const signLight = new THREE.PointLight(new THREE.Color(H.color), 18, 14, 1.6);
  sign.add(signLight);
  let wind = 0, landed = false, cutAt = [], onLand = null, cutCb = null, lowFrame = 0, lowCache = null, onFree = null, dropping = false, handed = false;
  const groundY = (x, z) => groundAt(x, z) + 0.05;
  return {
    group: [lineMesh, sign],
    setWind(w) { wind = w; },
    // a storm gust tears the sign loose: one cable, then the other on that side, then the rest
    drop(cb, onCut = null, free = null) { const t = performance.now(); cutAt = [[t, 0], [t + 1200, 2], [t + 2800, 1], [t + 2900, 3]]; /* one corner from each side, then both of the other: it dangles, twists, and drops into the road */ onLand = cb; cutCb = onCut; onFree = free; dropping = true; },
    // the point a fraction f along street cable c (between its nodes), for things hung on it
    along(c, f) { const r = ranges[c]; if (!r) return null; const [b, n] = r, u = f * (n - 1), k = Math.min(n - 2, Math.floor(u)), t = u - k, i = b + k, j = i + 1;
      return [sim.P[i * 3] * (1 - t) + sim.P[j * 3] * t, sim.P[i * 3 + 1] * (1 - t) + sim.P[j * 3 + 1] * t, sim.P[i * 3 + 2] * (1 - t) + sim.P[j * 3 + 2] * t]; },
    // each street cable's lowest node (where the rain drips off), refreshed every few frames
    lows() { if (++lowFrame % 10 === 0) lowCache = ranges.map(([b, n]) => { let lo = b; for (let k = b; k < b + n; k++) if (sim.P[k * 3 + 1] < sim.P[lo * 3 + 1]) lo = k; return [sim.P[lo * 3], sim.P[lo * 3 + 1] - 0.02, sim.P[lo * 3 + 2]]; }); return lowCache; },
    step(dt, time) {
      const now = performance.now();
      cutAt = cutAt.filter(([t, k]) => { if (now >= t) { sim.cut(hangLinks[k]); const a = H.anchors[k]; cutCb?.(k, a); return false; } return true; });
      // the street's air where the wind field is given (small eddies on top), else a gusting uniform wind
      const gust = w => (x, y, z, t) => { const g = 1 + 0.8 * perlin(x * 0.12 + t * 0.35, y * 0.1, z * 0.12); return [w * g, 0, w * 0.25 * g]; };
      const field = windAt ? (x, y, z, t) => { const a = windAt(x, y, z), e = 1 + 0.35 * perlin(x * 0.3 + t * 0.8, y * 0.3, z * 0.3); return [a[0] * e, a[1] * e, a[2] * e]; } : null;
      sim.step(dt, 8, field ?? (wind > 0 ? gust(wind) : null), time);
      // the sign's corners land on the street: stop there with friction, and splash once
      for (const c of plate) {
        const y = groundY(sim.P[c * 3], sim.P[c * 3 + 2]);
        if (sim.P[c * 3 + 1] < y) { sim.P[c * 3 + 1] = y; sim.V[c * 3] *= 0.6; sim.V[c * 3 + 1] = Math.max(0, -sim.V[c * 3 + 1] * 0.15); sim.V[c * 3 + 2] *= 0.6; if (!landed && !handed) { landed = true; onLand?.(sim.P[c * 3], sim.P[c * 3 + 2]); } }
      }
      for (const b of bands) {
        const buf = b.geo.attributes.instanceStart.data, arr = buf.array;
        b.segs.forEach((k, q) => { const a = lines[k * 2], c = lines[k * 2 + 1]; arr[q * 6] = sim.P[a * 3]; arr[q * 6 + 1] = sim.P[a * 3 + 1]; arr[q * 6 + 2] = sim.P[a * 3 + 2]; arr[q * 6 + 3] = sim.P[c * 3]; arr[q * 6 + 4] = sim.P[c * 3 + 1]; arr[q * 6 + 5] = sim.P[c * 3 + 2]; });
        buf.needsUpdate = true;
      }
      // the sign: centred on its four corners, turned to match them
      const at = c => new THREE.Vector3(sim.P[c * 3], sim.P[c * 3 + 1], sim.P[c * 3 + 2]);
      const [tN, tS, lN, lS] = plate.map(at), along = tS.clone().sub(tN).normalize(), upv = tN.clone().add(tS).sub(lN).sub(lS).normalize();
      const nrm = new THREE.Vector3().crossVectors(upv, along).normalize(), up2 = new THREE.Vector3().crossVectors(along, nrm).normalize();
      sign.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(nrm, up2, along));
      sign.position.copy(tN.add(tS).add(lN).add(lS).multiplyScalar(0.25));
      // the last cable gone and the sign about to hit: the rigid world takes it from here (where it is, how it is turned,
      // how fast it moves)
      if (dropping && !handed && onFree && cutAt.length === 0) {
        const low = Math.min(...plate.map(c => sim.P[c * 3 + 1] - groundY(sim.P[c * 3], sim.P[c * 3 + 2])));
        if (low < 0.6) {
          handed = true; sign.visible = false;
          const v = new THREE.Vector3(); for (const c of plate) v.add(new THREE.Vector3(sim.V[c * 3], sim.V[c * 3 + 1], sim.V[c * 3 + 2])); v.multiplyScalar(0.25);
          onFree(sign.position.clone(), sign.quaternion.clone(), v);
        }
      }
    },
  };
}
