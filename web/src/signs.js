// The signs, lettered: invented shop names (Japanese, Chinese, English) drawn into one canvas atlas when the page loads,
// three kinds as in the streets they imitate (lightboxes, white panels with coloured letters, neon tubes on a dark board),
// a few tubes dead, a few buzzing. Every sign lights the street (one point light each; the clustered lighting copes).
import * as THREE from 'three/webgpu';
import { attribute, texture, uv, vec2, vec3, float, select, fract, step, time, hash } from 'three/tsl';

const BLADES = ['ラーメン龍門', '居酒屋月光', '雨月ホテル', '電脳堂', 'カラオケ', '麻雀荘', '漢方薬局', '質屋', '珈琲館', '餃子王', '按摩', '酒場',
  '眼鏡', '時計修理', '理髪店', '夜市', '大吉', '金魚', '書店', '電器', '整体', '焼鳥', '中華飯店', '旅館', '撞球', '網吧', '美容室', '茶室', '薬', '湯'];
const SHOPS = ['NOODLE BAR', 'OPEN 24H', 'PAWN 質', 'KARAOKE', 'HOTEL', 'BAR 23', '中華料理', 'PHARMACY 薬', 'ARCADE', '居酒屋', 'TATTOO', 'REPAIR 修理',
  'MAHJONG', 'GAME CENTER', 'CAFE', 'SUSHI', '焼肉', 'NIGHT MARKET', 'ELECTRONICS', 'LIQUOR', 'DUMPLINGS', '按摩 MASSAGE', 'LOANS', 'SNACK'];
// what kind of shop a shop sign belongs to, for the interior behind its glass (see interiors.js)
const KIND = { 'NOODLE BAR': 1, 'OPEN 24H': 0, 'PAWN 質': 4, 'KARAOKE': 3, 'HOTEL': 6, 'BAR 23': 5, '中華料理': 1, 'PHARMACY 薬': 2, 'ARCADE': 3, '居酒屋': 1, 'TATTOO': 5,
  'REPAIR 修理': 4, 'MAHJONG': 5, 'GAME CENTER': 3, 'CAFE': 1, 'SUSHI': 1, '焼肉': 1, 'NIGHT MARKET': 0, 'ELECTRONICS': 3, 'LIQUOR': 0, 'DUMPLINGS': 1, '按摩 MASSAGE': 5, 'LOANS': 4, 'SNACK': 0 };
export const shopKindOf = i => KIND[SHOPS[i % SHOPS.length]] ?? 0;
const FONT = '"Hiragino Sans", "Hiragino Kaku Gothic ProN", "PingFang SC", "Helvetica Neue", sans-serif';
const PPM = 150;   // atlas pixels per metre of sign

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// one face of a sign drawn into its cell: kind 0 lightbox (colour panel, dark letters), 1 white panel with coloured
// letters, 2 neon tubes on a dark board
function drawFace(ctx, x, y, w, h, text, color, kind, vertical, r, whole = false) {
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  const col = new THREE.Color(color), hex = '#' + col.getHexString(), pale = '#' + col.clone().lerp(new THREE.Color(1, 1, 1), 0.7).getHexString();
  ctx.fillStyle = kind === 0 ? hex : kind === 1 ? '#f2eee4' : '#060607'; ctx.fillRect(x, y, w, h);
  if (kind !== 2) {   // a panel's frame and a faint grime gradient toward the bottom
    const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(20,15,10,0.25)'); ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#1a1a1c'; ctx.lineWidth = Math.max(4, Math.min(w, h) * 0.05); ctx.strokeRect(x, y, w, h);
  } else {            // a neon border tube
    ctx.strokeStyle = hex; ctx.lineWidth = Math.max(3, Math.min(w, h) * 0.03); ctx.shadowColor = hex; ctx.shadowBlur = 12;
    const inset = Math.min(w, h) * 0.07; ctx.strokeRect(x + inset, y + inset, w - 2 * inset, h - 2 * inset); ctx.shadowBlur = 0;
  }
  const chars = [...text], n = chars.length;
  // a lightbox's letters: dark on a pale panel, white or dark on a strong one (one choice per sign); at most one dead tube
  const lum = 0.2126 * col.r + 0.7152 * col.g + 0.0722 * col.b, ink = lum > 0.55 || r() < 0.5 ? '#151217' : '#ffffff';
  const live = [...chars.keys()].filter(k => chars[k] !== ' '), deadAt = kind === 2 && !whole && live.length >= 3 && r() < 0.4 ? live[Math.floor(r() * live.length)] : -1;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const letter = (ch, cx, cy, size, dead) => {
    ctx.font = `${kind === 2 ? 600 : 800} ${size}px ${FONT}`;
    if (kind === 2) {
      // a tube: coloured glow, a pale core; dead tubes grey and unlit
      if (dead) { ctx.fillStyle = '#1d1d21'; ctx.fillText(ch, cx, cy); return; }
      // lit letters: the colour glowing out, a pale hot core
      ctx.shadowColor = hex; ctx.shadowBlur = size * 0.3; ctx.fillStyle = hex; ctx.fillText(ch, cx, cy);
      ctx.shadowBlur = 0; ctx.globalAlpha = 0.55; ctx.fillStyle = pale; ctx.fillText(ch, cx, cy); ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = kind === 0 ? ink : hex; ctx.fillText(ch, cx, cy);
    }
  };
  if (vertical) {
    const size = Math.min(w * 0.72, (h * 0.9) / n);
    chars.forEach((ch, k) => letter(ch, x + w / 2, y + h * 0.05 + (k + 0.5) * (h * 0.9) / n, size, k === deadAt));
  } else {
    let size = h * 0.62; ctx.font = `800 ${size}px ${FONT}`;
    const tw = ctx.measureText(text).width; if (tw > w * 0.88) size *= (w * 0.88) / tw;
    ctx.font = `800 ${size}px ${FONT}`;
    // letter by letter so a neon tube can be dead
    const widths = chars.map(ch => ctx.measureText(ch).width), total = widths.reduce((a, b) => a + b, 0);
    let cx = x + w / 2 - total / 2;
    chars.forEach((ch, k) => { letter(ch, cx + widths[k] / 2, y + h / 2, size, k === deadAt); cx += widths[k]; });
  }
  ctx.restore();
}

export function buildSigns(plan, { hanging = true } = {}) {
  const r = rng(4242);
  const signs = plan.SIGNS.map((s, i) => ({ ...s, i, kind: s.vertical ? (r() < 0.45 ? 0 : r() < 0.5 ? 1 : 2) : (r() < 0.3 ? 0 : r() < 0.35 ? 1 : 2), text: s.vertical ? BLADES[i % BLADES.length] : SHOPS[i % SHOPS.length], buzz: r() < 0.12 }));
  // faces to draw: a shop sign's front; both sides of a blade
  const faces = [];
  for (const s of signs) {
    if (s.vertical) for (const side of [1, -1]) faces.push({ s, side, w: Math.round(s.d * PPM), h: Math.round(s.h * PPM) });
    else faces.push({ s, side: 0, w: Math.round(s.w * PPM), h: Math.round(s.h * PPM) });
  }
  const H = plan.HANGING, hangFace = hanging ? { s: { text: '雨月 HOTEL', color: H.color, kind: 2 }, w: Math.round(H.w * PPM), h: Math.round(H.h * PPM) } : null;
  if (hangFace) faces.push(hangFace);
  // shelf packing into one atlas, tallest first
  const S = 4096, pad = 6; let x = pad, y = pad, row = 0;
  for (const f of [...faces].sort((a, b) => b.h - a.h)) {
    if (x + f.w + pad > S) { x = pad; y += row + pad; row = 0; }
    f.x = x; f.y = y; x += f.w + pad; row = Math.max(row, f.h);
  }
  if (y + row > S) throw new Error('sign atlas overflow');
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = S;
  const ctx = canvas.getContext('2d'); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, S, S);
  for (const f of faces) drawFace(ctx, f.x, f.y, f.w, f.h, f.s.text, f.s.color, f.s.kind, !!f.s.vertical, rng(f.s.i ?? 99), f === hangFace);
  if (typeof window !== "undefined") window.__signAtlas = canvas;
  const atlas = new THREE.CanvasTexture(canvas); atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 8; atlas.flipY = false;

  // geometry: each sign a box; its lettered faces carry atlas uvs, the rest is a dark frame
  const P = [], N = [], UV = [], lit = [], gain = [], buzz = [], sid = [];
  let current = 0;
  const quad = (c, ux, vy, nrm, hu, hv, f, g, bz) => {
    // c centre, ux and vy unit vectors along the face (u right, v up as the viewer sees it), half sizes
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
    for (const [a, b] of corners) {
      P.push(c[0] + ux[0] * a * hu + vy[0] * b * hv, c[1] + ux[1] * a * hu + vy[1] * b * hv, c[2] + ux[2] * a * hu + vy[2] * b * hv); N.push(...nrm);
      if (f) UV.push((f.x + (a + 1) / 2 * f.w) / S, (f.y + (1 - (b + 1) / 2) * f.h) / S); else UV.push(0, 0);
      lit.push(f ? 1 : 0); gain.push(g); buzz.push(bz); sid.push(current);
    }
  };
  const box = (s, faceFor) => {
    const c = [s.x, s.y, s.z], hx = s.d / 2, hy = s.h / 2, hz = s.w / 2, g = s.kind === 2 ? 3.4 : 1.7, bz = s.buzz ? 1 : 0;
    // +x, -x, +z, -z, top, bottom; u chosen so the lettering reads left to right from in front
    quad([c[0] + hx, c[1], c[2]], [0, 0, -1], [0, 1, 0], [1, 0, 0], hz, hy, faceFor('+x'), g, bz);
    quad([c[0] - hx, c[1], c[2]], [0, 0, 1], [0, 1, 0], [-1, 0, 0], hz, hy, faceFor('-x'), g, bz);
    quad([c[0], c[1], c[2] + hz], [1, 0, 0], [0, 1, 0], [0, 0, 1], hx, hy, faceFor('+z'), g, bz);
    quad([c[0], c[1], c[2] - hz], [-1, 0, 0], [0, 1, 0], [0, 0, -1], hx, hy, faceFor('-z'), g, bz);
    quad([c[0], c[1] + hy, c[2]], [1, 0, 0], [0, 0, -1], [0, 1, 0], hx, hz, null, g, bz);
    quad([c[0], c[1] - hy, c[2]], [1, 0, 0], [0, 0, 1], [0, -1, 0], hx, hz, null, g, bz);
  };
  for (const s of signs) {
    current = s.i;
    const mine = faces.filter(f => f.s === s);
    if (s.vertical) box(s, k => k === '+z' ? mine.find(f => f.side === 1) : k === '-z' ? mine.find(f => f.side === -1) : null);
    else box(s, k => k === (s.facing > 0 ? '+x' : '-x') ? mine[0] : null);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  geo.setAttribute('lit', new THREE.Float32BufferAttribute(lit, 1)); geo.setAttribute('gain', new THREE.Float32BufferAttribute(gain, 1)); geo.setAttribute('buzz', new THREE.Float32BufferAttribute(buzz, 1)); geo.setAttribute('sid', new THREE.Float32BufferAttribute(sid, 1));
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.35, metalness: 0.2 });
  const tex = texture(atlas, uv()), isLit = attribute('lit', 'float'), bz = attribute('buzz', 'float');
  const flick = select(bz.greaterThan(0.5), step(0.12, fract(time.mul(1.7).add(hash(attribute('sid', 'float').mul(3.17))))).mul(0.75).add(0.25), float(1));
  m.colorNode = select(isLit.greaterThan(0.5), tex.rgb.mul(0.2), vec3(0.025, 0.025, 0.028));
  m.emissiveNode = tex.rgb.mul(attribute('gain', 'float')).mul(isLit).mul(flick);
  const mesh = new THREE.Mesh(geo, m); mesh.name = 'signs'; mesh.castShadow = true;

  // the light each sign throws on the street: in front of its face, its colour, as strong as it is big
  const lights = signs.map(s => {
    const area = s.vertical ? s.d * s.h : s.w * s.h, col = new THREE.Color(s.kind === 1 ? '#fff2e0' : s.color);
    const l = new THREE.PointLight(col, Math.min(26, 3 + area * (s.kind === 2 ? 2.2 : 3.2)), 14, 2);
    l.position.set(s.vertical ? s.x + s.facing * (s.d / 2 + 0.25) : s.x + s.facing * 0.45, s.y, s.z);
    return l;
  });
  // the hanging sign's lettered face, for its own mesh (it moves)
  const hangUV = hangFace ? [hangFace.x / S, hangFace.y / S, (hangFace.x + hangFace.w) / S, (hangFace.y + hangFace.h) / S] : null;
  // the hanging sign: lettered on both broad faces (a BoxGeometry's +x and -x), a dark frame elsewhere
  let hangMaterials = null;
  if (hangUV) {
    const [u0, v0, u1, v1] = hangUV, face = new THREE.MeshStandardNodeMaterial({ roughness: 0.35, metalness: 0.2 });
    const t = texture(atlas, vec2(uv().x.mul(u1 - u0).add(u0), uv().y.oneMinus().mul(v1 - v0).add(v0)));
    face.colorNode = t.rgb.mul(0.2); face.emissiveNode = t.rgb.mul(3.4);
    const frame = new THREE.MeshStandardNodeMaterial({ color: 0x08080a, roughness: 0.4, metalness: 0.5 });
    hangMaterials = [face, face, frame, frame, frame, frame];
  }
  return { mesh, lights, atlas, hangUV, hangMaterials };
}
