# Handoff (updated 22 December 2026)

**Start here in a new session.** Then `DESIGN.md` for how the app should look.

**What this is:** Xadrez, a simple MVP, on `main`. One page: board on the left, one panel on the right with
three steps (my games, summary, review). Everything else is on `parked/extra-features` and listed in
`BACKLOG.md`. It is live on
https://chess-review-two-blue.vercel.app/, and Vercel deploys every push to `main`.

**What is in it,** all merged:

- Labels and accuracy compared with chess.com's own Game Review of 63 games, and an Elo that does not use
  the real ratings; `CALIBRATION.md` has every measurement.
- A first look at the whole game after about 2 seconds, with up to 11 engines. The Elo follows.
- The game list by day, with symbols for the time control and the result, pictures, flags, and the accuracy
  where it is known (21 December).
- A filter above the list, one button per time control (22 December). Pressing the active one shows all games
  again. With a filter on, "Load more" goes back month by month until it finds a game of that kind.
- The summary with names, avatars and accuracy together, and a green edge for the winner. Fast or Deep and
  the username are in the settings, with one Save button.
- A home-screen icon for phones (`scripts/icons.ts` makes the PNGs from `icon.svg`).

`.claude/agents/reviewer.md` reviews a branch before it is pushed.

**Don't merge** `labels/great-miss` (pushed): Great for the best answer to a mistake, and Miss from any
position. They were chosen on those 63 games and gained nothing on 21 new ones (20 December, see
`CALIBRATION.md`). Those 21 are used up as a test now: a new label rule needs other games.

The look is settled: chess.com's dark greys, with the **locked** Merida pieces and `wood4` board from
Lichess.

**How Francisco wants to work:** short explanations, sensible decisions without many questions, and
everything verified before it is called done. Push the branch; Francisco reviews and merges. Never open
or merge a PR, and ask before deploying.

## State

- Checked in a real browser at 1440x1000, 1366x768 and 390x844, with saved chess.com data: list,
  "Load more", live analysis, summary, review, back, refresh, Paste PGN, username, fast/deep.
- Live sync with chess.com was checked on the parked version, which uses the same client. Avatars and
  flags were checked live on 13 December. Screenshots use saved games, so they show the grey pawn instead.
- Not tested in Safari or on a real phone.

| Timing (laptop, production build, 40-move game) | 19 December, evening     |
| ----------------------------------------------- | ------------------------ |
| Game list from saved games                      | 0.14 s                   |
| Whole review on screen, still refining          | about 1.8 s              |
| Full analysis, Fast                             | 5-5.5 s, Elo after 6.7 s |
| Full analysis, Deep (measured on 13 December)   | about 37 s               |
| Same game again                                 | 0.34 s                   |

The laptop slows down under long load. Measured back to back while warm, the parked version needed
13 s for the same game.

On 22 December the review took about 9 s and the Elo about 10 s, on the old and the new code alike. Why it
was slower than on the 19th is not known.

## Next steps

Francisco wants to keep improving the UI, and maybe add a backend later. Ask what to start with.

1. UI improvements. Board and pieces stay as they are.
2. Backend: nothing decided. The app has no server today, and saved games live in one browser only.
3. Decide what comes back from `BACKLOG.md`.

What could still make the numbers better is under "Not done" in `CALIBRATION.md`.

## How the analysis works

- **First look:** every position is first searched with 20k nodes, so the whole review shows after
  about 2 seconds ("Refining"). Those results are replaced by the real ones and never saved.
- **The real search:** 150k nodes for each move in Fast, 500k in Deep. Phones use half of every number,
  the first look included.
- The engine is the single-threaded build, several copies side by side. The threaded one needs
  `SharedArrayBuffer`, and special headers (COOP/COEP) for it.
- The engine is cleared before every position, so the same game always gets the same result.
- There is no MultiPV: it costs more and did not make the labels better. The second-best move is searched
  only where it decides between Best, Great and Brilliant.
- **Elo:** from Maia-3 at 6 ratings, without the real ratings (`packages/core/src/elo/`). In rated
  chess.com games the opponent's moves count too (`features.ts`); pasted PGNs use the player's own
  moves. If the model cannot load, the fallback uses the engine's numbers, and the next visit to that
  game tries Maia again. The formula is fitted by `fit-elo.ts` on the first set and the broad set
  (`collect.ts`); see "Estimated Elo" in `CALIBRATION.md` for the trade-off behind `FIRST_WEIGHT`.
- **Why Maia-3 and not Maia-2:** Maia-2 puts everyone under 1100 in one group, and 81% of the player ratings
  in Francisco's games are below that. Maia-3 tells lower ratings apart (the app asks it at 400 to 2800) and
  runs in the browser, so there is no server.
- **Accuracy** (`accuracy.ts`) and the labels come from the same loss per move. Forced moves count in
  neither the accuracy nor the label totals. Changing the labels' search means fitting the accuracy
  and the Elo fallback again: `fit-accuracy.ts` prints the three constants, then `fit-elo.ts` writes
  `model.json`.
- chess.com also adjusts its labels to the player's rating, so ours will not always match.

## Saved data

- Saved analyses are keyed by the search (`searchKey` in `packages/core/src/evaluate.ts`). Changing a
  setting in `CONFIG.search` needs nothing more. Changing the code that searches, or the opening book,
  needs a higher `CONFIG.search.version`. Either way every game is analysed again when it is opened,
  and `analyse.ts` redoes the calibration games that no longer match.
- Maia-3's results are saved apart from the engine's, keyed by the model and its settings
  (`MAIA_KEY`), so Fast/Deep share them.
- Saved data is in the browser database `chess-review-mvp`. The parked version uses `chess-review`.
- Pasted games open directly but are not in the list.

## chess.com

- The API is public and can be called straight from the browser. Requests go one at a time, and wait and try
  again when chess.com says it is too much.
- Do not send any custom header (`If-None-Match`, for example): chess.com refuses it (403). The browser's
  own cache does that job, and unchanged months come back as 304.
- chess.com blocks headless browsers, so `scripts/browser.ts` replays saved games. Do not disguise the
  browser; test live sync in a visible window.
- Never use chess.com's own files: pieces, board, icons, sounds or flags. The look may be like theirs, but
  every asset is open-licensed or our own.

## Calibration

- `scripts/.cache/evals.jsonl` has every position of the calibration games, so new formulas can be tried
  without running the engine.
- **Running the fits today does not give exactly the shipped numbers.** `fit-elo.ts` changes the fallback in
  `model.json` (weight -274.85 instead of -273.37), because 17 games were analysed after it was fitted; the
  Maia formulas come out the same. `fit-accuracy.ts` prints 56.45, 0.425 and 1.664 instead of 56.94, 0.424
  and 1.6676. Why is not known, but the test errors agree within 0.02 points. Restore `model.json` after a run
  unless the new numbers are wanted.
- `scripts/.cache/` (downloaded games, calibration data) is not in git and exists only on this laptop.
  Most of it can be made again, some of it only with hours of engine time. Three files cannot:
  `chesscom-labels.json` (read by hand from screenshots), `broad.jsonl` (has those games; `collect.ts` would
  find other ones) and `analysed.jsonl` (needed to rebuild `split.json`).

## Hosting and licence

- It costs nothing to run: static files on Vercel's free plan, no paid services. Search engines are told to
  stay away (`noindex`), but anyone with the link can open it. Vercel may be able to put a login in front of
  it on the free plan; that was noted in December and never tried.
- **Licence:** AGPL-3.0-or-later, because of Stockfish, Merida, the board and Maia (credits in
  `README.md`). The settings link to the GitHub repo, which stays private: the app is only for
  friends, so give them access to the repo, or the code when they ask.
