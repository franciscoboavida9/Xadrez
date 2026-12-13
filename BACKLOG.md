# Backlog

Features that were built and then taken out for the MVP. Nothing is lost: all of it is on the branch
**`parked/extra-features`**. Decide per item whether it comes back.

To bring one back, start a branch from `main` and copy only the files you need:

```
git checkout parked/extra-features -- <path>
```

Do not merge the parked branch as a whole: that would undo the MVP. The app was simplified since, so
most items need some rework to fit in again.

## Game list and statistics

| Feature                                        | State | Where on the parked branch                               |
| ---------------------------------------------- | ----- | -------------------------------------------------------- |
| Trend charts (accuracy and Elo over time)      | Works | `apps/web/src/library/Trends.tsx`                        |
| Worst blunders this month                      | Works | `apps/web/src/library/LibraryPage.tsx` (`WorstBlunders`) |
| Filters: time control, colour, opening         | Works | `apps/web/src/library/LibraryPage.tsx`                   |
| Accuracy and Elo of analysed games in the list | Works | `apps/web/src/library/LibraryPage.tsx` (`GameRow`)       |
| "Load full history"                            | Works | `apps/web/src/library/LibraryPage.tsx`, `sync.ts`        |
| Batch analysis with pause, resume and cancel   | Works | `apps/web/src/analysis/queue.ts`, `BatchPanel`           |
| Preparing the newest game in the background    | Works | `LibraryPage.tsx` (`useSync`)                            |
| Backup export and import                       | Works | `apps/web/src/SettingsPage.tsx`, `storage/indexeddb.ts`  |

## Review

| Feature                                           | State                                     | Where on the parked branch                      |
| ------------------------------------------------- | ----------------------------------------- | ----------------------------------------------- |
| Retry: find the better move yourself              | Works with the mouse, not with a keyboard | `apps/web/src/review/useReview.ts`, `Board.tsx` |
| "Next key moment" button                          | Works                                     | `apps/web/src/review/useReview.ts` (`keyPlies`) |
| Design B, library: light, dashboard-like          | Works                                     | `apps/web/src/review/designs/library/`          |
| Design C, maia: gradients, Elo as the hero number | Works; its font only exists on Windows    | `apps/web/src/review/designs/maia/`             |

## Estimated Elo

| Feature                      | State                                                   | Where on the parked branch                                               |
| ---------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------ |
| Maia-3 plus a fitted formula | Works; adds a 12 MB download. Needs a refit (see below) | `packages/core/src/elo/`, `apps/web/src/elo/`, `apps/web/public/models/` |
| Calibration scripts          | Work                                                    | `scripts/analyse.ts`, `scripts/fit.ts`, `scripts/export_maia.py`         |
| Search budget comparison     | Works                                                   | `scripts/budget.ts`                                                      |

Average distance from the real rating, on 260 games (520 players) the models had not seen:

| Method                                    | Error, in points |
| ----------------------------------------- | ---------------- |
| Guessing the average for the time control | 267              |
| Formula on accuracy and mistakes, no Maia | 248              |
| Maia-3 plus a small formula               | 163              |

So Maia is the one to bring back if the estimate should not depend on the real rating. The parked
`model.json` is still the older fit on 95 games. To refit, run `npx tsx scripts/fit.ts` on the parked
branch; its input, `scripts/.cache/analysed.jsonl`, exists only on Francisco's laptop.

## Never built

- `COMPARISON.md` with 5 recent games next to chess.com's own numbers.
- Quietly re-checking key moments more deeply after the fast analysis.
- Retry with the keyboard.
