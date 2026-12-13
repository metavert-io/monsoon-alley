// usage: node tools/textures.mjs  — fetch the CC0 photo-scanned materials from ambientCG and pack them for the page:
//   web/public/textures/<name>_color.jpg   base colour (sRGB)            (grate: _color.png with opacity in alpha)
//   web/public/textures/<name>_normal.jpg  OpenGL normal map
//   web/public/textures/<name>_orm.jpg     R ambient occlusion, G roughness, B height (displacement)
// The zips go to assets-src/ambientcg/<ID>/ (each in its own folder). Both folders are git-ignored: this script makes them.
// Needs ImageMagick (magick) and unzip. Every asset is CC0 (public domain): see CREDITS.md.
import { existsSync, mkdirSync, writeFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const ROOT = new URL('..', import.meta.url).pathname;
const SRC = ROOT + 'assets-src/ambientcg/', OUT = ROOT + 'web/public/textures/';
export const MATERIALS = {
  road: ['Asphalt026C', 2048], road2: ['Asphalt025C', 1024], paving: ['PavingStones111', 2048], kerb: ['Concrete024', 1024],
  alley: ['Concrete023', 1024], grate: ['Grate001', 1024],
  wallA: ['Concrete035', 2048], wallB: ['Concrete036', 2048], tiles: ['Tiles036', 1024], plaster: ['PaintedPlaster016', 2048],
  shutter: ['CorrugatedSteel005', 1024], plates: ['MetalPlates013', 1024], rust: ['Rust009', 1024],
  // more facades: aged red brick, yellow brick, small hex mosaic, metal cladding panels
  brick: ['Bricks097', 2048], yellowbrick: ['Bricks105', 1024], mosaic: ['Tiles070', 1024], cladding: ['MetalPlates004', 1024],
  // fabrics: nylon covers, canvas tarps and awnings, laundry
  nylon: ['Fabric030', 1024], canvas: ['Fabric062', 1024], canvas2: ['Fabric061', 1024], denim: ['Fabric077', 1024], cotton: ['Fabric019', 1024],
};
mkdirSync(OUT, { recursive: true });
const magick = (...args) => execFileSync('magick', args, { stdio: ['ignore', 'ignore', 'inherit'] });

for (const [name, [id, size]] of Object.entries(MATERIALS)) {
  const dir = SRC + id + '/', zip = dir + id + '_2K-JPG.zip';
  mkdirSync(dir, { recursive: true });
  if (!existsSync(zip) && !readdirSync(dir).some(f => f.endsWith('_Color.jpg'))) {
    const r = await fetch(`https://ambientcg.com/get?file=${id}_2K-JPG.zip`);
    if (!r.ok) throw new Error(`${id}: HTTP ${r.status}`);
    writeFileSync(zip, Buffer.from(await r.arrayBuffer()));
  }
  if (!readdirSync(dir).some(f => f.endsWith('_Color.jpg'))) execFileSync('unzip', ['-o', '-q', zip, '-d', dir]);
  const f = kind => { const hit = readdirSync(dir).find(x => x.endsWith(`_${kind}.jpg`)); return hit ? dir + hit : null; };
  const color = f('Color'), normal = f('NormalGL'), rough = f('Roughness'), ao = f('AmbientOcclusion'), height = f('Displacement'), opacity = f('Opacity');
  const R = `${size}x${size}!`;
  if (opacity) magick(color, opacity, '-resize', R, '-alpha', 'off', '-compose', 'CopyOpacity', '-composite', OUT + `${name}_color.png`);
  else magick(color, '-resize', R, '-quality', '88', OUT + `${name}_color.jpg`);
  magick(normal, '-resize', R, '-quality', '92', OUT + `${name}_normal.jpg`);
  // ORM: missing maps become flat (AO white, height mid grey)
  const ch = (file, fill) => file ? [file, '-resize', R, '-colorspace', 'gray'] : ['-size', `${size}x${size}`, `xc:${fill}`];
  magick(...ch(ao, 'white'), ...ch(rough, 'gray50'), ...ch(height, 'gray50'), '-combine', '-quality', '92', OUT + `${name}_orm.jpg`);
  console.log(`${name}: ${id} ${size}px${opacity ? ' (with opacity)' : ''}${ao ? '' : ' (no AO)'}`);
}

writeFileSync(ROOT + 'CREDITS.md', `# Credits

Photo-scanned materials from [ambientCG](https://ambientcg.com), all CC0 1.0 (public domain). Fetched and packed by
\`node tools/textures.mjs\`.

| In the page | ambientCG asset |
|---|---|
${Object.entries(MATERIALS).map(([n, [id]]) => `| ${n} | [${id}](https://ambientcg.com/view?id=${id}) |`).join('\n')}
`);
