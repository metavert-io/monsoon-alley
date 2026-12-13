// The water, live: Daedala's shallow-water solver running in the page over the baked street, with the rain, the roofs'
// downspouts and the drains feeding it; and a surface mesh that reads the depth straight from the solver's GPU buffer.
import * as THREE from 'three/webgpu';
import { createSWE } from 'daedala/solvers/swe';
import { attribute, vertexIndex, positionLocal, vec2, vec3, vec4, float, int, select, smoothstep, time, mx_noise_float, normalWorld, positionWorld, mix, max, floor, clamp, instancedArray, Fn, length, dot, output } from 'three/tsl';

// foam's brightness held under the bloom's threshold (0.72): its brightest channel unchanged up to 0.35, then easing toward
// 0.7 (lit white water must not glow)
export const underBloom = rgb => {
  const m = max(rgb.r, max(rgb.g, rgb.b)), e = max(m.sub(0.35), 0);
  return rgb.mul(float(0.35).add(e.div(e.div(0.35).add(1))).div(max(m, 1e-4)).min(1));
};

export function createWater(renderer, ground, manifest) {
  const [NX, NZ] = manifest.ground.dims, dx = manifest.ground.dx, [ox, , oz] = manifest.ground.origin, N = NX * NZ, plan = manifest.plan;
  const bed = new Float32Array(N), open = new Float32Array(N);
  for (let i = 0; i < N; i++) { bed[i] = ground.height[i] + (ground.solid[i] > 0.5 ? 30 : 0); open[i] = ground.solid[i] > 0.5 ? 0 : 1; }
  const hu = new Float32Array(N), hv = new Float32Array(N);
  for (let i = 0; i < N; i++) { hu[i] = ground.u[i] * ground.water[i]; hv[i] = ground.v[i] * ground.water[i]; }
  const cellX = i => ox + ((i % NX) + 0.5) * dx, cellZ = i => oz + (Math.floor(i / NX) + 0.5) * dx;
  // drains (held empty); the ones near the sag can be blocked
  const drainCells = [], nearSag = [];
  for (let i = 0; i < N; i++) if (ground.drains[i] > 0.5) { drainCells.push(i); if (Math.hypot(cellX(i) - plan.DIP.x, cellZ(i) - plan.DIP.z) < 8) nearSag.push(i); }
  const hold = blocked => { const h = new Float32Array(N).fill(-1); for (const i of drainCells) if (!(blocked && nearSag.includes(i))) h[i] = 0; return h; };
  // sources: rain on open ground, and each roof's rain down its downspout
  const spoutCells = plan.SPOUTS.map(s => { const cells = []; for (let i = 0; i < N; i++) if (Math.hypot(cellX(i) - s.x, cellZ(i) - s.z) <= 0.3) cells.push(i); return { cells, roof: s.roof }; });
  const source = (rainMmH, extra) => {
    const rate = rainMmH / 1000 / 3600, src = new Float32Array(N);
    for (let i = 0; i < N; i++) src[i] = rate * open[i];
    for (const s of spoutCells) for (const i of s.cells) src[i] += s.roof * rate / (s.cells.length * dx * dx);
    if (extra) for (const [i, r] of extra) src[i] += r;
    return src;
  };
  // (foam where the water breaks: only a flood's front runs fast enough for it, not the gutters' streams; and the white
  // water the 3D surge hands back as its wave leaves it, carried on downhill, fading)
  const sim = createSWE(renderer, { nx: NX, nz: NZ, dx, bed, water: ground.water, hu, hv, manning: 0.016, order: 2, dry: 1e-4, source: source(plan.RAIN), hold: hold(false), foam: { make: 1.5, life: 3, froude: [1.9, 3.2], slope: [0.35, 0.8] } });
  // the depth to draw, where it is not the solver's own: under the 3D water's regions (web/src/liquid.js) their columns'
  // depth, so one water surface runs round and under them (negative: the solver's own); and the bed as it was (the solver's
  // is raised where a region holds the water)
  const show = instancedArray(new Float32Array(N).fill(-1), 'float');
  const bedShown = instancedArray(Float32Array.from(bed), 'float').toReadOnly();
  const depthAt = i => { const o = show.element(i); return select(o.greaterThanEqual(0), o, sim.watA.element(i).x); };
  // the drawn water's level at a world (x, z), between the four nearest cells (for the 3D water to meet it at its sides)
  const levelAt = xz => {
    const qx = xz.x.sub(ox).div(dx).sub(0.5), qz = xz.y.sub(oz).div(dx).sub(0.5), fx = floor(qx), fz = floor(qz), tx = qx.sub(fx), tz = qz.sub(fz);
    const L = (a, b) => { const i = clamp(int(fz).add(b), 0, NZ - 1).mul(NX).add(clamp(int(fx).add(a), 0, NX - 1)); return bedShown.element(i).add(max(depthAt(i), 0)); };
    return mix(mix(L(0, 0), L(1, 0), tx), mix(L(0, 1), L(1, 1), tx), tz).add(0.003);
  };

  // the surface: one vertex per cell over the open ground, lifted to bed + depth on the GPU; hidden where it is dry
  const P = new Float32Array(N * 3), bedA = new Float32Array(N), idx = [];
  for (let i = 0; i < N; i++) { P[i * 3] = cellX(i); P[i * 3 + 1] = 0; P[i * 3 + 2] = cellZ(i); bedA[i] = ground.height[i]; }
  for (let k = 0; k + 1 < NZ; k++) for (let i = 0; i + 1 < NX; i++) {
    const a = k * NX + i, b = a + 1, c = a + NX, d = c + 1;
    if (ground.solid[a] + ground.solid[b] + ground.solid[c] + ground.solid[d] > 0.5) continue;
    idx.push(a, c, b, b, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('bed', new THREE.BufferAttribute(bedA, 1)); geo.setIndex(idx);
  const m = new THREE.MeshPhysicalNodeMaterial({ transparent: true, roughness: 0.04, metalness: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.03 });
  const h = depthAt(vertexIndex), b = attribute('bed', 'float');
  // the surface sits at bed + depth (a hair above, so the ground never shows through); thin water fades out, no spikes at edges
  m.positionNode = vec3(positionLocal.x, b.add(max(h, 0)).add(0.003), positionLocal.z);
  // depth per pixel, between the four nearest cells, so puddle edges are smooth curves and not the 25 cm grid
  const q = vec3(positionWorld.x.sub(ox).div(dx).sub(0.5), 0, positionWorld.z.sub(oz).div(dx).sub(0.5)), f = floor(q), t = q.sub(f);
  const cellAt = (a, b) => clamp(int(f.z).add(b), 0, NZ - 1).mul(NX).add(clamp(int(f.x).add(a), 0, NX - 1));
  const hAt = (a, b) => depthAt(cellAt(a, b));
  const hp = mix(mix(hAt(0, 0), hAt(1, 0), t.x), mix(hAt(0, 1), hAt(1, 1), t.x), t.z);
  // raindrops ring the surface: a fast-changing small-scale noise bends the normal
  const rip = mx_noise_float(vec3(positionWorld.x.mul(9), time.mul(3.5), positionWorld.z.mul(9))).mul(0.12);
  // where the water runs deep and fast (the flood), long ripples drift downstream on it, so the lights reflect in it
  // stretched along the flow (its velocity between the four nearest cells, from the solver's discharge)
  const flow = Fn(() => {
    const qAt = (a, b) => sim.watA.element(cellAt(a, b)).yz;
    const hq = mix(mix(qAt(0, 0), qAt(1, 0), t.x), mix(qAt(0, 1), qAt(1, 1), t.x), t.z);
    const v = hq.div(max(hp, 0.02)).toVar(), sp = length(v), dir = select(sp.greaterThan(0.05), v.div(max(sp, 0.05)), vec2(0, -1)), perp = vec2(dir.y.negate(), dir.x);
    const along = dot(positionWorld.xz, dir), across = dot(positionWorld.xz, perp);
    const streak = mx_noise_float(vec3(along.mul(0.7).sub(time.mul(sp).mul(0.7)), across.mul(9), time.mul(0.25)));
    return vec3(perp.x, 0, perp.y).mul(streak.mul(clamp(sp.mul(0.3), 0, 0.45)).mul(smoothstep(0.03, 0.1, hp)));
  })();
  m.normalNode = normalWorld.add(vec3(rip, 0, mx_noise_float(vec3(positionWorld.z.mul(9), time.mul(3.1), positionWorld.x.mul(9))).mul(0.12))).add(flow).normalize();
  m.opacityNode = smoothstep(0.0012, 0.005, hp).mul(0.94);
  // foam: its cover between the four nearest cells (none where a 3D region draws the water), torn into clots; matte, lying
  // on the water, held under the bloom's threshold
  const cAt = (a, b) => { const i = cellAt(a, b), W = sim.watA.element(i); return select(show.element(i).greaterThanEqual(0), float(0), clamp(W.w.div(max(W.x, 1e-3)), 0, 1)); };
  const fp = positionWorld.mul(2.4).add(vec3(0, time.mul(0.6), 0)), clots = mx_noise_float(fp).mul(0.7).add(mx_noise_float(fp.mul(2.7)).mul(0.3));
  const cover = mix(mix(cAt(0, 0), cAt(1, 0), t.x), mix(cAt(0, 1), cAt(1, 1), t.x), t.z);
  const foam = smoothstep(0.3, 0.8, cover.add(clots.mul(0.35).mul(smoothstep(0.02, 0.15, cover)))).mul(smoothstep(0.02, 0.05, hp));
  m.colorNode = mix(vec3(0.01, 0.013, 0.02), vec3(0.44, 0.45, 0.47).mul(clots.mul(0.4).add(0.8)), foam);
  m.roughnessNode = mix(float(0.04), float(1), foam); m.clearcoatNode = float(1).sub(foam);
  m.outputNode = vec4(mix(output.rgb, underBloom(output.rgb), foam), output.a);
  const mesh = new THREE.Mesh(geo, m);
  mesh.frustumCulled = false; mesh.name = 'water';

  let rain = plan.RAIN, blocked = false, splash = null, inflow = null;
  // a surge: water pouring into the street at its high south end (a flooded street above running down into this one)
  const withInflow = src => { if (inflow) for (const [i, r] of inflow) src[i] += r; return src; };
  return {
    sim, mesh, open, bed, origin: [ox, oz], show, bedShown, depthAt, levelAt,
    step(dt) { if (splash && performance.now() > splash) { splash = null; sim.setInputs(withInflow(source(rain)), null); } sim.step(dt, 8); },
    setRain(mmH) { rain = mmH; sim.setInputs(withInflow(source(rain)), null); },
    setBlocked(on) { blocked = on; sim.setInputs(null, hold(blocked)); },
    // m^3/s spread over the road's width at z (0: stop)
    surge(rate, z = 31) {
      if (!rate) { inflow = null; sim.setInputs(source(rain), null); return; }
      const cells = []; for (let i = 0; i < N; i++) if (Math.abs(cellX(i)) < plan.ROAD && Math.abs(cellZ(i) - z) < 0.6 && open[i]) cells.push(i);
      inflow = cells.map(i => [i, rate / (cells.length * dx * dx)]); sim.setInputs(withInflow(source(rain)), null);
    },
    // a burst of water where something lands (a pulse of source for a moment)
    splash(x, z, volume = 0.25) {
      const cells = []; for (let i = 0; i < N; i++) if (Math.hypot(cellX(i) - x, cellZ(i) - z) < 0.8 && open[i]) cells.push(i);
      if (!cells.length) return;
      const r = volume / (cells.length * dx * dx) / 0.15;
      sim.setInputs(withInflow(source(rain, cells.map(i => [i, r]))), null); splash = performance.now() + 150;
    },
    groundAt(x, z) { const i = Math.min(NX - 1, Math.max(0, Math.floor((x - ox) / dx))), k = Math.min(NZ - 1, Math.max(0, Math.floor((z - oz) / dx))); return ground.height[k * NX + i]; },
  };
}
