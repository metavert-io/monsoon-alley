// The big sign that comes down, built as the real thing so it breaks like one: a lightbox (in its own frame: x through its
// thickness, y up, z along it). A rim of folded aluminium (top and bottom rails, the two ends), two frame bars inside,
// three fluorescent tubes, and two acrylic faces printed with its lettering. The faces are cut ahead of time into Voronoi
// shards, more of them toward the middle where it will hit; the rails come apart at a seam each; the tubes in three.
// The page glues every piece into one body when the last cable lets go, and the glue breaks where it lands.
import { graph } from 'daedala';
import * as P from './plan.ts';

export const RIM = 0.007, FACE = 0.006, DEPTH = 0.25;

export function buildSignPieces(g: any) { return g.once('sign_pieces', () => {
  const H = P.HANGING, w = H.w, h = H.h;
  // the two faces: thin plates set into the rim, each cut on its own seeds
  const faces = g.generate('sign_faces', { params: { w, h, FACE, RIM, DEPTH }, code: ({ params: { w, h, FACE, RIM, DEPTH } }) => {
    const P: number[] = [], polys: number[][] = [];
    for (const s of [1, -1]) {
      const x0 = s * (DEPTH / 2 - RIM), x1 = x0 - s * FACE, y0 = -h / 2 + RIM, y1 = h / 2 - RIM, z0 = -w / 2 + RIM, z1 = w / 2 - RIM, b = P.length / 3;
      for (const [x, y, z] of [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]) P.push(x, y, z);
      polys.push(...[[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [0, 4, 7, 3]].map(f => (s > 0 ? f.slice().reverse() : f).map(i => i + b)));
    }
    return { P, polys };
  } });
  const seeds = g.generate('sign_seeds', { params: { w, h, DEPTH, RIM, FACE }, seed: 11, code: ({ params: { w, h, DEPTH, RIM, FACE }, randf }) => {
    const pts: number[] = [];
    for (const s of [1, -1]) for (let k = 0; k < 14; k++) {
      const u = randf(k * 5 + (s > 0 ? 1 : 2)) - 0.5, z = Math.sign(u) * Math.abs(u) ** 1.6 * w * 0.98;
      pts.push(s * (DEPTH / 2 - RIM - FACE / 2), (randf(k * 5 + 3 + (s > 0 ? 0 : 7)) - 0.5) * h * 0.95, z);
    }
    return { P: pts };
  } });
  return g.fracture('sign_fractured', [faces, seeds], {});
}); }

// the rim, the frame and the tubes: closed solids, each with its piece (from 1000), whether a face is a break (inside),
// and what it is made of (part: 1 aluminium rim, 2 frame, 3 tube)
export function buildSignParts(g: any) { return g.once('sign_parts', () => {
  const H = P.HANGING;
  return g.generate('sign_parts', { params: { w: H.w, h: H.h, RIM, DEPTH }, seed: 12, code: ({ params: { w, h, RIM, DEPTH }, randf }) => {
    const P: number[] = [], polys: number[][] = [], piece: number[] = [], inside: number[] = [], part: number[] = [];
    // a box from lo to hi; `cut` marks its faces on the given axis ends as breaks
    const box = (lo: number[], hi: number[], id: number, mat: number, cut: number[] = []) => {
      const b = P.length / 3;
      for (const [x, y, z] of [[lo[0], lo[1], lo[2]], [hi[0], lo[1], lo[2]], [hi[0], hi[1], lo[2]], [lo[0], hi[1], lo[2]], [lo[0], lo[1], hi[2]], [hi[0], lo[1], hi[2]], [hi[0], hi[1], hi[2]], [lo[0], hi[1], hi[2]]]) { P.push(x, y, z); piece.push(id); part.push(mat); inside.push(0); }
      const faces: [number[], number][] = [[[0, 3, 2, 1], -3], [[4, 5, 6, 7], 3], [[0, 1, 5, 4], -2], [[2, 3, 7, 6], 2], [[1, 2, 6, 5], 1], [[0, 4, 7, 3], -1]];
      // break faces need their own points so their inside flag doesn't leak onto the neighbours
      for (const [f, ax] of faces) {
        if (cut.includes(ax)) { const bb = P.length / 3; for (const i of f) { P.push(P[(b + i) * 3], P[(b + i) * 3 + 1], P[(b + i) * 3 + 2]); piece.push(id); part.push(mat); inside.push(1); } polys.push([bb, bb + 1, bb + 2, bb + 3]); }
        else polys.push(f.map(i => i + b));
      }
    };
    const X = DEPTH / 2, Y = h / 2, Z = w / 2;
    // top and bottom rails, each torn at a seam (+3/-3 = the break faces along z)
    const seamT = (randf(1) - 0.5) * w * 0.5, seamB = (randf(2) - 0.5) * w * 0.5;
    box([-X, Y - RIM, -Z], [X, Y, seamT], 1000, 1, [3]); box([-X, Y - RIM, seamT], [X, Y, Z], 1001, 1, [-3]);
    box([-X, -Y, -Z], [X, -Y + RIM, seamB], 1002, 1, [3]); box([-X, -Y, seamB], [X, -Y + RIM, Z], 1003, 1, [-3]);
    // the ends
    box([-X, -Y + RIM, Z - RIM], [X, Y - RIM, Z], 1004, 1); box([-X, -Y + RIM, -Z], [X, Y - RIM, -Z + RIM], 1005, 1);
    // two frame bars across the inside
    for (const [k, y] of [[0, -h / 4], [1, h / 4]]) box([-0.02, y - 0.015, -Z + RIM], [0.02, y + 0.015, Z - RIM], 1006 + k, 2);
    // three tubes, each broken in three: 8-sided, along z
    [-h / 3, 0, h / 3].forEach((y, t) => {
      const cuts = [-Z + 0.08, -Z + 0.08 + (w - 0.16) * (0.3 + randf(t * 2 + 3) * 0.1), -Z + 0.08 + (w - 0.16) * (0.62 + randf(t * 2 + 4) * 0.1), Z - 0.08];
      for (let s = 0; s < 3; s++) {
        const id = 1010 + t * 3 + s, z0 = cuts[s], z1 = cuts[s + 1], r = 0.013, b = P.length / 3, N = 8;
        for (const z of [z0, z1]) for (let k = 0; k < N; k++) { const a = k / N * Math.PI * 2; P.push(Math.cos(a) * r, y + Math.sin(a) * r, z); piece.push(id); part.push(3); inside.push(0); }
        for (let k = 0; k < N; k++) polys.push([b + k, b + (k + 1) % N, b + N + (k + 1) % N, b + N + k]);
        const e0 = Array.from({ length: N }, (_, k) => b + N - 1 - k), e1 = Array.from({ length: N }, (_, k) => b + N + k);
        polys.push(e0, e1);
      }
    });
    return { P, polys, attribs: { piece: { type: 'f32', data: piece }, inside: { type: 'f32', data: inside }, part: { type: 'f32', data: part } } };
  } });
}); }

export default graph('monsoon-sign', g => {
  const pieces = buildSignPieces(g), parts = buildSignParts(g);
  g.output(pieces); g.output(parts);
  g.assert('faces_in_shards', pieces, { expect: ['detail.fracture.pieces >= 20', 'mesh.openEdges == 0', 'approx(detail.fracture.piecesVolume, detail.fracture.volume, 1e-3)'], values: ['detail.fracture'] });
  g.assert('rim_frame_tubes', parts, { expect: ['points > 200', 'prims > 80'] });   // break faces have their own points, so the rails are open there
});
