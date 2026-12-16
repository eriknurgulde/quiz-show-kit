"""Put each player's Discord camera (or their character) into their podium box on the board.

Input frame: the OBS recording, 3840x1080 (board left half, Discord right half).
Output: 1920x1080 board. The board's own state border stays; the face is filled with the
cam / character; the tag pill is cut out cleanly from the board and laid on top with a soft
shadow; the city / time line is redrawn in clean cream over a soft dark fade."""
import numpy as np
from scipy import ndimage

POD_LEFT, POD_W_ALL, POD_GAP, FACE_Y, FACE_H, RADIUS = 32, 1856, 22, 800, 176, 14


def face_rects(n):
    w = (POD_W_ALL - POD_GAP * (n - 1)) / n
    return [(round(POD_LEFT + i * (w + POD_GAP)), FACE_Y, round(w), FACE_H) for i in range(n)]


def rounded_mask(w, h, r):
    yy, xx = np.mgrid[0:h, 0:w]
    m = np.ones((h, w), bool)
    for cx, cy in ((r, r), (w - r - 1, r), (r, h - r - 1), (w - r - 1, h - r - 1)):
        corner = ((xx < r) if cx == r else (xx > w - r - 1)) & ((yy < r) if cy == r else (yy > h - r - 1))
        m &= ~(corner & ((xx - cx) ** 2 + (yy - cy) ** 2 > r * r))
    return m


def cover(img, w, h, fx=None, fy=None, focus=(0.5, 0.45)):
    """Crop img (H,W,3) to the w:h ratio around focus, then resize to w x h (bilinear)."""
    from PIL import Image
    if isinstance(fx, (tuple, list)):
        focus = fx
    elif fx is not None:
        focus = (fx, fy if fy is not None else 0.45)
    H, W = img.shape[:2]
    if W / H > w / h:
        cw, ch = round(H * w / h), H
    else:
        cw, ch = W, round(W * h / w)
    x = int(np.clip(focus[0] * W - cw / 2, 0, W - cw))
    y = int(np.clip(focus[1] * H - ch / 2, 0, H - ch))
    crop = np.ascontiguousarray(img[y:y + ch, x:x + cw])
    return np.asarray(Image.fromarray(crop).resize((w, h), Image.BILINEAR))


NAVY = np.array([13, 17, 44], np.float32)
CREAM = np.array([255, 244, 220], np.float32)
PAD = 26  # room around a face for the buzzed lift (-14 px) and tilt


def state_border(region):
    """Mask of the thick coloured state border (gold / mint / coral / daily-double pink)."""
    r, g, b = [region[..., i].astype(int) for i in range(3)]
    mx, mn = region.max(2).astype(int), region.min(2).astype(int)
    sat = mx - mn
    # warm/green colours only: the face gradient, normal border and stage are blue-dominant
    return (mx > 90) & (sat > 55) & (b < np.maximum(r, g))


def face_interior(board, rect):
    """Returns (x, y, mask, moved) of the face interior in board coords, following a moved/tilted face."""
    x, y, w, h = rect
    X0, Y0 = max(0, x - PAD), max(0, y - PAD)
    reg = board[Y0:y + h + PAD, X0:x + w + PAD]
    bm = state_border(reg)
    filled = ndimage.binary_fill_holes(ndimage.binary_closing(bm, iterations=2))
    inner = filled & ~ndimage.binary_dilation(bm, iterations=2)
    # a real state border encloses most of the face
    if inner.sum() > 0.6 * w * h:
        inner = ndimage.binary_fill_holes(ndimage.binary_opening(inner, iterations=3))  # gold tag inside = part of the face
        return X0, Y0, inner, True
    m = np.zeros(reg.shape[:2], bool)
    m[y - Y0:y - Y0 + h, x - X0:x - X0 + w] = rounded_mask(w, h, RADIUS)
    m = ndimage.binary_erosion(m, iterations=2)
    return X0, Y0, m, False


def pod_dim(board, rect):
    """0..1 brightness of the pod (locked pods are drawn at 38 % opacity)."""
    x, y, w, h = rect
    plate = board[y + h + 18:y + h + 70, x + 10:x + w - 10]
    return float(np.clip(np.percentile(plate.max(2), 99.5) / 235.0, 0.3, 1.0))


def classify(reg, inner, moved):
    """Pod state from the board: buzzed / correct / wrong (coloured border), queue (tag), idle."""
    if moved:
        bm = state_border(reg)
        c = reg[bm].astype(int).mean(0) if bm.any() else np.zeros(3)
        r, g, b = c
        if g > r and g > b: return 'correct'
        if r > 200 and g < 140 and b < 150: return 'wrong'
        return 'buzzed'  # gold, or the daily-double gradient: that player is on the spot
    ys = np.where(inner.any(1))[0]
    top = reg[ys[0]:ys[0] + 50][inner[ys[0]:ys[0] + 50]]
    if (top.max(1) > 150).mean() > 0.01: return 'queue'
    return 'idle'


def detect_pods(board):
    """6 or 7 podiums visible at the bottom, or 0 (hidden by intro / final screens).
    Scores how clearly each layout's plate edges show (median over plates, so dimmed
    players don't matter) and picks the layout that clearly wins."""
    b = board.astype(np.float32)
    sc = {}
    for n in (6, 7):
        s = []
        for x, y, w, h in face_rects(n):
            py = y + h + 42
            col = b[py - 20:py + 20, x:x + 2].mean()
            out = b[py - 20:py + 20, x - 8:x - 5].mean()
            inn = b[py - 20:py + 20, x + 6:x + 9].mean()
            s.append(col - max(out, inn))
        sc[n] = float(np.median(s))
    n = max(sc, key=sc.get)
    other = sc[13 - n]
    return n if sc[n] >= 4 and sc[n] > 2 * max(other, 0) + 1 else 0


def capsule(w, h):
    """Anti-aliased pill alpha (radius = h/2)."""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32) + 0.5
    r = h / 2
    cx = np.clip(xx, r, w - r)
    d = np.sqrt((xx - cx) ** 2 + (yy - r) ** 2)
    return np.clip(r - d + 0.5, 0, 1)


def find_pill(reg, inner):
    """Bounding box (y0, y1, x0, x1) of the tag in the top-left of a face, or None."""
    ys, xs = np.where(inner)
    top, left, right = ys.min(), xs.min(), xs.max()
    band = np.zeros_like(inner)
    band[top:top + 58, left:left + int((right - left) * 0.8)] = True
    band &= ndimage.binary_erosion(inner, iterations=2)
    r, b = reg[..., 0].astype(int), reg[..., 2].astype(int)
    cand = band & ((reg.max(2) > 140) | ((b > 170) & (r < 170)))
    if cand.sum() < 30:
        return None
    lab, n = ndimage.label(ndimage.binary_closing(cand, structure=np.ones((5, 9))))
    sizes = ndimage.sum(cand, lab, range(1, n + 1))
    k = int(np.argmax(sizes)) + 1
    objs = ndimage.find_objects(lab)
    ky, kx = objs[k - 1]
    # the pill outline comes in fragments: merge everything around the main text into one box
    y0, y1, x0, x1 = ky.start, ky.stop, kx.start, kx.stop
    for sy, sx in objs:
        if sy.stop > ky.start - 12 and sy.start < ky.stop + 12 and sx.stop > kx.start - 70 and sx.start < kx.stop + 70:
            y0, y1, x0, x1 = min(y0, sy.start), max(y1, sy.stop), min(x0, sx.start), max(x1, sx.stop)
    y0, y1, x0, x1 = y0 - 1, y1 + 1, x0 - 1, x1 + 1
    if y1 - y0 < 16 or x1 - x0 < 30:
        return None
    return int(max(0, y0)), int(y1), int(max(0, x0)), int(x1)


def city_alpha(reg, inner, dim):
    """Alpha of the city / time text at the bottom-left of a face (anti-aliased)."""
    ys, xs = np.where(inner)
    bot, left, right = ys.max(), xs.min(), xs.max()
    a = np.zeros(inner.shape, np.float32)
    y0, x1 = bot - 30, left + int((right - left) * 0.9)
    sub = reg[y0:bot, left:x1].astype(np.float32)
    Y = sub[..., 0] * 0.3 + sub[..., 1] * 0.59 + sub[..., 2] * 0.11
    lo, hi = np.percentile(Y, 55), np.percentile(Y, 99.7)   # local contrast: works on dimmed / greyed faces too
    if hi - lo < 25:
        return a
    a[y0:bot, left:x1] = np.clip((Y - lo - 0.25 * (hi - lo)) / (0.6 * (hi - lo)), 0, 1)
    return a * inner


def rotate_np(img, deg):
    from PIL import Image
    im = Image.fromarray(img)
    w, h = im.size
    big = im.resize((int(w * 1.06), int(h * 1.06)), Image.BICUBIC).rotate(deg, resample=Image.BICUBIC)
    x0, y0 = (big.size[0] - w) // 2, (big.size[1] - h) // 2
    return np.asarray(big.crop((x0, y0, x0 + w, y0 + h)))


class Tracker:
    """Per-pod memory: when each state started, cached masks, podium count."""
    def __init__(self):
        self.s, self.cache, self.n, self.vote, self.last = {}, {}, 0, (0, 0), {}
        self.frozen = self.prev_cams = None

    def update(self, pid, state, T):
        old = self.s.get(pid)
        if not old or old[0] != state:
            self.s[pid] = (state, T)
        return T - self.s[pid][1]

    def pods(self, board, frame_no):
        n = detect_pods(board)           # cheap; every frame so a layout change lands on the right frame
        v, c = self.vote
        self.vote = (n, c + 1) if n == v else (n, 1)
        if self.vote[1] >= 2 or self.n == 0:
            self.n = self.vote[0]
        return self.n


def analyse(board, rect):
    X0, Y0, inner, moved = face_interior(board, rect)
    if inner.sum() < 1000:
        return None
    reg = board[Y0:Y0 + inner.shape[0], X0:X0 + inner.shape[1]]
    ys, xs = np.where(inner)
    bb = (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)
    state = classify(reg, inner, moved)
    dim = pod_dim(board, rect)
    soft = np.clip(ndimage.gaussian_filter(inner.astype(np.float32), 0.8), 0, 1) * ndimage.binary_dilation(inner)
    pill = find_pill(reg, inner)
    pill_img = None
    if pill:
        y0, y1, x0, x1 = pill
        pill_img = (reg[y0:y1, x0:x1].astype(np.float32), capsule(x1 - x0, y1 - y0))
    return dict(X0=X0, Y0=Y0, inner=inner, soft=soft, bb=bb, state=state, dim=dim, moved=moved,
                pill=pill, pill_img=pill_img, city=city_alpha(reg, inner, dim))


FREEZES = []  # [from, to] seconds where every camera holds its last good picture


def composite(frame, players, sources, T=0.0, tracker=None, frame_no=0):
    """frame: (1080,3840,3) uint8. players: {6: [...ids], 7: [...ids]} podium order per count.
    sources: {id: ['cam', [x,y,w,h], [fx,fy], [sx0,sx1] | None] | None}."""
    tracker = tracker or Tracker()
    board = frame[:, :1920].copy()
    cams = frame[:, 1920:]
    # Discord disrupted (FREEZES): every camera shows its last good picture
    if any(a <= T < b for a, b, *_ in FREEZES):
        if tracker.frozen is None:
            tracker.frozen = tracker.prev_cams
        if tracker.frozen is not None:
            cams = tracker.frozen
    else:
        tracker.frozen = None
        tracker.prev_cams = cams.copy() if frame_no % 3 == 0 or tracker.prev_cams is None else tracker.prev_cams
    n = tracker.pods(board, frame_no)
    order = players.get(n) or players.get(str(n))
    if not order:
        return board
    for pid, rect in zip(order, face_rects(n)):
        src = sources.get(pid)
        if not src:
            continue
        x, y, w, h = rect
        probe = board[max(0, y - PAD):y + h + 80:4, max(0, x - PAD):x + w + PAD:4].astype(np.int16)
        c = tracker.cache.get(pid)
        if c and c['n'] == n and c['probe'].shape == probe.shape and np.abs(c['probe'] - probe).mean() < 1.5:
            A = c['a']
        else:
            A = analyse(board, rect)
            tracker.cache[pid] = {'probe': probe, 'a': A, 'n': n}
        if A is None:
            continue
        bx0, by0, bx1, by1 = A['bb']
        bw, bh = bx1 - bx0, by1 - by0
        t = tracker.update(pid, A['state'], T)
        if src[0] == 'cam':
            cx, cy, cw, ch = src[1]
            tile = cams[cy + 4:cy + ch - 4, cx + 4:cx + cw - 4]
            zx0, zy0, zx1, zy1 = src[3] if len(src) > 3 and src[3] else (0.0, 0.0, 1.0, 0.9)  # zoom window; trims Discord name labels
            th, tw = tile.shape[:2]
            tile = tile[int(th * zy0):int(th * zy1), int(tw * zx0):int(tw * zx1)]
            paused = tile.std() < 6 and tile.mean() < 60   # Discord paused its previews (flat grey): hold the last good picture
            if paused:
                held = tracker.last.get(pid)
                if not held:
                    continue                  # nothing recent to hold: keep the board's own face
                tile = held[1]
            else:
                tracker.last[pid] = (T, tile.copy())
            img = cover(tile, bw, bh, src[2] if len(src) > 2 and src[2] else (0.5, 0.42))
        else:
            continue   # no camera for this podium: keep the board's own picture
        if A['state'] == 'buzzed' and A['moved']:
            img = rotate_np(np.ascontiguousarray(img), 2)
        img = img.astype(np.float32)
        fade = np.clip(np.linspace(-0.6, 0.62, bh), 0, 0.62)[:, None, None]   # soft dark fade for the city line
        img = img * (1 - fade)
        if A['dim'] < 0.8:   # out of this clue: dimmed like the board does
            img = img * 0.38 + NAVY * 0.62
        H, W = A['inner'].shape
        reg = board[A['Y0']:A['Y0'] + H, A['X0']:A['X0'] + W]
        out = reg.astype(np.float32)
        a = A['soft'][by0:by1, bx0:bx1, None]
        out[by0:by1, bx0:bx1] = out[by0:by1, bx0:bx1] * (1 - a) + img * a
        # city / time text in clean cream
        ca = A['city'][..., None] * (0.45 if A['dim'] < 0.8 else 1.0)
        out = out * (1 - ca) + CREAM * ca
        # tag pill: the board's own pill as a clean capsule with a soft shadow
        if A['pill']:
            y0, y1, x0, x1 = A['pill']
            pix, cap = A['pill_img']
            sh = ndimage.gaussian_filter(cap, 2.5)
            sy0 = min(y0 + 3, H)
            sy1 = min(y1 + 3, H)
            out[sy0:sy1, x0:x1] *= (1 - 0.45 * sh[:sy1 - sy0, :, None])
            out[y0:y1, x0:x1] = out[y0:y1, x0:x1] * (1 - cap[..., None]) + pix * cap[..., None]
        reg[:] = np.clip(out, 0, 255).astype(np.uint8)
    return board
