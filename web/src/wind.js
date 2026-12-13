// The street's wind: Daedala's smoke solver as moving air over the whole street (no smoke, just air), the towers solid, the
// storm pulling it along at a speed that gusts. Squeezed between the towers it runs fast down the street, eddies in the alley
// and behind the signs; everything that moves in the wind samples it: the rain and the spray on the GPU (velocityNode), the
// cables and the cloth on the CPU (a snapshot read back every few frames).
import { createSmoke } from 'daedala/solvers/smoke';

export function createWind(renderer, manifest, { lo = [-12, 0, -36], hi = [12, 26, 36], dx = 1 } = {}) {
  const NX = Math.round((hi[0] - lo[0]) / dx), NY = Math.round((hi[1] - lo[1]) / dx), NZ = Math.round((hi[2] - lo[2]) / dx), NC = NX * NY * NZ;
  const solid = new Float32Array(NC);
  for (const t of manifest.plan.TOWERS) for (let k = 0; k < NZ; k++) for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const x = lo[0] + (i + 0.5) * dx, y = lo[1] + (j + 0.5) * dx, z = lo[2] + (k + 0.5) * dx;
    if (x > t.x0 && x < t.x1 && z > t.z0 && z < t.z1 && y < t.height + 0.3) solid[i + NX * (j + NY * k)] = 1;
  }
  const sim = createSmoke(renderer, { nx: NX, ny: NY, nz: NZ, dx, origin: lo, solid, windRate: 0.9, turbulence: 1.6, turbulenceScale: 3, openTop: true, iterations: 14, buoyancy: 0 });
  // the storm's wind: mostly down the street from the north, toward the camera, with a little across it; gusts every few
  // seconds, and a storm gust on demand
  const dir = [0.3, 0, 1], dl = Math.hypot(...dir); dir.forEach((v, k) => (dir[k] = v / dl));
  let base = 2.5, gustUntil = -1, gustPeak = 0, snap = null, frame = 0, reading = false, speedNow = base;
  return {
    sim, velocityNode: sim.velocityNode,
    get speed() { return speedNow; },
    setBase(w) { base = w; },
    gust(peak, seconds, now) { gustPeak = peak; gustUntil = now + seconds; },
    step(dt, t) {
      const g = t < gustUntil ? gustPeak * Math.sin(Math.PI * Math.min(1, (gustUntil - t) / 1.2)) : 0;
      speedNow = base * (1 + 0.35 * Math.sin(t * 0.37) + 0.25 * Math.sin(t * 1.13 + 1.7)) + Math.max(0, g);
      sim.U.wind.value.set(dir[0] * speedNow, 0, dir[2] * speedNow);
      sim.step(dt, 1);
      if (++frame % 6 === 0 && !reading) { reading = true; sim.readVelocity().then(s => { snap = s; reading = false; }); }
    },
    // the air at a point, for the CPU solvers (the uniform wind until the first snapshot arrives)
    at(x, y, z) { return snap ? sim.velocityAt(snap, x, y, z) : [dir[0] * speedNow, 0, dir[2] * speedNow]; },
  };
}
