# Xadrez (chess-review)

A personal game review for chess.com games that runs entirely in the browser: no server, no account.
TypeScript monorepo, Vite and React. Live on Vercel; every push to `main` deploys.

Where things stand, how the analysis works and what to watch out for is in the handoff, loaded here:

@docs/HANDOFF.md

Read these when the task touches them:

- `docs/DESIGN.md`: before changing how anything looks.
- `docs/CALIBRATION.md`: before changing accuracy, labels, Elo or the search. It is long; search it.
- `docs/BACKLOG.md`: before building a feature. It may already exist on `parked/extra-features`.
- `docs/PROMPTING.md`: Francisco's guide to asking, when the way of working is the topic.
- `README.md`: folder layout, all commands, credits for every asset.

## Working on it

- Start a branch from `origin/main` (`ui/…`, `fix/…`, `docs/…`, `perf/…`), commit and push it. Ask before
  merging to `main`, because that deploys. `gh` is not installed.
- Keep it small: fewer features done well. Look for existing code before adding a helper, and don't add
  options nobody asked for.
- No explanatory text or badges in the UI. A control shows by itself that it worked (Save → Saved).
- The repo stays private and the app is only for friends. Don't propose going public.
- New assets must be open-licensed, with their credit in `README.md`.
- When something here or in `docs/` stops being true, change it in the same branch.

## Spending few tokens

Francisco is on the Pro plan.

- Work in the main chat. Start an agent only for a big search or a review, one at a time, and say why. When Francisco
  asks for "agents" or "a team", use the fewest that do the job.
- If a bigger request does not say when it is done, or leaves out something that changes the solution (which device,
  which browser), ask that first, in one message. Small fixes need no questions and no plan.
- When Francisco gives the same instruction a second time, offer to make it a rule or a skill.
- When a new topic starts in a long chat, suggest `/wrap-up` and `/clear`.

## Checks before pushing

They don't depend on each other, so run them side by side:

```
npm run typecheck
npm run lint
npm test
npx prettier --check --end-of-line auto .
```

GitHub runs the same four on every push (`.github/workflows/checks.yml`).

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
- The game list shows only months that are loaded, not the whole history.
- `npm run dev -- --port …` does not reach Vite through the workspace: it then serves the wrong folder.
  Plain `npm run dev` uses port 5173.
- Never delete anything in `scripts/.cache` without asking: some of it cannot be made again.
