// Spray, drips and sparks: two pools of Daedala's GPU particles. Water (splashes where the rain hits the street, streams out of
// the downspouts, drips off the cables' low points, whatever a tarp spills, the sign's splash) dies where it lands; sparks
// (a cable snapping, the sign hitting the street) bounce and skid. Both are blown by the street's wind. Drawn as short
// streaks along their velocity: water lit by the scene's lights like the rain, sparks glowing and cooling as they age.
import * as THREE from 'three/webgpu';
import { createParticles } from 'daedala/solvers/particles';
import { Fn, vec3, vec4, float, uv, normalize, cross, length, clamp, mix, smoothstep, abs, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, instanceIndex, select, max } from 'three/tsl';

function streaks(pool, { width, stretch, maxLen, lit, wideKind = -1, wide = 1 }) {
  const pos = pool.buffers.pos.toAttribute(), vel = pool.buffers.vel.toAttribute(), kind = pool.buffers.kind.toAttribute();
  const m = lit ? new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, roughness: 0.3, metalness: 0 })
    : new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  // a quad along the velocity, turned to face the camera about that axis
  m.vertexNode = Fn(() => {
    const p = pos.xyz, v = vel.xyz, sp = length(v), axis = select(sp.greaterThan(1e-3), v.div(max(sp, 1e-3)), vec3(0, 1, 0));
    const side = normalize(cross(axis, normalize(cameraPosition.sub(p))));
    const wk = select(kind.equal(wideKind), float(wide), float(1));
    const len = clamp(sp.mul(stretch), width * 1.5, maxLen).mul(wk), q = uv();
    const world = p.add(side.mul(q.x.sub(0.5).mul(wk.mul(width)))).add(axis.mul(q.y.sub(0.5).mul(len)));
    return cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(world, 1)));
  })();
  const fade = smoothstep(0.5, 0.15, abs(uv().x.sub(0.5))).mul(smoothstep(0.5, 0.2, abs(uv().y.sub(0.5))));
  const geo = new THREE.PlaneGeometry(1, 1);
  const mesh = new THREE.Mesh(geo, m); mesh.count = pool.count; mesh.frustumCulled = false;
  return { mesh, m, fade, pos, vel };
}

export function createFX(renderer, manifest, ground, wind, groundAt) {
  const [NX, NZ] = manifest.ground.dims, g = { height: ground.height, nx: NX, nz: NZ, dx: manifest.ground.dx, origin: manifest.ground.origin };
  const water = createParticles(renderer, { count: 60000, drag: 0.6, ground: g, windNode: wind.velocityNode, onGround: 'die', batch: 4096 });
  const sparks = createParticles(renderer, { count: 6000, drag: 0.15, ground: g, windNode: wind.velocityNode, onGround: 'bounce', bounce: 0.35, friction: 0.75, batch: 2048 });
  const w = streaks(water, { width: 0.012, stretch: 0.025, maxLen: 0.14, lit: true, wideKind: 1, wide: 2.6 });
  w.m.colorNode = vec3(0.85, 0.9, 1.0); w.m.opacityNode = w.fade.mul(0.32); w.m.emissiveNode = vec3(0.06, 0.07, 0.09).mul(w.fade);
  const s = streaks(sparks, { width: 0.014, stretch: 0.03, maxLen: 0.25, lit: false });
  const age = s.pos.w, life = s.vel.w, heat = clamp(float(1).sub(age.div(max(life, 0.05))), 0, 1);
  s.m.colorNode = mix(vec3(0.9, 0.12, 0.01), vec3(2.6, 1.5, 0.55), heat.mul(heat)).mul(s.fade).mul(heat.mul(0.8).add(0.2));
  const plan = manifest.plan;
  let rainRate = plan.RAIN / 150, t = 0, dripClock = 0;
  const extraDrips = [];   // more points that drip (the window air conditioners), rain or not
  let liquidSpouts = new Set();
  return {
    meshes: [w.mesh, s.mesh], water, sparks,
    setRain(r) { rainRate = r; },
    addDrips(points) { extraDrips.push(...points); },
    // the downspouts poured by the 3D liquid (their particle streams are left out)
    setLiquidSpouts(ks) { liquidSpouts = new Set(ks); },
    // per frame: splashes near the camera, the downspouts' streams, the cables' drips
    step(dt, camera, cableLows) {
      t += dt;
      // splashes: droplets kicked up where the rain hits, in the street in front of the camera
      const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd);
      const cx = THREE.MathUtils.clamp(camera.position.x + fwd.x * 8, -4, 4), cz = camera.position.z + fwd.z * 9;
      const n = Math.round(380 * rainRate);
      if (n > 0) water.emit({ at: [cx, 0, cz], spread: [5.5, 0, 11], velocity: [0, 1.5, 0], velocitySpread: [0.9, 0.7, 0.9], life: [0.18, 0.4], onGround: true, n });
      // the downspouts: each roof's rain arcs out of its shoe toward the gutter
      for (const [k, sp] of plan.SPOUTS.entries()) {
        const side = sp.x < 0 ? -1 : 1, d = Math.hypot(sp.x - camera.position.x, sp.z - camera.position.z);
        if (d > 30 || liquidSpouts.has(k)) continue;   // (the nearest pour as 3D liquid: web/src/liquid.js)
        water.emit({ at: [sp.x - side * 0.25, groundAt(sp.x, sp.z) + 0.36, sp.z], spread: [0.03, 0.02, 0.03], velocity: [-side * 1.4, -0.3, 0], velocitySpread: [0.25, 0.2, 0.25], life: [0.6, 1.0], n: Math.round(26 * Math.min(1, rainRate + 0.2)) });
      }
      // drips off the cables' low points, a few a second
      dripClock += dt;
      if (dripClock > 0.12) {
        dripClock = 0;
        if (cableLows) for (const p of cableLows) if (Math.random() < 0.35 * rainRate + 0.05) water.emit({ at: p, spread: [0.02, 0, 0.02], velocity: [0, -0.2, 0], life: [2, 2.5], n: 1 });
        for (const p of extraDrips) if (Math.random() < 0.3 * rainRate + 0.06) water.emit({ at: p, spread: [0.01, 0, 0.01], velocity: [0, -0.1, 0], life: [2.5, 3.5], n: 1 });
      }
      water.step(dt); sparks.step(dt);
    },
    // a burst of sparks: a cable snapping, metal hitting the street
    sparkBurst(at, n = 260, up = 2.5) { sparks.emit({ at, spread: [0.05, 0.05, 0.05], velocity: [0, up, 0], velocitySpread: [4, 3, 4], life: [0.35, 1.2], n }); },
    // a splash: water thrown up and out where something lands in it
    splash(at, n = 900, speed = 3) { water.emit({ at, spread: [0.4, 0.02, 0.4], velocity: [0, speed, 0], velocitySpread: [speed * 0.8, speed * 0.5, speed * 0.8], life: [0.6, 1.4], n }); },
    // water pouring off an edge (a tarp's spill): a sheet falling from there
    pour(at, kg, v) { const n = Math.min(4000, Math.round(kg * 420)); if (n > 0) water.emit({ at, spread: [0.35, 0.05, 0.6], velocity: [v[0] * 0.5, Math.min(0, v[1]) - 0.8, v[2] * 0.5], velocitySpread: [0.6, 0.5, 0.6], life: [1.5, 2.5], kind: 1, n }); },
  };
}
