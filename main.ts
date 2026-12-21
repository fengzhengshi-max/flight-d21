// EMBERWING entry hand-in (Node 22, standard library only).
//
// The game is the static site in game/ — plain HTML, CSS and ES modules, no
// build step and no network request. This program copies game/ and
// screenshots/ beside it into the output directory (/output in the grader,
// MAKEFUN_OUTPUT_DIR locally) and writes dossier.json there with the kit's
// vendored buildDossier, under the same caps the scorer applies.
//
// Local check:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

// Name the screenshots going in (first by name is the cover) so a local run
// shows exactly what the judge will see, in order, with sizes.
const shots = existsSync(join(here, 'screenshots'))
  ? readdirSync(join(here, 'screenshots')).filter((n) => !n.startsWith('.')).sort()
  : [];
for (const name of shots) {
  const bytes = statSync(join(here, 'screenshots', name)).size;
  console.log(`  screenshot ${name} (${Math.round(bytes / 1024)} KiB)${name === shots[0] ? ' — cover' : ''}`);
}
if (shots.length < 3 || shots.length > 4) {
  console.error(`main.ts: screenshots/ holds ${shots.length} images; the entry needs 3 or 4.`);
  process.exitCode = 1;
} else try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(`EMBERWING handed in: game/ + ${shots.length} screenshots copied to ${out}, dossier.json ${dossier.length} bytes.`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: buildDossier refused this entry: ${err.message}`);
    console.error('Check screenshots/ holds 3-4 images of at most 256 KiB and game/index.html exists.');
    process.exitCode = 1;
  } else {
    throw err;
  }
}
