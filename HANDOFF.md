# Handoff, 13 December 2026

Everything is on branch **`build/v1`** (not merged, no PR, nothing deployed). It builds, and lint,
type checks and tests pass.

## Done

- **App:** chess.com sync, paste PGN, game list with filters, trends and worst blunders, analysis in
  the browser, saved results, player bars (avatar, flag, rating, clock), settings, backup
  export/import.
- **Three review designs** to choose from, switchable at the top of the review page: A Classic,
  B Library, C Maia. Screenshots are in `screenshots/`.
- **Speed work:**
  - The list shows the first 30 games at once, then loads the rest. Opening it normally fetches only
    the current month; older months load with "Load more" or "Load full history".
  - Analysis gives each position a fixed budget ("Fast"), looks up the second-best move only where it
    matters, and draws the summary live while it runs. You can start the review early.
  - Batch analysis is opt-in, can be paused, uses two engines and waits while a review is open.
  - A retried move the engine had not considered is now checked by the engine.
- **Elo estimate:** Maia-3 in the browser plus a small fitted model (`packages/core/src/elo/`).

| Timing (laptop, production build)                           | Before       | Now                                                               |
| ----------------------------------------------------------- | ------------ | ----------------------------------------------------------------- |
| Game list, 3,253 saved games                                | 0.90 s       | about 0.4 s (first content, not yet re-timed with `npm run perf`) |
| 40-move game, page freshly loaded, CPU busy with other jobs | 29.6 s       | 15.2 s                                                            |
| 40-move game, engine already loaded, CPU mostly free        | not measured | 5.1 s (2 runs)                                                    |
| Same game again, from saved results                         | 0.88 s       | 0.94 s                                                            |

## In progress

- **Elo calibration.** `packages/core/src/elo/model.json` is a first fit on 95 games analysed with the
  old, slower engine settings. Average error on unseen games: 179 points, against 282 for guessing
  the average. It must be refitted with the current settings. `scripts/analyse.ts` and
  `scripts/fit.ts` are ready; the new run has not been started.
- **Speed check.** The "Now" column needs one clean run with the laptop idle.

## Next steps

1. Re-time with the laptop idle (steps under "How to run it").
2. `npm run calibrate:analyse -- 260 6`, which runs in the background for roughly 30-45 minutes and
   can be stopped and resumed. Then `npx tsx scripts/fit.ts`. Add tests for `elo/estimate.ts`.
3. Test what changed last in a real browser: click-to-move in Retry, keyboard order around the
   board, class badge above the arrows, pause/resume of a batch, "Load more".
4. Live check against chess.com in a visible browser, including that unchanged months come back as
   304 (the app relies on the browser's own cache for ETags).
5. Retake the screenshots. The current ones predate the last shared changes and some show Elo numbers
   from an older formula.
6. Correct `SPEC.md`, write `README.md` (including licences) and `COMPARISON.md` (with 5 recent games
   against real ratings and chess.com's numbers). Remove `AGENT_GUIDE.md`.
7. You pick a design; the other two are then removed.
8. Deploy on Vercel with root directory `apps/web` and Deployment Protection set to "All
   Deployments" before using the URL.

## Known issues / open questions

- **For you to decide:** which design to keep (A, B or C).
- **Licences:** Stockfish is GPL-3.0, Maia-3 is AGPL-3.0 and the pieces are GPLv2+. That is fine while
  this stays private. The MIT `LICENSE` has to be revisited before the repo or app goes public.
- Elo estimates for very short games can look odd (seen: 32.5% accuracy gives about 872, 95.5% gives
  about 660). The app marks them as unreliable.
- Accuracy differs from chess.com's by 9.4 points on average (56 players, correlation 0.66), because
  the methods differ.
- "Deep" strength is labelled "about four times slower", but that was not timed on an idle laptop.
- Retry works by dragging or clicking, not by keyboard.
- Not tested on a real phone. The analysis uses fewer engines and half the budget there.
- `scripts/.cache/` (your downloaded games, test data, calibration data) is not in git. It exists only
  on this laptop; the scripts rebuild it.

## How to run it

```
npm install
npm run dev          # http://localhost:5173
npm test
npm run lint
npm run typecheck
npm run build
```

Timings: `npm run build`, then `npm run preview` in one terminal and this in another (Git Bash):

```
APP_URL=http://localhost:4173 npm run perf -- http://localhost:4173 3
```
