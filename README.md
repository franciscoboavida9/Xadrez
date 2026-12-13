# chess-review

A personal game review for chess.com games, in the style of chess.com's own: accuracy, move labels
(Brilliant to Blunder), an eval graph, short explanations and an estimated Elo per player.

One page: the board on the left, and a panel on the right with your recent games. Click one to have it
analysed, then step through it.

Everything runs in the browser. Games come from chess.com's public API, Stockfish runs on your own
computer, and results are saved in that browser only. There is no server and no account.

This is a deliberately small first version. `BACKLOG.md` lists what was built and set aside.

## Run it

Needs Node 22 or newer.

```
npm install
npm run dev          # http://localhost:5173
```

The game list syncs when the app opens. Change the username with the settings button, or use "Paste
PGN" for any other game.

| Command             | What it does                                                    |
| ------------------- | --------------------------------------------------------------- |
| `npm test`          | Unit tests                                                      |
| `npm run lint`      | ESLint                                                          |
| `npm run typecheck` | TypeScript                                                      |
| `npm run build`     | Production build in `apps/web/dist`                             |
| `npm run preview`   | Serves that build on http://localhost:4173                      |
| `npm run perf`      | Times the list and an analysis; needs `npm run preview` running |
| `npm run openings`  | Rebuilds the opening book                                       |

## How it is organised

- `packages/core`: the chess logic, without any UI. PGN, engine protocol, accuracy, move labels,
  explanations and the Elo estimate. Thresholds are in `config.ts`.
- `apps/web`: the app (Vite, React, Tailwind).
  - `App.tsx`: the page.
  - `library/`: the game list and the sync with chess.com.
  - `analysis/`, `engine/`: running Stockfish over a game.
  - `review/`: board, summary and move-by-move review.
  - `storage/`: IndexedDB.
- `scripts`: timing and screenshot tools. Their data goes to `scripts/.cache`, which is not in git
  because it holds real games.

## How the numbers are made

- **Accuracy** follows Lichess's formula, so it differs from chess.com's.
- **Move labels** come from the share of winning chances a move gives up. Brilliant, Great and Miss
  have extra rules, because chess.com's are secret.
- **Estimated Elo** starts from the player's real rating and moves it up or down, depending on how the
  accuracy in this game compares with what is typical at that rating. It says how well someone played
  this game, not how strong they are.

## Known limits

- The Elo needs the players' ratings, so a pasted PGN without them gets no estimate. Games with fewer
  than 15 moves per side are marked as unreliable.
- Games opened with "Paste PGN" are not added to the list.
- Clearing the browser's data deletes the saved analyses. They can be made again.

## Licences

The app includes work under licences that are stricter than the MIT `LICENSE` in this repo. That is
fine while the repo and the app are private. Sort this out before making either of them public.

| Part                                 | Licence      | Source                                                                      |
| ------------------------------------ | ------------ | --------------------------------------------------------------------------- |
| Stockfish 19 (lite, single-threaded) | GPL-3.0      | `stockfish` on npm                                                          |
| Opening names                        | CC0          | [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) |
| Flags                                | MIT          | `flag-icons` on npm                                                         |
| Board component                      | MIT          | `react-chessboard` on npm                                                   |
| chess.js                             | BSD-2-Clause | `chess.js` on npm                                                           |

The look copies chess.com on purpose: its dark greys, its move signs, and a wood board and pieces
modelled on its wood theme. No chess.com files are used: `npm run wood` draws the board and pieces, and
the move signs are in `classes.tsx`. It is still a close imitation, so it needs a look of its own before
the app is shared.
