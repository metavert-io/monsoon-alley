// usage: node tools/event.mjs <url> <out-prefix> <action js> <ms,ms,...>  — wait until the page is drawing and settled, run
// the action (e.g. "window.__breakTarp()"), then screenshot at those times after it; prints frames and fps between shots
import { chromium } from 'playwright';
const [url, out, action, times] = process.argv.slice(2);
const b = await chromium.launch({ headless: true, args: ['--enable-unsafe-webgpu', '--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
p.on('pageerror', e => console.log('[pageerror]', String(e).slice(0, 400)));
p.on('console', m => { if (m.type() === 'error') console.log('[error]', m.text().slice(0, 300)); });
await p.goto(url);
await p.waitForFunction(() => window.__demo?.ready && window.__demo.frame > 90, null, { timeout: 120000 });
await p.evaluate(action);
const t0 = Date.now(), f0 = await p.evaluate(() => window.__demo.frame);
for (const [k, ms] of times.split(',').map(Number).entries()) {
  const wait = ms - (Date.now() - t0); if (wait > 0) await p.waitForTimeout(wait);
  await p.screenshot({ path: `${out}-${ms}.png` });
  const s = await p.evaluate(() => ({ frame: window.__demo.frame, tarp: window.__demo.tarpSpilled, parts: window.__demo.tarpParticles }));
  console.log(`${ms} ms: ${s.frame - f0} frames since the action (${((s.frame - f0) / ((Date.now() - t0) / 1000)).toFixed(0)} fps), tarp spilled ${s.tarp}`);
}
await b.close();
