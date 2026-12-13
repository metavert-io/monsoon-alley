// The street's rubbish, dropped and settled: bags, cardboard boxes, crates, bins, bottles and cones, each a rigid body
// (Rapier) falling from a little above its spot onto the drawn street, the kerbs and the towers, tumbling into the piles
// they would really make. The page draws them where they came to rest.
import { graph } from 'daedala';
import * as P from './plan.ts';
import { buildCity } from './city.ts';

export function buildClutter(g: any) { return g.once('clutter', () => clutter(g)); }
// the rubbish's models (CC0 scans from Poly Haven, fetched by tools/models.mjs): a kind's choices, by plan kind
// (found from this file, so the path holds whichever graph cooks it)
const MODELS_DIR = new URL('../web/public/models/', import.meta.url).pathname;
export const JUNK_MODELS = ['trashbag', 'cardboard_box_01', 'plastic_crate_01', 'plastic_crate_02', 'plastic_crate_03', 'metal_trash_can', 'can_rusted', 'wooden_crate_01', 'metal_jerrycan'];
function clutter(g: any) {
  const { groundDrawn, blocks } = buildCity(g);
  // the models, each tagged with its number, merged into one input
  const models = g.merge('junk_models', JUNK_MODELS.map((id, k) => g.wrangle(`model_${id}_tagged`, g.load(`model_${id}`, { file: MODELS_DIR + `${id}/${id}.gltf` }),
    { reads: ['P'], writes: { mid: 'f32' }, params: { k }, code: ({ n, mid, params }) => { for (let i = 0; i < n; i++) mid[i] = params.k; } })));
  // each piece: a model's own vertices (thinned to a hundred or so, enough for its convex hull), scaled, turned and placed
  // above its spot; cones are made here (a square base and a cone with a collar)
  const dropped = g.generate('junk_dropped', [models], { params: { junk: P.JUNK, n: JUNK_MODELS.length }, code: ({ params: { junk, n }, input }) => {
    const out = { P: [] as number[], polys: [] as number[][], kind: [] as number[], model: [] as number[], item: [] as number[], scale: [] as number[], density: [] as number[], L: [] as number[] };
    const all = input(1), mid = all.attr('mid'), src: number[][] = Array.from({ length: n }, () => []);
    for (let i = 0; i < all.n; i++) src[mid[i]].push(all.P[i * 3], all.P[i * 3 + 1], all.P[i * 3 + 2]);
    const pick = (j: any) => j.kind === 1 ? 0 : j.kind === 2 ? (j.seed % 5 === 0 ? 7 : 1) : j.kind === 3 ? 2 + j.seed % 3 : j.kind === 4 ? 5 : j.kind === 5 ? (j.seed % 4 === 0 ? 8 : 6) : -1;
    const DENS = [0, 140, 90, 260, 180, 700, 320];
    junk.forEach((j: any, item: number) => {
      const m = pick(j), local: number[][] = [], faces: number[][] = [];
      let s = 1;
      if (m >= 0) {
        const V = src[m], cnt = V.length / 3, stride = Math.max(1, Math.floor(cnt / 120));
        s = m === 5 ? 0.62 : 0.85 + (j.seed % 31) / 100;   // the big bins come smaller; the rest near their size
        // centred on the model's own origin; lifted so its lowest point is at 0
        let ymin = Infinity; for (let i = 0; i < cnt; i++) ymin = Math.min(ymin, V[i * 3 + 1]);
        for (let i = 0; i < cnt; i += stride) local.push([V[i * 3] * s, (V[i * 3 + 1] - ymin) * s, V[i * 3 + 2] * s]);
      } else {
        // a traffic cone: a 36 cm square base 3 cm thick, a cone 0.5 m tall over it
        const seg = 16, [sx] = j.size;
        for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) for (const y of [0, 0.03]) local.push([x * 0.18, y, z * 0.18]);
        for (const [yy, rr] of [[0.03, 0.13], [0.55, 0.025]]) for (let b = 0; b < seg; b++) { const a = -b / seg * Math.PI * 2; local.push([Math.cos(a) * rr * (sx / 0.17), yy, Math.sin(a) * rr * (sx / 0.17)]); }
        faces.push([0, 2, 4, 6], [1, 7, 5, 3], [0, 1, 3, 2], [2, 3, 5, 4], [4, 5, 7, 6], [6, 7, 1, 0]);
        for (let b = 0; b < seg; b++) { const b2 = (b + 1) % seg; faces.push([8 + b, 8 + b2, 8 + seg + b2, 8 + seg + b]); }
        faces.push([...Array(seg).keys()].map(b => 8 + seg + b));
      }
      // turned about y, tipped about x, set at its spot
      const cy = Math.cos(j.yaw), sy2 = Math.sin(j.yaw), ct = Math.cos(j.tilt), st = Math.sin(j.tilt), base = out.P.length / 3;
      for (const [x, y, z] of local) { const y1 = y * ct - z * st, z1 = y * st + z * ct; out.P.push(j.x + x * cy + z1 * sy2, j.y + y1, j.z - x * sy2 + z1 * cy); out.kind.push(j.kind); out.model.push(m); out.item.push(item); out.scale.push(s); out.density.push(DENS[j.kind]); out.L.push(x, y, z); }
      // a model's piece is its points only (rigid takes their hull); group them by item
      for (const f of faces) out.polys.push(f.map(v => base + v));
    });
    return { P: out.P, polys: out.polys, attribs: { kind: out.kind, model: out.model, item: out.item, scale: out.scale, density: out.density, L: { type: 'f32x3', data: out.L } } };
  } });
  const settled = g.rigid('junk', [dropped, g.merge('junk_colliders', [groundDrawn, blocks])], { piece: 'item', seconds: 8, fps: 60, substeps: 4, friction: 0.75, restitution: 0.05, linearDamping: 0.15, angularDamping: 1.6, size: 0.25 });
  return { dropped, settled };
}

export default graph('monsoon-clutter', g => {
  const { settled } = buildClutter(g);
  g.output(settled);
  g.assert('junk_settles', settled, { expect: ['detail.rigid.bodies == ' + P.JUNK.length, 'point.v.maxLength < 0.2', 'bbox.min.y > -0.2'], values: ['detail.rigid', 'point.v.maxLength', 'bbox.min.y'] });
});
