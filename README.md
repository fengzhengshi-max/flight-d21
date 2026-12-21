[![make.fun · best-flight-game-20261220-1200](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/fengzhengshi-max/flight-d21/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/fengzhengshi-max/flight-d21/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

# EMBERWING — Dawn Patrol over the Ember Isles

A complete little flight game that runs from plain static files: you are the
dawn-patrol pilot of the Ember Isles, a volcanic island with one north-facing
strip on its south shore, a lighthouse on the point, and gold rings hung over
the bay, the foothills and the canyon. Take off, thread the rings, watch the
fuel gauge and the hull, and bring her home.

Everything is drawn and sounded in code — a low-poly heightfield island with
flat shading and sun glitter on the sea, a cream-and-ember taildragger with a
spinning prop and flexing wings, a lit cockpit with working gauges, and a
synthesised radial engine whose note follows the RPM. No libraries, no
textures, no network requests.

## The sorties

1. **Dawn Ring Run** — eight gold rings over the bay and foothills in calm
   first light. Learn the aeroplane.
2. **Canyon Mail Run** — seven low rings threaded through the valleys at
   noon, with a crosswind pushing you east the whole way.
3. **Last Light Landing** — five rings in the dusk on a short tank, then land
   on runway 36 before the fuel gives out. The lighthouse is already turning.

## Flying her

- **W / S** — throttle up / down (Shift and Ctrl work too)
- **Arrow keys** — pitch and bank; **A / D** bank as well
- **Mouse held off-centre** — the same stick, for the other hand
- **Space** — air brake (and wheel brakes on the strip)
- **C** — chase view / cockpit view
- **P** pause · **R** restart sortie · **T** title · **M** sound on/off
- **1 / 2 / 3** on the title screen choose the sortie; **Enter** flies

The model has honest manners: gravity taxes a climb and pays a dive, banked
wings are what turn her, slow flight stalls, and the ground is unforgiving
except on the strip, aligned and gentle. Centre hits on a ring pay more than
rim-scrapers, combos stack, and a greaser of a landing is worth real points.
Run dry and you glide; bend her and you can land, refuel and patch the hull —
if you can still get her down.

## Running it

Serve `game/` with any static HTTP server and open it in desktop Chrome:

```
node serve.ts
# then open http://localhost:8080
```

`main.ts` is the make.fun hand-in: it copies `game/` and `screenshots/` to
the output directory and writes `dossier.json` with the vendored kit library
(`MAKEFUN_OUTPUT_DIR=out node main.ts` to try it locally).

## Layout

- `game/src/world.js` — the island heightfield, strip, ring courses, light
- `game/src/flight.js` — throttle, drag, stall, turns, landings, crashes
- `game/src/render.js` — sky, terrain, sea, rings, buildings, particles
- `game/src/aircraft.js` — the Emberwing in chase view, and her cockpit
- `game/src/hud.js` — compass, tapes, minimap, warnings, title and debrief
- `game/src/input.js`, `game/src/audio.js` — stick and synthesised sound
- `game/src/main.js` — sortie state machine, scoring, frame loop

MIT licensed; see `LICENSE`.
