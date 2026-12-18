# Calibration, 13 December 2026, updated 18 December

How well the three numbers hold up on real games, before and after the changes on
`fix/analysis-numbers`. The update of 18 December is the next section; the rest is the measurement
of 13 December, with its tables brought up to date where the update changed them. Every number comes
from a script in `scripts/` that reads `scripts/.cache/`. That folder has real games in it, so it is
not in git.

## Update, 18 December 2026 (`fix/correctness`)

What changed, and why:

- **The engine gets the game's moves**, not just the position, so it sees repetitions. The last
  position counts as a draw after a threefold repetition or the 50-move rule.
- **The engine's choice is the move in `bestmove`.** Before, it was the first move of the last line
  with an exact score, which can be an older line.
- **Giving up a forced mate in 3 or fewer is a Miss**, even when the position stays won. Win chances
  treat a mate like +10, so a move that kept +12 instead of mating counted as Best.
- **No Great for obvious moves**: taking material that was left to be won, or answering a check.
  A king stepping out of check is never Brilliant.
- **Average centipawn loss** counts only moves that lose something by the labels' own measure. Book
  moves and the engine's own choice count as 0. A book move's loss no longer feeds Miss.
- New `ENGINE_ID` (`sf19-lite-3`, since replaced by `CONFIG.search.version` 4): saved analyses are
  redone when a game is opened.

All 600 games were analysed again with the new code (Fast, plus 24 games with Deep and the phone
budget). The 94 games missing before are now included.

|                                           | 13 December | 18 December |
| ----------------------------------------- | ----------- | ----------- |
| Same label as the deep search, Fast       | 74.0%       | 74.5%       |
| Same label as the deep search, Deep       | 76.4%       | 77.1%       |
| Accuracy, average distance from chess.com | 4.7 (+0.5)  | 4.7 (+0.5)  |
| Elo, Maia-3 (the app)                     | 164         | 164         |
| Elo, engine's numbers only (the fallback) | 244         | 243         |

- The deep reference was searched again after the fix to how the lines beyond the best are read
  (18 December, all 1,045 positions). Fast is unchanged at 74.5%; Deep moves from 77.2% to 77.1%.
- The label rules apply to the deep search too, so the reference itself has fewer Great moves (12
  instead of 31) and more Miss (25 instead of 21). The agreement says the labels hold up with a
  smaller search, not that they match chess.com.
- The label tables come from the searches saved by `search-tests.ts`, which were made without the
  game's moves. Repetitions are rare in these 1,045 positions, so this changes little.
- Later the same day, 37 of the deep search's 1,059 positions turned out to list a move twice among
  its best three (a parsing slip, see `refactor/cleanup`). They were searched again; the numbers
  above and the table below include that.
- The accuracy constants were fitted again and gave 4.7 too, so they stay as they were.
- `model.json` was fitted again: only the fallback changed, because Maia-3 does not use the engine.

## Data

- 600 rated games from chess.com's public API: rapid, blitz and bullet, at least ten moves each. 420 of
  them have chess.com's own accuracies.
- Split by game: 423 to fit on, 177 to test on, with a fixed seed (`split.json`). The tables show **test
  games only**, except for the labels, which are not fitted.
- All 600 games have been through the engine (506 of them on 13 December).
- Ratings run from 100 to 1550, and 91% are under 1300. This says nothing about strong players.

## Best moves and labels

Compared with a deep search: Stockfish 19 (the full program), 5 million nodes, best three moves, on the
1,045 moves after theory of 19 games. A move is Best there if it is the first choice or gives up at most
0.5% win chance; "first choice only" is the stricter count.

| Same label as the deep search | Before | Now |
| ----------------------------- | ------ | --- |
| Fast                          | 59%    | 75% |
| Deep                          | 61%    | 77% |
| Fast, first choice only       | 61%    | 73% |
| Deep, first choice only       | 63%    | 76% |
| Best moves found, Fast        | 59%    | 86% |
| Same game analysed twice      | 80%    | all |

The choices were made on every second game. On the other games, Fast went from 65% to 71% and Deep from
66% to 71%.

**What helped**

- A move that loses less than 0.5% win chance is Best, even if the engine preferred another one. This is
  nearly all of the gain.
- Clearing the engine before every position makes results repeatable. It does not change how good they
  are.

**What did not help**, so it is not in the app:

| Way of searching, Fast budget                 | Same label | Nodes per move |
| --------------------------------------------- | ---------- | -------------- |
| Before and after the move (what the app does) | 74%        | 150k           |
| Both moves in one search, 75k extra           | 72%        | 199k           |
| Both moves in one search, 150k extra          | 74%        | 247k           |
| Average of the two ways, 150k extra           | 72%        | 247k           |

The position after the move gets a full search anyway, so splitting a smaller search between two moves
says less. Searching again when a label is on a border was tried on 283 moves: 71%, against 73% for what
the app does, at twice the cost.

Rows are the deep search, columns are the app with Fast (18 December rules):

|            | Bril. | Great  | Best    | Exc.   | Good   | Inac.  | Mist.  | Miss   | Blun.  |
| ---------- | ----- | ------ | ------- | ------ | ------ | ------ | ------ | ------ | ------ |
| Brilliant  | **4** |        |         |        |        |        |        |        |        |
| Great      |       | **10** | 2       |        |        |        |        |        |        |
| Best       |       | 1      | **495** | 43     | 28     | 6      |        | 3      |        |
| Excellent  |       |        | 35      | **46** | 27     | 2      | 1      |        |        |
| Good       |       |        | 9       | 10     | **51** | 33     | 1      |        |        |
| Inaccuracy |       |        | 4       | 2      | 17     | **54** | 7      | 1      | 1      |
| Mistake    |       |        |         |        |        | 13     | **40** | 2      | 2      |
| Miss       |       |        |         |        |        | 1      | 1      | **22** | 1      |
| Blunder    |       |        | 1       |        |        | 1      | 9      | 2      | **57** |

Most of what is left is one step off, next to a border. Good against bad moves agrees for 94%.

## Accuracy

Average distance from chess.com's accuracy, in points, with the bias in brackets (above zero: ours is
higher). On 250 players of test games:

|         | All        | Bullet     | Blitz      | Rapid      |
| ------- | ---------- | ---------- | ---------- | ---------- |
| Players | 250        | 14         | 120        | 116        |
| Before  | 8.2 (+2.8) | 6.3 (+2.9) | 9.2 (+3.4) | 7.3 (+2.2) |
| Now     | 4.7 (+0.5) | 6.7 (+0.8) | 4.7 (+1.4) | 4.5 (-0.6) |

By chess.com's accuracy:

|         | Under 60    | 60-70      | 70-80      | 80-90      | 90 and up  |
| ------- | ----------- | ---------- | ---------- | ---------- | ---------- |
| Players | 40          | 74         | 83         | 46         | 7          |
| Before  | 10.8 (+6.5) | 8.8 (+3.2) | 7.5 (+1.8) | 6.9 (+0.9) | 3.7 (+2.4) |
| Now     | 7.1 (+4.3)  | 4.6 (0.0)  | 4.4 (-0.4) | 3.7 (-0.1) | 2.9 (-1.2) |

"Before" is Lichess's formula on the new analysis. The old analysis itself, on the 52 players of the old
test games, was 9.5 off.

- The formula: a move scores `100 * exp(-11.02 * loss)`, and the game is a power mean of its moves with
  exponent 0.277. Both constants are in `config.ts`. Book moves count as perfect.
- It was chosen from 11 formulas by cross-validation on the fit games. More constants did not help.
- A move's accuracy, its label and the game's accuracy now come from the same loss.
- The Lichess formula in `lichess.ts` was checked against lila's source and gives Lichess's own number for
  all 170 players of 85 public Lichess games.
- Fast, Deep and phones differ by about 1 point (24 players).

## Estimated Elo

Average distance from the real chess.com rating, in points. The real rating is not used as input.

| Method                           | All     | Bullet | Blitz | Rapid | Rounded up to 50 |
| -------------------------------- | ------- | ------ | ----- | ----- | ---------------- |
| Average rating of the time class | 255     | 247    | 252   | 262   | 254              |
| Formula on the engine's numbers  | 243     | 228    | 236   | 258   | 244              |
| Maia-3 plus formula (the app)    | **164** | 172    | 145   | 182   | **168**          |
| Maia-3 and the engine's numbers  | 163     | 180    | 138   | 185   | 165              |

On 354 players. By rating:

| Method                           | Under 700 | 700-999 | 1000-1299 | 1300 and up |
| -------------------------------- | --------- | ------- | --------- | ----------- |
| Average rating of the time class | 273       | 193     | 282       | 360         |
| Formula on the engine's numbers  | 259       | 184     | 270       | 349         |
| Maia-3 plus formula (the app)    | 176       | 138     | 158       | 234         |

- The app uses **Maia-3 plus a small formula**. The engine's numbers alone are the fallback for when the
  model cannot load. Adding them to Maia-3 does not help.
- After rounding up, the number is 38 points too high on average.
- The error is largest from 1300 up, where there are few games.
- Before, the app started from the player's real rating, so its error cannot be compared.
- Maia-3 only looks at the moves, so Fast, Deep and phones give exactly the same Elo. The fallback changes
  by about 10 points (48 players).

## Timings

Average per game, the same 4 games by turns on an otherwise idle laptop, six engines:

| Budget | Before | Now    |
| ------ | ------ | ------ |
| Fast   | 3.3 s  | 3.4 s  |
| Deep   | 11.4 s | 11.1 s |

In the browser, with Maia-3 running next to the engine, a 40-move game took 8.8 s on a laptop that was
warm from an evening of analysis, and 8.6 s without Maia-3.

## Not done

- The deep reference has 1,045 positions instead of about 2,000. To add the rest, set `REFERENCE_GAMES` in
  `calibration.ts` to 38 and run `reference.ts` again; it resumes.
- Labels were compared with Stockfish, not with chess.com's own, which its API does not give.
- Accuracy under 60 still comes out about 4 points too high.
- The deep reference and `search-tests.ts` still search positions without the game's moves.
- Phones were simulated with their search budget, not tested on a real one.

## Reproduce

```
npx tsx scripts/reference.ts       # deep search, about an hour
npx tsx scripts/search-tests.ts    # the ways of searching
npx tsx scripts/before.ts          # the old code (needs the worktree named in the file)
npx tsx scripts/labels.ts          # label tables
npx tsx scripts/timing.ts 4        # old against new
npx tsx scripts/analyse.ts maia    # Maia-3 on all games
npx tsx scripts/analyse.ts fast    # the engine on all games
npx tsx scripts/analyse.ts deep 24 # other budgets (also: phone 24)
npx tsx scripts/lichess.ts         # our Lichess formula against Lichess
npx tsx scripts/fit-accuracy.ts    # accuracy against chess.com
npx tsx scripts/fit-elo.ts         # fits and writes model.json
```
