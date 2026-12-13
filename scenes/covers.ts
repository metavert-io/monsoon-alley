// Scooter covers, draped by the cloth solver (a fitted cover pulls tight over the ends: up to 30 % stretch there): a nylon sheet dropped over a scooter's parts (wheels, the body over the
// engine, the seat, the floorboard, the leg shield, the handlebars and mirrors, as boxes in the scooter's own frame: x across,
// y up, z forward) settles into the folds and sags a real cover makes, its hem on the street. Two drapes, so neighbours differ.
import { graph } from 'daedala';

export const PARTS = [
  [[-0.06, 0.06, 0.43], [0.06, 0.44, 0.81]], [[-0.06, 0.06, -0.79], [0.06, 0.44, -0.41]],   // the wheels
  [[-0.18, 0.32, -0.74], [0.18, 0.68, 0.06]],                                                 // the body over the engine
  [[-0.15, 0.68, -0.62], [0.15, 0.8, 0.02]],                                                  // the seat
  [[-0.15, 0.27, 0.0], [0.15, 0.36, 0.44]],                                                   // the floorboard
  [[-0.16, 0.3, 0.44], [0.16, 1.0, 0.62]],                                                    // the leg shield
  [[-0.35, 0.95, 0.5], [0.35, 1.08, 0.66]],                                                   // the handlebars
  [[-0.27, 1.08, 0.54], [-0.21, 1.24, 0.6]], [[0.21, 1.08, 0.54], [0.27, 1.24, 0.6]],         // the mirrors
].map(([min, max]) => ({ min, max }));

export function buildCovers(g: any) { return g.once('covers', () => {
  const floor = g.heightfield('cover_floor', { size: [5, 5], dx: 0.1, layers: { height: 0 } });
  return [0, 1].map(v => {
    // a fitted cover to start from: a squarish arch from hem to hem over the scooter, along its length, closed at both ends,
    // a little bigger than the scooter, so it settles onto it in folds
    const sheet = g.generate(`cover_sheet_${v}`, { params: { v }, code: ({ params: { v } }) => {
      const na = 22, nz = 28, P: number[] = [], polys: number[][] = [], a = 0.36 + v * 0.03, b = 1.08, y0 = 0.2, z0 = -0.98, z1 = 1.02;
      const prof = Array.from({ length: na }, (_, i) => { const t = Math.PI * (1 - i / (na - 1)), c = Math.cos(t), sn = Math.sin(t); return [a * Math.sign(c) * Math.abs(c) ** 0.45, y0 + b * Math.abs(sn) ** 0.35]; });
      for (let k = 0; k < nz; k++) for (const [x, y] of prof) P.push(x, y, z0 + (z1 - z0) * k / (nz - 1));
      for (let k = 0; k + 1 < nz; k++) for (let i = 0; i + 1 < na; i++) { const q = k * na + i; polys.push([q, q + 1, q + na + 1, q + na]); }
      // the ends: each profile closed by a fan to a point inside it
      for (const [k, z] of [[0, z0], [nz - 1, z1]]) {
        const c = P.length / 3; P.push(0, y0 + 0.35, z);
        for (let i = 0; i + 1 < na; i++) polys.push(k === 0 ? [c, k * na + i + 1, k * na + i] : [c, k * na + i, k * na + i + 1]);
      }
      return { P, polys };
    } });
    const draped = g.cloth(`cover_${v}`, [sheet, floor], { seconds: 3, fps: 60, substeps: 16, density: 0.12, bend: 0.02, damping: 2.2, obstacles: PARTS, thickness: 0.012 });
    return g.normal(`cover_${v}_smooth`, draped);
  });
}); }

export default graph('monsoon-covers', g => {
  const covers = buildCovers(g);
  covers.forEach((c: any, v: number) => g.assert(`cover_${v}_settles`, c, { expect: ['bbox.min.y > -0.01', 'bbox.max.y < 1.35', 'bbox.size.y > 0.9', 'bbox.size.x < 1.4', 'detail.cloth.stretch < 0.3'], values: ['bbox', 'detail.cloth.stretch'] }));
  g.output(...covers);
});
