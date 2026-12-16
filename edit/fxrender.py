"""Preview effects (show-config.json -> fx, edit/player/fx.js) in the final render.

Everything is planned in whole frames (30 fps): the kept recording is split into pieces
  ('n', f0, f1)            normal frames f0..f1-1
  ('s', f0, f1, fx)        slow motion: (f1-f0)/rate output frames, audio rubberband tempo=rate pitch=pitch
  ('p', F, fx)             a pause (freeze / quiz): frame F held for dur-in seconds with an overlay
Video and audio are both built from this one list, so they always have the same length."""
import math, os, subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

FPS, SPF = 30, 1600          # 48000 / 30 samples per frame
FONT_DIRS = ['C:/Windows/Fonts/', '/usr/share/fonts/truetype/dejavu/', '/System/Library/Fonts/Supplemental/', '/Library/Fonts/']   # first one that has the font wins


def fr(t):
    return int(round(t * FPS))


def pause_frames(f):
    return fr(f['dur'] - (f.get('in') or 0))


def slow_frames(f0, f1, rate):
    return int(round((f1 - f0) / rate))


def plan(cfg, keep):
    """keep = [(start, end)] recording seconds -> list of stretches, each a list of pieces."""
    fx = cfg.get('fx', [])
    slows = [f for f in fx if f['type'] == 'slow']
    stops = [f for f in fx if f['type'] in ('freeze', 'quiz')]
    out = []
    for x, y in keep:
        X, Y = fr(x), fr(y)
        cuts = {X, Y}
        for s in slows:
            for t in (s['a'], s['b']):
                if X < fr(t) < Y:
                    cuts.add(fr(t))
        for p in stops:
            if X <= fr(p['t']) < Y:
                cuts.add(fr(p['t']))
        pts = sorted(cuts)
        pieces = []
        for a, b in zip(pts[:-1], pts[1:]):
            for p in stops:
                if fr(p['t']) == a:
                    pieces.append(('p', a, p))
            s = next((s for s in slows if fr(s['a']) <= a and b <= fr(s['b'])), None)
            pieces.append(('s', a, b, s) if s else ('n', a, b))
        out.append(pieces)
    return out


def nframes(pc):
    if pc[0] == 'n':
        return pc[2] - pc[1]
    if pc[0] == 's':
        return slow_frames(pc[1], pc[2], pc[3].get('rate') or 0.7)
    return pause_frames(pc[2])


def out_time(stretches, T):
    """Recording second -> output second (None if T is cut). A pause at t comes before frame t."""
    o = 0
    for pieces in stretches:
        for pc in pieces:
            if pc[0] in 'ns' and pc[1] <= T * FPS < pc[2]:
                k = T * FPS - pc[1]
                return (o + (k if pc[0] == 'n' else k / (pc[3].get('rate') or 0.7))) / FPS
            o += nframes(pc)
    return None


def bw_at(cfg, T):
    return any(f['type'] == 'bw' and f['a'] <= T < f['b'] for f in cfg.get('fx', []))


def grayscale(img):
    g = img.astype(np.float32) @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    g = np.clip((g - 128) * 1.1 + 128, 0, 255).astype(np.uint8)
    return np.repeat(g[:, :, None], 3, axis=2)


# ---------------------------------------------------------------- overlays (same look as fx.js)
_fc = {}


def font(px, w='900'):
    names = {'900': ['seguibl.ttf', 'Arial Black.ttf', 'DejaVuSans-Bold.ttf'], '800': ['segoeuib.ttf', 'Arial Bold.ttf', 'DejaVuSans-Bold.ttf'],
             '700': ['segoeuib.ttf', 'Arial Bold.ttf', 'DejaVuSans-Bold.ttf']}[w]
    k = (w, px)
    if k not in _fc:
        for d in FONT_DIRS:
            for n in names:
                try:
                    _fc[k] = ImageFont.truetype(d + n, px)
                    return _fc[k]
                except OSError:
                    pass
        _fc[k] = ImageFont.load_default()
    return _fc[k]


S = 2  # supersampling


def ease(x):
    x = max(0.0, min(1.0, x)); return 1 - (1 - x) ** 3


def pop(x):
    x = max(0.0, min(1.0, x))
    return ease(x / 0.7) * 1.08 if x < 0.7 else 1.08 - 0.08 * ease((x - 0.7) / 0.3)


def _layer():
    return Image.new('RGBA', (1920 * S, 1080 * S), (0, 0, 0, 0))


def _comp(base, layer, alpha=1.0):
    layer = layer.resize((1920, 1080), Image.LANCZOS)
    if alpha < 1:
        a = layer.getchannel('A').point(lambda v: int(v * alpha)); layer.putalpha(a)
    base.alpha_composite(layer)


def _scaled(draw_fn, cx, cy, s):
    """Draw with draw_fn(d) on a layer and scale it by s around (cx, cy) (board px)."""
    L = _layer(); draw_fn(ImageDraw.Draw(L))
    if abs(s - 1) < 1e-3:
        return L
    W, H = L.size
    nw, nh = max(1, int(W * s)), max(1, int(H * s))
    small = L.resize((nw, nh), Image.LANCZOS)
    out = _layer(); out.paste(small, (int(cx * S - cx * S * s), int(cy * S - cy * S * s)), small)
    return out


def _text(d, xy, s, fnt, fill, anchor='mm', stroke=0, sfill=None):
    d.text((xy[0] * S, xy[1] * S), s, font=fnt, fill=fill, anchor=anchor, stroke_width=stroke * S, stroke_fill=sfill)


def draw_arrow(base, f, el, rect):
    tx, ty0 = rect[0] + rect[2] / 2, rect[1] - 14
    ty = ty0 + math.sin(el * 6) * 6
    sx, sy = tx - 260, ty - 300
    p = pop(el / 0.35)
    cx_, cy_ = sx + 40, ty - 60

    def quad(n=40):
        return [((1 - u) ** 2 * sx + 2 * (1 - u) * u * cx_ + u * u * tx, (1 - u) ** 2 * sy + 2 * (1 - u) * u * cy_ + u * u * ty) for u in (i / n for i in range(n + 1))]
    a = math.atan2(ty - cy_, tx - cx_)
    head = [(tx, ty), (tx - 48 * math.cos(a - 0.45), ty - 48 * math.sin(a - 0.45)), (tx - 48 * math.cos(a + 0.45), ty - 48 * math.sin(a + 0.45))]
    sc = lambda pts: [(x * S, y * S) for x, y in pts]

    def strokeline(d, pts, w, col):
        d.line(sc(pts), fill=col, width=int(w * S), joint='curve')
        for x, y in (pts[0], pts[-1]):
            r = w * S / 2; d.ellipse((x * S - r, y * S - r, x * S + r, y * S + r), fill=col)

    def dr(d):
        strokeline(d, quad(), 26, (0, 0, 0, 255))
        strokeline(d, head + [head[0]], 12, (0, 0, 0, 255)); d.polygon(sc(head), fill=(0, 0, 0, 255))
        strokeline(d, quad(), 14, (255, 255, 255, 255)); d.polygon(sc(head), fill=(255, 255, 255, 255))
        # yellow sticker label (drawn unrotated on its own layer, then rotated in)
    L = _scaled(dr, tx, ty, p)
    fnt = font(58 * S)
    txt = f['arrow']['text']
    tw = fnt.getlength(txt) / S
    sw, sh = int((tw + 60 + 20) * S), int((92 + 20) * S)
    st = Image.new('RGBA', (sw, sh), (0, 0, 0, 0)); d = ImageDraw.Draw(st)
    ox, oy = 10 * S, 10 * S
    d.rounded_rectangle((ox, oy, ox + (tw + 60) * S, oy + 92 * S), radius=18 * S, fill=(0, 0, 0, 255))
    d.rounded_rectangle((ox + 6 * S, oy + 6 * S, ox + (tw + 54) * S, oy + 86 * S), radius=14 * S, fill=(255, 225, 77, 255))
    d.text((sw / 2, sh / 2 + 3 * S), txt, font=fnt, fill=(17, 17, 17, 255), anchor='mm')
    st = st.rotate(math.degrees(0.06), resample=Image.BICUBIC, expand=True)
    # sticker centre (sx, sy-56), scaled by p around the arrow tip like in the preview
    scx, scy = tx + (sx - tx) * p, ty + (sy - 56 - ty) * p
    if abs(p - 1) > 1e-3:
        st = st.resize((max(1, int(st.width * p)), max(1, int(st.height * p))), Image.LANCZOS)
    L.alpha_composite(st, (int(scx * S - st.width / 2), int(scy * S - st.height / 2)))
    _comp(base, L, min(1.0, el / 0.15))


QUIZ = [((226, 27, 60), 'tri'), ((19, 104, 206), 'dia'), ((216, 158, 0), 'cir'), ((38, 137, 12), 'sq')]


def draw_quiz(base, f, el):
    a = min(ease(el / 0.3), ease((f['dur'] - el) / 0.25) if f['dur'] - el < 0.25 else 1)
    if a <= 0:
        return
    L = _layer(); d = ImageDraw.Draw(L)
    d.rectangle((0, 0, 1920 * S, 1080 * S), fill=(46, 16, 101, 247))
    # question box with a soft shadow
    sh = Image.new('RGBA', L.size, (0, 0, 0, 0)); ImageDraw.Draw(sh).rounded_rectangle((160 * S, 66 * S, 1760 * S, 216 * S), radius=18 * S, fill=(0, 0, 0, 90))
    L.alpha_composite(sh.filter(ImageFilter.GaussianBlur(14 * S)))
    d = ImageDraw.Draw(L)
    d.rounded_rectangle((160 * S, 60 * S, 1760 * S, 210 * S), radius=18 * S, fill=(255, 255, 255, 255))
    _text(d, (960, 137), f['q'], font(64 * S, '800'), (34, 34, 34, 255))
    cd = f.get('cd') or f['dur'] - 1
    left = max(0, math.ceil(cd - el - 1e-9))
    d.ellipse(((260 - 105) * S, (420 - 105) * S, (260 + 105) * S, (420 + 105) * S), fill=(134, 76, 191, 255))
    _text(d, (260, 428), str(left), font(110 * S), (255, 255, 255, 255))
    _text(d, (260, 560), 'seconds' if left else 'time!', font(30 * S, '700'), (255, 255, 255, 255))
    rev = f.get('answer') is not None and el >= cd
    rv = ease((el - cd) / 0.35) if rev else 0
    W, H, G = 840, 170, 20
    x0, y0 = 960 - W - G / 2, 640
    for i, o in enumerate(f['opts']):
        col, kind = QUIZ[i]
        x, y = x0 + (i % 2) * (W + G), y0 + (i // 2) * (H + G)
        right = rev and i == f['answer']
        s = pop((el - 0.15 - i * 0.08) / 0.35) * ((1 + 0.06 * rv) if right else 1)
        if s <= 0:
            continue
        alpha = (1 - 0.75 * rv) if (rev and not right) else 1

        def dr(d, x=x, y=y, col=col, kind=kind, o=o, right=right):
            d.rounded_rectangle((x * S, (y + 6) * S, (x + W) * S, (y + 6 + H) * S), radius=10 * S, fill=(0, 0, 0, 64))
            d.rounded_rectangle((x * S, y * S, (x + W) * S, (y + H) * S), radius=10 * S, fill=col + (255,))
            cx, cy, r = x + 70, y + H / 2, 34
            wh = (255, 255, 255, 255)
            if kind == 'tri': d.polygon([(cx * S, (cy - r) * S), ((cx + r) * S, (cy + r * .8) * S), ((cx - r) * S, (cy + r * .8) * S)], fill=wh)
            if kind == 'dia': d.polygon([(cx * S, (cy - r) * S), ((cx + r) * S, cy * S), (cx * S, (cy + r) * S), ((cx - r) * S, cy * S)], fill=wh)
            if kind == 'cir': d.ellipse(((cx - r * .9) * S, (cy - r * .9) * S, (cx + r * .9) * S, (cy + r * .9) * S), fill=wh)
            if kind == 'sq': d.rectangle(((cx - r * .8) * S, (cy - r * .8) * S, (cx + r * .8) * S, (cy + r * .8) * S), fill=wh)
            _text(d, (x + 140, y + H / 2 + 2), o, font(52 * S, '800'), wh, anchor='lm')
            if right and rv > 0:
                ring = (255, 255, 255, int(255 * rv))
                d.rounded_rectangle(((x - 6) * S, (y - 6) * S, (x + W + 6) * S, (y + H + 6) * S), radius=14 * S, outline=ring, width=8 * S)
                d.line([((x + W - 120) * S, (y + H / 2) * S), ((x + W - 85) * S, (y + H / 2 + 35) * S), ((x + W - 30) * S, (y + H / 2 - 40) * S)], fill=ring, width=16 * S, joint='curve')
        T = _scaled(dr, x + W / 2, y + H / 2, s)
        if alpha < 1:
            T.putalpha(T.getchannel('A').point(lambda v: int(v * alpha)))
        L.alpha_composite(T)
    _comp(base, L, a)


def pause_frame(img, f, el, rect=None):
    """img: held RGB frame (numpy) -> overlay at animation second el."""
    base = Image.fromarray(img).convert('RGBA')
    if f['type'] == 'quiz':
        draw_quiz(base, f, el)
    elif f.get('arrow') and rect:
        draw_arrow(base, f, el, rect)
    return np.asarray(base.convert('RGB'))


# ---------------------------------------------------------------- audio
def final_audio(cfg, stretches, beds, root, out):
    """beds[i] = voices+game wav of stretch i (normal speed). Builds the output-time mix + sfx + loudness."""
    ain, ch, cat = [], [], []
    for i, b in enumerate(beds):
        ain += ['-i', b]
    n = 0
    for i, pieces in enumerate(stretches):
        F0 = pieces[0][1]
        for pc in pieces:
            N = nframes(pc) * SPF
            if pc[0] == 'p':
                ch.append(f'anullsrc=r=48000:cl=stereo,atrim=end_sample={N}[q{n}]')
            else:
                a, b = (pc[1] - F0) * SPF, (pc[2] - F0) * SPF
                c = f'[{i}:a]atrim=start_sample={a}:end_sample={b},asetpts=PTS-STARTPTS'
                if pc[0] == 's':
                    s = pc[3]
                    c += f",rubberband=tempo={s.get('rate') or 0.7}:pitch={s.get('pitch') or 0.5}"
                c += f',apad,atrim=end_sample={N}'
                ch.append(c + f'[q{n}]')
            cat.append(f'[q{n}]'); n += 1
    # each input stream can feed only one filter: split stretch beds used by several pieces
    uses = {}
    for c in ch:
        if c.startswith('['):
            k = c[1:c.index(']')]; uses[k] = uses.get(k, 0) + 1
    fixed, seen = [], {}
    for c in ch:
        if c.startswith('['):
            k = c[1:c.index(']')]
            if uses[k] > 1:
                j = seen.get(k, 0); seen[k] = j + 1
                c = f'[b{k.split(":")[0]}_{j}]' + c[c.index(']') + 1:]
        fixed.append(c)
    splits = [f'[{k}]asplit={u}' + ''.join(f'[b{k.split(":")[0]}_{j}]' for j in range(u)) for k, u in uses.items() if u > 1]
    ch = splits + fixed
    ch.append(''.join(cat) + f'concat=n={n}:v=0:a=1[bed]')
    labels = ['[bed]']
    k = len(beds)
    game_db = cfg['game'][1]
    total = sum(nframes(pc) for p in stretches for pc in p) / FPS

    def add(path, at, db, skip=0.0, cut=None):
        nonlocal k
        ain.extend(['-ss', f'{skip:.3f}', '-i', path])
        d = int(round(at * 1000))
        c = f'[{k}:a]aresample=48000,aformat=channel_layouts=stereo'
        if cut is not None:
            c += f',atrim=0:{cut:.3f}'
        c += f',volume={db}dB,adelay={d}|{d}[s{k}]'
        ch.append(c); labels.append(f'[s{k}]'); k += 1
    sfxdir = os.path.join(root, 'media', 'sfx')
    stops = [f for f in cfg.get('fx', []) if f['type'] in ('freeze', 'quiz')]
    for x in cfg.get('sfx', []):
        path = os.path.join(sfxdir, x['f'])
        if x.get('p') is not None:      # placed inside a pause
            f = next((f for f in stops if abs(f['t'] - x['t']) < 0.01), None)
            o = out_time(stretches, fr(f['t']) / FPS) if f else None
            if o is not None:
                add(path, o - pause_frames(f) / FPS + x['p'] - (f.get('in') or 0), game_db + x.get('db', 0))
            continue
        o = out_time(stretches, x['t'])
        if o is not None:
            add(path, max(0.0, o), game_db + x.get('db', 0))
            continue
        # sound in a cut: play its tail from the next kept moment (like the old per-stretch mix)
        nxt = min((pc[1] for p in stretches for pc in p if pc[0] in 'ns' and pc[1] / FPS > x['t']), default=None)
        if nxt is not None and nxt / FPS - x['t'] < 20:
            add(path, out_time(stretches, nxt / FPS), game_db + x.get('db', 0), skip=nxt / FPS - x['t'])
    # quiz sounds: ticking from the start of the pause to the end of the countdown, then the chime
    o = 0
    for p in stretches:
        for pc in p:
            if pc[0] == 'p' and pc[2]['type'] == 'quiz':
                f = pc[2]; st = f.get('in') or 0; cd = f.get('cd') or f['dur'] - 1
                if f.get('sfx') and st < cd:
                    add(os.path.join(sfxdir, f['sfx']), o / FPS, game_db + f.get('sfxdb', -4), skip=st, cut=cd - st)
                if f.get('answer') is not None:
                    add(os.path.join(sfxdir, f.get('revealSfx') or 'correct.mp3'), o / FPS + max(0, cd - st), game_db - 2)
            o += nframes(pc)
    fc = ';'.join(ch) + f';{"".join(labels)}amix=inputs={len(labels)}:normalize=0:duration=first,alimiter=limit=0.9,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000,atrim=end_sample={int(round(total * 48000))}[a]'
    fcf = out + '.filter.txt'
    open(fcf, 'w', encoding='utf-8').write(fc)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *ain, '-/filter_complex', fcf, '-map', '[a]',
                    '-c:a', 'pcm_s16le', '-ar', '48000', out], check=True)
