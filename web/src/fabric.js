// Cloth that looks like cloth: the photo-scanned weaves (ambientCG, CC0) tinted to each piece's colour, matte with a
// sheen at grazing angles instead of a plastic gloss, and taking the rain as each fabric does: nylon sheds it in beads
// (bright points, the weave dry between them), canvas, cotton and denim soak it up and go dark. Maps run in metres along
// the cloth (the `uvm` attribute, or a node given), so a weave is the same size on every piece.
import * as THREE from 'three/webgpu';
import { texture, attribute, vec2, vec3, float, mix, dot, normalMap, smoothstep, mx_worley_noise_float } from 'three/tsl';
import { loadSet, loadedSet } from './surfaces.js';

const KIND = {
  nylon: { tile: 0.3, rough: [0.42, 0.62], soak: 0.15, sheen: 0.35, normal: 0.8, beads: true },
  canvas: { tile: 0.45, rough: [0.7, 0.9], soak: 0.55, sheen: 0.5, normal: 1.3, beads: false },
  canvas2: { tile: 0.45, rough: [0.68, 0.88], soak: 0.5, sheen: 0.5, normal: 1.2, beads: false },
  denim: { tile: 0.35, rough: [0.7, 0.92], soak: 0.6, sheen: 0.45, normal: 1.3, beads: false },
  cotton: { tile: 0.3, rough: [0.75, 0.95], soak: 0.65, sheen: 0.6, normal: 1.0, beads: false },
};

// load every weave, and measure each one's mean brightness (so a tint comes out as the colour asked for)
export async function loadFabrics() {
  await Promise.all(Object.keys(KIND).map(n => loadSet(n, { opacity: n === 'cotton' })));
  for (const n of Object.keys(KIND)) {
    const set = loadedSet(n), c = document.createElement('canvas'); c.width = c.height = 16;
    const g = c.getContext('2d'); g.drawImage(set.color.image, 0, 0, 16, 16);
    const d = g.getImageData(0, 0, 16, 16).data; let s = 0;
    for (let i = 0; i < d.length; i += 4) s += Math.pow((d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255, 2.2);
    set.meanLum = Math.max(0.02, s / 256);
  }
}

// name: one of KIND; color [r,g,b] (linear) or colorNode; uvNode: metres along the cloth (default the uvm attribute);
// pooled: a node 0..1 where water stands on it (the tarp), glossy there
export function fabric(name, { color = [0.5, 0.5, 0.5], colorNode = null, uvNode = null, pooled = null, tile = null, side = THREE.DoubleSide } = {}) {
  const set = loadedSet(name), k = KIND[name];
  const q = (uvNode ?? attribute('uvm', 'vec2')).div(tile ?? k.tile);
  const t = texture(set.color, q), orm = texture(set.orm, q);
  const weave = dot(t.rgb, vec3(0.3, 0.59, 0.11)).div(set.meanLum);
  const tint = colorNode ?? vec3(...color);
  let base = tint.mul(weave.mul(0.5).add(0.5)).mul(1 - 0.35 * k.soak);
  let rough = mix(float(k.rough[0]), float(k.rough[1]), orm.g).sub(0.12 * k.soak);
  if (k.beads) {
    // beads of rain standing on the weave: points of gloss, a little darker under each
    const w = mx_worley_noise_float(vec3(q.x.mul(9.0), q.y.mul(9.0), 0.0)), bead = float(1).sub(smoothstep(0.06, 0.15, w));
    base = base.mul(bead.mul(-0.18).add(1)); rough = mix(rough, float(0.04), bead);
  }
  if (pooled) { base = base.mul(pooled.mul(-0.45).add(1)); rough = mix(rough, float(0.04), pooled); }
  const m = new THREE.MeshPhysicalNodeMaterial({ side, metalness: 0, sheen: 1, sheenRoughness: 0.55 });
  m.colorNode = base; m.roughnessNode = rough;
  m.sheenNode = tint.mul(k.sheen * 1.4).add(0.01);   // the fibres' sheen takes the cloth's own colour
  m.normalNode = normalMap(texture(set.normal, q), vec2(k.normal, k.normal));
  return m;
}
