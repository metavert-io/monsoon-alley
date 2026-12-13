// Surfaces: the photo-scanned materials (CC0, ambientCG) and how the rain changes them. Everything outdoors is wet; where the
// live water stands (read per pixel from Daedala's shallow-water solver on the GPU) the ground turns to a mirror with rings
// from the raindrops. Water fills the low parts of the texture first: the grout between slabs, the pits in the asphalt.
import * as THREE from 'three/webgpu';
import { textureWanted, textureHad } from './progress.js';
import { Fn, texture, positionWorld, vec2, vec3, vec4, float, int, floor, fract, hash, sin, cos, exp, clamp, max, min, mix, smoothstep,
  select, time, uniform, transformNormalToView, normalWorld, length, abs, step, sign } from 'three/tsl';

const loader = new THREE.TextureLoader();
// where the storm's water stood and ran (baked from the water solver's record): r the share of the time wet, g its mean speed
let GRIME = null, GRIME_AT = null;
export function setGrime(pack, manifest) {
  const [NX, NZ] = manifest.ground.dims, [ox, , oz] = manifest.ground.origin, size = NX * manifest.ground.dx;
  GRIME = new THREE.DataTexture(pack.rgba, NX, NZ, THREE.RGBAFormat, THREE.UnsignedByteType); GRIME.flipY = false; GRIME.magFilter = GRIME.minFilter = THREE.LinearFilter; GRIME.needsUpdate = true;
  GRIME_AT = p => vec2(p.x.sub(ox).div(size), p.z.sub(oz).div(size));
}
const cache = new Map();
// a set already loaded by loadSet (undefined if not)
export const loadedSet = name => cache.get(name);

export async function loadSet(name, { opacity = false } = {}) {
  if (cache.has(name)) return cache.get(name);
  textureWanted(3);
  const ld = async (file, srgb) => { const t = await loader.loadAsync(`./textures/${file}`); textureHad(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; return t; };
  const [color, normal, orm] = await Promise.all([ld(`${name}_color.${opacity ? 'png' : 'jpg'}`, true), ld(`${name}_normal.jpg`, false), ld(`${name}_orm.jpg`, false)]);
  const set = { color, normal, orm };
  cache.set(name, set);
  return set;
}

// the water the solver holds, per pixel: the level of the free surface (only wet cells count, so a gutter's level runs flat to
// the kerb's face instead of climbing it), the depth and the flow velocity, bilinear between the four nearest cells
// (water: the street's water (water.js): its depth to draw and its bed as drawn, so the 3D water's regions show as water)
export function waterField(sim, manifest, water = null) {
  const [NX, NZ] = manifest.ground.dims, dx = manifest.ground.dx, [ox, , oz] = manifest.ground.origin;
  return Fn(([p]) => {
    const q = vec2(p.x.sub(ox).div(dx).sub(0.5), p.y.sub(oz).div(dx).sub(0.5)), f = floor(q), t = q.sub(f);
    const idx = (a, b) => clamp(int(f.y).add(b), 0, NZ - 1).mul(NX).add(clamp(int(f.x).add(a), 0, NX - 1));
    const sum = vec4(0).toVar(), wsum = float(0).toVar(), depth = float(0).toVar();
    for (const [a, b, w] of [[0, 0, t.x.oneMinus().mul(t.y.oneMinus())], [1, 0, t.x.mul(t.y.oneMinus())], [0, 1, t.x.oneMinus().mul(t.y)], [1, 1, t.x.mul(t.y)]]) {
      const i = idx(a, b), c = sim.watA.element(i), h = water ? water.depthAt(i) : c.x, wet = step(0.00012, h).mul(w);
      sum.addAssign(vec4((water ? water.bedShown : sim.bed).element(i).add(h), c.y, c.z, h).mul(wet));
      wsum.addAssign(wet); depth.addAssign(h.mul(w));
    }
    const has = step(1e-4, wsum), m = sum.div(max(wsum, 1e-4));
    // level (very low where nothing is wet), velocity, interpolated depth
    return vec4(select(has.greaterThan(0.5), m.x, float(-100)), m.y.div(max(m.w, 0.003)), m.z.div(max(m.w, 0.003)), depth);
  });
}

// rain rings on standing water: two offset layers of cells, one drop a cell, each ring expanding and fading; returns the
// slope (d height / dx, d height / dz) the rings add
export const rainRings = Fn(([p, rate]) => {
  const g = vec2(0).toVar();
  for (const [cell, off, speed] of [[0.21, 0.0, 1.15], [0.27, 0.5, 0.95]]) {
    const q = p.div(cell).add(off), c = floor(q), id = c.x.add(c.y.mul(157.0)).add(off * 33.0);
    const h1 = hash(id), h2 = hash(id.add(17.3)), h3 = hash(id.add(41.9));
    const phase = fract(time.mul(speed).add(h1)), on = step(h3, rate);
    const centre = c.add(vec2(h2.mul(0.5).add(0.25), hash(id.add(7.1)).mul(0.5).add(0.25))), d = q.sub(centre), r = length(d);
    const front = r.sub(phase.mul(0.48)), env = exp(front.mul(front).mul(-240.0)).mul(phase.oneMinus().pow(2.0));
    const slope = cos(front.mul(44.0)).mul(env).mul(on).mul(0.9);
    g.addAssign(d.div(max(r, 1e-4)).mul(slope));
  }
  return g;
});

// one wet ground material: a texture set laid in world space (xz on the ground, zy on the kerb's faces), darker and glossier
// wet, a mirror with rain rings where the water stands
export function wetGround(set, water, U, { scale = 2, mapping = 'xz', darken = 0.55, relief = 0.008, tint = vec3(1), normalStrength = 1, roughScale = 1, extraColor = null, extraRough = null, frame = null } = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  const p = positionWorld, uvw = (typeof mapping === 'function' ? mapping(p) : mapping === 'zy' ? vec2(p.z, p.y) : vec2(p.x, p.z)).div(scale);
  const base = texture(set.color, uvw), orm = texture(set.orm, uvw), relH = orm.b.sub(0.5);
  const w = water(vec2(p.x, p.z)), level = w.x;
  // standing water: the level above this pixel's surface, raised a little in the texture's pits
  const above = level.sub(p.y.add(relH.mul(relief))), stand = smoothstep(0.0, 0.0035, above).toVar();
  const deep = smoothstep(0.004, 0.05, above);
  const film = smoothstep(0.0002, 0.0015, w.w);   // a thin moving sheet: wetter still
  let albedo = base.rgb.mul(tint);
  if (extraColor) albedo = extraColor(albedo, uvw, p, base, orm);
  // silt where water lay still for long, a tide mark where it came and went, washed paler where it ran fast
  if (GRIME && mapping !== 'zy') {
    const gr = texture(GRIME, GRIME_AT(p)), wetShare = gr.r, run = gr.g, n = texture(set.orm, uvw.mul(0.37)).b;
    const silt = smoothstep(0.35, 0.95, wetShare).mul(smoothstep(0.25, 0.04, run)).mul(n.mul(0.6).add(0.6));
    const rim = smoothstep(0.08, 0.3, wetShare).mul(smoothstep(0.6, 0.3, wetShare));
    const washed = smoothstep(0.15, 0.6, run);
    albedo = mix(albedo, albedo.mul(vec3(0.62, 0.52, 0.4)), silt.mul(0.75));
    albedo = mix(albedo, albedo.mul(0.7), rim.mul(0.5));
    albedo = mix(albedo, albedo.mul(1.18), washed.mul(0.6));
  }
  const wetAlbedo = albedo.mul(mix(float(darken), float(darken * 0.8), film));
  m.colorNode = mix(wetAlbedo, wetAlbedo.mul(vec3(0.42, 0.44, 0.47)), stand.add(deep).min(1.0));
  let rough = orm.g.mul(roughScale);
  if (extraRough) rough = extraRough(rough, uvw, p, base, orm);
  const wetRough = clamp(rough.mul(0.5).sub(film.mul(0.08)), 0.07, 0.9);
  m.roughnessNode = mix(wetRough, float(0.02), stand);
  // normals: the texture's on dry and wet ground, flattened under water and rung by the drops
  // the normal map in the frame the texture is laid in (u along T, v along B, both in world space)
  const [T, B] = frame ? frame(p) : mapping === 'zy' ? [vec3(0, 0, 1), vec3(0, 1, 0)] : [vec3(1, 0, 0), vec3(0, 0, 1)];
  const tn = texture(set.normal, uvw).xyz.mul(2).sub(1).mul(vec3(normalStrength, normalStrength, 1));
  const texN = transformNormalToView(T.mul(tn.x).add(B.mul(tn.y)).add(normalWorld.mul(tn.z)).normalize());
  const ring = rainRings(vec2(p.x, p.z), U.rainRate).mul(stand);
  const waterN = transformNormalToView(vec3(ring.x.negate(), 1.0, ring.y.negate()).normalize());
  m.normalNode = mix(texN, waterN, stand).normalize();
  m.aoNode = mix(orm.r, float(1), stand);
  return m;
}
