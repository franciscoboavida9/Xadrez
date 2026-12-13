# Handoff, 13 December 2026

> **This branch is parked.** It holds the full app, before it was cut down to a simple MVP on
> `mvp-simplify`. `BACKLOG.md` on that branch lists what is here. Bring features back one at a time;
> do not merge this branch into `main`.
>
> Done since the notes below were written: steps 1 and 3 and most of 4 (see "Checked on 13 December"),
> the corrections in `SPEC.md`, the README, and tests for the Elo estimate. Still open: the Elo refit,
> `COMPARISON.md` and new screenshots.

## Checked on 13 December

- Timings with the laptop nearly idle (3 runs, production build): list 0.41 s, full analysis of a
  40-move game 6.8 s, opening it again 0.87 s. These replace the "Now" column below.
- In a browser: Retry by click and drag in all three designs, keyboard order, class badge above the
  arrows, batch pause/resume/cancel, "Load more". Fixed: Retry ignored a click made during the
  slide animation and let you pick up the opponent's pieces.
- Live chess.com sync works and unchanged months come back as 304. Avatars and flags were not checked
  live.
- The Elo calibration run writes to `scripts/.cache/analysed.jsonl` (only on this laptop) and can be
  resumed with `npm run calibrate:analyse -- 260 6`. `scripts/fit.ts` then refits the model.

**Start here in a new session.** Then read `DESIGN_BRIEF.md` (Francisco's own words on the design)
and `SPEC.md` (the original request; see the corrections below).

**Branches:** `build/v1` was merged into `main` (PR #1), and both hold the same files. Continue on a
new branch from `origin/main`; the local `main` is behind, so fetch first. Nothing is deployed.

**How Francisco wants to work:** short explanations, sensible decisions without many questions, and
everything verified before it is called done. Francisco commits, opens PRs and merges: leave work
staged on a branch with a commit message ready. Ask before deploying.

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

## Background for the next steps

**Performance goals (from Francisco).** List instant from saved games; only the current month fetched
on open; older months lazily; the list never starts engine work except quietly preparing the newest
game. Analysis of a 40-move game in 5-8 s at most, with a live summary while it runs. "Deep" as an
option. Batch analysis opt-in, pausable and never slowing the open game. Saved games open in under
1 s. Less work on phones. Optional and not built: quietly re-checking key moments more deeply after
the fast pass. Report numbers before and after.

**Corrections to put in `SPEC.md`**

- One app with three review designs replaces the three prototypes; npm workspaces replace pnpm.
- Maia-2 puts everyone under 1100 in one group, and 81% of the player ratings in these games are
  below that. Maia-3 covers 600-2600 and runs in the browser, so no Python service is needed.
- Hosting claims: Vercel can run PyTorch, Hugging Face Docker Spaces need a paid plan, and Render's
  free tier has 512 MB.
- Vercel's free plan can protect every URL with a login ("All Deployments").
- chess.com can be called straight from the browser. A custom `If-None-Match` header is refused (403),
  so the browser's own cache handles ETags. Browsers cannot set a useful `User-Agent`.
- One engine needs about two minutes per game at depth 16, so several run side by side. Searches have
  a node budget instead of a depth, and the second-best move is only looked up where it matters.
- Lichess accuracy adds 1 point per move (capped at 100) and caps evaluations at 1000 centipawns.
- chess.com also adjusts its labels by player rating, so ours will not always match.
- The history has 3,285 games: 18 variants are skipped, and 1,041 have chess.com's own accuracy.

**For `COMPARISON.md`:** chess.com's numbers for the game against Shimm38
(`b8d10978-f6d5-11f1-9337-ac181801000f`) are accuracy 96.48 / 85.81 and game rating 1750 / 1600; the
real ratings are 955 / 938. Ours gave accuracy 95.3 / 77.6.

**Search budgets** (8 games against a 1.5M-node reference, CPU busy): 100k nodes agreed on good or bad
moves 95% of the time, 150k (the "Fast" setting) 96%, 500k ("Deep") 96%. The exact label agreed 73%,
76% and 84%.

**Known limits of the designs**

- A: the first brilliant found during an analysis adds a table row.
- B: at 1366x768 the summary scrolls inside its panel, so the Elo starts below the fold.
- C: uses the Bahnschrift font, which only Windows has; the fallback is untested elsewhere.
- All: on a phone the summary hides the board until the review starts.

**Tips for working on it**

- chess.com blocks headless browsers, so `scripts/browser.ts` replays saved games. Do not disguise the
  browser; test live sync in a visible window.
- Sample games: `scripts/.cache/seed.json` holds four analysed ones (ids in `AGENT_GUIDE.md`, the
  arguments for `scripts/seed.ts`). `scripts/perf.ts` and `scripts/shot.ts` need that file.
- `scripts/.cache/analysed-d16.jsonl` is calibration data from the old engine settings. Do not mix it
  with the new run, which writes `analysed.jsonl`.
- Stopping a background script can leave its engine processes running. Check for leftover `node`
  processes before timing anything.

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
