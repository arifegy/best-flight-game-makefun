// main.ts — packaging entry for make.fun: copies game/ and screenshots/
// into the output directory and writes dossier.json via the vendored
// makefun-game library, with this bounty's exact caps.

import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const root = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

mkdirSync(outputDir, { recursive: true });
for (const name of ['game', 'screenshots']) {
  const dest = join(outputDir, name);
  rmSync(dest, { recursive: true, force: true });
  cpSync(join(root, name), dest, { recursive: true });
}

const dossier = buildDossier(outputDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});
writeFileSync(join(outputDir, 'dossier.json'), dossier);
console.log(`dossier written to ${join(outputDir, 'dossier.json')} (${dossier.length} bytes)`);
