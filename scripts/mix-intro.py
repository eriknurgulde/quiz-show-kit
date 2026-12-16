#!/usr/bin/env python3
"""Build the optional intro music tracks media/music/intro-<n>.mp3 (n = number of players).

The board's intro lasts 13.2 s + 2.6 s per player card + 4.6 s (see public/intro.js). A track built for exactly
that length keeps the music in sync with the animation. Without such a file the board plays media/music/theme.mp3
or stays silent, so this script is a nice-to-have, not a requirement.

Needs ffmpeg on the PATH and whatever sounds you have in media/ (see media/README.md). Missing files are skipped.

  python scripts/mix-intro.py all            # intro-2.mp3 .. intro-12.mp3
  python scripts/mix-intro.py 6              # one track for 6 players -> media/music/intro-6.mp3
  python scripts/mix-intro.py 6 out.mp3      # choose the output file
Run it from the repository root.
"""
import os, subprocess, sys

M = 'media/'
D = 2.6        # seconds per player card (same as public/intro.js)
CARD0 = 13.2   # first card starts here

if len(sys.argv) < 2:
    print(__doc__); sys.exit(1)
if sys.argv[1] == 'all':
    for k in range(2, 13):
        subprocess.run([sys.executable, __file__, str(k)], check=True)
    sys.exit()

n = int(sys.argv[1])
out = sys.argv[2] if len(sys.argv) > 2 else f'{M}music/intro-{n}.mp3'
L = 13.3 + n * D          # lineup moment
END = L + 4.6

ev = []   # (file, start s, volume, trim-start, duration)
def add(f, t, v=1.0, ts=None, td=None):
    if os.path.exists(f):
        ev.append((f, t, v, ts, td))
    else:
        print('  (skipping, not found: ' + f + ')')

add(M + 'music/theme.mp3', 0, 1.0)                       # the opening music
add(M + 'sfx/whoosh.mp3', 3.0, .6)                       # tile wave
add(M + 'sfx/dd-riser.mp3', 4.6, .55, 6.0, 4.0)          # riser into the logo slam
for t, v in [(8.6, .8), (9.6, .8), (10.9, 1.0)]:
    add(M + 'sfx/dd-riser.mp3', t, v, 0.0, 1.6)          # impact on each slam
add(M + 'sfx/cheer.mp3', 10.9, .55, None, 1.7)
t = CARD0 - 0.2                                          # fanfare bed under the cards
seq = [('fanfare-long', 6.2), ('fanfare-trumpets', 4.3)]; k = 0
while t < L - 0.5:
    f, ln = seq[k % 2]; add(M + 'sfx/' + f + '.mp3', t, .55, None, min(ln, L - t)); t += ln - 0.2; k += 1
t = CARD0 - 0.2
while t < L - 0.2:
    add(M + 'sfx/drumroll.mp3', t, .5, None, min(4.0, L - t)); t += 3.9
for i in range(n):
    add(M + 'sfx/whoosh.mp3', CARD0 + i * D, .5)         # one whoosh per card
add(M + 'sfx/applause.mp3', L, .55)

if not ev:
    print('No sound files found in media/. See media/README.md or run npm run fetch-sounds.'); sys.exit(1)
args = ['ffmpeg', '-loglevel', 'error', '-y']; fc = []; labs = []
for j, (f, t, v, ts, td) in enumerate(ev):
    if ts is not None: args += ['-ss', str(ts)]
    if td is not None: args += ['-t', str(td)]
    args += ['-i', f]
    fc.append(f"[{j}:a]aresample=44100,aformat=channel_layouts=stereo,afade=t=out:st={max(0, (td or 30) - 0.25)}:d=0.25,volume={v},adelay={int(t * 1000)}|{int(t * 1000)}[a{j}]")
    labs.append(f'[a{j}]')
fc.append(''.join(labs) + f"amix=inputs={len(labs)}:normalize=0:duration=longest,atrim=0:{END},afade=t=out:st={END - 0.8}:d=0.8,alimiter=limit=0.89[out]")
os.makedirs(os.path.dirname(out) or '.', exist_ok=True)
subprocess.run(args + ['-filter_complex', ';'.join(fc), '-map', '[out]', '-b:a', '192k', out], check=True)
print('wrote', out)
