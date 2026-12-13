// Window air conditioners: a share of the plain street-facing windows (not behind a grille, not a bay; the facade's
// sillKind) has one sitting on its sill, half out over the street on two brackets: a painted steel case with vents in
// its sides and top (older ones yellowed, rusting from the bottom), a louvred grille in front beside its control strip
// and a small light, folding panels filling the window either side, the sash let down onto it. Below each, a rust-brown
// streak down the wall; from each, a drip (handed to the water particles). All instanced.
import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { positionGeometry, positionWorld, uv, vec3, float, mix, smoothstep, fract, step, abs, mx_noise_float, attribute } from 'three/tsl';

const RECESS = 0.16;   // the facade's window recess: a sill's anchor is halfway in, the glass 8 cm behind it, the wall face 8 cm out
const hash2 = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
const TINTS = [[0.8, 0.79, 0.74], [0.74, 0.68, 0.56], [0.58, 0.59, 0.6], [0.72, 0.66, 0.5], [0.84, 0.84, 0.82]];

// which sills get a unit: plain windows on the street walls above the ground floor, fewer higher up, never where the
// pots stand (models.js takes the hash below 0.2) or over a unit hung on the wall
export function pickWindows(manifest, groundAt) {
  const S = manifest.sills ?? [], K = manifest.sillKind ?? [], U = manifest.units ?? [], picks = [];
  for (let i = 0, k = 0; k < S.length; k += 7, i++) {
    const [x, y, z, nx, nz, w] = S.slice(k, k + 7);
    if (K[i] !== 0 || w < 0.78 || !(Math.abs(x) < 7.5 && Math.abs(nx) > 0.9 && Math.sign(nx) === -Math.sign(x))) continue;
    const rise = y - groundAt(x, z), h = hash2(x, z + y), share = rise < 16 ? 0.32 : rise < 30 ? 0.24 : 0.12;
    if (rise < 3 || h < 0.2 || h > 0.2 + share) continue;
    let clash = false;
    for (let j = 0; j < U.length && !clash; j += 6) clash = Math.abs(U[j] - x) + Math.abs(U[j + 2] - z) < w && U[j + 1] < y && y - U[j + 1] < 1.2;
    if (!clash) picks.push({ x, y, z, nx, nz, w, r: hash2(z, x) });
  }
  return picks;
}

// the louvred grille (in a unit square, scaled per unit): a frame and nine slats tilted down
function grilleGeometry() {
  const parts = [];
  for (const [x, y, w, h] of [[0, 0.47, 1, 0.06], [0, -0.47, 1, 0.06], [-0.48, 0, 0.04, 1], [0.48, 0, 0.04, 1]]) parts.push(new THREE.BoxGeometry(w, h, 1).translate(x, y, 0));
  for (let k = 0; k < 9; k++) parts.push(new THREE.BoxGeometry(0.94, 0.07, 0.7).rotateX(-0.55).translate(0, -0.4 + k * 0.1, -0.1));
  return mergeGeometries(parts.map(p => p.toNonIndexed()));
}

// the folding panel: a pleated strip in a unit square, ten pleats deep in z
function pleatGeometry(pleats = 10) {
  const pos = [];
  for (let i = 0; i < pleats * 2; i++) {
    const x0 = -0.5 + i / (pleats * 2), x1 = -0.5 + (i + 1) / (pleats * 2), z0 = i % 2 ? 0.5 : -0.5, z1 = i % 2 ? -0.5 : 0.5;
    pos.push(x0, -0.5, z0, x1, -0.5, z1, x1, 0.5, z1, x0, -0.5, z0, x1, 0.5, z1, x0, 0.5, z0);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return g;
}

export function windowUnits(manifest, groundAt) {
  const picks = pickWindows(manifest, groundAt), n = picks.length, group = new THREE.Group(); group.name = 'window_units';
  if (!n) return { group, drips: [], count: 0 };
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), QX = new THREE.Quaternion(), V = new THREE.Vector3(), SC = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
  const mesh = (geo, mat, count, name, attrs = {}) => {
    for (const [k, [arr, size]] of Object.entries(attrs)) geo.setAttribute(k, new THREE.InstancedBufferAttribute(arr, size));
    const m = new THREE.InstancedMesh(geo, mat, count); m.name = name; m.frustumCulled = false; m.receiveShadow = true; group.add(m); return m;
  };

  // the case: painted steel; vents in the outer part of its sides and top; dark behind the grille; grime and rust from the bottom
  const tint = new Float32Array(n * 3), age = new Float32Array(n), gtint = new Float32Array(n * 3);
  const caseM = new THREE.MeshStandardNodeMaterial({ metalness: 0.15 });
  {
    const g = positionGeometry, t = attribute('tint', 'vec3'), a = attribute('age', 'float');
    const outer = step(0.02, g.z);
    const sideVent = step(0.47, abs(g.x)).mul(outer).mul(step(abs(g.y), 0.34)).mul(step(0.5, fract(g.y.mul(11)))).mul(step(0.14, fract(g.z.mul(5)))).mul(step(fract(g.z.mul(5)), 0.86));
    const topVent = step(0.47, g.y).mul(outer).mul(step(abs(g.x), 0.42)).mul(step(0.5, fract(g.z.mul(13)))).mul(step(0.1, fract(g.x.mul(4)))).mul(step(fract(g.x.mul(4)), 0.9));
    const vent = sideVent.add(topVent).min(1.0), front = step(0.47, g.z);
    const n1 = mx_noise_float(positionWorld.mul(7.0)), n2 = mx_noise_float(vec3(g.x.mul(30), g.y.mul(2.5), g.z.mul(30)));
    const rust = smoothstep(0.5, 0.85, n1.mul(0.5).add(float(0.1).sub(g.y).mul(0.9)).add(a.mul(0.5))).mul(a);
    const paint = t.mul(mix(float(0.55), float(1.0), smoothstep(-0.5, 0.05, g.y))).mul(n2.mul(0.08).add(0.95)).mul(a.mul(-0.2).add(1.0));
    caseM.colorNode = mix(mix(paint, vec3(0.2, 0.08, 0.03), rust), vec3(0.015), vent.max(front.mul(0.85)));
    caseM.roughnessNode = mix(mix(mix(float(0.42), float(0.22), step(0.47, g.y)), float(0.85), rust), float(0.9), vent);
  }
  const cases = mesh(new RoundedBoxGeometry(1, 1, 1, 2, 0.04), caseM, n, 'ac_case', { tint: [tint, 3], age: [age, 1] });
  cases.castShadow = true;

  const grM = new THREE.MeshStandardNodeMaterial({ roughness: 0.5 }); grM.colorNode = attribute('gtint', 'vec3');
  const grilles = mesh(grilleGeometry(), grM, n, 'ac_grille', { gtint: [gtint, 3] });
  const stripM = new THREE.MeshStandardNodeMaterial({ color: 0x1a1b1d, roughness: 0.35 });
  const strips = mesh(new THREE.BoxGeometry(1, 1, 1), stripM, n, 'ac_strip');
  const ledC = new Float32Array(n * 3), ledM = new THREE.MeshBasicNodeMaterial(); ledM.colorNode = attribute('ledc', 'vec3');
  const leds = mesh(new THREE.SphereGeometry(0.008, 6, 4), ledM, n, 'ac_led', { ledc: [ledC, 3] });
  const pleatM = new THREE.MeshStandardNodeMaterial({ color: 0xc9c4b8, roughness: 0.55, side: THREE.DoubleSide });
  const pleats = mesh(pleatGeometry(), pleatM, n * 2, 'ac_panels');
  const sashM = new THREE.MeshStandardNodeMaterial({ color: 0x8d8a84, roughness: 0.5 });
  const sashes = mesh(new THREE.BoxGeometry(1, 1, 1), sashM, n, 'ac_sash');
  const brM = new THREE.MeshStandardNodeMaterial({ metalness: 0.4, roughness: 0.7 });
  brM.colorNode = mix(vec3(0.05, 0.045, 0.04), vec3(0.16, 0.06, 0.02), smoothstep(0.1, 0.6, mx_noise_float(positionWorld.mul(9.0))));
  const brackets = mesh(new THREE.BoxGeometry(1, 1, 1), brM, n * 4, 'ac_brackets');

  // the streak down the wall beneath: dirty water's tracks, darkest at the top
  const sseed = new Float32Array(n), stM = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  {
    const su = uv(), sd = attribute('sseed', 'float');
    const tracks = smoothstep(0.3, 0.75, mx_noise_float(vec3(su.x.mul(7).add(sd), su.y.mul(1.3), sd.mul(0.37))).mul(0.6).add(mx_noise_float(vec3(su.x.mul(19).add(sd), su.y.mul(0.6), 2.0)).mul(0.4)).add(0.3));
    stM.colorNode = vec3(0.05, 0.032, 0.02);
    stM.opacityNode = tracks.mul(0.6).add(0.12).mul(smoothstep(0.0, 0.3, su.x)).mul(smoothstep(1.0, 0.7, su.x)).mul(smoothstep(0.0, 0.9, su.y)).mul(0.62);
  }
  const streaks = mesh(new THREE.PlaneGeometry(1, 1), stM, n, 'ac_streaks', { sseed: [sseed, 1] });
  streaks.receiveShadow = false;

  const drips = [];
  picks.forEach((p, k) => {
    const big = p.r > 0.5, W = Math.min(big ? 0.7 : 0.58, p.w - 0.22), H = big ? 0.43 : 0.37, D = big ? 0.62 : 0.54;
    const off = (hash2(p.x * 3.1, p.z * 0.7) - 0.5) * Math.max(0, p.w - W - 0.26);
    const wall = RECESS / 2, out = D * 0.55, front = wall + out, cz = front - D / 2, side = p.r * 7 % 1 < 0.5 ? -1 : 1;
    Q.setFromAxisAngle(UP, Math.atan2(p.nx, p.nz));
    const T = new THREE.Vector3(p.nz, 0, -p.nx), N = new THREE.Vector3(p.nx, 0, p.nz), A = new THREE.Vector3(p.x, p.y, p.z);
    const at = (lx, ly, lz) => V.copy(A).addScaledVector(T, lx).addScaledVector(N, lz).setY(p.y + ly);
    const put = (im, i, lx, ly, lz, sx, sy, sz, q = Q) => im.setMatrixAt(i, M.compose(at(lx, ly, lz), q, SC.set(sx, sy, sz)));
    put(cases, k, off, H / 2 + 0.004, cz, W, H, D);
    const gw = W * 0.7, gx = off - W / 2 + 0.03 + gw / 2, sw = W * 0.2, sx = off + W / 2 - 0.025 - sw / 2;
    put(grilles, k, gx, H * 0.5, front + 0.018, gw, H * 0.8, 0.03);
    put(strips, k, sx, H * 0.5, front + 0.006, sw, H * 0.8, 0.012);
    put(leds, k, sx + sw * 0.25, H * 0.82, front + 0.013, 1, 1, 1);
    const lw = off - W / 2 + p.w / 2, rw = p.w / 2 - off - W / 2;
    put(pleats, k * 2, -p.w / 2 + lw / 2, H / 2, -wall + 0.02, Math.max(lw, 0.001), H, 0.018);
    put(pleats, k * 2 + 1, off + W / 2 + rw / 2, H / 2, -wall + 0.02, Math.max(rw, 0.001), H, 0.018);
    put(sashes, k, 0, H + 0.03, -wall + 0.02, p.w, 0.06, 0.045);
    for (const [j, s] of [[0, -1], [1, 1]]) {
      const bx = off + s * (W / 2 - 0.07), armL = front - 0.03 - wall, dy = 0.33, dz = front - 0.06 - wall, braceL = Math.hypot(dy, dz);
      put(brackets, k * 4 + j * 2, bx, -0.018, wall + armL / 2, 0.032, 0.032, armL);
      QX.setFromAxisAngle(X, -Math.atan2(dy, dz)).premultiply(Q);
      put(brackets, k * 4 + j * 2 + 1, bx, -0.36 + dy / 2, wall + dz / 2, 0.028, 0.028, braceL, QX);
    }
    const dx = off + side * (W / 2 - 0.06);
    put(streaks, k, dx, -0.7, wall + 0.004, 0.42, 1.1, 1);
    drips.push(at(dx, -0.02, wall + out * 0.6).toArray());
    tint.set(TINTS[Math.floor(p.r * 97) % TINTS.length], k * 3);
    gtint.set(TINTS[Math.floor(p.r * 97) % TINTS.length].map(c => Math.min(1, c * 1.06)), k * 3);
    age[k] = hash2(p.y, p.x * 5);
    const lc = p.r * 13 % 1; ledC.set(lc < 0.45 ? [0.1, 2.2, 0.35] : lc < 0.7 ? [2.4, 0.9, 0.05] : lc < 0.8 ? [2.4, 0.08, 0.05] : [0.02, 0.02, 0.02], k * 3);
    sseed[k] = p.r * 40;
  });
  return { group, drips, count: n };
}
