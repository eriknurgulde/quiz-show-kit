"""Host cam in the final render: same look as the preview (edit/player/hostcam.js).
show-config.json: host = {src: [x,y,w,h] of the host tile in the Discord half, def: default spot},
hostcam = [{a, b, x, y, w, h}] parts in recording seconds and board pixels."""
import numpy as np
from PIL import Image, ImageDraw, ImageFont

FADE = 0.2
JOIN, GLIDE = 0.05, 0.3   # parts that touch play as one cam: no fade at the seam, a 0.3 s glide to the new spot
GOLD, MUTED, TAGBG = (249, 201, 56), (78, 66, 140), (30, 22, 70)
SRC_DEFAULT = [401, 423, 466, 263]
_deco = {}
LABEL = 'HOST'   # tag text; show-config.json -> hostLabel


def _font(px):
    for f in ('C:/Windows/Fonts/consolab.ttf', 'C:/Windows/Fonts/arialbd.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf',
              '/System/Library/Fonts/Menlo.ttc', 'DejaVuSansMono-Bold.ttf'):
        try:
            return ImageFont.truetype(f, px)
        except OSError:
            pass
    return ImageFont.load_default()


def _decoration(w, h):
    """(mask, overlay RGBA) for a box of w x h: rounded corners, border, host tag."""
    if (w, h) in _deco:
        return _deco[(w, h)]
    s = 3                                   # draw big, shrink: smooth edges
    r = max(6, round(w * 0.042)); sc = max(0.6, min(2.2, w / 288))
    mask = Image.new('L', (w * s, h * s), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, w * s - 1, h * s - 1), r * s, fill=255)
    ov = Image.new('RGBA', (w * s, h * s), (0, 0, 0, 0)); d = ImageDraw.Draw(ov)
    lw = max(2, round(2 * sc))
    d.rounded_rectangle((0, 0, w * s - 1, h * s - 1), r * s, outline=MUTED + (255,), width=lw * s)
    font = _font(round(15 * sc) * s)
    tw = d.textlength(LABEL, font=font)
    px, py, ph = 8 * sc * s, 8 * sc * s, 24 * sc * s
    d.rounded_rectangle((px, py, px + tw + 18 * sc * s, py + ph), ph / 2, fill=TAGBG + (255,))
    d.text((px + 9 * sc * s, py + ph / 2 + s), LABEL, font=font, fill=GOLD + (255,), anchor='lm')
    mask = np.asarray(mask.resize((w, h), Image.LANCZOS), np.float32) / 255
    ov = np.asarray(ov.resize((w, h), Image.LANCZOS), np.float32)
    _deco[(w, h)] = (mask, ov)
    return mask, ov


def draw(img, frame, cfg, T, cams=None):
    """img: (1080,1920,3) board after podiums; frame: the full 3840-wide frame. Returns img (maybe a copy)."""
    global LABEL
    LABEL = cfg.get('hostLabel', 'HOST')
    _deco.clear()
    parts = cfg.get('hostcam', [])
    part = next((p for p in parts if p['a'] <= T < p['b']), None)
    if not part:
        return img
    prev = next((q for q in parts if q is not part and abs(q['b'] - part['a']) < JOIN), None)
    nxt = next((q for q in parts if q is not part and abs(q['a'] - part['b']) < JOIN), None)
    alpha = max(0.0, min(1.0, 1.0 if prev else (T - part['a']) / FADE, 1.0 if nxt else (part['b'] - T) / FADE))
    if alpha <= 0:
        return img
    rect = [part[k] for k in 'xywh']
    g = (T - part['a']) / min(GLIDE, (part['b'] - part['a']) / 2)
    if prev and g < 1:
        e = 2 * g * g if g < 0.5 else 1 - (-2 * g + 2) ** 2 / 2   # ease in-out, same as the preview
        rect = [prev[k] + (v - prev[k]) * e for k, v in zip('xywh', rect)]
    x, y, w, h = (int(round(v)) for v in rect)
    x, y = max(0, min(1920 - w, x)), max(0, min(1080 - h, y))
    sx, sy, sw, sh = (cfg.get('host') or {}).get('src', SRC_DEFAULT)
    k = max(w / sw, h / sh); cw, ch = w / k, h / k          # cover-fit, same as the preview
    src = cams if cams is not None else frame[:, 1920:]      # cams: the held Discord picture during a freeze
    x0, y0 = sx + (sw - cw) / 2, sy + (sh - ch) / 2
    tile = Image.fromarray(np.ascontiguousarray(src[int(y0):int(y0 + ch + 1), int(x0):int(x0 + cw + 1)]))
    cam = np.asarray(tile.resize((w, h), Image.LANCZOS), np.float32)
    mask, ov = _decoration(w, h)
    oa = ov[..., 3:4] / 255
    pic = cam * (1 - oa) + ov[..., :3] * oa
    a = (mask * alpha)[..., None]
    if not img.flags.writeable:
        img = img.copy()
    reg = img[y:y + h, x:x + w].astype(np.float32)
    img[y:y + h, x:x + w] = np.clip(reg * (1 - a) + pic * a, 0, 255).astype(np.uint8)
    return img
