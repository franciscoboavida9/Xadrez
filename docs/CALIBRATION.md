# Calibration, 13 December 2026, updated until 26 December

How well the three numbers hold up on real games, before and after the changes on
`fix/analysis-numbers`. The update of 18 December is the next section; the rest is the measurement
of 13 December, with its tables brought up to date where the update changed them. Every number comes
from a script in `scripts/` that reads `scripts/.cache/`. That folder has real games in it, so it is
not in git. Scripts for questions that are answered, and comparisons with older versions of the app, were
removed on 22 December 2026; they are in git at `07bd945`.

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
- The label tables come from saved searches that were made without the game's moves.
  Repetitions are rare in these 1,045 positions, so this changes little.
- Later the same day, 37 of the deep search's 1,059 positions turned out to list a move twice among
  its best three (a parsing slip, see `refactor/cleanup`). They were searched again; the numbers
  above and the table below include that.
- The accuracy constants were fitted again and gave 4.7 too, so they stay as they were.
- `model.json` was fitted again: only the fallback changed, because Maia-3 does not use the engine.

## Update, 19 December 2026: walking into mate (`fix/allows-mate`)

A move that lets the opponent force mate in 3 or fewer is now a Blunder, unless the best or
second-best move would have been mated too. Win chances treat a mate like −10, so from an already
lost position such a move lost almost nothing and could be called Best. Its loss for the accuracy is
raised to at least 0.2, the most a Mistake can lose.

On the 600 games, 280 moves allow mate in 3 or fewer. Before, they were labelled Best (101),
Excellent (24), Good (35), Inaccuracy (33), Mistake (21) or Blunder (66); now all are Blunders.
Longer mates keep their usual labels: from a lost position they are often search noise.

- Label agreement with the deep search does not change: none of its 1,045 positions has such a move.
- Accuracy, average distance from chess.com on the 250 test players: 4.7 → 4.5. Under 60 (by
  chess.com): 7.1 → 5.6, still +2.8 too high.

## Update, 19 December 2026: chess.com's own labels (`labels/chesscom`)

chess.com's Game Review of 63 broad-set games (21 per time class, under 400 to 2400 and up, 126
players) was read from screenshots into `scripts/.cache/chesscom-labels.json`. 911 of the 912 moves
with an icon match the PGN; the other is a misread piece on the right square. Every Brilliant, Great,
Mistake and Blunder has an icon, so `scripts/chesscom-labels.ts` scores each move as one of those four
or "other" (strict agreement): a wrong Mistake costs as much as a missed one. 37 games are for
choosing, 26 for testing.

**Allowing mate in 3 or fewer is now at least a Mistake**, not always a Blunder. It is a Blunder only
if the win chance lost makes it one. 23 of the 4,167 moves change: 22 now have chess.com's label, none
lost it. The floor of its loss goes from 0.2 to 0.1, also for the accuracy: on the 250 test players
below that is 3.68 from chess.com instead of 3.65 with the same constants.

| Strict agreement | Before | Now   |
| ---------------- | ------ | ----- |
| Fit, 37 games    | 88.3%  | 88.8% |
| Test, 26 games   | 87.9%  | 88.5% |

The gain on the test games is 0.59 points, 95% range [0.29, 0.93]. Agreement with the deep search does
not change (74.3%).

**New games, 20 December.** 21 more games (42 players) were read the same way: all 302 icons
match the PGN and the totals. They are called "new" in
`scripts/chesscom-labels.ts`. Our labels agree with chess.com's on 87.7% of their moves, against 88.7%
on the first 63 games.

They were the test for rules chosen on the first 63. The condition, set before: the whole 95% range
of the gain in strict agreement is above 0 on the new games. None meets it, so none is in the app.
The code of the first two stays on the `labels/great-miss` branch.

| Rule                                                               | First 63 games      | 21 new games        | Fixed / broken, new |
| ------------------------------------------------------------------ | ------------------- | ------------------- | ------------------- |
| Great: the best answer when the opponent's move lost more than 0.2 | +0.41 [0.07, 0.75]  | 0.00 [-0.79, 0.87]  | 10 / 10             |
| Miss: also when the position ends up lost                          | +0.17 [-0.02, 0.40] | +0.07 [-0.24, 0.38] | 5 / 4               |
| Both                                                               | +0.58 [0.18, 0.99]  | +0.07 [-0.84, 0.94] | 15 / 14             |
| A win-chance curve steeper by exp(0.3) per 1,000 points over 1200  | +0.48 [-0.05, 0.97] | 0.00 [-0.91, 0.92]  |                     |
| All three                                                          | +1.01 [0.37, 1.65]  | +0.07 [-1.27, 1.40] |                     |

21 games cannot rule out a small gain. The Great rule does find more of chess.com's Great moves (15 of
38 instead of 5), but half of the ones it adds are wrong. Leaving out captures of undefended pieces does
not help: on the first 63 games those are right almost as often as the others (13 of 21, against 21 of 30).

Tried and not kept:

- A larger opening book, from how often positions come up in the broad set: book lengths are exact in
  35 of 63 games instead of 28, but even a perfect book gains only 0.02 points.
- At most a Mistake in lost positions, other borders for Blunder, Mistake and Great: none has a
  clear gain.
- Best only for the engine's own choice: agreement with the deep search 74.1% to 72.3%. It brings our
  number of Best moves closer to chess.com's, but so does turning Best moves into Excellent at random.
- Mistake from a loss of 0.08 instead of 0.1: 54 moves fixed, 69 newly wrong.
- A Blunder must also lose material (checked with one exchange): worse on fit and test games.

**Lichess's labels**, on 85 public Lichess games and with Lichess's own engine scores for both: Lichess
calls 405 moves a Blunder, we call 221. All 221 are Blunders for Lichess too. Of its other 184 we call
117 a Mistake, 64 a Miss, 2 an Inaccuracy, and 1 none of these.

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

### The formula since 19 December 2026 (`accuracy/refit`)

A move scores `100 * exp(-56.94 * loss^1.6676)`, with the same loss as its label, and the game is a
power mean of its moves with exponent 0.424. Book moves count as perfect. **Moves with only one legal
reply are left out**, of the accuracy and of the label totals: chess.com's totals leave out exactly
those, for all 126 players of the 63 Game Review games.

Fitted on 988 players of fit games from 2026, 948 of them from the broad set: 639 of its games come
with chess.com's accuracies. Average distance from chess.com, with the bias in brackets:

| Test games             | Players | Before      | Now         |
| ---------------------- | ------- | ----------- | ----------- |
| Broad set              | 392     | 4.49 (-1.3) | 3.24 (+0.5) |
| Rated under 700        | 119     | 6.86 (-2.1) | 4.36 (+1.2) |
| Rated 700-1299         | 56      | 4.32 (-1.4) | 3.21 (+0.5) |
| Rated 1300-2099        | 101     | 3.30 (-1.6) | 2.59 (-0.1) |
| Rated 2100 and up      | 116     | 3.17 (-0.3) | 2.69 (+0.4) |
| First set, 2026        | 28      | 2.32 (-0.3) | 3.48 (-0.2) |
| First set, before 2026 | 222     | 3.86 (+1.0) | 4.97 (+2.5) |

The change on the broad set is -1.23 points, 95% range [-1.63, -0.83] (measured with a slope of 0.963,
which gives the same numbers).

**chess.com seems to have changed its formula during 2026.** The gate also asked for at most 0.3 worse
on the first set's test games from 2026, and that failed. The fit games showed why: the new formula is
closer for November and December 2026 in both sets, the old one for 2022 to 2025. This was then
checked on 79 games of the account that nothing had used, with the limit of 0.3 set beforehand:

| Unused games of the account | Games | Before | Now  | Change [95%]         |
| --------------------------- | ----- | ------ | ---- | -------------------- |
| November-December 2026      | 22    | 3.38   | 2.85 | -0.53 [-1.36, +0.44] |
| September-October 2026      | 17    | 3.36   | 3.53 | +0.17 [-0.99, +1.19] |
| Before 2026                 | 40    | 3.07   | 4.14 | +1.07 [+0.05, +2.13] |

So the app follows what chess.com shows today, and is about 1 point further from the accuracies it
stored for old games. Cross-validated on the fit games: the old formula 4.08, its constants fitted
again 3.58, with the shape 3.11, with forced moves left out 3.07. A win-chance curve that depends on
the rating changes nothing (3.07), and a slope other than the labels' (0.96) neither, so the second,
flatter curve is gone.

### Tried and not kept: the win chance (23 December 2026)

Counting how lost the position was helps the Elo a lot, but not the accuracy. Eight forms were cross-validated on the 988
fit players. The best one takes accuracy off in lost and won games alike. It went from 3.06 to 2.99 there, and gained
nothing on the 468 test players: 3.25 became 3.26, 95% range of the gain −0.11 to +0.08.

- The players we score under 50 are too few to fit anything on: 28 test players are 7.1 off (5.1 too high), but 37 fit
  players only 4.8 (2.0 too high).
- One group does stand out. Of the fit players, 50 made 40% or more of their moves at ±10 or with a mate on the board.
  They are 6.1 off (5.4 too high), the others 2.9 (0.3 too high). The curve is flat there, so nearly every move counts as
  perfect, while chess.com still charges for some, probably for giving up a mate. Game 100 is the clearest example: 96.0
  and 84.3, where chess.com says 79.6 and 73.3. A deeper search does not change that.
- Charging for a mate given up was not tried. It could help about 5% of players and needs new test games.

### The formula before (until 19 December)

"19 Dec" in these tables is that formula, not the one the app uses now.

Average distance from chess.com's accuracy, in points, with the bias in brackets (above zero: ours is
higher). On 250 players of test games:

|         | All        | Bullet     | Blitz      | Rapid      |
| ------- | ---------- | ---------- | ---------- | ---------- |
| Players | 250        | 14         | 120        | 116        |
| Before  | 8.2 (+2.8) | 6.3 (+2.9) | 9.2 (+3.4) | 7.3 (+2.2) |
| 18 Dec  | 4.7 (+0.5) | 6.7 (+0.8) | 4.7 (+1.4) | 4.5 (-0.6) |
| 19 Dec  | 3.6 (+0.5) | 3.9 (+2.4) | 3.6 (+0.6) | 3.6 (+0.2) |

By chess.com's accuracy:

|         | Under 60    | 60-70      | 70-80      | 80-90      | 90 and up  |
| ------- | ----------- | ---------- | ---------- | ---------- | ---------- |
| Players | 40          | 74         | 83         | 46         | 7          |
| Before  | 10.8 (+6.5) | 8.8 (+3.2) | 7.5 (+1.8) | 6.9 (+0.9) | 3.7 (+2.4) |
| 18 Dec  | 7.1 (+4.3)  | 4.6 (0.0)  | 4.4 (-0.4) | 3.7 (-0.1) | 2.9 (-1.2) |
| 19 Dec  | 4.6 (+3.3)  | 3.6 (+0.3) | 3.7 (-0.3) | 3.1 (+0.2) | 2.3 (-1.2) |

By the share of the player's moves made with the game already decided (win chance over 90% or under
10% on Lichess's curve):

|         | Under 20%  | Over 60%   |
| ------- | ---------- | ---------- |
| Players | 100        | 16         |
| 18 Dec  | 4.4 (-2.9) | 5.4 (+5.4) |
| 19 Dec  | 3.2 (-0.7) | 4.1 (+3.7) |

Players 10 or more off: 15 of 250 before (with the mate rule), 7 with it. The middle player is 2.9 off
instead of 3.8.

"Before" is Lichess's formula on the new analysis. The old analysis itself, on the 52 players of the old
test games, was 9.5 off.

- The formula (19 December, `fix/accuracy-curve`): a move scores `100 * exp(-15.79 * loss)`, and the
  game is a power mean of its moves with exponent 0.3153. Book moves count as perfect.
- **The loss for the accuracy is measured on a flatter win-chance curve** than the labels': Lichess's
  slope times 0.5282. On Lichess's curve, going from +10 to +5 costs almost nothing, so players who
  spent the game in decided positions came out too high, and players in balanced games too low.
  chess.com charges more for those moves. The labels keep Lichess's curve, as chess.com's published
  limits belong to it. The three constants were fitted together.
- Still: under 60 (by chess.com) comes out about 3 points too high, and so do players with most moves
  in decided positions (16 players).
- With the 18 December constants the cross-validated error was 4.19; with the flatter curve 3.57.
- It was chosen from 12 formulas by cross-validation on the fit games.
- A move's accuracy and the game's accuracy come from the same loss; the label comes from the same
  engine scores on Lichess's curve.
- Our copy of the Lichess formula was checked against lila's source and gives Lichess's own number for
  all 170 players of 85 public Lichess games.
- Fast, Deep and phones differ by about 1.5-2 points (24 players): phone against Fast 1.9, Deep
  against Fast 1.4.

## Estimated Elo (23 December 2026, `elo/game-rating`)

The Elo says how well a player played **in this game**: their real rating, moved up or down by the accuracy. Until
22 December it guessed a player's usual rating from the moves alone, which is another question: a 1300 player with 97.7%
accuracy got 1150, where chess.com said about 2000.

chess.com's formula is secret. Its [help page](https://support.chess.com/en/articles/10773754-how-is-game-rating-calculated-in-game-review)
says it compares the moves "to what is expected from a player at your rating level", and the 84 reviewed games
(168 players) agree. At the same real rating, 10 points of accuracy are worth:

|                                                        | chess.com | The app before |
| ------------------------------------------------------ | --------- | -------------- |
| Change per 10 points of accuracy                       | +243      | +34            |
| Average gap between the two players                    | 449       | 24             |
| Accuracy 10 or more apart: the better player gets more | 100%      | 32%            |

The formula is `gameElo` in `packages/core/src/elo/estimate.ts`, with its constants in `CONFIG.elo.game`. The effect of
accuracy is an S-curve, smaller for strong players. Accuracy counts for less when the positions were lost, where it is
easy to play accurately: nearly all of chess.com's odd ratings (87% accuracy, rated 100) are games lost early.

**The test on new games (23 December).** The formula was fitted on those 84 games. What it said about 20 other games of
the account was saved, and the rules to pass were set, before anyone looked them up on chess.com. Two readers then read
the screenshots apart from each other and agreed on every number. It passed all four (`git show a9184d4:scripts/game-ratings.ts`):

| 20 new games, 40 players                               | Rule        | Result                        |
| ------------------------------------------------------ | ----------- | ----------------------------- |
| Average distance from chess.com's Game Rating          | 200 or less | **143** (the app before: 526) |
| Gain over the app before, 95% range                    | above 0     | 284 to 489                    |
| Bias                                                   | within ±75  | −25                           |
| Accuracy 10 or more apart: the better player gets more | 90%         | 7 of 7 games                  |

After that the constants were fitted again on all 104 games. They hardly moved: 12 of those 40 numbers changed, by 50 each.
So these 20 games are used up as a test.

Average distance on all 104 games, in points (`npx tsx scripts/fit-elo.ts`). The rows marked 84 use only the first 84 games:

|                                               | Mean    | Bias |
| --------------------------------------------- | ------- | ---- |
| The app before (84)                           | 352     | −1   |
| The real rating, unchanged (84)               | 344     | +15  |
| The real rating, unchanged                    | 374     | −1   |
| Chesskit's formula (open source), fitted (84) | 238     | +25  |
| This formula without the win chance (84)      | 188     | +33  |
| **This formula, cross-validated by game**     | **143** | −5   |
| Fitted on games 1-84, tested on 85-104        | 141     | −24  |
| Nobody has a rating (Maia, below) (84)        | 279     | −94  |

- The table of what 10 points of accuracy are worth, and the rows for the app before, Chesskit and no win chance, come
  from comparisons made once on 22 December; their scripts were not kept.
- About 45 variants were tried on the first 84 games. The new games did not come out worse for it.
- The largest misses on the new games were 550 (accuracy 84.3 where chess.com says 73.3) and 550 (72.7 against 74.8).
- No gain: time class, game length, label counts, the opponent's rating. That last one is an open question: the two
  players were never more than 200 points apart, and an experiment on chess.com's forum suggests that it counts.
- With chess.com's own accuracy in place of ours the error is about 40 points lower.
- Without a rating a player counts as their opponent. If neither has one, the estimate below is the starting point.

**Lichess games** (1 January 2027) use the same formula, starting from the Lichess rating, so the Elo is on Lichess's scale. It was
fitted to chess.com's ratings only, and nothing was measured for Lichess, which has no such number to compare with.

## When nobody has a rating (19 December 2026, `elo/opponent`)

For pasted games without ratings, Maia-3 estimates the usual rating that the formula above starts from. Only the "own
moves only" and "engine's numbers only" rows below are still in the app; the rest was removed on 22 December. The script
that made these numbers is `git show fec7e2e:scripts/fit-elo.ts`.

Average distance from the real chess.com rating, in points, on **test games only**.

### Three test sets

- **First set:** the 600 games above (one account and its opponents), 177 test games.
- **Broad set:** 3,900 rated games collected by `scripts/collect.ts`: 100 per time class and band of
  200 points, from under 200 to 2400 and up, every player in one game only. 1,148 test games
  (30%, by a fixed hash).
- **Own set:** 300 more games of the account, used by neither of the others. The account's rating is
  known from the fit games, so this set is a little easier than a stranger's games.

### Results

|                                      | First set      | Broad set         | Own set      |
| ------------------------------------ | -------------- | ----------------- | ------------ |
| The app before (rounded up)          | 168            | 532               | 128          |
| **The app before the blend below**   | **132**        | **224**           | **123**      |
| Difference, 95% range                | −36 [−53, −19] | −308 [−329, −287] | −4 [−17, +9] |
| Bias now (before)                    | +15 (+38)      | −60 (−359)        | −10 (−31)    |
| Own moves only (pasted PGN, unrated) | 176            | 299               | 153          |
| Engine's numbers only (fallback)     | 243            | 845               | -            |

By rating, broad set, before the blend (before 19 December): under 700: 151 (263), 700-999: 185 (171), 1000-1299:
148 (202), 1300-1699: 237 (457), 1700-2099: 341 (780), 2100 and up: 281 (1203). By time class, broad
set: bullet 269, blitz 213, rapid 191.

- **The app before was fitted only on the first set**, where nearly everyone is under 1300. For a
  2100+ player it was about 1,200 points too low. Before the blend it was still about 200-300 too low.
- **On the account's own games it is about as good as before** (123 against 128, within noise). Only
  a formula that pulls everyone towards 1000 does clearly better there (about 109), and it is about
  400 too low for strong players. One game does not say enough to place a rating precisely, so the
  formula leans towards the ratings it was fitted on; how far is the weight of the first set below.
- Still: under 700 comes out about 110 too high, and strong players too low; see the blend below.

### What the formula uses

Maia-3 is asked how likely each move is at 6 ratings (400, 700, 1000, 1600, 2200, 2800), as before
at 3. From that, per player (`packages/core/src/elo/features.ts`):

- **The opponent's moves too, in rated chess.com games.** chess.com pairs players within about 100
  points, so both players' moves say something about each one's rating. This is the largest gain.
  Pasted PGNs and unrated games use the player's own moves only.
- The most likely rating and how sure that is, with bends every 200 points from 600 to 2200, so the
  formula is not a single straight line.
- How the clock was used (time per move against the time control, the typical move, instant moves,
  time trouble) and the time control. A game without clock times gets a typical player's values;
  that costs about 0-20 points.
- Rounded to the nearest 50 instead of up, which removed most of the bias.

Fitted to the median, not the mean (`git show fec7e2e:scripts/regression.ts`), on the fit games of the first and broad
sets, with a first-set game counting 15 times. The settings were chosen by 5-fold cross-validation on
fit games only, grouped by player:

| First-set weight | First set | Broad set | Broad blitz 700-1299 |
| ---------------- | --------- | --------- | -------------------- |
| 2                | 156       | 195       | 190                  |
| 15               | 135       | 216       | 164                  |
| 40               | 126       | 257       | 151                  |
| 120              | 122       | 299       | 143                  |

The extra bends move this trade-off: at weight 15 they give 127 / 221 / 158.

### Strong players (`elo/blend`)

The formula leans on the first set, where nearly everyone is under 1300, and comes out too low for
strong players. A second formula, with a first-set game counting 2 times instead of 15, now takes
over between 1600 and 2000 by its own estimate. It needs no extra work from Maia-3. Test games:

|                         | Before | Now |
| ----------------------- | ------ | --- |
| Broad set               | 224    | 211 |
| Broad set, 1300-1699    | 237    | 241 |
| Broad set, 1700-2099    | 341    | 309 |
| Broad set, 2100 and up  | 281    | 239 |
| First set               | 132    | 132 |
| Own set                 | 123    | 124 |
| Own set, 1300-1699 (16) | 87     | 93  |

The fallback for when Maia-3 cannot run was fitted again, now that 691 broad games have engine
results: 845 to 766 on the broad set, 243 to 246 on the first.

For comparison, chess.com's own Game Rating is 321 points from the real rating on the 26 test games of
`chesscom-labels.json`, where the app before this change was 171.

### Tried and not kept

- Taking over between 1400 and 1800. In cross-validation on the fit games it gains 17.1 points on the
  broad set and costs 3.3 on the first; 1600-2000 gains 11.0 and costs 0.8. The app's users look like
  the first set. (Test games: 204, 135 and 126 on the own set.)
- The same for pasted PGNs (own moves only): 299 to 282 on the broad set, but 176 to 179 and 153 to
  156 on the other two.
- Terms for rating by time class, all 9 ratings as inputs, the game's result, chess.com's accuracy: no
  clear gain in cross-validation.
- 9 ratings instead of 6: within about 4 points on every set, and 2 s slower per game in the
  browser (10.1 s against 8.0 s; 3 ratings 8.6-8.9 s).
- Making the broad set look like the app's players by weighting: worse.
- The engine's numbers next to Maia-3: no gain, as before.

An independent check found no overlap between the sets: no game is in two sets, broad players
appear once, and the features read nothing derived from the real ratings. 4 of 177 first-set test
games have an opponent who is also in a fit game.

## Lines that explain a move (24 December 2026, `feat/side-lines`)

Engine lines are about 15 half-moves long and their end is noise, so `cutLine` stops at the mate (up to 11
half-moves), else at the first settled position within 9 where the line's side has won material (or a later
one with 2 pawns more), else at the first settled one from the 4th on. Settled: no capture in the next two
half-moves and none that wins something. If nothing within 9 is settled, it stops in the same way where at
least the next move takes nothing, else at the 9th, and claims no gain.

The table was measured before that last rule, when such lines stopped at the 6th, on 250 moves per label, Fast.
The end of this section has the difference. A line **fits** if it mates, or if its gain is at most twice the
change in the evaluation (any gain, beyond ±9); it **misleads** if its side ends behind, or if the gain does not
fit. The first line shown:

| Label      | Fits  | Misleads | Half-moves, median / p90 |
| ---------- | ----- | -------- | ------------------------ |
| Inaccuracy | 37.2% | 5.6%     | 4 / 8                    |
| Mistake    | 65.2% | 2.0%     | 4 / 8                    |
| Miss       | 77.2% | 1.6%     | 4 / 7                    |
| Blunder    | 87.2% | 0.8%     | 4 / 7                    |

- **Sentences:** right means that the line of a 1.5M-node search wins at least as much. Where the old and the
  new sentence both name a gain, the new one is right in 90% and the old one in 83% of 70 moves. Where only
  the new one does: 89% of 70. Where only the old one did: 54% of 70.
- By what is won: knight 94% of 17, bishop 92% of 13, pawn 86% of 56, exchange 86% of 7, rook 80% of 10,
  queen 1 of 3.
- **Great** also shows the second-best move if that leaves the mover at least a pawn down, or mated, in half
  of the cases or more. It does in 83 of 150 (55.3%).
- **Deeper lines:** on 90 bad moves, 1.5M nodes gave the same material within 8 half-moves in 74-77% of lines,
  but the same 8 moves in only 11-14%. Searching again when a line is opened (2 to 4 s) was not worth it.

**The looser stop**, for fights that go on past 9 half-moves and so lost their line. Both limits were set
beforehand, and neither version passed. The second one is in the app all the same, by choice: it shows more
punishments, and it missed its limit by one move.

- **Counting the gain there (not in the app):** more first lines fit (70.5% instead of 66.7%) and fewer punishments are left out
  (107 instead of 115 of 1,000). But 1.5M nodes confirmed only 38 of the 50 added gains (76%; the limit was 85%).
- **Claiming no gain (in the app),** on 600 moves from games not used above: left out are 73 punishments instead of 82 and 61
  better lines instead of 72; no sentence and no "fits" changes. But "misleads" rose for Mistake from 2.7% to
  3.3%, and the limit was 0.5 points. That is one move of 150, so the sample was too small for this limit. With
  600 more moves, taken for the next check, it is 1.3% to 1.7%, and all labels together fall from 1.8% to 1.5%.
  After 40 of the 40 newly shown lines the evaluation was still within 10 win points.

## Timings

### A first look at the whole game (19 December 2026, `perf/quick-pass`)

Every position is first searched with 20,000 nodes, ahead of the real searches, so a whole review is
on screen while it is refined. Same benchmark as below, 11 engines:

|                    | Whole review on screen | Final review | Elo    |
| ------------------ | ---------------------- | ------------ | ------ |
| Before this day    | 6.05 s                 | 6.05 s       | 6.97 s |
| Without first look | 4.63 s                 | 4.63 s       | 7.16 s |
| With first look    | **1.76 s**             | 5.17 s       | 7.79 s |

What changes after the first look (24 games, 1,589 moves):

| Nodes | Labels that change | Between good and bad | Accuracy, points |
| ----- | ------------------ | -------------------- | ---------------- |
| 10k   | 30.5%              | 8.7%                 | 2.6              |
| 20k   | 27.5%              | 7.0%                 | 2.7              |
| 30k   | 25.3%              | 6.5%                 | 2.4              |

The final results are the same as without it (7 games, 472 positions), and it is never saved. The
table was measured with the accuracy formula of before 19 December.

### More engines, fewer searches (19 December 2026, `perf/engines`)

`scripts/compare-builds.ts`, an 80-ply blitz game in a real browser with Maia-3 running, 5 rounds by
turns on a 12-thread laptop on mains power, from the click to the result:

|                                   | Review                 | Elo    |
| --------------------------------- | ---------------------- | ------ |
| Before, 6 engines                 | 6.05 s (6.03-6.11)     | 6.97 s |
| 8 engines, fewer second searches  | 5.03 s (5.00-5.06)     | 6.96 s |
| 11 engines, fewer second searches | **4.63 s** (4.61-4.68) | 7.16 s |

- Computers that report 8 GB of memory or more run up to 11 engines, always leaving one core free.
  Five more engines take about 690 MB. Other computers keep 6, phones 3. Results are the same with any
  number. Weaker computers were not tested.
- The second-best move is searched only when Great or Brilliant is still possible: 27% fewer of those
  searches, and no label changes in 1,291 games.

### A smaller rating model (19 December 2026, `perf/small-maia`)

Maia-3's weights are stored as int8 instead of float16. The gate: at least 25% less work or 3 MB less to
download, and an Elo error at most 2 points worse.

|                                          | float16 | int8   | Change [95%]      |
| ---------------------------------------- | ------- | ------ | ----------------- |
| File                                     | 11.8 MB | 7.6 MB | -4.2 MB           |
| A batch of 12 positions, one thread      | 207 ms  | 148 ms | -29%              |
| Elo on screen, in the browser, 2 rounds  | 7.98 s  | 6.66 s | -16%              |
| Elo error, 300 test games of all sets    | 169.1   | 168.6  | -0.5 [-3.2, +2.1] |
| Elo error, 250 more games of the account | 124.2   | 124.5  | +0.3 [-2.2, +3.0] |

Since 1 January 2027 the file is 6.2 MB: the export's debug text was taken out, and the results are exactly the same.

The second check was added because 50 of the account's games alone gave +3.9 [-0.1, +8.0], which turned
out to be noise. Single estimates do move: by 13 points on average, 138 to 192 at most, and about one in
four shows another multiple of 50. The formula was fitted on the float16 curves and not again.

### Tried and not kept

- **100k nodes instead of 150k, with the engine's memory kept within blocks of 4 positions.** Agreement
  with the deep search 73.5% against 74.1% (last position of a block first; 73.0% the other way round,
  72.2% without shared memory). On 200 games chess.com's accuracy was 2.89 points off instead of 2.78,
  +0.11 [-0.09, +0.30], just over the limit of +0.10 set beforehand. chess.com's icons agreed as often
  (88.6% against 88.7%).
- **Analysing the newest game while the list is on screen.** That game then opens complete in 0.1 s after
  10 seconds on the list (instead of 3.6 s, and 6.6 s for the Elo), but another game opened while it was
  still running took 18% longer, and 16% with only 3 engines and the rating model last. The limit was 5%.

### Captures and the first look (26 December 2026, `fix/evaluation`)

`bestCapture` made chess.js list every legal move; now it asks only about pieces that would win something. The first look is
drawn as soon as it is whole, instead of up to 0.2 s later. Production builds in Chromium, old and new by turns, medians:

|                                        | Before | After  |
| -------------------------------------- | ------ | ------ |
| Whole review on screen (6 rounds)      | 1.22 s | 0.93 s |
| Final review, Fast (6 rounds)          | 5.47 s | 5.31 s |
| Progress, first visit, 300 games (5)   | 18.1 s | 6.8 s  |
| Progress, first visit, 3,000 games (1) | 174 s  | 76 s   |

The results are the same: engine numbers, accuracy, Elo and worst blunders of 24 games, and labels and texts of 600 games
(41,797 moves).

Tried and not kept:

- **Another order of the search:** on 400 games even a perfect order saves 3%.
- **12 engines instead of 11:** 3.5% faster, inside the spread, for about 140 MB more. 9 engines are slower.
- **Three workers for Progress:** 300 games in 2.0 s instead of 6.7 s, but every later visit takes 0.58 s instead of 0.50.
- **A smaller hash,** to clear it faster: 1 MB still takes 3.6 ms instead of 5, and it could change results.

### Before

Average per game, the same 4 games by turns on an otherwise idle laptop, six engines:

| Budget | Before | Now    |
| ------ | ------ | ------ |
| Fast   | 3.3 s  | 3.4 s  |
| Deep   | 11.4 s | 11.1 s |

In the browser, with Maia-3 running next to the engine, a 40-move game took 8.8 s on a laptop that was
warm from an evening of analysis, and 8.6 s without Maia-3.

## Not done

- The deep reference has 1,045 positions instead of about 2,000.
- chess.com's own labels, move by move, are known for 84 games only, and the totals for 20 more.
- Accuracy under 60 still comes out about 4 points too high (+3.8 for 61 players of test games),
  and so does a player who makes most moves in decided positions.
- The deep reference and the search tests looked at positions without the game's moves.
- Phones were simulated with their search budget, not tested on a real one.

## Reproduce

```
npx tsx scripts/analyse.ts maia-fine --broad  # Maia-3 every 300 points (--shard=0/2 to split)
npx tsx scripts/collect.ts 100     # the broad set, 100 games per band (hours; resumes)
npx tsx scripts/analyse.ts fast    # the engine on all games
npx tsx scripts/analyse.ts deep 24 # other budgets (also: phone 24)
npx tsx scripts/analyse.ts fast --review      # the engine on the 84 Game Review games
npx tsx scripts/analyse.ts fast --accuracies  # and on broad games with chess.com accuracies
npx tsx scripts/chesscom-labels.ts # our labels against chess.com's own
npx tsx scripts/fit-accuracy.ts    # accuracy against chess.com (--test for the test games)
npx tsx scripts/fit-elo.ts         # the Elo against chess.com's Game Rating
```
