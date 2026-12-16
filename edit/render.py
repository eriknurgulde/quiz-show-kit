"""Render the board with cams in the podiums + the clean audio mix.

python edit/render.py CONFIG.json START END OUT.mp4 [--jobs N]
Splits START..END into N chunks rendered in parallel (each with a few seconds of
warm-up so state animations continue across chunk joins), mixes the audio once,
then joins everything into OUT.mp4."""
import json, subprocess, sys, os, time, math, argparse
from concurrent.futures import ProcessPoolExecutor, as_completed
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fxrender

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..')
import paths
SRC = paths.recording()   # show-config.json -> paths.recording
FPS, IW, IH = 30, 3840, 1080
WARM = 4.0


def podium_count(cfg, T):
    """Podiums on screen at T: show-config.json -> podiumCountAt [[from_seconds, count], ...]; default = most players."""
    n = max(int(k) for k in cfg['players'])
    for t, c in cfg.get('podiumCountAt', []):
        if t <= T:
            n = c
    return n


def segment(cfg, T):
    for s in cfg['segments']:
        if s['from'] <= T < s['to']:
            return s
    return None


def frames(cfg_path, start, end):
    """Composited board frames for recording seconds start..end: yields (T, image)."""
    sys.path.insert(0, HERE)
    from compose import composite, Tracker
    import hostcam, fxrender
    cfg = json.load(open(cfg_path, encoding='utf-8'))
    players = {int(k): v for k, v in cfg['players'].items()}
    import compose
    compose.FREEZES = cfg.get('freezes', [])
    w0 = max(0.0, start - WARM)
    dec = subprocess.Popen(['ffmpeg', '-v', 'error', '-ss', f'{w0:.3f}', '-t', f'{end - w0:.3f}', '-i', SRC,
                            '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], stdout=subprocess.PIPE, bufsize=IW * IH * 3 * 2)
    tracker, n, FB = Tracker(), 0, IW * IH * 3
    skip = int(round((start - w0) * FPS))
    total = int(round((end - start) * FPS))
    written = 0
    try:
        while written < total:
            buf = dec.stdout.read(FB)
            if len(buf) < FB:
                break
            frame = np.frombuffer(buf, np.uint8).reshape(IH, IW, 3)
            T = w0 + n / FPS
            seg = segment(cfg, T)
            img = composite(frame, players, seg['sources'], T, tracker, n) if seg else frame[:, :1920]
            img = hostcam.draw(img, frame, cfg, T, tracker.frozen)
            if n >= skip:
                if fxrender.bw_at(cfg, T):
                    img = fxrender.grayscale(img)
                yield T, img
                written += 1
            n += 1
    finally:
        dec.kill()


def render_chunk(cfg_path, job, out):
    """job = a piece from fxrender.plan(), normal pieces possibly split: ('n'|'s', f0, f1[, fx]) or ('p', F, fx)."""
    sys.path.insert(0, HERE)
    import fxrender, compose
    cfg = json.load(open(cfg_path, encoding='utf-8'))
    enc = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '1920x1080',
                            '-r', str(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17',
                            '-pix_fmt', 'yuv420p', '-threads', '2', out], stdin=subprocess.PIPE)
    written = 0

    def put(img):
        nonlocal written
        enc.stdin.write(np.ascontiguousarray(img).tobytes()); written += 1
    kind = job[0]
    if kind == 'n':
        img = None
        for T, img in frames(cfg_path, job[1] / FPS, job[2] / FPS):
            put(img)
        while img is not None and 0 < job[2] - job[1] - written <= 3:   # recording ends a frame early: hold the last frame
            put(img)
    elif kind == 's':
        rate = job[3].get('rate') or 0.7
        for i, (T, img) in enumerate(frames(cfg_path, job[1] / FPS, job[2] / FPS)):
            for _ in range(int(round((i + 1) / rate)) - int(round(i / rate))):
                put(img)
    else:
        F, f = job[1], job[2]
        held = next(iter(frames(cfg_path, F / FPS, (F + 1) / FPS)))[1]
        rect = None
        if f.get('arrow'):
            n = podium_count(cfg, F / FPS)
            order = cfg['players'][str(n)]
            if f['arrow']['to'] in order:
                rect = compose.face_rects(n)[order.index(f['arrow']['to'])]
        st = f.get('in') or 0
        for j in range(fxrender.pause_frames(f)):
            put(fxrender.pause_frame(held, f, st + j / FPS, rect))
    enc.stdin.close()
    enc.wait()
    return out, written


def audio(cfg, start, end, out):
    dur = end - start
    ain, chains, labels = [], [], []

    def edits(path):   # whole-lane dB, dB on parts, mutes (all from the preview timeline)
        f = f",volume={cfg.get('lane_db', {}).get(path, 0)}dB"
        f += ''.join(f",volume={d}dB:enable='between(t,{a - start:.2f},{b - start:.2f})'" for a, b, d in cfg.get('vol', {}).get(path, []) if b > start and a < end)
        f += ''.join(f",volume=0:enable='between(t,{a - start:.2f},{b - start:.2f})'" for a, b in cfg.get('mutes', {}).get(path, []) if b > start and a < end)
        return f
    for i, (path, gain) in enumerate(cfg['voices'].items()):
        ain += ['-ss', str(start), '-t', str(dur), '-i', os.path.join(ROOT, path)]
        chains.append(f'[{i}:a]highpass=f=80,dynaudnorm=f=250:g=15:m=12,volume={gain}dB{edits(path)}[v{i}]')
        labels.append(f'[v{i}]')
    gi = len(cfg['voices'])
    ain += ['-ss', str(start), '-t', str(dur), '-i', os.path.join(ROOT, cfg['game'][0])]
    chains.append(f'[{gi}:a]volume={cfg["game"][1]}dB{edits(cfg["game"][0])}[g]')
    labels.append('[g]')
    fc = ';'.join(chains) + f';{"".join(labels)}amix=inputs={len(labels)}:normalize=0:duration=first,aformat=channel_layouts=stereo,aresample=48000,apad,atrim=end_sample={int(round(dur * 48000))}[a]'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *ain, '-filter_complex', fc, '-map', '[a]',
                    '-c:a', 'pcm_f32le', '-ar', '48000', out], check=True)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('config'); ap.add_argument('start', type=float); ap.add_argument('end', type=float); ap.add_argument('out')
    ap.add_argument('--jobs', type=int, default=max(1, (os.cpu_count() or 4) // 2))
    ap.add_argument('--resume', action='store_true', help='keep parts already rendered with the right frame count')
    a = ap.parse_args()
    cfg = json.load(open(a.config, encoding='utf-8'))
    work = os.path.splitext(a.out)[0] + '.parts'
    os.makedirs(work, exist_ok=True)
    t0 = time.time()
    # keep everything in START..END except the cuts made in the preview timeline
    keep, cur = [], a.start
    for c0, c1 in sorted(cfg.get('cuts', [])):
        if c1 <= cur or c0 >= a.end:
            continue
        if c0 > cur:
            keep.append((cur, min(c0, a.end)))
        cur = max(cur, c1)
    if cur < a.end:
        keep.append((cur, a.end))
    keep = [(round(x * FPS) / FPS, round(y * FPS) / FPS) for x, y in keep if y - x >= 1 / FPS]
    stretches = fxrender.plan(cfg, keep)
    total = sum(fxrender.nframes(pc) for p in stretches for pc in p)
    # jobs: normal pieces split into about --jobs chunks, slow parts and pauses on their own
    per = max(20 * FPS, total / max(1, a.jobs))
    jobs = []
    for p in stretches:
        for pc in p:
            if pc[0] == 'n':
                k = max(1, math.ceil((pc[2] - pc[1]) / per))
                e = [pc[1] + round(i * (pc[2] - pc[1]) / k) for i in range(k)] + [pc[2]]
                jobs += [('n', x, y) for x, y in zip(e[:-1], e[1:]) if y > x]
            else:
                jobs.append(pc)
    parts = [os.path.join(work, f'part{i:03d}.mp4') for i in range(len(jobs))]
    beds = [os.path.join(work, f'bed{i:03d}.wav') for i in range(len(keep))]
    print(f'{len(keep)} kept stretch(es), {total / FPS:.0f}s out, {len(jobs)} jobs', flush=True)
    bad = []
    with ProcessPoolExecutor(max_workers=min(len(jobs), a.jobs) + 1) as ex:
        fa = [ex.submit(audio, cfg, x, y, beds[i]) for i, (x, y) in enumerate(keep)]
        def have(i):   # --resume: a finished part with the right number of frames
            if not (a.resume and os.path.exists(parts[i])):
                return False
            r = subprocess.run(['ffprobe', '-v', 'error', '-count_packets', '-select_streams', 'v:0', '-show_entries',
                                'stream=nb_read_packets', '-of', 'csv=p=0', parts[i]], capture_output=True, text=True).stdout.strip()
            want = fxrender.nframes(jobs[i]) if jobs[i][0] != 'n' else jobs[i][2] - jobs[i][1]
            return r.isdigit() and int(r) == want
        kept = [i for i in range(len(jobs)) if have(i)]
        if kept:
            print(f'resume: keeping {len(kept)} finished parts', flush=True)
        fs = {ex.submit(render_chunk, a.config, j, parts[i]): i for i, j in enumerate(jobs) if i not in kept}
        for f in as_completed(fs):
            p, w = f.result(); i = fs[f]
            want = fxrender.nframes(jobs[i]) if jobs[i][0] != 'n' else jobs[i][2] - jobs[i][1]
            if w != want:
                bad.append((i, jobs[i][:2], w, want))
            print(f'job {i} {jobs[i][0]} done ({w}/{want} frames)  {time.time() - t0:.0f}s', flush=True)
        for f in fa:
            f.result()
    if bad:
        sys.exit(f'frame count mismatch: {bad}')
    aud = os.path.join(work, 'audio.wav')
    fxrender.final_audio(cfg, stretches, beds, ROOT, aud)
    lst = os.path.join(work, 'list.txt')
    open(lst, 'w').write(''.join(f"file '{os.path.basename(p)}'\n" for p in parts))
    vid = os.path.join(work, 'video.mp4')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-c', 'copy', vid], check=True)
    probe = lambda f, s: float(subprocess.run(['ffprobe', '-v', 'error', '-select_streams', s, '-show_entries', 'format=duration',
                                               '-of', 'csv=p=0', f], capture_output=True, text=True).stdout.strip())
    vd, ad = probe(vid, 'v:0'), probe(aud, 'a:0')
    print(f'video {vd:.3f}s  audio {ad:.3f}s  planned {total / FPS:.3f}s', flush=True)
    if abs(vd - ad) > 1.5 / FPS or abs(vd - total / FPS) > 1.5 / FPS:
        sys.exit('video / audio length mismatch')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', vid, '-i', aud,
                    '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', a.out], check=True)
    print('done', a.out, f'{time.time() - t0:.0f}s')
