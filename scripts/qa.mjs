#!/usr/bin/env node
// Board QA: copies a game to .qa/ and starts it on port 3011 so the QA page can play EVERY clue without touching real scores.
//   npm run qa -- games/sample
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.resolve(process.argv[2] || 'games/sample');
const dst = path.join(ROOT, '.qa', path.basename(src));
fs.rmSync(path.join(ROOT, '.qa'), { recursive: true, force: true });
fs.cpSync(src, dst, { recursive: true });
for (const f of ['state.json']) fs.rmSync(path.join(dst, f), { force: true });
const PORT = process.env.PORT || '3011';
console.log(`QA copy of ${path.relative(process.cwd(), src)} in .qa/. Open the host link printed below, then change /host to /qa in the URL and press Run.\n`);
const child = spawn(process.execPath, [path.join(ROOT, 'server.js'), dst], { stdio: 'inherit', env: { ...process.env, PORT } });
child.on('exit', c => process.exit(c || 0));
