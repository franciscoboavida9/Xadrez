# Handoff, 13 December 2026

**Start here in a new session.** Then `DESIGN_BRIEF.md` (how it should look) and `SPEC.md` (the
original request, with corrections at the top).

**What this is:** a simple MVP, on `main`. One page: board on the left, one panel on the right with
three steps (my games, summary, review). Everything else is on `parked/extra-features` and listed in
`BACKLOG.md`. Nothing is deployed.

**Waiting for review:** branch `prototype/chesscom-wood`, the MVP with a new look. Francisco liked none
of the three designs and asked for chess.com's dark greys. The pieces are Lichess's Merida set on a
Lichess wood board. `wood4` is a stand-in until Francisco picks one of `wood`, `wood2`, `wood3`, `wood4`,
`maple` and `maple2`.

**How Francisco wants to work:** short explanations, sensible decisions without many questions, and
everything verified before it is called done. Push the branch; Francisco reviews and merges. Never open
or merge a PR, and ask before deploying.

## State

- Checked in a real browser at 1440x1000, 1366x768 and 390x844, with saved chess.com data: list,
  "Load more", live analysis, summary, review, back, refresh, Paste PGN, username, fast/deep.
- Live sync with chess.com was checked on the parked version, which uses the same client. Avatars and
  flags were not checked live.

| Timing (laptop, production build, 40-move game) | MVP                                |
| ----------------------------------------------- | ---------------------------------- |
| Game list from saved games                      | 0.14 s                             |
| Full analysis, Fast                             | 5-5.5 s cool, 8-9 s when warmed up |
| Full analysis, Deep                             | about 37 s                         |
| Same game again                                 | 0.34 s                             |

The laptop slows down under long load. Measured back to back while warm, the parked version needed
13 s for the same game.

## Next steps

1. Francisco picks the board: replace `review/board.jpg`, set the two `--coordinate-*` colours in
   `index.css`, and update the README credits. Then Francisco reviews the branch.
2. Decide what comes back from `BACKLOG.md`.
3. Deploy on Vercel with root directory `apps/web` and Deployment Protection set to "All Deployments".
   Ask first.

## Good to know

- **Elo:** the real rating from the PGN, moved by how the accuracy compares with what is typical at
  that rating (`packages/core/src/elo.ts`, constants in `config.ts`). Without ratings in the PGN there
  is no estimate. The typical values come from 260 games (520 players). How far a game moves the rating
  (`pointsPerStep`) is a choice, not a fit. `BACKLOG.md` has the comparison with the alternatives.
- **Accuracy** follows Lichess, so it differs from chess.com's: by 9.1 points on average over 160
  players.
- The engine runs on several workers at once, so the same game can come out a point or two different
  when it is analysed again.
- Saved data is in the browser database `chess-review-mvp`. The parked version uses `chess-review`.
- Pasted games open directly but are not in the list.
- chess.com blocks headless browsers, so `scripts/browser.ts` replays saved games. Do not disguise the
  browser; test live sync in a visible window.
- `scripts/.cache/` (downloaded games, calibration data) is not in git and exists only on this laptop.
  The scripts download the games again when needed.
- **Before going public:** Stockfish and Merida are GPL and the board is AGPL-3.0+, so revisit the MIT
  `LICENSE` (see the credits in `README.md`). The look also imitates chess.com.
- Not tested on a real phone.
