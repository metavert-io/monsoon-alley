// The street's water in 3D where it does something the flat water cannot: Daedala's liquid (particles on a grid, live) in
// boxes set into the street's shallow water, which hand water back and forth with it across their sides.
//   - the tarp's dump: when the tarp lets go, its water falls as a slab onto the pavement, splashes and sheets off into the
//     gutter (a region round the tarp, from the time it spills until it is calm again);
//   - the downspouts: the two nearest the camera pour as streams that arc out and splatter (small regions that follow the
//     camera from spout to spout);
//   - the surge: when the drains block and the street above floods, the water arrives as a wave that rolls down over the sag,
//     shoving the scooters and lifting and floating the rubbish (a region across the street there, with the scooters and
//     the rubbish as rigid bodies the water pushes, from the surge on).
// One surface draws them all (lit by the street's lights, in its reflections), with their spray and foam.
import * as THREE from 'three/webgpu';
import RAPIER from '@dimforge/rapier3d-simd-compat';
import { createLiquid } from 'daedala/solvers/liquid';
import { coupleShallow } from 'daedala/solvers/liquid-swe';
import { coupleBodies } from 'daedala/solvers/liquid-rigid';
import { createWhitewater } from 'daedala/solvers/liquid-whitewater';
import { createLiquidSurface, whitewaterMesh, dropletMesh } from 'daedala/solvers/liquid-surface';
import { loadModel } from './models.js';
import { underBloom } from './water.js';
import { instancedArray, Fn, int, float, instanceIndex, vec2, vec3, vec4, texture, screenUV, positionWorld, cameraWorldMatrix, cameraViewMatrix, mx_noise_float, time, clamp, smoothstep, mix, normalize, select, length, max, dot, exp, output, If, floor, round, atomicAdd, atomicLoad, atomicStore } from 'three/tsl';

const Q = new URLSearchParams(location.search), q_noPause = Q.get('pause') === '0';
const snap = (v, d, up) => (up ? Math.ceil(v / d - 1e-6) : Math.floor(v / d + 1e-6)) * d;

export async function createStreetLiquid(renderer, { manifest, groundPack, water, wind, scooters = [], junkPack = null, tarpBox = null, spouts: withSpouts = true }) {
  const plan = manifest.plan, [NX, NZ] = manifest.ground.dims, gdx = manifest.ground.dx, [ox, , oz] = manifest.ground.origin;
  // the ground as the liquid sees it: the street's heights, buildings as tall solid blocks
  const height = new Float32Array(NX * NZ);
  for (let i = 0; i < NX * NZ; i++) height[i] = groundPack.height[i] + (groundPack.solid[i] > 0.5 ? 30 : 0);
  const ground = { height, nx: NX, nz: NZ, dx: gdx, origin: [ox, 0, oz] };
  const groundAt = (x, z) => { const i = Math.min(NX - 1, Math.max(0, Math.floor((x - ox) / gdx))), k = Math.min(NZ - 1, Math.max(0, Math.floor((z - oz) / gdx))); return height[k * NX + i]; };
  const minGround = (x0, x1, z0, z1) => { let m = Infinity; for (let z = z0; z < z1; z += gdx) for (let x = x0; x < x1; x += gdx) m = Math.min(m, groundAt(x + gdx / 2, z + gdx / 2)); return m; };
  // a region on whole shallow-water cells (x and z), dx dividing them
  const region = (x0, x1, z0, z1, tall, dx, extra) => {
    const X0 = ox + snap(x0 - ox, gdx), X1 = ox + snap(x1 - ox, gdx, true), Z0 = oz + snap(z0 - oz, gdx), Z1 = oz + snap(z1 - oz, gdx, true);
    const y0 = minGround(X0, X1, Z0, Z1) - 2 * dx;
    return createLiquid(renderer, { nx: Math.round((X1 - X0) / dx), ny: Math.ceil(tall / dx), nz: Math.round((Z1 - Z0) / dx), dx, origin: [X0, y0, Z0], ground, pressure: 'multigrid', cycles: 3, minSubsteps: 1, maxSubsteps: 6, ...extra });
  };

  // ---- the tarp's dump
  // (the region reaches up past the tarp, so its water falls as one sheet in it, from the edge it pours off)
  const tarpFloor = tarpBox ? minGround(tarpBox.min[0], tarpBox.max[0], tarpBox.min[2], tarpBox.max[2]) : 0;
  // (only where the water falls and runs: from just inside the pole line, where the edge that gives way hangs, out over the
  // kerb into the gutter; fine enough, a twelfth of a metre, that a sheet a few centimetres thick is water, not drops)
  const tarp = tarpBox ? region(-(plan.ROAD + 0.55) - 0.6, -plan.ROAD + 0.7, tarpBox.min[2] - 0.4, tarpBox.max[2] + 0.4, tarpBox.max[1] - tarpFloor + 0.35, 0.25 / 3, { particles: 24000 }) : null;
  const tarpTop = tarp ? tarp.origin[1] + tarp.NY * tarp.dx - 0.1 : 0;
  const tarpHand = tarp ? coupleShallow(renderer, tarp, water.sim, { origin: [ox, oz], bed: height }) : null;
  const tarpWhite = tarp ? createWhitewater(renderer, tarp, { count: 20000, trappedAir: 16, crest: 24, speed: [1.2, 4.5], wind: wind.velocityNode }) : null;
  let tarpOn = false, tarpQuiet = 0, tarpCarry = 0;

  // ---- the surge: across the street over the sag, where the scooters stand and the rubbish is piled
  // (from just past the last scooter to the pile: the front is what needs 3D; the street's water carries the rest. Kept
  // cheap: 1.1 m tall, which clears the wave's splash over the highest ground in it by half a metre; particles for the
  // front and the flood behind it, not for a full box; at most three substeps)
  const surge = region(-plan.KERB_TO, plan.KERB_TO, -1.0, 7.5, 1.1, 0.125, { particles: 64000, perCell: 4, maxBodies: 16, cycles: 2, maxSubsteps: 3, cfl: 1.25, sides: { z0: 'open' } });
  const surgeHand = coupleShallow(renderer, surge, water.sim, { origin: [ox, oz], bed: height });
  const surgeWhite = createWhitewater(renderer, surge, { count: 20000, tries: 2048, trappedAir: 10, crest: 16, speed: [1.2, 4], wind: wind.velocityNode });
  // (the flood behind the wave: water coming in over the road at the region's uphill side for a few seconds after the
  // wave, a sheet that thins as it goes, until the street's own flood, slower, arrives to take over)
  const zUp = surge.origin[2] + surge.NZ * surge.dx, upRoad = groundAt(0, zUp - 0.25);
  const FLOOD = { secs: 5, depth: 0.22, speed: 2.4 };
  let surgeT = 0, floodCarry = 0;
  // ... and its way out: downhill the street runs on, so the region's downhill side is open, not a wall (as a wall, with the
  // street's water taking water across it only as fast as still water would spill, the wave piled up against it, a white
  // wall across the street, and the flood behind it stood as a pond); particles running out through its last two cells go
  // on into the street's water just past it, with their momentum
  const { i0: ci0, k0: ck0, width: cw } = surgeHand.columns, FP = 1024, zOut = surge.origin[2] + 2 * surge.dx;
  const outAcc = instancedArray(cw * 4, 'int').toAtomic();
  const outTake = Fn(() => {
    const P = surge.buffers.pos.element(instanceIndex), V = surge.buffers.vel.element(instanceIndex);
    If(P.w.greaterThan(0.5).and(P.z.lessThan(zOut)).and(V.z.lessThan(-0.02)), () => {
      const c = clamp(int(floor(P.x.sub(ox).div(gdx))).sub(ci0), 0, cw - 1).toVar();
      // (its share of white water: by its speed, a little more readily than the surface draws it, as the white the wave
      // carries out goes on as the street water's foam)
      atomicAdd(outAcc.element(c.mul(4)), int(1));
      atomicAdd(outAcc.element(c.mul(4).add(1)), int(round(V.x.mul(FP))));
      atomicAdd(outAcc.element(c.mul(4).add(2)), int(round(V.z.mul(FP))));
      atomicAdd(outAcc.element(c.mul(4).add(3)), int(round(smoothstep(1.0, 2.4, length(V.xyz)).mul(FP))));
      surge.tsl.kill(int(instanceIndex));
    });
  })().compute(surge.NP);
  const outGive = Fn(() => {
    const c = int(instanceIndex), W = water.sim.watA.element(int((ck0 - 1) * NX + ci0).add(c)), k = float(surge.Vp / (gdx * gdx));
    const at = j => float(atomicLoad(outAcc.element(c.mul(4).add(j)))), n = at(0), mx = at(1).div(FP), mz = at(2).div(FP), mf = at(3).div(FP);
    W.assign(vec4(W.x.add(n.mul(k)), W.y.add(mx.mul(k)), W.z.add(mz.mul(k)), W.w.add(mf.mul(k))));
    for (let j = 0; j < 4; j++) atomicStore(outAcc.element(c.mul(4).add(j)), int(0));
  })().compute(cw);
  let surgeOn = false;
  // its bodies: the scooters (a box from the ground to the seat, about 180 kg), the rubbish in it (each piece's box)
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  {
    // the ground and the buildings under the region, as a triangle mesh
    const o = surge.origin, x0 = o[0] - 1, x1 = o[0] + surge.NX * surge.dx + 1, z0 = o[2] - 1, z1 = o[2] + surge.NZ * surge.dx + 1;
    const cols = Math.round((x1 - x0) / gdx) + 1, rows = Math.round((z1 - z0) / gdx) + 1, V = [], I = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const x = x0 + c * gdx, z = z0 + r * gdx; V.push(x, groundAt(x, z), z); }
    for (let r = 0; r + 1 < rows; r++) for (let c = 0; c + 1 < cols; c++) { const a = r * cols + c; I.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1); }
    world.createCollider(RAPIER.ColliderDesc.trimesh(Float32Array.from(V), Uint32Array.from(I)).setFriction(0.6));
  }
  const bodyList = [], movers = [];
  for (const sc of scooters) {
    const gy = groundAt(sc.x, sc.z), h = [0.25, 0.2, 0.78], q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), sc.yaw);
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(sc.x, gy + h[1] + 0.005, sc.z).setRotation(q).setLinearDamping(0.2).setAngularDamping(0.6).setCanSleep(true));
    world.createCollider(RAPIER.ColliderDesc.cuboid(...h).setDensity(600).setFriction(0.55), body);
    bodyList.push({ body, halfExtents: h });
    movers.push({ body, group: sc.group, lift: h[1] });   // (the drawn scooter stands on the ground; the box's centre is a half-height up)
  }
  // the rubbish: pieces from the settled pack inside the region, as bodies and as their own instances
  const DENS = { trashbag: 160, cardboard_box_01: 220, plastic_crate_01: 300, plastic_crate_02: 300, plastic_crate_03: 300, metal_trash_can: 450, can_rusted: 420, wooden_crate_01: 380, metal_jerrycan: 330 };
  const floating = new THREE.Group(); floating.name = 'floating_junk';
  const inSurge = (x, z) => x > surge.origin[0] + 0.15 && x < surge.origin[0] + surge.NX * surge.dx - 0.15 && z > surge.origin[2] + 0.15 && z < surge.origin[2] + surge.NZ * surge.dx - 0.15;
  if (junkPack) {
    const P = junkPack.place, ids = manifest.junkModels;
    for (let o = 0; o < P.length; o += 14) {
      const t = P.subarray(o + 11, o + 14); if (!inSurge(t[0], t[2])) continue;
      const id = ids[P[o]], g = await loadModel(id); if (!g) continue;
      const s = P[o + 1], R = P.subarray(o + 2, o + 11), size = new THREE.Vector3(), c = new THREE.Vector3(); g.box.getSize(size); g.box.getCenter(c);
      // world = R (s (v - lift)) + t: the box's centre in the world, and its rotation
      const M = new THREE.Matrix4().set(R[0] * s, R[1] * s, R[2] * s, t[0], R[3] * s, R[4] * s, R[5] * s, t[1], R[6] * s, R[7] * s, R[8] * s, t[2], 0, 0, 0, 1).multiply(new THREE.Matrix4().makeTranslation(0, -g.box.min.y, 0));
      const centre = c.clone().applyMatrix4(M), rot = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().set(R[0], R[1], R[2], 0, R[3], R[4], R[5], 0, R[6], R[7], R[8], 0, 0, 0, 0, 1));
      const h = [Math.max(size.x * s / 2, 0.03), Math.max(size.y * s / 2, 0.03), Math.max(size.z * s / 2, 0.03)];
      if (bodyList.length >= 16) break;
      // (lifted so the box's lowest corner clears the ground: the pieces settled as their hulls, and a box overlapping the
      // ground would be thrown out of it)
      let low = Infinity; for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) { const c3 = new THREE.Vector3(sx * h[0], sy * h[1], sz * h[2]).applyQuaternion(rot).add(centre); low = Math.min(low, c3.y - groundAt(c3.x, c3.z)); }
      const lift = Math.max(0, 0.004 - low);
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(centre.x, centre.y + lift, centre.z).setRotation(rot).setLinearDamping(0.3).setAngularDamping(0.5).setCanSleep(true));
      world.createCollider(RAPIER.ColliderDesc.cuboid(...h).setDensity(DENS[id] ?? 300).setFriction(0.5), body);
      bodyList.push({ body, halfExtents: h });
      // drawn: the model's meshes, placed by the body (the body's frame is the box's centre and its rotation)
      const local = new THREE.Matrix4().compose(centre, rot, new THREE.Vector3(1, 1, 1)).invert().multiply(M);
      const holder = new THREE.Group();
      g.scene.traverse(m => { if (!m.isMesh) return; const mm = new THREE.Mesh(m.geometry, m.material); mm.matrixAutoUpdate = false; mm.matrix.copy(local).multiply(m.matrixWorld); mm.castShadow = mm.receiveShadow = true; holder.add(mm); });
      floating.add(holder);
      movers.push({ body, group: holder, lift: 0 });
    }
  }
  const bodies = coupleBodies(surge, bodyList, { addedMass: 1.5, smooth: 0.3 });
  // the scooters' and rubbish's places, from the bodies
  const placeMovers = () => {
    for (const m of movers) {
      const t = m.body.translation(), r = m.body.rotation();
      m.group.quaternion.set(r.x, r.y, r.z, r.w);
      m.group.position.set(t.x, t.y, t.z);
      if (m.lift) m.group.position.add(new THREE.Vector3(0, -m.lift, 0).applyQuaternion(m.group.quaternion));
    }
  };

  // ---- the downspouts: two small regions, each moved to one of the two spouts nearest the camera
  const SP = plan.SPOUTS.map(s => ({ ...s, side: s.x < 0 ? -1 : 1 }));
  const spoutBox = s => { const gy = groundAt(s.x - s.side * 0.4, s.z); return { origin: [s.side < 0 ? s.x - 0.05 : s.x - 0.95, gy - 0.05, s.z - 0.35], gy }; };
  const spouts = (withSpouts ? [0, 1] : []).map(() => {
    const L = createLiquid(renderer, { nx: 40, ny: 26, nz: 28, dx: 0.025, origin: [0, -50, 0], ground, particles: 9000, pressure: 'multigrid', cycles: 2, minSubsteps: 1, maxSubsteps: 4,
      sides: { x0: 'open', x1: 'open', z0: 'open', z1: 'open', y0: 'wall', y1: 'open' } });
    const jet = L.addJet({ centre: [0, -50, 0], velocity: [1.4, -0.3, 0], radius: 0.04, on: false });
    // (aerated where it breaks up, splattering where it lands)
    const white = createWhitewater(renderer, L, { count: 5000, tries: 1024, trappedAir: 30, crest: 40, speed: [0.8, 3], wind: wind.velocityNode });
    return { L, jet, white, at: -1 };
  });
  let rainRate = plan.RAIN / 150, clock = 0;
  const assignSpouts = camera => {
    const near = SP.map((s, k) => ({ k, d: Math.hypot(s.x - camera.position.x, s.z - camera.position.z) })).filter(e => e.d < 18).sort((a, b) => a.d - b.d).slice(0, 2).map(e => e.k);
    // keep a region on its spout if that spout is still wanted; give the others to the new ones
    const free = spouts.filter(sp => !near.includes(sp.at));
    for (const k of near) if (!spouts.some(sp => sp.at === k)) {
      const sp = free.shift(); if (!sp) break;
      const s = SP[k], b = spoutBox(s);
      sp.L.relocate(b.origin); sp.at = k;
      sp.jet.centre = [s.x - s.side * 0.22, b.gy + 0.36, s.z];
      sp.jet.velocity = [-s.side * 1.4, -0.3, 0];
    }
    for (const sp of free) { sp.at = -1; sp.jet.on = false; }
    for (const sp of spouts) sp.jet.on = sp.at >= 0 && rainRate > 0.05;
  };

  // ---- drawing: one surface for all of them; spray, foam and bubbles
  const boxOf = L => ({ min: L.origin.slice(), max: [L.origin[0] + L.NX * L.dx, L.origin[1] + L.NY * L.dx, L.origin[2] + L.NZ * L.dx], width: 0.8 });
  const surface = createLiquidSurface(renderer, [surge, ...(tarp ? [tarp] : []), ...spouts.map(s => s.L)], {
    foam: [surgeWhite.pool, ...(tarpWhite ? [tarpWhite.pool] : []), ...spouts.map(s => s.white.pool)],
    absorption: [1.2, 1.0, 0.8], color: [0.035, 0.04, 0.045], refraction: 0.06, roughness: 0.04, scale: 0.6, foamBright: 0.16, foamColor: [0.42, 0.44, 0.47],
    // the street's shallow water draws films and the water round the regions (from their depths: one surface); this draws
    // the water that does something 3D, fading out at the regions' sides and where it thins; drops are streaks
    ...(Q.get('lfade') === '0' ? {} : { fadeThin: [0.03, 0.08], fadeBoxes: [surge, ...(tarp ? [tarp] : [])].map(boxOf) }), dropScale: 0, dropDensity: [0.3, 0.7],
    iterations: +(Q.get('lblur') ?? 2),
    // toward the regions' sides, the street's water: its level and its colour
    host: { height: xz => water.levelAt(xz), color: () => vec3(0.012, 0.015, 0.022) },
  });
  surface.mesh.name = 'liquid';
  {
    // the surge's look, on top of the surface's own nodes (which keep their discards):
    // - its front is white water: where the water runs fastest (the wave's front, and where it breaks over things), a matte,
    //   lumpy, aerated white, torn into clots and streaks where it slows behind; lying on the water (its normals mostly up:
    //   lit by the lamps above as the road is, not by the whole lit street in front of it, which made it glow), with no
    //   light of its own and no shine, and held under the bloom's threshold, so a lamp right over it cannot set it glowing;
    // - behind it the water is a heavy body: murky (what is under it hardly shows through), dark, and its surface streaked
    //   along the flow (the region's own velocity), so the street's lights reflect in it stretched, as on a fast river
    const M = surface.mesh.material, baseColor = M.colorNode, baseNormal = M.normalNode, baseRough = M.roughnessNode, baseEmissive = M.emissiveNode;
    const W = positionWorld, o = surge.origin, x1 = o[0] + surge.NX * surge.dx, z1 = o[2] + surge.NZ * surge.dx;
    const inSurge = W.x.greaterThan(o[0]).and(W.x.lessThan(x1)).and(W.z.greaterThan(o[2])).and(W.z.lessThan(z1));
    const thick = texture(surface.targets.thickness.texture, screenUV).r;
    const Nw = normalize(cameraWorldMatrix.mul(vec4(baseNormal, 0)).xyz);
    // the flow here: its speed, and noise stretched along it, drifting downstream at the water's speed
    const flow = Fn(() => {
      // (0 where the grid has no number for it: NaN fails every comparison)
      const v0 = surge.velocityNode(W).toVar(), okV = length(v0).lessThan(50), v = select(okV, v0, vec3(0));
      const sp = length(v.xz), dir = select(sp.greaterThan(0.05), v.xz.div(max(sp, 0.05)), vec2(0, -1)), perp = vec2(dir.y.negate(), dir.x);
      const along = dot(W.xz, dir), across = dot(W.xz, perp);
      const streak = mx_noise_float(vec3(along.mul(0.7).sub(time.mul(sp).mul(0.7)), across.mul(9), time.mul(0.25))).mul(clamp(sp.mul(0.3), 0, 0.45));
      return vec4(perp.x.mul(streak), 0, perp.y.mul(streak), sp);
    })();
    const patchP = W.mul(2.4).add(vec3(0, time.mul(0.6), 0)), patch = mx_noise_float(patchP).mul(0.7).add(mx_noise_float(patchP.mul(2.7)).mul(0.3));
    // (fading over the last half metre before the downhill side, where the street's water takes the wave on with its foam)
    const fast = smoothstep(1.8, 3.2, flow.w).mul(smoothstep(o[2], o[2] + 0.5, W.z));
    const white = select(inSurge, smoothstep(0.35, 0.8, fast.add(patch.mul(0.4).mul(smoothstep(0, 0.2, fast)))), float(0));
    // lumps: a hand's breadth and a finger's, tumbling
    const lumpP = W.mul(4.5).add(vec3(0, time.mul(1.1), 0)), lump = mx_noise_float(lumpP).mul(0.65).add(mx_noise_float(lumpP.mul(2.9)).mul(0.35));
    const lumpN = vec3(mx_noise_float(lumpP.add(11.3)), 0, mx_noise_float(lumpP.add(27.1))).mul(0.8).add(vec3(mx_noise_float(lumpP.mul(2.9).add(5.1)), 0, mx_noise_float(lumpP.mul(2.9).add(8.7))).mul(0.45));
    const body = select(inSurge, smoothstep(0.02, 0.12, thick).mul(float(1).sub(white)), float(0));
    const up = vec3(0, 1, 0), nFoam = normalize(mix(Nw, up, 0.55).add(lumpN));
    const nWorld = normalize(mix(Nw.add(flow.xyz.mul(body)), nFoam, white));
    M.normalNode = normalize(cameraViewMatrix.mul(vec4(nWorld, 0)).xyz);
    // (mottled: the lumps' hollows a little darker)
    const foamAlbedo = vec3(0.44, 0.45, 0.47).mul(smoothstep(-0.6, 0.6, lump).mul(0.5).add(0.5));
    const murky = vec3(0.026, 0.025, 0.022);
    // (the surface's own colour is still worked out everywhere: its discards are in it)
    M.colorNode = vec4(mix(baseColor.rgb, mix(murky, foamAlbedo, white), select(inSurge, float(1), float(0))), 1);
    M.roughnessNode = mix(baseRough, float(1), white);
    M.emissiveNode = baseEmissive.mul(float(1).sub(white)).mul(select(inSurge, exp(thick.mul(-6)), float(1)));
    M.outputNode = vec4(mix(output.rgb, underBloom(output.rgb), white), output.a);
  }
  // (?lpart=1: the particles themselves, bright, for checking)
  const debugParts = new URLSearchParams(location.search).get('lpart') === '1' ? [surge, ...(tarp ? [tarp] : []), ...spouts.map(s => s.L)].map(L => whitewaterMesh({ buffers: { pos: L.buffers.pos, vel: L.buffers.vel, kind: instancedArray(L.NP, 'float') }, count: L.NP }, { radius: L.dx * 0.3, color: [2, 0.4, 0.1] }).mesh) : [];
  const white = [...debugParts,
    ...[surgeWhite, ...(tarpWhite ? [tarpWhite] : []), ...spouts.map(s => s.white)].map(w => {
      if (w !== surgeWhite) return whitewaterMesh(w.pool, { radius: 0.006, color: [0.34, 0.36, 0.39], emissive: 0 }).mesh;
      // the surge's foam, bubbles and spray: white and matte, lying on the water as its surface's foam does (normals up,
      // leaning a little toward the camera), held under the bloom's threshold
      const m = whitewaterMesh(w.pool, { radius: 0.011, color: [0.5, 0.51, 0.53], emissive: 0 }), mat = m.material;
      const lean = cameraWorldMatrix.mul(vec4(0, 0, 1, 0)).xyz;
      mat.roughness = 1; mat.normalNode = normalize(cameraViewMatrix.mul(vec4(normalize(vec3(lean.x.mul(0.45), 1, lean.z.mul(0.45))), 0)).xyz);
      mat.outputNode = vec4(underBloom(output.rgb), output.a);
      return m.mesh;
    }),
    // drops: faint off the surge's front (it is wide and lit, and a bright band of them glared), clearer off the tarp and the
    // spouts, where they are what shows the water breaking up
    ...(Q.get('ldrops') === '0' ? [] : [[surge, 0.12], ...(tarp ? [[tarp, 0.3]] : []), ...spouts.map(s => [s.L, 0.35])]).map(([L, op]) => dropletMesh(L, { below: L === surge ? 0.15 : 0.3, width: Math.min(0.008, L.dx * 0.3), stretch: 0.025, maxLen: 0.12, opacity: op, emissive: op * 0.15 }).mesh)];

  // the surge region's frame: the water a step on, the bodies a step on with the water's latest push (which arrives a frame
  // or two late: waiting for it each frame stalled the page to half its frame rate; the extra inertia the bodies carry,
  // addedMass, keeps the late push from setting them bobbing)
  let pendingBodies = null;
  const stepSurge = dt => {
    bodies.sync();
    // the flood behind the wave, while it lasts (its depth falling off as it goes)
    surgeT += dt;
    if (surgeT > 0.3 && surgeT < FLOOD.secs) {
      const k = 1 - surgeT / FLOOD.secs, d = FLOOD.depth * (0.4 + 0.6 * k);
      floodCarry += d * 2 * (plan.ROAD - 0.1) * FLOOD.speed * dt / surge.Vp;
      const n = Math.floor(floodCarry); floodCarry -= n;
      if (n > 0) surge.emit({ centre: [0, upRoad + 0.01 + d / 2, zUp - 0.2], half: [plan.ROAD - 0.1, d / 2, 0.15], velocity: [0, -0.1, -FLOOD.speed], velocitySpread: 0.15, n });
    }
    surge.step(dt, 'auto'); surgeHand.exchange(dt); renderer.compute([outTake, outGive]); surgeWhite.step(dt); if (Q.get('lshow') !== '0') showOn(surgeHand);
    if (!pendingBodies) pendingBodies = bodies.apply().then(() => { pendingBodies = null; }).catch(() => { pendingBodies = null; });
    world.timestep = dt; world.step(); placeMovers();
  };

  // the regions' column depths into the depth the street's water is drawn with (while they hold it), and back to the
  // solver's own when they give it back
  const showPass = (hand, on) => {
    const { i0, k0, width, depth: D } = hand.columns, n = width * D;
    return Fn(() => {
      const c = int(instanceIndex), s = c.div(width).add(k0).mul(NX).add(c.mod(width).add(i0));
      water.show.element(s).assign(on ? hand.depth.element(c) : float(-1));
    })().compute(n);
  };
  const shows = [surgeHand, ...(tarpHand ? [tarpHand] : [])].map(h => ({ h, on: showPass(h, true), off: showPass(h, false) }));
  const showOn = h => renderer.compute(shows.find(x => x.h === h).on), showOff = h => renderer.compute(shows.find(x => x.h === h).off);

  // compile every region's passes now, while the page loads (compiling a region's sixty-odd pipelines mid-run stalled the
  // page): a step of each, empty
  for (const L of [surge, ...(tarp ? [tarp] : []), ...spouts.map(s => s.L)]) { L.step(1e-4, 1); L.emit({ centre: [0, -1e4, 0], half: [0, 0, 0], n: 1 }); L.fill({ min: [0, -1e4, 0], max: [0.01, -1e4 + 0.01, 0.01] }); }
  surgeWhite.step(1e-4); tarpWhite?.step(1e-4); for (const sp of spouts) sp.white.step(1e-4);
  // (and the hand-offs' passes: a claim given straight back changes nothing)
  for (const h of [surgeHand, ...(tarpHand ? [tarpHand] : [])]) { h.claim(); h.exchange(1e-6); showOn(h); h.retire(); showOff(h); }
  renderer.compute([outTake, outGive]); bodies.sync();
  await renderer.backend.device.queue.onSubmittedWorkDone?.();

  const state = { tarp: false, surge: false, spouts: 0 };
  return {
    meshes: [surface.mesh, floating, ...white], surface, state, regions: { surge, tarp, spouts },
    // rubbish in the surge region is drawn (and moved) here: the settled set leaves it out
    skipJunk: (x, z) => inSurge(x, z),
    setRain(r) { rainRate = r; },
    // the tarp's spills this frame ([{ at, mass (kg), v }]): the water goes into the tarp's region; returns what was taken
    pour(spills) {
      if (!tarp || !spills.length) return 0;
      // (the rain dribbling over its edge stays particles; the region wakes for the dump)
      // (the dump moves kilograms a frame; rain running over the edge a few grams)
      const frameKg = spills.reduce((t, s) => t + s.mass, 0);
      if (!tarpOn) { if (frameKg < 2) return 0; tarpHand.claim(); tarpOn = true; state.tarp = true; }
      if (frameKg > 0.05) tarpQuiet = 0;
      let kg = 0;
      for (const s of spills) {
        kg += s.mass; tarpCarry += s.mass / 1000 / tarp.Vp;
        const n = Math.floor(tarpCarry); tarpCarry -= n;
        // a sheet off the edge it pours from: thin across, long along the edge, moving with the cloth and falling
        if (n > 0) tarp.emit({ centre: [s.at[0], Math.min(s.at[1] - 0.04, tarpTop), s.at[2]], half: [0.05, 0.05, 0.16], velocity: [s.v[0] * 0.7, Math.min(0, s.v[1]) - 0.6, s.v[2] * 0.7], velocitySpread: 0.12, n });
      }
      return kg;
    },
    // the surge: the region takes the street's water there and the wave runs through it
    // (the flood's front arrives at the region's uphill edge as a bore 0.4 m high running downhill at 2.5 m/s, with a few
    // seconds of the flood behind it (FLOOD); the street's shallow water takes it on downhill past the region, and brings
    // the rest of the flood later)
    startSurge() {
      if (surgeOn) return; surgeHand.claim(); surgeOn = true; state.surge = true; surgeT = 0; for (const b of bodyList) b.body.wakeUp();
      const o = surge.origin, x1 = o[0] + surge.NX * surge.dx;
      surge.fill({ min: [o[0], o[1], zUp - 1.6], max: [x1, groundAt(0, zUp - 0.8) + 0.4, zUp - 0.02], velocity: [0, -0.2, -2.5] });
    },
    step(dt, camera) {
      clock += dt;
      assignSpouts(camera);
      if (!(q_noPause) && tarpOn) for (const sp of spouts) sp.jet.on = false;
      for (const sp of spouts) if (sp.at >= 0 && !(tarpOn && !q_noPause)) { sp.L.step(dt, 'auto'); sp.white.step(dt); }
      state.spouts = spouts.filter(s => s.at >= 0).length;
      if (tarpOn) {
        tarp.step(dt, 'auto'); tarpHand.exchange(dt); tarpWhite.step(dt); showOn(tarpHand);
        if ((clock * 60 | 0) % 30 === 0) tarp.stats().then(st => { state.tarpParticles = st.alive; state.tarpSubsteps = st.substeps; });
        tarpQuiet += dt;
        // calm again a while after the last spill: the water back to the street's shallow water
        if (tarpQuiet > 8) { tarpHand.retire(); showOff(tarpHand); tarpOn = false; state.tarp = false; }
      }
      if (surgeOn) stepSurge(dt);
    },
    // before the picture is drawn
    draw(camera) { surface.update(camera); },
  };
}
