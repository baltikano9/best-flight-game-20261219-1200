// Skylark Courier hand-in (Node 22, standard library only).
// Copies game/ and screenshots/ from beside this file into the output directory and writes dossier.json there.
// Output directory: MAKEFUN_OUTPUT_DIR, or /output inside the grader's container.
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(outDir, { recursive: true });
cpSync(join(here, 'game'), join(outDir, 'game'), { recursive: true });
mkdirSync(join(outDir, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
}

/** Plain-language hints for the most common reasons buildDossier refuses an entry. */
function hints(): string[] {
  const found: string[] = [];
  if (!existsSync(join(outDir, 'game', 'index.html'))) found.push('game/index.html is missing');
  const shots = existsSync(join(outDir, 'screenshots')) ? readdirSync(join(outDir, 'screenshots')).filter((n) => !n.startsWith('.')) : [];
  if (shots.length === 0) found.push('screenshots/ holds no image (the parent adds them from shots.json)');
  if (shots.length > (caps.screenshots?.max ?? 4)) found.push(`screenshots/ has ${shots.length} files, the cap is ${caps.screenshots?.max}`);
  return found;
}

try {
  writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  for (const line of hints()) console.error(`  hint: ${line}`);
  process.exitCode = 1;
}
