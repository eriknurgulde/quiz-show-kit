# Show format

A suggested run of a game night with this kit, and the reasoning behind the rules. Everything here is a default; change the data and the config to fit your group.

## Skeleton

| # | Segment | What happens |
|---|---|---|
| 0 | Cold open (optional) | The best 30 seconds of the night, cut in later when you edit |
| 1 | Intros | The intro animation (host button **Intro**), then the host roasts or introduces each player |
| 2 | **Round 1** | e.g. 6 categories x 5 clues, values 100 to 500, one daily double |
| 3 | Break | 5 minutes, score recap |
| 4 | **Round 2** | the same board shape with doubled values; the sample uses one daily double per round |
| 5 | **Final: closest wins** | one numeric question, secret wagers, closest guess wins |
| 6 | Prizes and forfeits | a title, a joke prize, a forfeit for last place |

60 clues are roughly 90 to 110 minutes of play with banter; edited, 30 to 45 minutes. Smaller boards work just as well: `games/mini` is 4 x 3 plus 3 x 4 and takes about 20 minutes.

## Daily double

The only special tile. It is hidden in the board; whoever picks it wagers from 0 up to `max(their score, the top value of the round)` (the wager is typed privately on the phone, nobody sees it), only they answer, and the result is shown as `+/- wager`. Name and icon are yours: `dailyDouble.name` in `show.json` (default `DOUBLE`). Mark the tile with `"aura": true` in `questions.json` (the field keeps its original name; `"dailyDouble": true` also works). One per round by default (`dailyDouble.perRound`).

## Buzzers: buzz any time, the clue appears word by word

1. The clue types itself out on every phone and on the board, word by word (`wordsPerSecond`, default 4, with an optional typewriter tick per word).
2. Anyone can buzz at any moment, even after the first word. The reveal freezes there for everyone.
3. The buzzer answers out loud (the call carries the voices; phones only buzz). An optional `answerLimitSec` timer limits the answer.
4. Right: plus the value, they pick next. Wrong: minus the value, they are locked out, the next person in the buzz queue answers, and if nobody is queued the reveal continues for a steal.
5. After the clue is resolved the full text and the answer are shown.
6. Nobody buzzes within `noBuzzTimeoutSec` (default 37 s) after the last word: the clue dies, nobody loses points.
7. Stuck? The host can give a **hint**: first letters or a written hint appear, the clue is worth half, and the timer restarts. Once per clue.

### Why it is fair across different continents

The server sends "start" once. Each phone starts its own reveal the moment the signal arrives, so everyone sees word 1 at their own zero. When a player taps, their phone measures how long after its own zero they buzzed and sends that number. The server waits `buzzWindowMs` (default 500 ms) to collect buzzes and ranks them by the smallest personal reaction time. Network lag shifts everyone's zero equally, so it cancels out and a player on a bad connection or a VPN plays on equal terms. The winner's time is shown on screen, which also looks great in an edit. The other phones snap back to the winner's word; for a fraction of a second someone may have seen one word more, which is negligible.

Buzzes arriving after the window still join the **buzz order** (1, 2, 3 with the gap in milliseconds), which the host panel and the board show.

## Clue types

See the README for the full reference: `text`, `chat`, `image`, `sticker`, `word`.

## Final: closest wins

Inspired by "what is the exact price of this item" style finals.

1. The category is shown; everyone wagers secretly. Maximum wager: your score if above zero; if you are at zero or below, your debt plus `finalDebtBonus` (default 200; -500 means up to 700).
2. A numeric question is shown with `finalSeconds` (default 30) of thinking time; everyone types a number.
3. Answers are revealed from the farthest to the closest, then the real number.

| Result | Points |
|---|---|
| Closest of all (ties share it) | +2 x wager |
| Within `finalCloseRatio` (default 10%) of the real answer | +1 x wager |
| Everyone else | -1 x wager |

The tolerance zone keeps it from being winner-takes-all; the x2 makes going all in worth it. The final is optional: leave out `final` and the host presses **Results** after the last round.

Good final questions are numeric and checkable: the price of a weird listing, a count from your group chat, years, distances (check them on a calculator before the show).

## One-page rules (read out before round 1)

1. Any clear answer counts, in any language. No "what is" needed.
2. Buzz whenever you want, but the clue stops where you stopped it.
3. Wrong is minus the value. Silence costs nothing.
4. Whoever answered last correctly picks the next tile.
5. The host's ruling is final.
6. Chat and search engines stay closed; phones are buzzers only.
7. Prizes, the title and the forfeit are announced now.

## Prizes (fill in)

| Place | Prize |
|---|---|
| 1 | A title until the next episode, plus ________ |
| 2 | Something silly: ________ |
| Last | Forfeit: ________ |
