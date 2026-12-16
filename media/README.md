# Sounds and music

The game plays sound effects and music from this folder. **Every file is optional.** If a file is missing, the game stays silent for that moment and carries on (the intro still advances on its own timers). Open `/sounds?key=<host key>` while the server is running to hear every slot and see which ones have no file.

All files must be `.mp3`. Put them here:

```
media/
  sfx/     short effects      e.g. media/sfx/ding.mp3
  music/   longer tracks      e.g. media/music/theme.mp3
  buzz/    personal buzz-ins  e.g. media/buzz/<player id>.mp3
```

Aim for similar loudness across files (about -16 LUFS works well; `ffmpeg -i in.mp3 -af loudnorm=I=-16:TP=-1.5:LRA=11 out.mp3`).

## Included (CC0, Freesound)

| File | What it is | Used for |
|---|---|---|
| `sfx/laugh.mp3`, `sfx/laugh-short.mp3` | Sitcom Laughter 9x, Small Audience (trimmed), https://freesound.org/s/383207/ | host soundboard |
| `sfx/laugh-big.mp3` | live audience comedy show genuine laughter_moderate (first 8 s), https://freesound.org/s/581528/ | host soundboard |
| `sfx/fanfare-trumpets.mp3` | Success Fanfare Trumpets, https://freesound.org/s/456966/ | podium, 2nd place |
| `sfx/fanfare-long.mp3` | Trumpet Fanfare, https://freesound.org/s/350428/ | podium, winner |

## Sound effects you can add (`media/sfx/<name>.mp3`)

`npm run fetch-sounds` downloads the Mixkit ones below for you. They are your own download under the [Mixkit Sound Effects Free License](https://mixkit.co/license/#sfxFree) (free for projects, no attribution needed, but not to be redistributed as standalone files, which is why they are not in this repository).

| Name | Used for | Mixkit sound (ID) |
|---|---|---|
| `board-fill` | the board filling up when a round starts | Tile game reveal (960) |
| `ding` | a tile opens | Bell notification (933) |
| `whoosh` | transitions, intro | Fast whoosh transition (1490) |
| `tick` | each word that appears while a clue types out | Typewriter soft click (1125) |
| `buzz-default` | a player buzzes in (when they have no personal sound in `media/buzz/`) | Game show buzz in (3090) |
| `ticking` | countdown | Tick tock clock timer (1045) |
| `correct` | correct answer, also the closing hit of the podium | Correct answer reward (952) |
| `wrong` | wrong answer | Game show wrong answer buzz (950) |
| `timesup` | nobody answered / time is up | Musical game over (959) |
| `sticker-reveal` | picture reveal | Musical reveal (961) |
| `dd-riser` | daily-double intro, intro slam | Reverse cinematic impact trailer (784) |
| `aura-drop` | impact (optional) | Movie logo intro impact (2900) |
| `dd-gain` | daily double won | Choir magic shine (658) |
| `dd-loss` | daily double lost | Falling game over (1942) |
| `final-dim` | the final starts | Game show suspense waiting (667) |
| `drumroll` | final reveal, podium | Drum Roll (566) |
| `rimshot-alt` | host soundboard (optional) | Joke drums (578) |
| `cheer` | host soundboard, intro | Cheering crowd loud whistle (610) |
| `applause` | host soundboard, podium | https://pixabay.com/sound-effects/people-applause-cheer-236786/ (manual) |
| `fanfare` | optional brass fanfare | https://pixabay.com/sound-effects/film-special-effects-brass-fanfare-144755/ (manual) |
| `sad-trombone` | optional soundboard | https://pixabay.com/sound-effects/film-special-effects-wah-wah-sad-trombone-6347/ (manual) |
| `rimshot` | optional soundboard | https://pixabay.com/sound-effects/musical-comedy-rimshot-352439/ (manual) |
| `drum-fill` | optional | https://pixabay.com/sound-effects/musical-short-drum-fill-232675/ (manual) |
| `intro-cheer-tail` | optional cheer after the intro lineup | any short crowd cheer |

Pixabay files ([Pixabay Content License](https://pixabay.com/service/license-summary/)) have to be downloaded by hand from the links above; their licence does not allow re-hosting them as standalone files.

## Music (`media/music/<name>.mp3`)

| Name | Used for | Suggestion (manual download) |
|---|---|---|
| `theme` | opening music at the start of round 1, and the base of the intro | "Big Band TV Show Logo", https://pixabay.com/music/big-band-big-band-tv-show-logo-164230/ |
| `theme-sting` | short jingle that opens later rounds | the same track, cut to 3 to 5 seconds |
| `board-bed` | quiet loop under the board (host switches it on) | "Late Night Big Band Swing Jazz Instrumental", https://pixabay.com/music/traditional-jazz-late-night-big-band-swing-jazz-instrumental-236168/ |
| `think-30s` | the final's 30-second thinking music | "Film Noir - 30 Seconds Big Band", https://pixabay.com/music/big-band-film-noir-30-seconds-big-band-542144/ |
| `intro-<n>.mp3` | intro for exactly `<n>` players (2 to 12), timed to the animation | build with `python scripts/mix-intro.py all` (needs ffmpeg) |

Intro music order of preference: `music/intro-<players>.mp3`, then `music/theme.mp3`, then silence.

Please do not use the theme music of a real TV show. Pick a track you may use, and keep its licence terms.

## Personal buzz-in sounds

`media/buzz/<player id>.mp3` plays when that player buzzes in (the id comes from `players.json`). Without one, `sfx/buzz-default` is used, or nothing.

## Sounds that were renamed

Earlier versions called the daily-double sounds `aura-riser`, `aura-gain`, `aura-loss`. They are now `dd-riser`, `dd-gain`, `dd-loss`.
