// The city's meshes and how they look: towers with lit windows drawn by the shader, the wet street, air conditioners and
// balconies, and the neon signs.
import * as THREE from 'three/webgpu';
import { attribute, positionWorld, normalWorld, floor, fract, step, abs, select, hash, vec2, vec3, float, mix, time, sin, max, min, smoothstep, uniform, texture, length, mx_noise_float, sign, transformNormalToView } from 'three/tsl';
import { loadSet, wetGround } from './surfaces.js';

const geometryOf = (pack, extra = []) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pack.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(pack.normal, 3));
  for (const [name, size] of extra) g.setAttribute(name, new THREE.BufferAttribute(pack[name], size));
  return g;
};

export function buildTowers(pack) {
  const geo = geometryOf(pack, [['seed', 1], ['lit', 1], ['floor', 1], ['part', 1]]);
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.55, metalness: 0.1 });
  const seed = attribute('seed', 'float'), lit = attribute('lit', 'float'), floorH = attribute('floor', 'float'), part = attribute('part', 'float');
  const p = positionWorld, n = normalWorld;
  // along the wall: z on walls facing x, x on walls facing z
  const along = select(abs(n.x).greaterThan(0.5), p.z, p.x);
  // each tower its own facade: window spacing, pane size, how many rooms are lit, a glass tint
  const ht = hash(seed.mul(0.731)), colW = mix(float(1.0), float(2.1), ht), paneW = mix(float(0.18), float(0.08), hash(seed.mul(1.37)));
  const level = floor(p.y.div(floorH)), col = floor(along.div(colW));
  const fu = fract(along.div(colW)), fv = fract(p.y.div(floorH));
  const pane = step(paneW, fu).mul(step(fu, paneW.oneMinus())).mul(step(0.3, fv)).mul(step(fv, 0.84));
  const isWall = step(0.5, part).mul(step(part, 1.5)).mul(step(1.0, level));
  const h1 = hash(seed.mul(1.7).add(level.mul(131.3)).add(col.mul(17.9))), h2 = hash(seed.mul(3.1).add(level.mul(7.7)).add(col.mul(53.1)));
  const on = step(h1, lit.mul(0.65)).mul(pane).mul(isWall);
  // lit rooms: mostly warm, some cold white, a few neon-tinted; a slow flicker in a handful
  const warm = vec3(1.0, 0.62, 0.32), cold = vec3(0.62, 0.78, 1.0), neon = vec3(0.9, 0.25, 0.85);
  const room = select(h2.lessThan(0.6), warm, select(h2.lessThan(0.9), cold, neon));
  const flick = select(h2.greaterThan(0.97), sin(time.mul(23.0).add(h1.mul(40.0))).mul(0.4).add(0.6), float(1.0));
  const glass = mix(vec3(0.012, 0.016, 0.026), vec3(0.02, 0.012, 0.03), hash(seed.mul(2.9)));
  m.colorNode = mix(vec3(0.035, 0.037, 0.045).mul(ht.mul(0.6).add(0.7)), glass, pane.mul(isWall));
  m.emissiveNode = room.mul(on).mul(flick).mul(h1.mul(1.2).add(0.4)).mul(0.55);
  m.roughnessNode = mix(float(0.8), float(0.12), pane.mul(isWall));
  const mesh = new THREE.Mesh(geo, m);
  mesh.name = 'towers';
  return mesh;
}

// the street as drawn (Daedala's ground mesh, one index list per part), every part a wet photo-scanned surface
export async function buildGround(pack, manifest, water, U) {
  const [road, road2, paving, kerb, alley, grate, plates] = await Promise.all(['road', 'road2', 'paving', 'kerb', 'alley', 'grate', 'plates'].map(n => loadSet(n, { opacity: n === 'grate' })));
  const plan = manifest.plan, X = plan.CROSSING;
  // the road: patches where it was dug up and filled again (newer, darker asphalt with sealed seams), worn paint: a dashed
  // centre line, yellow no-stopping lines by the gutters and a zebra crossing by the alley
  const r2 = texture(road2.color, vec2(positionWorld.x, positionWorld.z).div(3.1));
  const roadColor = (albedo, uvw, p) => {
    const band = floor(p.z.div(5.5)), hb = hash(band.mul(3.71)), hb2 = hash(band.mul(9.13)), hb3 = hash(band.mul(1.37));
    const px0 = hb.mul(5.0).sub(3.2), px1 = px0.add(hb2.mul(2.2).add(0.9)), pz0 = band.mul(5.5).add(hb3.mul(2.0)), pz1 = pz0.add(hb2.mul(2.6).add(1.0));
    const inX = smoothstep(px0, px0.add(0.02), p.x).mul(smoothstep(px1, px1.sub(0.02), p.x)), inZ = smoothstep(pz0, pz0.add(0.02), p.z).mul(smoothstep(pz1, pz1.sub(0.02), p.z));
    const patch = inX.mul(inZ).mul(step(hash(band.mul(5.9)), 0.62));
    const seam = patch.mul(max(smoothstep(0.05, 0.0, abs(p.x.sub(px0))), max(smoothstep(0.05, 0.0, abs(p.x.sub(px1))), max(smoothstep(0.05, 0.0, abs(p.z.sub(pz0))), smoothstep(0.05, 0.0, abs(p.z.sub(pz1)))))));
    let a = mix(albedo, r2.rgb.mul(0.8), patch);
    a = mix(a, vec3(0.03), seam.mul(0.8));
    // paint, worn away where tyres run and in the pits of the asphalt
    const wear = smoothstep(0.25, 0.65, mx_noise_float(vec3(p.x.mul(2.3), 0, p.z.mul(0.7))).mul(0.5).add(0.5).add(albedo.r.mul(1.5)));
    const centre = step(abs(p.x), 0.06).mul(step(fract(p.z.div(6.0)), 0.5));
    const zebra = step(X.z0, p.z).mul(step(p.z, X.z1)).mul(step(abs(p.x), 3.0)).mul(step(fract(p.x.add(3.0).div(0.9)), 0.5));
    const edge = step(2.92, abs(p.x)).mul(step(abs(p.x), 3.02)).mul(step(p.z, X.z0).add(step(X.z1, p.z)).min(1.0));
    const white = max(centre.mul(step(p.z, X.z0).add(step(X.z1, p.z)).min(1.0)), zebra).mul(wear), yellow = edge.mul(wear);
    a = mix(a, vec3(0.62, 0.62, 0.6), white);
    return mix(a, vec3(0.62, 0.45, 0.08), yellow);
  };
  const mats = {
    0: wetGround(road, water, U, { scale: 4.2, darken: 0.6, relief: 0.012, extraColor: roadColor }),
    1: wetGround(kerb, water, U, { scale: 1.6, darken: 0.5, relief: 0.004, tint: vec3(0.55) }),
    2: wetGround(kerb, water, U, { scale: 1.3, darken: 0.55, relief: 0.002, tint: vec3(0.8, 0.8, 0.78), mapping: p => select(abs(normalWorld.y).lessThan(0.5), vec2(p.z, p.y), vec2(p.x, p.z)),
      frame: () => { const wall = abs(normalWorld.y).lessThan(0.5); return [select(wall, vec3(0, 0, 1), vec3(1, 0, 0)), select(wall, vec3(0, 1, 0), vec3(0, 0, 1))]; } }),
    3: wetGround(paving, water, U, { scale: 2.4, darken: 0.55, relief: 0.01, tint: vec3(0.85) }),
    4: wetGround(alley, water, U, { scale: 3.0, darken: 0.5, relief: 0.01, tint: vec3(0.6, 0.58, 0.55) }),
    // a drain: cast-iron bars over a black pit, two grates end to end
    5: wetGround(grate, water, U, { mapping: p => vec2(abs(p.x).sub(3.08).div(0.4), p.z.add(2.45).mod(12.0).div(0.45)), frame: p => [vec3(sign(p.x), 0, 0), vec3(0, 0, 1)], scale: 1, darken: 0.6, relief: 0,
      extraColor: (albedo, uvw, p, base) => mix(vec3(0.002), albedo.mul(0.45), step(0.5, base.a)) }),
    6: wetGround(plates, water, U, { scale: 0.7, darken: 0.6, relief: 0.001, tint: vec3(0.4),
      extraColor: (albedo, uvw, p) => { const near = plan.MANHOLES.reduce((acc, m) => min(acc, length(vec2(p.x.sub(m.x), p.z.sub(m.z)))), float(9)); return albedo.mul(float(0.55).add(step(0.3, near).mul(0.45)).mul(float(0.8).add(sin(near.mul(80.0)).mul(0.2)))); } }),
  };
  const meshes = [];
  for (const [m, material] of Object.entries(mats)) {
    const ix = pack['index' + m]; if (!ix) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pack.position, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(pack.normal, 3));
    geo.setIndex(new THREE.BufferAttribute(ix, 1));
    const mesh = new THREE.Mesh(geo, material); mesh.name = 'ground_' + m; mesh.receiveShadow = true;
    meshes.push(mesh);
  }
  return meshes;
}

export function buildProps(pack) {
  const geo = geometryOf(pack, [['kind', 1]]);
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.6, metalness: 0.3 });
  const kind = attribute('kind', 'float');
  // 4 lamp and crossarm metal, 5 and 6 the lamps' lit undersides (warm, cold), 7 concrete poles, 8 transformers, 9 downspouts
  m.colorNode = select(kind.lessThan(4.5), vec3(0.04, 0.04, 0.05), select(kind.lessThan(6.5), vec3(0), select(kind.lessThan(7.5), vec3(0.32, 0.31, 0.29), select(kind.lessThan(8.5), vec3(0.2, 0.24, 0.22), vec3(0.18, 0.18, 0.17)))));
  const k5 = step(4.5, kind).mul(step(kind, 5.5)), k6 = step(5.5, kind).mul(step(kind, 6.5));
  m.emissiveNode = vec3(3.2, 1.9, 0.8).mul(k5).add(vec3(2.2, 2.5, 3.0).mul(k6));
  m.roughnessNode = select(kind.greaterThan(6.5), float(0.45), float(0.35));
  m.metalnessNode = select(kind.lessThan(4.5), float(0.6), select(kind.greaterThan(7.5), float(0.5), float(0.0)));
  const mesh = new THREE.Mesh(geo, m); mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}

// the rubbish: wet black and blue bags (glossy plastic), cardboard going dark and soft in the rain, blue and red crates,
// green bins, green and brown bottles, orange cones with a white band
export function buildJunk(pack) {
  const geo = geometryOf(pack, [['kind', 1], ['seed', 1]]);
  const m = new THREE.MeshPhysicalNodeMaterial({ metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.15, side: THREE.DoubleSide });
  const kind = attribute('kind', 'float'), sd = attribute('seed', 'float'), h = hash(sd.mul(0.17)), n = mx_noise_float(positionWorld.mul(9.0)).mul(0.5).add(0.5);
  const is = k => step(k - 0.5, kind).mul(step(kind, k + 0.5));
  const bag = select(h.lessThan(0.6), vec3(0.012, 0.012, 0.014), select(h.lessThan(0.85), vec3(0.02, 0.04, 0.09), vec3(0.08, 0.08, 0.075)));
  const card = vec3(0.32, 0.22, 0.12).mul(n.mul(0.4).add(0.45));
  const crate = select(h.lessThan(0.5), vec3(0.03, 0.12, 0.35), vec3(0.4, 0.05, 0.04));
  const bin = vec3(0.04, 0.12, 0.07), bottle = select(h.lessThan(0.5), vec3(0.03, 0.12, 0.04), vec3(0.18, 0.08, 0.02));
  const cone = select(fract(positionWorld.y.mul(4.0)).lessThan(0.25), vec3(0.8, 0.8, 0.78), vec3(0.85, 0.22, 0.02));
  m.colorNode = bag.mul(is(1)).add(card.mul(is(2))).add(crate.mul(is(3))).add(bin.mul(is(4))).add(bottle.mul(is(5))).add(cone.mul(is(6)));
  m.roughnessNode = float(0.32).mul(is(1)).add(float(0.75).mul(is(2))).add(float(0.35).mul(is(3).add(is(4)).add(is(6)))).add(float(0.05).mul(is(5)));
  m.clearcoatNode = is(1).mul(0.35).add(is(5).mul(0.9));
  // plastic crumples: a wrinkled normal on the bags
  const pw = positionWorld.mul(14.0), wr = vec3(mx_noise_float(pw), mx_noise_float(pw.add(17.1)), mx_noise_float(pw.add(41.7))).mul(0.55).mul(is(1));
  m.normalNode = transformNormalToView(normalWorld.add(wr).normalize());
  const mesh = new THREE.Mesh(geo, m); mesh.name = 'junk'; mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

// the street lamps' light: a spot under each head, shining down and out over the road
export function lampLights(plan, scene, groundAt) {
  return plan.LAMPS.map((l, k) => {
    const tip = l.x - l.side * l.arm, y = groundAt(l.x, l.z) + l.height - 0.25;
    const light = new THREE.SpotLight(l.warm ? 0xffb066 : 0xdde8ff, l.warm ? 60 : 50, 22, 1.05, 0.55, 1.7);
    light.position.set(tip, y, l.z); light.target.position.set(tip - l.side * 0.6, 0, l.z); scene.add(light, light.target);
    light.castShadow = true; light.shadow.mapSize.set(1024, 1024); light.shadow.bias = -0.0004; light.shadow.camera.near = 0.3; light.shadow.camera.far = 24;
    return light;
  });
}

// the signs glow; a few buzz. The hanging sign is drawn separately (it moves).
export function buildSigns(pack) {
  const keep = []; for (let v = 0; v < pack.hang.length; v += 3) if (pack.hang[v] < 0.5) keep.push(v / 3);
  const pick = (a, s) => { const o = new Float32Array(keep.length * 3 * s); keep.forEach((t, q) => o.set(a.subarray(t * 3 * s, (t + 1) * 3 * s), q * 3 * s)); return o; };
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pick(pack.position, 3), 3)); geo.setAttribute('normal', new THREE.BufferAttribute(pick(pack.normal, 3), 3)); geo.setAttribute('Cd', new THREE.BufferAttribute(pick(pack.Cd, 3), 3));
  const m = new THREE.MeshBasicNodeMaterial();
  const cd = attribute('Cd', 'vec3'), h = hash(floor(positionWorld.y.mul(0.5)).add(floor(positionWorld.z.mul(0.4)).mul(17.0)));
  const buzz = select(h.greaterThan(0.9), step(0.15, fract(time.mul(1.7).add(h.mul(13.0)))).mul(0.7).add(0.3), float(1.0));
  m.colorNode = cd.mul(1.9).mul(buzz);
  return new THREE.Mesh(geo, m);
}

// coloured lights at the biggest signs, so the neon falls on the wet street and the steam
export function signLights(plan, scene, max = 10) {
  const big = plan.SIGNS.filter(s => s.vertical).sort((a, b) => b.h - a.h).slice(0, max);
  return big.map(s => { const l = new THREE.PointLight(new THREE.Color(s.color), 14, 16, 1.6); l.position.set(s.x + s.facing * 0.6, s.y, s.z); scene.add(l); return l; });
}
