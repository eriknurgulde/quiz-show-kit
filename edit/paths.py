"""Where the recording and the work folder are. Read from edit/show-config.json ("paths"), relative to the repository root.

  "paths": {"recording": "recordings/episode.mp4", "work": "edit-work"}
Create your config by copying edit/show-config.example.json to edit/show-config.json (git-ignored)."""
import json, os

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..'))
CONFIG = os.environ.get('QS_EDIT_CONFIG') or os.path.join(HERE, 'show-config.json')


def config():
    if not os.path.exists(CONFIG):
        raise SystemExit(f'No config found at {CONFIG}. Copy edit/show-config.example.json to edit/show-config.json and edit it.')
    return json.load(open(CONFIG, encoding='utf-8'))


def _p(name, default):
    return os.path.normpath(os.path.join(ROOT, config().get('paths', {}).get(name, default)))


def recording():
    return _p('recording', 'recordings/episode.mp4')


def work():
    return _p('work', 'edit-work')
