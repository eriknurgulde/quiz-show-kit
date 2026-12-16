"""Pass 1: walk the OBS recording at 1 fps and log the Discord tile layout.
Writes edit-work/survey.jsonl (t, tile rects in full-res cams coords) and a
1920x540 jpg at every layout change into edit-work/changes/."""
import json, subprocess, sys, os
import numpy as np
from scipy import ndimage
from PIL import Image

SRC = sys.argv[1]; OUT = sys.argv[2]
W, H = 1920, 540  # half scale of 3840x1080
cmd = ['ffmpeg', '-v', 'error', '-hwaccel', 'cuda', '-i', SRC, '-vf', f'fps=1,scale={W}:{H}',
       '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']
p = subprocess.Popen(cmd, stdout=subprocess.PIPE, bufsize=W*H*3*4)
# call area inside the cams half (half-scale coords)
X0, X1, Y0, Y1 = 1155, 1880, 40, 500
log = open(os.path.join(OUT, 'survey.jsonl'), 'w')
prev = None; t = 0
def sig(rects): return [tuple(round(v / 6) for v in r) for r in rects]
while True:
    buf = p.stdout.read(W*H*3)
    if len(buf) < W*H*3: break
    f = np.frombuffer(buf, np.uint8).reshape(H, W, 3)
    reg = f[Y0:Y1, X0:X1]
    m = reg.max(axis=2) > 28
    m = ndimage.binary_opening(m, iterations=3)
    lab, n = ndimage.label(m)
    rects = []
    for sl in ndimage.find_objects(lab):
        y, x = sl
        w, h = x.stop - x.start, y.stop - y.start
        if w > 120 and h > 70:  # a camera / avatar tile
            # back to full-res cams-half coords (cams half starts at x=1920 full res)
            rects.append([(x.start + X0) * 2 - 1920, (y.start + Y0) * 2, w * 2, h * 2])
    rects.sort(key=lambda r: (r[1] // 40, r[0]))
    # mean colour of each tile (helps tell people apart later)
    cols = []
    for r in rects:
        x, y, w, h = r[0] // 2 + 960, r[1] // 2, r[2] // 2, r[3] // 2
        cols.append([int(v) for v in f[y + h // 4:y + 3 * h // 4, x + w // 4:x + 3 * w // 4].reshape(-1, 3).mean(0)])
    log.write(json.dumps({'t': t, 'rects': rects, 'cols': cols}) + '\n')
    s = sig(rects)
    if s != prev:
        Image.fromarray(f).save(os.path.join(OUT, 'changes', f'{t:05d}.jpg'), quality=80)
        prev = s
    t += 1
    if t % 600 == 0: print(t, flush=True)
log.close()
print('done', t)
