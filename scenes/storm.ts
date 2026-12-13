// The storm: monsoon rain on the street. Rain falls on the open ground; each roof's rain comes down its downspout at the
// street corner of the tower; the gutter grates take water away. The buildings are walls the water cannot enter. After a few
// minutes of rain the street runs with water, the sag in the road holds a puddle, and the drains carry off what falls.
// The page runs the same solver live, with the rain and the drains under your control.
import { graph } from 'daedala';
import * as P from './plan.ts';
import { buildCity } from './city.ts';

export function buildStorm(g: any, seconds = 180) { return g.once(`storm_${seconds}`, () => storm(g, seconds)); }
function storm(g: any, seconds: number) {
  const { street } = buildCity(g);
  // the bed the water sees: the ground, with the buildings as tall walls; rain only where the sky is open
  const bed = g.fieldwrangle('storm_bed', street, {
    reads: ['height', 'solid'], writes: ['height', 'open'],
    code: ({ n, height, solid, open }) => { for (let i = 0; i < n; i++) { open[i] = solid[i] > 0.5 ? 0 : 1; if (solid[i] > 0.5) height[i] += 30; } },
  });
  const rate = P.RAIN / 1000 / 3600;   // m/s
  const flood = g.shallow('flood', bed, {
    seconds, manning: 0.016, rain: P.RAIN, rainLayer: 'open', drain: { layer: 'drains' }, record: true,
    sources: P.SPOUTS.map(s => ({ at: [s.x, s.z], radius: 0.3, flow: s.roof * rate })),
  });
  return { street, bed, flood };
}

export default graph('monsoon-storm', g => {
  const { flood } = buildStorm(g);
  g.output(flood);
  g.assert('water_balance', flood, { expect: 'approx(detail.shallow.inflow, detail.shallow.volume - detail.shallow.volume0 + detail.shallow.drained, 1e-3)', values: ['detail.shallow.inflow', 'detail.shallow.drained', 'detail.shallow.volume - detail.shallow.volume0'] });
  // the sag in the road holds a puddle a few centimetres deep
  g.assert('puddle_in_the_sag', g.sample('sag', flood, { positions: [[P.DIP.x, P.DIP.z]], layers: ['water'] }), { expect: 'point.water.mean > 0.02', values: ['point.water.mean'] });
  g.assert('street_runs', flood, { expect: 'fields.terrain.layers.speed.max > 0.2', values: ['fields.terrain.layers.speed.max', 'fields.terrain.layers.water.max', 'detail.shallow.substeps'] });
});
