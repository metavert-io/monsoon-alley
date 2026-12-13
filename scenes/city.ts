// The city: the street's ground (crowned road, kerbs, pavements, a sag where water pools, the alley), the towers cut into
// storeys, the things hung on their street faces (air conditioners, balconies, neon signs), and the overhead cables settled
// under their own weight. Checked in the graph; baked for the page by bake.mjs.
import { graph } from 'daedala';
import * as P from './plan.ts';

export function buildCity(g: any) { return g.once('city', () => city(g)); }
function city(g: any) {
  // ---- the ground: one height field the water runs on, with masks for what covers it
  const ground = g.heightfield('ground_cells', { size: [P.SIZE, P.SIZE], dx: P.DX, layers: { height: 0 } });
  const street = g.fieldwrangle('street', ground, {
    writes: ['height', 'road', 'pavement', 'solid', 'drains', 'alley'], params: { plan: { ROAD: P.ROAD, KERB_TO: P.KERB_TO, KERB: P.KERB, CROWN: P.CROWN, FALL: P.FALL, DIP: P.DIP, ALLEY: P.ALLEY, BLOCK: P.BLOCK }, towers: P.TOWERS.map(t => [t.x0, t.x1, t.z0, t.z1]), drains: P.DRAINS, holes: P.POTHOLES },
    code: ({ n, x, z, height, road, pavement, solid, drains, alley, smooth, noise, params: { plan: p, towers, drains: D, holes } }) => {
      for (let i = 0; i < n; i++) {
        const ax = Math.abs(x[i]), base = p.FALL * (z[i] + p.BLOCK) + 0.004 * (noise(x[i] * 0.7, 0, z[i] * 0.7) - 0.5);
        const inAlley = x[i] > p.KERB_TO - 0.01 && z[i] > p.ALLEY.z0 && z[i] < p.ALLEY.z1;
        let h;
        if (ax < p.ROAD) {
          // crowned: the middle stands CROWN above the gutters; and a sag where the water pools
          h = base + p.CROWN * (1 - (ax / p.ROAD) ** 2) - p.DIP.depth * (1 - smooth(0, p.DIP.r, Math.hypot(x[i] - p.DIP.x, z[i] - p.DIP.z)));
          // potholes: ragged bowls
          for (const o of holes) { const d = Math.hypot(x[i] - o.x, z[i] - o.z) / (o.r * (0.85 + 0.3 * noise(x[i] * 3, 1, z[i] * 3))); if (d < 1) h -= o.d * (1 - d * d); }
          road[i] = 1;
        } else if (ax < p.KERB_TO || inAlley) {
          h = base + p.KERB + 0.01 * (ax - p.ROAD) / (p.KERB_TO - p.ROAD) - (inAlley ? 0.03 * (1 - Math.abs((z[i] - (p.ALLEY.z0 + p.ALLEY.z1) / 2) / ((p.ALLEY.z1 - p.ALLEY.z0) / 2))) : 0);
          pavement[i] = 1; alley[i] = inAlley ? 1 : 0;
        } else h = base + p.KERB + 0.02;
        height[i] = h;
        for (const [x0, x1, z0, z1] of towers) if (x[i] > x0 && x[i] < x1 && z[i] > z0 && z[i] < z1) { solid[i] = 1; break; }
        for (const [dx0, dz0] of D) if (Math.abs(x[i] - dx0) < 0.3 && Math.abs(z[i] - dz0) < 0.5) drains[i] = 1;
        if (z[i] < -p.BLOCK - 3.5 && ax < p.KERB_TO) drains[i] = 1;   // the street goes on north out of the block: what reaches it leaves
      }
    },
  });

  // ---- the ground as it is drawn: finer than the water's 25 cm cells, with a real kerb. The road and the gutters follow the
  // road cells (never the pavement's), the pavements and the alley their own cells; the kerb is a vertical stone face. Parts
  // (mat): 0 road, 1 gutter strip, 2 kerb stone, 3 paving, 4 alley floor, 5 drain grate, 6 manhole cover.
  const groundMesh = g.generate('ground_mesh', [street], {
    params: { ROAD: P.ROAD, KERB_TO: P.KERB_TO, GUTTER: P.GUTTER, STONE: P.KERB_STONE, ALLEY: P.ALLEY, DRAINS: P.DRAINS, MANHOLES: P.MANHOLES, HALF: P.SIZE / 2 - 0.13, DX: P.DX },
    code: ({ input, params: p }) => {
      const f = input(1), P: number[] = [], mat: number[] = [], polys: number[][] = [];
      const lastRoad = p.ROAD - p.DX / 2, firstPav = p.ROAD + p.DX / 2;   // the outermost road cell centre, the first pavement one
      const clampZ = (z: number) => Math.max(-p.HALF, Math.min(p.HALF, z));
      const hRoad = (x: number, z: number) => f.sample('height', Math.sign(x) * Math.min(Math.abs(x), lastRoad), clampZ(z));
      const hPav = (x: number, z: number) => f.sample('height', Math.sign(x) * Math.max(Math.abs(x), firstPav), clampZ(z));
      const hAlley = (x: number, z: number) => f.sample('height', Math.max(x, firstPav), Math.max(p.ALLEY.z0 + 0.13, Math.min(p.ALLEY.z1 - 0.13, z)));
      const lin = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, k) => a + (b - a) * k / n);
      // a grid over xs x zs with heights from h; triangles wound so the normals point up
      const sheet = (xs: number[], zs: number[], h: (x: number, z: number) => number, m: number, lift = 0) => {
        const b = P.length / 3, nx = xs.length;
        for (const z of zs) for (const x of xs) { P.push(x, h(x, z) + lift, z); mat.push(m); }
        for (let k = 0; k + 1 < zs.length; k++) for (let i = 0; i + 1 < nx; i++) { const a = b + k * nx + i; polys.push([a, a + nx, a + nx + 1, a + 1]); }
      };
      const zs = lin(-p.HALF, p.HALF, Math.round(2 * p.HALF / 0.25));
      const roadIn = p.ROAD - p.GUTTER;
      sheet(lin(-roadIn, roadIn, 52), zs, hRoad, 0);
      for (const s of [-1, 1]) {
        sheet(s < 0 ? lin(-p.ROAD, -roadIn, 3) : lin(roadIn, p.ROAD, 3), zs, hRoad, 1);
        // the kerb: a vertical face from the gutter up to the pavement, facing the road, then its top
        const b = P.length / 3, x = s * p.ROAD;
        for (const z of zs) { P.push(x, hRoad(x, z), z, x, hPav(s * firstPav, z), z); mat.push(2, 2); }
        for (let k = 0; k + 1 < zs.length; k++) { const a = b + k * 2; polys.push(s > 0 ? [a, a + 1, a + 3, a + 2] : [a, a + 2, a + 3, a + 1]); }
        const top = (xx: number, z: number) => hPav(s * firstPav, z);
        sheet(s < 0 ? lin(-p.ROAD - p.STONE, -p.ROAD, 1) : lin(p.ROAD, p.ROAD + p.STONE, 1), zs, top, 2);
        // paving from the kerb stone back under the building line
        const px = s < 0 ? lin(-p.KERB_TO - 1.0, -p.ROAD - p.STONE, 12) : lin(p.ROAD + p.STONE, p.KERB_TO + 1.0, 12);
        sheet(px, zs, hPav, 3);
        // on back under the towers (and in the gaps between them) to the back rows, coarser
        const far = s < 0 ? lin(-22.5, -p.KERB_TO - 1.0, 32) : lin(p.KERB_TO + 1.0, 22.5, 32);
        sheet(far, zs.filter((_, k) => k % 2 === 0), (x, z) => hPav(x, z) - 0.002, 4);
      }
      // the alley's floor, from the end of the pavement to the back row
      sheet(lin(p.KERB_TO + 1.0, 22, 62), lin(p.ALLEY.z0, p.ALLEY.z1, 16), hAlley, 4, 0.003);
      // drain grates in the gutters, a hair above the road; manhole covers in the road
      for (const [dx0, dz0] of p.DRAINS) {
        const x0 = dx0 - 0.2 * Math.sign(dx0) - 0.02, x1 = dx0 + 0.18 * Math.sign(dx0);
        sheet(lin(Math.min(x0, x1), Math.max(x0, x1), 2), lin(dz0 - 0.45, dz0 + 0.45, 4), hRoad, 5, 0.004);
      }
      for (const m of p.MANHOLES) {
        const b = P.length / 3, seg = 24;
        P.push(m.x, hRoad(m.x, m.z) + 0.004, m.z); mat.push(6);
        for (let k = 0; k < seg; k++) { const a = k / seg * Math.PI * 2, x = m.x + Math.cos(a) * m.r, z = m.z + Math.sin(a) * m.r; P.push(x, hRoad(x, z) + 0.004, z); mat.push(6); }
        for (let k = 0; k < seg; k++) polys.push([b, b + 1 + ((k + 1) % seg), b + 1 + k]);
      }
      return { P, polys, attribs: { mat } };
    },
  });
  const groundDrawn = g.normal('ground_normals', groundMesh);

  // ---- the towers: footprints at ground height, extruded and cut into storeys
  const footprints = g.generate('footprints', [street], {
    params: { towers: P.TOWERS },
    code: ({ input, params: { towers } }) => {
      const f = input(1), out = { P: [] as number[], polys: [] as number[][], height: [] as number[], seed: [] as number[], lit: [] as number[], floor: [] as number[] };
      towers.forEach(t => {
        const y = Math.min(...[[t.x0, t.z0], [t.x1, t.z0], [t.x1, t.z1], [t.x0, t.z1]].map(([x, z]) => f.sample('height', Math.max(-35.9, Math.min(35.9, x)), Math.max(-35.9, Math.min(35.9, z))))) - 0.3;
        const b = out.P.length / 3;
        out.P.push(t.x0, y, t.z0, t.x1, y, t.z0, t.x1, y, t.z1, t.x0, y, t.z1);
        out.polys.push([b, b + 1, b + 2, b + 3]); out.height.push(t.height + 0.3); out.seed.push(t.seed); out.lit.push(t.lit); out.floor.push(t.floor);
      });
      return { P: out.P, polys: out.polys };
    },
  });
  // each tower: its height, seed, share of lit rooms, storey height; the street towers face the street (their shopfronts) and
  // get full detail, the back rows flat windows
  const styleKeys = Object.keys(P.STYLES[0]);
  const tagged = g.wrangle('tower_data', footprints, { over: 'prim', writes: { height: 'f32', seed: 'f32', lit: 'f32', floor: 'f32', front: 'f32x3', lod: 'f32', style: 'f32', ...Object.fromEntries(styleKeys.map(k => [k, 'f32'])) },
    params: { towers: P.TOWERS, KERB_TO: P.KERB_TO, styles: P.STYLES, towerStyle: P.TOWER_STYLE, keys: styleKeys },
    code: (a) => {
      const { towers, KERB_TO, styles, towerStyle, keys } = a.params;
      for (let i = 0; i < a.n; i++) {
        const t = towers[i], street = Math.abs(t.side < 0 ? t.x1 : t.x0) < KERB_TO + 1.5, st = towerStyle[i];
        a.height[i] = t.height + 0.3; a.seed[i] = t.seed % 100000; a.lit[i] = t.lit; a.floor[i] = st === 3 ? 3.8 : t.floor;
        a.front[i * 3] = street ? -t.side : 0; a.lod[i] = street ? 0 : 1; a.style[i] = st;
        for (const k of keys) a[k][i] = styles[st][k];
      }
    } });
  const built = g.facade('towers_built', tagged, { groundFloor: 4.4, seed: 2077 });
  // years of monsoons on them: streaks under the sills and ledges, rust under the units, wet low down, moss where it stays wet
  // and the fumes of the kitchen exhausts: the smoke solver over the street, the towers as obstacles, a breeze along it;
  // where the smoke touches the walls it piles up (deposit), and the weathering turns that into soot
  const blocks = g.extrude('tower_blocks', tagged, { heightAttrib: 'height' });
  const vents = g.points('exhausts', { positions: P.EXHAUSTS.map(e => [e.x, e.y, e.z]), attribs: { radius: P.EXHAUSTS.map(() => 0.35), density: P.EXHAUSTS.map(() => 3), temperature: P.EXHAUSTS.map(() => 4), speed: P.EXHAUSTS.map(() => 0.6) } });
  const fumes = g.smoke('fumes', [vents, blocks], { min: [-9, 0, -32], max: [9, 18, 32], dx: 0.33, seconds: 24, fps: 15, substeps: 2, iterations: 30,
    buoyancy: 0.5, dissipation: 0.08, cooling: 0.3, wind: [0.4, 0, 1.2], windRate: 0.25, turbulence: 0.9, turbulenceScale: 1.2, deposit: true });
  const towers = g.weather('towers', [built, fumes], { res: 0.08, farRes: 0.3, seed: 2077 });

  // ---- what hangs on the street faces: air conditioners and balconies (boxes), the neon signs
  // conduits up the facades: a grid just in front of five street walls, each point's cost from what is behind it (cheap
  // along bare wall, dear across windows, shutters and doors), routes from a junction box by the ground to points up the
  // wall by shortestpath (routes share runs where they can, as electricians do), swept into pipes as thick as their runs
  const conduitWalls = P.TOWERS.filter(t => Math.abs(t.side < 0 ? t.x1 : t.x0) < P.KERB_TO + 1.5).filter((_, k) => k % 3 !== 1).slice(0, 5);
  const wallGrid = g.generate('conduit_grid', [street], { params: { walls: conduitWalls }, seed: 9, code: ({ input, params: { walls }, randf }) => {
    const f = input(1), out = { P: [] as number[], polys: [] as number[][], root: [] as number[], tip: [] as number[], out: [] as number[] };
    let k = 0;
    walls.forEach((t: any, wi: number) => {
      const face = t.side < 0 ? t.x1 : t.x0, o = -t.side, dz = 0.25, za = t.z0 + 0.35, zb = t.z1 - 0.35, nz = Math.floor((zb - za) / dz) + 1, nv = Math.floor(Math.min(t.height - 1, 13) / 0.25);
      const y0 = f.sample('height', face + o * 0.4, (za + zb) / 2), base = out.P.length / 3;
      const rootK = Math.floor(nz * (0.15 + 0.2 * randf(++k))), tips = new Set(Array.from({ length: 4 }, () => Math.floor(randf(++k) * nz) + nv * 0 + Math.floor(14 + randf(++k) * (nv - 16)) * nz));
      for (let j = 0; j < nv; j++) for (let i = 0; i < nz; i++) { out.P.push(face + o * 0.07, y0 + 0.3 + j * 0.25, za + i * dz); out.root.push(j === 0 && i === rootK ? 1 : 0); out.tip.push(tips.has(j * nz + i) ? 1 : 0); out.out.push(o); }
      for (let j = 0; j + 1 < nv; j++) for (let i = 0; i + 1 < nz; i++) { const a = base + j * nz + i; out.polys.push([a, a + 1, a + nz + 1, a + nz]); }
    });
    return { P: out.P, polys: out.polys, attribs: { root: out.root, tip: out.tip, out: out.out } };
  } });
  const costed = g.wrangle('conduit_costs', [wallGrid, built], { reads: ['P', 'out'], writes: { cost: 'f32' }, code: ({ n, P, out, cost, input }) => {
    const b = input(1), mat = b.attr('mat'), COST: Record<number, number> = { 0: 1, 1: 60, 2: 60, 3: 6, 4: 60, 5: 60, 6: 3, 10: 60, 11: 25 };
    for (let i = 0; i < n; i++) {
      const hit = b.intersect(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], -out[i] * 0.5, 0, 0);
      cost[i] = hit ? (COST[mat[b.geo.vertPoint[b.geo.primStart[hit.prim]]]] ?? 2) : 1;
    }
  } });
  const routes = g.shortestpath('conduit_routes', costed, { from: 'root > 0.5', to: 'tip > 0.5', cost: 'cost', output: 'tree' });
  const sized = g.wrangle('conduit_sizes', routes, { reads: ['flow'], writes: { radius: 'f32' }, code: ({ n, flow, radius }) => { for (let i = 0; i < n; i++) radius[i] = 0.02 + 0.012 * Math.sqrt(Math.max(flow[i], 1) - 1); } });
  const conduits = g.wrangle('conduit_kind', g.sweep('conduit_pipes', sized, { divisions: 6, caps: true }), { reads: ['P'], writes: { kind: 'f32' }, code: ({ n, kind }) => { for (let i = 0; i < n; i++) kind[i] = 10; } });

  // street lamps: a pole by the kerb, an arm out over the road, a head whose underside glows (kind 4 metal; 5 a warm glow, 6 a cold one)
  const lamps = g.generate('lamps', [street], {
    params: { lamps: P.LAMPS },
    code: ({ input, params: { lamps } }) => {
      const f = input(1), out = { P: [] as number[], polys: [] as number[][], kind: [] as number[] };
      const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, kind: number) => {
        const b = out.P.length / 3;
        for (const [x, y, z] of [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]) { out.P.push(x, y, z); out.kind.push(kind); }
        for (const q of [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [0, 4, 7, 3]]) out.polys.push(q.map(v => b + v));
      };
      for (const l of lamps) {
        const y0 = f.sample('height', l.x, l.z), top = y0 + l.height, inward = -l.side, tip = l.x + inward * l.arm;
        box(l.x - 0.08, y0, l.z - 0.08, l.x + 0.08, top, l.z + 0.08, 4);                                        // the pole
        box(Math.min(l.x, tip) - 0.03, top - 0.12, l.z - 0.04, Math.max(l.x, tip) + 0.03, top - 0.04, l.z + 0.04, 4);   // the arm
        box(tip - 0.34, top - 0.2, l.z - 0.16, tip + 0.34, top - 0.06, l.z + 0.16, 4);                         // the head
        box(tip - 0.3, top - 0.215, l.z - 0.13, tip + 0.3, top - 0.2, l.z + 0.13, l.warm ? 5 : 6);            // its lit underside (warm or cold)
      }
      return { P: out.P, polys: out.polys, attribs: { kind: out.kind } };
    },
  });
  // utility poles (kind 7 concrete), their crossarms (4 metal) and transformers (8); the towers' downspouts (9), from the
  // roof down the street corner to a shoe just above the pavement, where the roof's rain comes out (the storm's sources)
  const poles = g.generate('poles', [street], {
    params: { poles: P.POLES, spouts: P.SPOUTS, towers: P.TOWERS, KERB_TO: P.KERB_TO },
    code: ({ input, params: { poles, spouts, towers, KERB_TO } }) => {
      const f = input(1), out = { P: [] as number[], polys: [] as number[][], kind: [] as number[] };
      const prism = (cx: number, y0: number, cz: number, r: number, h: number, kind: number, seg = 12) => {
        const b = out.P.length / 3;
        for (let k = 0; k < seg; k++) { const a = k / seg * Math.PI * 2; for (const y of [y0, y0 + h]) { out.P.push(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r); out.kind.push(kind); } }
        for (let k = 0; k < seg; k++) { const k2 = (k + 1) % seg; out.polys.push([b + k * 2, b + k * 2 + 1, b + k2 * 2 + 1, b + k2 * 2]); }
        out.polys.push([...Array(seg).keys()].map(k => b + k * 2 + 1).reverse());
      };
      const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, kind: number) => {
        const b = out.P.length / 3;
        for (const [x, y, z] of [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]) { out.P.push(x, y, z); out.kind.push(kind); }
        for (const q of [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [0, 4, 7, 3]]) out.polys.push(q.map(v => b + v));
      };
      for (const p of poles) {
        const y0 = f.sample('height', p.x, p.z), top = y0 + p.height;
        prism(p.x, y0, p.z, 0.15, p.height, 7);
        box(p.x - 0.85, top - 0.32, p.z - 0.05, p.x + 0.85, top - 0.2, p.z + 0.05, 4);
        box(p.x - 0.7, top - 0.92, p.z - 0.05, p.x + 0.7, top - 0.8, p.z + 0.05, 4);
        if (p.transformer) prism(p.x + 0.42, top - 3.2, p.z, 0.3, 1.0, 8, 14);
        box(p.x + 0.1, y0 + 5.6, p.z - 0.04, p.x + 0.32, y0 + 6.25, p.z + 0.04, 4);   // the telecom bracket
      }
      for (const sp of spouts) {
        const t = towers.find((t: any) => Math.abs(sp.x - (t.side < 0 ? t.x1 : t.x0)) < 0.5 && sp.z >= t.z0 - 0.1 && sp.z <= t.z1 + 0.1);
        if (!t) continue;
        const y0 = f.sample('height', sp.x, sp.z), top = y0 + t.height;
        prism(sp.x, y0 + 0.35, sp.z, 0.055, top - y0 - 0.35, 9, 8);
        box(sp.x - 0.06 + (t.side < 0 ? 0 : -0.2), y0 + 0.3, sp.z - 0.06, sp.x + 0.06 + (t.side < 0 ? 0.2 : 0), y0 + 0.42, sp.z + 0.06, 9);   // the shoe, turned to the gutter
      }
      return { P: out.P, polys: out.polys, attribs: { kind: out.kind } };
    },
  });
  const signs = g.generate('signs', {
    params: { signs: P.SIGNS, hanging: P.HANGING },
    code: ({ params: { signs, hanging } }) => {
      const out = { P: [] as number[], polys: [] as number[][], rgb: [] as number[], hang: [] as number[] };
      const hex = (c: string) => [1, 3, 5].map(k => parseInt(c.slice(k, k + 2), 16) / 255);
      const box = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, c: number[], hang: number) => {
        const b = out.P.length / 3;
        for (const [dx, dy, dz] of [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]) { out.P.push(cx + dx * sx / 2, cy + dy * sy / 2, cz + dz * sz / 2); out.rgb.push(...c); out.hang.push(hang); }
        for (const q of [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [0, 4, 7, 3]]) out.polys.push(q.map(v => b + v));
      };
      for (const s of signs) {
        if (s.vertical) box(s.x, s.y, s.z, s.d, s.h, s.w, hex(s.color), 0);   // a blade standing out from the wall
        else box(s.x, s.y, s.z, s.d, s.h, s.w, hex(s.color), 0);               // a shop sign along the wall
      }
      box(hanging.x, hanging.y, hanging.z, 0.25, hanging.h, hanging.w, hex(hanging.color), 1);
      return { P: out.P, polys: out.polys, attribs: { Cd: { type: 'f32x3', data: out.rgb }, hang: out.hang } };
    },
  });

  // ---- the overhead cables, hung and settled (the page swings them in the wind from here)
  const drawn = g.generate('cable_lines', { params: { cables: P.CABLES }, code: ({ params: { cables } }) => {
    const out = { P: [] as number[], polys: [] as number[][], slack: [] as number[] };
    for (const c of cables) { const b = out.P.length / 3; out.P.push(...c.a, ...c.b); out.polys.push([b, b + 1]); out.slack.push(c.slack, c.slack); }
    return { P: out.P, polys: out.polys, closed: false };
  } });
  const cables = g.cables('cables', drawn, { segments: 24, slack: 0.045, massPerMeter: 0.6, damping: 3, seconds: 8, substeps: 20, iterations: 4 });
  return { street, groundDrawn, built, blocks, towers, props: g.merge('street_things', [lamps, poles, conduits]), signs, cables };
}

export default graph('monsoon-city', g => {
  const { street, groundDrawn, built, towers, props, signs, cables } = buildCity(g);
  g.output(street, groundDrawn, towers, props, signs, cables);
  g.assert('street_falls_north', street, { expect: ['fields.terrain.layers.road.mean > 0.05', 'fields.terrain.layers.drains.max == 1', 'fields.terrain.layers.solid.mean > 0.3'], values: ['fields.terrain.layers.height.min', 'fields.terrain.layers.height.max', 'fields.terrain.layers.solid.mean'] });
  g.assert('towers_have_windows', built, { expect: ['detail.facade.buildings == ' + P.TOWERS.length, 'detail.facade.windows > 2000', 'bbox.size.y > 50'], values: ['detail.facade.windows', 'prims', 'bbox.size.y'] });
  g.assert('towers_weathered', towers, { expect: ['fields.weather.layers.dirt.max > 0.5', 'fields.weather.layers.wet.mean > 0.05', 'point.wuv2.max.x <= 1', 'point.wuv2.max.y <= 1', 'fields.weather.layers.soot.max > 0.5'], values: ['detail.weather', 'fields.weather.layers.dirt.mean', 'fields.weather.layers.rust.max'] });
  // the drawn ground faces up everywhere but the kerb faces, and stands no more than a few millimetres off the water's ground
  g.assert('ground_drawn', g.wrangle('ground_vs_cells', [groundDrawn, street], { reads: ['P', 'N', 'mat'], writes: { off: 'f32', up: 'f32' },
    code: ({ n, P, N, mat, off, up, input }) => { const f = input(1); for (let i = 0; i < n; i++) { up[i] = mat[i] === 2 ? 1 : N[i * 3 + 1]; off[i] = mat[i] === 0 ? Math.abs(P[i * 3 + 1] - f.sample('height', P[i * 3], Math.max(-35.8, Math.min(35.8, P[i * 3 + 2])))) : 0; } } }),
    { expect: ['point.up.min > 0.9', 'point.off.max < 0.01'], values: ['points', 'point.off.max', 'point.up.min'] });
  g.assert('lamps_and_signs', g.merge('hung', [props, g.wrangle('signs_plain', signs, { reads: ['P'], code: () => {} })]), { expect: 'prims > 100', values: ['prims'] });
  g.assert('cables_hang', cables, { expect: ['detail.cables.maxStretch < 0.01', 'detail.cables.cables == ' + P.CABLES.length], values: ['detail.cables'] });
});
