// Rain: streaks falling through the street on the GPU, drifting with the wind, recycled at the top when they reach the ground.
import * as THREE from 'three/webgpu';
import { Fn, instancedArray, instanceIndex, uniform, vec3, vec4, hash, float, If, billboarding, uv, smoothstep, abs } from 'three/tsl';

export function createRain(renderer, { count = 24000, box = [[-9, 0, -30], [9, 28, 32]], windNode = null } = {}) {
  const [lo, hi] = box, size = hi.map((v, c) => v - lo[c]);
  const pos = instancedArray(count, 'vec3'), U = { dt: uniform(1 / 60), wind: uniform(new THREE.Vector3(0, 0, 0)), rate: uniform(1), time: uniform(0) };
  const seedAt = (i, k) => hash(float(i).mul(7.13).add(k * 131.7));
  const init = Fn(() => {
    const i = instanceIndex;
    pos.element(i).assign(vec3(lo[0] + size[0] * 1, 0, 0).mul(0).add(vec3(float(lo[0]).add(seedAt(i, 1).mul(size[0])), float(lo[1]).add(seedAt(i, 2).mul(size[1])), float(lo[2]).add(seedAt(i, 3).mul(size[2])))));
  })().compute(count);
  renderer.compute(init);
  const update = Fn(() => {
    const p = pos.element(instanceIndex);
    // falling at 9.5 m/s, carried by the street's air where it is given (the wind field), else by a uniform wind
    const w = windNode ? windNode(p.xyz) : U.wind;
    const fall = vec3(w.x.mul(0.9), float(-9.5).add(w.y.mul(0.5)), w.z.mul(0.9));
    p.addAssign(fall.mul(U.dt));
    // back to the top, somewhere new, once it hits the street (or the share of drops the rate slider turns off parks there)
    If(p.y.lessThan(lo[1]), () => {
      const r = hash(float(instanceIndex).add(U.time.mul(61.7)));
      p.assign(vec3(float(lo[0]).add(r.mul(size[0])), float(hi[1]).add(seedAt(instanceIndex, 5).mul(4)), float(lo[2]).add(hash(r.mul(91.3)).mul(size[2]))));
    });
    If(p.x.lessThan(lo[0]), () => { p.x.addAssign(size[0]); }); If(p.x.greaterThan(hi[0]), () => { p.x.subAssign(size[0]); });
  })().compute(count);
  // lit by the scene's lights (the clustered lighting finds the signs and lamps near each drop): streaks glow in the colour
  // of whatever shines on them, as rain does at night; a faint cold base so they never vanish
  const m = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, roughness: 0.35, metalness: 0 });
  m.vertexNode = billboarding({ position: pos.toAttribute(), horizontal: true, vertical: false });
  m.normalNode = vec3(0, 0, 1);   // facing the camera (view space)
  // a streak: bright along its middle, fading at the ends; the slider dims the rain by hiding a share of the drops
  const on = smoothstep(U.rate.sub(0.02), U.rate, hash(float(instanceIndex).mul(3.3))).oneMinus();
  const streak = smoothstep(0.5, 0.0, abs(uv().y.sub(0.5))).mul(smoothstep(0.5, 0.2, abs(uv().x.sub(0.5))));
  m.colorNode = vec3(0.85, 0.9, 1.0);
  m.opacityNode = float(0.5).mul(streak).mul(on);
  m.emissiveNode = vec3(0.13, 0.15, 0.2).mul(streak).mul(on);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.012, 0.55), m);
  mesh.count = count; mesh.frustumCulled = false; mesh.name = 'rain';
  return { mesh, U, step(dt, t) { U.dt.value = dt; U.time.value = t; renderer.compute(update); } };
}
