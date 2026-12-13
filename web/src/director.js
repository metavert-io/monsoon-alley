// The storm, directed: a camera that flies a path through the street (Catmull-Rom through keyframes of where it is and what it
// looks at), events at set times (rain and wind rising, lightning, the tarp giving way, the sign coming down, the drains
// blocking), and a caption for each part saying what is being simulated. Ends by handing the camera back to the viewer.
import * as THREE from 'three/webgpu';

const KEYS = [
  [0, [0.5, 32, 46], [0, 4, -4]],
  [7, [1.5, 12, 36], [0, 4, 4]],
  [13, [1.2, 2.0, 30], [0, 3.5, 6]],
  [19, [2.6, 0.8, 16], [1.5, 0.8, 4]],
  [24, [1.8, 0.9, 10.5], [0.2, 1.8, -12]],
  [29, [-0.6, 1.8, 18.2], [-4.8, 2.2, 23.0]],
  [35, [-1.4, 1.4, 19.2], [-4.4, 1.0, 23.4]],
  [40, [2.8, 1.5, 11], [0.6, 6.5, 3.5]],
  [45, [3.2, 1.3, 9.0], [0.6, 1.5, 3.5]],
  [50, [-1.5, 1.1, 7.2], [0.6, 0.4, 3.8]],
  [55, [-2.2, 1.6, 0.5], [0.8, 0.6, 3.6]],
  [62, [0.2, 6, 20], [0, 2, 0]],
  [70, [0.5, 26, 42], [0, 4, -4]],
];
const CAPTIONS = [
  [0, 12, 'Monsoon Alley', 'Every drop, gust and splash here is simulated live, in your browser.'],
  [13, 23, 'Street water', 'A shallow-water solver on the GPU: rain on the road, the gutters, the drains.'],
  [24, 29, 'Puddles', 'They mirror the neon; every raindrop rings the surface.'],
  [29, 38, 'A tarp in the rain', 'Cloth that fills with water and sags, until its frame gives way.'],
  [38, 48, 'The gust', 'It tears the sign loose: cables snapping, then rigid pieces that break where they land.'],
  [48, 58, 'The street', 'Buildings, weathering, wires and rubbish: all generated and simulated with Daedala.'],
  [58, 70, 'Flood', 'The drains are blocked. The water rises.'],
];

const CLEAR = 0.3;   // the least height (m) the camera keeps over the ground under it
const cr = (p0, p1, p2, p3, t) => { const t2 = t * t, t3 = t2 * t; return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3); };
function at(T, which) {
  let i = 0; while (i + 1 < KEYS.length && KEYS[i + 1][0] <= T) i++;
  if (i >= KEYS.length - 1) return KEYS[KEYS.length - 1][which].slice();
  const k = j => KEYS[Math.max(0, Math.min(KEYS.length - 1, j))][which], a = KEYS[i][0], b = KEYS[i + 1][0], s = (T - a) / (b - a), e = s * s * (3 - 2 * s) * 0.35 + s * 0.65;
  return [0, 1, 2].map(c => cr(k(i - 1)[c], k(i)[c], k(i + 1)[c], k(i + 2)[c], e));
}

export function createDirector({ camera, controls, scene, renderer, hooks }) {
  // lightning: a cold light from above and the sky, flickering for half a second
  const flashLight = new THREE.DirectionalLight(0xc8d8ff, 0); flashLight.position.set(-30, 80, -20); scene.add(flashLight);
  const sky = scene.background.clone();
  let flashes = [];
  const lightning = (near = 0.6) => {
    const t = performance.now() / 1000;
    flashes.push(...[[0, 5], [0.08, 0.5], [0.16, 7], [0.24, 1], [0.34, 3.5]].map(([dt, k]) => [t + dt, k * near]));
    hooks.thunder?.(near, 0.6 + (1 - near) * 3);
  };
  const capEl = document.getElementById('caption');
  let t0 = 0, active = false, fired = new Set(), onEnd = null;
  const EVENTS = [
    [0, () => { hooks.rain(60); hooks.wind(2); }],
    [6, () => hooks.rain(100)],
    [12, () => hooks.wind(4)],
    [16, () => lightning(0.4)],
    [22, () => { hooks.rain(140); lightning(0.75); }],
    [31, () => hooks.tarp()],
    [37, () => hooks.wind(7)],
    [40.5, () => hooks.dropSign()],
    [47, () => lightning(0.9)],
    [52, () => { hooks.block(); hooks.surge(1.2); }],   // (a wave down the street: the 3D liquid takes it over the sag)
    [58, () => { hooks.rain(150); lightning(0.5); }],
    [66, () => hooks.rain(110)],
    [69.5, () => hooks.surge(0.08)],
  ];
  const END = KEYS[KEYS.length - 1][0];
  return {
    get active() { return active; },
    lightning,
    play(done) { t0 = performance.now() / 1000; active = true; fired = new Set(); onEnd = done; controls.enabled = false; },
    stop() { if (!active) return; active = false; controls.enabled = true; const q = at(END, 2); controls.target.set(...q); capEl.classList.remove('on'); onEnd?.(); },
    step(now) {
      // the lightning's flicker
      let k = 0; flashes = flashes.filter(([t, v]) => { if (now >= t && now < t + 0.09) k = Math.max(k, v); return now < t + 0.09; });
      flashLight.intensity = k; scene.background.copy(sky).lerp(new THREE.Color(0x6a7898), Math.min(1, k / 7)); hooks.flash?.(k);
      renderer.toneMappingExposure = 1.1 + k * 0.05;
      if (!active) return;
      const T = now - t0;
      for (const [t, fn] of EVENTS) if (T >= t && !fired.has(t)) { fired.add(t); fn(); }
      const p = at(T, 1), q = at(T, 2);
      // never below the street: a low shot floats a hand's breadth over whatever is under it (the curve between keys can dip)
      if (hooks.groundAt) p[1] = Math.max(p[1], hooks.groundAt(p[0], p[2]) + CLEAR);
      camera.position.set(...p); camera.lookAt(...q);
      const cap = CAPTIONS.find(([a, b]) => T >= a && T < b);
      if (cap) { if (capEl.dataset.k !== String(cap[0])) { capEl.dataset.k = cap[0]; capEl.innerHTML = `<div class="t">${cap[2]}</div><div class="s">${cap[3]}</div>`; } capEl.classList.add('on'); } else capEl.classList.remove('on');
      if (T > END) this.stop();
    },
  };
}
