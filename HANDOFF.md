# Handoff, 13 December 2026 (updated 18 December)

**Start here in a new session.** Then `DESIGN_BRIEF.md` (how it should look) and `SPEC.md` (the
original request, with corrections at the top).

**What this is:** a simple MVP, on `main`. One page: board on the left, one panel on the right with
three steps (my games, summary, review). Everything else is on `parked/extra-features` and listed in
`BACKLOG.md`. Nothing is deployed.

**Merged on 13 December 2026:** better labels, accuracy close to chess.com's, and an Elo that does not use
the real ratings (PR #4). `CALIBRATION.md` has every measurement.

**18 December:** an engineering audit, `AUDIT.md`. Its phase 1, the correctness fixes (draws by
repetition, missed mates, Great on obvious moves, average loss, engine failures), is on
`fix/correctness`, pushed but not merged. `CALIBRATION.md` has the numbers after it. Next in the
audit: phase 2 (cleanup) and 3.1 (keep a half-finished analysis), then decide on 4.1 (a better Elo).

**19 December:** a better Elo on `elo/opponent` (pushed, not merged): about 36 points closer on the
first set's test games and far better above 1300; see `CALIBRATION.md`. Merge after
`perf/maia-workers` (the rating model's worker count) and the rest of `ui/icon`.

**Not merged:** commit `fefeafa` on `prototype/chesscom-wood`, the summary with names, avatars and
accuracy together and coloured zeros. Francisco asked for it. It merges without conflicts, but has not
been tested together with the new numbers.

The look is settled: chess.com's dark greys, with the **locked** Merida pieces and `wood4` board from
Lichess.

**How Francisco wants to work:** short explanations, sensible decisions without many questions, and
everything verified before it is called done. Push the branch; Francisco reviews and merges. Never open
or merge a PR, and ask before deploying.

## State

- Checked in a real browser at 1440x1000, 1366x768 and 390x844, with saved chess.com data: list,
  "Load more", live analysis, summary, review, back, refresh, Paste PGN, username, fast/deep.
- Live sync with chess.com was checked on the parked version, which uses the same client. Avatars and
  flags were not checked live.

| Timing (laptop, production build, 40-move game) | MVP                            |
| ----------------------------------------------- | ------------------------------ |
| Game list from saved games                      | 0.14 s                         |
| Full analysis, Fast                             | 5-5.5 s cool, 8-10 s when warm |
| Full analysis, Deep                             | about 37 s                     |
| Same game again                                 | 0.34 s                         |

The laptop slows down under long load. Measured back to back while warm, the parked version needed
13 s for the same game.

## Next steps

Francisco wants to keep improving the UI, and maybe add a backend later. Ask what to start with.

1. `fefeafa` first (see above): start the next UI branch from `main`, bring it in and check the summary in
   a browser.
2. UI improvements. Board and pieces stay as they are.
3. Backend: nothing decided. The app has no server today, and saved games live in one browser only.
4. Decide what comes back from `BACKLOG.md`.
5. Deploy on Vercel with root directory `apps/web` and Deployment Protection set to "All Deployments".
   Ask first.

What could still make the numbers better is under "Not done" in `CALIBRATION.md`.

## Good to know

- **Elo:** from Maia-3 at 6 ratings, without the real ratings (`packages/core/src/elo/`). In rated
  chess.com games the opponent's moves count too (`features.ts`); pasted PGNs use the player's own
  moves. If the model cannot load, the fallback uses the engine's numbers, and the next visit to that
  game tries Maia again. The formula is fitted by `fit-elo.ts` on the first set and the broad set
  (`collect.ts`); see "Estimated Elo" in `CALIBRATION.md` for the trade-off behind `FIRST_WEIGHT`.
- **Accuracy** (`accuracy.ts`) and the labels come from the same engine scores per move; the accuracy
  measures the loss on a flatter win-chance curve (`CONFIG.accuracy.slope`). Changing the labels'
  search means fitting the accuracy and the Elo fallback again: `fit-accuracy.ts` prints the constants
  for `config.ts`, then `fit-elo.ts` writes `model.json`.
- `scripts/.cache/evals.jsonl` has every position of the calibration games, so new formulas can be tried
  without running the engine.
- The engine is cleared before every position, so the same game always gets the same result.
- Saved analyses are keyed by the search (`searchKey` in `packages/core/src/evaluate.ts`). Changing a
  setting in `CONFIG.search` needs nothing more. Changing the code that searches, or the opening book,
  needs a higher `CONFIG.search.version`. Either way every game is analysed again when it is opened,
  and `analyse.ts` redoes the calibration games that no longer match.
- Maia-3's results are saved apart from the engine's, keyed by the model and its settings
  (`MAIA_KEY`), so Fast/Deep share them.
- `scripts/before.ts` and `scripts/timing.ts` need the old code:
  `git worktree add --detach scripts/.cache/before 22b8aab`.
- Saved data is in the browser database `chess-review-mvp`. The parked version uses `chess-review`.
- Pasted games open directly but are not in the list.
- chess.com blocks headless browsers, so `scripts/browser.ts` replays saved games. Do not disguise the
  browser; test live sync in a visible window.
- `scripts/.cache/` (downloaded games, calibration data) is not in git and exists only on this laptop.
  The scripts download the games again when needed.
- **Before going public:** Stockfish and Merida are GPL and the board is AGPL-3.0+, so revisit the MIT
  `LICENSE` (see the credits in `README.md`). The look also imitates chess.com.
- Not tested on a real phone.
