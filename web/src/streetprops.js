// More of the street: lit vending machines, a big LED screen high on a facade, red paper lanterns on strings across the
// alley and the street (they hang from cables the cable solver swings), a traffic light blinking amber at the crossing with
// its pedestrian signals, street signs, bollards, a food cart under the tarp with plastic stools, scooters along the kerb,
// and a construction hoarding with scaffolding and netting closing the empty lot on the east side.
import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { buildVending } from './vending.js';
import { buildLedScreen } from './ledscreen.js';
import { buildLanterns } from './lanterns.js';
import { fabric } from './fabric.js';
import { texture, uv, vec2, vec3, vec4, float, time, step, fract, sin, floor, hash, mix, smoothstep, positionWorld, abs, select } from 'three/tsl';

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const FONT = '"Hiragino Sans", "PingFang SC", "Helvetica Neue", sans-serif';
const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const std = (color, rough = 0.5, metal = 0) => new THREE.MeshStandardNodeMaterial({ color, roughness: rough, metalness: metal });
const glow = (node) => { const m = new THREE.MeshBasicNodeMaterial(); m.colorNode = node; return m; };

export function buildStreetProps(manifest, groundAt, cables, covers = null) {
  const plan = manifest.plan, group = new THREE.Group(), lights = [];
  const add = (geo, mat, x, y, z, ry = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; group.add(m); return m; };
  const metal = std(0x2a2c30, 0.35, 0.7), dark = std(0x0e0f12, 0.4, 0.4), concrete = std(0x8a8884, 0.8);

  // vending machines: built in vending.js
  const vending = buildVending(plan, groundAt);
  group.add(vending.group); lights.push(...vending.lights);

  // the big screen: built in ledscreen.js, hung off the tower it is on
  const S = plan.SCREEN, host = plan.TOWERS.find(t => S.z > t.z0 && S.z < t.z1 && Math.sign(t.x0 + t.x1) === Math.sign(S.x));
  const screen = buildLedScreen(S, { wallX: host ? (S.x < 0 ? host.x1 : host.x0) : S.x, metal, dark, lights });
  group.add(screen.group);

  // lanterns on their strings: built in lanterns.js, hanging from the cable solver's nodes
  const lanternSet = buildLanterns(plan, cables);
  group.add(lanternSet.group);
  const lanterns = lanternSet.positions;
  const lanternLights = lanterns.filter((_, k) => k % 3 === 1).map(() => { const l = new THREE.PointLight(0xff4a22, 4, 6, 1.8); lights.push(l); return l; });

  // the traffic light: a pole, three lamps facing the traffic (the amber one blinking, as at night), and pedestrian signals
  const blink = step(0.5, fract(time.mul(0.9)));
  plan.TRAFFIC.forEach(tl => {
    const y = groundAt(tl.x, tl.z);
    add(new THREE.CylinderGeometry(0.07, 0.08, 4.2, 10), metal, tl.x, y + 2.1, tl.z);
    const head = add(new THREE.BoxGeometry(0.34, 0.95, 0.3), dark, tl.x, y + 3.8, tl.z + tl.facing * 0.2);
    [[0.3, vec3(0.06, 0.01, 0.01)], [0, vec3(3.6, 1.8, 0.2).mul(blink)], [-0.3, vec3(0.01, 0.05, 0.03)]].forEach(([dy, col]) => {
      const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.11, 18), glow(col)); lamp.position.set(0, dy, tl.facing * 0.16); if (tl.facing < 0) lamp.rotation.y = Math.PI; head.add(lamp);
    });
    const ped = add(new THREE.BoxGeometry(0.3, 0.55, 0.22), dark, tl.x, y + 2.5, tl.z);
    const fig = canvasTex(64, 128, (g) => { g.fillStyle = '#000'; g.fillRect(0, 0, 64, 128); g.fillStyle = '#ff2a1a'; g.beginPath(); g.arc(32, 26, 10, 0, 7); g.fill(); g.fillRect(24, 40, 16, 40); g.fillRect(24, 80, 6, 34); g.fillRect(34, 80, 6, 34); g.fillRect(16, 42, 6, 30); g.fillRect(42, 42, 6, 30); });
    for (const side of [-1, 1]) { const f = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.44), glow(texture(fig).rgb.mul(2.2))); f.rotation.y = side * Math.PI / 2; f.position.set(side * 0.155, 0, 0); ped.add(f); }
    const l = new THREE.PointLight(0xffb030, 3, 7, 1.8); l.position.set(tl.x, y + 3.8, tl.z + tl.facing * 0.6); l.blink = true; lights.push(l);
  });

  // street signs on posts
  const signTex = { noparking: canvasTex(128, 128, g => { g.fillStyle = '#1d4fb0'; g.beginPath(); g.arc(64, 64, 60, 0, 7); g.fill(); g.strokeStyle = '#d0141a'; g.lineWidth = 14; g.beginPath(); g.arc(64, 64, 54, 0, 7); g.stroke(); g.beginPath(); g.moveTo(26, 26); g.lineTo(102, 102); g.stroke(); }),
    oneway: canvasTex(128, 64, g => { g.fillStyle = '#1d4fb0'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(10, 26); g.lineTo(84, 26); g.lineTo(84, 12); g.lineTo(118, 32); g.lineTo(84, 52); g.lineTo(84, 38); g.lineTo(10, 38); g.fill(); }),
    slow: canvasTex(128, 128, g => { g.fillStyle = '#d0141a'; g.beginPath(); g.moveTo(64, 120); g.lineTo(6, 12); g.lineTo(122, 12); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(64, 100); g.lineTo(26, 26); g.lineTo(102, 26); g.fill(); g.fillStyle = '#1d4fb0'; g.font = `900 30px ${FONT}`; g.textAlign = 'center'; g.fillText('徐行', 64, 58); }) };
  plan.SIGNPOSTS.forEach(sp => {
    const y = groundAt(sp.x, sp.z); add(new THREE.CylinderGeometry(0.035, 0.035, 2.6, 8), metal, sp.x, y + 1.3, sp.z);
    const t = signTex[sp.kind], w = sp.kind === 'oneway' ? 0.7 : 0.6, h = sp.kind === 'oneway' ? 0.35 : 0.6;
    const face = new THREE.MeshStandardNodeMaterial({ roughness: 0.3, side: THREE.DoubleSide }); face.colorNode = texture(t).rgb; face.emissiveNode = texture(t).rgb.mul(0.08);
    add(new THREE.PlaneGeometry(w, h), face, sp.x, y + 2.35, sp.z + 0.04);
  });
  // bollards along the kerb by the crossing: cast steel painted white, a domed cap, two red reflective bands, grime and
  // scuffs low down where boots and kerbside water reach
  {
    const bm = new THREE.MeshStandardNodeMaterial({ roughness: 0.35, metalness: 0.3 }), h = positionWorld.y, n = hash(floor(positionWorld.x.mul(40)).add(floor(h.mul(40)).mul(7.1)));
    const bandY = fract(h.mul(1).add(0.5));
    bm.colorNode = vec3(0.82, 0.8, 0.76).mul(float(1).sub(n.mul(0.12)));
    const body = new THREE.CylinderGeometry(0.075, 0.085, 0.8, 20), cap = new THREE.SphereGeometry(0.075, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), band = new THREE.CylinderGeometry(0.0775, 0.08, 0.06, 20, 1, true);
    const bandM = new THREE.MeshStandardNodeMaterial({ color: 0xb8141a, roughness: 0.15, metalness: 0.6, emissive: 0x220000 });
    const grime = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, roughness: 0.5 }); grime.colorNode = vec3(0.12, 0.1, 0.08); grime.opacityNode = float(0.55);
    plan.BOLLARDS.forEach(b => {
      const y = groundAt(b.x, b.z);
      add(body, bm, b.x, y + 0.4, b.z); add(cap, bm, b.x, y + 0.8, b.z);
      for (const yy of [0.58, 0.68]) add(band, bandM, b.x, y + yy, b.z);
      add(new THREE.CylinderGeometry(0.0865, 0.0875, 0.18, 20, 1, true), grime, b.x, y + 0.09, b.z);
    });
    void bandY;
  }

  // the food cart under the tarp: counter, wheels, a big pot, a lit menu board, a bulb; plastic stools by the kerb
  {
    const C = plan.CART, y = groundAt(C.x, C.z);
    // (the cart itself, its gas bottle and the chairs are scanned models: models.js streetModels)
    const menu = canvasTex(256, 128, g => { g.fillStyle = '#2a1a10'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#ffe9b0'; g.font = `800 34px ${FONT}`; g.fillText('おでん', 16, 44); g.font = `600 20px ${FONT}`; ['大根 120', '玉子 100', '昆布 90'].forEach((t, k) => g.fillText(t, 20 + (k % 2) * 120, 78 + Math.floor(k / 2) * 30)); });
    const mm = new THREE.MeshStandardNodeMaterial({ roughness: 0.6 }); mm.colorNode = texture(menu).rgb.mul(0.4); mm.emissiveNode = texture(menu).rgb.mul(0.9);
    const board = add(new THREE.PlaneGeometry(0.7, 0.35), mm, C.x + 0.5, y + 1.55, C.z + 0.3, Math.PI / 2);
    void board;
    const bulb = add(new THREE.SphereGeometry(0.05, 10, 8), glow(vec3(6, 4.2, 2.2)), C.x, y + 2.15, C.z);
    void bulb;
    const l = new THREE.PointLight(0xffb060, 7, 6, 1.8); l.position.set(C.x + 0.2, y + 2.05, C.z); lights.push(l);
  }

  // scooters along the kerb, under rain covers (draped by Daedala's cloth solver over the scooter's parts: covers pack),
  // only their wheels and a glint of the exhaust showing
  const tyreGeo = new THREE.TorusGeometry(0.17, 0.055, 14, 32), rimGeo = new THREE.CylinderGeometry(0.115, 0.115, 0.08, 24), hubGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.12, 12);
  const tyre = std(0x0b0b0b, 0.55), rim = std(0x55585c, 0.3, 0.8), exhaust = std(0x5a5650, 0.3, 0.9);
  const coverCols = [0x8d9096, 0x1c2a4a, 0x141416, 0x5c1a1c];
  const scooters = [];   // (each one's group, for the surge to move)
  plan.SCOOTERS.forEach((sc, k) => {
    const y = groundAt(sc.x, sc.z), s = new THREE.Group(); s.position.set(sc.x, y, sc.z); s.rotation.y = sc.yaw; group.add(s);
    s.name = `scooter_${k}`; scooters.push({ ...sc, group: s });
    for (const dz of [-0.6, 0.62]) {
      const t = new THREE.Mesh(tyreGeo, tyre); t.position.set(0, 0.225, dz); t.rotation.y = Math.PI / 2; t.castShadow = true; s.add(t);
      const r = new THREE.Mesh(rimGeo, rim); r.position.set(0, 0.225, dz); r.rotation.z = Math.PI / 2; s.add(r);
      const h = new THREE.Mesh(hubGeo, metal); h.position.set(0, 0.225, dz); h.rotation.z = Math.PI / 2; s.add(h);
    }
    const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.035, 0.5, 12), exhaust); ex.position.set(0.17, 0.3, -0.5); ex.rotation.x = Math.PI / 2 + 0.15; s.add(ex);
    const cp = covers?.[k % 2];
    if (cp) {
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(cp.position, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(cp.normal, 3)); geo.setIndex(new THREE.BufferAttribute(cp.index, 1));
      // the weave's coordinates in metres: along the scooter, and up and over it
      const uvm = new Float32Array(cp.position.length / 3 * 2);
      for (let i = 0; i < uvm.length / 2; i++) { const x = cp.position[i * 3], y = cp.position[i * 3 + 1], z = cp.position[i * 3 + 2]; uvm[i * 2] = z; uvm[i * 2 + 1] = y + Math.abs(x); }
      geo.setAttribute('uvm', new THREE.BufferAttribute(uvm, 2)); geo.setAttribute('uv', new THREE.BufferAttribute(uvm.slice(), 2));
      // nylon in the rain: matte weave, beads of water standing on it
      const col = new THREE.Color(coverCols[k % coverCols.length]), m = fabric('nylon', { color: [col.r, col.g, col.b] });
      const c = new THREE.Mesh(geo, m); c.castShadow = c.receiveShadow = true; if (k % 3 === 2) c.scale.x = -1; s.add(c);
    }
  });

  // the hoarding: printed panels on the pavement's edge, warning lamps on top, scaffolding and green netting behind
  {
    const Hd = plan.HOARDING, len = Hd.z1 - Hd.z0, zc = (Hd.z0 + Hd.z1) / 2, y = groundAt(Hd.x, zc);
    const art = canvasTex(2048, 512, (g, w, h) => {
      g.fillStyle = '#f1f1ee'; g.fillRect(0, 0, w, h); g.fillStyle = '#1d4fa8'; g.fillRect(0, 0, w, 120); g.fillRect(0, h - 70, w, 70);
      for (let x = -40; x < w; x += 80) { g.fillStyle = '#e8c21a'; g.beginPath(); g.moveTo(x, h - 70); g.lineTo(x + 40, h - 70); g.lineTo(x + 80, h); g.lineTo(x + 40, h); g.fill(); }
      g.fillStyle = '#fff'; g.font = `800 70px ${FONT}`; g.fillText('未来建設  MIRAI CONSTRUCTION', 60, 84);
      g.fillStyle = '#1d4fa8'; g.font = `900 120px ${FONT}`; g.fillText('安全第一', 120, 290); g.fillStyle = '#d0141a'; g.fillText('工事中', 1250, 290);
      g.fillStyle = '#333'; g.font = `500 40px ${FONT}`; g.fillText('ご迷惑をおかけします  ·  PLEASE EXCUSE THE NOISE', 120, 380);
      for (let k = 0; k < 7; k++) { g.fillStyle = '#00000022'; g.fillRect(k * w / 7, 0, 4, h); }
      // weathered: rain streaks running down from the top edge, grime splashed up from the pavement, a torn poster or two
      const rr = rng(77);
      for (let k = 0; k < 140; k++) { const x = rr() * w, len = 60 + rr() * 380, gr = g.createLinearGradient(0, 0, 0, len); gr.addColorStop(0, 'rgba(40,34,28,0.35)'); gr.addColorStop(1, 'rgba(40,34,28,0)'); g.fillStyle = gr; g.fillRect(x, 0, 2 + rr() * 6, len); }
      const gs = g.createLinearGradient(0, h - 160, 0, h); gs.addColorStop(0, 'rgba(30,26,20,0)'); gs.addColorStop(1, 'rgba(30,26,20,0.55)'); g.fillStyle = gs; g.fillRect(0, h - 160, w, 160);
      for (let k = 0; k < 4; k++) { const x = 300 + rr() * (w - 600), y = 140 + rr() * 120; g.fillStyle = ['#c8281e', '#1a1a1a', '#e8c21a', '#2bb0c8'][k]; g.fillRect(x, y, 150, 210); g.fillStyle = '#f1f1ee'; g.beginPath(); g.moveTo(x + 150, y + 210); g.lineTo(x + 150, y + 120 + rr() * 60); g.lineTo(x + 70 + rr() * 50, y + 210); g.fill(); g.fillStyle = '#fff'; g.font = `800 34px ${FONT}`; g.fillText(['LIVE', '夜市', 'SALE', '募集'][k], x + 16, y + 60); }
    });
    const pm = new THREE.MeshStandardNodeMaterial({ roughness: 0.35, metalness: 0.15 }); pm.colorNode = texture(art).rgb.mul(0.5);
    const panel = add(new THREE.PlaneGeometry(len, Hd.h), pm, Hd.x, y + Hd.h / 2, zc, -Math.PI / 2);
    void panel;
    add(new THREE.BoxGeometry(0.06, Hd.h, len), std(0x606468, 0.5, 0.5), Hd.x + 0.04, y + Hd.h / 2, zc);
    for (let k = 0; k < 5; k++) { const z = Hd.z0 + 0.6 + k * (len - 1.2) / 4; add(new THREE.SphereGeometry(0.07, 10, 8), glow(vec3(3.5, 1.6, 0.1).mul(step(0.5, fract(time.mul(0.8).add(k * 0.37))))), Hd.x, y + Hd.h + 0.08, z); }
    const tube = new THREE.CylinderGeometry(0.03, 0.03, 1, 6);
    for (let k = 0; k <= 6; k++) for (const xo of [0.7, 1.9]) { const m = add(tube, metal, Hd.x + xo, y + 4.5, Hd.z0 + k * len / 6); m.scale.y = 9; }
    for (let lv = 1; lv <= 4; lv++) for (const xo of [0.7, 1.9]) { const m = add(tube, metal, Hd.x + xo, y + lv * 2.0, zc); m.scale.y = len; m.rotation.x = Math.PI / 2; }
    const net = new THREE.MeshStandardNodeMaterial({ transparent: true, side: THREE.DoubleSide, roughness: 0.8, depthWrite: false });
    const q = uv(); net.colorNode = vec3(0.05, 0.28, 0.12); net.opacityNode = step(0.4, fract(q.x.mul(len * 12))).max(step(0.4, fract(q.y.mul(80)))).mul(0.55).add(0.25);
    add(new THREE.PlaneGeometry(len, 6.2), net, Hd.x + 0.6, y + Hd.h + 3.1 + 0.2, zc, -Math.PI / 2);
  }

  return {
    group, lights, scooters,
    step(t) {
      vending.step(t); screen.step(t);
      // lanterns hang under their string's nodes; a light for every third
      if (cables) lanternSet.step(t);
      lanternLights.forEach((l, k) => l.position.copy(lanterns[k * 3 + 1]));
      for (const l of lights) if (l.blink) l.intensity = (t * 0.9) % 1 > 0.5 ? 3 : 0;
    },
  };
}
