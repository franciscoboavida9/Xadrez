# chess-review

The app is called **Xadrez**: a personal game review for chess.com games, in the style of
chess.com's own: accuracy, move labels (Brilliant to Blunder), an eval graph, short explanations and an
estimated Elo per player.

**Live:** https://chess-review-two-blue.vercel.app/

The board is on the left, and a panel on the right has your recent games. Click one to have it
analysed, then step through it. The review plays the moves that explain a mistake and lets you look for
a better one, and in the analysis you try your own moves with the engine beside you. A second tab,
Progress, analyses many games and shows your accuracy, Elo and worst blunders over time.

Everything runs in the browser. Games come from chess.com's public API, Stockfish runs on your own
computer, and results are saved in that browser only. There is no server and no account, and after the
first visit it also works without internet.

This is a deliberately small first version. `docs/BACKLOG.md` lists what was built and set aside.

## Run it

Needs Node 22 or newer.

```
npm install
npm run dev          # http://localhost:5173
```

The game list syncs when the app opens, and every minute while it is on screen. Change the username with the
settings button, or use "Paste PGN" for any other game.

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
- `apps/web`: the app (Vite, React).
  - `App.tsx`: the page.
  - `library/`: the game list, Progress and the sync with chess.com.
  - `analysis/`, `engine/`: running Stockfish over a game.
  - `elo/`: the rating model.
  - `review/`: board, summary and move-by-move review.
  - `storage/`: IndexedDB.
- `scripts`: the calibration behind the accuracy, labels and Elo, and tools for timing, screenshots, icons
  and the opening book. Their data goes to `scripts/.cache`, which is not in git because it holds real
  games.
- `docs`: notes for working on the app.
  - `HANDOFF.md`: where things stand and what to know. Start here.
  - `DESIGN.md`: how the app should look and behave.
  - `CALIBRATION.md`: every measurement behind the numbers.
  - `BACKLOG.md`: what was set aside, and what was rejected.

## How the numbers are made

- **Accuracy** is made to resemble chess.com's, whose formula is secret. Every move scores 100 minus a
  penalty for the winning chances it gives up: little for small losses, a lot for big ones. Bad moves
  count for more in the game's average, and moves with only one legal reply do not count at all, as on
  chess.com. The three constants are fitted on games with chess.com's own numbers; on other recent games
  the result is about 3.2 points off on average.
- **Move labels** come from the share of winning chances a move gives up. Brilliant, Great and Miss
  have extra rules, because chess.com's are secret.
- **Best** is the engine's choice, or a move that gives up less than 0.5% win chance, which is less than
  the noise of a search. Analysing a game again gives exactly the same result.
- **Estimated Elo** says how well someone played in this game. It starts from their real rating and goes up or down with
  the accuracy, which counts for less in a lost position. It is fitted to resemble chess.com's Game Rating, whose formula
  is secret. In a pasted game without ratings, Maia-3, a model trained on human games, first estimates a rating from the
  moves. The result is rounded to the nearest multiple of 50.

`docs/CALIBRATION.md` has the measurements behind these choices.

## Known limits

- The estimated Elo is about 150 points away from chess.com's Game Rating on average, and about 280 in a pasted game
  without ratings. Games with fewer than 15 moves per side are marked as unreliable.
- Games opened with "Paste PGN" are not added to the list.
- Clearing the browser's data deletes the saved analyses. They can be made again.

## Credits

**Artwork**

| Asset                | Author                                                                                                                      | Licence                                                | Source                                                                                                                                         |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Merida chess pieces  | Armando Hernandez Marroquin                                                                                                 | [GPL-2.0+](https://www.gnu.org/licenses/gpl-2.0.txt)   | [lila, `public/piece/merida`](https://github.com/lichess-org/lila/tree/eab0a91b911ee3ff50b29743fe017000c4e68932/public/piece/merida)           |
| Wood board (`wood4`) | The lila authors and [pirouetti](https://lichess.org/@/pirouetti)                                                           | [AGPL-3.0+](https://www.gnu.org/licenses/agpl-3.0.txt) | [lila, `public/images/board`](https://github.com/lichess-org/lila/blob/eab0a91b911ee3ff50b29743fe017000c4e68932/public/images/board/wood4.jpg) |
| Other list symbols   | Dave Gandy (Font Awesome), GitHub (Octicons), Webalys, Zurb, Daniel Bruce, Shapemade, Sergey Shmidt and the Lichess authors | OFL, MIT, CC BY 3.0, AGPL-3.0+                         | [lila, `public/font/lichess.sfd`](https://github.com/lichess-org/lila/blob/bff9db79cce913d533b9062120d488bd2eba7cc7/public/font/lichess.sfd)   |
| Blitz symbol         | Microsoft                                                                                                                   | MIT                                                    | [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons), `flash-24-filled`                                                |
| Rapid symbol         | Kenan Gündoğan                                                                                                              | MIT                                                    | [Fontisto](https://github.com/kenangundogan/fontisto), `stopwatch`                                                                             |
| Flags                | Panayiotis Lipiridis                                                                                                        | MIT                                                    | `flag-icons` on npm                                                                                                                            |

The Lichess pieces and board are unmodified copies; the symbols are taken from its icon font and
converted to SVG, and the bullet has rounder corners and a new highlight. Their authors and licences are as listed in lila's
[COPYING.md](https://github.com/lichess-org/lila/blob/eab0a91b911ee3ff50b29743fe017000c4e68932/COPYING.md), checked on 13 December 2026.

**Software and data**

| Part                                 | Author                                                                 | Licence      | Source                                                                      |
| ------------------------------------ | ---------------------------------------------------------------------- | ------------ | --------------------------------------------------------------------------- |
| Stockfish 19 (lite, single-threaded) | The Stockfish developers; JavaScript port by Nathan Rugg and Chess.com | GPL-3.0      | `stockfish` on npm                                                          |
| Maia-3 (5M, rating model)            | CSSLab, University of Toronto                                          | AGPL-3.0     | [CSSLab/maia3](https://github.com/CSSLab/maia3)                             |
| ONNX Runtime                         | Microsoft                                                              | MIT          | `onnxruntime-web` on npm                                                    |
| Opening names                        | Lichess                                                                | CC0          | [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) |
| Board component                      | Ryan Gregory                                                           | MIT          | `react-chessboard` on npm                                                   |
| React, React Router                  | Meta; Remix Software and Shopify                                       | MIT          | `react`, `react-dom`, `react-router` on npm                                 |
| Dexie (browser database)             | David Fahlander                                                        | Apache-2.0   | `dexie` on npm                                                              |
| dnd-kit (dragging the pieces)        | Claudéric Demers                                                       | MIT          | `@dnd-kit/core` on npm, with `react-chessboard`                             |
| chess.js                             | Jeff Hlywa                                                             | BSD-2-Clause | `chess.js` on npm                                                           |

Because of the GPL and AGPL parts, the app as a whole is under AGPL-3.0-or-later (`LICENSE`), and
the settings link to its source: anyone using the app must be able to get the code. The colours and move signs imitate
chess.com's, but no chess.com files are used.
