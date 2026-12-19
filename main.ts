// Ember Isles Sky Courier — entry hand-in program (Node 22, standard library only).
//
// The game itself is the static site under game/ (open game/index.html in desktop Chrome, or
// run `node serve.ts`): a WebGL seaplane mail run over a sunset archipelago, twelve rings and
// a runway landing, with no build step and no network request. This program's only job is to
// hand that game to the grader: copy game/ and screenshots/ beside this file into /output
// (MAKEFUN_OUTPUT_DIR stands in for /output outside the grader) and write /output/dossier.json
// with the vendored make.fun library, so the judge reads exactly what the browser plays.

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const gameDir = join(here, 'game');
const shotsDir = join(here, 'screenshots');

// Fail loudly and early, with the fix named, rather than handing in a hollow entry.
const problems: string[] = [];
if (!existsSync(join(gameDir, 'index.html'))) problems.push('game/index.html is missing (the page a browser opens)');
const shots = existsSync(shotsDir)
  ? readdirSync(shotsDir).filter(name => /\.(png|jpe?g)$/i.test(name)).sort()
  : [];
if (shots.length < 3 || shots.length > 4) problems.push(`screenshots/ holds ${shots.length} images (the entry needs 3 or 4)`);
for (const name of shots) {
  const bytes = statSync(join(shotsDir, name)).size;
  if (bytes > 262144) problems.push(`screenshots/${name} is ${bytes} bytes (max 262144)`);
}
if (problems.length > 0) {
  console.error(`main.ts: not handing in — ${problems.join('; ')}`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
cpSync(gameDir, join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
cpSync(shotsDir, join(out, 'screenshots'), { recursive: true });

// The scorer's caps for this bounty: dossier text, screenshot count/size, and the size of game/.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(`handed in: game/ + ${shots.length} screenshots (${shots.join(', ')}) -> ${out}/dossier.json`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}
