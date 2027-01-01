# Xadrez (chess-review)

A personal game review for games from chess.com and Lichess that runs entirely in the browser: no server, no account.
TypeScript monorepo, Vite and React. Live on Vercel; every push to `main` deploys.

Read these when the task touches them:

- `docs/DESIGN.md`: before changing how anything looks.
- `docs/CALIBRATION.md`: before changing accuracy, labels, Elo or the search. It is long; search it.
- `README.md`: folder layout and all commands. `CREDITS.md`: credits for every asset.

## Working on it

- Start a branch from `origin/main` (`ui/…`, `fix/…`, `docs/…`, `perf/…`), commit and push it.
- Merging to `main` deploys. Small changes and logic changes: merge without asking once all checks pass, then say what
  went live. Ask first for UI changes, bigger tasks and decisions, and when in doubt. Never open a PR.
- Check the current branch before every commit and merge. If another session is using this folder, work in a git
  worktree, and never switch the branch here.
- Keep it small: fewer features done well. Look for existing code before adding a helper, and don't add
  options nobody asked for.
- Fixing a bug: first a test that fails because of it, then the fix. Where a test can't reach it, show the bug another
  way first.
- No explanatory text or badges in the UI. A control shows by itself that it worked (Save → Saved).
- New assets must be open-licensed, with their credit in `CREDITS.md`. The only exceptions are the logos of chess.com and
  Lichess, unchanged, to name the two sites.
- When something here or in `docs/` stops being true, change it in the same branch.
- When a visible feature is added, changed or removed, update the text of `README.md` in the same branch. Its images and
  film (`npx tsx scripts/readme-shots.ts <part>`) only when asked: they cost too much to redo every time.
- The names of real opponents never go into a file or an image. The README shows games of famous players only.

## Checks before pushing

They don't depend on each other, so run them side by side:

```
npm run typecheck
npm run lint
npm test
npx prettier --check --end-of-line auto .
```

GitHub runs the same four on every push (`.github/workflows/checks.yml`). Before them it looks for passwords and keys in
all commits (gitleaks), and after them it opens the built site with a made-up game (`scripts/site-check.ts`, after
`npm run build`).

For anything visible, also look at it in a real browser at 1440x1000, 1366x768 and 390x844. With
`npm run dev` running:

```
npx tsx scripts/shot.ts <file.png> [desktop|laptop|mobile] [game id or -] [button to click]...
```

It replays saved games from `scripts/.cache`. For longer flows, write a temporary script on top of
`openApp` in `scripts/browser.ts`, and delete it afterwards.

## Easy to get wrong

- Win chances are 0-100, a move's loss is 0-1, and scores are centipawns or a mate.
- `reviewGame` runs on every render, so nothing slow belongs in it.
- The same name can be two people: on Lichess a player is "lichess:name" in the code (`library/sites.ts`).
- The game list shows only months that are loaded, not the whole history.
- `npm run dev -- --port …` does not reach Vite through the workspace: it then serves the wrong folder.
  Plain `npm run dev` uses port 5173.
- Never delete anything in `scripts/.cache` without asking: some of it cannot be made again.
