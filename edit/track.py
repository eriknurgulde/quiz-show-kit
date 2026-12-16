"""Pass 2: once per second, save a small thumbnail of every Discord grid slot
(cams half of the recording) so each slot can be matched to a person.
python edit/track.py SRC OUT.npz"""
import subprocess, sys
import numpy as np

SRC, OUT = sys.argv[1], sys.argv[2]
# slot top-left corners in the cams half (full res); tiles are ~464x262
XS3, XS2 = (400, 874, 1348), (640, 1112)
SLOTS = [(x, y) for y in (152, 422) for x in XS3] + [(x, 694) for x in XS3 + XS2]
TW, TH = 464, 262
W, H = 1920, 1080
cmd = ['ffmpeg', '-v', 'error', '-i', SRC, '-vf', 'fps=1,crop=1920:1080:1920:0',
       '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']
p = subprocess.Popen(cmd, stdout=subprocess.PIPE, bufsize=W * H * 3 * 2)
thumbs = []
while True:
    b = p.stdout.read(W * H * 3)
    if len(b) < W * H * 3:
        break
    f = np.frombuffer(b, np.uint8).reshape(H, W, 3)
    row = []
    for x, y in SLOTS:
        t = f[y + 6:y + TH - 6:10, x + 6:x + TW - 6:10]  # 25 x 46 thumbnail
        row.append(t)
    thumbs.append(np.stack(row))
    if len(thumbs) % 600 == 0:
        print(len(thumbs), flush=True)
np.savez_compressed(OUT, thumbs=np.stack(thumbs), slots=np.array(SLOTS))
print('done', len(thumbs))
