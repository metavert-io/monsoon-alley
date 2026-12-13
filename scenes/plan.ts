// The plan of Monsoon Alley: one block of a dense city at night, laid out from a seed. Every scene and the page read it.
// Axes: x east, y up, z south (the camera looks north up the street from its south end). Metres.

// a small seeded generator (mulberry32), so the plan is the same every time
function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const r = rng(2077), uni = (a: number, b: number) => a + (b - a) * r(), pick = <T>(xs: T[]) => xs[Math.floor(r() * xs.length)];

export const SIZE = 72;              // the ground field (m), centred on the origin
export const DX = 0.25;              // its cells
export const BLOCK = 32;             // the block runs from -BLOCK to BLOCK in x and z
// the main street runs north-south: carriageway |x| < ROAD, pavements to |x| < KERB_TO, then the building line
export const ROAD = 3.5, KERB_TO = 5.5, KERB = 0.15;
export const CROWN = 0.08;           // the road's middle stands this much above its gutters
export const FALL = 0.012;           // the street falls toward the north (-z): metres per metre
export const DIP = { z: 5, x: 2.0, r: 4.5, depth: 0.12 };   // a sag in the road where the water pools
export const ALLEY = { z0: 9, z1: 13, x0: KERB_TO, x1: BLOCK };  // a narrow side alley going east

// the pavement's height along the street (it falls north)
const pavementY = (z: number) => FALL * (z + BLOCK) + KERB;

export const NEON = ['#ff2bd6', '#2bf3ff', '#ffb02b', '#7cff4f', '#ff4b4b', '#a46bff', '#ffffff'];

export type Tower = { x0: number, x1: number, z0: number, z1: number, height: number, side: number, floor: number, lit: number, seed: number };
export type Sign = { x: number, y: number, z: number, w: number, h: number, d: number, color: string, facing: number, vertical: boolean };

// towers: lots along both sides of the street, broken by the alley on the east side
export const TOWERS: Tower[] = [];
for (const side of [-1, 1]) {
  let z = -BLOCK;
  while (z < BLOCK - 4) {
    const w = Math.min(uni(7, 13), BLOCK - z);
    const z0 = z, z1 = z + w;
    z = z1 + uni(0.4, 1.6);
    if (side > 0 && z1 > ALLEY.z0 && z0 < ALLEY.z1) { z = ALLEY.z1 + 0.5; continue; }
    const deep = uni(9, 18), inner = KERB_TO + uni(0, 0.6);
    TOWERS.push({ x0: side < 0 ? -inner - deep : inner, x1: side < 0 ? -inner : inner + deep, z0, z1, height: Math.round(uni(16, 58)), side, floor: 3.2, lit: uni(0.25, 0.7), seed: Math.floor(r() * 1e6) });
  }
}
// back rows, taller, to close the view
for (const side of [-1, 1]) for (let z = -BLOCK; z < BLOCK; z += 16) TOWERS.push({ x0: side < 0 ? -BLOCK : 22, x1: side < 0 ? -22 : BLOCK, z0: z, z1: z + 14, height: Math.round(uni(40, 90)), side, floor: 3.4, lit: uni(0.2, 0.5), seed: Math.floor(r() * 1e6) });

// signs: vertical blades on the facades over the street, and shop signs above the ground floors
export const SIGNS: Sign[] = [];
for (const t of TOWERS.filter(t => Math.abs(t.side < 0 ? t.x1 : t.x0) < 7)) {
  const face = t.side < 0 ? t.x1 : t.x0, facing = -t.side;   // the facade on the street faces the other side
  const shops = 1 + Math.floor(r() * 2);
  // shop signs sit on the fascia over the shopfronts (the facade's ground storey is 4.4 m, its fascia the top 0.75 m), above
  // the awnings and tarps
  const fascia = pavementY(t.z0) - 0.3 + 4.02;
  for (let k = 0; k < shops; k++) SIGNS.push({ x: face + facing * 0.2, y: fascia + (uni(2.9, 3.5) - 3.2) * 0.25, z: t.z0 + (t.z1 - t.z0) * (k + 0.5) / shops, w: uni(1.8, 3.4), h: uni(0.35, 0.5), d: 0.15, color: pick(NEON), facing, vertical: false });
  const blades = 1 + Math.floor(r() * 2);
  for (let b = 0; b < blades; b++) SIGNS.push({ x: face + facing * uni(0.7, 1.1), y: uni(6, 16), z: uni(t.z0 + 1, t.z1 - 1), w: 0.18, h: uni(3, 7), d: uni(0.7, 1.2), color: pick(NEON), facing, vertical: true });
}

// drains in the gutters, downspouts at the street corners of the towers, steam vents
export const DRAINS: [number, number][] = [];
for (const zd of [-26, -14, -2, 10, 22]) for (const xs of [-1, 1]) DRAINS.push([xs * (ROAD - 0.2), zd]);
export const SPOUTS = TOWERS.filter(t => Math.abs(t.side < 0 ? t.x1 : t.x0) < 7).map(t => ({ x: (t.side < 0 ? t.x1 : t.x0) + -t.side * 0.15, z: t.z0 + 0.3, roof: (t.x1 - t.x0) * (t.z1 - t.z0) }));
export const VENTS = [[-1.2, -8], [2.0, 2.5], [-2.4, 14], [0.8, 24], [14, 11], [20, 11.5]].map(([x, z]) => ({ x, z }));

// overhead cables: across the street between facades, sagging, at many heights; and along it
export type Cable = { a: [number, number, number], b: [number, number, number], slack: number, width?: number };
export const CABLES: Cable[] = [];
for (let k = 0; k < 34; k++) {
  const z = uni(-28, 30), y = uni(5.5, 15), dz = uni(-3, 3);
  CABLES.push({ a: [-KERB_TO - 0.2, y + uni(-1, 1), z], b: [KERB_TO + 0.2, y + uni(-1, 1), z + dz], slack: uni(0.02, 0.07) });
}
for (let k = 0; k < 8; k++) { const xs = pick([-1, 1]), y = uni(6, 11), z = uni(-28, 20); CABLES.push({ a: [xs * (KERB_TO + 0.1), y, z], b: [xs * (KERB_TO + 0.1), y + uni(-0.5, 0.5), z + uni(6, 12)], slack: uni(0.03, 0.08) }); }

// the big sign that comes down: hung over the street by two cables from the west facade and two from the east
export const HANGING = { x: 0.6, y: 7.2, z: 3.5, w: 2.4, h: 0.9, color: '#ff2bd6', anchors: [[-KERB_TO - 0.2, 10.5, 2.6], [-KERB_TO - 0.2, 10.4, 4.4], [KERB_TO + 0.2, 10.8, 2.8], [KERB_TO + 0.2, 10.6, 4.3]] as [number, number, number][] };

// rain on the city in mm per hour (a monsoon cloudburst)
export const RAIN = 90;

// street lamps on the pavements, alternating sides: a pole by the kerb and an arm out over the road; older sodium-warm heads
// and newer cold LED ones
export type Lamp = { x: number, z: number, side: number, height: number, arm: number, warm: boolean };
export const LAMPS: Lamp[] = [-27, -15, -3, 8.2, 19, 29].map((z, k) => ({ x: (k % 2 ? 1 : -1) * (ROAD + 0.5), z, side: k % 2 ? 1 : -1, height: 6.4, arm: 1.6, warm: k % 3 !== 1 }));
// the gutter strip along each kerb, a zebra crossing by the alley, manhole covers in the road
export const GUTTER = 0.3, KERB_STONE = 0.15;
export const CROSSING = { z0: 14.2, z1: 17.4 };
// the one by the start is the city's art cover; steam rises from the one mid-street
export const MANHOLES = [[-1.4, -18.5], [1.1, -6.2], [-0.9, 21.5]].map(([x, z], k) => ({ x, z, r: 0.34, steam: k === 1, art: k === 2 }));

// utility poles on the west pavement, as in the older streets this imitates: concrete, two crossarms, a transformer on some.
// Power lines run pole to pole along the street on the crossarms, fat telecom bundles lower down, and service drops go from
// the poles to the buildings on both sides. All of it is hung and settled by the cable solver like the cross-street cables.
export type Pole = { x: number, z: number, y0: number, height: number, transformer: boolean };
export const POLES: Pole[] = [-21, -9, 4, 14.6, 25].map((z, k) => ({ x: -(ROAD + 0.45), z, y0: pavementY(z), height: 10.5, transformer: k % 2 === 0 }));
const faceAt = (side: number, z: number) => { const t = TOWERS.find(t => t.side === side && z >= t.z0 + 0.3 && z <= t.z1 - 0.3 && Math.abs(side < 0 ? t.x1 : t.x0) < KERB_TO + 1.5); return t ? (side < 0 ? t.x1 : t.x0) : null; };
for (const c of CABLES) c.width = 0.016;
for (let k = 0; k + 1 < POLES.length; k++) {
  const a = POLES[k], b = POLES[k + 1], ta = a.y0 + a.height, tb = b.y0 + b.height;
  for (const [dy, offs] of [[-0.25, [-0.75, -0.3, 0.3, 0.75]], [-0.85, [-0.6, -0.2, 0.2, 0.6]]] as [number, number[]][])
    for (const o of offs) CABLES.push({ a: [a.x + o, ta + dy, a.z], b: [b.x + o, tb + dy, b.z], slack: uni(0.012, 0.025), width: 0.012 });
  for (let q = 0; q < 3; q++) CABLES.push({ a: [a.x + 0.22, a.y0 + 6.1 - q * 0.2, a.z], b: [b.x + 0.22, b.y0 + 6.1 - q * 0.2 + uni(-0.1, 0.1), b.z], slack: uni(0.035, 0.07), width: uni(0.03, 0.05) });
}
for (const p of POLES) for (let q = 0; q < 4; q++) {
  const side = q < 2 ? -1 : 1, z = p.z + uni(-5, 5), fx = faceAt(side, z);
  if (fx === null) continue;
  CABLES.push({ a: [p.x + (side > 0 ? 0.3 : -0.3), p.y0 + p.height - uni(1.2, 4.5), p.z], b: [fx + (side < 0 ? 0.04 : -0.04), pavementY(z) + uni(4.5, 9), z], slack: uni(0.03, 0.07), width: 0.012 });
}

// kitchen exhausts over some shopfronts: the smoke solver blows their fumes up the facades, and where it touches the walls
// the weathering leaves soot
export const EXHAUSTS = TOWERS.filter(t => Math.abs(t.side < 0 ? t.x1 : t.x0) < KERB_TO + 1.5).filter((_, k) => k % 2 === 0)
  .map(t => ({ x: (t.side < 0 ? t.x1 : t.x0) - t.side * 0.25, y: pavementY((t.z0 + t.z1) / 2) + 3.9, z: t.z0 + (t.z1 - t.z0) * (0.3 + 0.4 * r()) }));

// potholes in the road (the water fills them) and the street's rubbish: piles of bags by the poles and the shut shops,
// boxes, crates, bins in the alley, bottles and a few cones. Dropped from a little above and left to settle (rigid bodies).
export const POTHOLES = [[1.6, -12.5, 0.55, 0.07], [-2.2, -4.8, 0.4, 0.05], [0.6, 8.4, 0.7, 0.06], [-1.1, 24.6, 0.5, 0.08], [2.6, 19.2, 0.35, 0.05]].map(([x, z, r, d]) => ({ x, z, r, d }));
export type Junk = { kind: number, x: number, z: number, y: number, size: [number, number, number], yaw: number, tilt: number, seed: number };
export const JUNK: Junk[] = [];
{
  const add = (kind: number, x: number, z: number, size: [number, number, number], lift = 0.4) => JUNK.push({ kind, x, z, y: pavementY(z) + lift + size[1], size, yaw: r() * 6.28, tilt: (r() - 0.5) * 0.8, seed: Math.floor(r() * 1e6) });
  const pile = (x: number, z: number, n: number, spread: number) => {
    for (let k = 0; k < n; k++) {
      const t = r(), px = x + (r() - 0.5) * spread, pz = z + (r() - 0.5) * spread * 1.6, lift = 0.2 + k * 0.25;
      if (t < 0.55) { const s = 0.2 + r() * 0.13; add(1, px, pz, [s * (0.9 + r() * 0.3), s * 0.85, s * (0.9 + r() * 0.3)], lift); }
      else if (t < 0.8) add(2, px, pz, [0.3 + r() * 0.35, 0.2 + r() * 0.35, 0.3 + r() * 0.3], lift);
      else if (t < 0.92) add(3, px, pz, [0.52, 0.3, 0.36], lift);
      else add(5, px, pz, [0.035, 0.12, 0.035], lift);
    }
  };
  for (const p of POLES) pile(p.x - 0.45, p.z + 0.9, 5 + Math.floor(r() * 4), 0.9);
  for (const t of TOWERS.filter(t => Math.abs(t.side < 0 ? t.x1 : t.x0) < KERB_TO + 1.5 && r() < 0.5)) pile((t.side < 0 ? t.x1 : t.x0) - t.side * 0.7, t.z0 + 0.8 + r() * 1.5, 3 + Math.floor(r() * 4), 0.7);
  for (let k = 0; k < 3; k++) add(4, 7.5 + k * 3.2, ALLEY.z0 + 0.5, [0.62, 1.0, 0.68], 0.05);
  pile(12, ALLEY.z1 - 0.8, 9, 1.4); pile(17, ALLEY.z0 + 1.0, 7, 1.2);
  for (let k = 0; k < 22; k++) { const side = r() < 0.5 ? -1 : 1; add(5, side * (ROAD - 0.15 - r() * 0.25), -30 + r() * 60, [0.035, 0.12, 0.035], 0.1); }
  for (const [x, z] of [[1.1, -5.4], [1.5, -6.9], [-0.6, 25.3]]) add(6, x, z, [0.17, 0.5, 0.17], 0.05);
}

// more of the street: vending machines, a big screen high on a facade, lantern strings (hung and swung by the cable
// solver), a traffic light and signs at the crossing, bollards, a food cart under the tarp, scooters along the kerb, and a
// construction hoarding closing the empty lot on the east side
export const VENDING = [[-5.65, 11.0, 1], [-5.55, 18.6, 1], [6.01, 20.5, -1]].map(([x, z, facing]) => ({ x: x + facing * 0.4, z, facing, axis: 'x' }))
  .concat([[8.2, 13.1], [9.2, 13.1]].map(([x, z]) => ({ x, z, facing: -1, axis: 'z' })));
export const SCREEN = { x: -5.96 + 0.35, y: 15.5, z: -13, w: 7.5, h: 4.2, yaw: -0.28 };
export const TRAFFIC = [{ x: -3.95, z: 18.3, facing: 1 }, { x: 3.95, z: 13.3, facing: -1 }];
export const SIGNPOSTS = [{ x: 3.95, z: -3.5, kind: 'noparking' }, { x: -3.95, z: 8.6, kind: 'oneway' }, { x: 3.95, z: 27.2, kind: 'slow' }];
export const BOLLARDS = [12.8, 14.0, 15.4, 16.6, 19.2, 20.4].flatMap(z => [[-(ROAD + 0.35), z], [ROAD + 0.35, z]]).map(([x, z]) => ({ x, z }));
export const CART = { x: -4.75, z: 23.3, yaw: 0 };
export const STOOLS = [[-4.05, 22.2], [-3.95, 23.9], [-4.15, 24.6]].map(([x, z]) => ({ x, z }));
export const SCOOTERS = [[4.35, -0.6, 0.5], [4.3, 0.6, 0.45], [4.4, 1.9, 0.6], [4.3, 5.4, 0.5]].map(([x, z, yaw]) => ({ x, z, yaw, hue: r() }));
export const HOARDING = { x: KERB_TO + 0.8, z0: -1.2, z1: 8.8, h: 2.6 };
// lantern strings: across the alley and across the street (their first and last node pinned like any cable)
export const LANTERN_LINES: number[] = [];
for (const [a, b, n] of [[[KERB_TO + 1.0, 4.9, ALLEY.z0 + 2.0], [16, 5.1, ALLEY.z0 + 2.3], 8], [[-5.85, 6.9, -5.6], [5.62, 7.1, -5.1], 10]] as [[number, number, number], [number, number, number], number][]) {
  const ya = pavementY(a[2]), yb = pavementY(b[2]);
  LANTERN_LINES.push(CABLES.length);
  CABLES.push({ a: [a[0], a[1] + ya, a[2]], b: [b[0], b[1] + yb, b[2]], slack: 0.05, width: 0.01, lanterns: n } as any);
}

// big potted plants by a few shop doors (models: Poly Haven potted_plant_01/02)
export const DOOR_PLANTS = [[-5.0, 6.2, 'potted_plant_01'], [-5.05, 16.6, 'potted_plant_02'], [5.35, 14.6, 'potted_plant_02'], [5.25, 26.0, 'potted_plant_01'], [-4.95, -9.6, 'potted_plant_02']];

// each tower its own kind of building (no two neighbours alike): its facade settings and its wall material (style)
//   0 old walk-up in pastel mosaic tiles: small windows, grilles, caged balconies, many units
//   1 concrete block: plain windows, open balconies
//   2 old brick: tall narrow windows, a cornice, ledges every other storey
//   3 office in metal cladding: ribbon windows, fins, tall storeys, no units
//   4 modern block in painted plaster: bay windows, a few balconies
//   5 yellow brick: grilles, a cornice
export const STYLES = [
  { window_width: 0.45, window_height: 0.5, grilles: 0.5, balconies: 0.25, balconyStyle: 1, units: 0.35, ledge_every: 1, cornice: 0, ribbon: 0, fins: 0, bayWindows: 0, bay_min: 2.4, bay_max: 3.2 },
  { window_width: 0.55, window_height: 0.55, grilles: 0.12, balconies: 0.22, balconyStyle: 0, units: 0.25, ledge_every: 1, cornice: 0, ribbon: 0, fins: 0, bayWindows: 0, bay_min: 2.8, bay_max: 3.6 },
  { window_width: 0.38, window_height: 0.62, grilles: 0.1, balconies: 0, balconyStyle: 0, units: 0.15, ledge_every: 2, cornice: 0.7, ribbon: 0, fins: 0, bayWindows: 0, bay_min: 2.2, bay_max: 2.8 },
  { window_width: 0.9, window_height: 0.62, grilles: 0, balconies: 0, balconyStyle: 0, units: 0, ledge_every: 0, cornice: 0, ribbon: 1, fins: 0.35, bayWindows: 0, bay_min: 3.4, bay_max: 4.2 },
  { window_width: 0.6, window_height: 0.58, grilles: 0.05, balconies: 0.15, balconyStyle: 0, units: 0.2, ledge_every: 0, cornice: 0, ribbon: 0, fins: 0, bayWindows: 0.45, bay_min: 3.0, bay_max: 3.8 },
  { window_width: 0.5, window_height: 0.55, grilles: 0.3, balconies: 0, balconyStyle: 0, units: 0.3, ledge_every: 3, cornice: 0.4, ribbon: 0, fins: 0, bayWindows: 0, bay_min: 2.6, bay_max: 3.2 },
];
export const TOWER_STYLE: number[] = [];
{
  const hashOf = (n: number) => { const v = Math.sin(n * 12.9898) * 43758.5453; return v - Math.floor(v); };
  TOWERS.forEach((t, k) => {
    let st = Math.floor(hashOf(t.seed) * STYLES.length);
    const prev = TOWERS.slice(0, k).reverse().find(q => q.side === t.side);
    const prevStyle = prev ? TOWER_STYLE[TOWERS.indexOf(prev)] : -1;
    if (st === prevStyle) st = (st + 1 + Math.floor(hashOf(t.seed + 7) * (STYLES.length - 1))) % STYLES.length;
    if (st === 3 && t.height < 30) st = 1;   // an office is a taller building
    TOWER_STYLE.push(st);
  });
}

// the city beyond the block: towers out to a kilometre, the street running on north and south between them, a few
// landmarks; [x, z, width, depth, height, seed] (their own random numbers, so the block's layout is untouched)
export const SKYLINE: number[][] = [];
// the cross streets at either end of the block (|z| 32..40), with traffic; and the lanes the far cars drive:
// [axis (0 along x, 1 along z), offset across, direction, from, to, cars]
export const CROSS = { z: 36, half: 4 };
export const CAR_LANES: number[][] = [
  [0, -34.6, 1, -320, 320, 9], [0, -37.4, -1, -320, 320, 9], [0, 34.6, -1, -320, 320, 7], [0, 37.4, 1, -320, 320, 7],
  [1, 1.7, -1, -150, -430, 6], [1, -1.7, 1, -430, -150, 6], [1, -1.7, 1, 120, 270, 3], [1, 1.7, -1, 120, 270, 3],
];
{
  const q = rng(1977), u = (a: number, b: number) => a + (b - a) * q();
  // rows of towers out to |x| 66 with narrow alleys between them, the first at a building line on the street
  const rows = (zc: number, d: number, side: number, x0: number, height: () => number) => {
    for (let row = 0; x0 < 66; row++) {
      const w = u(10, 22);
      SKYLINE.push([side * (x0 + w / 2), zc, w, d * (row ? u(0.75, 1) : 1), height() + row * u(0, 25), Math.floor(q() * 1e6)]);
      x0 += w + u(3, 9);
    }
  };
  // the street's continuation north (to -420) and south (to +260), across the cross streets
  for (const dir of [-1, 1]) for (let z = dir * (CROSS.z + CROSS.half); dir < 0 ? z > -420 : z < 260;) {
    const d = u(12, 20), zc = z + dir * d / 2, far = Math.abs(zc) / 400;
    for (const side of [-1, 1]) rows(zc, d, side, ROAD + KERB_TO - 3 + u(2.5, 4), () => u(20, 50) + far * u(0, 90));
    z += dir * (d + u(2, 7));
  }
  // beside the block, behind its back rows
  for (const side of [-1, 1]) for (let z = -BLOCK; z < BLOCK - 10;) { const d = Math.min(u(12, 20), BLOCK - z); rows(z + d / 2, d, side, BLOCK + u(2, 4), () => u(30, 70)); z += d + u(2, 6); }
  // blocks all round, on a grid of streets, taller toward a downtown to the north-west; the cross streets run through as avenues
  for (let gx = -900; gx <= 900; gx += 55) for (let gz = -900; gz <= 700; gz += 55) {
    const cx = gx + u(-8, 8), cz = gz + u(-8, 8), r2 = Math.hypot(cx, cz);
    if (Math.abs(cx) < 70 && cz > -440 && cz < 280) continue;                      // the street and its continuation
    if (Math.abs(Math.abs(cz) - CROSS.z) < 50 && Math.abs(cx) < 360) continue;     // the cross streets
    if (r2 < 90 || r2 > 1000 || q() < 0.15) continue;
    const down = Math.exp(-Math.hypot(cx + 300, cz + 450) / 350);
    for (let k = 0; k < 2; k++) SKYLINE.push([cx + u(-14, 14), cz + u(-14, 14), u(14, 34), u(14, 34), u(18, 60) + down * u(40, 220) + (q() < 0.04 ? u(80, 160) : 0), Math.floor(q() * 1e6)]);
  }
  // landmarks: a few very tall towers downtown
  for (const [x, z, h] of [[-320, -520, 330], [-180, -610, 260], [-420, -380, 240], [260, -700, 210]]) SKYLINE.push([x, z, 46, 46, h, Math.floor(q() * 1e6)]);
}
