# Backlog

Features that were built and then taken out for the MVP. Nothing is lost: all of it is on the branch
**`parked/extra-features`**. Decide per item whether it comes back.

To bring one back, start a branch from `main` and copy only the files you need:

```
git checkout parked/extra-features -- <path>
```

Do not merge the parked branch as a whole: that would undo the MVP. The app was simplified since, so
most items need some rework to fit in again.

## Saved for later (24 December 2026)

Left out on purpose when the Review and Analysis tabs were built. Francisco wants to look at these again:

- **Retry:** find the better move yourself after a mistake. Suggested as the next one. An older version is on the
  parked branch (see "Review" below), from before pieces could be moved in the review.
- **Hints** while retrying.
- **Engine settings** in the analysis: how many lines, how deep.
- **Saving the lines you try.** Now they are gone when the game is closed.
- **Drawing arrows** on the board.
- **Moving pieces with the keyboard.**

Small things seen while testing, not fixed:

- 60 presses of the right arrow key without any pause give a React error (#185) in the console. The page keeps
  working, and it was there before the tabs. At 30 ms per press it does not happen.
- If Best is the beginning of a longer line you tried, both are listed while it is open.

## Game list and statistics

| Feature                                      | State | Where on the parked branch                               |
| -------------------------------------------- | ----- | -------------------------------------------------------- |
| Trend charts (accuracy and Elo over time)    | Works | `apps/web/src/library/Trends.tsx`                        |
| Worst blunders this month                    | Works | `apps/web/src/library/LibraryPage.tsx` (`WorstBlunders`) |
| Filters: colour, opening                     | Works | `apps/web/src/library/LibraryPage.tsx`                   |
| Elo of analysed games in the list            | Works | `apps/web/src/library/LibraryPage.tsx` (`GameRow`)       |
| "Load full history"                          | Works | `apps/web/src/library/LibraryPage.tsx`, `sync.ts`        |
| Batch analysis with pause, resume and cancel | Works | `apps/web/src/analysis/queue.ts`, `BatchPanel`           |
| Backup export and import                     | Works | `apps/web/src/SettingsPage.tsx`, `storage/indexeddb.ts`  |

## Review

| Feature                                           | State                                     | Where on the parked branch                      |
| ------------------------------------------------- | ----------------------------------------- | ----------------------------------------------- |
| Retry: find the better move yourself              | Works with the mouse, not with a keyboard | `apps/web/src/review/useReview.ts`, `Board.tsx` |
| "Next key moment" button                          | Works                                     | `apps/web/src/review/useReview.ts` (`keyPlies`) |
| Design B, library: light, dashboard-like          | Works                                     | `apps/web/src/review/designs/library/`          |
| Design C, maia: gradients, Elo as the hero number | Works; its font only exists on Windows    | `apps/web/src/review/designs/maia/`             |

## Never built

- Quietly re-checking key moments more deeply after the fast analysis.

## Looked at and rejected

- Preparing the newest game while the list is on screen: another game opened meanwhile took 18% longer
  (`CALIBRATION.md`).
- Rust: only about 5% of the analysis time is outside the engine. A native engine would be faster, but needs
  a program installed next to the browser. WebGPU gains almost nothing on a rating model this small, and a
  Raspberry Pi 5 is no faster than the laptop.
