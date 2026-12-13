// Chinese lanterns on the strings over the street and the alley (they hang from the cable solver's nodes and swing):
//   the body: red paper stretched on sixteen bamboo ribs, bulging between them, lit by a bulb inside (brightest at its
//     middle, the ribs dark lines across the glow, the paper's fibres in it), gold bands near the ends, a black character
//     brushed on each side (福 fortune, 喜 joy, 春 spring, 祥 luck, 酒 wine, 茶 tea);
//   black lacquered caps with gold rims, a hook and cord up to the string;
//   a red silk tassel under each, on its own spring, swinging behind the lantern as it moves.
import * as THREE from 'three/webgpu';
import { positionGeometry, attribute, vec2, vec3, float, mix, step, smoothstep, abs, fract, atan, texture, mx_noise_float, time, hash, sin, cos, pow, length } from 'three/tsl';

const CHARS = ['福', '喜', '春', '祥', '酒', '茶'];
const RAD = 0.19, HGT = 0.4, RIBS = 16;

function charAtlas() {
  const c = document.createElement('canvas'); c.width = 256 * CHARS.length; c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#000'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 200px "Hiragino Mincho ProN", "Songti SC", "Hiragino Sans", serif';
  CHARS.forEach((ch, k) => g.fillText(ch, k * 256 + 128, 136));
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t;
}

// the paper body: a lathe of the lantern's profile, pushed out between the ribs
function bodyGeometry() {
  const prof = [];
  for (let k = 0; k <= 24; k++) { const t = k / 24, y = (t - 0.5) * HGT, r = RAD * Math.pow(Math.sin(Math.PI * (0.08 + 0.84 * t)), 0.7); prof.push(new THREE.Vector2(Math.max(0.05, r), y)); }
  const g = new THREE.LatheGeometry(prof, RIBS * 6), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), y = p.getY(i), a = Math.atan2(z, x), bulge = 1 + 0.045 * Math.abs(Math.sin(a * RIBS / 2)), sag = 1 - 0.5 * Math.pow(2 * y / HGT, 2);
    const s = 1 + (bulge - 1) * Math.max(0, sag);
    p.setXYZ(i, x * s, y, z * s);
  }
  g.computeVertexNormals(); return g;
}

export function buildLanterns(plan, cables) {
  const group = new THREE.Group(); group.name = 'lanterns';
  const list = [];
  for (const c of plan.LANTERN_LINES ?? []) { const n = plan.CABLE_LANTERNS?.[c] ?? 8; for (let j = 0; j < n; j++) list.push({ c, f: (j + 1) / (n + 1), ch: (c * 7 + j * 3) % CHARS.length, flick: ((c * 13 + j * 5) % 11) === 0 }); }
  const n = list.length; if (!n) return { group, positions: [], step() {} };
  const atlas = charAtlas(), chA = new Float32Array(n), flA = new Float32Array(n);
  list.forEach((L, k) => { chA[k] = L.ch; flA[k] = L.flick ? 1 : 0; });
  // the paper
  const body = bodyGeometry(); body.setAttribute('ch', new THREE.InstancedBufferAttribute(chA, 1)); body.setAttribute('fl', new THREE.InstancedBufferAttribute(flA, 1));
  const pm = new THREE.MeshStandardNodeMaterial({ roughness: 0.55 });
  {
    const g = positionGeometry, a = atan(g.z, g.x), u = a.div(Math.PI * 2).add(0.5), v = g.y.div(HGT).add(0.5);
    const rib = smoothstep(0.035, 0.0, abs(fract(u.mul(RIBS)).sub(0.5).mul(2).oneMinus()));   // dark lines where the ribs are
    const band = step(abs(v.sub(0.14)), 0.03).add(step(abs(v.sub(0.86)), 0.03)).min(1);
    // a character on each side: two cells round the lantern
    const cu = fract(u.mul(2)), inChar = step(0.2, cu).mul(step(cu, 0.8)).mul(step(0.22, v)).mul(step(v, 0.78));
    const ch = attribute('ch', 'float'), ink = texture(atlas, vec2(cu.sub(0.2).div(0.6).add(ch).div(CHARS.length), float(1).sub(v.sub(0.22).div(0.56)))).r;
    const fibre = mx_noise_float(vec3(u.mul(120), v.mul(40), 0.0)).mul(0.12).add(0.94);
    const fl = attribute('fl', 'float'), flicker = mix(float(1), step(0.12, hash(time.mul(14).floor().add(ch))).mul(0.7).add(0.3), fl);
    const glow = pow(float(1).sub(abs(v.sub(0.5)).mul(1.7)), 1.5).mul(0.85).add(0.15);
    const lit = mix(vec3(1.9, 0.16, 0.05), vec3(2.6, 0.62, 0.14), glow.mul(glow)).mul(glow).mul(fibre).mul(rib.mul(-0.7).add(1)).mul(flicker);
    const inkMask = inChar.mul(float(1).sub(ink));
    pm.colorNode = mix(mix(vec3(0.5, 0.04, 0.03), vec3(0.75, 0.55, 0.12), band), vec3(0.01), inkMask);
    pm.emissiveNode = mix(mix(lit, vec3(1.9, 1.05, 0.25).mul(glow).mul(flicker), band), vec3(0.03, 0.0, 0.0), inkMask);
  }
  const bodies = new THREE.InstancedMesh(body, pm, n); bodies.frustumCulled = false; group.add(bodies);
  // caps, gold rims, hooks
  const lacquer = new THREE.MeshPhysicalNodeMaterial({ color: 0x0a0605, roughness: 0.25, clearcoat: 1 }), gold = new THREE.MeshStandardNodeMaterial({ color: 0xb8892c, roughness: 0.35, metalness: 0.9 });
  const capGeo = new THREE.CylinderGeometry(0.085, 0.095, 0.045, 24), rimGeo = new THREE.TorusGeometry(0.093, 0.008, 6, 24).rotateX(Math.PI / 2), hookGeo = new THREE.TorusGeometry(0.03, 0.005, 6, 16);
  const caps = new THREE.InstancedMesh(capGeo, lacquer, n * 2), rims = new THREE.InstancedMesh(rimGeo, gold, n * 2), hooks = new THREE.InstancedMesh(hookGeo, gold, n);
  // the cord from the string, and the tassel: a knot, then a fall of silk threads (a fringe of strips round a cone)
  const cordGeo = new THREE.CylinderGeometry(0.004, 0.004, 1, 5).translate(0, 0.5, 0);
  const tasselGeo = (() => {
    const parts = [new THREE.SphereGeometry(0.03, 12, 8).translate(0, -0.03, 0)];
    for (let k = 0; k < 28; k++) { const a = k / 28 * Math.PI * 2, r = 0.012 + (k % 3) * 0.006; parts.push(new THREE.BoxGeometry(0.006, 0.26 + (k % 5) * 0.01, 0.002).translate(Math.cos(a) * r, -0.19, Math.sin(a) * r).rotateY(-a)); }
    const pos = []; for (const p of parts) { const q = p.toNonIndexed(); pos.push(...q.attributes.position.array); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
  })();
  const silk = new THREE.MeshStandardNodeMaterial({ color: 0x8a0a0a, roughness: 0.45, side: THREE.DoubleSide }); silk.emissiveNode = vec3(0.25, 0.02, 0.01);
  const cords = new THREE.InstancedMesh(cordGeo, silk, n), tassels = new THREE.InstancedMesh(tasselGeo, silk, n);
  for (const m of [caps, rims, hooks, cords, tassels]) { m.frustumCulled = false; group.add(m); }
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0);
  const state = list.map(() => ({ p: null, v: new THREE.Vector3(), tilt: new THREE.Vector2(), tv: new THREE.Vector2() }));
  const positions = list.map(() => new THREE.Vector3());
  return {
    group, positions,
    step(t, dt = 1 / 60) {
      list.forEach((L, k) => {
        const a = cables.along(L.c, L.f); if (!a) return;
        const s = state[k], top = V.set(a[0], a[1], a[2]), drop = 0.1, c = new THREE.Vector3(top.x, top.y - drop - 0.03 - HGT / 2, top.z);
        if (!s.p) s.p = c.clone();
        const vel = c.clone().sub(s.p).divideScalar(dt); s.p.copy(c);
        // the tassel lags the lantern: a damped spring on its tilt, pushed by the lantern's acceleration
        const acc = vel.clone().sub(s.v).divideScalar(dt); s.v.copy(vel);
        s.tv.x += (-acc.x * 0.02 - 18 * s.tilt.x - 2.2 * s.tv.x) * dt; s.tv.y += (-acc.z * 0.02 - 18 * s.tilt.y - 2.2 * s.tv.y) * dt;
        s.tilt.addScaledVector(s.tv, dt); s.tilt.clampScalar(-0.6, 0.6);
        Q.setFromAxisAngle(UP, k * 1.3 + Math.sin(t * 0.4 + k) * 0.15);
        bodies.setMatrixAt(k, M.compose(c, Q, S));
        caps.setMatrixAt(k * 2, M.compose(V.set(c.x, c.y + HGT / 2 + 0.01, c.z), Q, S)); caps.setMatrixAt(k * 2 + 1, M.compose(V.set(c.x, c.y - HGT / 2 - 0.01, c.z), Q, S));
        rims.setMatrixAt(k * 2, M.compose(V.set(c.x, c.y + HGT / 2 - 0.012, c.z), Q, S)); rims.setMatrixAt(k * 2 + 1, M.compose(V.set(c.x, c.y - HGT / 2 + 0.012, c.z), Q, S));
        hooks.setMatrixAt(k, M.compose(V.set(c.x, c.y + HGT / 2 + 0.06, c.z), Q, S));
        cords.setMatrixAt(k, M.compose(V.set(c.x, c.y + HGT / 2 + 0.085, c.z), Q, S.set(1, Math.max(0.01, top.y - (c.y + HGT / 2 + 0.085)), 1))); S.set(1, 1, 1);
        const tq = new THREE.Quaternion().setFromEuler(new THREE.Euler(s.tilt.y, 0, -s.tilt.x));
        tassels.setMatrixAt(k, M.compose(V.set(c.x, c.y - HGT / 2 - 0.03, c.z), tq, S));
        positions[k].copy(c);
      });
      for (const m of [bodies, caps, rims, hooks, cords, tassels]) m.instanceMatrix.needsUpdate = true;
    },
  };
}
