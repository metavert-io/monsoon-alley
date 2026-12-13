// Cars, built rather than boxed. Four kinds of the city's cars:
//   a boxy taxi with its lit roof sign, a kei van, a kei truck with a tarp over its load, a compact.
// Each body is lofted from its side profile:
//   cross-sections rounded in plan at the corners, tumblehome above the belt line, arches over the wheels.
// Its shader draws what a car's skin carries:
//   glass with the pillars between, wet with beads and rivulets; head lamps and tail lamps with their indicators
//   (hazards blink on the parked ones); the grille, bumpers, number plates, door seams and handles; grime low down;
//   clearcoat paint, some of it metallic.
// Wheels turn as they roll. Driving cars throw beams through the rain, and pools of light onto the wet road ahead of them
// (the far ground reads their positions: `lightsNode`).
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { positionGeometry, normalGeometry, attribute, vec2, vec3, vec4, float, mix, step, smoothstep, abs, fract, texture, mx_worley_noise_float, mx_noise_float, positionWorld, cameraPosition, normalize, dot, pow, normalWorld, distance, time, max, uniform, uniformArray, Fn, Loop, length, exp, atan, uv, sin } from 'three/tsl';

const FONT = '"Hiragino Sans", "Helvetica Neue", sans-serif';
const rnd = s => { const v = Math.sin(s * 12.9898 + 4.1) * 43758.5453; return v - Math.floor(v); };

// x forward (metres from the middle), y up from the ground; `top` the roof line front to back
export const TYPES = {
  taxi: { cr: 0.3, L: 4.6, W: 1.7, R: 0.31, wb: 1.36, belt: 0.86, sill: 0.3, headLamp: [0.64, 0.79, 0.5, 0.82], tailLamp: [0.66, 0.82, 0.52, 0.82], pillars: [0.33, -0.22, -0.76], doors: [0.92, -0.2, -1.2],
    top: [[2.3, 0.6], [2.25, 0.8], [2.0, 0.86], [0.95, 0.9], [0.33, 1.45], [-0.76, 1.45], [-1.35, 0.98], [-2.05, 0.94], [-2.3, 0.86], [-2.32, 0.6]] },
  van: { cr: 0.1, L: 3.4, W: 1.48, R: 0.27, wb: 1.17, belt: 0.98, sill: 0.3, headLamp: [0.72, 0.9, 0.46, 0.7], tailLamp: [0.5, 0.86, 0.62, 0.72], pillars: [1.22, 0.42, -0.6, -1.66], doors: [1.2, 0.4, -0.62],
    top: [[1.7, 0.55], [1.68, 0.92], [1.48, 1.02], [1.22, 1.86], [-1.64, 1.88], [-1.7, 1.8], [-1.71, 0.55]] },
  truck: { cr: 0.1, L: 3.4, W: 1.48, R: 0.27, wb: 1.17, belt: 0.98, sill: 0.3, headLamp: [0.72, 0.9, 0.46, 0.7], tailLamp: [0.4, 0.56, 0.5, 0.7], pillars: [1.22, 0.47], doors: [1.2, 0.45], bed: 0.42,
    top: [[1.7, 0.55], [1.68, 0.92], [1.48, 1.02], [1.22, 1.8], [0.47, 1.8], [0.42, 0.64], [-1.7, 0.64], [-1.71, 0.5]] },
  compact: { cr: 0.32, L: 3.95, W: 1.69, R: 0.3, wb: 1.25, belt: 0.88, sill: 0.3, headLamp: [0.66, 0.8, 0.5, 0.8], tailLamp: [0.7, 0.86, 0.5, 0.8], pillars: [0.16, -0.42, -1.18], doors: [0.82, -0.4],
    top: [[1.98, 0.6], [1.92, 0.78], [1.62, 0.85], [0.75, 0.92], [0.16, 1.47], [-1.18, 1.46], [-1.88, 1.05], [-1.98, 0.6]] },
};
const topAt = (T, x) => { const t = T.top; for (let k = 0; k + 1 < t.length; k++) { const [x0, y0] = t[k], [x1, y1] = t[k + 1]; if (x <= x0 && x >= x1) return x0 === x1 ? Math.max(y0, y1) : y0 + (y1 - y0) * (x - x0) / (x1 - x0); } return t[t.length - 1][1]; };

// the body shell: stations front to back, each a ring of 20 points round the cross-section, capped at both ends
function bodyGeometry(T) {
  const xs = new Set(); for (let k = 0; k <= 84; k++) xs.add(+(T.L / 2 - T.L * k / 84).toFixed(4)); for (const [x] of T.top) if (Math.abs(x) <= T.L / 2) xs.add(x);
  const stations = [...xs].sort((a, b) => b - a), pos = [], rings = [], r = T.cr;
  for (const x of stations) {
    const ax = Math.abs(x), w0 = ax > T.L / 2 - r ? T.W / 2 - r + Math.sqrt(Math.max(0, r * r - (ax - (T.L / 2 - r)) ** 2)) : T.W / 2;
    let b = T.sill;
    for (const axle of [T.wb, -T.wb]) { const dx = x - axle, A = T.R + 0.07; if (Math.abs(dx) < A) b = Math.max(b, T.R + Math.sqrt(A * A - dx * dx)); }
    const t = Math.max(topAt(T, x), b + 0.1), belt = Math.min(T.belt, t - 0.02), g = t - belt, s = Math.min(1, Math.max(0, (g - 0.1) / 0.3));
    const half = [[0, b], [w0 - 0.06, b], [w0, b + 0.07], [w0, Math.max(b + 0.08, belt - 0.05)], [w0 - 0.01, belt], [w0 - 0.04 - 0.02 * s, belt + Math.min(0.03, g * 0.3)],
      [w0 - 0.04 - 0.055 * s, belt + g * 0.5], [w0 - 0.04 - 0.085 * s, belt + g * 0.82], [w0 - 0.055 - 0.11 * s, t - 0.035], [w0 - 0.09 - 0.13 * s, t - 0.008], [w0 * 0.5, t], [0, t]];
    const ring = [...half, ...half.slice().reverse().map(([z, y]) => [-z, y])], base = pos.length / 3;
    ring.forEach(([z, y]) => pos.push(x, y, z)); rings.push(base);
  }
  const idx = [], RN = 24;
  for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j + 1 < RN; j++) { const a = rings[i] + j, b2 = rings[i + 1] + j; idx.push(a, a + 1, b2, a + 1, b2 + 1, b2); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  // caps: a fan from each end ring's middle, facing out
  const cap = (base, dir) => {
    const P = []; let cx = 0, cy = 0, cz = 0; for (let j = 0; j < RN; j++) { cx += pos[(base + j) * 3]; cy += pos[(base + j) * 3 + 1]; cz += pos[(base + j) * 3 + 2]; }
    cx /= RN; cy /= RN; cz /= RN;
    for (let j = 0; j + 1 < RN; j++) {
      const a = [pos[(base + j) * 3], pos[(base + j) * 3 + 1], pos[(base + j) * 3 + 2]], c = [pos[(base + j + 1) * 3], pos[(base + j + 1) * 3 + 1], pos[(base + j + 1) * 3 + 2]];
      const n = new THREE.Vector3().subVectors(new THREE.Vector3(...a), new THREE.Vector3(cx, cy, cz)).cross(new THREE.Vector3().subVectors(new THREE.Vector3(...c), new THREE.Vector3(cx, cy, cz)));
      if (n.x * dir >= 0) P.push(cx, cy, cz, ...a, ...c); else P.push(cx, cy, cz, ...c, ...a);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return g;
  };
  const parts = [geo.toNonIndexed(), cap(rings[0], 1), cap(rings[rings.length - 1], -1)];
  // door mirrors on stalks at the foot of the front pillars
  const mx = T.pillars[0] - 0.05;
  for (const sz of [1, -1]) parts.push(new THREE.BoxGeometry(0.1, 0.11, 0.16).translate(mx, T.belt + 0.1, sz * (T.W / 2 + 0.08)).toNonIndexed(), new THREE.BoxGeometry(0.05, 0.03, 0.08).translate(mx, T.belt + 0.06, sz * (T.W / 2 + 0.02)).toNonIndexed());
  // bumpers standing proud of the ends
  for (const sx of [1, -1]) parts.push(new THREE.BoxGeometry(0.14, 0.2, T.W - 0.04).translate(sx * (T.L / 2 - 0.03), T.sill + 0.13, 0).toNonIndexed());
  // the truck's bed: a floor and three drop-side gates
  if (T.bed !== undefined) {
    const x0 = T.bed - 0.02, x1 = -T.L / 2 + 0.01, bl = x0 - x1, bx = (x0 + x1) / 2;
    parts.push(new THREE.BoxGeometry(bl, 0.03, T.W - 0.02).translate(bx, 0.655, 0).toNonIndexed());
    for (const sz of [1, -1]) parts.push(new THREE.BoxGeometry(bl, 0.33, 0.035).translate(bx, 0.82, sz * (T.W / 2 - 0.02)).toNonIndexed());
    parts.push(new THREE.BoxGeometry(0.035, 0.33, T.W - 0.02).translate(x1 + 0.02, 0.82, 0).toNonIndexed());
    parts.push(new THREE.BoxGeometry(0.06, 0.62, T.W - 0.1).translate(x0 - 0.03, 0.96, 0).toNonIndexed());   // the guard behind the cab
  }
  for (const p of parts) { p.deleteAttribute('uv'); p.deleteAttribute('normal'); }
  const all = mergeGeometries(parts); all.computeVertexNormals();
  return all;
}

// number plates: an atlas of 16 (white private, yellow kei, green commercial), invented numbers
function plateAtlas() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d');
  for (let k = 0; k < 16; k++) {
    const x = (k % 4) * 256, y = Math.floor(k / 4) * 128, kind = k % 3;
    g.fillStyle = ['#f4f4ef', '#f2cf1d', '#1f6b3a'][kind]; g.fillRect(x + 4, y + 4, 248, 120);
    g.strokeStyle = '#333'; g.lineWidth = 4; g.strokeRect(x + 6, y + 6, 244, 116);
    g.fillStyle = kind === 2 ? '#f4f4ef' : '#1f5a32'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `700 30px ${FONT}`; g.fillText(`雨都 ${500 + k * 7}`, x + 128, y + 34);
    g.font = `800 54px ${FONT}`; g.fillText(`${'さあいうえか'[k % 6]} ${String(10 + k * 5).padStart(2, '0')}-${String(31 + k * 13).slice(-2)}`, x + 128, y + 86);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

function taxiSign() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 96; const g = c.getContext('2d');
  g.fillStyle = '#fff4c8'; g.fillRect(0, 0, 256, 96); g.fillStyle = '#c62828'; g.font = `900 44px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('TAXI 空車', 128, 52);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// the skin
function bodyMaterial(T, plates) {
  const m = new THREE.MeshPhysicalNodeMaterial({ clearcoat: 1, clearcoatRoughness: 0.07, side: THREE.DoubleSide });
  const g = positionGeometry, n = normalGeometry, az = abs(g.z), y = g.y, W2 = T.W / 2, L2 = T.L / 2;
  const paint = attribute('paint', 'vec3'), metal = attribute('metal', 'float'), seed = attribute('seed', 'float'), hazard = attribute('hazard', 'float'), lamps = attribute('lamps', 'float');
  const front = step(L2 - 0.16, g.x), back = step(g.x, -L2 + 0.16), end = max(front, back), side = step(0.55, abs(n.z));
  // glass: above the belt, not the roof (or the truck's bed), less the pillars and the belt's edge
  let pillar = float(0); for (const p of T.pillars) pillar = pillar.add(step(abs(g.x.sub(p)), 0.045).mul(side));
  let glass = step(T.belt + 0.035, y).mul(step(n.y, 0.82)).mul(float(1).sub(pillar.min(1)));
  if (T.bed !== undefined) glass = glass.mul(step(T.bed + 0.01, g.x));
  // lamps on the ends: a band under the belt, out at the corners; indicators at their inner ends; grille between at the front
  const band = ([y0, y1, z0, z1]) => step(y0, y).mul(step(y, y1)).mul(step(z0, az)).mul(step(az, z1));
  const lampBand = band(T.headLamp).mul(front).add(band(T.tailLamp).mul(back));
  const indicator = lampBand.mul(step(az, front.mul(T.headLamp[2] + 0.07).add(back.mul(T.tailLamp[2] + 0.05))));
  const grille = front.mul(step(T.headLamp[0] - 0.02, y)).mul(step(y, T.headLamp[1])).mul(step(az, T.headLamp[2] - 0.03));
  const bumper = end.mul(step(y, T.sill + 0.27)).max(step(y, T.sill + 0.06).mul(side));
  const plate = end.mul(step(az, 0.17)).mul(step(T.sill + 0.08, y)).mul(step(y, T.sill + 0.25));
  // door seams and handles on the sides, below the belt
  let seam = float(0), handle = float(0);
  for (const d of T.doors) { seam = seam.add(step(abs(g.x.sub(d)), 0.005)); handle = handle.add(step(abs(g.x.sub(d - 0.2)), 0.055).mul(step(abs(y.sub(T.belt - 0.1)), 0.016))); }
  seam = seam.add(step(abs(y.sub(T.belt - 0.015)), 0.003)).min(1).mul(side).mul(step(y, T.belt)); handle = handle.min(1).mul(side);
  // the plate's image
  const pu = g.z.mul(float(1).sub(front.mul(2))).add(0.17).div(0.34), pv = y.sub(T.sill + 0.08).div(0.17), cell = seed.mod(16);
  const plateC = texture(plates, vec2(pu.add(cell.mod(4)).div(4), float(1).sub(float(1).sub(pv).add(cell.div(4).floor()).div(4)))).rgb;
  // wet: beads standing on it, rivulets down the glass, grime low down
  const bead = float(1).sub(smoothstep(0.05, 0.13, mx_worley_noise_float(g.mul(38.0))));
  const rivulet = smoothstep(0.55, 0.85, mx_noise_float(vec3(g.x.mul(26.0), g.y.mul(2.0).add(time.mul(0.6)), g.z.mul(26.0))));
  const grime = smoothstep(T.sill + 0.4, T.sill, y).mul(0.55);
  let col = mix(paint, vec3(0.05, 0.04, 0.035), grime);
  col = mix(col, vec3(0.02, 0.021, 0.024), bumper);
  col = mix(col, vec3(0.008), seam.max(handle.mul(0.7)));
  col = mix(col, vec3(0.012, 0.012, 0.014).mul(step(0.5, fract(y.mul(60)))).add(0.006), grille);
  col = mix(col, plateC, plate);
  col = mix(col, vec3(0.03, 0.035, 0.04).mul(rivulet.mul(0.3).add(1)), glass);
  col = mix(col, mix(vec3(0.85), vec3(0.6, 0.05, 0.03), back), lampBand);
  m.colorNode = col;
  m.roughnessNode = mix(mix(mix(float(0.32), float(0.6), max(bumper, grime)), float(0.05), max(glass, bead)), float(0.4), plate);
  m.metalnessNode = mix(metal, float(0), max(max(glass, bumper), max(plate, lampBand)));
  m.clearcoatNode = float(1).sub(max(bumper, plate));
  // lamps: heads warm white, tails red, indicators amber (blinking on hazards)
  const blink = step(0.5, fract(time.mul(1.1).add(seed.mul(0.37)))).mul(hazard);
  const lens = smoothstep(0.0, 0.03, abs(fract(az.mul(14)).sub(0.5))).mul(0.3).add(0.7);
  const head = vec3(5.2, 4.9, 4.3).mul(lens).mul(lamps), tail = vec3(2.8, 0.06, 0.03).mul(lamps.mul(0.75).add(0.25)), amber = vec3(3.0, 1.1, 0.05).mul(blink);
  m.emissiveNode = mix(mix(head, tail, back), amber, indicator.mul(blink.max(back.mul(0)))).mul(lampBand).add(mix(head, tail, back).mul(lampBand).mul(indicator).mul(blink.oneMinus()).mul(0.15)).add(vec3(0.3, 0.32, 0.3).mul(plate).mul(back).mul(lamps));
  return m;
}

function wheelGeometry(R) {
  // the tyre: a lathe of its section round the axle (z); the rim: a dished disc with its spokes in the shader
  const prof = [[R * 0.62, -0.095], [R * 0.93, -0.1], [R, -0.07], [R, 0.07], [R * 0.93, 0.1], [R * 0.62, 0.095]].map(([r, z]) => new THREE.Vector2(r, z));
  const tyre = new THREE.LatheGeometry(prof, 24).rotateX(Math.PI / 2);
  const rim = new THREE.CylinderGeometry(R * 0.63, R * 0.63, 0.17, 24).rotateX(Math.PI / 2);
  const g = mergeGeometries([tyre.toNonIndexed(), rim.toNonIndexed()].map(p => { p.deleteAttribute('uv'); return p; }), true);
  return g;
}

// cars: [{ type, x, z, yaw, paint, metal, seed, hazard, lamps, speed? }], driving ones moved by step()
export function createCars(list, groundY, { shadows = false, beams = true, rain = null } = {}) {
  const group = new THREE.Group(); group.name = 'cars';
  const plates = plateAtlas(), byType = {}, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0);
  list.forEach((c, i) => (byType[c.type] ??= []).push(i));
  const meshes = [];
  for (const [type, ids] of Object.entries(byType)) {
    const T = TYPES[type], geo = bodyGeometry(T), n = ids.length;
    const A = { paint: new Float32Array(n * 3), metal: new Float32Array(n), seed: new Float32Array(n), hazard: new Float32Array(n), lamps: new Float32Array(n) };
    ids.forEach((id, k) => { const c = list[id]; A.paint.set(c.paint, k * 3); A.metal[k] = c.metal; A.seed[k] = c.seed; A.hazard[k] = c.hazard ? 1 : 0; A.lamps[k] = c.lamps ? 1 : 0; });
    for (const [k, arr] of Object.entries(A)) geo.setAttribute(k, new THREE.InstancedBufferAttribute(arr, k === 'paint' ? 3 : 1));
    const body = new THREE.InstancedMesh(geo, bodyMaterial(T, plates), n); body.castShadow = shadows; body.receiveShadow = true; body.frustumCulled = false; group.add(body);
    // extras: the taxi's roof sign, the truck's tarp over its load
    let extra = null;
    if (type === 'taxi') {
      const sm = new THREE.MeshStandardNodeMaterial({ roughness: 0.4 }), st = texture(taxiSign(), uv()); sm.colorNode = st.rgb; sm.emissiveNode = st.rgb.mul(1.4);
      extra = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.15, 0.44).translate(-0.2, 1.45 + 0.075, 0), sm, n);
    } else if (type === 'truck') {
      const tm = new THREE.MeshStandardNodeMaterial({ roughness: 0.55 }); tm.colorNode = mix(vec3(0.03, 0.12, 0.35), vec3(0.015, 0.05, 0.14), smoothstep(0.2, 0.8, mx_noise_float(positionGeometry.mul(6.0))));
      // the load: lumpy, a tarp drawn over it, ropes across it
      const tg = new THREE.BoxGeometry(1.75, 0.42, 1.28, 12, 4, 8), tp = tg.attributes.position;
      for (let i = 0; i < tp.count; i++) { const x = tp.getX(i), y = tp.getY(i), z = tp.getZ(i), top = (y + 0.21) / 0.42, bump = Math.sin(x * 4.1 + 1.3) * Math.sin(z * 5.3) * 0.07 + Math.sin(x * 9.7) * 0.02;
        tp.setXYZ(i, x * (1 - 0.06 * top), y + top * (bump + 0.05) - (Math.abs(z) > 0.6 ? 0.05 * top : 0), z * (1 - 0.1 * top * top)); }
      tg.computeVertexNormals(); tg.translate(-0.62, 0.88, 0);
      const rope = step(abs(fract(positionGeometry.x.mul(2.2).add(0.3)).sub(0.5)), 0.018);
      tm.colorNode = mix(tm.colorNode, vec3(0.6, 0.55, 0.42), rope);
      extra = new THREE.InstancedMesh(tg, tm, n);
    }
    if (extra) { extra.frustumCulled = false; extra.castShadow = shadows; group.add(extra); }
    const wheels = new THREE.InstancedMesh(wheelGeometry(T.R), [new THREE.MeshStandardNodeMaterial({ color: 0x111112, roughness: 0.75 }), (() => {
      const rm = new THREE.MeshStandardNodeMaterial({ metalness: 0.85, roughness: 0.3 }), g = positionGeometry, a = atan(g.y, g.x), r = length(g.xy).div(T.R * 0.63);
      rm.colorNode = mix(vec3(0.55, 0.56, 0.58), vec3(0.02), step(0.5, fract(a.mul(5 / (2 * Math.PI)))).mul(step(0.35, r)).mul(step(r, 0.85)).mul(step(0.06, abs(g.z))));
      return rm; })()], n * 4);
    wheels.frustumCulled = false; wheels.castShadow = shadows; group.add(wheels);
    meshes.push({ T, ids, body, extra, wheels });
  }
  // beams through the rain, one wide cone ahead of each car whose lamps are on
  const lit = list.filter(c => c.lamps), beamMesh = beams && lit.length ? (() => {
    const geo = new THREE.ConeGeometry(2.0, 11, 24, 1, true).translate(0, -5.5, 0).rotateZ(Math.PI / 2);   // tip at the origin, opening along +x
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const Vd = normalize(cameraPosition.sub(positionWorld)), facing = pow(abs(dot(normalWorld, Vd)), 1.5), along = positionGeometry.x.div(11);
    const near = smoothstep(2.0, 6.0, distance(cameraPosition, positionWorld));
    m.colorNode = vec3(0.95, 0.92, 0.85).mul(facing).mul(pow(float(1).sub(along), 2.0)).mul(near).mul((rain ?? float(1)).mul(0.8).add(0.2)).mul(0.09);
    const b = new THREE.InstancedMesh(geo, m, lit.length); b.frustumCulled = false; b.renderOrder = 11; group.add(b); return b;
  })() : null;
  // their pools of light on the road, for the ground's shader
  const MAXL = 64, poolData = Array.from({ length: MAXL }, () => new THREE.Vector4(0, 0, 0, 0)), pools = uniformArray(poolData, 'vec4'), poolCount = uniform(0, 'int');
  const lightsNode = Fn(([p]) => {
    const acc = float(0).toVar();
    Loop(poolCount, ({ i }) => {
      const c = pools.element(i), d = vec2(p.x.sub(c.x), p.z.sub(c.y)), along = dot(d, vec2(c.z, c.w)), across = abs(d.x.mul(c.w).sub(d.y.mul(c.z)));
      acc.addAssign(step(0.0, along).mul(exp(along.mul(-0.16))).mul(smoothstep(along.mul(0.32).add(0.9), along.mul(0.1), across)));
    });
    return vec3(1.0, 0.92, 0.78).mul(acc).mul(0.5);
  });
  const W4 = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  function place(t) {
    let li = 0, pi = 0;
    for (const { T, ids, body, extra, wheels } of meshes) {
      ids.forEach((id, k) => {
        const c = list[id], y = groundY(c.x, c.z), s = c.scale ?? 1;
        Q.setFromAxisAngle(UP, c.yaw); V.set(c.x, y, c.z); S.setScalar(s);
        body.setMatrixAt(k, M.compose(V, Q, S)); extra?.setMatrixAt(k, M);
        const spin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -(c.roll ?? 0) / T.R);
        W4.forEach(([fx, fz], w) => { const p = new THREE.Vector3(fx * T.wb, T.R, fz * (T.W / 2 - 0.13)).multiplyScalar(s).applyQuaternion(Q).add(V); wheels.setMatrixAt(k * 4 + w, M.compose(p, Q.clone().multiply(spin), S)); });
        if (c.lamps) {
          const fwd = new THREE.Vector3(1, 0, 0).applyQuaternion(Q), tip = fwd.clone().multiplyScalar(T.L / 2 * s).add(V); tip.y += (T.belt - 0.15) * s;
          beamMesh?.setMatrixAt(li++, M.compose(tip, Q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.07)), S.setScalar(c.beam ?? 1)));
          if (pi < MAXL) poolData[pi++].set(tip.x, tip.z, fwd.x, fwd.z);
        }
      });
      body.instanceMatrix.needsUpdate = wheels.instanceMatrix.needsUpdate = true; if (extra) extra.instanceMatrix.needsUpdate = true;
    }
    if (beamMesh) beamMesh.instanceMatrix.needsUpdate = true;
    poolCount.value = pi;
  }
  place(0);
  return { group, lightsNode, place, cars: list };
}
