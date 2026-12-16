# Hosting tips

How to run a smooth night: setup, run of show, and pacing.

## The three screens

| Screen | Who | Where |
|---|---|---|
| **Board** (the TV) | everyone, through your screen share | `/board?key=...` on your PC, full screen |
| **Host panel** | only you | `/host?key=...` on a second monitor, laptop or tablet |
| **Buzzer** | each player on their phone | personal link `/play?id=...&t=...`, one per person |

All links print in the server window and are listed in the host panel (Links box). Keys live in `tokens.json` inside the game folder; delete that file to make new links.

## A day before

1. Run `npm run validate -- games/my-game` and fix everything it reports.
2. Run `npm run qa -- games/my-game`, open the QA page and press **Run**. It plays every clue in every state on a throwaway copy and lists anything that sticks out, overlaps or is cut off on the 1920x1080 board. Use it after changing questions or pictures.
3. If friends are remote, make the server reachable (see "Playing over the internet" in the README) and send everyone their personal link. Ask each person to open it once, on the phone they will use. Anyone on a VPN or a weak connection should test with it on.
4. Check sounds: open `/sounds?key=...` and listen to every slot. Missing files are shown greyed out; the game just stays silent for them.
5. Set the final answer in `questions.json` (or type it in the host panel during the final).

## On the night

1. Start the server (`npm run sample`, `start.bat` or `./start.sh`). Keep the window open.
2. Open the board in its own window (`board.bat` on Windows). A normal browser pauses hidden windows, so a board sitting behind a video call can freeze the stream; the launcher uses flags so the window keeps running and animating. Press F11. Share that window with audio.
3. Open the host panel where only you can see it. It is built for a tablet in landscape: big tap targets, and a bottom bar that always shows the main buttons for the moment. Add it to the home screen to run it full screen.
4. Everyone opens their buzzer link. Green dots in the host panel mean connected, with ping. Only players who opened their link are in the game and on the TV. Someone late just opens their link at any time (`lateJoin`) and appears with 0 points; the host can remove or re-add people.
5. In the host panel press **Round 1**, click a player's name (who picks first), and click tiles.

## Running a clue

Answers are spoken out loud on the call. Phones are buzzers; the only typing is the daily-double wager and the final.

- Click a tile: the clue types out word by word on the board and every phone.
- The fastest reaction wins the buzz, measured from each phone's own start, so lag does not matter. Others can still press while someone answers and join the buzz order.
- Correct gives points and the picker's seat; wrong subtracts and the next in the queue answers at once. If nobody is queued, the clue keeps typing so others can steal.
- "Let someone answer anyway" hands the answer to a player who did not press (you heard them first).
- Silence: the **hint** button shows the first letters (or your written hint), halves the value and restarts the timer.
- **Back to board** when you are done talking. Leftover sounds fade out.
- Mistake? Use the plus/minus or the pencil next to a player. Tap a played tile to reopen it (it asks first).
- Tap a **category name** in the host grid to show the how-to-play card with an example (give categories `about` and `example`); tap again for the example answer, and once more to return.

## Pacing

- Open with the intro, then talk over the logo; the intro stops on the logo and waits for you.
- Banter is the show. Do not rush to the next tile; use the soundboard for laughs and cheers.
- Keep a written host script: read the rules once, roast the contestants with their taglines, and have a joke ready for each category.
- Put the hard clues on top values, but make sure every category has an easy 100 so nobody is shut out.
- Use `hostNote` on clues for rulings ("accept either spelling") so you do not hesitate mid-game.
- A break after round 1 helps people at the other end of a call. Show the scores during it.
- The final is the finale: build it up with the lights-down moment and the drumroll, reveal slowly from the farthest guess.
- Announce prizes and the forfeit early, so there is something at stake.

## If something breaks

- Server window closed? Run it again. Scores and played tiles are saved in `state.json` and come back (a clue that was open is not resumed; it goes back to the board).
- A phone shows "no connection": check internet or VPN and reload; the link is remembered.
- Start over: host panel, Links, **Reset game**.
- Board frozen in the stream: use the dedicated board window; check OBS or the screen share is capturing that window.
