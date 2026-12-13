// Steam, live: Daedala's smoke solver over the street (vents as sources, the ground and buildings as solid), drawn by marching
// rays through its density buffer on the GPU.
import * as THREE from 'three/webgpu';
import { createSmoke } from 'daedala/solvers/smoke';
import { Fn, Loop, vec3, vec4, float, int, floor, clamp, exp, max, min, positionWorld, cameraPosition, mix, smoothstep, fract, hash, screenCoordinate } from 'three/tsl';

export function createSteam(renderer, ground, manifest, { lo = [-5.33, 0, -12], hi = [5.33, 12, 28], dx = 1 / 3 } = {}) {
  const NX = Math.round((hi[0] - lo[0]) / dx), NY = Math.round((hi[1] - lo[1]) / dx), NZ = Math.round((hi[2] - lo[2]) / dx), NC = NX * NY * NZ;
  const [GX, GZ] = manifest.ground.dims, gdx = manifest.ground.dx, [gox, , goz] = manifest.ground.origin;
  const g = (x, z) => { const i = Math.min(GX - 1, Math.max(0, Math.floor((x - gox) / gdx))), k = Math.min(GZ - 1, Math.max(0, Math.floor((z - goz) / gdx))); return k * GX + i; };
  const solid = new Float32Array(NC), source = new Float32Array(NC * 4);
  for (let k = 0; k < NZ; k++) for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const x = lo[0] + (i + 0.5) * dx, y = lo[1] + (j + 0.5) * dx, z = lo[2] + (k + 0.5) * dx, c = i + NX * (j + NY * k), gi = g(x, z);
    if (ground.solid[gi] > 0.5 || y < ground.height[gi]) solid[c] = 1;
  }
  const vents = [...manifest.plan.VENTS, ...(manifest.plan.CART ? [{ x: manifest.plan.CART.x - 0.05, z: manifest.plan.CART.z - 0.35, lift: 1.1, r: 0.3 }] : []),
    ...(manifest.plan.MANHOLES ?? []).filter(m => m.steam).map(m => ({ x: m.x + 0.18, z: m.z, lift: 0.25, r: 0.42, strength: 1.8 }))];
  for (const v of vents) {
    if (v.x < lo[0] || v.x > hi[0] || v.z < lo[2] || v.z > hi[2]) continue;
    const y0 = ground.height[g(v.x, v.z)] + (v.lift ?? 0.3);
    for (let k = 0; k < NZ; k++) for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const x = lo[0] + (i + 0.5) * dx, y = lo[1] + (j + 0.5) * dx, z = lo[2] + (k + 0.5) * dx;
      if (Math.hypot(x - v.x, y - y0, z - v.z) > (v.r ?? 0.45)) continue;
      const c = (i + NX * (j + NY * k)) * 4, f = v.strength ?? 1; source[c] = 0.65 * f; source[c + 1] = 1.6 * f; source[c + 2] = 0.6 * f;
    }
  }
  const sim = createSmoke(renderer, { nx: NX, ny: NY, nz: NZ, dx, solid, source, buoyancy: 0.9, dissipation: 0.42, cooling: 0.5, windRate: 0.35, turbulence: 2.2, turbulenceScale: 0.9, openTop: true, iterations: 24 });
  const S = sim.buffers.scalars;
  // the volume: a box drawn from inside (back faces), marching from the camera (or where the ray enters) to the box's far side
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.BackSide });
  const LO = vec3(...lo), HI = vec3(...hi);
  m.colorNode = Fn(() => {
    const ro = cameraPosition, end = positionWorld, rd = end.sub(ro).normalize(), tEnd = end.sub(ro).length();
    const t0 = LO.sub(ro).div(rd), t1 = HI.sub(ro).div(rd), tmin = max(max(min(t0.x, t1.x), min(t0.y, t1.y)), min(t0.z, t1.z));
    const STEPS = 40, ds = tEnd.sub(max(tmin, 0.0)).div(STEPS);
    // start each pixel's march at a random fraction of a step, so the steps do not show as bands
    const tStart = max(tmin, 0.0).add(hash(screenCoordinate.x.add(screenCoordinate.y.mul(1931.0))).mul(ds));
    const at = (i, j, k) => S.element(clamp(i, 0, NX - 1).add(clamp(j, 0, NY - 1).mul(NX)).add(clamp(k, 0, NZ - 1).mul(NX * NY))).x;
    const col = vec3(0).toVar(), a = float(0).toVar();
    Loop(STEPS, ({ i }) => {
      const p = ro.add(rd.mul(tStart.add(float(i).mul(ds))));
      // trilinear between cell centres
      const q = p.sub(LO).div(dx).sub(0.5), f = floor(q), t = q.sub(f), i0 = int(f.x), j0 = int(f.y), k0 = int(f.z);
      const x00 = mix(at(i0, j0, k0), at(i0.add(1), j0, k0), t.x), x10 = mix(at(i0, j0.add(1), k0), at(i0.add(1), j0.add(1), k0), t.x);
      const x01 = mix(at(i0, j0, k0.add(1)), at(i0.add(1), j0, k0.add(1)), t.x), x11 = mix(at(i0, j0.add(1), k0.add(1)), at(i0.add(1), j0.add(1), k0.add(1)), t.x);
      const d = mix(mix(x00, x10, t.y), mix(x01, x11, t.y), t.z);
      const alpha = float(1).sub(exp(d.mul(-2.0).mul(ds)));
      // lit from below by the shop signs (warm pink), cooler and bluer higher up in the neon haze
      const light = mix(vec3(1.0, 0.6, 0.85), vec3(0.5, 0.68, 0.95), smoothstep(1.0, 8.0, p.y)).mul(0.42);
      col.addAssign(light.mul(alpha).mul(a.oneMinus()));
      a.addAssign(alpha.mul(a.oneMinus()));
    });
    return vec4(col, a);
  })();
  const box = new THREE.Mesh(new THREE.BoxGeometry(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]), m);
  box.position.set((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2);
  box.renderOrder = 10; box.name = 'steam';
  return { mesh: box, sim, cells: NC, step(dt) { sim.step(dt, 1); }, setWind(w) { sim.U.wind.value.set(w, 0, w * 0.25); }, setWindVec(x, z) { sim.U.wind.value.set(x, 0, z); } };
}
