<p align="center">
  <img src="apps/web/public/icon.svg" width="104" alt="">
</p>

<h1 align="center">Xadrez</h1>

<p align="center"><b>Free, unlimited game reviews for your chess games, from chess.com and Lichess.</b></p>

<p align="center">
See where a game was won and lost. In the browser, with no server and no account.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/TypeScript-6-3178C6" alt="TypeScript 6">
  <img src="https://img.shields.io/badge/React-Vite-149ECA" alt="React and Vite">
  <img src="https://img.shields.io/badge/engine-Stockfish%2019-2876A6" alt="Stockfish 19">
  <img src="https://img.shields.io/badge/built%20with-Claude%20Code-D97757" alt="Built with Claude Code">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0--or--later-6B7280" alt="License: AGPL-3.0-or-later"></a>
</p>

<p align="center">
  <a href="https://xadrez-review.vercel.app/"><b>Open the app</b></a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#how-good-are-the-numbers">How good are the numbers?</a> ·
  <a href="#run-it">Run it</a>
</p>

<p align="center">
  <a href="https://xadrez-review.vercel.app/"><img src="docs/images/film.webp" alt="A tour of the app: a game is analysed in seconds, its blunder explained and retried, then the analysis" width="100%"></a>
</p>

<table>
<tr>
<td width="50%" valign="top"><img src="docs/images/retry.webp" alt="Retry: a hint, then the better move is found" width="100%"><br><b>Retry</b><br><sub>Go back to a mistake and find the better move, with hints.</sub></td>
<td width="50%" valign="top"><img src="docs/images/analysis.webp" alt="Analysis: a move is tried on the board while the engine shows its lines" width="100%"><br><b>Analysis</b><br><sub>Try your own moves next to the engine's three best lines.</sub></td>
</tr>
<tr>
<td width="50%" valign="top"><img src="docs/images/summary.jpg" alt="Summary: accuracy, move labels and estimated Elo of both players" width="100%"><br><b>Summary</b><br><sub>Accuracy, labels from Brilliant to Blunder, and an estimated Elo.</sub></td>
<td width="50%" valign="top"><img src="docs/images/games.jpg" alt="The game list, with the accuracy of the games that are analysed already" width="100%"><br><b>My games</b><br><sub>All your games in one list, and many of them analysed in the background. A click on a name shows that player's games.</sub></td>
</tr>
</table>

<p align="center">
  <img src="docs/images/phone.jpg" alt="The summary, the review and the analysis on a phone" width="100%"><br>
  <b>Made for phones too</b><br>
  <sub>And after one visit, it also works offline.</sub>
</p>

<p align="center"><sub>
The real app, with public games of Hikaru Nakamura from chess.com's API. The players have no connection to this project.
</sub></p>

## How it works

```mermaid
flowchart LR
  A[chess.com or Lichess API<br/>or a pasted PGN] --> B[First look<br/>20k nodes a position]
  B --> C[Real search<br/>150k nodes, or 500k in Deep]
  B -. on screen after about 1 s .-> D
  C --> D[Accuracy<br/>Move labels<br/>Estimated Elo]
  D --> E[Summary<br/>and review]
  C --> F[(IndexedDB)]
  F --> D
```

- **Fast.** Up to 11 copies of Stockfish (WebAssembly) share a game: a first look after about a second, and a 40-move
  game finished in about 5 on a laptop, in Fast.
- **Repeatable.** The same game always gets the same result. Phones search half as much, so theirs can differ a little.
- **No ratings? No problem.** For a pasted game without them, [Maia-3](https://github.com/CSSLab/maia3), a model trained
  on human games, estimates them from the moves, also in the browser.

## How good are the numbers?

chess.com's formulas are secret, so these are fitted to resemble them, then measured on games the fit had not seen:

| **87.7%**                 | **3.2 points**                         | **143 points**                |
| ------------------------- | -------------------------------------- | ----------------------------- |
| of moves get its label \* | average distance from its accuracy     | average distance from its Elo |
| <sub>21 new games</sub>   | <sub>392 players from test games</sub> | <sub>20 new games</sub>       |

<sub>\* Counting Brilliant, Great, Mistake and Blunder, with every other label as one group.</sub>

Ideas that did not hold up on new games were left out. [CALIBRATION.md](docs/CALIBRATION.md) has every measurement.

<details>
<summary><b>How each number is made</b></summary>

- **Move labels** come from the share of winning chances a move gives up. Brilliant, Great and Miss have extra rules.
  **Best** is the engine's choice, or a move that gives up less than 0.5% win chance, which is less than the noise of a
  search. **Forced** is the only legal move.
- **Accuracy** scores every move 100 minus a penalty for the winning chances it gives up: little for small losses, a lot
  for big ones. Bad moves count for more in the game's average, and forced moves do not count.
- **Estimated Elo** says how well someone played in this game. It starts from their real rating and goes up or down with
  the accuracy, which counts for less in a lost position. It is rounded to the nearest 50.

</details>

<details>
<summary><b>Known limits</b></summary>

- In a pasted game without ratings, the estimated Elo is about 280 points away from chess.com's. Games with fewer than
  15 moves per side are marked as unreliable.
- The estimated Elo of a Lichess game is on Lichess's own rating scale. It was only measured on chess.com games.
- Lichess has no profile pictures, so its players show a pawn.
- The estimated Elo stops at 3000, so the strongest players all get the same number.
- chess.com repeats an answer for up to 30 minutes, so a game that just ended can take a while to appear.
- Pasted games are not added to the list.
- Clearing the browser's data deletes the saved analyses. They can be made again.

</details>

## Run it

Needs Node 22 or newer.

```bash
npm install
npm run dev          # http://localhost:5173
```

<details>
<summary><b>All commands</b></summary>

| Command             | What it does                                                    |
| ------------------- | --------------------------------------------------------------- |
| `npm test`          | Unit tests                                                      |
| `npm run lint`      | ESLint                                                          |
| `npm run typecheck` | TypeScript                                                      |
| `npm run build`     | Production build in `apps/web/dist`                             |
| `npm run preview`   | Serves that build on http://localhost:4173                      |
| `npm run perf`      | Times the list and an analysis; needs `npm run preview` running |
| `npm run openings`  | Rebuilds the opening book                                       |

</details>

<details>
<summary><b>Structure and notes</b></summary>

```
packages/core/   the chess logic, without any UI: PGN, engine protocol, accuracy, labels, explanations, Elo
                 (thresholds in src/config.ts)
apps/web/        the app (Vite, React)
  src/App.tsx      the page
  src/library/     the game list and the sync with chess.com and Lichess
  src/analysis/    running the engine over a game, or over many in the background
  src/engine/      Stockfish in web workers
  src/elo/         the rating model
  src/review/      board, summary and move-by-move review
  src/storage/     IndexedDB
scripts/         calibration, timing, screenshots, icons and the opening book
docs/            notes for working on the app
```

The calibration scripts keep their data in `scripts/.cache`, which is not in git because it holds real games.

| Notes                                 |                                      |
| ------------------------------------- | ------------------------------------ |
| [DESIGN.md](docs/DESIGN.md)           | How the app should look and behave   |
| [CALIBRATION.md](docs/CALIBRATION.md) | Every measurement behind the numbers |

</details>

## Credits and license

Built with [Stockfish](https://stockfishchess.org/), [Maia-3](https://github.com/CSSLab/maia3), and the Merida pieces,
wood board and opening names from [Lichess](https://github.com/lichess-org). [CREDITS.md](CREDITS.md) lists every author
and licence.

Licensed under [AGPL-3.0-or-later](LICENSE). Not affiliated with or endorsed by chess.com or Lichess. Their logos belong to them,
are not under that licence, and only name the two sites.
