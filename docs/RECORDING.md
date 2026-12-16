# Recording the show (OBS)

Recording is optional, but a recorded night can become an edited episode (see [../edit/README.md](../edit/README.md)).

## Suggested OBS setup

One wide **3840x1080** canvas recorded as a single video: the board on the **left half** and the video call's camera grid on the **right half**. Afterwards `split-recording.bat` cuts the newest recording into `... BOARD.mp4` and `... CAMS.mp4` (1920x1080 each, in sync, all audio tracks kept) so you can cut between the board and faces.

- Scene sources: a window or browser capture of the board (left), a window capture of the call app (right), your microphone, the call's audio, and the board's sound.
- Record to MKV (a crash does not destroy the file) and let OBS remux to MP4 on stop. Expect 5 to 10 GB per hour.
- Use several audio tracks:

| Audio track | What is on it |
|---|---|
| 1 Mix | everything, for a quick watch |
| 2 Host mic | your microphone |
| 3 Call | the other players' voices |
| 4 Game sound | board music and effects |

- Per-person audio is far better for editing. If your call app has a recording bot or setting that records each person to a separate track, use it, and ask everyone's consent first.

## On the night, in this order

1. Start the server, then open the board in its own window (`board.bat`: the window keeps running and animating behind the call app) and press F11. Share that window with sound on. Use headphones so game sound and friends do not echo into your microphone.
2. Start the call with everyone's camera on. Keep the call window open and not minimized; it can sit behind the board.
3. Open OBS. In the audio mixer the call, microphone and board meters should move.
4. Start the per-person recording (if you use one), then **Start Recording** in OBS.
5. After the final: Stop Recording in OBS, then stop the per-person recording.

## Tips and problems

- Cameras black in OBS: the call app was minimized or opened after OBS. Restore it; if still black, re-select the window in the source properties.
- No game sound in OBS: right-click the board source and Refresh. If you capture the board in an OBS Browser Source (1920x1080) the audio plays inside OBS.
- Friends say you are quiet: check the operating system's microphone level and the call app's input volume. Players can also raise your volume per user.
- Keep the call app's view stable during the show. Layout changes (someone joining, chat opening) move the tiles, and the edit pipeline needs to know where each camera is at each time.
- Audio: balance voices and game sound to about -16 LUFS so the music never drowns people.
- Never use the real show's theme music in an episode you publish: video platforms claim it and your episode gets muted. Use music you are allowed to use (see `media/README.md`).
- Bring-your-own clips (songs, memes) played live will get claimed when published; cut them in the edit.
