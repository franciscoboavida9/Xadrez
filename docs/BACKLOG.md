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

- **Engine settings** in the analysis: how many lines (phone 1-3, PC 1-5), how deep (Quick, Normal, Deep: 1, 3 or 10M
  nodes, 3M is today's). Of two prototypes Francisco liked the one in the settings on the first page, but wants that
  page to stay simple: look at it again another day (25 December).
- **Next key moment**, a button: not now, next to Retry it could get cluttered (25 December). The parked branch has it.

Francisco said no to these (25 December), so don't propose them again: a backup file, moving pieces with the keyboard,
saving the lines you try.

Seen while testing, not fixed: more than 50 fast taps on Next (one every 0.1 s) can print "Maximum update depth exceeded"
in the console, only on the development server. The board library sets its state in an effect for every new position, and
React counts those until one step has settled. The production build does not have that count, and nothing goes wrong.
Run `phone-check.ts` with `npm run preview`, or it fails on this in WebKit.

Seen in the evaluation of 26 December, not fixed: in long won endings a move that keeps the win can be an Inaccuracy or
worse, because the search before it sees a mate and the one after it does not (at most 38 of 1,308 games). Retry then
calls it wrong too. A fix changes the label rules, so it needs new games as a test.

Tried that day and not kept: another order of the search (3% at best), 12 engines instead of 11 (inside the spread), three
workers for Progress (first visit 2 s instead of 7, every later one slower), a smaller hash. The numbers are in
`CALIBRATION.md`.

Smaller things from that evaluation, also open:

- A blunder opened from Progress, then a refresh: the back arrow leads to Games instead of Progress.
- With the keyboard, the focus is lost after Start Review and Best, because the button goes away or is turned off.
- An accuracy that chess.com adds to a game later does not reach the list. It only matters for games not analysed here.
- After a long break from playing, the sync asks chess.com for every empty month, once.
- A browser that blocks all site data shows a blank page instead of an error (simulated).
- After Best, "Analysing this move" shows for about 0.7 s: whether the move is Best, Great or Brilliant needs another search.

## Game list and statistics

Trend charts, worst blunders and analysing many games came back as the Progress tab (25 December).

| Feature                           | State | Where on the parked branch                              |
| --------------------------------- | ----- | ------------------------------------------------------- |
| Elo of analysed games in the list | Works | `apps/web/src/library/LibraryPage.tsx` (`GameRow`)      |
| "Load full history"               | Works | `apps/web/src/library/LibraryPage.tsx`, `sync.ts`       |
| Backup export and import          | Works | `apps/web/src/SettingsPage.tsx`, `storage/indexeddb.ts` |

## Review

| Feature                                           | State                                  | Where on the parked branch                      |
| ------------------------------------------------- | -------------------------------------- | ----------------------------------------------- |
| "Next key moment" button                          | Works                                  | `apps/web/src/review/useReview.ts` (`keyPlies`) |
| Design B, library: light, dashboard-like          | Works                                  | `apps/web/src/review/designs/library/`          |
| Design C, maia: gradients, Elo as the hero number | Works; its font only exists on Windows | `apps/web/src/review/designs/maia/`             |

## Never built

- Quietly re-checking key moments more deeply after the fast analysis.

## Looked at and rejected

- Saving the lines you try: it only complicates things (25 December). They are gone when the game is closed.
- Preparing the newest game while the list is on screen: another game opened meanwhile took 18% longer
  (`CALIBRATION.md`).
- Rust: only about 5% of the analysis time is outside the engine. A native engine would be faster, but needs
  a program installed next to the browser. WebGPU gains almost nothing on a rating model this small, and a
  Raspberry Pi 5 is no faster than the laptop.
