// usage: node tools/views.mjs <out-dir> [base-url] [only,names]  — the same six camera views every time, for before/after
// comparisons. Prints each view's frame rate and any console errors.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

export const VIEWS = {
  wide: '1.2,1.75,30,0,5,0',            // down the street from its south end
  facade: '2.5,1.7,10,-5.5,3.5,4',      // the west facade and the kerb, close
  puddle: '2.2,1.0,12.5,1.6,0.45,2',    // low over the sag where the water pools, signs in it
  up: '0.3,1.7,1,0,16,-22',             // looking up at the signs and the cables
  alley: '2.6,1.7,11.2,20,3.2,11',        // into the side alley
  aerial: '0.5,30,46,0,4,-6',             // over the roofs
  acs: '-1.2,1.7,6,-5.9,7,-1',              // window air conditioners on the west wall
  skyline: '-12,62,20,-300,60,-450',       // from a roof, toward downtown
  cross: '1,1.7,-35,-60,3,-36.5',         // in the cross street at the block's north end, looking west along its traffic
};

const [out, base = 'http://127.0.0.1:5173/', only] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const names = only ? only.split(',') : Object.keys(VIEWS);
const b = await chromium.launch({ headless: true, args: ['--enable-unsafe-webgpu', '--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
for (const name of names) {
  const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
  p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') console.log(`[${name}][${m.type()}]`, m.text().slice(0, 300)); });
  p.on('pageerror', e => console.log(`[${name}][pageerror]`, String(e).slice(0, 500)));
  await p.goto(`${base}?shot&cam=${VIEWS[name]}`);
  await p.waitForFunction(() => window.__demo?.ready, null, { timeout: 60000 });
  await p.waitForTimeout(5000);
  const s = await p.evaluate(() => ({ fps: window.__demo.fps, frame: window.__demo.frame }));
  await p.screenshot({ path: `${out}/${name}.png` });
  console.log(`${name}: ${s.fps} fps`);
  await p.close();
}
await b.close();
