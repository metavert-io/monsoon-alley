// The big screen: an LED wall cantilevered off the facade on a steel frame (arms and braces back to the wall, the far
// end on a longer arm, a catwalk with its rail along the bottom, a conduit down the wall). Its face is built of 0.96 m
// cabinets whose seams show and whose brightness never quite matches, a couple of modules dead; seen close, each pixel
// resolves into its LED package on a black face. It plays an advert loop drawn live (the city's name in a glitch, an
// eye that opens and watches, a hotel's ad, the time and the rain, a news ticker), rain running down its face, and it
// lights the street in the colour it is showing.
import * as THREE from 'three/webgpu';
import { texture, uv, vec2, vec3, float, mix, step, smoothstep, fract, floor, hash, abs, fwidth, time, mx_noise_float, max, min } from 'three/tsl';

const FONT = '"Hiragino Sans", "PingFang SC", "Helvetica Neue", sans-serif';
const CW = 640, CH = 360;

function adverts() {
  // (kept on the CPU: the light probe reads it four times a second, and reading back a GPU canvas stalls the page on the GPU)
  const c = document.createElement('canvas'); c.width = CW; c.height = CH; const g = c.getContext('2d', { willReadFrequently: true });
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
  const tick = '速報：台風12号接近 — MONSOON WARNING LEVEL 3 — 雨月ホテル 全室禁煙 — 未来銀行 金利0.01% — 電脳酒場 24時間営業 — NEO KUMO 2077 — ';
  const glitch = (t, k) => { for (let s = 0; s < k; s++) { const y = Math.floor(((Math.sin(t * 13.1 + s * 7.7) + 1) / 2) * CH), h = 4 + (s * 7) % 18, dx = Math.sin(t * 31 + s) * 40; g.drawImage(c, 0, y, CW, h, dx, y, CW, h); } };
  const scenes = [
    // 1. the city's name, split into its colours, slipping
    t => {
      const grd = g.createLinearGradient(0, 0, CW, CH); grd.addColorStop(0, '#12002a'); grd.addColorStop(1, '#00263a'); g.fillStyle = grd; g.fillRect(0, 0, CW, CH);
      for (let k = 0; k < 14; k++) { g.strokeStyle = `rgba(255,43,214,${0.15 + 0.1 * Math.sin(t * 2 + k)})`; g.beginPath(); g.moveTo(0, CH * 0.75 + k * 9); g.lineTo(CW, CH * 0.75 + k * 9 - 40); g.stroke(); }
      g.font = `900 92px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.globalCompositeOperation = 'lighter';
      const j = Math.sin(t * 9) * 3;
      for (const [col, dx] of [['#ff0040', -4 + j], ['#00ff9c', 0], ['#3060ff', 4 - j]]) { g.fillStyle = col; g.fillText('NEO KUMO', CW / 2 + dx, CH * 0.38); }
      g.font = `800 54px ${FONT}`; g.fillStyle = '#ffe14d'; g.fillText('2077', CW / 2, CH * 0.6); g.globalCompositeOperation = 'source-over';
      glitch(t, (t * 3) % 1 < 0.2 ? 6 : 1);
    },
    // 2. an eye that opens, looks about, and watches
    t => {
      g.fillStyle = '#05010a'; g.fillRect(0, 0, CW, CH);
      const open = Math.min(1, t / 1.2) * (Math.abs(Math.sin(t * 0.9)) > 0.985 ? 0.1 : 1), cx = CW / 2, cy = CH * 0.45, lx = Math.sin(t * 0.7) * 50, ly = Math.cos(t * 0.5) * 10;
      g.save(); g.beginPath(); g.moveTo(cx - 230, cy); g.quadraticCurveTo(cx, cy - 170 * open, cx + 230, cy); g.quadraticCurveTo(cx, cy + 170 * open, cx - 230, cy); g.clip();
      g.fillStyle = '#e8e2ef'; g.fillRect(0, 0, CW, CH);
      const ir = g.createRadialGradient(cx + lx, cy + ly, 8, cx + lx, cy + ly, 95); ir.addColorStop(0, '#2bf3ff'); ir.addColorStop(0.5, '#a46bff'); ir.addColorStop(1, '#1b0533');
      g.fillStyle = ir; g.beginPath(); g.arc(cx + lx, cy + ly, 95, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.25)'; for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2; g.beginPath(); g.moveTo(cx + lx + Math.cos(a) * 40, cy + ly + Math.sin(a) * 40); g.lineTo(cx + lx + Math.cos(a) * 92, cy + ly + Math.sin(a) * 92); g.stroke(); }
      g.fillStyle = '#000'; g.beginPath(); g.arc(cx + lx, cy + ly, 30 + 8 * Math.sin(t * 1.7), 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(cx + lx + 30, cy + ly - 30, 12, 0, Math.PI * 2); g.fill(); g.restore();
      g.font = `800 40px ${FONT}`; g.textAlign = 'center'; g.fillStyle = '#ff2bd6'; g.fillText('見ている — WE SEE YOU', CW / 2, CH * 0.86);
    },
    // 3. the hotel: its sign turning in a night sky
    t => {
      const grd = g.createLinearGradient(0, 0, 0, CH); grd.addColorStop(0, '#060818'); grd.addColorStop(1, '#3a0d3e'); g.fillStyle = grd; g.fillRect(0, 0, CW, CH);
      for (let k = 0; k < 60; k++) { g.fillStyle = `rgba(255,255,255,${0.3 + 0.3 * Math.sin(t * 3 + k)})`; g.fillRect((k * 97) % CW, (k * 53) % (CH * 0.6), 2, 2); }
      const s = Math.cos(t * 1.3); g.save(); g.translate(CW * 0.3, CH * 0.45); g.scale(s, 1);
      g.strokeStyle = '#ffb02b'; g.lineWidth = 10; g.beginPath(); g.arc(0, 0, 80, 0, Math.PI * 2); g.stroke(); g.fillStyle = '#ffb02b'; g.font = `900 90px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('月', 0, 6); g.restore();
      g.textAlign = 'left'; g.fillStyle = '#ffffff'; g.font = `900 64px ${FONT}`; g.fillText('雨月ホテル', CW * 0.48, CH * 0.38); g.font = `600 30px ${FONT}`; g.fillStyle = '#ffd38a'; g.fillText('UGETSU HOTEL', CW * 0.48, CH * 0.5); g.fillText('¥4,800〜 / night', CW * 0.48, CH * 0.62);
    },
    // 4. the time and the rain
    t => {
      g.fillStyle = '#001018'; g.fillRect(0, 0, CW, CH);
      for (let k = 0; k < 90; k++) { const x = (k * 71) % CW, y = ((k * 37 + t * 380) % (CH + 40)) - 20; g.strokeStyle = 'rgba(43,243,255,0.5)'; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 4, y + 16); g.stroke(); }
      const d = new Date(Date.UTC(2077, 6, 14, 21, 47 + Math.floor(t / 4))); const hm = `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
      g.fillStyle = '#ffffff'; g.font = `200 150px "Helvetica Neue", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(hm, CW / 2, CH * 0.38);
      g.font = `700 44px ${FONT}`; g.fillStyle = '#2bf3ff'; g.fillText('大雨 HEAVY RAIN  24°C', CW / 2, CH * 0.66);
    },
  ];
  let last = -1;
  return {
    tex,
    draw(t) {
      const n = Math.floor(t / 7) % scenes.length, local = t % 7;
      scenes[n](local);
      if (local < 0.25) glitch(t, 10);   // a glitch at each cut
      // the ticker along the bottom
      g.fillStyle = '#ffe14d'; g.fillRect(0, CH - 40, CW, 40); g.fillStyle = '#111'; g.font = `800 28px ${FONT}`; g.textAlign = 'left'; g.textBaseline = 'middle';
      const w = g.measureText(tick).width, x = -((t * 110) % w); g.fillText(tick + tick, x, CH - 20);
      tex.needsUpdate = true; last = t;
    },
    canvas: c,
  };
}

export function buildLedScreen(S, { wallX, metal, dark, lights }) {
  const group = new THREE.Group(); group.name = 'led_screen';
  const ads = adverts(); ads.draw(0);
  // place it clear of the wall: the screen turned by S.yaw, its near (south) end a hand's breadth off the facade
  const facing = new THREE.Vector3(Math.cos(S.yaw), 0, -Math.sin(S.yaw)), along = new THREE.Vector3(Math.sin(S.yaw), 0, Math.cos(S.yaw));
  const side = Math.sign(-wallX) || 1, D = 0.42;   // cabinet depth
  const swing = Math.abs(along.x) * (S.w / 2 + 0.1), cx = wallX + side * (swing + D / 2 + 0.25);
  const rig = new THREE.Group(); rig.position.set(cx, S.y, S.z); rig.rotation.y = S.yaw; group.add(rig);
  // the face: pixels on a black face, cabinets with seams and their own brightness, two dead modules, rain running down
  const m = new THREE.MeshBasicNodeMaterial(), q = uv(), px = vec2(q.x.mul(CW), q.y.mul(CH));
  const cab = floor(vec2(q.x.mul(S.w / 0.96), q.y.mul(S.h / 0.96))), cabId = cab.x.mul(13.7).add(cab.y.mul(3.1));
  const cabGain = hash(cabId).mul(0.12).add(0.93), dead = step(0.992, hash(cabId.add(4.4))).mul(step(0.5, fract(q.x.mul(S.w / 0.48))));
  const seam = step(0.012, fract(q.x.mul(S.w / 0.96))).mul(step(0.012, fract(q.y.mul(S.h / 0.96))));
  const run = mx_noise_float(vec3(q.x.mul(90.0), q.y.mul(4.0).add(time.mul(0.35)), 0.0)), wet = smoothstep(0.55, 0.85, run);
  const img = texture(ads.tex, vec2(q.x.add(wet.mul(0.0025)), q.y)).rgb;
  const cell = fract(px), dot = smoothstep(0.42, 0.3, abs(cell.x.sub(0.5))).mul(smoothstep(0.42, 0.3, abs(cell.y.sub(0.5))));
  const far = smoothstep(0.35, 0.8, max(fwidth(px.x), fwidth(px.y)));   // where pixels are smaller than the screen's, show the average
  const pixel = mix(dot.mul(1.9), float(0.72), far);
  m.colorNode = img.mul(pixel).mul(cabGain).mul(seam.mul(0.85).add(0.15)).mul(float(1).sub(dead)).mul(wet.mul(-0.25).add(1)).mul(2.3).add(vec3(0.012).mul(wet));
  const face = new THREE.Mesh(new THREE.PlaneGeometry(S.w, S.h), m); face.rotation.y = Math.PI / 2; face.position.x = D / 2 + 0.003; rig.add(face);
  // the cabinet and its bezel
  const box = new THREE.Mesh(new THREE.BoxGeometry(D, S.h + 0.16, S.w + 0.16), dark); box.castShadow = true; rig.add(box);
  for (const [y, h] of [[S.h / 2 + 0.06, 0.06], [-S.h / 2 - 0.06, 0.06]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.06, h, S.w + 0.2), metal); b.position.set(D / 2 + 0.02, y, 0); rig.add(b); }
  // arms back to the wall from the top and bottom of each end, braces up from the wall to the far ends
  const toWall = z => { const p = new THREE.Vector3(-D / 2, 0, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), S.yaw).add(rig.position); return Math.abs(p.x - wallX); };
  for (const z of [-S.w / 2 + 0.4, S.w / 2 - 0.4]) {
    const len = toWall(z);
    for (const y of [S.h / 2 - 0.3, -S.h / 2 + 0.3]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(len, 0.16, 0.1), metal); arm.castShadow = true;
      const a = new THREE.Vector3(-D / 2, y, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), S.yaw).add(rig.position);
      arm.position.set(a.x - side * len / 2, a.y, a.z); group.add(arm);
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.4, 0.3), metal); plate.position.set(wallX + side * 0.015, a.y, a.z); group.add(plate);
    }
    if (len > 1.0) {
      const a = new THREE.Vector3(-D / 2, -S.h / 2 + 0.3, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), S.yaw).add(rig.position), b = new THREE.Vector3(wallX, a.y - len * 0.9, a.z);
      const br = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1), metal), mid = a.clone().add(b).multiplyScalar(0.5);
      br.position.copy(mid); br.lookAt(a); br.scale.z = a.distanceTo(b); br.castShadow = true; group.add(br);
    }
  }
  // the catwalk along the bottom: a grating, posts and two rails
  const walk = new THREE.Group(); walk.position.set(0.45, -S.h / 2 - 0.2, 0); rig.add(walk);
  const grating = new THREE.MeshStandardNodeMaterial({ metalness: 0.7, roughness: 0.5, transparent: true, alphaTest: 0.5 });
  { const g2 = uv(); grating.colorNode = vec3(0.12, 0.12, 0.13); grating.opacityNode = step(0.25, fract(g2.x.mul(90))).min(step(0.25, fract(g2.y.mul(16)))).oneMinus().max(step(fract(g2.y.mul(16)), 0.05)); }
  const floorM = new THREE.Mesh(new THREE.PlaneGeometry(0.7, S.w), grating); floorM.rotation.x = -Math.PI / 2; walk.add(floorM);
  for (let k = 0; k <= 6; k++) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.0, 0.04), metal); p.position.set(0.33, 0.5, -S.w / 2 + k * S.w / 6); walk.add(p); }
  for (const y of [0.55, 1.0]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, S.w), metal); r.position.set(0.33, y, 0); walk.add(r); }
  // its power, in a conduit down the wall to the shop fascia below
  const cond = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, S.y - 4.6, 8), dark); cond.position.set(wallX + side * 0.08, (S.y + 4.6) / 2 - 2.0, S.z + along.z * (S.w / 2 - 0.4)); group.add(cond);
  // it lights the street in the colour it shows
  const L = [-2.5, 0, 2.5].map(dz => { const l = new THREE.PointLight(0xb070ff, 16, 22, 1.6); const p = new THREE.Vector3(2.0, -1, dz).applyAxisAngle(new THREE.Vector3(0, 1, 0), S.yaw).add(rig.position); l.position.copy(p); lights.push(l); return l; });
  const probe = document.createElement('canvas'); probe.width = probe.height = 2; const pg = probe.getContext('2d', { willReadFrequently: true });
  let next = 0, nextProbe = 0;
  return {
    group,
    step(t) {
      if (t >= next) { ads.draw(t); next = t + 1 / 24; }
      if (t >= nextProbe) {
        pg.drawImage(ads.canvas, 0, 0, 2, 2); const d = pg.getImageData(0, 0, 2, 2).data; let r = 0, gg = 0, b = 0; for (let i = 0; i < 16; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; }
        const c = new THREE.Color(r / 1020, gg / 1020, b / 1020), lum = c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
        for (const l of L) { l.color.copy(c).multiplyScalar(1 / Math.max(0.05, Math.max(c.r, c.g, c.b))); l.intensity = 6 + 40 * lum; }
        nextProbe = t + 0.25;
      }
    },
  };
}
