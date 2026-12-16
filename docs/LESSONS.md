# Lessons learned

Practical findings from building and running a game like this with friends on different continents. Most of them are already built into the kit; they are written down so you know why things work the way they do, and what to watch out for if you change them.

## Fair buzzing

- **Rank buzzes by each player's own reaction time, not by arrival time at the server.** Each phone starts its own reveal clock when the clue arrives and reports how long after that zero the player tapped. Network lag shifts every zero equally, so it cancels out. Someone on a VPN on the other side of the world competes on equal terms.
- Collect buzzes for a short window (`buzzWindowMs`, 500 ms) before declaring a winner, so a slightly slower connection does not lose to a faster one by luck. Later buzzers still join the visible buzz order with the gap in milliseconds.
- **Text clues freeze at the furthest word any screen has shown**, not at the word the winner saw. Otherwise the board un-reveals words that other players already read, which looks broken.
- Wrong answer: the next person in the buzz queue answers immediately; with nobody queued, the reveal continues so others can steal.
- Answers are spoken on the call. Typing on phones is only for wagers and the final, which keeps the pace up.

## Robustness

- **Persist state after every change** (scores, played tiles, who picks), and reload it on start. A crash or a closed window should cost nothing.
- **Never resume in the middle of a clue** after a restart: put the game back on the board with the clue unplayed. Resuming a half-typed clue with stale clocks is a mess.
- Save the settings together with a signature of the configuration; if you edit the show config between runs, the file's values should win over old saved ones (a changed words-per-second was ignored once because the saved value overrode it).
- Link keys (tokens) belong in a git-ignored file, generated on first run. Never serve the game folder wholesale: serve only its `media` subfolder, so the tokens file is not downloadable.
- **Phones:** keep the screen awake (Wake Lock API), ping the server regularly so the host sees who is connected and with what latency, and reconnect the event stream automatically. Show a clear "no connection" screen with what to check.
- Open links in the lobby join the game; late joiners mid-game should be allowed (and removable by the host). The board must scale to however many people join.
- Layout bugs only show up with real content. Long answers, big pictures and long category names clipped or overlapped on the TV; the QA page that plays every clue in every state on a copy of the game and measures overflow found many of them. Run it after every content change.
- Pictures shrink to fit the card; give titles enough line height (letters were clipped on two-line big text).

## Audio

- **Serve audio with byte ranges** (HTTP 206) and wait for metadata before seeking, or seeking into a track restarts it from zero (this broke the second half of the intro music).
- **Serve mp3 with no-cache**, so replaced sound files show up without a hard refresh while you tune them.
- Browsers refuse autoplay until the page was clicked once. The board shows a "click to enable sound" prompt; the launcher passes a flag to skip it. Do both.
- Result sounds (correct, wrong, time's up) must always play to the end even if the screen changes; let other sounds fade out instead of cutting.
- Trim dead air from applause and cheer files; fade tails.
- **Match loudness across all files** (about -16 LUFS). One loud effect ruins a night.
- **Make every sound optional.** The game must never error or hang because a file is missing: the intro still advances on timers without music, buttons for absent files are greyed out.
- A `/sounds` check page that plays each slot and lets people mark "bad" ones saves a lot of back and forth.
- **Never use the real show's theme or its thinking music.** For published episodes it gets your video claimed or muted. Use licensed music (CC0, Pixabay or Mixkit licences) and keep the licence notes. Mixkit and Pixabay forbid re-hosting the files as standalone downloads, which is why this repository tells you where to get them rather than including them.
- Per-player buzz sounds are the funniest customization: a word, a laugh, a meme sound, one second at most.

## Hosting

- The host panel should work on a tablet: big tap targets, a bottom bar with the main action for the current moment, and a screen that stays on.
- Keep the board in its own browser window with background-throttling flags disabled. A normal window behind a call app pauses animations and the shared stream freezes.
- Do not let the player layout depend on optional data (city, time zone, tagline); every field may be missing.
- Hints that halve the value and restart the buzz timer keep a stuck clue from killing the pace. Written hints per clue beat auto-generated ones; remove hints that give the answer away.
- Category explainer cards (how this category works plus an example) matter for non-obvious categories like "who said it" or "sing a line with this word".
- Daily double: let the wager be capped at max(score, the round's top value) so trailing players can still make a play.
- Final wagers: allow players at zero or below to bet their debt plus a bonus, otherwise they are out of the game for no reason. Hide the "close/miss" result until the real answer is revealed, and end with a top-three podium reveal rather than a plain table.

## Intro

- The animated intro is clocked to its music, with one card per player (about 2.6 s each) so the player count changes its length; pre-render a track per player count (`scripts/mix-intro.py`) or fall back to a single theme.
- Stop on the logo and let the host talk; the host then continues. "Early continue keeps the slams" (do not cut the big moments when skipping ahead).
- Roast lines per player are the hit of the intro. Keep a pool of neutral ones, gendered forms for languages that need them, team forms, and always allow a custom tagline per player.
- Several fancy intro experiments (3D type, luxury looks, live-audience mixes) were tried and thrown away; the simple CSS animation clocked to music won. Do not burn a week here.

## Editing and recording

- Record one wide 3840x1080 canvas (board left, call right) plus per-person audio tracks. Everything else can be derived.
- Analyse the board for state (idle, buzzed, correct, wrong, dimmed) once and cache it; the live preview and the render both read the same scan.
- A **browser-based preview that plays the recording natively and draws overlays on a canvas** is dramatically faster to work with than re-rendering. The render is then a faithful copy of the preview, so keep the drawing code of both in sync.
- Everything the editor adds (cuts, mutes, volume, slow-mo, freezes, quiz cards, host cam, notes) must be a visible, trimmable block on the timeline and a saved decision in the config. Undo/redo and autosave are not optional.
- Keep slow motion at one rate (0.7x) and drop the pitch of the voices (an octave lower sounds better than a chipmunk-slowed one).
- Call software "pauses" camera previews (flat dark tiles). Hold each tile's last good picture instead of letting the cameras blink, in the preview and the render.
- Long renders: split into chunks with a few seconds of warm-up so state animations continue across joins, render in parallel, **hold the last frame when the recording ends early** instead of failing, and make `--resume` keep finished parts after a crash.
- Hardware decoders and encoders vary; try NVENC, then QuickSync, then x264.
- Match all voices to similar loudness (about -16 LUFS) after cuts and mutes.
- Do not commit recordings, work folders or per-person audio.
