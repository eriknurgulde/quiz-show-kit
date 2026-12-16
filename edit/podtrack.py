"""Scan the board once and save what the live player needs to draw the podiums.

python edit/podtrack.py OUT.json
10 samples a second over the whole recording. Saves an entry only when something changes:
[t, n, [[state, dim, x0, y0, x1, y1, moved, pill(x0,y0,x1,y1) or 0], ...]]
state: i idle, q queue, b buzzed, c correct, w wrong. n = podium count (0 = hidden)."""
import json, subprocess, sys, os
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import compose

import paths
SRC = paths.recording()
Y0, FPS = 740, 10
H = 1080 - Y0
out = sys.argv[1]
p = subprocess.Popen(['ffmpeg', '-v', 'error', '-hwaccel', 'cuda', '-i', SRC, '-vf', f'fps={FPS},crop=1920:{H}:0:{Y0}',
                      '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], stdout=subprocess.PIPE, bufsize=1920 * H * 3 * 4)
board = np.zeros((1080, 1920, 3), np.uint8)
tr = compose.Tracker()
code = {'idle': 'i', 'queue': 'q', 'buzzed': 'b', 'correct': 'c', 'wrong': 'w'}
entries, last, i = [], None, 0
while True:
    b = p.stdout.read(1920 * H * 3)
    if len(b) < 1920 * H * 3:
        break
    board[Y0:] = np.frombuffer(b, np.uint8).reshape(H, 1920, 3)
    n = tr.pods(board, i)
    pods = []
    if n:
        for k, rect in enumerate(compose.face_rects(n)):
            x, y, w, h = rect
            probe = board[max(0, y - compose.PAD):y + h + 80:4, max(0, x - compose.PAD):x + w + compose.PAD:4].astype(np.int16)
            c = tr.cache.get(k)
            if c and c['n'] == n and np.abs(c['probe'] - probe).mean() < 1.5:
                A = c['a']
            else:
                A = compose.analyse(board, rect)
                tr.cache[k] = {'probe': probe, 'a': A, 'n': n}
            if A is None:
                pods.append(None)
                continue
            bx0, by0, bx1, by1 = A['bb']
            X0, Y = A['X0'], A['Y0']
            pill = 0
            if A['pill']:
                py0, py1, px0, px1 = A['pill']
                pill = [int(X0 + px0), int(Y + py0), int(X0 + px1), int(Y + py1)]
            pods.append([code[A['state']], int(A['dim'] < 0.8), int(X0 + bx0), int(Y + by0), int(X0 + bx1), int(Y + by1),
                         int(A['moved']), pill])
    key = (n, json.dumps(pods))
    if key != last:
        entries.append([round(i / FPS, 1), n, pods])
        last = key
    i += 1
    if i % 6000 == 0:
        print(i // FPS, 's', len(entries), 'entries', flush=True)
json.dump({'fps': FPS, 'entries': entries}, open(out, 'w'), separators=(',', ':'))
print('done', i // FPS, 's,', len(entries), 'entries')
