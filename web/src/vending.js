// Vending machines, each one built like the real thing: a painted steel body, and in its front a lit cavity behind glass
// with three shelves of drinks (cans and plastic bottles, real geometry, each with its label), a price tag under each
// (blue for cold, red for hot) and its button (lit; some say sold out); beside it the money panel (price display, coin
// slot, note slot, card reader, return lever); below, the maker's graphic panel and the take-out flap; the maker's
// graphics down the sides; recycling bins beside some. Each casts its cold light on the wet pavement; one has a tube
// that is dying. The drinks and makers are invented.
import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { texture, uv, vec2, vec3, float, attribute, mix, step, smoothstep, time, hash, floor, sin, fract } from 'three/tsl';

const FONT = '"Hiragino Sans", "PingFang SC", "Helvetica Neue", sans-serif';
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

// the drinks: name, label colour, accent, text colour, kind (0 can, 1 bottle), liquid colour, hot
const DRINKS = [
  ['KUMO SODA', '#1fa3e0', '#ffffff', '#ffffff', 0, '#d9f2ff', 0], ['朝霧茶', '#2e7d32', '#e8f5e9', '#ffffff', 1, '#a8c66c', 0],
  ['NEON COLA', '#c62828', '#ffeb3b', '#ffffff', 0, '#3b1a0e', 0], ['雨上がり', '#e0f7fa', '#0288d1', '#01579b', 1, '#eefaff', 0],
  ['VOLT', '#212121', '#c6ff00', '#c6ff00', 0, '#e6ff8a', 0], ['ミルクティー', '#f3e5d0', '#8d6e63', '#5d4037', 1, '#d7b98e', 1],
  ['BLACK DRIP', '#3e2723', '#d7a86e', '#ffe0b2', 0, '#2b1b10', 1], ['MOMO', '#f8bbd0', '#ec407a', '#ad1457', 0, '#ffd1dc', 0],
  ['ほうじ茶', '#6d4c41', '#ffcc80', '#fff3e0', 1, '#9c6b3e', 1], ['YUZU', '#ffeb3b', '#f57f17', '#e65100', 0, '#fff59d', 0],
  ['SPORTS ION', '#e3f2fd', '#1565c0', '#0d47a1', 1, '#e9f4ff', 0], ['コーンスープ', '#fbc02d', '#c62828', '#b71c1c', 0, '#f6c445', 1],
  ['MATCHA', '#33691e', '#dcedc8', '#ffffff', 1, '#7cb342', 0], ['GRAPE', '#6a1b9a', '#e1bee7', '#ffffff', 0, '#5e2a7e', 0],
  ['WATER', '#ffffff', '#29b6f6', '#0277bd', 1, '#f4fbff', 0], ['CAFÉ AU LAIT', '#bcaaa4', '#4e342e', '#3e2723', 0, '#c8a27a', 1],
];
const COLS = 4, ROWS = 4;   // the label atlas: one cell per drink

function labelAtlas() {
  return canvasTex(1024, 1024, (g, w, h) => {
    const cw = w / COLS, ch = h / ROWS;
    DRINKS.forEach(([name, bg, acc, fg, kind], k) => {
      const x = (k % COLS) * cw, y = Math.floor(k / COLS) * ch;
      g.fillStyle = bg; g.fillRect(x, y, cw, ch);
      g.fillStyle = acc; g.globalAlpha = 0.85;
      if (k % 3 === 0) { for (let s = 0; s < 3; s++) g.fillRect(x, y + ch * (0.18 + s * 0.24), cw, ch * 0.06); }
      else if (k % 3 === 1) { g.beginPath(); g.arc(x + cw * 0.5, y + ch * 0.62, ch * 0.28, 0, Math.PI * 2); g.fill(); }
      else { g.beginPath(); g.moveTo(x, y + ch); g.lineTo(x + cw, y + ch * 0.45); g.lineTo(x + cw, y + ch); g.fill(); }
      g.globalAlpha = 1; g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
      // the name runs round the can twice, so it reads from any side
      const size = name.length > 6 ? 30 : 40;
      g.font = `900 ${size}px ${FONT}`;
      for (const cx of [0.25, 0.75]) g.fillText(name, x + cw * cx, y + ch * 0.42, cw * 0.46);
    });
  });
}

// a plastic bottle's profile (radius, height in metres), a can's
const BOTTLE = [[0.0, 0], [0.03, 0.002], [0.033, 0.012], [0.033, 0.13], [0.031, 0.145], [0.02, 0.17], [0.014, 0.182], [0.014, 0.19], [0.016, 0.19], [0.016, 0.205], [0.0, 0.206]];

export function buildVending(plan, groundAt) {
  const group = new THREE.Group(), lights = [], flickers = []; group.name = 'vending';
  const atlas = labelAtlas();
  const metal = new THREE.MeshStandardNodeMaterial({ color: 0x9a9da2, roughness: 0.35, metalness: 0.85 });
  const dark = new THREE.MeshStandardNodeMaterial({ color: 0x0c0d0f, roughness: 0.45, metalness: 0.3 });
  const white = new THREE.MeshStandardNodeMaterial({ color: 0xf2f4f5, roughness: 0.5 });

  // the drinks' materials: label from the atlas cell (attribute lab), lit by the machine's own tubes
  const lab = attribute('lab', 'float'), cellUV = (u, v) => vec2(u.add(lab.mod(COLS)).div(COLS), float(1).sub(v.add(floor(lab.div(COLS))).div(ROWS)));
  const canSide = new THREE.MeshStandardNodeMaterial({ roughness: 0.25, metalness: 0.55 });
  { const q = uv(), c = texture(atlas, cellUV(fract(q.x), q.y.mul(0.92).add(0.04))).rgb; canSide.colorNode = c; canSide.emissiveNode = c.mul(0.16); }
  const canEnd = new THREE.MeshStandardNodeMaterial({ color: 0xc8ccd0, roughness: 0.3, metalness: 0.9 });
  const bottle = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.08, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05 });
  {
    const q = uv(), band = step(0.32, q.y).mul(step(q.y, 0.62)), cap = step(0.9, q.y);
    const c = texture(atlas, cellUV(fract(q.x), q.y.sub(0.32).div(0.3))).rgb, liquid = attribute('liq', 'vec3');
    bottle.colorNode = mix(mix(liquid.mul(0.75), c, band), vec3(0.92), cap);
    bottle.emissiveNode = mix(liquid.mul(0.22), c.mul(0.16), band);
  }
  const canGeo = new THREE.CylinderGeometry(0.033, 0.033, 0.122, 20, 1).translate(0, 0.061, 0);
  const bottleGeo = new THREE.LatheGeometry(BOTTLE.map(([r, y]) => new THREE.Vector2(r, y)), 20);

  plan.VENDING.forEach((v, k) => {
    const r = rng(101 + k * 17), y0 = groundAt(v.x, v.z), ry = v.axis === 'x' ? (v.facing > 0 ? Math.PI / 2 : -Math.PI / 2) : (v.facing > 0 ? 0 : Math.PI);
    const m = new THREE.Group(); m.position.set(v.x, y0, v.z); m.rotation.y = ry; group.add(m);
    const put = (geo, mat, x, y, z, cast = true) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; m.add(o); return o; };
    const W = 1.0, H = 1.83, D = 0.72, F = D / 2, maker = ['KUMO', 'ASAGIRI', 'NEON'][k % 3];
    const bodyCol = [0xb3191f, 0x1b4ea3, 0xe8e8e6][k % 3];
    const paint = new THREE.MeshPhysicalNodeMaterial({ color: bodyCol, roughness: 0.35, metalness: 0.15, clearcoat: 0.9, clearcoatRoughness: 0.12 });
    // the body behind the cavity, and the front skin round it
    put(new RoundedBoxGeometry(W, H, D - 0.16, 3, 0.03), paint, 0, H / 2, -0.08);
    const cav = { x0: -0.44, x1: 0.3, y0: 0.86, y1: 1.7, z0: F - 0.16 };
    const skin = (x0, x1, yA, yB) => put(new THREE.BoxGeometry(x1 - x0, yB - yA, 0.16), paint, (x0 + x1) / 2, (yA + yB) / 2, F - 0.08);
    skin(-W / 2, W / 2, cav.y1, H); skin(-W / 2, W / 2, 0, cav.y0); skin(-W / 2, cav.x0, cav.y0, cav.y1); skin(cav.x1, W / 2, cav.y0, cav.y1);
    // the cavity: a backlit panel, white walls, a tube along the top, a shelf with its lip under each row
    const cw = cav.x1 - cav.x0, chh = cav.y1 - cav.y0, back = new THREE.MeshBasicNodeMaterial();
    const dying = k === 2, flick = dying ? step(0.12, hash(floor(time.mul(9)))).mul(step(0.3, fract(time.mul(0.23)))).max(step(fract(time.mul(0.23)), 0.3)) : float(1);
    back.colorNode = mix(vec3(0.85, 0.92, 1.0), vec3(1.0), uv().y).mul(0.62).mul(flick.mul(0.75).add(0.25));
    put(new THREE.PlaneGeometry(cw, chh), back, (cav.x0 + cav.x1) / 2, (cav.y0 + cav.y1) / 2, cav.z0 + 0.005, false);
    for (const sx of [cav.x0, cav.x1]) { const s = put(new THREE.PlaneGeometry(0.16, chh), white, sx, (cav.y0 + cav.y1) / 2, F - 0.08, false); s.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2; }
    const tube = new THREE.MeshBasicNodeMaterial(); tube.colorNode = vec3(2.0, 2.15, 2.3).mul(flick);
    put(new THREE.BoxGeometry(cw - 0.02, 0.018, 0.02), tube, (cav.x0 + cav.x1) / 2, cav.y1 - 0.02, F - 0.03, false);
    // three rows of eight drinks
    const PER = 8, rowY = [0.9, 1.165, 1.43], slots = [];
    for (const [ri, sy] of rowY.entries()) {
      put(new THREE.BoxGeometry(cw, 0.012, 0.14), white, (cav.x0 + cav.x1) / 2, sy, F - 0.09, false);
      for (let i = 0; i < PER; i++) slots.push({ x: cav.x0 + (i + 0.5) * cw / PER, y: sy + 0.04, row: ri, d: Math.floor(r() * DRINKS.length) });
    }
    // the price lips: blue tags for cold, red for hot, the price; buttons under them, some sold out
    const lips = canvasTex(1024, 192, (g, w, h) => {
      g.fillStyle = '#1b1d21'; g.fillRect(0, 0, w, h);
      slots.forEach((s, i) => {
        const col = i % PER, row = s.row, x = col * w / PER, yy = row * h / 3, hot = DRINKS[s.d][6], cell = w / PER;
        g.fillStyle = hot ? '#d32f2f' : '#1565c0'; g.fillRect(x + 6, yy + 6, cell - 12, h / 3 * 0.42);
        g.fillStyle = '#fff'; g.font = `700 ${h / 3 * 0.3}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(hot ? 'あったか〜い' : 'つめた〜い', x + cell / 2, yy + 6 + h / 3 * 0.21, cell - 16);
        g.fillStyle = '#f5f5f5'; g.font = `800 ${h / 3 * 0.34}px ${FONT}`; g.fillText(`¥${[110, 130, 140, 160, 180][(s.d + col) % 5]}`, x + cell / 2, yy + h / 3 * 0.74);
      });
    });
    for (const [ri, sy] of rowY.entries()) {
      const lipM = new THREE.MeshStandardNodeMaterial({ roughness: 0.4 }), q = uv(), t = texture(lips, vec2(q.x, q.y.add(2 - ri).div(3)));
      lipM.colorNode = t.rgb; lipM.emissiveNode = t.rgb.mul(0.3);
      put(new THREE.PlaneGeometry(cw, 0.05), lipM, (cav.x0 + cav.x1) / 2, sy - 0.03, F - 0.018, false);
    }
    const btnCol = new Float32Array(slots.length * 3), btnM = new THREE.MeshBasicNodeMaterial(); btnM.colorNode = attribute('bc', 'vec3');
    const btnGeo = new RoundedBoxGeometry(0.05, 0.016, 0.012, 2, 0.004); btnGeo.setAttribute('bc', new THREE.InstancedBufferAttribute(btnCol, 3));
    const buttons = new THREE.InstancedMesh(btnGeo, btnM, slots.length), M = new THREE.Matrix4();
    slots.forEach((s, i) => { buttons.setMatrixAt(i, M.makeTranslation(s.x, s.y - 0.1, F - 0.012)); btnCol.set(r() < 0.12 ? [2.6, 0.12, 0.08] : [0.25, 0.8, 2.4], i * 3); });
    m.add(buttons);
    // the drinks themselves, a little apart from the glass
    const cans = slots.filter(s => DRINKS[s.d][4] === 0), bots = slots.filter(s => DRINKS[s.d][4] === 1);
    const inst = (geo, mats, list, extra) => {
      const g2 = geo.clone(), labA = new Float32Array(list.length), liqA = new Float32Array(list.length * 3);
      list.forEach((s, i) => { labA[i] = s.d; liqA.set(new THREE.Color(DRINKS[s.d][5]).toArray(), i * 3); });
      g2.setAttribute('lab', new THREE.InstancedBufferAttribute(labA, 1)); g2.setAttribute('liq', new THREE.InstancedBufferAttribute(liqA, 3));
      const im = new THREE.InstancedMesh(g2, mats, list.length);
      list.forEach((s, i) => im.setMatrixAt(i, M.compose(new THREE.Vector3(s.x, s.y - 0.034, F - 0.07), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2 + (r() - 0.5) * 0.3), new THREE.Vector3(1, extra, 1))));
      m.add(im);
    };
    if (cans.length) inst(canGeo, [canSide, canEnd, canEnd], cans, 1);
    if (bots.length) inst(bottleGeo, bottle, bots, 1.05);
    // the glass, with the street in it
    const glass = new THREE.MeshPhysicalNodeMaterial({ color: 0x0a0c10, transparent: true, opacity: 0.16, roughness: 0.03, metalness: 0, clearcoat: 1, depthWrite: false });
    put(new THREE.PlaneGeometry(cw, chh), glass, (cav.x0 + cav.x1) / 2, (cav.y0 + cav.y1) / 2, F - 0.004, false);
    // the money panel: price display, coin slot, note slot, card reader, return lever
    const panel = canvasTex(160, 640, (g, w, h) => {
      const grad = g.createLinearGradient(0, 0, w, 0); grad.addColorStop(0, '#8d9095'); grad.addColorStop(0.5, '#c7cacf'); grad.addColorStop(1, '#8a8d92');
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
      for (let yy = 0; yy < h; yy += 2) { g.fillStyle = `rgba(255,255,255,${(yy * 7919 % 13) / 260})`; g.fillRect(0, yy, w, 1); }
      g.fillStyle = '#120202'; g.fillRect(18, 24, w - 36, 52); g.fillStyle = '#ff2a1a'; g.font = '700 40px "Menlo", monospace'; g.textAlign = 'right'; g.fillText('0', w - 30, 64);
      g.fillStyle = '#222'; g.beginPath(); g.roundRect(30, 110, w - 60, 70, 10); g.fill(); g.fillStyle = '#000'; g.fillRect(w / 2 - 4, 122, 8, 46);
      g.fillStyle = '#333'; g.font = `600 18px ${FONT}`; g.textAlign = 'center'; g.fillText('硬貨', w / 2, 200);
      g.fillStyle = '#1a1a1a'; g.fillRect(16, 230, w - 32, 60); g.fillStyle = '#000'; g.fillRect(26, 254, w - 52, 10); g.fillStyle = '#39ff6a'; g.fillRect(26, 238, w - 52, 4);
      g.fillStyle = '#333'; g.fillText('千円札', w / 2, 312);
      g.fillStyle = '#10161f'; g.beginPath(); g.arc(w / 2, 400, 44, 0, Math.PI * 2); g.fill(); g.strokeStyle = '#38b6ff'; g.lineWidth = 5; g.beginPath(); g.arc(w / 2, 400, 36, 0, Math.PI * 2); g.stroke();
      g.fillStyle = '#38b6ff'; g.font = `800 26px ${FONT}`; g.fillText('IC', w / 2, 410);
      g.fillStyle = '#5b5e63'; g.fillRect(40, 490, w - 80, 26); g.fillStyle = '#222'; g.fillText('返却', w / 2, 548);
    });
    const pM = new THREE.MeshStandardNodeMaterial({ roughness: 0.32, metalness: 0.75 }), pt = texture(panel, uv());
    pM.colorNode = pt.rgb; pM.emissiveNode = pt.rgb.mul(step(0.55, pt.r.sub(pt.g).abs().add(pt.b.sub(pt.r).abs()))).mul(1.6);
    put(new THREE.PlaneGeometry(0.16, 0.64), pM, (cav.x1 + W / 2) / 2, 1.27, F + 0.002, false);
    put(new THREE.BoxGeometry(0.05, 0.02, 0.03), metal, (cav.x1 + W / 2) / 2, 0.96, F + 0.015);
    // the maker's graphic panel below, its header band above, the flap
    const graphic = canvasTex(512, 256, (g, w, h) => {
      const c = ['#b3191f', '#1b4ea3', '#e8e8e6'][k % 3], c2 = ['#ffcc00', '#5ee0ff', '#e53935'][k % 3];
      g.fillStyle = c; g.fillRect(0, 0, w, h);
      g.fillStyle = c2; g.globalAlpha = 0.9; for (let s = 0; s < 6; s++) { g.beginPath(); g.ellipse(w * (0.15 + s * 0.15), h * (0.7 - (s % 2) * 0.2), 26 + s * 4, 26 + s * 4, 0, 0, Math.PI * 2); g.fill(); }
      g.globalAlpha = 1; g.fillStyle = k % 3 === 2 ? '#c62828' : '#fff'; g.font = `900 92px ${FONT}`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(maker, 24, h * 0.36);
      g.font = `700 30px ${FONT}`; g.fillText(['冷たいドリンク', 'いつでも、どこでも', 'HOT & COLD'][k % 3], 28, h * 0.72);
    });
    const gM = new THREE.MeshStandardNodeMaterial({ roughness: 0.25 }), gt = texture(graphic, uv()); gM.colorNode = gt.rgb; gM.emissiveNode = gt.rgb.mul(0.18);
    put(new THREE.PlaneGeometry(W - 0.06, 0.46), gM, 0, 0.58, F + 0.002, false);
    const header = canvasTex(512, 64, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = ['#b3191f', '#1b4ea3', '#c62828'][k % 3]; g.font = `900 44px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(`${maker} ◆ DRINKS`, w / 2, h / 2 + 2); });
    const hM = new THREE.MeshBasicNodeMaterial(); hM.colorNode = texture(header, uv()).rgb.mul(1.4).mul(flick.mul(0.6).add(0.4));
    put(new THREE.PlaneGeometry(W - 0.08, 0.1), hM, 0, cav.y1 + 0.065, F + 0.002, false);
    put(new THREE.BoxGeometry(0.66, 0.24, 0.1), dark, -0.06, 0.2, F - 0.04);
    const flapT = canvasTex(256, 96, (g, w, h) => { g.fillStyle = '#16171a'; g.fillRect(0, 0, w, h); g.fillStyle = '#d0d0d0'; g.font = `700 34px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('取出口 PUSH', w / 2, h / 2); });
    const fM = new THREE.MeshStandardNodeMaterial({ roughness: 0.55 }); fM.colorNode = texture(flapT, uv()).rgb;
    const flap = put(new THREE.PlaneGeometry(0.6, 0.2), fM, -0.06, 0.2, F + 0.012, false); flap.rotation.x = -0.12;
    // the maker's graphics down both sides
    const side = canvasTex(256, 512, (g, w, h) => { g.fillStyle = ['#b3191f', '#1b4ea3', '#e8e8e6'][k % 3]; g.fillRect(0, 0, w, h); g.save(); g.translate(w * 0.62, h * 0.95); g.rotate(-Math.PI / 2); g.fillStyle = k % 3 === 2 ? '#c62828' : '#ffffff'; g.font = `900 120px ${FONT}`; g.fillText(maker, 0, 0); g.restore(); g.fillStyle = ['#ffcc00', '#5ee0ff', '#1b4ea3'][k % 3]; g.fillRect(0, h * 0.04, w, 14); g.fillRect(0, h * 0.08, w, 6); });
    const sM = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.35, clearcoat: 0.8 }); sM.colorNode = texture(side, uv()).rgb;
    for (const sx of [-1, 1]) { const s = put(new THREE.PlaneGeometry(D - 0.1, H - 0.2), sM, sx * (W / 2 + 0.002), H / 2, 0, false); s.rotation.y = sx * Math.PI / 2; }
    // recycling bins beside the first and last
    if (k !== 1) for (const [bi, label, col] of [[0, 'かん・びん', 0x1e5fb4], [1, 'ペットボトル', 0x2e8b57]]) {
      const bx = (W / 2 + 0.24 + bi * 0.4) * (k === 0 ? 1 : -1), bin = new THREE.MeshStandardNodeMaterial({ color: col, roughness: 0.5 });
      put(new RoundedBoxGeometry(0.34, 0.72, 0.34, 2, 0.03), bin, bx, 0.36, 0.02);
      const lid = put(new THREE.CylinderGeometry(0.15, 0.17, 0.05, 24), dark, bx, 0.745, 0.02); lid.scale.set(1, 1, 1);
      put(new THREE.CylinderGeometry(0.05, 0.05, 0.052, 16), new THREE.MeshBasicNodeMaterial({ color: 0x000000 }), bx, 0.75, 0.02, false);
      const lt = canvasTex(256, 96, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#222'; g.font = `800 36px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(label, w / 2, h / 2, w - 20); });
      const lM = new THREE.MeshStandardNodeMaterial({ roughness: 0.5 }); lM.colorNode = texture(lt, uv()).rgb;
      put(new THREE.PlaneGeometry(0.28, 0.1), lM, bx, 0.55, 0.191, false);
    }
    // its cold light on the pavement
    const l = new THREE.PointLight(0xdfeaff, 6, 5.5, 2), dir = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry);
    l.position.set(v.x + dir.x * 0.7, y0 + 1.25, v.z + dir.z * 0.7); lights.push(l);
    if (dying) flickers.push(l);
  });
  return {
    group, lights,
    step(t) { for (const l of flickers) { const on = Math.floor(t * 9) % 7 !== 3 && (t * 0.23) % 1 > 0.3 || (t * 0.23) % 1 < 0.3; l.intensity = on ? 6 : 1.5; } },
  };
}
