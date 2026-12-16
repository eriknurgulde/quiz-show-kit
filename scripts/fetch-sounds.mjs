#!/usr/bin/env node
// Downloads the optional Mixkit sound effects into media/sfx/.   npm run fetch-sounds
// These files are YOUR download under the Mixkit Sound Effects Free License (https://mixkit.co/license/#sfxFree).
// They are not part of this repository and may not be redistributed on their own; read the licence before you use them.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'media', 'sfx');
const SOUNDS = {            // game sound name -> Mixkit sound id
  'board-fill': 960, 'ding': 933, 'whoosh': 1490, 'tick': 1125, 'buzz-default': 3090, 'ticking': 1045,
  'correct': 952, 'wrong': 950, 'timesup': 959, 'sticker-reveal': 961,
  'dd-riser': 784, 'aura-drop': 2900, 'dd-gain': 658, 'dd-loss': 1942,
  'final-dim': 667, 'drumroll': 566, 'rimshot-alt': 578, 'cheer': 610,
};
fs.mkdirSync(OUT, { recursive: true });
console.log('Downloading sound effects from Mixkit into media/sfx/ ...');
console.log('They remain subject to the Mixkit licence (https://mixkit.co/license/#sfxFree): personal and project use is fine,\nbut do not re-upload them as standalone files.\n');
let ok = 0, skipped = 0, failed = 0;
for (const [name, id] of Object.entries(SOUNDS)) {
  const file = path.join(OUT, name + '.mp3');
  if (fs.existsSync(file)) { skipped++; console.log(`  skip   ${name}.mp3 (already there)`); continue; }
  try {
    const res = await fetch(`https://assets.mixkit.co/active_storage/sfx/${id}/${id}-preview.mp3`);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
    ok++; console.log(`  ok     ${name}.mp3  (Mixkit #${id})`);
  } catch (e) { failed++; console.log(`  FAILED ${name}.mp3  (Mixkit #${id}): ${e.message}`); }
}
console.log(`\n${ok} downloaded, ${skipped} skipped, ${failed} failed.`);
console.log('Music (theme, background, thinking music) has to be downloaded by hand: see media/README.md.');
process.exit(failed ? 1 : 0);
