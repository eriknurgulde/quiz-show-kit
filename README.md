# quiz-show-kit

A party quiz-show you host yourself: a TV **board**, a **host panel**, and a **phone buzzer** for every player. It is a Jeopardy-style board quiz for game nights, with your own questions, your own design, and as many categories, rounds and contestants as you like. Play in one room, or over a video call with a screen share.

> Not affiliated with, endorsed by, or connected to the television show that inspired the genre.

| Board (TV) | Host panel |
|---|---|
| ![board](docs/img/board.png) | ![host](docs/img/host.png) |

## Features

- Any board size: categories per round and values per category come from your data; each round can differ (from 3x3 to 8x6 and beyond).
- Any number of rounds, an optional numeric **final** ("closest wins" with secret wagers), and a daily double with a name you choose.
- 2 to 12 players, joining by opening their personal link, also mid-game. Phones buzz; answers are spoken out loud.
- Fair buzzing: ranked by each player's own reaction time, so lag and VPNs do not matter.
- Clue types: text that types out word by word, chat messages, images, before/after pictures, a single big word.
- Hints that halve a clue's value, steals, host overrides, undo, state saved to disk and restored after a crash.
- English and Russian included; add a language by copying one JSON file.
- Themes: three presets or your own colors, fonts and background.
- Animated intro, soundboard, sounds that are all optional.
- Node 18+, no dependencies.
- Advanced and optional: a post-production pipeline for the OBS recording (`edit/`).

## Quick start

You need [Node.js](https://nodejs.org) 18 or newer.

```
git clone <this repository>
cd quiz-show-kit
npm run sample
```

The server prints three kinds of links:

```
BOARD (OBS / screen share): http://localhost:3000/board?key=...
HOST  (only you):           http://localhost:3000/host?key=...
Player 1  http://localhost:3000/play?id=p1&t=...
```

1. Open the **board** link in a browser, full screen (F11), and click once to enable sound.
2. Open the **host** link on a laptop or tablet.
3. Everyone opens their **player** link on their phone (same Wi-Fi for a living-room game; see below for remote players). A player is in the game once their link is open.
4. In the host panel press **Round 1**, choose who picks first, and click a tile.

Other games: `npm run mini`, or `node server.js games/<folder>`, or `GAME_DIR=games/<folder> node server.js`. Environment: `PORT` (default 3000) and `PUBLIC_URL` (the address printed in the links when you play through a tunnel).

Windows launchers: `start.bat [games\folder]`, `board.bat` (opens the board in its own Chrome or Edge window that keeps animating when another app is in front), `qa.bat`. Linux and macOS: `./start.sh [games/folder]`.

### Playing over a video call

Run the server on your PC, share the **board window** in the call (with sound), and keep the host panel somewhere only you can see it. Players hear everything on the call and only use their phones as buzzers. Use headphones so the game sound does not echo into your microphone. `board.bat` opens the board in a dedicated window; a normal window behind a call app can get throttled and freeze the shared picture.

### Playing over the internet

Players on other networks need to reach your server. Any tunnel works: Tailscale Funnel (`tailscale funnel --bg 3000`), ngrok (`ngrok http 3000`), a Cloudflare tunnel, or port forwarding. Then start the server with the public address so the printed links are right:

```
PUBLIC_URL=https://your-name.example.net npm run sample      # macOS/Linux
set PUBLIC_URL=https://your-name.example.net && npm run sample   # Windows cmd
```

The player links contain a secret token. Share each one only with its player.

## Make your own game

```
cp -r games/template games/my-game       # Windows: xcopy games\template games\my-game /E /I
```

1. Edit `games/my-game/questions.json`: rounds, categories, clues (see below). The `_help` fields explain each part.
2. Edit `players.json`: one entry per contestant (2 to 12).
3. Edit `show.json`: name, theme, language, timings.
4. Put pictures in `games/my-game/media/` and refer to them as `media/file.png`.
5. Check it: `npm run validate -- games/my-game`. It prints friendly errors (clue counts, missing images, bad numbers, more than one daily double in a round...).
6. Run it: `node server.js games/my-game`.
7. Optional: `npm run qa -- games/my-game` plays every clue on a throwaway copy and checks the 1920x1080 layout.

`tokens.json` (link keys) and `state.json` (scores) are created automatically in the game folder and are git-ignored. Delete `tokens.json` for new links, or use the host panel's **Reset game** to start over.

## Game folder reference

### `questions.json`

```jsonc
{
  "rounds": [
    {
      "name": "ROUND 1",
      "values": [100, 200, 300, 400, 500],      // any count; may differ per round
      "categories": [
        {
          "name": "CATEGORY NAME",
          "hint": "small subtitle",               // optional
          "about": "how this category works",     // optional: how-to card (host taps the category name)
          "example": { "q": "...", "a": "..." },  // optional: example for the how-to card
          "letters": "?????",                     // optional: boxes shown under the clue
          "clues": [ /* exactly one per value */ ]
        }
      ]
    }
  ],
  "final": {                                       // optional: without it the game ends after the last round
    "category": "HOW MANY?", "question": "...", "answer": 88, "unit": " keys", "image": null
  }
}
```

**Clues** (`"type"` decides the rest):

| type | shows | fields |
|---|---|---|
| `text` | the text types out word by word | `text`, `answer` |
| `chat` | the text as a chat message; the answer is who wrote it | `text`, `answer` |
| `word` | one big word; players say or sing something containing it | `text`, `answer` (what the host listens for) |
| `image` | a picture plus optional text | `image`, `text`, `answer` |
| `sticker` | an edited picture; the original is shown with the answer | `image`, `orig`, `text`, `answer` |

Optional on any clue: `hint` (text shown when the host gives a hint; otherwise the first letters of the answer), `hostNote` (only the host sees it), `aura: true` or `dailyDouble: true` (the daily-double tile), `youtube: {"id": "...", "start": 12}` (plays on the answer screen).

Image paths are relative to the game folder (`media/x.png`), a kit-wide `/media/...`, or `http(s)://` URLs. Images are only ever served from the game's `media/` folder.

### `players.json`

```json
[ { "id": "p1", "name": "Alex", "city": "London", "tz": "Europe/London", "tagline": "SELF-APPOINTED CHAMPION", "gender": "f" } ]
```

Only `id` is required (short, unique, no spaces; it is also the name of an optional `media/buzz/<id>.mp3`). `name` defaults to "Player N". `city` and `tz` (an IANA time zone) show the local time under the podium. `tagline` is the intro roast line. `gender` (`m` or `f`) picks grammatical forms in languages that need them. Everything but `id` may be missing.

### `show.json` (all optional)

| Field | Default | Meaning |
|---|---|---|
| `logo`, `logo2` | `QUIZ`, `NIGHT` | the two words of the show title |
| `group` | `""` | who plays ("THE CREW"), used in the winner line |
| `winnerLine` | `""` | text above the winner, `{group}` allowed |
| `lang` | `en` | language file in `public/lang/` |
| `theme` | `classic` | preset name or an object (see Theming) |
| `dailyDouble.name` / `.icon` / `.unit` / `.perRound` | `DOUBLE` / `★` / `""` / `1` | name, symbol and unit ("pts") of the daily double; allowed per round |
| `playersPickNames` | `false` | phones ask for a name (or team name) in the lobby |
| `playersFlexible` | `true` | players join by opening their link; the host can add and remove |
| `lateJoin` | `true` | join after the game has started |
| `teams` | `false` | intro and wording say "teams" |
| `intro` | `true` | enable the animated intro button |
| `timings.buzzWindowMs` | `500` | window to collect buzzes before ranking them |
| `timings.noBuzzTimeoutSec` | `37` | nobody buzzed after the clue is fully shown: reveal the answer |
| `timings.answerLimitSec` | `0` | answer time after a buzz (0 = no limit) |
| `timings.finalSeconds` | `30` | thinking time in the final |
| `timings.wordsPerSecond` | `4` | how fast clues type out |
| `rules.finalDebtBonus` | `200` | extra wager allowed when your score is zero or less |
| `rules.finalCloseRatio` | `0.1` | "close" zone in the final (10%) |

The host can change words per second, buzz timeout and answer limit live in **Settings**; those changes are saved with the game and the file's values win again after you edit them.

## Rules

- **Buzzing.** The clue types out on every screen; anyone may buzz at any time. The clue freezes at the furthest word anyone saw. The fastest personal reaction time answers; later buzzers join a visible queue.
- **Scoring.** Right: plus the value and you pick next. Wrong: minus the value, you are locked out, and the next in the queue answers; with nobody queued the clue keeps typing so others can steal. Nobody buzzes: the answer is shown, nobody loses points.
- **Hints.** The host can give one hint per clue: the clue is worth half and the buzz timer restarts.
- **Daily double.** The tile is hidden. Its finder wagers from 0 up to `max(score, the round's top value)` privately on their phone, and only they answer.
- **Final.** Optional. Everyone wagers secretly (max: your score if positive, otherwise your debt plus `finalDebtBonus`), then types a number. The closest wins double the wager; anyone within `finalCloseRatio` gets 1x; everyone else loses the wager. Reveal runs from the farthest answer to the closest, then a podium.
- The host can fix anything: set or adjust scores, rename, remove players, reopen played tiles, pick the answerer.

More in [docs/SHOW-FORMAT.md](docs/SHOW-FORMAT.md) and [docs/HOSTING-TIPS.md](docs/HOSTING-TIPS.md).

## Theming

Set `"theme"` in `show.json` to a preset name (`classic`, `neon`, `minimal` ... any prefix of a file in `themes/`) or to an inline object:

```json
"theme": {
  "preset": "neon",
  "colors": { "gold": "#FFC93C", "bg": "#1B1446", "bg2": "#080617", "accent": "#FF5CD6" },
  "fonts": { "display": "'Unbounded', sans-serif", "body": "'Manrope', sans-serif",
             "mono": "'JetBrains Mono', monospace", "googleFontsUrl": "https://fonts.googleapis.com/css2?family=..." },
  "background": "media/background.jpg"
}
```

Colors are the CSS variables of `public/style.css` in camelCase (`goldDeep` becomes `--gold-deep`); see `themes/*.json` for all of them: `ink`, `night`, `deep`, `bg`, `bg2`, `tileTop`, `tile`, `tileBot`, `edge`, `played`, `catTop`, `catBot`, `cardTop`, `cardBot`, `ddTop`, `ddBot`, `gold`, `onGold`, `sky`, `mint`, `coral`, `violet`, `pink`, `cream`, `muted`, and more. Provided presets: `classic-blue-gold`, `neon-purple` (the original look), `minimal-light`. Copy one to make your own. Fonts load from `googleFontsUrl` (needs internet) and fall back to the system stack.

## Languages

Every user-visible string lives in `public/lang/<code>.json` (`en`, `ru`). Choose one with `"lang"` in `show.json`. Missing keys fall back to English, so a partial translation works. Placeholders look like `{name}`; plurals are objects `{ "one": ..., "few": ..., "other": ... }` chosen with `Intl.PluralRules`; roast lines are lists. To add a language, copy `en.json`, set `_locale` (for example `de-DE`) and translate; `npm run validate` checks the keys. Your questions and categories are in whatever language you write them.

## Sounds and music

Everything is optional; missing files are skipped silently. The repository ships five CC0 files (laughs and fanfares). For the rest, `npm run fetch-sounds` downloads Mixkit effects into `media/sfx/` (your download, under Mixkit's license), and music has to be downloaded by hand. [media/README.md](media/README.md) lists every sound name, what it is for, and where to get it. Open `/sounds?key=<host key>` to hear every slot. Personal buzz sounds go in `media/buzz/<player id>.mp3`. Intro music: `media/music/intro-<n>.mp3` for `n` players (build with `scripts/mix-intro.py`), else `theme.mp3`, else silence.

## Recording and editing

[docs/RECORDING.md](docs/RECORDING.md) describes an OBS setup (board and video call side by side, several audio tracks). The `edit/` folder is an advanced, optional pipeline that puts each player's camera into their podium and mixes the audio from per-person tracks, with a browser-based live preview. Read [edit/README.md](edit/README.md) first; it is honest about its limits.

## FAQ

**Do players need to install anything?** No. The buzzer is a web page.
**Do I need internet?** Not for a room on one Wi-Fi network. Fonts from Google Fonts and Mixkit downloads do, and YouTube clues.
**Someone's phone says no connection.** Check Wi-Fi or VPN and reload; their link is remembered. The server window must stay open.
**The server crashed.** Start it again. Scores and played tiles come back; a half-played clue returns to the board.
**A tile or text does not fit.** Run `npm run qa -- games/my-game`; it lists everything that overflows or overlaps. Shorten the text.
**I get "game has problems" on start.** Run `npm run validate -- games/my-game` for a readable list.
**Can I have fewer than 2 players or more than 12?** No: 2 to 12.
**Can a round have a different size?** Yes, per round (see `games/mini`).
**No sound.** Click the board once (browsers block autoplay), or use `board.bat` / the `&autosound` URL parameter in OBS. Check `/sounds` for missing files.
**Where are the answers?** Only the host panel and the board's answer reveal receive them; phones never get the answer before it is shown.

## Project layout

```
server.js        HTTP + SSE server, game logic          lib/    game loading, validation, theme and language helpers
public/          board, host panel, phone buzzer, intro  themes/ theme presets
games/           sample, mini, template                  media/  sounds and music (optional)
scripts/         validate, fetch-sounds, mix-intro, qa   docs/   guides, lessons, ideas
edit/            optional recording post-production
```

## Credits

- Five CC0 sound recordings from [Freesound](https://freesound.org): laughter by sound 383207 and 581528, fanfares by sounds 456966 and 350428 (see media/README.md).
- Optional downloads: [Mixkit](https://mixkit.co/license/#sfxFree) and [Pixabay](https://pixabay.com/service/license-summary/) sounds, under their own licenses. They are not distributed with this repository.
- Fonts via Google Fonts (Oswald, Inter, Unbounded, Manrope, Poppins, IBM Plex Mono, JetBrains Mono), each under its own open license.

## License

[MIT](LICENSE). The CC0 sound files are public domain.
