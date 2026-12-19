# Engineering audit, 18 December 2026

The audit Francisco approved on 18 December, kept as written. Progress on the roadmap in section E:

- Phase 1, correctness fixes: done (`fix/correctness`, merged).
- Phase 2, cleanup: done (`refactor/cleanup`, merged). `ENGINE_ID` below is now
  `CONFIG.search.version` plus a key built from the search settings.
- Phase 3, performance: done.
  - 3.1, resume: merged.
  - 3.2, the model downloads once: merged. Workers: 2, or 1 on phones and machines under 8 cores
    (`perf/maia-workers`). Maia inputs stay on the page: 72 ms once per game was not worth a rework.
  - 3.3: skipped; the whole review takes about 14 ms.
  - 3.4, Vercel caching: merged.
- Phase 4: 4.1 done differently, merged 19 December (`elo/opponent`). In rated chess.com games
  the opponent's moves count too; Maia-3 at 6 ratings; fitted on a broad set of 3,900 games as well.
  Test error 168 to 132 on the first set, 532 to 224 on the broad set; see "Estimated Elo" in
  CALIBRATION.md. The mentions of `ratingFromCurve` and the 3-point parabola below are history.

## Context

The MVP works. Before more features, Francisco asked for an audit: how the app really works, what is wrong, and what is worth changing. Five investigations, all read-only: the lead's own review plus four specialists (Stockfish correctness, Maia-3/Elo, performance/architecture, runtimes/Pi 5). Every claim below was checked in source. "Confirmed" means it was reproduced by running core functions, or follows directly from the code. Tests: all 84 pass (`node scripts/vitest.mjs run`, 2.2 s), including a determinism test that runs real Stockfish.

**One wrong premise first:** this is not a Python project. It is a TypeScript monorepo (npm workspaces). Python appears only in `scripts/export_maia.py`, a one-off model exporter. There is no server; everything runs in the browser.

---

## A. Current architecture

| Part                             | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `packages/core` (pure TS, no UI) | `pgn.ts` parses (chess.js); `chesscom.ts` is the API client (serial requests, 429 back-off, ETags); `engine.ts` has the UCI wrapper plus `EnginePool`; `evaluate.ts` searches every position; `classify.ts` gives labels and stats; `winprob.ts` and `accuracy.ts` hold the formulas; `tactics.ts`/`board.ts` do SEE and sacrifices; `explain.ts` writes the text; `openings.ts` finds book moves; `elo/maia.ts` + `elo/estimate.ts` + `model.json` give the rating; `lichess.ts` (used only by scripts and tests) |
| `apps/web` (Vite + React SPA)    | `engine/stockfish.ts` runs a pool of min(6, cores−1) Stockfish 19 _lite single-thread WASM_ workers; `elo/` runs 3 Maia-3 5M fp16 ONNX workers (onnxruntime-web); `analysis/` orchestrates; `storage/` uses IndexedDB (Dexie); `library/` syncs; `review/` is the UI                                                                                                                                                                                                                                               |
| `scripts/`                       | Calibration and fitting under Node, with the same WASM engine through the same `EnginePool`                                                                                                                                                                                                                                                                                                                                                                                                                        |

```
chess.com PubAPI ──sync.ts──► IndexedDB.games (PGN stored, not parsed)
                                   │ open game
                                   ▼
                parsePgn ─► findOpening (book plies)
                   │
      ┌────────────┴─────────────┐
      ▼                          ▼
 evaluateGame (core)        maiaCurves (core)
  1 task per position         30 moves/player × 3 ratings
  EnginePool: N WASM SF       3 ONNX workers
  ucinewgame + go nodes       → avg log-prob curve
  2nd-best via searchmoves         │
      │                            │
      └────► IndexedDB.analyses {evals, maia}  key = gameId|ENGINE_ID|strength
                   │ (render time)
                   ▼
        reviewGame → classifyMove, accuracy, ACPL
        estimateElo (Maia features → linear model.json, or ACPL fallback)
        describeMove/explain → UI
```

**Already good, so keep it:**

- Each position is searched exactly once. Position _i_ serves as "after" for move _i−1_ and "before" for move _i_, so there are no redundant searches.
- Fixed node budgets, single thread, and a cleared hash per task. The same game always gets the same result.
- The score's point of view, mate parsing, bound-line filtering and checkmate/stalemate positions are all correct and tested.
- Only raw evals are stored; labels, accuracy and Elo are computed at render time. Changing a threshold never needs a re-analysis.
- Losses can never be negative, and the engine's own move counts as a loss of 0.
- The Maia port matches upstream (board encoding, mirroring, history padding, move index, legal-move softmax), and it is checked against PyTorch.
- Maia and Stockfish numbers are never mixed. The real ratings are never used as input.
- Non-engine work is about 5% of analysis time. That was measured: parse 6 ms, review 14 ms, Maia input 72 ms per game.
- The calibration is honest: fixed split, baselines reported, reproducible scripts.

---

## B. Problems and risks

### Confirmed bugs (correctness)

1. **Draws by repetition and the 50-move rule are invisible.** `engine.ts:111` sends only `position fen X`, and `terminalEval` sees only the FEN. A winning player who repeats into a draw loses 0 by our measure, and the final eval of a drawn game is wrong.
2. **Mate is worth the same as +10** (`winprob.ts:6-9`, capped at ±1000). With mate in 1 available, a move that keeps +12 is labelled "Best". Dropping from mate in 1 to +5 is only a "Mistake". The explanation "X was mate in N" can never show for these moves.
3. **Obvious captures get "Great".** `needsSecondLine` and the Great rule (`classify.ts:42-49, 86-93`) exclude only same-square recaptures. Taking a queen or knight that was just hung, or the only move that escapes check, becomes Great. Reproduced: after 2…Qh4??, Nxh4 is labelled `great`.
4. **ACPL does not match the labels** (`classify.ts:170-171`). It ignores the rule that the engine's own move loses 0, and it includes book moves, which are searched with only 5k nodes. Reproduced: a Best move shows 80 ACPL. ACPL is also the input to the fallback Elo.
5. **A failed analysis keeps running.** When one task rejects, the UI shows an error, but the AbortController is not aborted (`useAnalysis.ts:23-25`), so about 80 queued searches still run. If the engine itself is broken, the pool respawns a worker for every failed job (`engine.ts:197-207`).
6. **If IndexedDB fails, the app hangs silently.** `useStored` (`storage/hooks.ts:10-13`) has no `.catch`, so the list or review stays blank forever.

### Confirmed weaknesses (methodology)

7. **The Maia rating uses only 3 ratings, [600, 1400, 2600], joined by a parabola** (`elo/maia.ts:10,162`). The real curves are flat-topped and lopsided. On 24 test players the 3-point mean sits about 156 above the true peak. The ×½ "evidence" factor is an untested guess.
8. **The Elo has no real uncertainty.** `confidenceFor` only counts moves. The honest 95% range for one game is about ±350, but the UI shows one number, always rounded **up** to 50 (about +25 bias).
9. **The calibration is narrow.** The data is one account plus its opponents: 91% under 1300, and the split is by game, not by player. The error of 164 is optimistic for anyone else. It is biased +128 under 700 and −233 over 1300, so it pulls toward the average.
10. **The fallback Elo is close to useless**: 244 error against 255 for "average of the time control". It is shown as if it were as good as the Maia number.

### Hypotheses (plausible, not demonstrated)

- H1. **No timeouts.** A worker that hangs without an `error` event freezes progress forever.
- H2. **The engine's choice is read from the last exact `info` line, not from `bestmove`.** After a bound line the two could differ, especially on phones.
- H3. **Noise from 5k-node book searches can feed a "Miss"** on the first move out of book (`previousLoss`).
- H4. **SEE ignores pins**, and a piece already en prise counts as "offered", so there could be rare Brilliant false positives.
- H5. **On a 4-core machine,** 3 Stockfish + 3 Maia workers compete for the cores. Maia's worker count ignores `hardwareConcurrency`, and each worker loads the 12 MB model plus the 15 MB ORT wasm separately.
- H6. **Unexplained timing gap:** HANDOFF.md says Deep takes about 37 s in the browser against 11 s in Node. It could be thermal throttling or a stale number.

### Technical debt / redundancy

- **The cache key misses some inputs.** It omits the node budget, the phone halving, the `CONFIG.search` values, the book data and the Maia model version; everything relies on someone remembering to bump `ENGINE_ID`. Maia shares the engine's record, so a new Maia model forces a Stockfish re-run, and switching Fast/Deep re-runs Maia.
- **Node budgets are defined in 4 places** (`stockfish.ts`, `scripts/analyse.ts`, `timing.ts`, `before.ts`).
- **Separate copies of shared logic.** `scripts/reference.ts` has its own UCI client, and `library/profiles.ts` has its own chess.com queue without back-off.
- **No partial save.** Leaving a game at 90% restarts the analysis from zero.
- **Test gaps:** the engine crash path, `analyseGame` paths, the React hooks, the Maia worker, `explain`. The Maia reference has no castling or promotion positions.
- **Licence:** Stockfish and Merida are GPL, the board is AGPL, and the Maia-3 weights are probably AGPL, yet the repo is MIT. This matters only before going public.

---

## C. Chess-analysis improvements

**Stockfish (objective).** Keep the current design and fix correctness:

- Send `position fen <start> moves …` so the engine sees repetitions. Use chess.js `isDraw()` with the game history for the final position.
- Give mates a value above any centipawn score when grading. Keep the ±1000 cap only for accuracy and the graph. Add a "missed mate" rule: the best move mates, the played move does not, and the played move keeps less than a forced mate. Label that Miss, or Mistake when the position is still winning.
- Read the engine's choice from `bestmove`.
- Take ACPL from the same per-move losses as the labels, with book moves at 0.
- Do **not** add MultiPV or a bigger budget. CALIBRATION.md shows they did not help.

**Move classification.** The thresholds themselves (chess.com's published expected-points limits plus a 0.5% "Best" margin) are sensible and calibrated. Fix the obvious-move cases:

- **Great** should require a _non-obvious_ only move. Exclude:
  - (a) captures where SEE ≥ the gap, i.e. taking hung material;
  - (b) positions where every other legal move loses a lot because the player is in check or has ≤2 legal moves;
  - (c) recaptures (already done).
- **Brilliant** stays as it is, but add the pin check to SEE, or require the offered piece to have been safe _before_ the move.

**Maia (human context).** Use it only for "how human-like or how strong do these moves look". Never feed its probabilities into the labels or the accuracy.

- Replace the 3-point parabola with an exact likelihood on about 9 ratings (600–2600, every 250). About 2.7 s of model time per game, running in parallel with the engine.
- Store the full per-rating curve, under its own key `maia|gameId|modelId`.
- Fit the mapping from Maia's scale to chess.com per time class (monotone or linear in posterior mean and SD), with the split **by player**.
- Show a range, not a single rounded-up number: for example "≈1050 (850–1250)". Widen the range with a factor fitted so that 80% of test players fall inside the 80% range.

**Apparent playing strength.** One game gives a rough number at best. The reliable figure comes from **pooling the per-move log-likelihoods over the last N games of one time class**: 10 games narrow the range by about 3×. It is cheap, because the curves are already saved per game. This is a later feature, not part of the fixes. If Maia fails, show "—" or a clearly marked "very rough" engine estimate.

**How the two interact:** Stockfish answers "how good was the move"; Maia answers "which rating plays moves like this". They meet only in the UI, plus optionally one fitted calibration, which today gave no gain (163 vs 164).

---

## D. Architecture and technology

| Option                                              | Problem it would solve                          | Exists here?                                                         | Gain                                           | Complexity                                                                         | Verdict                          |
| --------------------------------------------------- | ----------------------------------------------- | -------------------------------------------------------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------- | -------------------------------- |
| Keep TS + browser                                   | —                                               | —                                                                    | —                                              | —                                                                                  | **Keep**                         |
| Rust / Rust→WASM for parsing and classification     | slow glue code                                  | **No**: glue is ~5% (measured)                                       | <5%                                            | High (second toolchain, port tests)                                                | No                               |
| Native C++ rewrite                                  | same                                            | No                                                                   | <5%, and the browser UI is lost                | Very high                                                                          | No                               |
| Multi-threaded WASM SF (COOP/COEP)                  | one search per core                             | No: N workers already use the cores                                  | ~0, and results stop repeating; blocks avatars | Medium                                                                             | No                               |
| Native SF helper (Tauri sidecar or localhost)       | WASM is ~1.5–2.5× slower than native (estimate) | Yes, mildly                                                          | Deep 37 s → ~15–25 s                           | Medium-high; must keep the lite net or recalibrate; conflicts with a Vercel deploy | Only if Deep's wait really hurts |
| Position-level eval cache                           | repeated positions                              | Barely: book positions already cost 5k nodes                         | Small                                          | Low                                                                                | No                               |
| **Save partial evals (resume)**                     | leaving at 90% loses the work                   | **Yes**                                                              | Large for UX                                   | Low                                                                                | **Yes**                          |
| Maia int8 quantisation                              | download and inference cost                     | Mildly (12 MB model)                                                 | ~6 MB smaller, maybe 1.5× faster               | Low; must re-verify against the reference                                          | Optional experiment              |
| Maia 23M / 79M                                      | model quality                                   | Not the limit: the error comes from sample size and the 3-point grid | Unknown                                        | 46–160 MB download                                                                 | Not now                          |
| WebGPU / WebNN for Maia                             | —                                               | No                                                                   | ≈0 for a 5M model                              | Medium                                                                             | No                               |
| Load the Maia model once; cap workers by core count | 3× load, CPU contention                         | Probably (H5)                                                        | Less memory and bandwidth                      | Low                                                                                | Yes                              |

**Raspberry Pi 5.**

- **Not useful for faster analysis.** A native lite build on 4 A76 cores is about as fast as the laptop's 6 WASM workers today. A browser on the Pi would be 3–5× slower. Cooling is fine (≈60 °C under sustained load with the active cooler), but the cores are slow.
- **Maia runs fine on it**, but Maia was never the bottleneck.
- **A Hailo AI HAT would not help.** It needs int8 HEF models compiled from ONNX. Maia might compile but already takes milliseconds on a CPU. Stockfish's NNUE cannot use an accelerator at all.
- **The only sensible role** is an always-on home server _if_ the backend idea goes ahead: overnight sync and batch analysis, where speed does not matter. That is not recommended now.

**What stays the same:** the monorepo layout, core/web split, `UciTransport`/`EnginePool`, determinism, the evals-only storage, the calibration workflow, and the WASM-in-browser design.
**What gets simpler:** one place for the search budgets (`CONFIG.search`), with the cache key derived from them; Maia records split from engine records; `reference.ts` reuses `UciEngine`; `profiles.ts` reuses `ChessComClient`'s queue.
**What gets rewritten:** nothing wholesale. Two parts are reworked: the Maia curve and Elo step (`elo/maia.ts` `ratingFromCurve`, `estimate.ts`, `fit-elo.ts`), and the Great rule.

---

## E. Roadmap (each phase on its own branch, pushed for review)

### 1. Essential correctness fixes

| #   | Item                                                                                                        | Files                                                                      | Complexity              | Benefit                                         |
| --- | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ----------------------- | ----------------------------------------------- |
| 1.1 | Repetition and 50-move draws: `position fen <initial> moves …`; history-aware `terminalEval`                | `core/engine.ts`, `evaluate.ts`                                            | S                       | High (wrong labels in drawn and repeated games) |
| 1.2 | Mates rank above centipawns when grading; missed-mate rule                                                  | `winprob.ts`, `classify.ts`, `config.ts`, `explain.ts`                     | M                       | High                                            |
| 1.3 | Great: no hung-material captures or forced check escapes                                                    | `classify.ts` (`needsSecondLine`, Great rule), reuse `tactics.bestCapture` | S                       | Medium-high (Great inflation)                   |
| 1.4 | ACPL from label losses, book = 0                                                                            | `classify.ts` `statsFor`                                                   | S                       | Medium (refit the fallback afterwards)          |
| 1.5 | Abort the whole game on the first failure; stop the respawn storm; search timeout; read `bestmove`          | `useAnalysis.ts`, `evaluate.ts`, `engine.ts`                               | M                       | Medium (reliability)                            |
| 1.6 | `useStored` `.catch` plus an error boundary around the review                                               | `storage/hooks.ts`, `GamePanels.tsx`                                       | S                       | Medium                                          |
| 1.7 | After 1.1–1.4: bump `ENGINE_ID`, re-run `labels.ts`, `fit-accuracy.ts`, `fit-elo.ts`, update CALIBRATION.md | scripts                                                                    | M (mostly machine time) | Required to keep the numbers honest             |

### 2. Simplification and cleanup

| #   | Item                                                                                      | Complexity | Benefit                                      |
| --- | ----------------------------------------------------------------------------------------- | ---------- | -------------------------------------------- |
| 2.1 | Node budgets in `CONFIG.search`; cache key built from engine + budget + search config     | S          | Fewer stale-cache mistakes                   |
| 2.2 | Maia stored as `maia                                                                      | gameId     | modelId`, independent of strength and engine | S   | No needless re-runs |
| 2.3 | `reference.ts` → `UciEngine`; `profiles.ts` → `ChessComClient` queue                      | S          | Less duplicate code                          |
| 2.4 | Tests: engine crash path, `analyseGame` paths, Maia reference with castling and promotion | M          | Safety for the rest                          |

### 3. Performance

| #   | Item                                                                                                                             | Complexity | Benefit                                     |
| --- | -------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------- |
| 3.1 | Save partial evals per position and resume                                                                                       | S-M        | Large: no restart after leaving or an error |
| 3.2 | Load the Maia model once; cap Maia workers to fit the cores; build Maia inputs in the worker (removes a 72 ms main-thread block) | M          | Medium on 4-core machines and phones        |
| 3.3 | Memoise per-ply verdicts during live redraws                                                                                     | S          | Small                                       |
| 3.4 | `vercel.json`: `immutable` cache for `/assets` (before deploy)                                                                   | S          | Small                                       |

### 4. Optional experiments

| #   | Item                                                                             | Complexity | Benefit                                                                   |
| --- | -------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------- |
| 4.1 | Maia: 9-point exact grid, by-player split, calibrated range display, no round-up | M          | Most likely to improve Elo honesty and accuracy                           |
| 4.2 | Multi-game pooled "playing strength" per time class                              | M          | The only statistically reliable rating (a new feature, so needs approval) |
| 4.3 | Maia int8                                                                        | S          | Small                                                                     |
| 4.4 | Native SF sidecar                                                                | M-H        | ~2× on Deep; only if it matters                                           |
| 4.5 | Fallback Elo shown as "very rough" or hidden                                     | S          | Honesty                                                                   |

---

## F. Final recommendation

Starting today, I would build **the same architecture**: a TypeScript core with no UI, a browser SPA, a pool of deterministic single-thread WASM Stockfish workers searching each position once with a fixed node budget, raw evals stored and everything else derived, and Maia-3 5M in workers kept separate from the engine. The MVP made the right big decisions. The problems are local: draws and mates are not detected properly, the Great rule fires on obvious moves, the Elo is coarse and overconfident, and failures are not handled robustly. None of this justifies Rust, C++, a backend or new hardware. **Do phase 1, then 2 and 3.1; then decide on 4.1.** The Pi 5 is only relevant if a backend is approved later.

## Verification (for each implementation branch)

- `node scripts/vitest.mjs run`: all green, plus new unit tests per fix: a repetition game; mate-in-1 vs +12; Nxh4 after Qh4?? is not Great; ACPL equals the label losses; an aborted pool stops queued jobs.
- `scripts/repeatable.test.ts` still passes (determinism).
- Re-run `labels.ts`, `fit-accuracy.ts` and `fit-elo.ts`, then compare with the current CALIBRATION.md tables. Label agreement must not drop; the accuracy error should stay about 4.7.
- Browser check of list → analysis → summary → review at the three viewports, including leaving at 50% and coming back (3.1).
