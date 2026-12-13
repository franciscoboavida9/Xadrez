# Handoff, 13 December 2026 (updated 19 December)

**Start here in a new session.** Then `DESIGN_BRIEF.md` (how it should look) and `SPEC.md` (the
original request, with corrections at the top).

**What this is:** a simple MVP, on `main`. One page: board on the left, one panel on the right with
three steps (my games, summary, review). Everything else is on `parked/extra-features` and listed in
`BACKLOG.md`. It is live on
https://chess-review-two-blue.vercel.app/, and Vercel deploys every push to `main`.

**Merged by 19 December:** better labels, accuracy close to chess.com's (average gap 3.2 on recent games), an Elo from
Maia-3 that does not use the real ratings, and the whole engineering audit in `AUDIT.md` (phases 1-3,
and 4.1 done differently). Allowing mate in 3 or fewer is at least a Mistake, and the review shows as soon as
the engine is done, with the Elo following. `CALIBRATION.md` has every measurement.
`.claude/agents/reviewer.md` reviews a branch before it is pushed.

**Merged in the evening of 19 December:** labels and accuracy compared with chess.com's own Game Review of
63 games, an Elo for strong players, a first look at the whole game after about 2 seconds, up to 11
engines and a smaller rating model.

**Don't merge** `labels/great-miss` (pushed): Great for the best answer to a mistake, and Miss from any
position. They were chosen on those 63 games and gained nothing on 21 new ones (20 December, see
`CALIBRATION.md`). Those 21 are used up as a test now: a new label rule needs other games.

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
  flags were checked live on this branch. Screenshots use saved games, so they show the grey pawn instead.

| Timing (laptop, production build, 40-move game) | 19 December, evening     |
| ----------------------------------------------- | ------------------------ |
| Game list from saved games                      | 0.14 s                   |
| Whole review on screen, still refining          | about 1.8 s              |
| Full analysis, Fast                             | 5-5.5 s, Elo after 6.7 s |
| Full analysis, Deep (measured on 13 December)   | about 37 s               |
| Same game again                                 | 0.34 s                   |

The laptop slows down under long load. Measured back to back while warm, the parked version needed
13 s for the same game.

## Next steps

Francisco wants to keep improving the UI, and maybe add a backend later. Ask what to start with.

1. `fefeafa` first (see above): start the next UI branch from `main`, bring it in and check the summary in
   a browser.
2. UI improvements. Board and pieces stay as they are.
3. Backend: nothing decided. The app has no server today, and saved games live in one browser only.
4. Decide what comes back from `BACKLOG.md`.

What could still make the numbers better is under "Not done" in `CALIBRATION.md`.

## Good to know

- **Elo:** from Maia-3 at 6 ratings, without the real ratings (`packages/core/src/elo/`). In rated
  chess.com games the opponent's moves count too (`features.ts`); pasted PGNs use the player's own
  moves. If the model cannot load, the fallback uses the engine's numbers, and the next visit to that
  game tries Maia again. The formula is fitted by `fit-elo.ts` on the first set and the broad set
  (`collect.ts`); see "Estimated Elo" in `CALIBRATION.md` for the trade-off behind `FIRST_WEIGHT`.
- **Accuracy** (`accuracy.ts`) and the labels come from the same loss per move. Forced moves count in
  neither the accuracy nor the label totals. Changing the labels' search means fitting the accuracy
  and the Elo fallback again: `fit-accuracy.ts` prints the constants of several formulas (the app uses
  "the same on the labels' curve"), then `fit-elo.ts` writes `model.json`.
- **First look:** every position is first searched with 20k nodes, so the whole review shows after
  about 2 seconds ("Refining"). Those results are replaced by the real ones and never saved.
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
- **Licence:** AGPL-3.0-or-later, because of Stockfish, Merida, the board and Maia (credits in
  `README.md`). The settings link to the GitHub repo, which is private today: make it public (or
  give friends access) for the link to work. The look imitates chess.com; Francisco plans his own style before going public.
- Not tested on a real phone.
