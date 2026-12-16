# Ideas and roadmap

Things that would make the kit better. Pull requests welcome. Roughly ordered by value for effort.

## Game

- **Teams** that share a score and one buzzer per team (`teams: true` exists for intro wording; full team scoring and shared answers could go further).
- **Audio and video clues**: a clip plays from each phone's own speaker, started by the same personal-zero rule as text, never through the call. Song and movie-quote clues.
- **Picture reveal**: a blurred or cropped image that sharpens over time, with the same freeze-on-buzz.
- **Sticker clues with automatic difference highlighting** (a gold ring pops on the changed area when the answer is shown).
- **Second chance**: a short typed-answer mode for rooms without a call, with fuzzy matching.
- More daily doubles per round with configurable names, and a "double or nothing" final variant.
- Category-level settings: custom point values per category, time limits, banned players (when the host wrote the category about someone).
- Late joiners with a catch-up bonus; spectator mode (a read-only link).
- Per-player accessibility: large text on phones, a high-contrast theme, and a reduced-motion switch for the board.
- Sound design pass: one gesture per state change (the sound and the motion are the same moment), loudness presets, a master volume in the host panel.

## Content and authoring

- **A web editor** for `questions.json` (add categories and clues, preview a tile, drag to reorder, import from CSV or a spreadsheet).
- Import from a Google Sheet or CSV, and an export to a printable answer sheet for the host.
- A "question bank" format with tags and difficulty, and a generator that assembles a balanced board.
- More languages: add a `public/lang/<code>.json`; community translations of the English file are very welcome. Gendered roast forms and plural rules are already supported per language.
- A shared theme gallery with screenshots and more presets (dark classic, pastel, high-contrast).
- Optional custom CSS file per game (`theme.css`) for people who want to go beyond variables, and a background video option.

## Presentation

- Announcer voice lines (local text-to-speech) for show open, daily double, round change and final, as optional audio files.
- Confetti and lights for the winner, a "previous winners" wall, and a season leaderboard across nights.
- A cold-open generator: the best 30 seconds picked from the recording by detecting big score swings.
- An intro editor: change the roast lines and order from the host panel.

## Tooling

- Package it as a single executable, or a Docker image, for people who do not have Node installed.
- A hosted relay (WebSocket) so players can join without port forwarding or a tunnel.
- Automated tests: the server's game logic is pure enough to unit-test (buzz ranking, scoring, wager caps, final scoring), plus a headless run of the QA page in CI.
- Hot reload of `questions.json` between rounds without restarting.
- Per-clue statistics after the night (who buzzed first most, average reaction time, hardest category) as a recap screen.

## Post-production (the `edit/` pipeline)

- Auto-detect camera tile positions from the call layout instead of typing rectangles.
- Auto-place the host cam on every clue card, and auto-cut dead time between clues.
- Support other layouts (the board on a second recording, a call app with a different grid).
- Optional animated stand-in characters for players without a camera (sprites with idle moves and reactions), driven by the board state.
- A bundled loudness normalizer and a one-click "social clip" export of the best moments.
- Cross-platform fonts and encoders without hand-tuning.
- Auto-generated chapter markers and a subtitle track from the recorded voices.
