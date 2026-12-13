// The sign's crash, live: when the last cable lets go, the sign becomes Daedala's rigid world (Rapier in the page): its
// pre-cut pieces glued into one body, falling from where the cables left it; the street, the kerbs and the towers solid. The
// glue breaks where it hits, the pieces skid across the wet road, sparks fly and the neon dies.
import * as THREE from 'three/webgpu';
import RAPIER from '@dimforge/rapier3d-simd-compat';
import { createRigidWorld } from 'daedala/solvers/rigid';
import { attribute, texture, vec2, vec3, float, select, abs, step, uniform, mix, max, dot } from 'three/tsl';

export async function createSignCrash({ pieces: pack, groundmesh, manifest, atlas, hangUV, onImpact }) {
  await RAPIER.init();
  const H = manifest.plan.HANGING;
  const world = createRigidWorld(RAPIER, { gravity: 9.81, size: 0.3, dt: 1 / 240, friction: 0.45, restitution: 0.12, linearDamping: 0.05, angularDamping: 0.4, glueStrength: 2600 });
  // the street as drawn (every part's triangles), and the towers as boxes
  const parts = Object.keys(groundmesh).filter(k => k.startsWith('index'));
  const I = new Uint32Array(parts.reduce((a, k) => a + groundmesh[k].length, 0)); let o = 0; for (const k of parts) { I.set(groundmesh[k], o); o += groundmesh[k].length; }
  world.addStatic(groundmesh.position, I);
  for (const t of manifest.plan.TOWERS) {
    const V = new Float32Array([t.x0, -1, t.z0, t.x1, -1, t.z0, t.x1, t.height, t.z0, t.x0, t.height, t.z0, t.x0, -1, t.z1, t.x1, -1, t.z1, t.x1, t.height, t.z1, t.x0, t.height, t.z1]);
    world.addStatic(V, new Uint32Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 1, 2, 6, 1, 6, 5, 0, 4, 7, 0, 7, 3]));
  }
  // the pieces in the sign's own frame
  const byPiece = new Map();
  for (let v = 0; v < pack.piece.length; v++) { const k = pack.piece[v]; let a = byPiece.get(k); if (!a) byPiece.set(k, a = []); a.push(v); }
  const ids = [...byPiece.keys()];
  // what each piece is made of (prt): 0 the acrylic faces, 1 the aluminium rim, 2 the frame, 3 the tubes
  //   faces: printed on the outside (from the atlas, by where on the sign they were), a milky diffuser inside, the broken
  //   edges polished acrylic carrying the light; rim: painted outside, bare inside, bright raw metal where it tore;
  //   frame: galvanised; tubes: glass, glowing until they break
  const power = uniform(1);
  const m = new THREE.MeshStandardNodeMaterial();
  const orig = attribute('orig', 'vec3'), onrm = attribute('onrm', 'vec3'), inside = attribute('inside', 'float'), prt = attribute('prt', 'float');
  const isFace = step(prt, 0.5), isRim = step(0.5, prt).mul(step(prt, 1.5)), isFrame = step(1.5, prt).mul(step(prt, 2.5)), isTube = step(2.5, prt);
  const [u0, v0, u1, v1] = hangUV, flat = step(0.9, abs(onrm.x)).mul(inside.oneMinus());
  const outer = flat.mul(step(0.0, onrm.x.mul(orig.x))), innerF = flat.mul(step(onrm.x.mul(orig.x), 0.0)), edge = float(1).sub(flat);
  const fu = select(onrm.x.greaterThan(0), float(0.5).sub(orig.z.div(H.w)), float(0.5).add(orig.z.div(H.w))), fv = float(0.5).add(orig.y.div(H.h));   // as the hanging sign's box faces: +x runs u toward -z
  const tex = texture(atlas, vec2(fu.mul(u1 - u0).add(u0), fv.oneMinus().mul(v1 - v0).add(v0)));
  const facing = dot(onrm, orig.negate()).greaterThan(0);   // a rim face looking into the box
  const faceC = mix(mix(vec3(0.2, 0.22, 0.23), tex.rgb.mul(0.2).add(0.08), innerF), tex.rgb.mul(0.25), outer);   // the print is on the inside of the acrylic: from inside it shows through, reversed and milky
  const rimC = select(inside.greaterThan(0.5), vec3(0.4, 0.4, 0.42), select(facing, vec3(0.16, 0.165, 0.17), vec3(0.025, 0.025, 0.028)));
  m.colorNode = faceC.mul(isFace).add(rimC.mul(isRim)).add(vec3(0.34, 0.35, 0.36).mul(isFrame)).add(vec3(0.45, 0.47, 0.5).mul(isTube));
  m.metalnessNode = isRim.mul(select(facing.or(inside.greaterThan(0.5)), float(0.8), float(0.25))).add(isFrame.mul(0.7));
  m.roughnessNode = isFace.mul(mix(float(0.12), float(0.3), innerF)).add(isRim.mul(select(inside.greaterThan(0.5), float(0.3), float(0.5)))).add(isFrame.mul(0.5)).add(isTube.mul(0.25));
  m.emissiveNode = tex.rgb.mul(3.4).mul(outer).add(tex.rgb.mul(0.8).add(0.08).mul(innerF)).add(tex.rgb.mul(1.8).add(0.1).mul(edge)).mul(isFace).add(vec3(3.0, 3.1, 3.3).mul(isTube)).mul(power);
  const group = new THREE.Group(); group.visible = false;
  const meshes = ids.map(k => { const mesh = new THREE.Mesh(new THREE.BufferGeometry(), m); mesh.castShadow = true; group.add(mesh); return mesh; });
  const light = new THREE.PointLight(new THREE.Color(H.color), 0, 14, 1.6); group.add(light);
  let started = false, hit = false, tHit = 0, idx = [];
  return {
    group,
    get started() { return started; }, get hit() { return hit; }, get broken() { return world.broken; }, get bodies() { return started ? world.bodyCount() : 0; }, get power() { return power.value; }, get light() { return light.intensity; },
    // the cables let go: the sign at position p, turned q (its frame), moving at v
    start(p, q, v) {
      if (started) return; started = true;
      const R = new THREE.Matrix4().makeRotationFromQuaternion(q), list = [];
      ids.forEach((k, j) => {
        const vs = byPiece.get(k), c = new THREE.Vector3();
        for (const i of vs) c.add(new THREE.Vector3(pack.position[i * 3], pack.position[i * 3 + 1], pack.position[i * 3 + 2]));
        c.multiplyScalar(1 / vs.length);
        const local = new Float32Array(vs.length * 3), nrm = new Float32Array(vs.length * 3), og = new Float32Array(vs.length * 3), on = new Float32Array(vs.length * 3), ins = new Float32Array(vs.length), pr = new Float32Array(vs.length);
        vs.forEach((i, q2) => {
          const r = new THREE.Vector3(pack.position[i * 3], pack.position[i * 3 + 1], pack.position[i * 3 + 2]).sub(c).applyMatrix4(R), n = new THREE.Vector3(pack.normal[i * 3], pack.normal[i * 3 + 1], pack.normal[i * 3 + 2]).transformDirection(R);
          local.set([r.x, r.y, r.z], q2 * 3); nrm.set([n.x, n.y, n.z], q2 * 3);
          og.set([pack.position[i * 3], pack.position[i * 3 + 1], pack.position[i * 3 + 2]], q2 * 3); on.set([pack.normal[i * 3], pack.normal[i * 3 + 1], pack.normal[i * 3 + 2]], q2 * 3); ins[q2] = pack.inside[i]; pr[q2] = pack.part ? pack.part[i] : 0;
        });
        const g = meshes[j].geometry;
        g.setAttribute('position', new THREE.BufferAttribute(local, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
        g.setAttribute('orig', new THREE.BufferAttribute(og, 3)); g.setAttribute('onrm', new THREE.BufferAttribute(on, 3)); g.setAttribute('inside', new THREE.BufferAttribute(ins, 1)); g.setAttribute('prt', new THREE.BufferAttribute(pr, 1));
        const cw = c.clone().applyMatrix4(R).add(p);
        list.push({ local, c: [cw.x, cw.y, cw.z], density: [1190, 2700, 2700, 2500][pr[0] | 0] });   // acrylic, aluminium, steel strip, glass
      });
      idx = world.addPieces(list, { cluster: new Int32Array(list.length), velocity: [v.x, v.y, v.z] });
      group.visible = true; light.intensity = 18;
    },
    step(dt, now) {
      if (!started) return;
      const n = Math.max(1, Math.round(dt * 240));
      for (let s = 0; s < n; s++) {
        world.step();
        if (world.events.length && !hit) {
          hit = true; tHit = now;
          const t = world.transform(idx[world.events[0]]).t; onImpact?.([t.x, t.y, t.z]);
        }
      }
      let cx = 0, cy = 0, cz = 0;
      idx.forEach((k, j) => { const { t, q } = world.transform(k); meshes[j].position.set(t.x, t.y, t.z); meshes[j].quaternion.set(q.x, q.y, q.z, q.w); cx += t.x; cy += t.y; cz += t.z; });
      light.position.set(cx / idx.length, cy / idx.length + 0.3, cz / idx.length);
      // the neon dies after the impact: a few stutters, then out
      if (hit) { const a = now - tHit; power.value = a < 1.6 ? (Math.sin(a * 37) > 0.2 ? 1 - a / 1.6 : 0.05) : 0; light.intensity = 18 * power.value; }
    },
  };
}
