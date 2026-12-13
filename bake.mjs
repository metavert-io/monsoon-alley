// Bake Monsoon Alley for the page: cook the scenes with Daedala and write web/public/data/*.bin and manifest.json.
//   node bake.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { graph, cook, triangulate, closeGpu, recordOutput } from 'daedala';
import * as P from './scenes/plan.ts';
import { buildStorm } from './scenes/storm.ts';
import { buildCity } from './scenes/city.ts';
import { buildClutter, JUNK_MODELS } from './scenes/clutter.ts';
import { buildSignPieces, buildSignParts } from './scenes/sign.ts';
import { buildCovers } from './scenes/covers.ts';

const OUT = new URL('./web/public/data/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const t0 = performance.now();
const G = graph('monsoon-bake', g => { const c = buildCity(g); const s = buildStorm(g, 180); const j = buildClutter(g); g.output(c.towers, c.props, c.signs, c.cables, c.groundDrawn, s.flood, g.normal('junk_smooth', j.settled), buildSignPieces(g), buildSignParts(g), ...buildCovers(g)); });
const { values } = await cook(G, { cacheDir: new URL('./.daedala/cache/', import.meta.url).pathname, log: (...a) => process.env.VERBOSE && console.log(...a) });
const files = {};
let weatherDims = null;
// from: the graph nodes a pack is made from (output provenance: .daedala/outputs.json, `daedala outputs`)
const write = (name, arrays, from = []) => {
  // one file per pack: the arrays one after another (float32 unless typed otherwise), offsets in the manifest
  let off = 0; const parts = [], index = {};
  for (const [k, a] of Object.entries(arrays)) {
    const buf = Buffer.from(a.buffer, a.byteOffset, a.byteLength);
    index[k] = { offset: off, length: a.length, type: a.constructor.name };
    parts.push(buf); off += buf.byteLength;
  }
  writeFileSync(OUT + name + '.bin', Buffer.concat(parts)); files[name] = { file: name + '.bin', bytes: off, arrays: index };
  recordOutput(OUT + name + '.bin', { graph: G, nodes: from });
};

// triangles of a geometry, each with its face normal, and chosen point attributes per corner
function triangles(geo, attrs = []) {
  const { tri } = triangulate(geo), nt = tri.length / 3, Pp = geo.P;
  const pos = new Float32Array(nt * 9), nrm = new Float32Array(nt * 9), extra = Object.fromEntries(attrs.map(a => [a, new Float32Array(nt * 3 * geo.points.get(a).size)]));
  for (let t = 0; t < nt; t++) {
    const v = [0, 1, 2].map(k => geo.vertPoint[tri[t * 3 + k]]), p = v.map(i => [Pp[i * 3], Pp[i * 3 + 1], Pp[i * 3 + 2]]);
    const e1 = [0, 1, 2].map(c => p[1][c] - p[0][c]), e2 = [0, 1, 2].map(c => p[2][c] - p[0][c]);
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], l = Math.hypot(...n) || 1;
    for (let k = 0; k < 3; k++) {
      pos.set(p[k], (t * 3 + k) * 3); nrm.set(n.map(x => x / l), (t * 3 + k) * 3);
      for (const a of attrs) { const at = geo.points.get(a), s = at.size; for (let c = 0; c < s; c++) extra[a][(t * 3 + k) * s + c] = at.data[v[k] * s + c]; }
    }
  }
  return { position: pos, normal: nrm, ...extra };
}
// prim attributes onto points (the towers carry them per footprint)
function primToPoints(geo, names) {
  for (const n of names) { const a = geo.prims.get(n), d = new Float32Array(geo.pointCount * a.size); for (let p = 0; p < geo.primCount; p++) for (let k = geo.primStart[p]; k < geo.primStart[p + 1]; k++) for (let c = 0; c < a.size; c++) d[geo.vertPoint[k] * a.size + c] = a.data[p * a.size + c]; geo.points.set(n, 'f32', a.size, d); }
  return geo;
}

// ground: every layer the page needs, and the storm's water after three minutes as the starting state
const flood = values.get('flood').fields.get('terrain'), street = values.get('street').fields.get('terrain');
// where the storm's water stood and ran (its record): wet share of the time, and its mean speed while wet, as bytes
const secs = values.get('flood').detail.shallow.seconds, wt = flood.layer('wetTime'), rl = flood.layer('runLength'), grime = new Uint8Array(wt.length * 4);
for (let i = 0; i < wt.length; i++) { grime[i * 4] = Math.round(Math.min(1, wt[i] / secs) * 255); grime[i * 4 + 1] = Math.round(Math.min(1, wt[i] > 0.5 ? rl[i] / wt[i] : 0) * 255); grime[i * 4 + 3] = 255; }
write('grime', { rgba: grime }, ['flood']);
write('ground', { height: street.layer('height'), solid: street.layer('solid'), road: street.layer('road'), pavement: street.layer('pavement'), drains: street.layer('drains'), alley: street.layer('alley'),
  water: flood.layer('water'), u: flood.layer('u'), v: flood.layer('v') }, ['street', 'flood']);
// the buildings: points shared within each quad; one index list per material (walls and parapets also per wall style, so
// each style is one texture set)
{
  const b = values.get('towers'), { tri } = triangulate(b), mat = b.points.get('mat').data, seed = b.points.get('seed').data, style = b.points.get('style').data, groups = {};
  for (let t = 0; t < tri.length; t += 3) {
    const v = [0, 1, 2].map(k => b.vertPoint[tri[t + k]]), m = mat[v[0]];
    const key = (m === 0 || m === 8) ? `wall${style[v[0]]}` : `m${m}`;
    (groups[key] ??= []).push(...v);
  }
  const pa = n => Float32Array.from(b.points.get(n).data);
  write('buildings', { position: Float32Array.from(b.P), normal: pa('N'), uv: pa('uv'), wuv2: pa('wuv2'), wuv: pa('wuv'), wsize: pa('wsize'), wid: pa('wid'), seed: pa('seed'), lit: pa('lit'), level: Float32Array.from(b.points.get('level').data),
    ...Object.fromEntries(Object.entries(groups).map(([k, ix]) => ['index_' + k, Uint32Array.from(ix)])) }, ['towers']);
  // the weathering atlas as RGBA bytes: wet, dirt, rust, moss
  const f = b.fields.get('weather'), [AW, AH] = f.dims, rgba = new Uint8Array(AW * AH * 4), Ls = ['wet', 'dirt', 'rust', 'moss'].map(n => f.layer(n));
  for (let t = 0; t < AW * AH; t++) for (let c = 0; c < 4; c++) rgba[t * 4 + c] = Math.round(Math.min(1, Math.max(0, Ls[c][t])) * 255);
  const soot = new Uint8Array(AW * AH), sl = f.layer('soot'); for (let t = 0; t < AW * AH; t++) soot[t] = Math.round(Math.min(1, Math.max(0, sl[t])) * 255);
  write('weather', { rgba, soot }, ['towers']);
  weatherDims = [AW, AH];
}
write('props', triangles(values.get('street_things'), ['kind']), ['street_things']);
// the hanging sign's pieces, in the sign's own frame: triangles with flat normals, the piece and whether a face is a cut
{
  const f = values.get('sign_fractured'), piece = f.prims.data('piece'), inside = f.prims.data('inside'), pos = [], nrm = [], pc = [], ins = [], prt = [];
  for (let p = 0; p < f.primCount; p++) {
    const vs = Array.from(f.vertPoint.subarray(f.primStart[p], f.primStart[p + 1])).map(i => [f.P[i * 3], f.P[i * 3 + 1], f.P[i * 3 + 2]]);
    for (let k = 1; k + 1 < vs.length; k++) {
      const t = [vs[0], vs[k], vs[k + 1]], e1 = [0, 1, 2].map(c => t[1][c] - t[0][c]), e2 = [0, 1, 2].map(c => t[2][c] - t[0][c]);
      const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], l = Math.hypot(...n) || 1;
      for (const v of t) { pos.push(...v); nrm.push(...n.map(x => x / l)); pc.push(piece[p]); ins.push(inside[p]); prt.push(0); }
    }
  }
  // the rim, frame and tubes (their piece, break faces and material per point)
  const q = triangles(values.get('sign_parts'), ['piece', 'inside', 'part']);
  pos.push(...q.position); nrm.push(...q.normal); pc.push(...q.piece); ins.push(...q.inside); prt.push(...q.part);
  write('signpieces', { position: Float32Array.from(pos), normal: Float32Array.from(nrm), piece: Float32Array.from(pc), inside: Float32Array.from(ins), part: Float32Array.from(prt) }, ['sign_fractured', 'sign_parts']);
}
// the rubbish where it settled: each model piece as a placement (its model, scale, rotation and position, recovered from
// three of its points before and after), the cones as triangles
{
  const js = values.get('junk_smooth'), item = js.points.get('item').data, model = js.points.get('model').data, scale = js.points.get('scale').data, L = js.points.get('L').data, P = js.P;
  const byItem = new Map(); for (let i = 0; i < js.pointCount; i++) { let a = byItem.get(item[i]); if (!a) byItem.set(item[i], a = []); a.push(i); }
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], nrm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
  const frame = (a, b, c) => { const e1 = nrm(sub(b, a)), e3 = nrm(crs(e1, sub(c, a))), e2 = crs(e3, e1); return [e1, e2, e3]; };
  const placed = [];
  for (const [it, idx] of byItem) {
    const m = model[idx[0]]; if (m < 0) continue;
    const l = i => [L[i * 3], L[i * 3 + 1], L[i * 3 + 2]], w = i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
    // three points far apart: a, the farthest from it, the farthest from that line
    const a = idx[0]; let b = a, c = a, best = 0;
    for (const i of idx) { const d = Math.hypot(...sub(l(i), l(a))); if (d > best) { best = d; b = i; } }
    best = 0; for (const i of idx) { const d = Math.hypot(...crs(sub(l(b), l(a)), sub(l(i), l(a)))); if (d > best) { best = d; c = i; } }
    const F0 = frame(l(a), l(b), l(c)), F1 = frame(w(a), w(b), w(c));
    // R = F1^T F0 (columns), t = w(a) - R l(a)
    const R = [0, 1, 2].map(r => [0, 1, 2].map(col => F1[0][r] * F0[0][col] + F1[1][r] * F0[1][col] + F1[2][r] * F0[2][col]));
    const la = l(a), t = w(a).map((v, r) => v - (R[r][0] * la[0] + R[r][1] * la[1] + R[r][2] * la[2]));
    placed.push(m, scale[idx[0]], ...R[0], ...R[1], ...R[2], ...t);
  }
  write('junkmodels', { place: Float32Array.from(placed) }, ['junk_smooth']);
  // the cones (no model): triangles, faceted
  const kind = js.points.get('kind').data, { tri } = triangulate(js), pos = [], nr = [], kd = [], sd = [];
  for (let t = 0; t < tri.length; t += 3) {
    const v = [0, 1, 2].map(k => js.vertPoint[tri[t + k]]); if (kind[v[0]] !== 6) continue;
    const p = v.map(i => [js.P[i * 3], js.P[i * 3 + 1], js.P[i * 3 + 2]]), e1 = sub(p[1], p[0]), e2 = sub(p[2], p[0]), n = nrm(crs(e1, e2));
    for (let k = 0; k < 3; k++) { pos.push(...p[k]); nr.push(...n); kd.push(6); sd.push(item[v[k]] % 1000); }
  }
  write('junk', { position: Float32Array.from(pos), normal: Float32Array.from(nr), kind: Float32Array.from(kd), seed: Float32Array.from(sd) }, ['junk_smooth']);
}
// the drawn ground: shared points (smooth normals), one index list per part
{
  const gm = values.get('ground_normals'), { tri } = triangulate(gm), mat = gm.points.get('mat').data, parts = {};
  for (let t = 0; t < tri.length; t += 3) { const v = [0, 1, 2].map(k => gm.vertPoint[tri[t + k]]), m = mat[v[0]]; (parts[m] ??= []).push(...v); }
  write('groundmesh', { position: Float32Array.from(gm.P), normal: Float32Array.from(gm.points.get('N').data), ...Object.fromEntries(Object.entries(parts).map(([m, ix]) => ['index' + m, Uint32Array.from(ix)])) }, ['ground_normals']);
}
write('signs', triangles(values.get('signs'), ['Cd', 'hang']), ['signs']);
// the scooter covers as draped, in a scooter's own frame
for (const v of [0, 1]) {
  const c = values.get(`cover_${v}_smooth`), { tri } = triangulate(c);
  write(`cover${v}`, { position: Float32Array.from(c.P), normal: Float32Array.from(c.points.get('N').data), index: Uint32Array.from(tri, t => c.vertPoint[t]) }, [`cover_${v}_smooth`]);
}
const cables = values.get('cables'), starts = [], counts = [];
for (let p = 0; p < cables.primCount; p++) { starts.push(cables.vertPoint[cables.primStart[p]]); counts.push(cables.primStart[p + 1] - cables.primStart[p]); }
write('cables', { P: Float32Array.from(cables.P), start: Int32Array.from(starts), count: Int32Array.from(counts) }, ['cables']);

const manifest = {
  baked: new Date().toISOString(), files,
  ground: { size: P.SIZE, dx: P.DX, dims: street.dims, origin: street.origin },
  plan: { ROAD: P.ROAD, KERB_TO: P.KERB_TO, BLOCK: P.BLOCK, RAIN: P.RAIN, DIP: P.DIP, ALLEY: P.ALLEY, DRAINS: P.DRAINS, SPOUTS: P.SPOUTS, VENTS: P.VENTS, HANGING: P.HANGING, SIGNS: P.SIGNS, NEON: P.NEON, LAMPS: P.LAMPS, POLES: P.POLES, JUNK: P.JUNK, VENDING: P.VENDING, SCREEN: P.SCREEN, TRAFFIC: P.TRAFFIC, SIGNPOSTS: P.SIGNPOSTS, BOLLARDS: P.BOLLARDS, CART: P.CART, STOOLS: P.STOOLS, SCOOTERS: P.SCOOTERS, HOARDING: P.HOARDING, DOOR_PLANTS: P.DOOR_PLANTS, SKYLINE: P.SKYLINE, CROSS: P.CROSS, CAR_LANES: P.CAR_LANES, HALF: P.SIZE / 2 - 0.13, FALL: P.FALL, LANTERN_LINES: P.LANTERN_LINES, CABLE_LANTERNS: P.CABLES.map(c => c.lanterns ?? 0), EXHAUSTS: P.EXHAUSTS, CABLE_WIDTHS: P.CABLES.map(c => c.width ?? 0.016), CROSSING: P.CROSSING, GUTTER: P.GUTTER, MANHOLES: P.MANHOLES, TOWERS: P.TOWERS },
  storm: values.get('flood').detail.shallow,
  junkModels: JUNK_MODELS,
  units: values.get('towers').detail.facade.units, plant: values.get('towers').detail.facade.plant, sills: values.get('towers').detail.facade.sills, sillKind: values.get('towers').detail.facade.sillKind,
  weather: weatherDims,
};
writeFileSync(OUT + 'manifest.json', JSON.stringify(manifest, null, 1));
recordOutput(OUT + 'manifest.json', G);
console.log(`baked in ${((performance.now() - t0) / 1000).toFixed(1)} s:`, Object.entries(files).map(([k, f]) => `${k} ${(f.bytes / 1e6).toFixed(2)} MB`).join(', '));
await closeGpu();
