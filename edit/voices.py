"""Prepare the voice lanes for the preview timeline.

python edit/voices.py
For every voice track in show-config.json (+ game sound): a loudness envelope (10 values a
second, 0-255) -> edit-work/voices.json, and a small mono m4a per lane -> edit-work/voices/<i>.m4a
so the preview can play / mute each voice on its own."""
import json, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..')
sys.path.insert(0, HERE)
import paths
WORK = paths.work()
cfg = paths.config()
# Display names for the timeline lanes: show-config.json -> voiceNames {file name without extension: label}
NAMES = cfg.get('voiceNames', {})
lanes = list(cfg['voices'].keys()) + [cfg['game'][0]]
os.makedirs(os.path.join(WORK, 'voices'), exist_ok=True)
RATE = 10


def env(path):
    """RMS per 1/RATE s from an 8 kHz mono decode."""
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(ROOT, path), '-ac', '1', '-ar', '8000',
                          '-f', 's16le', '-'], capture_output=True).stdout
    a = np.frombuffer(raw, np.int16).astype(np.float32) / 32768
    n = len(a) // 800
    rms = np.sqrt((a[:n * 800].reshape(n, 800) ** 2).mean(1))
    db = 20 * np.log10(rms + 1e-5)
    return np.clip((db + 60) / 60 * 255, 0, 255).astype(np.uint8)


def m4a(i, path):
    out = os.path.join(WORK, 'voices', f'{i}.m4a')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', os.path.join(ROOT, path), '-ac', '1', '-c:a', 'aac', '-b:a', '64k',
                    '-movflags', '+faststart', out], check=True)


with ThreadPoolExecutor(4) as ex:
    envs = list(ex.map(env, lanes))
    list(ex.map(lambda ip: m4a(*ip), enumerate(lanes)))
data = {'rate': RATE, 'lanes': [{'path': p, 'name': NAMES.get(os.path.splitext(os.path.basename(p))[0], p),
                                 'env': e.tobytes().hex()} for p, e in zip(lanes, envs)]}
json.dump(data, open(os.path.join(WORK, 'voices.json'), 'w', encoding='utf-8'), ensure_ascii=False)
print('done', [len(e) for e in envs])
