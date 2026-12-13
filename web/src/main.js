// Monsoon Alley: the page. Loads the baked city, then runs the water, the cables, the steam and the rain live.
import * as THREE from 'three/webgpu';
import { pass, mrt, output, normalView, packNormalToRGB, unpackRGBToNormal, metalness, roughness, velocity, sample, vec2, vec3, vec4, float, uniform, uv, smoothstep, length, pow } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { ssr } from 'three/addons/tsl/display/SSRNode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import { film } from 'three/addons/tsl/display/FilmNode.js';
import { ClusteredLighting } from 'three/addons/lighting/ClusteredLighting.js';
import { waterField, setGrime } from './surfaces.js';
import { lampCones, halos } from './atmosphere.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { loadData } from './data.js';
import { buildGround, buildProps, buildJunk, lampLights } from './city.js';
import { buildBuildings } from './buildings.js';
import { buildSigns } from './signs.js';
import { createWater } from './water.js';
import { createRain } from './rain.js';
import { createCablesLive } from './cables.js';
import { createSteam } from './steam.js';
import { createWind } from './wind.js';
import { createFX } from './fx.js';
import { createSignCrash } from './signcrash.js';
import { createStreetCloth } from './cloth.js';
import { loadFabrics } from './fabric.js';
import { buildStreetProps } from './streetprops.js';
import { settledJunk, airConditioners, plants, streetModels, useRenderer, updateFar } from './models.js';
import { buildShops } from './shops3d.js';
import { buildSkyline } from './skyline.js';
import { windowUnits } from './windowac.js';
import { buildManholes } from './manholes.js';
import { buildSneakers } from './sneakers.js';
import { buildPolePosters } from './posters.js';
import { createUI } from './ui.js';
import { createAudio } from './audio.js';
import { createDirector } from './director.js';
import { createStreetLiquid } from './liquid.js';
import { progress } from './progress.js';

const q = new URLSearchParams(location.search);
const shot = q.has('shot');
if (shot) document.body.classList.add('shot'); else document.body.classList.add('starting');
const fail = msg => { const e = document.getElementById('err'); e.style.display = 'flex'; e.textContent = msg; };

const renderer = new THREE.WebGPURenderer({ antialias: false });
renderer.lighting = new ClusteredLighting();   // every sign and lamp a light; only those reaching a pixel are counted there
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
await renderer.init();
useRenderer(renderer);
if (!renderer.backend.isWebGPUBackend) fail('This page needs WebGPU (Chrome, Edge or Safari 26+).');
// resolution: start at up to 1.5x and let the frame rate decide (a full-screen Retina display is a lot of pixels for
// reflections and temporal anti-aliasing); ?scale=x fixes it
const fixedScale = q.has('scale') ? +q.get('scale') : null;
let pixelScale = fixedScale ?? Math.min(devicePixelRatio, 1.5);
renderer.setPixelRatio(pixelScale);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
window.__scene = scene;   // for the perf and debug tools
scene.background = new THREE.Color(0x05060c);
scene.fog = new THREE.FogExp2(0x3a2830, 0.009);   // the near air, tinted by the same city glow as the sky
const camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.05, 3200);
camera.position.set(1.2, 1.75, 30);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 5, 0); controls.enableDamping = true; controls.maxPolarAngle = Math.PI * 0.53;
// ?cam=x,y,z,tx,ty,tz for scripted views
if (q.has('cam')) { const c = q.get('cam').split(',').map(Number); camera.position.set(c[0], c[1], c[2]); controls.target.set(c[3], c[4], c[5]); }
controls.update();
scene.add(new THREE.HemisphereLight(0x2a3050, 0x080808, 0.5));
const moon = new THREE.DirectionalLight(0x6c7aa8, 0.25); moon.position.set(-20, 60, 10); scene.add(moon);

const { manifest, packs } = await loadData('./data/', (got, total) => progress('data', got / total));
const plan = manifest.plan;
const U = { rainRate: uniform(plan.RAIN / 150) };
const water = createWater(renderer, packs.ground, manifest);
const signs = buildSigns(plan);
if (packs.grime) setGrime(packs.grime, manifest);
scene.add(...(await buildBuildings(packs.buildings, manifest, packs.weather)), ...(await buildGround(packs.groundmesh, manifest, waterField(water.sim, manifest, water), U)), buildProps(packs.props), buildJunk(packs.junk), signs.mesh, ...signs.lights);
lampLights(plan, scene, (x, z) => water.groundAt(x, z));
scene.add(...lampCones(plan, (x, z) => water.groundAt(x, z), U), ...halos(signs.lights, U));
const wind = createWind(renderer, manifest);
const rain = createRain(renderer, { windNode: wind.velocityNode });
scene.add(rain.mesh);
const cables = createCablesLive(packs.cables, plan, (x, z) => water.groundAt(x, z), { signMaterials: signs.hangMaterials, widths: plan.CABLE_WIDTHS, windAt: (x, y, z) => wind.at(x, y, z) });
scene.add(...cables.group);
const fx = createFX(renderer, manifest, packs.ground, wind, (x, z) => water.groundAt(x, z));
scene.add(...fx.meshes);
const crash = await createSignCrash({ pieces: packs.signpieces, groundmesh: packs.groundmesh, manifest, atlas: signs.atlas, hangUV: signs.hangUV,
  onImpact: ([x, y, z]) => { water.splash(x, z, 0.6); fx.splash([x, y, z], 650, 3.2); fx.sparkBurst([x, y + 0.1, z], 260, 2.2); audio?.crash(); } });
scene.add(crash.group);
await loadFabrics();
const cloth = createStreetCloth(manifest, (x, z) => water.groundAt(x, z), (x, y, z) => wind.at(x, y, z));
scene.add(...cloth.meshes);
const props2 = buildStreetProps(manifest, (x, z) => water.groundAt(x, z), cables, [packs.cover0, packs.cover1]);
const sneakers = buildSneakers(cables, (x, y, z) => wind.at(x, y, z));
scene.add(sneakers.group);
const posters = buildPolePosters(plan, (x, z) => water.groundAt(x, z));
scene.add(posters.group);
// the water in 3D where it does what flat water cannot: the tarp's dump, the nearest downspouts, the surge (web/src/liquid.js)
const tarpBox = (() => { const b = new THREE.Box3().setFromBufferAttribute(cloth.tarp.geo.attributes.position); return { min: b.min.toArray(), max: b.max.toArray() }; })();
// (?liquid=0: without it, for comparisons)
const liquid = q.get('liquid') === '0'
  ? { meshes: [], surface: { mesh: new THREE.Object3D() }, state: {}, regions: { spouts: [] }, skipJunk: () => false, setRain() {}, pour: () => 0, startSurge() {}, step() {}, draw() {} }
  : await createStreetLiquid(renderer, { manifest, groundPack: packs.ground, water, wind, scooters: props2.scooters, junkPack: packs.junkmodels, tarpBox: q.get('ltarp') === '0' ? null : tarpBox, spouts: q.get('lspouts') !== '0' });
if (liquid.meshes.length) scene.add(...liquid.meshes);
if (packs.junkmodels) scene.add(await settledJunk(packs.junkmodels, manifest, { skip: liquid.skipJunk }));
const windowAC = windowUnits(manifest, (x, z) => water.groundAt(x, z));
scene.add(windowAC.group); fx.addDrips(windowAC.drips);
scene.add(buildManholes(manifest, (x, z) => water.groundAt(x, z)));
scene.add(await airConditioners(manifest), await plants(manifest, (x, z) => water.groundAt(x, z)), await streetModels(manifest, (x, z) => water.groundAt(x, z)));
const skyline = buildSkyline(manifest, { groundAt: (x, z) => water.groundAt(x, z), rain: U.rainRate });
scene.add(skyline.group);
const shops = await buildShops(packs.buildings, manifest);
scene.add(shops.group, ...shops.lights);
scene.add(props2.group, ...props2.lights);
// what the tarp spills: a sheet of water falling into the street, and that water added to the street's
let spilled = 0, spillAt = null, spillClock = 0;
const onSpills = dt => {
  // the tarp's water goes into the 3D liquid (which hands it to the street's water itself); particles only as a fallback
  if (liquid.pour(cloth.spills) > 0) return;   // (the region reaches above the tarp: the whole fall is liquid)
  for (const s of cloth.spills) { fx.pour(s.at, s.mass, s.v); spilled += s.mass; spillAt = s.at; }
  spillClock += dt;
  if (spillClock > 0.15 && spilled > 0.05) { water.splash(spillAt[0], spillAt[2], spilled / 1000); spilled = 0; spillClock = 0; }
};
if (q.has('tarp')) setTimeout(() => cloth.breakTarp(), +q.get('tarp') * 1000);
const steam = createSteam(renderer, packs.ground, manifest);
scene.add(steam.mesh);
let windSpeed = 2.5;
const setWind = w => { windSpeed = w; wind.setBase(w); cables.setWind(w); };
setWind(windSpeed);
let rainRate = plan.RAIN / 150, audio = null, director = null;
const setRain = v => { rainRate = v / 150; water.setRain(v); rain.U.rate.value = v / 150; U.rainRate.value = v / 150; fx.setRain(v / 150); liquid.setRain(v / 150); };
const breakTarp = () => { cloth.breakTarp(); setTimeout(() => audio?.pour(), 350); };
window.__breakTarp = breakTarp; window.__surge = () => { water.setBlocked(true); water.surge(1.2); liquid.startSurge(); };   // (for the shot tools)
const ui = shot ? null : createUI({ rain: plan.RAIN, wind: windSpeed, onRain: setRain, onWind: setWind, onBlock: on => water.setBlocked(on),
  onDrop: done => dropSign(done), onTarp: breakTarp, onLightning: () => director.lightning(0.6 + Math.random() * 0.4), onPlay: () => play(), onMute: m => audio?.setMuted(m) });
rain.U.rate.value = plan.RAIN / 150;
// the sign coming down: a storm gust, each cable snapping with a shower of sparks, the sign hitting the street with sparks and
// a splash
function dropSign(done = () => {}) {
  wind.gust(12, 5, performance.now() / 1000);
  cables.drop(() => done(), (k, a) => { fx.sparkBurst(a, 140, 1.5); audio?.snap(); audio?.sparks(); }, (p, qt, v) => { crash.start(p, qt, v); done(); });
}
if (q.has('drop')) setTimeout(() => dropSign(), +q.get('drop') * 1000);
// ?surge=s: the drains block and the street above floods into this one after s seconds
if (q.has('surge')) setTimeout(() => { water.setBlocked(true); water.surge(1.2); liquid.startSurge(); }, +q.get('surge') * 1000);

// the highest thing on the ground under a point (the rubbish), so the camera stays out of it too
const clutterTop = (x, z) => { let y = -Infinity; for (const j of plan.JUNK ?? []) if (Math.abs(j.x - x) < 0.6 && Math.abs(j.z - z) < 0.6) y = Math.max(y, water.groundAt(j.x, j.z) + j.size[1] * 2); return y; };
// the storm, directed; the start screen (sound needs a click)
director = createDirector({ camera, controls, scene, renderer, hooks: {
  rain: v => { setRain(v); ui?.setRain(v); }, wind: v => { setWind(v); ui?.setWind(v); }, tarp: breakTarp, dropSign: () => dropSign(), block: () => water.setBlocked(true), surge: r => { water.surge(r); if (r > 0.2) liquid.startSurge(); },
  thunder: (near, delay) => audio?.thunder(near, delay), flash: k => { skyline.flash.value = k / 7; }, groundAt: (x, z) => Math.max(water.groundAt(x, z), clutterTop(x, z)) } });
const play = () => { document.body.classList.add('touring'); director.play(() => document.body.classList.remove('touring')); };
const startAudio = async () => { if (!audio) { try { audio = createAudio(); await audio.resume(); } catch (e) { audio = null; } } };
if (!shot) {
  const start = document.getElementById('start');
  document.getElementById('watch').onclick = async () => { await startAudio(); start.classList.add('gone'); document.body.classList.remove('starting'); play(); };
  document.getElementById('explore').onclick = async () => { await startAudio(); start.classList.add('gone'); document.body.classList.remove('starting'); };
}

// reflections: the street seen from just above the road, as the environment every glossy surface reflects
const cubeRT = new THREE.CubeRenderTarget(256, { type: THREE.HalfFloatType });
const cubeCam = new THREE.CubeCamera(0.2, 300, cubeRT);
cubeCam.position.set(0, 1.0, 6);
scene.add(cubeCam);
const refreshReflections = () => { water.mesh.visible = false; liquid.surface.mesh.visible = false; cubeCam.update(renderer, scene); water.mesh.visible = true; liquid.surface.mesh.visible = true; };
refreshReflections();
scene.environment = cubeRT.texture;
scene.environmentIntensity = 0.9;

progress('build', 1);
// compile every object's shaders now, a piece at a time, so the bar can show it (rather than all at once on the first frame)
{
  const parts = scene.children.filter(o => o.isMesh || o.isGroup || o.isLineSegments || o.isSprite);
  for (let k = 0; k < parts.length; k++) { try { await renderer.compileAsync(parts[k], camera, scene); } catch (e) { /* compiled on first use instead */ } progress('compile', (k + 1) / parts.length); }
}

// the picture: the scene with its normals, gloss and motion alongside; reflections traced in screen space (wet ground,
// puddles, glass) where the reflected thing is on screen, the street-level probe where it is not; temporal anti-aliasing;
// bloom; a little grain and a vignette
const post = new THREE.RenderPipeline(renderer);
const scenePass = pass(scene, camera);
scenePass.setMRT(mrt({ output, normal: packNormalToRGB(normalView), metalrough: vec2(metalness, roughness), velocity }));
const colorT = scenePass.getTextureNode('output'), depthT = scenePass.getTextureNode('depth'), normalT = scenePass.getTextureNode('normal'), mrT = scenePass.getTextureNode('metalrough'), velT = scenePass.getTextureNode('velocity');
const sceneNormal = sample(c => unpackRGBToNormal(normalT.sample(c)));
const reflections = ssr(colorT, depthT, sceneNormal, { metalnessNode: mrT.r, roughnessNode: mrT.g, reflectNonMetals: true, camera });
reflections.maxDistance.value = 45; reflections.thickness.value = 0.35; reflections.quality.value = 0.7; reflections.resolutionScale = 0.6;
const reflWeight = pow(mrT.g.oneMinus(), 2.5).mul(0.85);
const lit = colorT.rgb.add(reflections.rgb.mul(reflWeight));
const smooth = traa(vec4(lit, 1), depthT, velT, camera);
const glow = smooth.add(bloom(smooth, 0.55, 0.45, 0.72));
const vignette = smoothstep(1.15, 0.35, length(uv().sub(0.5).mul(vec2(1.25, 1.0))));
post.outputNode = film(vec4(glow.rgb.mul(vignette.mul(0.55).add(0.45)), 1), float(0.18));
const debug = q.get('debug');
if (debug === 'ssr') post.outputNode = vec4(reflections.rgb, 1);
if (debug === 'rough') post.outputNode = vec4(vec3(mrT.g), 1);

addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
window.__crash = crash;
const state = (window.__demo = { ready: false, fps: 0, frame: 0, webgpu: !!renderer.backend.isWebGPUBackend });
let last = performance.now(), acc = 0, frames = 0, roomy = 0;
renderer.setAnimationLoop(() => {
  const now = performance.now(), dt = Math.min((now - last) / 1000, 1 / 20); last = now;
  if (!director.active) controls.update();
  director.step(now / 1000);
  updateFar(camera);
  if (director.active) window.__cam = { t: +(now / 1000).toFixed(1), y: +camera.position.y.toFixed(3), gap: +(camera.position.y - water.groundAt(camera.position.x, camera.position.z)).toFixed(3), x: +camera.position.x.toFixed(2), z: +camera.position.z.toFixed(2) };
  audio?.set(rainRate, wind.speed);
  wind.step(1 / 60, now / 1000);
  { const a = wind.at(0, 3, 8); steam.setWindVec(a[0] * 0.6, a[2] * 0.6); }
  liquid.step(1 / 60, camera); fx.setLiquidSpouts(liquid.regions.spouts.map(s => s.at).filter(k => k >= 0));
  water.step(1 / 60);
  steam.step(1 / 60);
  cables.step(1 / 60, now / 1000);
  rain.step(1 / 60, now / 1000);
  fx.step(1 / 60, camera, cables.lows());
  crash.step(1 / 60, now / 1000);
  cloth.step(1 / 60, now / 1000); onSpills(1 / 60);
  props2.step(now / 1000);
  skyline.step(1 / 60);
  sneakers.step(1 / 60); posters.setWind(wind.speed);
  if (state.frame % 30 === 0) refreshReflections();
  liquid.draw(camera);
  post.render();
  frames++; acc += dt;
  if (acc > 1) {
    state.fps = Math.round(frames / acc); frames = 0; acc = 0;
    // keep it smooth: drop the resolution a step when the frame rate sags, raise it again when there is room
    if (!fixedScale && state.frame > 300) {
      const cap = Math.min(devicePixelRatio, 1.5);
      if (state.fps < 50 && pixelScale > 0.6) { pixelScale = Math.max(0.6, pixelScale - 0.15); renderer.setPixelRatio(pixelScale); }
      else if (state.fps >= 59 && pixelScale < cap && ++roomy > 4) { pixelScale = Math.min(cap, pixelScale + 0.1); renderer.setPixelRatio(pixelScale); roomy = 0; }
    }
    state.scale = pixelScale;
  }
  state.frame++; if (state.frame > 3) state.ready = true;
  if (state.frame <= 40) progress('frames', state.frame / 40);
  if (state.frame === 40 && q.has('tour')) play();
  if (state.frame === 40 && !shot) { const l = document.getElementById('load'); l.textContent = ''; document.getElementById('watch').disabled = false; document.getElementById('explore').disabled = false; }
  state.tarpWater = +cloth.water.toFixed(2); state.tarpSpilled = +cloth.spilled.toFixed(2);
  state.liquidTarp = liquid.state.tarp; state.liquidSurge = liquid.state.surge; state.liquidSpouts = liquid.state.spouts; state.tarpParticles = liquid.state.tarpParticles ?? 0;
});
