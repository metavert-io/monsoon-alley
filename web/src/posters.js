// What a city's power poles wear:
//   pole advertising plates: tall curved metal plates strapped round the pole with steel bands (a clinic, a shop, an
//     arrow and how far);
//   a yellow and black guard sleeve at the foot of some;
//   flyers, layer over layer: a lost cat, a gig, a room to rent, guitar lessons, a loan shark, ramen, body mods,
//     karaoke; stickers; torn remnants of older ones.
// Paper stuck down properly stays put. Where it isn't, the wind gets under it:
//   flyers taped only at the top lift and flutter from the tape line;
//   peeled corners lift;
//   the tear-off phone tabs under some flyers flap one by one.
// All of it in the vertex shader: each moving vertex turns about its piece's hinge line by an angle the wind sets, so
// the paper always lifts away from the pole and never into it.
import * as THREE from 'three/webgpu';
import { texture, uv, attribute, vec3, float, mix, step, smoothstep, sin, cos, time, dot, cross, normalize, select, mx_noise_float, positionWorld, positionLocal, uniform, cameraPosition, normalGeometry } from 'three/tsl';

const FONT = '"Hiragino Sans", "Helvetica Neue", sans-serif', MINCHO = '"Hiragino Mincho ProN", serif';
const CW = 512, CH = 724, COLS = 4, ROWS = 4;   // flyer atlas cells (A-series proportions)
const rng = seed => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

// the flyers (cells 0-11), torn remnants (12-14), a sheet of stickers (15)
function flyerAtlas() {
  const c = document.createElement('canvas'); c.width = CW * COLS; c.height = CH * ROWS; const g = c.getContext('2d');
  const cell = (k, draw) => { g.save(); g.translate((k % COLS) * CW, Math.floor(k / COLS) * CH); g.beginPath(); g.rect(0, 0, CW, CH); g.clip(); draw(g); g.restore(); };
  const text = (s, x, y, size, col, font = FONT, weight = 800, align = 'center') => { g.fillStyle = col; g.font = `${weight} ${size}px ${font}`; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(s, x, y, CW - 40); };
  const paper = (col = '#f3f0e6') => { g.fillStyle = col; g.fillRect(0, 0, CW, CH); };
  const tabs = (label) => { g.strokeStyle = '#555'; g.setLineDash([8, 6]); g.beginPath(); g.moveTo(0, CH - 150); g.lineTo(CW, CH - 150); g.stroke(); for (let k = 1; k < 8; k++) { g.beginPath(); g.moveTo(k * CW / 8, CH - 150); g.lineTo(k * CW / 8, CH); g.stroke(); } g.setLineDash([]);
    for (let k = 0; k < 8; k++) { g.save(); g.translate(k * CW / 8 + CW / 16, CH - 75); g.rotate(-Math.PI / 2); text(label, 0, 0, 20, '#222', FONT, 700); g.restore(); } };
  cell(0, () => { paper(); text('迷い猫', CW / 2, 80, 92, '#c62828'); text('LOST CAT', CW / 2, 160, 48, '#222');
    g.fillStyle = '#2b2b2b'; g.beginPath(); g.ellipse(CW / 2, 330, 120, 95, 0, 0, 7); g.fill(); g.beginPath(); g.arc(CW / 2 + 95, 250, 55, 0, 7); g.fill();
    g.beginPath(); g.moveTo(CW / 2 + 60, 210); g.lineTo(CW / 2 + 75, 160); g.lineTo(CW / 2 + 95, 200); g.fill(); g.beginPath(); g.moveTo(CW / 2 + 110, 200); g.lineTo(CW / 2 + 135, 158); g.lineTo(CW / 2 + 145, 210); g.fill();
    g.fillStyle = '#e8e0c8'; g.fillRect(CW / 2 - 40, 300, 60, 40);
    text('名前：ミケ  三毛・メス', CW / 2, 470, 30, '#222', FONT, 600); text('見かけた方はご連絡を', CW / 2, 515, 30, '#222', FONT, 600); tabs('090-0000-2077'); });
  cell(1, () => { const gr = g.createLinearGradient(0, 0, 0, CH); gr.addColorStop(0, '#12002a'); gr.addColorStop(1, '#3d0040'); g.fillStyle = gr; g.fillRect(0, 0, CW, CH);
    for (let k = 0; k < 12; k++) { g.strokeStyle = `rgba(255,43,214,${0.25 + k * 0.05})`; g.lineWidth = 3; g.beginPath(); g.arc(CW / 2, 300, 40 + k * 14, 0, 7); g.stroke(); }
    text('NEON', CW / 2, 230, 110, '#2bf3ff', FONT, 900); text('VULTURES', CW / 2, 340, 80, '#ff2bd6', FONT, 900); text('LIVE  12.24  SAT', CW / 2, 470, 40, '#ffe14d'); text('CLUB 2077  地下2階', CW / 2, 530, 34, '#fff'); text('ADV ¥2,500 / DOOR ¥3,000', CW / 2, 600, 28, '#ccc', FONT, 600); });
  cell(2, () => { paper('#fbfaf5'); text('空室あり', CW / 2, 90, 88, '#1565c0'); text('ROOM FOR RENT', CW / 2, 165, 44, '#222');
    g.strokeStyle = '#333'; g.lineWidth = 4; g.strokeRect(110, 220, 290, 200); g.beginPath(); g.moveTo(260, 220); g.lineTo(260, 330); g.moveTo(110, 330); g.lineTo(200, 330); g.stroke(); text('1K  6畳', 185, 280, 26, '#333', FONT, 700); text('UB', 330, 380, 24, '#333', FONT, 700);
    text('¥38,000 / 月', CW / 2, 480, 50, '#c62828'); text('駅徒歩7分・敷礼なし', CW / 2, 535, 28, '#333', FONT, 600); tabs('03-5521-0412'); });
  cell(3, () => { paper('#fffde7'); text('ギター教室', CW / 2, 100, 76, '#2e7d32'); text('GUITAR LESSONS', CW / 2, 170, 40, '#333');
    g.fillStyle = '#6d4c41'; g.beginPath(); g.ellipse(CW / 2 - 20, 360, 85, 105, 0.4, 0, 7); g.fill(); g.fillRect(CW / 2 + 20, 140, 22, 200); g.fillStyle = '#222'; g.beginPath(); g.arc(CW / 2 - 15, 350, 24, 0, 7); g.fill();
    text('初心者歓迎  ¥3,000/回', CW / 2, 520, 32, '#333', FONT, 700); tabs('080-3311-6464'); });
  cell(4, () => { paper('#ffeb3b'); g.fillStyle = '#111'; for (let k = 0; k < 10; k++) g.fillRect(k * 60 - 20, 0, 28, 40); text('即日融資', CW / 2, 160, 100, '#111', FONT, 900); text('CASH TODAY', CW / 2, 260, 60, '#d32f2f', FONT, 900);
    text('無審査  ブラックOK', CW / 2, 360, 40, '#111'); g.fillStyle = '#d32f2f'; g.fillRect(40, 430, CW - 80, 120); text('0120-777-310', CW / 2, 490, 54, '#fff', FONT, 900); text('※ ご利用は計画的に', CW / 2, 620, 26, '#333', FONT, 600); });
  cell(5, () => { paper('#fff3e0'); text('ラーメン', CW / 2, 100, 90, '#b71c1c', MINCHO, 900);
    g.fillStyle = '#5d4037'; g.beginPath(); g.ellipse(CW / 2, 330, 170, 70, 0, 0, Math.PI); g.fill(); g.fillStyle = '#e0a84f'; g.beginPath(); g.ellipse(CW / 2, 300, 150, 40, 0, 0, 7); g.fill();
    g.strokeStyle = '#f4e3b0'; g.lineWidth = 6; for (let k = 0; k < 6; k++) { g.beginPath(); g.moveTo(CW / 2 - 90 + k * 30, 290); g.quadraticCurveTo(CW / 2 - 60 + k * 30, 200, CW / 2 - 100 + k * 34, 120); g.stroke(); }
    text('半額  HALF PRICE', CW / 2, 470, 50, '#b71c1c'); text('深夜2時まで営業', CW / 2, 540, 32, '#333', FONT, 700); text('麺屋 月光 →', CW / 2, 620, 40, '#111'); });
  cell(6, () => { g.fillStyle = '#0b0f14'; g.fillRect(0, 0, CW, CH); text('義体', CW / 2, 110, 120, '#c0c6cc', FONT, 900); text('BODY MODS', CW / 2, 200, 56, '#2bf3ff', FONT, 900);
    const gr = g.createLinearGradient(150, 260, 360, 520); gr.addColorStop(0, '#9aa3ab'); gr.addColorStop(0.5, '#eef2f5'); gr.addColorStop(1, '#5b636b'); g.fillStyle = gr;
    g.beginPath(); g.moveTo(170, 520); g.lineTo(220, 280); g.lineTo(300, 260); g.lineTo(340, 300); g.lineTo(300, 520); g.fill(); g.strokeStyle = '#2bf3ff'; g.lineWidth = 3; g.beginPath(); g.moveTo(230, 300); g.lineTo(260, 500); g.stroke();
    text('CLINIC ZERO  24h', CW / 2, 600, 36, '#fff'); text('保険適用外', CW / 2, 650, 26, '#888', FONT, 600); });
  cell(7, () => { const gr = g.createLinearGradient(0, 0, CW, CH); gr.addColorStop(0, '#ff2bd6'); gr.addColorStop(1, '#ffb02b'); g.fillStyle = gr; g.fillRect(0, 0, CW, CH);
    text('カラオケ', CW / 2, 150, 96, '#fff', FONT, 900); text('KARAOKE', CW / 2, 250, 60, '#1a0033', FONT, 900); text('30分 ¥100', CW / 2, 380, 70, '#fff', FONT, 900); text('学生割引 FREE DRINK', CW / 2, 480, 34, '#1a0033'); text('まねきキャット 2F', CW / 2, 580, 34, '#fff'); });
  cell(8, () => { paper('#e3f2fd'); text('探しています', CW / 2, 90, 70, '#0d47a1'); text('MISSING DOG', CW / 2, 160, 44, '#222');
    g.fillStyle = '#a1887f'; g.beginPath(); g.ellipse(CW / 2, 340, 130, 90, 0, 0, 7); g.fill(); g.beginPath(); g.arc(CW / 2 - 110, 270, 60, 0, 7); g.fill(); g.fillStyle = '#5d4037'; g.beginPath(); g.ellipse(CW / 2 - 150, 240, 20, 40, 0.4, 0, 7); g.fill();
    text('柴犬  オス  「コタロウ」', CW / 2, 480, 32, '#222', FONT, 700); tabs('070-1209-8844'); });
  cell(9, () => { paper('#212121'); text('天気予報士', CW / 2, 90, 60, '#ffe14d'); text('雨は止まない', CW / 2, 240, 80, '#fff', MINCHO, 900); text('THE RAIN', CW / 2, 380, 90, '#ff4b4b', FONT, 900); text('WILL NOT STOP', CW / 2, 470, 60, '#ff4b4b', FONT, 900); text('— 劇団アメフラシ 公演中 —', CW / 2, 600, 28, '#bbb', FONT, 600); });
  cell(10, () => { paper('#f1f8e9'); text('不用品回収', CW / 2, 100, 74, '#33691e'); text('JUNK REMOVAL', CW / 2, 175, 40, '#333');
    for (let k = 0; k < 3; k++) { g.fillStyle = ['#795548', '#90a4ae', '#ffb74d'][k]; g.fillRect(110 + k * 110, 300 - k * 20, 90, 120 + k * 20); }
    text('即日・格安・見積無料', CW / 2, 500, 34, '#333', FONT, 700); tabs('0120-53-8181'); });
  cell(11, () => { paper('#fafafa'); text('お知らせ', CW / 2, 90, 64, '#333'); text('NOTICE', CW / 2, 160, 40, '#666');
    for (let k = 0; k < 9; k++) { g.fillStyle = '#9e9e9e'; g.fillRect(60, 240 + k * 42, CW - 120 - (k % 3) * 60, 14); } text('町内会  雨都三丁目', CW / 2, 660, 30, '#333', FONT, 700); });
  // torn remnants: old paper torn away, a ragged edge, faded print, glue
  for (const k of [12, 13, 14]) cell(k, () => { const r = rng(k * 31); g.clearRect(0, 0, CW, CH);
    g.fillStyle = ['#d9d2bd', '#c9d4dc', '#e2cfc2'][k - 12]; g.beginPath(); g.moveTo(0, 0); let x = 0, y = CH * (0.25 + r() * 0.5);
    for (let s = 0; s <= 24; s++) { g.lineTo(x, y); x = CW * s / 24; y += (r() - 0.5) * 70; y = Math.max(40, Math.min(CH - 40, y)); }
    g.lineTo(CW, 0); g.closePath(); g.fill(); g.globalAlpha = 0.35; g.fillStyle = ['#c62828', '#1565c0', '#333'][k - 12]; g.font = `900 110px ${FONT}`; g.textAlign = 'center'; g.fillText(['大売', 'LIVE', '募集'][k - 12], CW / 2, 120); g.globalAlpha = 1; });
  // stickers
  cell(15, () => { g.clearRect(0, 0, CW, CH); const cols = ['#ff2bd6', '#2bf3ff', '#ffe14d', '#7cff4f', '#ffffff', '#ff4b4b'], words = ['NO FUTURE', '雨', '2077', 'ネコ', 'ZERO', '電'];
    for (let k = 0; k < 6; k++) { const x = (k % 2) * CW / 2 + CW / 4, y = Math.floor(k / 2) * CH / 3 + CH / 6; g.fillStyle = cols[k]; if (k % 3) { g.beginPath(); g.arc(x, y, 100, 0, 7); g.fill(); } else g.fillRect(x - 110, y - 70, 220, 140); text(words[k], x, y, 44, '#111', FONT, 900); } });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

function plateTexture(texts) {
  const c = document.createElement('canvas'); c.width = 256 * texts.length; c.height = 1024; const g = c.getContext('2d');
  texts.forEach(([name, sub, dist, bg, fg], k) => {
    g.save(); g.translate(k * 256, 0); g.fillStyle = bg; g.fillRect(0, 0, 256, 1024); g.fillStyle = fg; g.fillRect(0, 0, 256, 16); g.fillRect(0, 1008, 256, 16);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `900 92px ${FONT}`;
    [...name].forEach((ch, i) => g.fillText(ch, 128, 110 + i * 100));
    g.font = `700 38px ${FONT}`; [...sub].forEach((ch, i) => g.fillText(ch, 128, 110 + name.length * 100 + 20 + i * 44));
    g.fillStyle = fg; g.fillRect(28, 870, 200, 100); g.fillStyle = bg; g.font = `900 44px ${FONT}`; g.fillText(dist, 128, 922); g.restore();
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export function buildPolePosters(plan, groundAt) {
  const group = new THREE.Group(); group.name = 'pole_posters';
  const R = 0.15, wind = uniform(0);
  const P = [], N = [], UV = [], H = [], AX = [], FR = [], PH = [], idx = [];
  // a sheet wrapped round the pole: centre angle a, width w and height h (m), top at y, its atlas cell; `free(u, v)` how
  // loose each point is (0 stuck, 1 free), hinged about the horizontal tangent at height hingeY
  const sheet = (pole, y0, a, w, h, top, r, cellUV, free = () => 0, hingeY = top, phase = 0, nu = 10, nv = 12) => {
    const b = P.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, ang = a + (u - 0.5) * w / r, y = y0 + top - v * h, wr = r + 0.0015 * Math.sin(u * 17 + v * 11);   // a little cockle in the paper
      P.push(pole.x + Math.cos(ang) * wr, y, pole.z + Math.sin(ang) * wr); N.push(Math.cos(ang), 0, Math.sin(ang));
      UV.push(cellUV[0] + (cellUV[2] - cellUV[0]) * u, cellUV[1] + (cellUV[3] - cellUV[1]) * (1 - v));
      H.push(pole.x + Math.cos(ang) * r, y0 + hingeY, pole.z + Math.sin(ang) * r); AX.push(-Math.sin(ang), 0, Math.cos(ang));
      FR.push(free(u, v)); PH.push(phase);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const q = b + j * (nu + 1) + i; idx.push(q, q + 1, q + nu + 1, q + 1, q + nu + 2, q + nu + 1); }   // printed side facing out
  };
  const cellUV = k => { const x = k % COLS, y = Math.floor(k / COLS); return [x / COLS, 1 - (y + 1) / ROWS, (x + 1) / COLS, 1 - y / ROWS]; };
  const sub = (cu, u0, v0, u1, v1) => [cu[0] + (cu[2] - cu[0]) * u0, cu[1] + (cu[3] - cu[1]) * v0, cu[0] + (cu[2] - cu[0]) * u1, cu[1] + (cu[3] - cu[1]) * v1];
  const TABS = [0, 2, 3, 8, 10];
  const plates = [], sleeves = [];
  plan.POLES.forEach((pole, pi) => {
    const r = rng(500 + pi * 17), y0 = pole.y0 ?? groundAt(pole.x, pole.z), facing = Math.atan2(0 - pole.z * 0, -pole.x);   // the street side
    if (pi % 2 === 0) sleeves.push({ pole, y0 });
    if (pi !== 2) plates.push({ pole, y0, a: facing + (r() - 0.5) * 0.6, k: pi % 4 });
    let layer = 0;
    // remnants first, flat to the pole
    for (let q = 0; q < 2; q++) sheet(pole, y0, facing + (r() - 0.5) * 2.4, 0.3, 0.42, 1.5 + r() * 0.9, R + 0.002 + 0.0007 * layer++, cellUV(12 + Math.floor(r() * 3)));
    // flyers: some pasted down, some taped at the top only (the rest lifts), some with a corner peeling, some with tabs
    const n = 3 + Math.floor(r() * 3);
    for (let q = 0; q < n; q++) {
      const k = Math.floor(r() * 12), a = facing + (r() - 0.5) * 3.0, w = 0.21 + r() * 0.07, h = w * 1.414, top = 1.45 + r() * 1.1, rr = R + 0.003 + 0.0007 * layer++;
      const how = r(), ph = r() * 6.28, hasTabs = TABS.includes(k);
      const body = hasTabs ? h * (1 - 150 / CH) : h, cu = hasTabs ? sub(cellUV(k), 0, 150 / CH, 1, 1) : cellUV(k);
      if (how < 0.35) sheet(pole, y0, a, w, body, top, rr, cu);                                                              // pasted
      else if (how < 0.75) sheet(pole, y0, a, w, body, top, rr, cu, (u, v) => smoothstep01((v - 0.12) / 0.5), top - body * 0.1, ph);   // taped at the top
      else sheet(pole, y0, a, w, body, top, rr, cu, (u, v) => smoothstep01(((u - 0.55) / 0.45) * ((v - 0.5) / 0.5) * 2.2), top - body * 0.55, ph);   // a corner peeling
      if (hasTabs) for (let t = 0; t < 8; t++) {   // the phone tabs: each its own strip, hinged at its top
        const ta = a + ((t + 0.5) / 8 - 0.5) * w / rr, tw = w / 8 * 0.92, th = h * 150 / CH, tt = top - body;
        if (r() < 0.25) continue;   // some already torn off
        sheet(pole, y0, ta, tw, th, tt, rr + 0.0004, sub(cellUV(k), t / 8, 0, (t + 1) / 8, 150 / CH), (u, v) => Math.min(1, v * 1.4), tt, ph + t * 0.9, 2, 4);
      }
    }
    // stickers
    for (let q = 0; q < 3; q++) { const s = Math.floor(r() * 6), x = s % 2, y = Math.floor(s / 2); sheet(pole, y0, facing + (r() - 0.5) * 3, 0.08, 0.06, 1.2 + r() * 1.6, R + 0.003 + 0.0007 * layer++, sub(cellUV(15), x / 2, 1 - (y + 1) / 3, (x + 1) / 2, 1 - y / 3), () => 0, 0, 0, 2, 2); }
  });
  function smoothstep01(x) { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  geo.setAttribute('hinge', new THREE.Float32BufferAttribute(H, 3)); geo.setAttribute('axis', new THREE.Float32BufferAttribute(AX, 3)); geo.setAttribute('free', new THREE.Float32BufferAttribute(FR, 1)); geo.setAttribute('phase', new THREE.Float32BufferAttribute(PH, 1));
  geo.setIndex(idx);
  const atlas = flyerAtlas();
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, flatShading: true, alphaTest: 0.5 });
  {
    // the flap: turn about the hinge by an angle the wind sets, fluttering
    const free = attribute('free', 'float'), ph = attribute('phase', 'float'), hinge = attribute('hinge', 'vec3'), axis = attribute('axis', 'vec3');
    const flutter = sin(time.mul(float(7.0).add(ph.mul(0.7))).add(ph.mul(3.1))).mul(0.5).add(sin(time.mul(13.0).add(ph.mul(5.3))).mul(0.25)).add(mx_noise_float(vec3(time.mul(1.7), ph, 0.0)).mul(0.5));
    const ang = free.mul(wind.mul(0.035).add(0.04)).mul(flutter.mul(0.6).add(1.0)).max(0.0).min(1.3);
    const d = positionLocal.sub(hinge), k = axis, c = cos(ang), s = sin(ang);
    // Rodrigues, turning outward (the axis is the pole's tangent: a positive turn lifts the lower part away from the pole)
    const rot = d.mul(c).add(cross(k, d).mul(s)).add(k.mul(dot(k, d)).mul(float(1).sub(c)));
    m.positionNode = hinge.add(rot);
    const t = texture(atlas, uv()), wet = smoothstep(0.3, 0.7, mx_noise_float(positionWorld.mul(vec3(18.0, 4.0, 18.0))));
    // the printed side or the paper's back, from which way the sheet faces the camera (the pole's outward normal; the
    // frontFacing builtin stalls the pipeline here)
    const seen = dot(normalize(cameraPosition.sub(positionWorld)), normalGeometry);
    m.colorNode = select(seen.greaterThan(0.0), t.rgb.mul(wet.mul(-0.22).add(0.9)), vec3(0.62, 0.6, 0.55).mul(0.7));
    m.opacityNode = t.a;
    m.roughnessNode = mix(float(0.75), float(0.35), wet);
  }
  const paper = new THREE.Mesh(geo, m); paper.frustumCulled = false; paper.receiveShadow = true; group.add(paper);
  // pole advertising plates, strapped on; and the guard sleeves
  const plateTex = plateTexture([['雨宮クリニック', '内科小児科', '50m →', '#ffffff', '#0d47a1'], ['月光質店', '高価買取', '← 120m', '#1b5e20', '#ffffff'], ['ネオ歯科', '夜9時まで', '30m →', '#fff8e1', '#c62828'], ['雨都不動産', '賃貸売買', '↑ 80m', '#0d47a1', '#ffffff']]);
  const plateM = new THREE.MeshStandardNodeMaterial({ roughness: 0.4, metalness: 0.3, side: THREE.DoubleSide }), band = new THREE.MeshStandardNodeMaterial({ color: 0x8d9094, metalness: 0.8, roughness: 0.4 });
  plateM.colorNode = texture(plateTex, uv()).rgb.mul(mx_noise_float(positionWorld.mul(30.0)).mul(0.08).add(0.92));
  for (const { pole, y0, a, k } of plates) {
    const w = 0.34, h = 1.36, rr = R + 0.012, g = new THREE.CylinderGeometry(rr, rr, h, 16, 1, true, 0, w / rr);
    const uvs = g.attributes.uv; for (let i = 0; i < uvs.count; i++) uvs.setX(i, (k + uvs.getX(i)) / 4);
    const mesh = new THREE.Mesh(g, plateM); mesh.position.set(pole.x, y0 + 3.3, pole.z); mesh.rotation.y = Math.PI / 2 - a - w / rr / 2; group.add(mesh);
    for (const dy of [h / 2 - 0.08, -h / 2 + 0.08]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.016, R + 0.016, 0.025, 20, 1, true), band); b.position.set(pole.x, y0 + 3.3 + dy, pole.z); group.add(b); }
  }
  const sleeveM = new THREE.MeshStandardNodeMaterial({ roughness: 0.5 });
  { const q = uv(); sleeveM.colorNode = mix(vec3(0.75, 0.6, 0.02), vec3(0.015), step(0.5, q.x.mul(8).add(q.y.mul(9)).fract())).mul(mx_noise_float(positionWorld.mul(12.0)).mul(0.15).add(0.85)); }
  for (const { pole, y0 } of sleeves) { const s = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.006, R + 0.006, 1.2, 20, 1, true), sleeveM); s.position.set(pole.x, y0 + 0.6, pole.z); group.add(s); }
  return { group, setWind: v => { wind.value = v; } };
}
