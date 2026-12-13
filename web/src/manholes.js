// Manhole covers: cast iron, set in a raised frame, tilted with the road's camber. Each lid's pattern is drawn into a
// height map (a rim, a band of raised lettering, a field of studs or, on the one by the start, the city's art cover:
// waves of seigaiha round a cherry blossom), turned into a normal map; the raised parts are worn bare and shiny, paint and
// rust stay in the recesses. Two pick holes in each lid (steam comes out of one of them: steam.js).
import * as THREE from 'three/webgpu';
import { texture, uv, vec3, float, mix, positionGeometry, smoothstep, mx_noise_float, positionWorld } from 'three/tsl';

const SIZE = 512;

function drawLid(art) {
  const h = document.createElement('canvas'); h.width = h.height = SIZE;
  const paint = document.createElement('canvas'); paint.width = paint.height = SIZE;
  const c = h.getContext('2d'), p = paint.getContext('2d'), C = SIZE / 2, R = SIZE / 2 - 4;
  const grey = v => `rgb(${v},${v},${v})`;
  c.fillStyle = grey(0); c.fillRect(0, 0, SIZE, SIZE);
  c.fillStyle = grey(95); c.beginPath(); c.arc(C, C, R, 0, Math.PI * 2); c.fill();
  // the rim, a groove inside it, and the lettering band between two raised rings
  c.lineWidth = R * 0.07; c.strokeStyle = grey(225); c.beginPath(); c.arc(C, C, R * 0.96, 0, Math.PI * 2); c.stroke();
  c.lineWidth = 3; c.strokeStyle = grey(40); c.beginPath(); c.arc(C, C, R * 0.905, 0, Math.PI * 2); c.stroke();
  c.lineWidth = 4; c.strokeStyle = grey(200);
  for (const r of [0.865, 0.665]) { c.beginPath(); c.arc(C, C, R * r, 0, Math.PI * 2); c.stroke(); }
  c.fillStyle = grey(70); c.beginPath(); c.arc(C, C, R * 0.85, 0, Math.PI * 2); c.arc(C, C, R * 0.68, 0, Math.PI * 2, true); c.fill();
  const words = art ? '雨水  ✿  MONSOON CITY  ✿  雨水  ✿  STORM DRAIN  ✿  ' : '下水道  ◆  SEWER  ◆  下水道  ◆  CITY WORKS  ◆  ';
  c.fillStyle = grey(215); c.font = `bold ${Math.round(R * 0.12)}px "Hiragino Sans", "Noto Sans CJK JP", sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
  const chars = [...words], step = (Math.PI * 2) / chars.length;
  chars.forEach((ch, k) => { const a = k * step - Math.PI / 2; c.save(); c.translate(C + Math.cos(a) * R * 0.765, C + Math.sin(a) * R * 0.765); c.rotate(a + Math.PI / 2); c.fillText(ch, 0, 0); c.restore(); });
  // the field
  c.save(); c.beginPath(); c.arc(C, C, R * 0.65, 0, Math.PI * 2); c.clip();
  p.save(); p.beginPath(); p.arc(C, C, R * 0.65, 0, Math.PI * 2); p.clip();
  if (art) {
    // seigaiha: rows of overlapping fans of concentric rings, each row over the one above it; blue paint in the grooves
    const s = R * 0.16;
    for (let row = -1, y = C - R; y < C + R + s; row++, y += s * 0.5) for (let x = C - R - s + (row % 2 ? s : 0); x < C + R + s; x += s * 2) {
      c.fillStyle = grey(80); c.beginPath(); c.arc(x, y, s, Math.PI, 0); c.fill();
      for (let q = 4; q >= 1; q--) { c.lineWidth = s * 0.09; c.strokeStyle = grey(205); c.beginPath(); c.arc(x, y, s * q / 4.2, Math.PI, 0); c.stroke(); }
      p.globalAlpha = 0.9; p.fillStyle = row % 3 === 0 ? '#2f6a9e' : '#24507c'; p.beginPath(); p.arc(x, y, s, Math.PI, 0); p.fill(); p.globalAlpha = 1;
    }
    // the cherry blossom: five raised petals, pink, a gold centre
    const petal = (ctx, fill, k, r0) => { const a = k * Math.PI * 2 / 5 - Math.PI / 2; ctx.save(); ctx.translate(C, C); ctx.rotate(a); ctx.fillStyle = fill; ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(-r0 * 0.55, -r0 * 0.3, -r0 * 0.5, -r0 * 0.95, -r0 * 0.12, -r0); ctx.lineTo(0, -r0 * 0.86); ctx.lineTo(r0 * 0.12, -r0); ctx.bezierCurveTo(r0 * 0.5, -r0 * 0.95, r0 * 0.55, -r0 * 0.3, 0, 0); ctx.fill(); ctx.restore(); };
    for (let k = 0; k < 5; k++) { petal(c, grey(60), k, R * 0.36); petal(c, grey(190), k, R * 0.32); petal(p, '#e38aa6', k, R * 0.34); }
    c.fillStyle = grey(235); c.beginPath(); c.arc(C, C, R * 0.06, 0, Math.PI * 2); c.fill();
    p.fillStyle = '#d6a93a'; p.beginPath(); p.arc(C, C, R * 0.07, 0, Math.PI * 2); p.fill();
  } else {
    // a field of raised studs for grip, and the works' mark in the middle
    const s = R * 0.085;
    for (let row = 0, y = C - R; y < C + R; row++, y += s * 0.87) for (let x = C - R + (row % 2 ? s / 2 : 0); x < C + R; x += s) {
      c.fillStyle = grey(200); c.beginPath(); for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3 + Math.PI / 6; c.lineTo(x + Math.cos(a) * s * 0.3, y + Math.sin(a) * s * 0.3); } c.fill();
    }
    c.fillStyle = grey(95); c.beginPath(); c.arc(C, C, R * 0.2, 0, Math.PI * 2); c.fill();
    c.lineWidth = 5; c.strokeStyle = grey(215); c.beginPath(); c.arc(C, C, R * 0.17, 0, Math.PI * 2); c.stroke();
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; c.beginPath(); c.moveTo(C + Math.cos(a) * R * 0.05, C + Math.sin(a) * R * 0.05); c.lineTo(C + Math.cos(a) * R * 0.15, C + Math.sin(a) * R * 0.15); c.stroke(); }
  }
  c.restore(); p.restore();
  // two pick holes
  for (const sx of [-1, 1]) { c.fillStyle = grey(0); c.beginPath(); c.ellipse(C + sx * R * 0.55, C, R * 0.045, R * 0.02, 0, 0, Math.PI * 2); c.fill(); }
  // soften the casting a little
  const soft = document.createElement('canvas'); soft.width = soft.height = SIZE;
  const sc = soft.getContext('2d'); sc.filter = 'blur(1.2px)'; sc.drawImage(h, 0, 0);
  return { height: sc.getImageData(0, 0, SIZE, SIZE).data, paint: p.getImageData(0, 0, SIZE, SIZE).data };
}

// colour (iron, worn bright where raised, rust and paint low), normal (from the height), and roughness/metalness
function lidTextures(art) {
  const { height: H, paint: Pn } = drawLid(art), N = SIZE * SIZE;
  const col = new Uint8Array(N * 4), nrm = new Uint8Array(N * 4), rm = new Uint8Array(N * 4);
  const hAt = (x, y) => H[(Math.min(SIZE - 1, Math.max(0, y)) * SIZE + Math.min(SIZE - 1, Math.max(0, x))) * 4] / 255;
  const rnd = (x, y) => { const v = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return v - Math.floor(v); };
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const i = y * SIZE + x, h = hAt(x, y), raised = Math.min(1, Math.max(0, (h - 0.45) / 0.3)), pa = Pn[i * 4 + 3] / 255, painted = pa > 0.98 ? 1 : pa * (1 - raised);   // full paint: the design's colour fill; partial: paint left in the grooves
    const grain = 0.85 + rnd(x >> 2, y >> 2) * 0.3, rust = (1 - raised) * Math.max(0, rnd(x >> 4, y >> 4) - 0.55) * 1.6;
    let r = (26 + 40 * raised) * grain, g = (25 + 38 * raised) * grain, b = (24 + 36 * raised) * grain;
    r = r * (1 - rust) + 90 * rust; g = g * (1 - rust) + 42 * rust; b = b * (1 - rust) + 20 * rust;
    const pr = Pn[i * 4], pg = Pn[i * 4 + 1], pb = Pn[i * 4 + 2], worn = 0.65 + 0.35 * rnd(x >> 3, y >> 3);
    col.set([r * (1 - painted * worn) + pr * painted * worn, g * (1 - painted * worn) + pg * painted * worn, b * (1 - painted * worn) + pb * painted * worn, 255], i * 4);
    const dx = (hAt(x + 1, y) - hAt(x - 1, y)) * 6, dy = (hAt(x, y + 1) - hAt(x, y - 1)) * 6, l = Math.hypot(dx, dy, 1);
    nrm.set([(-dx / l * 0.5 + 0.5) * 255, (dy / l * 0.5 + 0.5) * 255, (1 / l * 0.5 + 0.5) * 255, 255], i * 4);
    rm.set([255, (0.22 + 0.5 * (1 - raised) + 0.15 * painted) * 255, (0.75 * (1 - painted)) * 255, 255], i * 4);   // G roughness, B metalness (as glTF)
  }
  const tex = (data, srgb) => { const t = new THREE.DataTexture(data, SIZE, SIZE); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.flipY = false; t.needsUpdate = true; return t; };
  return { color: tex(col, true), normal: tex(nrm, false), rm: tex(rm, false) };
}

export function buildManholes(manifest, groundAt) {
  const group = new THREE.Group(); group.name = 'manholes';
  const iron = new THREE.MeshStandardNodeMaterial({ metalness: 0.7 });
  iron.colorNode = mix(vec3(0.03, 0.028, 0.026), vec3(0.12, 0.05, 0.02), smoothstep(0.2, 0.7, mx_noise_float(positionWorld.mul(14.0))));
  iron.roughnessNode = mix(float(0.7), float(0.25), smoothstep(0.004, 0.014, positionGeometry.y));
  const sets = {};
  for (const m of manifest.plan.MANHOLES ?? []) {
    const art = !!m.art, T = sets[art] ??= lidTextures(art), R = m.r;
    const top = new THREE.MeshStandardNodeMaterial();
    const t = uv();
    top.colorNode = texture(T.color, t).rgb;
    top.normalMap = T.normal; top.normalScale = new THREE.Vector2(1.4, 1.4);
    top.roughnessNode = texture(T.rm, t).g; top.metalnessNode = texture(T.rm, t).b;
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 0.04, 64, 1), [iron, top, iron]);
    lid.position.y = 0.008 - 0.02;
    const frame = new THREE.Mesh(new THREE.LatheGeometry([[R + 0.003, -0.03], [R + 0.003, 0.009], [R + 0.012, 0.016], [R + 0.065, 0.014], [R + 0.085, 0.002], [R + 0.085, -0.03]].map(([r, y]) => new THREE.Vector2(r, y)), 64), iron);
    // set in the road: level with it, tilted with its camber and fall
    const hold = new THREE.Group(), e = 0.35, y0 = groundAt(m.x, m.z);
    const nrm = new THREE.Vector3(groundAt(m.x - e, m.z) - groundAt(m.x + e, m.z), 2 * e, groundAt(m.x, m.z - e) - groundAt(m.x, m.z + e)).normalize();
    hold.position.set(m.x, y0, m.z); hold.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), nrm); hold.rotateY(m.x * 3.1 + m.z);
    lid.receiveShadow = frame.receiveShadow = true;
    hold.add(lid, frame); group.add(hold);
  }
  return group;
}
