// usage: node tools/atlas.mjs <out.png>  — save the page's sign atlas (the lettered faces) as an image
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
const b = await chromium.launch({ headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal'] });
const p = await b.newPage();
await p.goto('http://127.0.0.1:5173/?shot'); await p.waitForFunction(() => window.__signAtlas, null, { timeout: 60000 });
const url = await p.evaluate(() => window.__signAtlas.toDataURL('image/png'));
writeFileSync(process.argv[2], Buffer.from(url.split(',')[1], 'base64')); await b.close();
