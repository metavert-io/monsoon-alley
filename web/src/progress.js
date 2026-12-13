// The start screen's progress: weighted stages (downloading the baked city, the photo-scanned textures, building the scene,
// compiling its shaders, the first frames), each reporting how far it has got; the bar shows the sum.
const STAGES = { data: 0.32, textures: 0.2, build: 0.08, compile: 0.3, frames: 0.1 };
const done = Object.fromEntries(Object.keys(STAGES).map(k => [k, 0]));
const LABELS = { data: 'Downloading the street', textures: 'Loading the materials', build: 'Building the city', compile: 'Compiling the shaders', frames: 'Starting the storm' };
let current = 'data';
export function progress(stage, fraction) {
  done[stage] = Math.max(done[stage], Math.min(1, fraction)); current = stage;
  const total = Object.entries(STAGES).reduce((a, [k, w]) => a + w * done[k], 0);
  const fill = document.getElementById('fill'), label = document.getElementById('load');
  if (fill) fill.style.width = `${(total * 100).toFixed(1)}%`;
  if (label) label.textContent = total >= 0.999 ? '' : `${LABELS[current]}… ${Math.round(total * 100)}%`;
}
// textures report as they arrive
let texturesWanted = 0, texturesHad = 0;
export const textureWanted = n => { texturesWanted += n; };
export const textureHad = () => { texturesHad++; progress('textures', texturesWanted ? texturesHad / texturesWanted : 1); };
