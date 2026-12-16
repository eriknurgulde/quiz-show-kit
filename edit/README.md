# Post-production pipeline (advanced, optional)

> **You do not need any of this to host a game.** This folder is for people who record their game night and want to publish an edited episode. It is a working pipeline, not a polished product: expect to read the Python, tweak numbers, and wait for renders. It needs Python 3.9+, ffmpeg on the PATH, and `pip install numpy scipy pillow opencv-python`.

It is built around one particular OBS recording: **the game board on the left half and the video call (everyone's camera tiles) on the right half of a 3840x1080 frame**, plus (ideally) one audio file per person. From that it produces a 1920x1080 episode in which

- each player's camera sits in their podium on the board (the board's own state borders, tag pills and city/time line are kept and redrawn cleanly on top),
- voices are mixed from the per-person tracks, with cuts, mutes and per-part volume,
- a host cam can be placed anywhere, and effects (slow motion, freeze with quiz overlay, black and white, sound effects, notes) are baked in.

## Steps

1. Record with the setup in [docs/RECORDING.md](../docs/RECORDING.md). Optionally split the recording with `split-recording.bat`.
2. `cp edit/show-config.example.json edit/show-config.json` and fill in the recording path, the player ids and where each camera tile is (`python edit/survey.py REC.mp4 edit-work/survey.jsonl` lists the tile rectangles it finds).
3. Scan the board: `python edit/podtrack.py edit-work/podtrack.json` (once per recording; takes a while).
4. Prepare the voice lanes: `python edit/voices.py` (loudness lanes and one small audio file per voice for the preview).
5. Edit in the live preview: `python edit/preview_server.py` and open http://localhost:8765 (or run `preview.bat`). The browser plays the recording natively and draws the podiums on top. Select a part on the timeline, then `X` cut, `M` mute, `V` volume, `L` slow-mo, `H` host cam, `N` note. Everything saves to `edit/show-config.json` as you go; `Ctrl+S` also keeps a timestamped backup in `<work>/backups/`.
6. Render: `python edit/render.py edit/show-config.json 0 <END_SECONDS> out.mp4 --jobs 8`. It renders in parallel chunks (CPU x264 by default), applies cuts, mutes, effects and the audio mix, and holds the last frame if the recording ends early. `--resume` keeps finished parts after a crash.

## Files

| File | Purpose |
|---|---|
| `paths.py` | reads `paths.recording` / `paths.work` from the config |
| `survey.py`, `track.py` | find and sample the camera tiles in the call half |
| `podtrack.py` | scans the board for podium count, per-player state (idle / queue / buzzed / correct / wrong) and tag pills |
| `compose.py` | puts a camera into a podium box and redraws the pill and text |
| `voices.py` | loudness lanes and per-voice previews |
| `hostcam.py`, `fxrender.py` | host cam and baked effects for the final render (same look as the preview JS) |
| `preview_server.py`, `player/` | the live preview (no dependencies beyond Python) |
| `render.py` | the final render |

## Honest limitations

- The board scan (`compose.py`) knows the layout of this project's board at 1920x1080 (podium geometry near the bottom of the screen). If you change the design a lot, the constants at the top of `compose.py` need adjusting.
- Camera tile positions are manual: they come from your video-call layout.
- Hardware decoding flags (`-hwaccel cuda`) are used where available; remove them if your ffmpeg has no CUDA.
- Character sprites (animated stand-ins for people without a camera) are not part of this kit.
- Fonts for the baked overlays are looked up in common Windows/macOS/Linux folders and fall back to a default font.
