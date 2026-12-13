// The city all round the block, from the plan's skyline (1,600 towers out to a kilometre) and its cross streets:
//   towers: one instanced box each, the shader drawing its windows (homes lit room by room, warm, some with blinds or a TV;
//     offices lit floor by floor; shops at street level in neon tints) and a floodlit crown on some of the tall ones;
//   the ground beyond the block: wet streets that mirror the city (SSR), lamp pools, lane markings;
//   street lamps along the continued street and the cross streets; blade signs on the continued street's front row;
//   signs on some roofs; red aircraft lights; cars driving the cross streets and the far street;
//   and the sky: dark overhead, the low cloud lit from below by the city, flaring with the lightning.
// Everything far is hazed toward the city's glow by distance, warm near the ground.
import * as THREE from 'three/webgpu';
import { createCars } from './cars.js';
import { attribute, positionWorld, normalWorld, cameraPosition, vec2, vec3, float, floor, fract, step, hash, mix, smoothstep, abs, select, length, exp, time, uniform, normalize, mx_noise_float, max, pow, positionLocal, uv } from 'three/tsl';

const lerp = (a, b, t) => mix(float(a), float(b), t);
const rnd = s => { const v = Math.sin(s * 12.9898) * 43758.5453; return v - Math.floor(v); };

export function buildSkyline(manifest, { groundAt = null, rain = null } = {}) {
  const plan = manifest.plan, S = plan.SKYLINE ?? [], n = S.length, group = new THREE.Group(); group.name = 'skyline';
  const { HALF = 31.87, FALL = 0.012, ROAD = 3.5, CROSS = { z: 36, half: 4 } } = plan;
  const groundY = z => Math.min(0.85, Math.max(-0.6, FALL * (z + plan.BLOCK))) - 0.03;
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), SC = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const instanced = (geo, mat, count, name, attrs = {}) => {
    for (const [k, [arr, size]] of Object.entries(attrs)) geo.setAttribute(k, new THREE.InstancedBufferAttribute(arr, size));
    const m = new THREE.InstancedMesh(geo, mat, count); m.name = name; m.frustumCulled = false; group.add(m); return m;
  };

  // the city's glow: what the air turns everything far into
  const flash = uniform(0);
  const hazeAt = p => mix(vec3(0.15, 0.075, 0.1), vec3(0.045, 0.032, 0.075), smoothstep(0.0, 220.0, p.y)).add(vec3(0.1, 0.11, 0.14).mul(flash));
  const hazeOf = (k = 0.0026) => float(1).sub(exp(length(positionWorld.sub(cameraPosition)).mul(-k))).mul(0.93);
  const hazed = (c, k) => mix(c, hazeAt(positionWorld), hazeOf(k));

  // ---- towers ----
  const seedA = new Float32Array(n), hA = new Float32Array(n);
  const tm = new THREE.MeshBasicNodeMaterial({ fog: false });
  {
    const seed = attribute('bseed', 'float'), bh = attribute('bh', 'float');
    const hs = hash(seed.mul(0.0137)), hs2 = hash(seed.mul(0.311)), hs3 = hash(seed.mul(0.71).add(3.1));
    const p = positionWorld, nrm = normalWorld, roof = step(0.5, nrm.y);
    const office = step(0.72, hs);
    const along = select(abs(nrm.x).greaterThan(0.5), p.z, p.x);
    const cw = mix(lerp(1.5, 2.5, hs), float(3.0), office), fh = mix(lerp(3.0, 3.6, hs2), float(3.9), office);
    const level = floor(p.y.div(fh)), col = floor(along.div(cw)), fu = fract(along.div(cw)), fv = fract(p.y.div(fh));
    const shopFloor = step(-0.5, level).mul(step(level, 0.5));
    const cid = level.mul(17.3).add(col.mul(3.7)).add(seed), h1 = hash(cid), h2 = hash(cid.add(11.1)), h3 = hash(cid.add(23.7)), h4 = hash(cid.add(5.3));
    // the pane within its cell: homes have frames and a mullion, offices nearly a curtain wall, shops a wide front
    const u0 = mix(mix(float(0.16), float(0.04), office), float(0.05), shopFloor), v0 = mix(mix(float(0.26), float(0.12), office), float(0.08), shopFloor), v1 = mix(mix(float(0.84), float(0.92), office), float(0.78), shopFloor);
    const mull = step(0.47, fu).mul(step(fu, 0.53)).mul(office.oneMinus()).mul(shopFloor.oneMinus());
    const pane = step(u0, fu).mul(step(fu, float(1).sub(u0))).mul(step(v0, fv)).mul(step(fv, v1)).mul(mull.oneMinus()).mul(roof.oneMinus());
    // what is lit
    const share = lerp(0.2, 0.48, hs2);
    const lit = mix(mix(step(h1, share), step(hash(level.mul(9.1).add(seed.mul(0.7))), 0.55).mul(step(0.08, h1)), office), step(h1, 0.65), shopFloor);
    // a lit home: warm, some cool white, the ceiling lamp brightest at the top, furniture dark at the sill, blinds half down on some,
    // a TV flickering blue in a few
    const vv = smoothstep(v0, v1, fv);
    let home = mix(mix(vec3(1.0, 0.58, 0.28), vec3(1.0, 0.76, 0.48), h2), vec3(0.82, 0.88, 1.0), step(0.82, h2)).mul(vv.mul(0.45).add(0.55)).mul(lerp(0.45, 0.95, h3));
    home = home.mul(mix(float(1), float(0.4), step(fv, v0.add(h2.mul(0.16)))));
    const blind = step(h4, 0.35).mul(step(mix(v0, v1, hash(cid.add(7.7))), fv));
    home = mix(home, home.mul(0.45).mul(step(0.45, fract(fv.mul(36))).mul(0.3).add(0.7)), blind);
    const tv = step(0.975, h3).mul(step(fu, 0.5).mul(0.4).add(0.6));
    home = mix(home, vec3(0.25, 0.42, 1.0).mul(hash(floor(time.mul(6)).add(h1.mul(50))).mul(0.6).add(0.3)), tv);
    const desk = vec3(0.62, 0.76, 1.0).mul(lerp(0.55, 0.8, h3)).mul(step(0.12, fract(fu.mul(4))).mul(0.25).add(0.75));
    const shop = mix(mix(vec3(1.0, 0.35, 0.8), vec3(0.3, 0.9, 1.0), step(0.33, h2)), vec3(1.0, 0.7, 0.4), step(0.66, h2)).mul(lerp(0.3, 0.75, h3)).mul(vv.mul(0.6).add(0.4)).mul(step(0.3, fract(fu.mul(3.0).add(h4))).mul(0.5).add(0.5));
    const lightC = mix(mix(home, desk, office), shop, shopFloor);
    const glass = mix(vec3(0.02, 0.019, 0.026), vec3(0.014, 0.018, 0.028), office).mul(fv.mul(0.6).add(0.7));
    const wallPal = mix(mix(vec3(0.03, 0.03, 0.032), vec3(0.036, 0.022, 0.018), step(0.35, hs3)), vec3(0.05, 0.047, 0.044), step(0.7, hs3));
    const wall = mix(wallPal, vec3(0.012, 0.016, 0.024), office).mul(mix(float(1), float(1.35), step(fv, 0.1))).mul(smoothstep(0.0, 8.0, p.y).mul(0.3).add(0.7)).mul(roof.mul(-0.3).add(1.0));
    let c = mix(wall, mix(glass, lightC, lit), pane);
    // a floodlit crown on some tall towers
    const crownC = mix(mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.3, 0.75), step(0.6, hs2)), vec3(0.3, 0.85, 1.0), step(0.85, hs2));
    c = c.add(crownC.mul(step(110, bh).mul(step(0.45, hs3)).mul(smoothstep(bh.sub(16), bh, p.y)).mul(roof.oneMinus()).mul(0.35)));
    tm.colorNode = hazed(c);
  }
  const towers = instanced(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), tm, n, 'skyline_towers', { bseed: [seedA, 1], bh: [hA, 1] });
  S.forEach(([x, z, w, d, h, sd], k) => { towers.setMatrixAt(k, M.compose(V.set(x, -1, z), Q.identity(), SC.set(w, h + 1, d))); seedA[k] = sd; hA[k] = h; });

  // ---- cars: traffic along the plan's lanes, parked ones along the far street, two in the block itself ----
  const nearGround = (x, z) => (groundAt && Math.abs(x) < 22 && Math.abs(z) < HALF) ? groundAt(x, z) : groundY(z);
  const KINDS = ['taxi', 'taxi', 'taxi', 'van', 'van', 'truck', 'compact', 'compact', 'compact', 'compact'];
  const PAINT = { taxi: [[0.52, 0.3, 0.015], [0.01, 0.01, 0.012], [0.04, 0.16, 0.07], [0.55, 0.12, 0.02]], van: [[0.72, 0.72, 0.7], [0.4, 0.42, 0.44], [0.3, 0.45, 0.6]], truck: [[0.75, 0.75, 0.73], [0.6, 0.6, 0.58]], compact: [[0.45, 0.02, 0.02], [0.02, 0.04, 0.12], [0.42, 0.43, 0.45], [0.012, 0.012, 0.013], [0.7, 0.68, 0.64], [0.1, 0.25, 0.2]] };
  const carOf = (k, extra) => { const type = KINDS[Math.floor(rnd(k * 3.7 + 1) * KINDS.length)], P = PAINT[type][Math.floor(rnd(k * 5.3 + 2) * PAINT[type].length)];
    return { type, paint: P, metal: rnd(k * 2.9) < 0.4 ? 0.55 : 0.05, seed: k, hazard: false, lamps: true, roll: 0, x: 0, z: 0, yaw: 0, ...extra }; };
  const carList = [], drivers = [];
  (plan.CAR_LANES ?? []).forEach(([axis, off, dir, from, to, count], li) => {
    const lo = Math.min(from, to), len = Math.abs(to - from), v = 8.5 + (li % 3) * 1.6;
    for (let k = 0; k < count; k++) { const c = carOf(carList.length); carList.push(c); drivers.push({ c, axis, off, dir, lo, len, v, s: ((k + rnd(li * 31 + k) * 0.6) * len) / count, fade: axis === 1 ? 25 : 40 }); }
  });
  for (const sz of [-1, 1]) for (let a = 46; a < (sz < 0 ? 300 : 230); a += 11 + rnd(a) * 8) {
    if (rnd(a * sz) < 0.45) continue;
    const sx = rnd(a * 1.3 + sz) < 0.5 ? -1 : 1;
    carList.push(carOf(carList.length, { x: sx * 2.55, z: sz * a, yaw: sx > 0 ? Math.PI / 2 : -Math.PI / 2, lamps: false, hazard: rnd(a * 7.1) < 0.12 }));
  }
  // in the block: a taxi waiting at the north end with its lamps on and hazards going, a kei truck at the east kerb
  carList.push(carOf(carList.length, { type: 'taxi', paint: PAINT.taxi[0], metal: 0.05, x: -2.25, z: -26.6, yaw: -Math.PI / 2, lamps: true, hazard: true, beam: 0.8 }));
  carList.push(carOf(carList.length, { type: 'truck', paint: PAINT.truck[0], metal: 0.05, x: 2.5, z: -20.6, yaw: Math.PI / 2, lamps: false }));
  const traffic = createCars(carList, nearGround, { rain });
  group.add(traffic.group);
  function stepCars(dt) {
    for (const d of drivers) {
      d.s = (d.s + d.v * dt) % d.len;
      const along = d.dir > 0 ? d.lo + d.s : d.lo + d.len - d.s, f = Math.min(1, d.s / d.fade, (d.len - d.s) / d.fade);
      d.c.x = d.axis ? d.off : along; d.c.z = d.axis ? along : d.off; d.c.roll = (d.c.roll ?? 0) + d.v * dt; d.c.scale = Math.max(0.001, f);
      d.c.yaw = d.axis ? (d.dir > 0 ? -Math.PI / 2 : Math.PI / 2) : (d.dir > 0 ? 0 : Math.PI);
    }
    traffic.place();
  }
  stepCars(0);

  // ---- the ground beyond the block: a grid with the block cut out, following the street's fall ----
  {
    const xs = [-1500, -900, -500, -300, -160, -90, -50, -32, -22.5, 22.5, 32, 50, 90, 160, 300, 500, 900, 1500];
    const zs = [-1500, -900, -500, -300, -160, -90, -60, -40, -HALF, HALF, 40, 60, 90, 160, 300, 500, 900, 1500];
    const pos = [], idx = [];
    for (const z of zs) for (const x of xs) pos.push(x, groundY(z), z);
    for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
      if (xs[i] >= -22.5 && xs[i + 1] <= 22.5 && zs[j] >= -HALF && zs[j + 1] <= HALF) continue;
      const a = j * xs.length + i, b = a + 1, c2 = a + xs.length, d2 = c2 + 1;
      idx.push(a, c2, b, b, c2, d2);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const gm = new THREE.MeshStandardNodeMaterial({ fog: false, metalness: 0 });
    const gp = positionWorld, ax = abs(gp.x), az = abs(gp.z);
    const carriage = max(step(HALF, az).mul(step(ax, ROAD)), step(abs(az.sub(CROSS.z)), CROSS.half));
    const puddles = mx_noise_float(vec3(gp.x.mul(0.3), 0.0, gp.z.mul(0.3))).add(mx_noise_float(vec3(gp.x.mul(1.1), 1.0, gp.z.mul(1.1))).mul(0.4));
    const dash = step(ax, 0.07).mul(step(fract(gp.z.div(9)), 0.45)).mul(step(40, az)).add(step(abs(az.sub(CROSS.z)), 0.07).mul(step(fract(gp.x.div(9)), 0.45)).mul(step(5, ax)));
    const pool = (dx, dz) => exp(dx.mul(dx).add(dz.mul(dz)).mul(-0.11));
    const lamps = pool(gp.x.sub(4), fract(az.sub(44).div(24)).sub(0.5).mul(24)).add(pool(gp.x.add(4), fract(az.sub(56).div(24)).sub(0.5).mul(24))).mul(step(41, az))
      .add(pool(az.sub(CROSS.z - CROSS.half + 0.4), fract(ax.sub(16).div(26)).sub(0.5).mul(26)).add(pool(az.sub(CROSS.z + CROSS.half - 0.4), fract(ax.sub(3).div(26)).sub(0.5).mul(26))).mul(step(14, ax)).mul(step(ax, 320)));
    const view = normalize(cameraPosition.sub(gp)), fres = pow(float(1).sub(abs(view.y)), 5);
    const hz = hazeOf();
    gm.colorNode = mix(vec3(0.02, 0.019, 0.02), vec3(0.009, 0.009, 0.011), carriage).add(vec3(0.1).mul(dash)).mul(hz.oneMinus());
    gm.roughnessNode = mix(float(0.42), float(0.1), smoothstep(-0.15, 0.35, puddles));
    gm.emissiveNode = mix(vec3(1.0, 0.52, 0.2).mul(lamps).mul(0.12).add(hazeAt(gp).mul(fres).mul(0.14)).add(traffic.lightsNode(gp)), hazeAt(gp), hz);
    const g = new THREE.Mesh(geo, gm); g.name = 'skyline_ground'; g.receiveShadow = false; group.add(g);
  }

  // ---- street lamps: along the continued street (alternate sides, every 12 m) and both sides of the cross streets ----
  const LAMPS = [];
  for (const sz of [-1, 1]) {
    const end = sz < 0 ? 420 : 260;
    for (let a = 56; a < end; a += 24) LAMPS.push([4, sz * a, -1, 0]);
    for (let a = 68; a < end; a += 24) LAMPS.push([-4, sz * a, 1, 0]);
    for (const sx of [-1, 1]) {
      for (let a = 29; a < 320; a += 26) LAMPS.push([sx * a, sz * (CROSS.z - CROSS.half + 0.4), 0, sz]);
      for (let a = 16; a < 320; a += 26) LAMPS.push([sx * a, sz * (CROSS.z + CROSS.half - 0.4), 0, -sz]);
    }
  }
  {
    const pm = new THREE.MeshBasicNodeMaterial({ fog: false }); pm.colorNode = hazed(vec3(0.02, 0.02, 0.022).mul(normalWorld.y.mul(0.3).add(1)));
    const hm = new THREE.MeshBasicNodeMaterial({ fog: false }); hm.colorNode = hazed(vec3(8.0, 4.2, 1.6), 0.0016);
    const poles = instanced(new THREE.CylinderGeometry(0.07, 0.09, 1, 6).translate(0, 0.5, 0), pm, LAMPS.length, 'skyline_poles');
    const heads = instanced(new THREE.BoxGeometry(0.7, 0.12, 0.28), hm, LAMPS.length, 'skyline_lamps');
    LAMPS.forEach(([x, z, ox, oz], k) => {
      const y = groundY(z);
      poles.setMatrixAt(k, M.compose(V.set(x, y, z), Q.identity(), SC.set(1, 6.4, 1)));
      heads.setMatrixAt(k, M.compose(V.set(x + ox * 1.1, y + 6.35, z + oz * 1.1), Q.setFromAxisAngle(UP, oz ? Math.PI / 2 : 0), SC.set(1, 1, 1)));
    });
  }

  // ---- blade signs on the continued street's front row, and signs on some roofs ----
  const NEON = plan.NEON.map(c => new THREE.Color(c)), signs = [];
  for (const [x, z, w, d, h, sd] of S) {
    if (Math.abs(z) < 40 || Math.abs(x) - w / 2 > 10.6 || Math.abs(z) > 330) continue;
    for (let k = 0, m = sd % 3; k < m; k++) {
      const hh = 2.4 + rnd(sd + k) * 4, y = groundY(z) + 3.4 + rnd(sd * 2 + k) * 5 + hh / 2;
      if (y + hh / 2 > h - 1) continue;
      signs.push([Math.sign(x) * (Math.abs(x) - w / 2 - 0.55), y, z + (k ? 0.25 : -0.25) * d, 0.9, hh, 0, NEON[(sd + k) % NEON.length], sd + k]);
    }
  }
  for (const [x, z, w, d, h, sd] of S) {
    if (h < 25 || h > 120 || sd % 100 >= 9) continue;
    const sw = Math.min(w, 22) * 0.8;
    signs.push([x, h + sw * 0.16 + 1, z, sw, sw * 0.32, Math.atan2(-x, -z), NEON[sd % NEON.length], sd]);
  }
  {
    const scol = new Float32Array(signs.length * 3), sid = new Float32Array(signs.length);
    const sm = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
    const su = uv(), id = attribute('sid', 'float'), col = attribute('scol', 'vec3');
    const rows = floor(su.y.mul(7)), glyph = step(0.42, hash(rows.mul(3.3).add(floor(su.x.mul(2)).mul(1.7)).add(id))).mul(step(0.16, fract(su.y.mul(7)))).mul(step(0.14, su.x)).mul(step(su.x, 0.86));
    const frame = float(1).sub(step(0.05, su.x).mul(step(su.x, 0.95)).mul(step(0.025, su.y)).mul(step(su.y, 0.975)));
    const flick = mix(float(1), step(0.2, hash(floor(time.mul(8)).add(id))), step(0.9, hash(id.mul(1.3))));
    sm.colorNode = hazed(col.mul(float(0.06).add(glyph.mul(2.0)).add(frame.mul(2.6))).mul(flick), 0.0018);
    const mesh = instanced(new THREE.PlaneGeometry(1, 1), sm, signs.length, 'skyline_signs', { scol: [scol, 3], sid: [sid, 1] });
    signs.forEach(([x, y, z, w, h, yaw, c, s], k) => { mesh.setMatrixAt(k, M.compose(V.set(x, y, z), Q.setFromAxisAngle(UP, yaw), SC.set(w, h, 1))); scol.set([c.r, c.g, c.b], k * 3); sid[k] = s % 997; });
  }

  // ---- red aircraft lights on the corners of the tall towers, blinking together ----
  {
    const tall = S.filter(t => t[4] > 85);
    const lm = new THREE.MeshBasicNodeMaterial({ fog: false });
    lm.colorNode = hazed(vec3(5.0, 0.25, 0.1).mul(step(0.55, fract(time.mul(0.5))).mul(0.92).add(0.08)), 0.0009);
    const lights = instanced(new THREE.SphereGeometry(1, 8, 6), lm, tall.length * 2, 'skyline_aircraft');
    tall.forEach(([x, z, w, d, h], k) => { for (const c of [0, 1]) lights.setMatrixAt(k * 2 + c, M.compose(V.set(x + (c ? w : -w) * 0.48, h + 0.4, z + (c ? d : -d) * 0.48), Q.identity(), SC.set(0.9, 0.9, 0.9))); });
  }


  // ---- the sky: a dome, dark overhead, low cloud lit from below by the city, flaring with lightning ----
  {
    const skyM = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false, depthWrite: false });
    const dir = normalize(positionLocal), el = dir.y;
    const glow = mix(vec3(0.15, 0.075, 0.1), vec3(0.008, 0.009, 0.02), smoothstep(-0.02, 0.35, el));
    const cuv = vec2(dir.x.div(max(el, 0.05)), dir.z.div(max(el, 0.05))).mul(0.35).add(vec2(time.mul(0.006), time.mul(0.002)));
    const cloud = smoothstep(0.0, 0.6, mx_noise_float(vec3(cuv.x, cuv.y, 0.0)).mul(0.6).add(mx_noise_float(vec3(cuv.x.mul(2.7), cuv.y.mul(2.7), 3.0)).mul(0.4)).add(0.15)).mul(smoothstep(0.02, 0.18, el));
    skyM.colorNode = glow.add(vec3(0.12, 0.055, 0.09).mul(cloud).mul(smoothstep(0.7, 0.05, el))).add(vec3(0.55, 0.6, 0.8).mul(flash).mul(cloud.mul(0.8).add(0.2)));
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 48, 24), skyM); sky.name = 'sky'; sky.renderOrder = -10; sky.frustumCulled = false; group.add(sky);
  }

  return { group, flash, towers: n, lamps: LAMPS.length, signs: signs.length, cars: carList.length, step: dt => stepCars(dt) };
}
