// usage: node tools/models.mjs  — fetch the CC0 scanned models from Poly Haven (glTF, 1k textures) into web/public/models/<id>/
// (git-ignored; this script makes it) and add them to CREDITS.md. Every asset is CC0 (public domain).
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname, OUT = ROOT + 'web/public/models/';
export const MODELS = [
  // the street's rubbish, settled by the rigid solver
  'trashbag', 'cardboard_box_01', 'plastic_crate_01', 'plastic_crate_02', 'plastic_crate_03', 'metal_trash_can', 'can_rusted', 'wooden_crate_01', 'metal_jerrycan',
  // on the facades and the pavements
  'exterior_aircon_unit', 'power_box_01', 'utility_box_01', 'utility_box_02', 'propane_tank', 'WetFloorSign_01', 'covered_car',
  // plants on sills, by doors, weeds by the walls
  'potted_plant_01', 'potted_plant_02', 'potted_plant_04', 'planter_box_01', 'planter_pot_clay', 'weed_plant_02', 'nettle_plant',
  // the cart and its seats
  'CoffeeCart_01', 'plastic_monobloc_chair_01', 'metal_stool_01', 'folding_wooden_stool',
  // shops inside
  'Shelf_01', 'wooden_bookshelf_worn', 'WoodenTable_01', 'WoodenChair_01', 'bar_chair_round_01', 'hanging_industrial_lamp', 'wine_bottles_01',
  'wooden_bowl_01', 'chinese_tea_table', 'chinese_stool', 'chinese_armchair', 'chinese_screen_panels', 'chinese_cabinet', 'BarberShopChair_01', 'sofa_02',
  'ArmChair_01', 'fancy_picture_frame_01', 'lantern_chandelier_01', 'tool_cart', 'metal_toolbox', 'boombox', 'portable_cassette_player', 'retro_multimeter',
  'vintage_electric_kettle', 'vintage_cabinet_01', 'metal_office_desk', 'desk_lamp_arm_01', 'ceiling_fan', 'drawer_cabinet', 'brass_pot_01', 'pot_enamel_01',
];

const get = async url => { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`); return Buffer.from(await r.arrayBuffer()); };
const credits = [];
async function fetchModel(id) {
  const dir = OUT + id + '/', info = await (await fetch(`https://api.polyhaven.com/info/${id}`)).json();
  credits.push([id, info.name, Object.keys(info.authors ?? {}).join(', '), info.dimensions]);
  if (existsSync(dir + id + '.gltf')) return 'cached';
  const files = await (await fetch(`https://api.polyhaven.com/files/${id}`)).json(), g = files.gltf['1k'].gltf;
  mkdirSync(dir, { recursive: true });
  writeFileSync(dir + id + '.gltf', await get(g.url));
  for (const [path, f] of Object.entries(g.include)) { mkdirSync(dirname(dir + path), { recursive: true }); writeFileSync(dir + path, await get(f.url)); }
  return 'fetched';
}
// a few at a time
const queue = MODELS.slice();
await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) { const id = queue.shift(); try { console.log(id, await fetchModel(id)); } catch (e) { console.log(id, 'FAILED', e.message); } } }));
// sizes (metres) for placing them: Poly Haven gives millimetres
writeFileSync(OUT + 'index.json', JSON.stringify(Object.fromEntries(credits.map(([id, , , d]) => [id, d ? d.map(x => x / 1000) : null])), null, 1));
const creditsFile = ROOT + 'CREDITS.md', old = readFileSync(creditsFile, 'utf8').split('\n## Models')[0];
writeFileSync(creditsFile, old.trimEnd() + `\n\n## Models\n\nScanned and modelled assets from [Poly Haven](https://polyhaven.com), all CC0 1.0 (public domain). Fetched by\n\`node tools/models.mjs\`.\n\n| Asset | Name | Authors |\n|---|---|---|\n${credits.sort().map(([id, n, a]) => `| [${id}](https://polyhaven.com/a/${id}) | ${n} | ${a} |`).join('\n')}\n`);
