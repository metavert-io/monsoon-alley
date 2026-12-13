// The buildings Daedala's facade op made, dressed: photo-scanned walls (four styles, each building its own tint), wet with
// the rain; window glass that shows the rooms behind it (interior mapping: each window a room with walls, floor, ceiling and
// a lamp, some with blinds or curtains, most dark at this hour); lit shops; roller shutters, units, roofs and their clutter.
import * as THREE from 'three/webgpu';
import { Fn, attribute, texture, positionWorld, normalWorld, cameraPosition, vec2, vec3, float, select, mix, max, min, abs, dot, cross, normalize,
  fract, floor, step, smoothstep, hash, sin, time, pow, transformNormalToView, mx_noise_float } from 'three/tsl';
import { loadSet } from './surfaces.js';
import { apartment } from './interiors.js';
import { shopKindOf } from './signs.js';
import { scannedUnit } from './models.js';

const UP = vec3(0, 1, 0);
// the frame a wall's uv lies in: u along cross(up, N) (left to right from outside), v up; flat faces use x and z
const wallFrame = () => { const n = normalWorld, wall = abs(n.y).lessThan(0.5); return [select(wall, normalize(cross(UP, n)), vec3(1, 0, 0)), select(wall, UP, vec3(0, 0, 1))]; };
function mapped(set, uvw, { strength = 1 } = {}) {
  const [T, B] = wallFrame();
  const tn = texture(set.normal, uvw).xyz.mul(2).sub(1).mul(vec3(strength, strength, 1));
  return { color: texture(set.color, uvw), orm: texture(set.orm, uvw), normal: transformNormalToView(T.mul(tn.x).add(B.mul(tn.y)).add(normalWorld.mul(tn.z)).normalize()) };
}
// a wet outdoor surface from a texture set: darker and glossier than dry, darker still near the ground where the rain splashes
// and aged by the weather op's atlas (wet, dirt, rust, moss per texel of every wall): grime streaks under sills and ledges,
// rust runs under the units, moss low down where the walls stay wet, and the wet paths glossier
let WEATHER = null, SOOT = null;
function aged(color, rough) {
  if (!WEATHER) return [color, rough];
  const w2 = attribute('wuv2', 'vec2'), on = step(0.0, w2.x), a = texture(WEATHER, w2), n = mx_noise_float(positionWorld.mul(3.1)).mul(0.5).add(0.5);
  const dirt = a.g.mul(on), rust = a.b.mul(on), moss = a.a.mul(on), wet = a.r.mul(on);
  let c = mix(color, color.mul(vec3(0.42, 0.38, 0.33)), dirt.mul(0.85));
  c = mix(c, vec3(0.3, 0.13, 0.05).mul(n.mul(0.5).add(0.6)), rust.mul(0.75));
  c = mix(c, vec3(0.06, 0.1, 0.04).mul(n.add(0.5)), moss.mul(0.7));
  if (SOOT) c = mix(c, c.mul(0.1), texture(SOOT, w2).r.mul(on).mul(0.9));
  c = c.mul(float(1).sub(wet.mul(0.22)));
  return [c, rough.mul(float(1).sub(wet.mul(0.55)))];
}
function wetMaterial(set, { scale = 2.5, tint = vec3(1), darken = 0.62, rough = 0.75, metal = 0, strength = 1, uvNode = null, weather = true } = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ metalness: metal });
  const uvw = (uvNode ?? attribute('uv', 'vec2')).div(scale), t = mapped(set, uvw, { strength });
  const splash = smoothstep(1.2, 0.1, positionWorld.y.sub(attribute('base', 'float')));
  let col = t.color.rgb.mul(tint).mul(darken).mul(float(1).sub(splash.mul(0.35))), rgh = t.orm.g.mul(rough).mul(float(1).sub(splash.mul(0.4)));
  if (weather) [col, rgh] = aged(col, rgh);
  m.colorNode = col;
  m.roughnessNode = rgh;
  m.normalNode = t.normal; m.aoNode = t.orm.r;
  return m;
}

export async function buildBuildings(pack, manifest, weatherPack = null) {
  if (weatherPack && manifest.weather) {
    const [AW, AH] = manifest.weather;
    WEATHER = new THREE.DataTexture(weatherPack.rgba, AW, AH, THREE.RGBAFormat, THREE.UnsignedByteType);
    WEATHER.flipY = false; WEATHER.magFilter = WEATHER.minFilter = THREE.LinearFilter; WEATHER.generateMipmaps = false; WEATHER.needsUpdate = true;
    if (weatherPack.soot) { SOOT = new THREE.DataTexture(weatherPack.soot, AW, AH, THREE.RedFormat, THREE.UnsignedByteType); SOOT.flipY = false; SOOT.magFilter = SOOT.minFilter = THREE.LinearFilter; SOOT.generateMipmaps = false; SOOT.needsUpdate = true; }
  }
  const [wallA, wallB, tiles, plaster, kerb, shutter, plates, rust, alley, brick, yellowbrick, mosaic, cladding] = await Promise.all(['wallA', 'wallB', 'tiles', 'plaster', 'kerb', 'shutter', 'plates', 'rust', 'alley', 'brick', 'yellowbrick', 'mosaic', 'cladding'].map(n => loadSet(n)));
  const seed = attribute('seed', 'float'), hs = hash(seed.mul(0.371)), hs2 = hash(seed.mul(1.913));
  // per building tints: concrete warm or cold grey; tiles in the pastels of old towers; plaster faded colours
  const greys = mix(vec3(0.75, 0.72, 0.68), vec3(0.6, 0.63, 0.66), hs);
  const pastel = select(hs.lessThan(0.25), vec3(0.85, 0.83, 0.78), select(hs.lessThan(0.5), vec3(0.62, 0.74, 0.66), select(hs.lessThan(0.75), vec3(0.82, 0.66, 0.64), vec3(0.62, 0.68, 0.78))));
  const faded = mix(vec3(0.7, 0.62, 0.5), vec3(0.5, 0.58, 0.6), hs2);
  const mats = {
    // the six kinds of building (plan STYLES): mosaic-tiled walk-ups, concrete, old red brick, metal-clad offices, painted
    // plaster, yellow brick
    wall0: wetMaterial(mosaic, { scale: 0.55, tint: pastel, rough: 0.45, strength: 1.1 }),
    wall1: wetMaterial(wallA, { scale: 3.2, tint: greys }),
    wall2: wetMaterial(brick, { scale: 1.6, tint: mix(vec3(0.85, 0.78, 0.74), vec3(0.7, 0.62, 0.58), hs) }),
    wall3: wetMaterial(cladding, { scale: 2.2, tint: mix(vec3(0.32, 0.34, 0.38), vec3(0.22, 0.26, 0.3), hs), metal: 0.55, rough: 0.55 }),
    wall4: wetMaterial(plaster, { scale: 2.6, tint: faded }),
    wall5: wetMaterial(yellowbrick, { scale: 1.4, tint: vec3(0.86, 0.8, 0.7) }),
    // grille bars: painted steel, dark, catching the light
    m13: Object.assign(new THREE.MeshStandardNodeMaterial({ metalness: 0.7, roughness: 0.35 }), { colorNode: mix(vec3(0.05, 0.05, 0.055), vec3(0.22, 0.12, 0.06), hs2.mul(0.6)) }),
    m1: Object.assign(new THREE.MeshStandardNodeMaterial({ metalness: 0.65, roughness: 0.32 }), { colorNode: select(hs2.lessThan(0.5), vec3(0.55, 0.56, 0.58), vec3(0.05, 0.05, 0.055)) }),
    m3: wetMaterial(kerb, { scale: 1.4, tint: vec3(0.95, 0.93, 0.9) }),
    m5: wetMaterial(shutter, { scale: 1.2, tint: select(hs2.lessThan(0.33), vec3(0.75, 0.8, 0.85), select(hs2.lessThan(0.66), vec3(0.45, 0.6, 0.5), vec3(0.6, 0.6, 0.6))), metal: 0.6, rough: 0.7, uvNode: vec2(attribute('uv', 'vec2').y, attribute('uv', 'vec2').x) }),
    m6: wetMaterial(plates, { scale: 1.5, tint: vec3(0.25), metal: 0.5 }),
    m7: wetMaterial(alley, { scale: 3, tint: vec3(0.5), rough: 0.6 }),
    m9: wetMaterial(rust, { scale: 1.2, tint: vec3(0.7), metal: 0.4 }),
    m10: wetMaterial(plates, { scale: 1.2, tint: vec3(0.18), metal: 0.5 }),
    m11: wetMaterial(plates, { scale: 0.9, tint: vec3(0.62, 0.62, 0.6), metal: 0.3, rough: 0.8 }),
  };
  // glass: dark and glossy, with its room glowing through it
  // windows: dark glass showing an interior-mapped room; shop windows: clear glass onto the real rooms behind (shops3d.js)
  const glass = shop => {
    if (shop) { const m = new THREE.MeshPhysicalNodeMaterial({ color: 0x0a0c0e, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.16, depthWrite: false, clearcoat: 1, clearcoatRoughness: 0.03 }); return m; }
    const m = new THREE.MeshStandardNodeMaterial({ color: 0x050608, roughness: 0.05, metalness: 0 }); m.emissiveNode = apartment(); return m;
  };
  mats.m2 = glass(false); mats.m4 = glass(true);
  // the masts' beacons blink red
  mats.m12 = new THREE.MeshBasicNodeMaterial(); mats.m12.colorNode = vec3(3.0, 0.15, 0.1).mul(step(0.55, fract(time.mul(0.6).add(hs))).mul(0.95).add(0.05));
  mats.m8 = mats.wall0;
  // every vertex knows the street level it stands on (the splash zone), from its building's lowest point
  const base = new Float32Array(pack.position.length / 3), low = new Map();
  for (let i = 0; i < base.length; i++) { const k = pack.seed[i]; low.set(k, Math.min(low.get(k) ?? Infinity, pack.position[i * 3 + 1])); }
  for (let i = 0; i < base.length; i++) base[i] = low.get(pack.seed[i]);
  // each shop's kind from the shop sign over it (the nearest along the same facade)
  const stype = new Float32Array(base.length), shopSigns = manifest.plan.SIGNS.map((s, i) => ({ ...s, i })).filter(s => !s.vertical);
  if (pack.index_m4) for (const v of pack.index_m4) {
    const x = pack.position[v * 3], z = pack.position[v * 3 + 2]; let best = null, bd = Infinity;
    for (const sg of shopSigns) { if (Math.abs(sg.x - x) > 1.6) continue; const d = Math.abs(sg.z - z); if (d < bd) { bd = d; best = sg; } }
    stype[v] = best && bd < 6 ? shopKindOf(best.i) : Math.floor(pack.wid[v] * 7);
  }
  const attrs = { stype: [stype, 1], position: [pack.position, 3], normal: [pack.normal, 3], uv: [pack.uv, 2], wuv2: [pack.wuv2, 2], wuv: [pack.wuv, 2], wsize: [pack.wsize, 2], wid: [pack.wid, 1], seed: [pack.seed, 1], lit: [pack.lit, 1], base: [base, 1] };
  const shared = Object.fromEntries(Object.entries(attrs).map(([k, [a, n]]) => [k, new THREE.BufferAttribute(a, n)]));
  const meshes = [];
  // the units on the street walls and the roof plant are drawn as scanned models (models.js): their boxes are left out here
  if (pack.index_m11) {
    const U = manifest.units ?? [], Pl = manifest.plant ?? [], gone = [];
    for (let k = 0; k < U.length; k += 6) if (scannedUnit(U, k)) gone.push([U[k], U[k + 1], U[k + 2], 0.7]);
    for (let k = 0; k < Pl.length; k += 6) gone.push([Pl[k], Pl[k + 1] + Pl[k + 4] / 2, Pl[k + 2], Math.max(Pl[k + 3], Pl[k + 5]) * 0.8]);
    const ix = pack.index_m11, keep = [], P = pack.position;
    for (let t = 0; t < ix.length; t += 3) {
      const cx = (P[ix[t] * 3] + P[ix[t + 1] * 3] + P[ix[t + 2] * 3]) / 3, cy = (P[ix[t] * 3 + 1] + P[ix[t + 1] * 3 + 1] + P[ix[t + 2] * 3 + 1]) / 3, cz = (P[ix[t] * 3 + 2] + P[ix[t + 1] * 3 + 2] + P[ix[t + 2] * 3 + 2]) / 3;
      if (!gone.some(([x, y, z, r]) => Math.abs(cx - x) < r && Math.abs(cy - y) < r && Math.abs(cz - z) < r)) keep.push(ix[t], ix[t + 1], ix[t + 2]);
    }
    pack.index_m11 = Uint32Array.from(keep);
  }
  for (const key of Object.keys(pack).filter(k => k.startsWith('index_'))) {
    const name = key.slice(6), material = mats[name] ?? mats.wall0;
    const geo = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(shared)) geo.setAttribute(k, a);
    geo.setIndex(new THREE.BufferAttribute(pack[key], 1));
    const mesh = new THREE.Mesh(geo, material); mesh.name = 'bld_' + name; mesh.receiveShadow = true;
    mesh.castShadow = name.startsWith('wall') || name === 'm7' || name === 'm8' || name === 'm5';   // only walls, roofs, parapets and shutters cast shadows
    meshes.push(mesh);
  }
  return meshes;
}
