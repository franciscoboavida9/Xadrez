# Guide for the review-design agents

Read `DESIGN_BRIEF.md` first: it holds Francisco's requirements word for word, and they win over
anything here. Then read these shared files, which you use but do not edit:

- `apps/web/src/review/useReview.ts`: `ctl`, the controller your design receives. It has the screen
  (`summary` / `review`), current move, navigation, autoplay, flip, retry and key moments.
  `headline(ctl)` gives the one-line verdict.
- `apps/web/src/review/Board.tsx`: `BoardPanel` is the whole board column (player bars, clocks,
  eval bar, board, arrows). Always use it.
- `apps/web/src/review/{MoveList,EvalGraph,PlayerBar,classes}.tsx`: move list, graph, `Avatar`,
  `ClassIcon`, `classColor`, `CLASS_LABEL`, `summaryClasses` (always-visible and "show more" rows).
- `apps/web/src/index.css`: CSS variables that the shared parts read. Override them on your root
  element to restyle the board, move list, graph, clocks and class colours.
- `packages/core/src/types.ts`: the data (`ctl.review.stats`, `ctl.elo`, `ctl.game`, ...).

## Rules

- Edit only `apps/web/src/review/designs/<yours>/` and `screenshots/<yours>/`. Keep the exported
  component name. If a shared file needs a change, do not make it: describe it in your report.
- Do not run `git commit`, `git push`, `git add`, `git stash` or `git checkout`. Francisco commits.
- Do not install packages, stop other processes or start another dev server. One already runs at
  http://localhost:5173 and picks up your edits. A long calibration job is using the CPU as well.
- No chess.com assets or look-alikes, no coach character, no emoji as icons. Draw small SVGs.
- TypeScript strict, no `any`. Keep the code simple: split into a few components, no dead code.
- Show accuracy with one decimal, Elo as `≈ 1650`. When `ctl.elo.confidence` is `low`, say in plain
  words that the game is too short for a reliable estimate.
- My side (`ctl.left`) is always on the left, the opponent (`ctl.right`) on the right.
- In the review, offer "Retry" when `ctl.canRetry` is true, and feedback while `ctl.retry` is set.
  Also offer flip board, a way back to the summary, and a jump to the next key moment.
- On desktop (1440x1000 and 1366x768) the whole review screen fits without page scrolling: only the
  move list scrolls. The board must shrink to the height available. On mobile (390x844) the layout
  stacks, nothing overflows sideways, and the navigation buttons stay reachable.
- Everything is usable by keyboard, with visible focus and enough text contrast.

## Checking your work

`scripts/shot.ts` opens the real app headless with four analysed games of Francisco's. Paths have no
leading slash, and extra arguments are button names to click first:

    npx tsx scripts/shot.ts "game/<id>?design=<yours>" screenshots/<yours>/summary-desktop.png
    npx tsx scripts/shot.ts "game/<id>?design=<yours>" out.png mobile "Start Review" "Explain"
    npx tsx scripts/shot.ts "game/<id>?design=<yours>&ply=20" out.png

Games: `b8d10978-f6d5-11f1-9337-ac181801000f` (recent win as White, 96% accuracy),
`104281d3-a5e2-11ee-8c7e-6cfe544c0428` (White, has a brilliant),
`88991218-d101-11ef-bcbd-6cfe544c0428` (Black, 145 half-moves, two brilliants),
`a9c4f99d-f5b5-11f1-9337-ac181801000f` (Black, many misses and blunders).

Look at every screenshot with the Read tool and fix what looks wrong. For anything the script cannot
do, write a throwaway Playwright script outside the repo that imports `scripts/browser.ts`.

Before you report:

1. `npx eslint apps/web/src/review/designs/<yours>` and `npx tsc -p apps/web --noEmit` are clean.
2. You have seen these work in the browser: Start Review, Next, Explain, clicking a move, clicking
   the graph, arrow keys, autoplay, flip (bars swap), retry with a right and a wrong move.
3. `screenshots/<yours>/` holds `summary-desktop.png`, `review-desktop.png`, `review-explain.png`,
   `summary-mobile.png` and `review-mobile.png`.

Report briefly: what you built, what you verified, known limits, and changes you want in shared code.
