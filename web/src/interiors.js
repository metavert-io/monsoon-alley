// What the windows show: interior mapping (a ray from the glass into a box of a room) with rooms and shops of many kinds.
// Each room has its walls, floor and ceiling, things on its walls, and one or two things standing in it (drawn as cut-outs on
// planes at their depth, so they move against the room as the camera moves), a lamp if someone is home, blinds or curtains,
// plants on some sills and grilles over some windows. Shops take their kind from the sign above them: a convenience store,
// a noodle bar, a pharmacy, an arcade, a pawn shop, a bar, a hotel lobby, each lit its own way.
import { Fn, attribute, positionWorld, normalWorld, cameraPosition, vec2, vec3, float, select, mix, max, min, abs, dot, cross, normalize,
  fract, floor, step, smoothstep, hash, sin, time, pow, mx_noise_float } from 'three/tsl';

const UP = vec3(0, 1, 0);
const inRange = (v, a, b) => step(a, v).mul(step(v, b));
const rect = (p, x0, x1, y0, y1) => inRange(p.x, x0, x1).mul(inRange(p.y, y0, y1));
// muted paint, fabric, wood
const PAINT = [vec3(0.78, 0.72, 0.6), vec3(0.6, 0.7, 0.66), vec3(0.64, 0.64, 0.74), vec3(0.75, 0.62, 0.55), vec3(0.82, 0.8, 0.76)];
const pick = (list, r) => { let c = list[0]; for (let k = 1; k < list.length; k++) c = select(r.greaterThan(k / list.length), list[k], c); return c; };

// the ray into the room box (metres, in the window's frame: x along the wall, y up, z into the building, the glass at z = 0)
function room(shop) {
  const wuv = attribute('wuv', 'vec2'), ws = attribute('wsize', 'vec2'), wid = attribute('wid', 'float');
  const n = normalWorld, Tu = normalize(cross(UP, n)), vd = normalize(positionWorld.sub(cameraPosition));
  const raw = vec3(dot(vd, Tu), vd.y, dot(vd, n.negate()));
  const d = vec3(select(abs(raw.x).lessThan(1e-4), float(1e-4), raw.x), select(abs(raw.y).lessThan(1e-4), float(1e-4), raw.y), max(raw.z, 0.02));
  const ww = ws.x, wh = ws.y;
  const side = shop ? float(0.12) : ww.mul(0.45).add(0.35), below = shop ? float(0.05) : float(0.85), above = shop ? float(0.35) : float(0.7), D = shop ? float(6.0) : float(3.8);
  const xmin = side.negate(), xmax = ww.add(side), ymin = below.negate(), ymax = wh.add(above);
  const o = vec3(wuv.x.mul(ww), wuv.y.mul(wh), 0.0);
  const tx = select(d.x.greaterThan(0), xmax.sub(o.x).div(d.x), xmin.sub(o.x).div(d.x)), ty = select(d.y.greaterThan(0), ymax.sub(o.y).div(d.y), ymin.sub(o.y).div(d.y)), tz = D.div(d.z);
  const t = min(min(tx, ty), tz), h = o.add(d.mul(t));
  const back = step(tz, min(tx, ty)), sideHit = step(tx, min(ty, tz)).mul(back.oneMinus()), flat = back.oneMinus().mul(sideHit.oneMinus());
  const ceiling = flat.mul(step(0.0, d.y)), floorHit = flat.mul(step(d.y, 0.0));
  // a cut-out standing at a depth: where the ray crosses that plane before it reaches the room's surface
  const at = depth => { const tp = float(depth).div(d.z), hp = o.add(d.mul(tp)); return { hp: vec2(hp.x, hp.y.sub(ymin)), front: step(tp, t) }; };
  const cosv = abs(dot(vd, n)), fres = float(0.04).add(pow(float(1).sub(cosv), 5.0).mul(0.96));
  return { wuv, ww, wh, wid, d, o, t, h, yb: h.y.sub(ymin), back, sideHit, ceiling, floorHit, xmin, xmax, ymin, ymax, D, at, fres };
}
// light from a lamp under the middle of the ceiling, and corners darker
function lamp(R, power) {
  const lp = vec3(R.xmin.add(R.xmax).mul(0.5), R.ymax.sub(0.12), R.D.mul(0.45)), dl = R.h.sub(lp);
  const edge = smoothstep(0.0, 0.5, min(min(R.h.x.sub(R.xmin), R.xmax.sub(R.h.x)), min(R.h.y.sub(R.ymin), R.ymax.sub(R.h.y)))).mul(0.55).add(0.45);
  return float(power).div(float(1).add(dot(dl, dl).mul(0.22))).mul(edge).mul(mix(float(1), float(0.8), R.sideHit));
}

// homes and offices behind the ordinary windows
export const apartment = Fn(() => {
  const R = room(false), r = k => hash(R.wid.mul(k)), litShare = attribute('lit', 'float');
  const kind = floor(r(37.7).mul(5.0)), is = k => step(k - 0.5, kind).mul(step(kind, k + 0.5));   // 0 living, 1 kitchen, 2 office, 3 bedroom, 4 storeroom
  const wallCol = pick(PAINT, r(91.7)).mul(0.75), floorCol = mix(vec3(0.24, 0.16, 0.1), vec3(0.32, 0.3, 0.28), r(13.3)).mul(0.7), ceilCol = vec3(0.82, 0.82, 0.8);
  let c = mix(mix(wallCol, floorCol, R.floorHit), ceilCol, R.ceiling);
  const yb = R.yb, hx = R.h.x, hz = R.h.z;
  // on the back wall: a picture (living rooms, bedrooms), cabinets over a counter (kitchens), a pin board (offices), shelves (storerooms)
  const px0 = R.xmin.add(r(5.3).mul(R.xmax.sub(R.xmin).sub(1.0)));
  const pic = R.back.mul(inRange(hx, px0, px0.add(0.9))).mul(inRange(yb, 1.2, 1.85)).mul(is(0).add(is(3)));
  const picCol = vec3(hash(floor(hx.mul(9)).add(floor(yb.mul(9)).mul(7.1)).add(R.wid)), hash(floor(hx.mul(6)).add(floor(yb.mul(5)).mul(3.3)).add(R.wid.mul(2))), r(71.1)).mul(0.7).add(0.1);
  c = mix(c, picCol, pic);
  const kitchenWall = R.back.add(R.sideHit).min(1).mul(is(1));
  c = mix(c, mix(vec3(0.7, 0.68, 0.62), vec3(0.5, 0.42, 0.33), r(3.9)).mul(step(0.03, fract(hx.add(hz).div(0.6)))), kitchenWall.mul(inRange(yb, 1.45, 2.2)));
  c = mix(c, vec3(0.85, 0.85, 0.82), kitchenWall.mul(inRange(yb, 0.86, 0.93)));
  c = mix(c, vec3(0.3, 0.28, 0.26), kitchenWall.mul(step(yb, 0.86)));
  c = mix(c, vec3(0.78, 0.7, 0.5).mul(mx_noise_float(vec3(hx.mul(8), yb.mul(8), 0)).mul(0.3).add(0.8)), R.back.mul(is(2)).mul(inRange(yb, 1.0, 1.9)).mul(inRange(hx, px0, px0.add(1.4))));
  c = mix(c, vec3(0.42, 0.3, 0.18).mul(hash(floor(hx.div(0.45)).add(floor(yb.div(0.4)).mul(3.1))).mul(0.5).add(0.5)), R.back.add(R.sideHit).min(1).mul(is(4)).mul(step(yb, 2.1)));
  // a bookshelf along one side wall of living rooms and bedrooms
  const books = R.sideHit.mul(is(0).add(is(3)).min(1)).mul(step(r(17.9), 0.6)).mul(inRange(hz, 0.5, 1.8)).mul(step(yb, 2.0));
  const bookCol = vec3(hash(floor(hz.div(0.045)).add(floor(yb.div(0.32)).mul(11.0))), hash(floor(hz.div(0.045)).mul(1.3)), hash(floor(yb.div(0.32)).add(floor(hz.div(0.045)).mul(0.7)))).mul(0.55).add(0.08);
  c = mix(c, mix(bookCol, vec3(0.25, 0.17, 0.1), step(fract(yb.div(0.32)), 0.06)), books);
  // standing in the room: a sofa, a kitchen table, office partitions with their screens, a bed, stacked boxes
  const sofa = R.at(R.D.sub(0.85)), sx0 = R.xmin.add(r(23.1).mul(R.xmax.sub(R.xmin).sub(2.0)).max(0.1));
  const sofaM = inRange(sofa.hp.x, sx0, sx0.add(2.0)).mul(step(sofa.hp.y, float(0.8).sub(pow(abs(sofa.hp.x.sub(sx0.add(1.0))).div(1.0), 6.0).mul(0.3)))).mul(sofa.front).mul(is(0));
  const table = R.at(1.7), tx0 = R.xmin.add(r(29.3).mul(1.2));
  const tableM = inRange(table.hp.x, tx0, tx0.add(1.2)).mul(inRange(table.hp.y, 0.72, 0.78).add(inRange(table.hp.y, 0, 0.72).mul(step(0.95, fract(table.hp.x.sub(tx0).div(1.2).mul(2.0).add(0.03))))).min(1)).mul(table.front).mul(is(1));
  const part = R.at(1.3), partM = step(part.hp.y, 1.2).mul(step(0.08, fract(part.hp.x.div(1.6)))).mul(part.front).mul(is(2));
  const screenM = inRange(part.hp.y, 1.22, 1.55).mul(inRange(fract(part.hp.x.div(1.3)), 0.25, 0.72)).mul(part.front).mul(is(2));
  const bed = R.at(R.D.sub(1.1)), bx0 = R.xmin.add(r(31.7).mul(R.xmax.sub(R.xmin).sub(1.6)).max(0.1));
  const bedM = inRange(bed.hp.x, bx0, bx0.add(1.6)).mul(step(bed.hp.y, 0.55)).mul(bed.front).mul(is(3));
  const boxes = R.at(1.2), boxM = step(boxes.hp.y, hash(floor(boxes.hp.x.div(0.55))).mul(1.1).add(0.3)).mul(step(0.04, fract(boxes.hp.x.div(0.55)))).mul(boxes.front).mul(is(4));
  c = mix(c, pick([vec3(0.35, 0.12, 0.1), vec3(0.18, 0.22, 0.3), vec3(0.3, 0.28, 0.22)], r(41.3)).mul(0.8), sofaM);
  c = mix(c, vec3(0.32, 0.22, 0.13), tableM);
  c = mix(c, vec3(0.42, 0.42, 0.44), partM);
  c = mix(c, vec3(0.6, 0.55, 0.62), bedM);
  c = mix(c, vec3(0.45, 0.33, 0.2).mul(hash(floor(boxes.hp.x.div(0.55)).add(5.0)).mul(0.4).add(0.6)), boxM);
  // the light: warm homes, cold kitchens, offices lit all over by strip lights; a TV in some dark rooms
  const on = step(r(71.3), litShare.mul(0.75)), office = is(2);
  const col = select(is(1).greaterThan(0.5), vec3(0.85, 0.92, 1.0), select(r(29.9).lessThan(0.75), vec3(1.0, 0.72, 0.45), vec3(0.95, 0.35, 0.85)));
  let light = mix(col.mul(lamp(R, 1.4)), vec3(0.85, 0.9, 1.0).mul(0.75), office).mul(on);
  const tv = step(0.82, r(5.7)).mul(on.oneMinus()).mul(is(0).add(is(3)).min(1));
  light = light.add(vec3(0.3, 0.45, 1.0).mul(sin(time.mul(7.0).add(r(50.0).mul(50.0))).mul(0.25).add(0.6)).mul(tv).mul(R.back.add(0.25)).mul(0.6)).add(0.012);
  let seen = c.mul(light).add(vec3(1.6, 1.7, 1.8).mul(R.ceiling).mul(office).mul(on).mul(step(fract(R.h.z.div(1.6)), 0.07)));
  seen = seen.add(vec3(0.45, 0.75, 1.3).mul(screenM).mul(on.max(0.6)));
  // blinds or curtains; a grille over some windows (the plants are real ones on the sills outside: models.js)
  const wuv = R.wuv, wh = R.wh, ww = R.ww;
  const blindDrop = r(13.3).mul(0.8).add(0.15), slats = step(fract(wuv.y.mul(wh).div(0.055)), 0.62), r6 = r(5.7);
  const isBlind = step(r6, 0.3), blindCover = isBlind.mul(step(float(1).sub(blindDrop), wuv.y)).mul(slats);
  const isCurtain = step(0.3, r6).mul(step(r6, 0.55)), cl = r(57.1).mul(0.45), cr = r(91.7).mul(0.45);
  const curtainCover = isCurtain.mul(step(wuv.x, cl).add(step(float(1).sub(cr), wuv.x)).min(1.0));
  const glow = mix(col, vec3(0.03), on.oneMinus());
  seen = mix(seen, vec3(0.75, 0.72, 0.66).mul(glow).mul(0.55), blindCover);
  seen = mix(seen, mix(vec3(0.5, 0.15, 0.12), vec3(0.2, 0.3, 0.45), r(29.9)).mul(glow).mul(sin(wuv.x.mul(ww).mul(28.0)).mul(0.25).add(0.6)), curtainCover);
  const grille = step(0.86, r(77.1)).mul(step(fract(wuv.x.mul(ww).div(0.12)), 0.12).add(step(fract(wuv.y.mul(wh).div(0.45)), 0.05)).min(1));
  return seen.mul(grille.oneMinus()).mul(R.fres.oneMinus());
});

// shops: their kind (attribute stype) from the sign above them
// 0 convenience store, 1 noodle bar / restaurant, 2 pharmacy, 3 electronics / arcade / karaoke, 4 pawn / repair, 5 bar /
// tattoo / mahjong / massage, 6 hotel lobby
export const shop = Fn(() => {
  const R = room(true), r = k => hash(R.wid.mul(k)), kind = attribute('stype', 'float'), is = k => step(k - 0.5, kind).mul(step(kind, k + 0.5));
  const yb = R.yb, hx = R.h.x, hz = R.h.z, along = hx.add(hz);
  const wallCol = mix(mix(vec3(0.85, 0.85, 0.82), vec3(0.5, 0.36, 0.24), is(1).add(is(4)).add(is(6)).min(1)), vec3(0.08, 0.07, 0.1), is(3).add(is(5)).min(1));
  const floorCol = mix(vec3(0.6, 0.6, 0.58), vec3(0.18, 0.14, 0.1), is(1).add(is(5)).add(is(6)).min(1));
  const tiles = step(0.04, fract(along.div(0.3))).mul(step(0.04, fract(yb.div(0.3)))).mul(0.15).add(0.85);
  const planks = hash(floor(along.div(0.16))).mul(0.25).add(0.75).mul(step(0.03, fract(along.div(0.16))).mul(0.2).add(0.8));
  const wallTex = select(is(1).add(is(4)).add(is(6)).greaterThan(0.5), planks, select(is(0).add(is(2)).greaterThan(0.5), tiles, float(1)));
  const floorTex = step(0.03, fract(hx.div(0.5))).mul(step(0.03, fract(hz.div(0.5)))).mul(0.2).add(0.8);
  let c = mix(mix(wallCol.mul(wallTex), floorCol.mul(floorTex), R.floorHit), mix(vec3(0.85), vec3(0.06), is(3).add(is(5)).min(1)), R.ceiling);
  // restaurants: white tiles up to the counter's height on every wall
  c = mix(c, vec3(0.88, 0.88, 0.86).mul(tiles), R.back.add(R.sideHit).min(1).mul(is(1)).mul(step(yb, 1.15)));
  // shelves of goods on the walls (stores, pharmacies, pawn shops)
  const row = floor(yb.div(0.4)), slot = floor(along.div(0.11)), sv = fract(yb.div(0.4)), su = fract(along.div(0.11)), ph = hash(slot.add(row.mul(37.0)));
  const pack = step(sv, ph.mul(0.55).add(0.3)).mul(step(0.08, sv)).mul(inRange(su, 0.08, 0.92)).mul(step(0.18, hash(slot.mul(1.7).add(row.mul(11.0)))));
  const packCol = mix(vec3(0.55, 0.52, 0.48), vec3(hash(slot.add(row.mul(5.0))), hash(slot.add(row.mul(9.0))), hash(slot.add(row.mul(13.0)))), 0.55).mul(ph.mul(0.5).add(0.5));
  const shelves = mix(mix(vec3(0.12, 0.12, 0.13), packCol, pack), vec3(0.75, 0.75, 0.72), max(step(sv, 0.06), step(fract(along.div(1.2)), 0.04)));
  const walls = R.back.add(R.sideHit).min(1).mul(step(yb, 2.4)).mul(step(0.2, yb));
  c = mix(c, shelves, walls.mul(is(0).add(is(2)).add(is(4)).min(1)));
  // a fridge wall in stores: glowing glass doors down one side
  const fridge = R.sideHit.mul(is(0)).mul(step(hx, 0.5)).mul(step(yb, 2.1));
  c = mix(c, mix(vec3(0.75, 0.85, 1.0), vec3(0.1), step(fract(hz.div(0.75)), 0.05)), fridge);
  // restaurants: menu boards across the back wall, the kitchen's steel below; the pharmacy's green cross; the arcade's screens
  const menu = R.back.mul(is(1)).mul(inRange(yb, 1.9, 2.55)), mcell = vec2(floor(hx.div(0.35)), floor(yb.div(0.16)));
  c = mix(c, mix(vec3(0.95, 0.9, 0.75), vec3(0.75, 0.2, 0.1), step(0.7, hash(mcell.x.add(mcell.y.mul(13.0))))).mul(step(0.06, fract(hx.div(0.35)))), menu);
  c = mix(c, vec3(0.55, 0.56, 0.58), R.back.mul(is(1)).mul(inRange(yb, 1.15, 1.85)).mul(inRange(hx, 0.4, 2.0)));   // the kitchen's pass
  // a bar's bottles on lit shelves; a hotel's picture over the desk
  const bottles = R.back.mul(is(5)).mul(inRange(yb, 1.1, 1.9)).mul(inRange(fract(hx.div(0.09)), 0.25, 0.75)).mul(step(fract(yb.div(0.4)), hash(floor(hx.div(0.09))).mul(0.35).add(0.45)));
  const bottleCol = mix(vec3(0.2, 0.6, 0.25), vec3(0.8, 0.5, 0.15), hash(floor(hx.div(0.09)).add(3.0)));
  c = mix(c, vec3(0.9, 0.82, 0.6), R.back.mul(is(6)).mul(inRange(yb, 1.6, 2.4)).mul(inRange(hx, 0.6, 2.0)));
  const cross_ = R.back.mul(is(2)).mul(inRange(yb, 1.7, 2.5)).mul(inRange(hx, 1.0, 1.8)).mul(max(inRange(yb, 1.98, 2.22), inRange(hx, 1.28, 1.52)));
  const screens = R.back.add(R.sideHit).min(1).mul(is(3)).mul(inRange(fract(along.div(0.7)), 0.1, 0.9)).mul(inRange(fract(yb.div(0.6)), 0.15, 0.85)).mul(step(0.3, yb)).mul(step(yb, 2.5));
  const scrCol = vec3(hash(floor(along.div(0.7)).add(floor(yb.div(0.6)).mul(7.0)).add(floor(time.mul(0.8)))), hash(floor(along.div(0.7)).mul(3.1).add(floor(time.mul(1.3)))), hash(floor(yb.div(0.6)).mul(5.3).add(floor(along.div(0.7)))));
  const posters = R.back.add(R.sideHit).min(1).mul(is(5)).mul(inRange(fract(along.div(0.9)), 0.1, 0.8)).mul(inRange(yb, 1.2, 1.9));
  c = mix(c, vec3(hash(floor(along.div(0.9))), hash(floor(along.div(0.9)).add(3.0)), 0.3).mul(0.6), posters);
  // standing in the shop: aisles of shelving (stores), a counter with stools (restaurants), a lit display counter (pawn shops),
  // arcade cabinets, tables (bars), the reception desk (hotels)
  const aisle = R.at(2.2), aisleM = step(aisle.hp.y, 1.6).mul(inRange(fract(aisle.hp.x.div(2.4)), 0.15, 0.6)).mul(aisle.front).mul(is(0).add(is(2)).min(1));
  const ar = floor(aisle.hp.y.div(0.4)), as = floor(aisle.hp.x.div(0.11)), aisleCol = mix(vec3(0.75, 0.75, 0.72), vec3(hash(as.add(ar.mul(5.0))), hash(as.add(ar.mul(9.0))), hash(as.add(ar.mul(13.0)))).mul(0.6).add(0.15), step(0.07, fract(aisle.hp.y.div(0.4))).mul(step(0.2, hash(as.mul(1.7).add(ar)))));
  const ctr = R.at(1.6), ctrM = step(ctr.hp.y, 1.05).mul(ctr.front).mul(is(1).add(is(6)).min(1));
  const stool = R.at(1.15), stoolM = inRange(fract(stool.hp.x.div(0.7)), 0.3, 0.7).mul(inRange(stool.hp.y, 0.62, 0.7)).add(inRange(fract(stool.hp.x.div(0.7)), 0.47, 0.53).mul(step(stool.hp.y, 0.62))).min(1).mul(stool.front).mul(is(1));
  const disp = R.at(1.0), dispM = step(disp.hp.y, 1.0).mul(disp.front).mul(is(4)), dispGlow = inRange(disp.hp.y, 0.6, 0.95).mul(dispM);
  const cab = R.at(2.0), cabM = inRange(fract(cab.hp.x.div(1.1)), 0.15, 0.75).mul(step(cab.hp.y, 1.75)).mul(cab.front).mul(is(3)), cabScreen = inRange(cab.hp.y, 1.05, 1.5).mul(inRange(fract(cab.hp.x.div(1.1)), 0.22, 0.68)).mul(cabM);
  const tables = R.at(2.4), tabM = inRange(fract(tables.hp.x.div(1.8)), 0.2, 0.8).mul(inRange(tables.hp.y, 0.68, 0.76).add(inRange(fract(tables.hp.x.div(1.8)), 0.48, 0.52).mul(step(tables.hp.y, 0.68))).min(1)).mul(tables.front).mul(is(5));
  c = mix(c, aisleCol, aisleM);
  c = mix(c, mix(vec3(0.38, 0.22, 0.12), vec3(0.3, 0.25, 0.2), is(6)), ctrM);
  c = mix(c, vec3(0.08), stoolM);
  c = mix(c, vec3(0.12, 0.12, 0.13), dispM);
  c = mix(c, vec3(0.05, 0.05, 0.07), cabM);
  c = mix(c, vec3(0.1, 0.25, 0.12), tabM);
  // the light: bright and cold (stores, pharmacies), warm (restaurants, pawn shops, hotels), dim and coloured (arcades, bars)
  const tone = select(is(1).add(is(4)).add(is(6)).greaterThan(0.5), vec3(1.0, 0.74, 0.45), select(is(3).greaterThan(0.5), vec3(0.35, 0.3, 0.55), select(is(5).greaterThan(0.5), mix(vec3(0.9, 0.2, 0.3), vec3(0.6, 0.2, 0.9), r(7.7)), vec3(0.95, 0.97, 1.0))));
  const bright = mix(float(1.35), float(0.55), is(3).add(is(5)).min(1));
  let seen = c.mul(tone.mul(lamp(R, 1.0).mul(bright).add(0.25)));
  const tubes = R.ceiling.mul(is(0).add(is(2)).min(1)).mul(step(fract(R.h.z.div(1.6)), 0.08)).mul(step(fract(R.h.x.div(2.4)), 0.85));
  seen = seen.add(vec3(1.6, 1.7, 1.8).mul(tubes)).add(vec3(0.6, 0.7, 0.85).mul(fridge).mul(0.5));
  seen = seen.add(vec3(0.1, 1.6, 0.4).mul(cross_)).add(scrCol.mul(1.2).mul(screens)).add(scrCol.mul(1.4).mul(cabScreen)).add(vec3(1.4, 1.2, 0.8).mul(dispGlow));
  seen = seen.add(bottleCol.mul(1.3).mul(bottles));
  // restaurants: a backlit menu, bowls along the counter, lamps hung low over it
  seen = seen.add(vec3(0.5, 0.42, 0.3).mul(menu));
  const bowls = inRange(ctr.hp.y, 1.05, 1.13).mul(step(0.55, fract(ctr.hp.x.div(0.45)))).mul(ctr.front).mul(is(1));
  seen = mix(seen, vec3(0.9, 0.88, 0.82).mul(tone), bowls);
  const pend = R.at(1.6), pc = vec2(fract(pend.hp.x.div(1.2)).sub(0.5).mul(1.2), pend.hp.y.sub(2.15));
  seen = mix(seen, vec3(2.4, 1.6, 0.8), smoothstep(0.13, 0.09, pc.length()).mul(step(pc.y, 0.02)).mul(pend.front).mul(is(1).add(is(5)).min(1)));
  // restaurants: red paper lanterns hung across the front of the room
  const lan = R.at(0.9), lc = vec2(fract(lan.hp.x.div(1.1)).sub(0.5).mul(1.1), lan.hp.y.sub(R.ymax.sub(R.ymin).sub(0.55)));
  const lantern = smoothstep(0.17, 0.12, lc.length()).mul(lan.front).mul(is(1));
  seen = mix(seen, vec3(2.2, 0.35, 0.15), lantern);
  // the bars' neon strip along the back wall
  seen = seen.add(mix(vec3(1.5, 0.2, 0.9), vec3(0.2, 1.2, 1.5), r(3.1)).mul(R.back.mul(is(5)).mul(inRange(yb, 2.2, 2.26))));
  return seen.mul(R.fres.oneMinus()).mul(1.2);
});
