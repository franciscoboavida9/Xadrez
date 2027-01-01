# Handoff (updated 31 December 2026)

**Start here in a new session.** Then `DESIGN.md` for how the app should look.

**What this is:** Xadrez, a simple MVP, on `main`. One page: board on the left, one panel on the right with
three steps (my games, summary, review). Everything else is on `parked/extra-features` and `parked/progress`, and listed
in `BACKLOG.md`. It is live on
https://xadrez-review.vercel.app/, and Vercel deploys every push to `main`. Until 29 December it was
`chess-review-two-blue.vercel.app`, which now leads there; games saved in a browser under that address stayed behind.

**What is in it,** all merged:

- Labels and accuracy compared with chess.com's own Game Review of 63 games, and an Elo for the game that
  starts from the real rating, like chess.com's. On 20 new games it was 143 points from chess.com's on average, where
  the Elo before it was 526 (23 December). `CALIBRATION.md` has every measurement.
- A first look at the whole game after about 1 second, with up to 11 engines. The Elo comes with the
  final review; only in a pasted game without ratings it follows a moment later.
- The game list by day, with symbols for the time control and the result, pictures, flags, and the accuracy
  where it is known (21 December).
- "Analyse N" under the list (29 December): the games of the list that are not analysed yet, in the background. Until then it
  was in a second tab, Progress, which was taken out: the app is for reviewing games.
- Filters above the list: one button per time control (22 December), and a fifth that opens colour and opening
  (25 December). Pressing an active one shows all games again. With a filter on, "Load more" goes back month by month
  until it finds a game that fits. Openings are grouped by the first part of their name (`openingGroup`).
  `library/left.ts` remembers the filters and the scroll position of each player's list for the way back.
- A page for every player, `/player/<name>` (29 December): the same list with their games. A click on a name leads there,
  and on the user's own name to `/`. The username in the settings stays. A game opened there has `?player=<name>` in its
  address and is seen from that side. Their games are saved like the user's own. Leaving a list stops its sync,
  and after a refusal by chess.com the page of another player asks for no games for 15 minutes.
- The summary with names, avatars and accuracy together, and a green edge for the winner. Fast or Deep and
  the username are in the settings, with one Save button.
- Two panels in the review, as tabs (24 December). **Review**: Explain plays the moves that punish a mistake or
  follow a brilliant move, Best shows the better one. **Analysis**: the engine's three best lines for the position on
  the board. In both the pieces can be moved, and the user's own moves get labels too. The mouse on a move of a
  line shows a small board. `DESIGN.md` has the rules, `CALIBRATION.md` how the lines are cut.
- Retry with hints after a bad move, and a switch for the green line of the best move (25 December). `review/retry.ts`
  has the rules, `review/answer.ts` what may be told while the line is off, `DESIGN.md` how it looks.
- Arrows and marked squares with the right mouse button, only with a mouse (25 December).
- The review is a step in the browser's history (26 December): back leads to the summary, forward to the same move, and a
  refresh stays in the review, at the first move. Only when a name is clicked the move is kept in the history, so back leads to
  the same one. An address with
  `?ply=<ply>` opens the review at that move, without a summary in between; only `readme-shots.ts` uses it.
- The app opens and analyses without internet (25 December), see below.
- Phones have screens of their own (24 December): loading with a percentage, the summary, and a review that fits the
  window without scrolling. Same components, below 1024 px (`useStacked`, and the end of `app.css`). `DESIGN.md` has
  the rules, and `scripts/phone-check.ts` tests them, also in Safari's engine.
- A home-screen icon for phones (`scripts/icons.ts` makes the PNGs from `icon.svg`).

**Evaluated on 26 December:** five agents looked for bugs, wrong numbers and slow parts in the app as it is. What they
proved is mostly fixed and live; what is still open is in `BACKLOG.md`, and the speed tests are in `CALIBRATION.md`.

`/wrap-up` finishes a task: checks, the `reviewer` agent if it is worth it, docs and push. Only the user starts it.

**Don't merge** `labels/great-miss` (pushed): Great for the best answer to a mistake, and Miss from any
position. They were chosen on those 63 games and gained nothing on 21 new ones (20 December, see
`CALIBRATION.md`). Those 21 are used up as a test now: a new label rule needs other games.

The look is settled (31 December): dark greys with a touch of petrol, blue-petrol controls, and the **locked** Merida pieces and `wood4` board
from Lichess. `DESIGN.md` has the rules.

Everything is verified before it is called done. `CLAUDE.md` says what may be merged without asking.

## State

- Checked in a real browser at 1440x1000, 1366x768 and 390x844, with saved chess.com data: list,
  "Load more", live analysis, summary, review, back, refresh, Paste PGN, username, fast/deep.
- Live sync with chess.com was checked on the parked version, which uses the same client. Avatars and
  flags were checked live on 13 December. Screenshots use saved games, so they show the grey pawn instead.
- The phone screens were tested in Safari's engine (Playwright's WebKit) on Windows. That is not the iPhone: there
  Safari also scrolls past the end of a list when the code asks for it, and the row of moves slid out of sight
  (25 December). `phone-check.ts` now fails when the code asks for that. The tests by hand are on an iPhone.
- Still to be tried on the iPhone: swiping back from the review, and the app without internet. Never tried: Firefox.

| Timing (laptop, production build, 40-move game) | 19 December, evening     |
| ----------------------------------------------- | ------------------------ |
| Game list from saved games                      | 0.14 s                   |
| Whole review on screen, still refining          | about 1.8 s              |
| Full analysis, Fast                             | 5-5.5 s, Elo after 6.7 s |
| Full analysis, Deep (measured on 13 December)   | about 37 s               |
| Same game again                                 | 0.34 s                   |

On 26 December, two builds by turns (6 rounds): the whole review on screen went from 1.22 to 0.93 s, and the full
analysis from 5.47 to 5.31 s.

The laptop slows down under long load. Measured back to back while warm, the parked version needed
13 s for the same game.

On 22 December the review took about 9 s at midday, on that day's code and the older code alike; why is not known.
That evening it was 5.7 s with the Elo at 6.2 s, and 4.6 s for both since the rating model no longer runs in rated
games (`scripts/compare-builds.ts`, 2 rounds).

## Next steps

The UI keeps improving, and a backend may come later. Ask what to start with.

1. UI improvements. Board and pieces stay as they are.
2. Backend: nothing decided. The app has no server today, and saved games live in one browser only.
3. "Saved for later" at the top of `BACKLOG.md`: engine settings. Then decide
   what else comes back from there.

What could still make the numbers better is under "Not done" in `CALIBRATION.md`.

## How the analysis works

- **First look:** every position is first searched with 20k nodes, so the whole review shows after
  about 1 second ("Refining"). Those results are replaced by the real ones and never saved.
- **The real search:** 150k nodes for each move in Fast, 500k in Deep. Phones use half of every number,
  the first look included.
- The engine is the single-threaded build, several copies side by side. The threaded one needs
  `SharedArrayBuffer`, and special headers (COOP/COEP) for it.
- The engine is cleared before every position, so the same game always gets the same result.
- **Lines on the board** need no engine: every saved position has its best line. `review/place.ts` has where the
  user is, in the game or in a line off it.
- **The analysis panel has an engine of its own** (`liveEngine`, 3 lines, up to 3M nodes), which runs only while
  that panel is open. Its results are never saved, so the labels do not depend on it.
- **The user's own moves** are searched and judged exactly like the game's (`useLineReview`), before anything that
  waits in the queue. They are gone when the game is closed.
- Leaving a game or a position stops its search at once. A search that was cut off throws, so half a result is
  never saved.
- **Many games in the background** (`analysis/queue.ts`, the button under the list): one after the other with half of the
  engines and no first look. A game that is opened gets all engines first. The queue is gone when the page is
  closed, but its results are not: a half-finished game carries on when it is added again.
- **The accuracies in the list** (`library/results.ts`) come from the same `reviewGame` as the summary. That takes about
  25 ms for each game, so a worker does it, once, and saves them. They are those of the current Fast or Deep.
- The review has no MultiPV: it costs more and did not make the labels better. The second-best move is searched
  only where it decides between Best, Great and Brilliant.
- **Elo:** how well a player played in this game: their real rating, moved by the accuracy (`gameElo` in
  `packages/core/src/elo/estimate.ts`). `fit-elo.ts` fits it to chess.com's Game Ratings and prints the constants for
  `CONFIG.elo.game`. The rating model (Maia-3) is downloaded and run only for a pasted game in which nobody has a
  rating, to have a rating to start from. If it cannot load, the engine's numbers take its place, and the next visit
  to that game tries Maia again.
- **Why Maia-3 and not Maia-2:** Maia-2 puts everyone under 1100 in one group, and 81% of the player ratings
  in the games it was calibrated on first are below that. Maia-3 tells lower ratings apart (the app asks it at 400 to 2800) and
  runs in the browser, so there is no server.
- **Accuracy** (`accuracy.ts`) and the labels come from the same loss per move. Forced moves count in
  neither the accuracy nor the label totals, and have a label of their own (29 December). Changing the labels' search means fitting the accuracy
  and the Elo again: `fit-accuracy.ts` prints its three constants, then `fit-elo.ts` the Elo's six.
- chess.com also adjusts its labels to the player's rating, so ours will not always match.

## Saved data

- Saved analyses are keyed by the search (`searchKey` in `packages/core/src/evaluate.ts`). Changing a
  setting in `CONFIG.search` needs nothing more. Changing the code that searches, or the opening book,
  needs a higher `CONFIG.search.version`. Either way every game is analysed again when it is opened,
  and `analyse.ts` redoes the calibration games that no longer match. The app deletes the analyses with an old key.
- Maia-3's results are saved apart from the engine's, keyed by the model and its settings
  (`MAIA_KEY`), so Fast/Deep share them.
- Saved data is in the browser database `chess-review-mvp`. The parked version uses `chess-review`.
- The numbers for the list are saved in `results` with the name of the worker's file, which changes with any
  code or book in it: then they are worked out again. The development server does that on every visit.
- Pasted games open directly but are not in the list.
- Several tabs: a game or analysis saved in one shows in the others (`BroadcastChannel` in `storage/indexeddb.ts`). Settings
  do not: an open tab keeps its own, and saving changes only what was edited there.
- In daily games `%clk` is a tenth of the time the move took, not a clock (`pgn.ts`).

## Without internet

- After one visit the app opens without internet, with the saved games and new analyses (`apps/web/sw.js`, a service
  worker; not in dev). The page itself always comes from the server first, for at most 3 seconds, so a deploy shows on
  the next load. The old copy is deleted once all tabs were closed.
- The rating model and the flags are only kept once they were used, and dropped when a build changes any of them.
- **To take it away from everybody:** set `OFFLINE=off` in Vercel's environment variables and deploy again. Every
  browser removes its copies on its next visit; saved games and analyses stay. A tab that is never reloaded is not
  reached. Leave it that way for as long as someone may still have the old one. Do not use a Vercel rollback for this,
  or delete `sw.js`: a build from before has no `sw.js`, and browsers then keep the worker they have.
- **After it goes live,** look at the headers on the real site (`curl -sI`): `/sw.js` must be JavaScript with
  `max-age=0`, and the `.js` and `.wasm` in `/engine/…` (names in `sw.js`) `max-age=300`.
- **Never a long `Cache-Control` in `vercel.json`:** Vercel sends it with a 404 too. It was a year until 29 December, and
  whoever opened the site in the middle of a deploy could keep a blank page. After the first visit the service worker
  has the files anyway.
- With all site data blocked the app opens too (`storage/local.ts`; `site-check.ts` tests it). Chromium then still reviews
  games, Brave refuses the database, and the app says so.
- `scripts/offline-check.ts` goes through all of this with production builds, in about 45 seconds. Run it after
  changing `sw.js`, `vite.config.ts` or `vercel.json`.
  Not with `webkit`: there the service worker gets past the saved games and asks the real chess.com. The other scripts
  block it (26 December).

## chess.com

- The API is public and can be called straight from the browser. Requests go one at a time, and wait and try
  again when chess.com says it is too much.
- **chess.com repeats an answer for 30 minutes** from the first time anybody asks for it, although it says 5 seconds.
  A list from just before a game ended therefore lacks that game for up to half an hour, and asking more often does not
  help. Measured on 27 December with about 60 public players: no answer was older than 1,792 s, and new answers had
  games that ended 11 s before. The `Expires` header, which the browser may read, is when it was made plus 5 s.
- **So the month's PGN file is asked for too** (`syncLate` in `library/sync.ts`): it is held apart from the list. It has
  the same ids and gave the same games for 1,044 real ones (one saved game of 7,167 has a number there: such a game
  waits for the list). Asking for it holds it as well, so it is asked for only
  when the list is older than the user's visit (`visit` in `library/jobs.ts`: opened, or back after a minute), or when
  they press Sync. Going back from a review is no new visit. With quick games in a row both can be too old.
- **Third, the archive of the last time control** (`/games/live/180/2`), when both are too old. It has every month, without
  `uuid` (the PGN's link has it), and failed for 4 of 20 public players. chess.com repeats it for more than 30 minutes and
  then confirms the old one with a new `Expires`, so only `Last-Modified` tells its age.
- Some repeated answers have no `Expires` (27 December). Then `Last-Modified` is used, and an answer of unknown age counts
  as old. Before, it counted as new, and nothing else was asked.
- **It cannot be every game at once.** Simulated with 3,195 real games and a visit after each: about 80% are there at once,
  and about 35% of the bullet games in sessions of 5 or more. The rest wait 10 to 16 minutes (median), at most about 30.
- Checks that nobody asked for come at most once a minute (except in a new visit), and not for 15 minutes after chess.com
  refused anything (403 or 429), pictures too. An unfinished chess.com game cannot be pasted: help with a running game costs the account.
- **Settled on 27 December, don't start again:** 16 similar tools were looked at, and none gets every new game at once by an
  allowed way. A shortcut for the iPhone's Share button worked, but was taken out: it should be play, open the site and
  review, with no step in between.
- **Never risk the user's chess.com account** (27 December): only documented addresses, without a login, one at a time. A
  browser extension that reads the game from chess.com's page was built as a test and dropped for this reason.
- The list checks when it opens, when the user comes back to the page or its window, and once when a newer answer is due
  if a game may be missing. There is no check every minute: it only made chess.com hold an old list again. These checks
  show nothing until they succeed, and a failed one shows nothing at all.
- Pictures get one try and 10 seconds, because games may be waiting behind them. A saved one is asked for again after 30
  days, and shows the next time.
- Do not send any custom header (`If-None-Match`, for example): chess.com refuses it (403). The browser's
  own cache does that job, and unchanged months come back as 304.
- chess.com blocks headless browsers, so `scripts/browser.ts` replays saved games. Do not disguise the
  browser; test live sync in a visible window.
- Never use chess.com's own files: pieces, board, icons, sounds or flags. The app may be inspired by theirs, but
  every asset is open-licensed or our own.

## Calibration

- `scripts/.cache/evals.jsonl` has every position of the calibration games, so new formulas can be tried
  without running the engine.
- **Running `fit-accuracy.ts` today does not give exactly the shipped numbers:** it prints 56.45, 0.425 and 1.664
  instead of 56.94, 0.424 and 1.6676. Why is not known, but the test errors agree within 0.02 points.
- `model.json` (only for games in which nobody has a rating) was fitted by an older `fit-elo.ts`:
  `git show fec7e2e:scripts/fit-elo.ts`.
- `scripts/.cache/` (downloaded games, calibration data) is not in git and exists only on this laptop.
  Most of it can be made again, some of it only with hours of engine time. Three files cannot:
  `chesscom-labels.json` (read by hand from screenshots), `broad.jsonl` (has those games; `collect.ts` would
  find other ones) and `analysed.jsonl` (needed to rebuild `split.json`).

- `game-ratings.json` there cannot be made again either: 20 games with what the Elo formula said before anyone looked
  them up on chess.com, and chess.com's numbers. `CALIBRATION.md` has the result. `fit-elo.ts` uses these games
  since, so a new Elo formula needs other games as its test.

## Hosting and licence

- **A deploy waits for the checks** (28 December): Vercel's Deployment Checks (project settings, Build and Deployment) wait
  for the GitHub job `checks`, and the old version stays online until then. Seen working with a green check, not tried with
  a red one. The setting goes by the job's name in `checks.yml`, so renaming the job means changing it there too. In an
  emergency: Force Promote on the deployment's page.
- It costs nothing to run: static files on Vercel's free plan, no paid services. Search engines are told to
  stay away (`noindex`), but anyone with the link can open it. Vercel may be able to put a login in front of
  it on the free plan; that was noted in December and never tried.
- **Licence:** AGPL-3.0-or-later, because of Stockfish, Merida, the board and Maia (credits in
  `CREDITS.md`). The settings link to the GitHub repo. While it is private, whoever uses the app must get access to the
  repo, or the code when they ask.
- **The images and the film in the README** come from `scripts/readme-shots.ts`, which plays public games of Hikaru
  Nakamura. `games-hikaru.json` and `readme-state.json` in `scripts/.cache` belong to it, and can be made again.
