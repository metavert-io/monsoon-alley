// The shops at street level as real rooms behind real glass: a room box behind each shopfront pane (walls, floor, ceiling
// in photo-scanned materials), furnished for the kind of shop its sign says (scanned models from Poly Haven, stock on the
// shelves as boxes of many colours), lit from inside (ceiling lights and point lights). The upper floors keep their
// interior mapping (interiors.js); these are the rooms the camera sees close.
import * as THREE from 'three/webgpu';
import { texture, vec2, vec3, float, positionWorld, uv, fract, step, time, sin, hash, floor, mix } from 'three/tsl';
import { loadSet } from './surfaces.js';
import { instances, loadModel } from './models.js';
import { shopKindOf } from './signs.js';

const rng = seed => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

// the panes of shop glass (m4), from the buildings pack: each pane's centre, size, outward normal
export function shopPanes(pack, manifest) {
  const byWid = new Map(), P = pack.position, N = pack.normal;
  for (const v of pack.index_m4 ?? []) { const k = pack.wid[v]; let a = byWid.get(k); if (!a) byWid.set(k, a = new Set()); a.add(v); }
  const shopSigns = manifest.plan.SIGNS.map((s, i) => ({ ...s, i })).filter(s => !s.vertical);
  return [...byWid.values()].map(vs => {
    const v = [...vs], lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const i of v) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], P[i * 3 + c]); hi[c] = Math.max(hi[c], P[i * 3 + c]); }
    const n = new THREE.Vector3(N[v[0] * 3], 0, N[v[0] * 3 + 2]).normalize(), c = new THREE.Vector3((lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2);
    const w = Math.max(hi[0] - lo[0], hi[2] - lo[2]), h = hi[1] - lo[1];
    let best = null, bd = Infinity; for (const sg of shopSigns) { if (Math.abs(sg.x - c.x) > 1.8) continue; const d = Math.abs(sg.z - c.z); if (d < bd) { bd = d; best = sg; } }
    return { c, n, w, h, kind: best && bd < 6 ? shopKindOf(best.i) : Math.floor(pack.wid[v[0]] * 7), seed: Math.floor(pack.wid[v[0]] * 1e6) };
  }).filter(p => p.w > 0.8 && p.h > 1.5);
}

const ROOM_D = 5.2;
// what each kind of shop holds, in the room's frame (x across from the left as seen from outside, z in from the glass,
// y up from the floor): [model, x, z, yaw, scale] with x and z as shares of the room (0..1)
function furnish(kind, r) {
  const L = [];
  const add = (id, x, z, yaw = 0, s = 1) => L.push([id, x, z, yaw, s]);
  if (kind === 0 || kind === 2) {   // a store, a pharmacy: shelf aisles, a counter by the window
    for (const x of [0.22, 0.5, 0.78]) for (const z of [0.45, 0.72]) add('Shelf_01', x, z, Math.PI / 2, 1);
    add('metal_office_desk', 0.75, 0.12, Math.PI, 0.6);
  } else if (kind === 1) {          // a noodle bar: tables with plastic chairs, a counter at the back, lamps hung low
    for (const [x, z] of [[0.3, 0.3], [0.7, 0.55]]) { add('WoodenTable_01', x, z, Math.PI / 2, 1.0); for (const dx of [-0.12, 0.12]) for (const dz of [-0.09, 0.09]) add('plastic_monobloc_chair_01', x + dx, z + dz, dz > 0 ? Math.PI : 0, 0.95); }
    for (const x of [0.3, 0.45, 0.6, 0.75]) add('chinese_stool', x, 0.66, 0, 0.75);
    add('brass_pot_01', 0.42, 0.75, 0, 1); add('brass_pot_01', 0.58, 0.75, 1, 0.8);
  } else if (kind === 3) {          // electronics and games: desks of gear, screens on the walls (see below)
    add('metal_office_desk', 0.3, 0.5, Math.PI / 2, 0.8); add('metal_office_desk', 0.72, 0.62, Math.PI / 2, 0.8); add('boombox', 0.3, 0.45, 0.3, 1); add('Shelf_01', 0.5, 0.95, 0, 1);
  } else if (kind === 4) {          // a pawn or repair shop: shelves of things, a counter, a toolbox
    add('Shelf_01', 0.15, 0.55, Math.PI / 2, 1); add('Shelf_01', 0.15, 0.78, Math.PI / 2, 1); add('metal_office_desk', 0.55, 0.3, Math.PI, 0.8); add('metal_toolbox', 0.6, 0.3, 0.4, 1); add('boombox', 0.82, 0.85, -0.5, 1);
  } else if (kind === 5) {          // a mahjong parlour, a bar, a tattoo room: a table and stools, screens, a lantern
    add('chinese_tea_table', 0.45, 0.5, 0, 1); for (const [dx, dz, y] of [[0, -0.12, 0], [0, 0.12, Math.PI], [-0.18, 0, Math.PI / 2], [0.18, 0, -Math.PI / 2]]) add('chinese_stool', 0.45 + dx, 0.5 + dz, y, 0.85);
    add('chinese_screen_panels', 0.2, 0.9, 0, 1); add(r() < 0.5 ? 'BarberShopChair_01' : 'sofa_02', 0.78, 0.8, Math.PI, 0.95);
  } else {                          // a hotel lobby: a sofa, armchairs round a low table, the desk, pictures, plants
    add('sofa_02', 0.3, 0.75, Math.PI, 0.9); add('ArmChair_01', 0.22, 0.38, Math.PI / 2, 0.9); add('chinese_tea_table', 0.38, 0.5, 0, 0.8);
    add('metal_office_desk', 0.78, 0.6, -Math.PI / 2, 0.75); add('potted_plant_04', 0.92, 0.1, 0, 2.2); add('fancy_picture_frame_01', 0.4, 0.995, 0, 1.4);
  }
  return L;
}
const LIGHT = { 0: [0xe8f0ff, 16], 1: [0xffb36a, 14], 2: [0xf0fff4, 17], 3: [0x9a7bff, 8], 4: [0xffd89a, 12], 5: [0xff5a6a, 7], 6: [0xffc88a, 12] };

export async function buildShops(pack, manifest) {
  const panes = shopPanes(pack, manifest), group = new THREE.Group(), lights = []; group.name = 'shops3d';
  const [tiles, plaster, wallB, kerb, paving, alley] = await Promise.all(['tiles', 'plaster', 'wallB', 'kerb', 'paving', 'alley'].map(n => loadSet(n)));
  // painted walls: the texture's grain and stains only a little through the paint; floors and tiles as they are
  const surf = (set, scale, tint, rough = 0.6, through = 1) => { const m = new THREE.MeshStandardNodeMaterial({ roughness: rough }); const u = uv().mul(scale), t = texture(set.color, u).rgb; m.colorNode = mix(vec3(...tint).mul(0.8), t.mul(vec3(...tint)), through); m.roughnessNode = texture(set.orm, u).g.mul(rough * 1.4); return m; };
  const WALLS = { 0: surf(tiles, 4, [0.9, 0.9, 0.88], 0.4), 1: surf(plaster, 1.5, [0.92, 0.8, 0.62], 0.7, 0.3), 2: surf(tiles, 4, [0.92, 0.96, 0.92], 0.35), 3: surf(wallB, 1.5, [0.22, 0.22, 0.27], 0.6, 0.4), 4: surf(plaster, 1.5, [0.72, 0.64, 0.52], 0.7, 0.3), 5: surf(wallB, 1.5, [0.42, 0.16, 0.18], 0.6, 0.35), 6: surf(plaster, 1.5, [0.86, 0.78, 0.64], 0.6, 0.25) };
  const wainscot = surf(tiles, 5, [0.82, 0.84, 0.82], 0.3), wood = new THREE.MeshStandardNodeMaterial({ color: 0x4a2e1a, roughness: 0.45 }), card = new THREE.MeshStandardNodeMaterial({ color: 0x8a6a44, roughness: 0.85 });
  // boards on the back wall: a lit menu (restaurants), a green cross (pharmacies), posters (bars, arcades, repair shops),
  // pictures (hotels)
  const board = (w, h, draw) => { const c = document.createElement('canvas'); c.width = Math.round(w * 200); c.height = Math.round(h * 200); draw(c.getContext('2d'), c.width, c.height); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
  const FONT = '"Hiragino Sans", "PingFang SC", sans-serif';
  const menuTex = board(2.2, 0.7, (g, w, h) => { g.fillStyle = '#1b120c'; g.fillRect(0, 0, w, h); const items = ['ラーメン 780', '味噌 850', '餃子 400', 'チャーハン 650', '叉焼 900', 'ビール 500', '烏龍茶 300', '担々麺 880']; items.forEach((t, k) => { const x = 16 + (k % 4) * w / 4, y = 24 + Math.floor(k / 4) * h / 2; g.fillStyle = ['#c8281e', '#d9a21a', '#3a8a4a', '#2b6cb0'][k % 4]; g.fillRect(x, y, w / 4 - 28, h / 2 - 70); g.fillStyle = '#fff6e0'; g.font = `700 ${Math.round(h / 9)}px ${FONT}`; g.fillText(t, x, y + h / 2 - 38); }); });
  const crossTex = board(0.8, 0.8, (g, w, h) => { g.fillStyle = '#0a0a0a'; g.fillRect(0, 0, w, h); g.fillStyle = '#22ff66'; g.fillRect(w * 0.38, h * 0.1, w * 0.24, h * 0.8); g.fillRect(w * 0.1, h * 0.38, w * 0.8, h * 0.24); });
  const posterTex = seed => board(0.6, 0.85, (g, w, h) => { const r = rng(seed); g.fillStyle = `hsl(${Math.floor(r() * 360)},60%,35%)`; g.fillRect(0, 0, w, h); g.fillStyle = `hsl(${Math.floor(r() * 360)},70%,60%)`; g.beginPath(); g.arc(w / 2, h * 0.42, w * 0.3, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = `900 ${Math.round(h / 8)}px ${FONT}`; g.textAlign = 'center'; g.fillText(['LIVE', '夜市', '電脳', 'SALE', '未来'][Math.floor(r() * 5)], w / 2, h * 0.86); });
  const lit = (t, k = 1.6) => { const m = new THREE.MeshBasicNodeMaterial(); m.colorNode = texture(t).rgb.mul(k); return m; };
  const flat = t => { const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.5 }); m.colorNode = texture(t).rgb; return m; };
  const FLOORS = { 0: surf(paving, 2, [0.9, 0.9, 0.9], 0.3), 1: surf(alley, 2, [0.55, 0.45, 0.38], 0.5), 2: surf(paving, 2, [0.95, 0.95, 0.95], 0.3), 3: surf(alley, 2, [0.3, 0.3, 0.32], 0.4), 4: surf(kerb, 2, [0.6, 0.55, 0.5], 0.5), 5: surf(alley, 2, [0.35, 0.2, 0.18], 0.4), 6: surf(paving, 2, [0.7, 0.6, 0.5], 0.3) };
  const ceiling = new THREE.MeshStandardNodeMaterial({ color: 0x9a9a98, roughness: 0.9 });
  const tube = new THREE.MeshBasicNodeMaterial(); tube.colorNode = vec3(2.2, 2.3, 2.4);
  const warmBulb = new THREE.MeshBasicNodeMaterial(); warmBulb.colorNode = vec3(3.2, 2.1, 1.0);
  // screens for the electronics shops and arcades: changing colour blocks
  const scr = new THREE.MeshBasicNodeMaterial(); { const q = uv(), cell = floor(q.mul(vec2(3, 2))).add(floor(time.mul(0.7))); scr.colorNode = vec3(hash(cell.x.add(cell.y.mul(7))), hash(cell.x.mul(3.1).add(cell.y)), hash(cell.y.mul(5.3).add(cell.x.mul(1.7)))).mul(1.6).mul(step(0.06, fract(q.x.mul(3))).mul(step(0.06, fract(q.y.mul(2))))); }
  const byModel = new Map(), stock = [], stockCol = [];
  const quad = (w, h, mat) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  for (const p of panes) {
    const r = rng(p.seed), W = p.w + 0.3, H = p.h + 0.25, D = ROOM_D;
    const yaw = Math.atan2(p.n.x, p.n.z), room = new THREE.Group(); room.position.copy(p.c); room.rotation.y = yaw + Math.PI; group.add(room);
    // in the room's frame: +z goes into the building (away from the glass), +x to the right as seen from inside
    const wallM = WALLS[p.kind] ?? WALLS[0], floorM = FLOORS[p.kind] ?? FLOORS[0];
    const fl = quad(W, D, floorM); fl.rotation.x = -Math.PI / 2; fl.position.set(0, 0.002, D / 2); room.add(fl);
    const ce = quad(W, D, ceiling); ce.rotation.x = Math.PI / 2; ce.position.set(0, H, D / 2); room.add(ce);
    const bk = quad(W, H, wallM); bk.rotation.y = Math.PI; bk.position.set(0, H / 2, D); room.add(bk);
    for (const sx of [-1, 1]) { const sw = quad(D, H, wallM); sw.rotation.y = -sx * Math.PI / 2; sw.position.set(sx * W / 2, H / 2, D / 2); room.add(sw); }
    // tiles up to the hips in restaurants, stores and pharmacies
    if ([0, 1, 2].includes(p.kind)) { const b2 = quad(W, 1.1, wainscot); b2.rotation.y = Math.PI; b2.position.set(0, 0.55, D - 0.005); room.add(b2); for (const sx of [-1, 1]) { const sw = quad(D, 1.1, wainscot); sw.rotation.y = -sx * Math.PI / 2; sw.position.set(sx * (W / 2 - 0.005), 0.55, D / 2); room.add(sw); } }
    // what hangs on the back wall
    const onBack = (mesh, x, y) => { mesh.rotation.y = Math.PI; mesh.position.set(x, y, D - 0.012); room.add(mesh); };
    if (p.kind === 1) { onBack(quad(Math.min(2.2, W - 0.4), 0.7, lit(menuTex, 1.3)), 0, H - 0.55); }
    if (p.kind === 2) onBack(quad(0.7, 0.7, lit(crossTex, 2.2)), W * 0.25, H - 0.6);
    if ([3, 4, 5].includes(p.kind)) for (let k = 0; k < 3; k++) onBack(quad(0.6, 0.85, flat(posterTex(p.seed + k))), (k - 1) * 0.85, 1.6);
    if (p.kind === 6) for (const x of [-0.7, 0.7]) onBack(quad(0.8, 0.6, flat(posterTex(p.seed + x * 10))), x, 1.7);
    // a counter across the back for restaurants, with stools; stacked boxes in a corner of stores and repair shops
    if (p.kind === 1) { const c = new THREE.Mesh(new THREE.BoxGeometry(W * 0.7, 1.0, 0.55), wood); c.position.set(0, 0.5, D - 1.3); room.add(c); }
    if ([0, 4].includes(p.kind)) for (let k = 0; k < 4; k++) { const bx = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.38, 0.4), card); bx.position.set(-W / 2 + 0.35 + (k % 2) * 0.05, 0.19 + k * 0.38, D - 0.35); bx.rotation.y = (k % 3) * 0.15; room.add(bx); }
    // ceiling lights: tubes (stores, pharmacies, electronics) or warm pendants
    const tubes = [0, 2, 3, 4].includes(p.kind);
    for (const z of [1.1, 2.6, 4.1]) { const t = tubes ? quad(0.12, 1.2, tube) : new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), warmBulb); if (tubes) { t.rotation.x = Math.PI / 2; t.position.set(0, H - 0.01, z); } else t.position.set((r() - 0.5) * W * 0.5, H - 0.75, z); room.add(t); }
    const [lc, li] = LIGHT[p.kind] ?? LIGHT[0];
    for (const z of [1.4, 3.6]) { const l = new THREE.PointLight(lc, li, 6, 1.8); l.position.set(0, H - 0.3, z); room.add(l); lights.push(l); }
    // screens on the walls of electronics shops and arcades; a fridge wall of glass doors in stores
    if (p.kind === 3) for (const z of [1.2, 2.4, 3.6]) for (const y of [0.9, 1.7]) { const s = quad(0.9, 0.55, scr); s.rotation.y = -Math.PI / 2; s.position.set(W / 2 - 0.02, y, z); room.add(s); }
    if (p.kind === 0) { const f = quad(D * 0.8, 1.9, scr); f.material = new THREE.MeshBasicNodeMaterial(); f.material.colorNode = mix(vec3(0.7, 0.85, 1.0), vec3(0.15), step(fract(uv().x.mul(6)), 0.05)).mul(1.3); f.rotation.y = Math.PI / 2; f.position.set(-W / 2 + 0.02, 1.0, D * 0.55); room.add(f); }
    room.updateMatrixWorld(true);
    // the furniture: each model at its place (shares of the room), standing on the floor
    for (const [id, fx, fz, fy, s] of furnish(p.kind, r)) {
      const g = await loadModel(id); if (!g) continue;
      const local = new THREE.Matrix4().compose(new THREE.Vector3((fx - 0.5) * W, -g.box.min.y * s, fz * D), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), fy), new THREE.Vector3(s, s, s));
      (byModel.get(id) ?? byModel.set(id, []).get(id)).push(room.matrixWorld.clone().multiply(local));
      // stock on the shelves: rows of boxes and bottles
      if (id === 'Shelf_01') for (let lv = 0; lv < 5; lv++) for (let k = 0; k < 9; k++) {
        if (r() < 0.2) continue;
        const bw = 0.06 + r() * 0.06, bh = 0.1 + r() * 0.16, bx = (k - 4) * 0.105;
        const shelfY = 0.12 + lv * 0.4;   // Shelf_01: 2.08 m tall, five boards
        // along the shelf's boards (its x), in its own frame
        const M = new THREE.Matrix4().compose(new THREE.Vector3(bx, shelfY + bh / 2, 0), new THREE.Quaternion(), new THREE.Vector3(bw, bh, 0.16));
        stock.push(room.matrixWorld.clone().multiply(local).multiply(M));
        stockCol.push(new THREE.Color().setHSL(r(), 0.35 + r() * 0.45, 0.3 + r() * 0.35));
      }
    }
  }
  for (const [id, Ms] of byModel) group.add(await instances(id, Ms, { shadows: false }));
  if (stock.length) {
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardNodeMaterial({ roughness: 0.55 }), stock.length);
    stock.forEach((M, k) => { im.setMatrixAt(k, M); im.setColorAt(k, stockCol[k]); }); group.add(im);
  }
  return { group, lights, panes: panes.length };
}
