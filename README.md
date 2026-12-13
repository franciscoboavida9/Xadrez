# chess-review

A personal game review for chess.com games, in the style of chess.com's own: accuracy, move labels
(Brilliant to Blunder), an eval graph, short explanations and an estimated Elo per player.

Everything runs in the browser. Games come from chess.com's public API, Stockfish and Maia-3 run on
your own computer, and results are saved in that browser only. There is no server and no account.

## Run it

Needs Node 22 or newer.

```
npm install
npm run dev          # http://localhost:5173
```

The game list syncs when the app opens. Change the username under Settings, or use "Paste PGN" for
any other game.

| Command             | What it does                                                    |
| ------------------- | --------------------------------------------------------------- |
| `npm test`          | Unit tests                                                      |
| `npm run lint`      | ESLint                                                          |
| `npm run typecheck` | TypeScript                                                      |
| `npm run build`     | Production build in `apps/web/dist`                             |
| `npm run preview`   | Serves that build on http://localhost:4173                      |
| `npm run perf`      | Times the list and an analysis; needs `npm run preview` running |
| `npm run bench`     | Compares search budgets                                         |
| `npm run openings`  | Rebuilds the opening book                                       |

## How it is organised

- `packages/core`: the chess logic, without any UI. PGN, engine protocol, accuracy, move labels,
  explanations and the Elo estimate. Thresholds are in `config.ts`.
- `apps/web`: the app (Vite, React, Tailwind).
  - `library/`: game list, sync, trends.
  - `analysis/`: the queue that runs the engine and saves results.
  - `review/`: the review screen. Shared parts at the top level, one folder per design in `designs/`.
  - `storage/`: IndexedDB.
- `scripts`: calibration, timing and screenshot tools. Their data goes to `scripts/.cache`, which is
  not in git because it holds real games.

## How the numbers are made

- **Accuracy** follows Lichess's formula, so it differs from chess.com's.
- **Move labels** come from the share of winning chances a move gives up. Brilliant, Great and Miss
  have extra rules, because chess.com's are secret.
- **Estimated Elo** asks Maia-3, a model of how people play, which rating explains the moves best. A
  small formula fitted to real games turns that into a chess.com rating. If Maia-3 cannot run, the
  engine's numbers are used.

To fit the Elo formula again, for example after changing the engine or its budget:

```
npm run calibrate:analyse -- 260 6    # 260 games, 6 engines; can be stopped and resumed
npx tsx scripts/fit.ts                # writes packages/core/src/elo/model.json
```

Delete `scripts/.cache/analysed.jsonl` first if the engine settings changed.

## Known limits

- One game says little about a player's strength, so treat the Elo as a rough figure. Games with
  fewer than 15 moves per side are marked as unreliable.
- "Retry" works with the mouse or touch, not with the keyboard.
- Clearing the browser's data deletes the saved analyses. Settings has a backup export and import.

## Licences

The app includes work under licences that are stricter than the MIT `LICENSE` in this repo. That is
fine while the repo and the app are private. Sort this out before making either of them public.

| Part                                   | Licence      | Source                                                                      |
| -------------------------------------- | ------------ | --------------------------------------------------------------------------- |
| Stockfish 19 (lite, single-threaded)   | GPL-3.0      | `stockfish` on npm                                                          |
| Maia-3 (5M model, converted to ONNX)   | AGPL-3.0     | [CSSLab/maia3](https://github.com/CSSLab/maia3)                             |
| Chess pieces (cburnett, Colin Burnett) | GPL-2.0+     | [lichess-org/lila](https://github.com/lichess-org/lila)                     |
| Opening names                          | CC0          | [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) |
| Flags                                  | MIT          | `flag-icons` on npm                                                         |
| Board component                        | MIT          | `react-chessboard` on npm                                                   |
| chess.js                               | BSD-2-Clause | `chess.js` on npm                                                           |

The move icons and colours are our own. Nothing is taken from chess.com.
