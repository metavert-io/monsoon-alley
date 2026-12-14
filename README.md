# Monsoon Alley

![Monsoon Alley at night: paper lanterns and pink and green neon signs over a rain-soaked, reflective street, with cars and steam further down the block](media/street.jpg)

A street at night in a monsoon cloudburst, made with [Daedala](https://github.com/metavert-io/daedala) and shown live in three.js WebGPU. Daedala generates the street (the buildings, their weathering, the wires, the rubbish) and checks it; in the page its solvers run live: the flood, the wind, the cables, the cloth, the spray and the falling sign.

https://github.com/user-attachments/assets/bb354b3b-4cbc-4b7c-893d-96f08668fe9a

**Watch the storm** plays a directed storm of about 70 seconds with captions and sound. **Explore** hands you the camera and the controls.

## What is simulated

Live in the page:

| What | How |
|---|---|
| Water on the road: puddles, gutters, drains, and the surge when they block | The shallow-water solver over the street (`daedala/solvers/swe`); the street's shader reads its depth per pixel |
| The wind channelled down the street and eddying in the alley; steam from vents, a manhole and a food cart's pot | The smoke solver as moving air (`daedala/solvers/smoke`); rain, spray, cables, cloth and steam are all blown by it |
| 99 overhead cables, the utility poles' wire tangles, lantern strings and a pair of sneakers hanging by their laces | The cable solver (XPBD), settled in the bake and swinging live (`daedala/solvers/cables`) |
| Awnings, laundry, banners, and a tarp that fills with rain and dumps it | The cloth solver (`daedala/solvers/cloth`), each fabric beading or soaking up the rain |
| Splashes, downspout streams, drips off the cables and window units, sparks | GPU particles (`daedala/solvers/particles`) |
| The hanging sign tearing loose and breaking where it lands | The cables, then rigid bodies glued from pieces cut in the bake by `fracture` (`daedala/solvers/rigid`) |
| Water in 3D where flat water cannot do it: the tarp's load falling into the gutter, the nearest downspouts pouring, the surge shoving the scooters and floating the rubbish | The liquid solver in regions set into the street's shallow water, handing water back and forth with it (`liquid`, `liquid-swe`); scooters and rubbish as bodies the water pushes (`liquid-rigid`); spray and foam (`liquid-whitewater`); one surface drawn in screen space (`liquid-surface`) |

Made in the bake:

| What | How |
|---|---|
| The buildings in six styles: storeys, bays, recessed windows, shopfronts, balconies, bay windows, grilles, cornices and roofs; air conditioners on the sills | `facade`, with settings per building as attributes |
| Streaks under sills, rust under units, moss low down, soot over the kitchen exhausts | `weather`, with `smoke` carrying the exhaust fumes |
| Silt where water lay still, tide marks and washed channels | `shallow` recording a three-minute storm, which the page starts from |
| Rubbish piled by the poles and the shut shops | `rigid`: 93 bodies dropped and settled |
| Covers draped over things on the street | `cloth` |
| Conduits up the façades | `shortestpath` over a wall grid costed by what is behind it (windows cost more), swept into pipes |

## Daedala features used

- **Ops in its scenes:** `heightfield`, `fieldwrangle`, `facade`, `weather`, `smoke`, `shallow`, `cables`, `cloth`, `rigid`, `fracture`, `shortestpath`, `sweep`, `extrude`, `generate`, `load`, `sample`, `wrangle`, `merge`, `normal`, `points`, `assert`.
- **Live in the page:** `daedala/solvers/swe`, `daedala/solvers/smoke`, `daedala/solvers/cables`, `daedala/solvers/cloth`, `daedala/solvers/particles`, `daedala/solvers/rigid`, `daedala/solvers/liquid`, `daedala/solvers/liquid-swe`, `daedala/solvers/liquid-rigid`, `daedala/solvers/liquid-whitewater`, `daedala/solvers/liquid-surface`.
- **Page nodes:** `daedala/nodes/impostor` (wall units, sill pots and plants beyond 12 to 18 m, baked at load from the same wet materials).

## Pictures

![Low over the wet asphalt: a puddle reflecting the neon, rain falling, a red cover over a scooter by the kerb and traffic cones in the mist down the street](media/flood.jpg)

The street's shallow water: puddles in the potholes and water along the gutter.

![The street from above a crossing: lit signs, air conditioners and wires on the walls, the wet road shining under the street lights](media/above.jpg)

From above: the cables and the façades' units, signs and windows.

![At street level: a bookshop's lit shelves and a pharmacy sign, cables overhead and the pavement shining in the rain](media/shopfronts.jpg)

Shopfronts from `facade`, with interiors drawn behind the glass.

## Run it

Requirements:

- Node 22.18 or newer;
- a GPU with WebGPU, for the bake in Node and for the page (Chrome or Edge 113+, Safari 26+);
- ImageMagick (`magick`) and `unzip`, for the textures.

```sh
npm install                       # Daedala comes from github:metavert-io/daedala
npm run assets                    # CC0 textures (ambientCG) and models (Poly Haven) into web/public (git-ignored)
npm run daedala -- project trust  # Daedala runs a project's scenes and bakes only once you trust it
npm run bake                      # cook the scenes and write web/public/data
npm run dev                       # http://127.0.0.1:5173
```

- `npm run assets` downloads about 1 GB of texture archives (kept in `assets-src/`) and 126 MB of models, and packs
  55 MB of textures.
- `npm run bake` takes about 50 seconds and writes 45 MB to `web/public/data`. Daedala's cache
  (`.daedala/`, about 210 MB) makes later bakes faster.
- `npm test` runs the scenes' checks; `npm run build` builds the page into `web/dist`.
- To work against a Daedala checkout instead of the installed copy, set `DAEDALA_DIR=/path/to/daedala` for any of these.

In the page:

- **Watch the storm:** the directed storm, with the sign crash, the tarp, the blocked drains and the surge.
- **Explore:** drag to look around, scroll to move closer. The panel sets the rain (0 to 150 mm/h) and the wind (0 to
  12 m/s), blocks the drains, brings the sign or the tarp down, calls lightning, plays the storm again and turns the
  sound off.
- Address options: `?tour` (play the storm as soon as it draws), `?shot` (no overlay), `?cam=x,y,z,tx,ty,tz` (a camera),
  `?liquid=0` (no 3D water), `?scale=1` (fixed resolution; otherwise it adapts to hold 60 fps).

Tools: `tools/shot.mjs <url> <out.png>` (a screenshot in headless Chromium), `tools/views.mjs <dir>` (six fixed views),
`tools/seq.mjs` (screenshots at times), `tools/ready.mjs` (time to the first frames). They need `npx playwright install
chromium` once.

## Credits

Photo-scanned materials from [ambientCG](https://ambientcg.com) and models from [Poly Haven](https://polyhaven.com), all
CC0 1.0 (public domain). They are downloaded by `npm run assets`, not stored here; `CREDITS.md` lists each one with its
authors. Every name on the signs, screens, posters and vending machines is invented.

## Licence

MIT, Copyright (c) 2026 Metavert LLC: see `LICENSE`.

Made with Daedala and Claude Code.
