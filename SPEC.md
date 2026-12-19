# chess-review — Project Spec for Claude Code

> Read this whole file before doing anything. It describes what I want, how I want the work organised (a small agent team building 3 competing prototypes), and what "done" looks like.

---

## 0. Corrections (December 2026)

The rest of this file is the original request, unchanged. Where it disagrees with this section or
with `DESIGN_BRIEF.md`, those two are right.

**What is being built**

- A simple MVP first: one page with the board on the left and one panel on the right (my games, then
  the summary, then the review). `README.md` describes it.
- Set aside for later, on the branch `parked/extra-features` and listed in `BACKLOG.md`: designs B and
  C, trends, filters, batch analysis, Retry and backups.
- One app (`apps/web`, Vite + React) instead of three separate prototypes. This replaces the layout in
  section 2 and the separate stacks in section 6.
- npm workspaces instead of pnpm.
- Work is pushed on a branch. Francisco reviews and merges.

**chess.com (3.1)**

- The API can be called straight from the browser, so there is no serverless route.
- A custom `If-None-Match` header is refused (403). The browser's own cache sends ETags instead:
  unchanged months come back as 304.
- Browsers do not let a page set a useful `User-Agent`.
- Opening the app fetches only the current month. Older months load on request.

**Engine (3.2)**

- One engine needs about two minutes per game at depth 16, so several run side by side (up to 11).
- Each position gets a fixed number of nodes instead of a depth: 150,000 for "Fast", 500,000 for
  "Deep", and half of that on phones.
- There is no MultiPV 2: it costs more and did not make the labels better (`CALIBRATION.md`). The
  second-best move is looked up only where it decides between Best, Great and Brilliant.
- The engine is cleared before every position, so a game always gets the same result.

**Accuracy and labels (4.2, 4.3)**

- The app uses a formula fitted to chess.com's accuracies instead of Lichess's. Lichess's is kept in
  `lichess.ts` and gives the same numbers as Lichess itself. It adds 1 point to every move's accuracy
  (capped at 100) and caps evaluations at 1000 centipawns.
- A move that loses less than 0.5% win chance is Best, even if the engine preferred another one.
- chess.com also adjusts its labels to the player's rating, so ours will not always match.

**Estimated Elo (4.5, 6)**

- The real ratings are not used. The estimate comes from Maia-3 plus a small fitted formula, with a
  formula on the engine's numbers as the fallback: `packages/core/src/elo/`. `elo/heuristic.ts` does
  not exist. The shown number is rounded to the nearest multiple of 50.
- It is Maia-3, not Maia-2. Maia-2 puts everyone under 1100 in one group, and 81% of
  the player ratings in these games are below that. Maia-3 covers 600-2600 and runs in the browser, so
  no Python service is needed. Its licence is AGPL-3.0, not MIT.

**Hosting (6, 7)**

- Vercel can run PyTorch, contrary to what section 6 says; it is just not needed. Hugging Face Docker
  Spaces need a paid plan, and Render's free tier has 512 MB of memory.
- The URL does not have to be public: Vercel's free plan can put a login in front of every
  deployment ("All Deployments").

**The games**

- The history had 3,285 games on 13 December 2026. 18 are chess variants and are skipped. 1,041 have
  chess.com's own accuracy.

---

## 1. TL;DR

Build a **personal, free alternative to chess.com's Game Review**:

- It pulls **my games automatically** from chess.com (username: `franciscoboavida`).
- It analyses each game with **Stockfish**.
- It shows a review that looks and feels like chess.com's: an eval bar and graph, colour-coded move classifications (**Brilliant**, Great, Best, Excellent, Good, Book, Inaccuracy, Mistake, Miss, Blunder), **accuracy %** for both players, and an **estimated Elo** ("you played like a ~1650") for both players.

It is for **me only**. It lives in a **private GitHub repo** called `chess-review` and gets deployed to **Vercel**.

I want a **team of at most 3 agents** to build **3 different prototypes** of this, so I can compare them and pick the best one to keep developing.

About me: I'm a 3rd-year Informatics Engineering student. My goal here is to see what Claude can build quickly, not to learn every detail. Please:

- Keep explanations short.
- Make sensible decisions yourself instead of asking me lots of questions.
- **Run and verify everything yourself** (tests, dev server, screenshots) before telling me it works.

---

## 2. Team & workflow (max 3 agents)

### Roles

- **Lead (you, the main session)** coordinates the work, builds the shared core library (Phase 1), reviews the prototypes, and writes the final comparison.
- **Agent A, Agent B, Agent C**: each builds **one** prototype (Phase 2) in parallel. **Never run more than 3 subagents at the same time.**

### Repo layout (monorepo, pnpm workspaces)

```
chess-review/
├── SPEC.md                  ← this file
├── COMPARISON.md            ← written by Lead at the end
├── packages/
│   └── core/                ← shared, framework-agnostic TS logic (Phase 1)
└── prototypes/
    ├── a-classic/           ← Agent A
    ├── b-library/           ← Agent B
    └── c-maia/              ← Agent C
```

### Rules for agents

- Each agent works **only inside its own `prototypes/<x>/` folder**. Agents must not edit `packages/core` directly. If core needs a change, the agent tells the Lead and the Lead makes it, so the three prototypes don't fight over shared code.
- Each prototype must be **independently runnable** (`pnpm --filter <name> dev`) and **independently deployable** to Vercel, with its folder as the Vercel "Root Directory".
- Commit often with clear messages. Use the prefixes `core:`, `proto-a:`, `proto-b:`, `proto-c:`.
- Before an agent reports "done", it must:
  1. run its tests,
  2. start the dev server,
  3. load a real game of mine,
  4. take **Playwright screenshots** of the review screen,
  5. save them in `prototypes/<x>/screenshots/`.

### Phases

1. **Phase 0 (Lead):** scaffold the monorepo, set up TypeScript, Vitest, ESLint and Prettier.
2. **Phase 1 (Lead):** build and unit-test `packages/core` (Section 5).
3. **Phase 2 (Agents A/B/C in parallel):** build the three prototypes (Section 6).
4. **Phase 3 (Lead):** review each prototype and fix obvious breakages. Then write `COMPARISON.md` with:
   - screenshots side by side,
   - what each prototype does well and badly,
   - how well its accuracy and Elo numbers match chess.com on a few games,
   - which prototype you recommend and why.
5. **Phase 4 (only after I choose):** polish the chosen prototype and deploy it. **Ask me before deploying** — I'll handle the Vercel login and linking.

---

## 3. Features (all prototypes must have these)

### 3.1 Game import from chess.com

Use the **chess.com Published-Data API (PubAPI)**. It is public and read-only, and it needs no login and no API key.

- `GET https://api.chess.com/pub/player/{username}/games/archives` returns the list of monthly archive URLs.
- `GET https://api.chess.com/pub/player/{username}/games/{YYYY}/{MM}` returns that month's games as JSON. Each game includes its `pgn`, `url`, `time_class`, `rated`, the `white` and `black` objects (username, rating, result), and `end_time`.
- Etiquette:
  - make requests **serially**, never in parallel;
  - send a descriptive `User-Agent` (e.g. `chess-review personal tool (github: <me>)`);
  - handle `429` responses with backoff;
  - use ETag / `If-None-Match` caching where possible.
- If the browser hits CORS problems, call the API through a tiny serverless route (`/api/chesscom/...`) on Vercel.
- The default username is `franciscoboavida`, but it must be configurable in a settings screen.
- **Auto-sync:** on app open, fetch the current month's archive and add any new games. A "Sync" button does the same on demand.
- A **manual "Paste PGN"** option is also required, as a fallback.
- Show a **game list** with: opponent, both ratings, result, time control, date and opening. Once a game is analysed, also show my accuracy and estimated Elo.

### 3.2 Engine analysis

- **Stockfish runs in the browser** as WASM in a **Web Worker**, so there are no server costs. Use the `stockfish` npm package (stockfish.js) or an equivalent.
- Prefer the **single-threaded "lite" NNUE build**. The multi-threaded build needs `SharedArrayBuffer`, which requires COOP/COEP headers. If a prototype does use threads, it must set those headers in `vercel.json` / `next.config` and confirm they work.
- Analyse every position of the game:
  - default **depth 16–18** (configurable), or a movetime budget;
  - use **MultiPV 2**, because the second-best line is needed for "Great" and "Brilliant" detection.
- Show a **progress bar** during analysis. Analysis of a typical 40-move game should take well under a minute on a laptop.
- **Cache results** in IndexedDB, keyed by game id + engine settings, so a game is never analysed twice.

### 3.3 Review screen (the main UI)

Use a layout similar to chess.com's review:

- **Left side:** the board, with a vertical **eval bar** next to it.
- **Right side:** a panel containing:
  - the **summary**: both players' names and ratings, **accuracy %**, **estimated Elo**, and a count of each classification per player;
  - an **eval graph** over the whole game. Clicking the graph jumps to that move, and key moments (blunders, brilliants) get coloured dots;
  - the **move list**, with a classification icon next to each move;
  - for the current move: its classification, a short explanation ("Blunder — this hangs the knight"), the **engine's best move** shown as an arrow on the board, and the best line in SAN.
- **Navigation:** first / previous / next / last buttons, keyboard arrows, and **flip board**.
- When stepping through moves, show an arrow for the move played and a different-coloured arrow for the best move.
- The layout must also work on mobile (stacked vertically).

### 3.4 Visual identity — IMPORTANT

The **layout and UX** should feel like chess.com's review. However, **do NOT copy chess.com's assets**, which chess.com explicitly asks people to respect. That means no copying of:

- their board colour palette,
- their piece images,
- their sound effects,
- their move-classification icons (the "!!", "??" glyph badges and their exact styling).

Instead:

- Use an **open-licensed piece set**, such as the Lichess piece sets (e.g. cburnett). Check the licence and note it in the README.
- Use our own board colours.
- **Draw our own SVG classification icons.** Use a consistent colour per class (teal-ish for brilliant, blue for great, green for best/excellent/good, yellow for inaccuracy, orange for mistake, red for blunder, a distinct colour for miss and book). They must look different from chess.com's badges.
- Sounds are optional. If added, use self-made or CC0 sounds.

---

## 4. The analysis maths (implement in `packages/core`)

### 4.1 Win probability (Lichess formula, open source)

Convert Stockfish centipawns `cp` into a win percentage, from the side to move's perspective, and normalise it to the player's perspective:

```
Win% = 50 + 50 * (2 / (1 + exp(-0.00368208 * cp)) - 1)
```

Mate scores should be mapped to a large cp value (e.g. ±1000 or more, as Lichess does) before applying the formula. The "expected points" for a position are `Win% / 100`.

### 4.2 Move accuracy and game accuracy (Lichess)

Per-move accuracy, where the win percentages are from the **mover's** perspective:

```
moveAccuracy = 103.1668 * exp(-0.04354 * (winBefore - winAfter)) - 3.1669
```

Clamp the result to [0, 100].

For **game accuracy**, port Lichess's `AccuracyPercent` logic from the `lichess-org/lila` source. In short, it takes the **average of a volatility-weighted mean and a harmonic mean** of the per-move accuracies. The weights come from the standard deviation of win% over sliding windows, clamped. Port it faithfully and add unit tests that compare against a couple of real Lichess-analysed games.

### 4.3 Move classification

Compute the **expected-points loss** for each move: `loss = expectedPoints(best move) − expectedPoints(played move)`, from the mover's perspective.

Starting thresholds (tune later):

| Class | Rule |
|---|---|
| **Book** | The position is in an opening database. Use `lichess-org/chess-openings` (CC0 TSV, ECO + names), bundled locally. This also gives the opening name for the game. |
| **Best** | Played move = engine's top move. |
| **Excellent** | loss ≤ 0.02 |
| **Good** | 0.02 < loss ≤ 0.05 |
| **Inaccuracy** | 0.05 < loss ≤ 0.10 |
| **Mistake** | 0.10 < loss ≤ 0.20 |
| **Blunder** | loss > 0.20 |
| **Miss** | The opponent's previous move was a mistake or blunder, and this move fails to punish it. In other words, the best move kept the big advantage but the played move gives most of it back. |
| **Great** | Best (or near-best) move that is the **only good move**: the second-best move (MultiPV 2) loses ≥ 0.10–0.15 expected points. It should also be a critical moment, e.g. it changes the outcome or holds a position that would otherwise be lost. |
| **Brilliant** | See 4.4. |

### 4.4 Brilliant detection (approximation — chess.com's rule is secret)

A move is **Brilliant** if **all** of the following hold:

1. It is the best move, or within ~0.02 expected points of the best move.
2. It **sacrifices material**. Either the moved piece is left en prise, or another piece is left en prise, and a static exchange evaluation (SEE) of the resulting position shows the mover losing material. Exclude simple even trades, recaptures and pawn-only "sacrifices" of trivial value. A good minimum is a net loss of ≥ a minor piece or an exchange; a pawn sac may count only if it's the sole good move.
3. After the move, the mover is **not worse**: their win% is at least ~50.
4. Before the move, the mover was **not already completely winning**: their win% was below ~90–95. A sac in a totally won position isn't brilliant.
5. It is not a trivial forced recapture or a promotion.

Make the thresholds constants in one config file so they're easy to tune. Write unit tests with a few famous brilliant positions (e.g. well-known queen sacs) and with obvious non-brilliant trades.

### 4.5 Estimated Elo ("you played like a …")

chess.com's version (they call it "Effective Elo") is proprietary, so we approximate it. **Each prototype uses a different approach** (see Section 6), but all of them share the same output: `{ white: number, black: number, confidence: 'low' | 'medium' | 'high' }`. Show the result as e.g. "≈ 1650".

Short games (fewer than ~15 moves per side) should get `confidence: 'low'` and a note in the UI.

### 4.6 Explanations

For each non-book move, generate a **short, template-based explanation**. Examples:

- "Blunder — leaves the queen undefended."
- "Miss — Nxf7 would have won material."
- "Brilliant — sacrifices the rook for a winning attack."
- "Best move."

Use simple detection (hanging pieces, missed captures, missed mates, sacrifices). There is **no LLM**; it must be cheap and offline.

---

## 5. Phase 1 — `packages/core` (Lead)

This is pure TypeScript with no UI. It is used by all three prototypes. Suggested libraries: `chess.js` for move legality, PGN and FEN.

Modules:

- `chesscom.ts`: PubAPI client (archives, monthly games, PGN). It handles serial requests, the User-Agent, backoff and ETag caching.
- `pgn.ts`: parse PGN into a list of positions (FEN before and after each move, SAN, UCI, clocks if present), and read the headers (ratings, result, time control, ECO).
- `engine.ts`: a typed wrapper around a UCI engine running in a Web Worker. It exposes `analysePosition(fen, { depth, multipv })` and `analyseGame(positions, onProgress)`, and handles mate scores.
- `winprob.ts`, `accuracy.ts`: the formulas from 4.1 and 4.2.
- `classify.ts`: classification, plus brilliant/great/miss detection (4.3, 4.4), and SEE / hanging-piece helpers.
- `openings.ts`: book-move detection and the opening name, using the bundled lichess-org/chess-openings data.
- `elo/heuristic.ts`: a baseline Elo estimate from accuracy, ACPL and blunder rate, with sensible clamping (400–2800). This gives every prototype a fallback.
- `explain.ts`: template explanations (4.6).
- `types.ts`: shared types (`AnalysedGame`, `MoveReview`, `Classification`, `EloEstimate`, …).

**Tests (Vitest) are required**: formulas against known values, classification edge cases, a brilliant-detection suite, and PGN parsing of a real chess.com PGN (clocks, variants of headers). **The Lead must get core green before starting Phase 2.**

---

## 6. Phase 2 — The 3 prototypes

All three must implement every item in Section 3 using `packages/core`. They differ in **architecture, UX focus and Elo approach**, so I get a genuine choice.

### Prototype A — `a-classic` (Agent A): "Closest to chess.com"

- **Stack:** Next.js (App Router) + TypeScript + Tailwind + `react-chessboard` (or `chessground`; if chessground is used, note its GPL licence in the README — fine for a private repo).
- **Focus:** the most **faithful chess.com-like review experience**. This means:
  - a polished review screen;
  - a "Game Review" summary card at the top with big accuracy numbers and classification counts;
  - smooth move-stepping animations;
  - a "Key moments" button that jumps between brilliants and blunders;
  - a "Retry" mode: on a mistake, the user can try to find the better move on the board.
- **Elo approach:** the **heuristic** from core, hand-tuned so the numbers feel plausible.
- **Deploy target:** Vercel (Next.js, zero config).

### Prototype B — `b-library` (Agent B): "My chess dashboard"

- **Stack:** Vite + React + TypeScript (a pure SPA), Tailwind, IndexedDB via `idb` or Dexie.
- **Focus:** a **game library and progress tracking**, plus the same review screen:
  - a home dashboard with my last N games;
  - accuracy and estimated-Elo trends over time (charts);
  - filters by time control, colour and opening;
  - "worst blunders this month";
  - **batch analysis** in the background (a queue that analyses all un-analysed games one by one).
- **Elo approach:** a **data-driven regression fitted to my own games**.
  - The chess.com PGNs contain both players' real ratings (`WhiteElo`/`BlackElo`).
  - After batch-analysing a few hundred of my games, fit a simple regression of `actual rating ~ f(accuracy, ACPL, blunders/move, mistakes/move, time class)`. Use **both** players of every game as data points.
  - Store the coefficients locally and refit as more games are analysed.
  - Until enough games are analysed, fall back to the core heuristic.
  - Show the fit quality (e.g. MAE) on a settings/debug page.
- **Deploy target:** Vercel (static SPA, plus a serverless proxy only if CORS requires it).

### Prototype C — `c-maia` (Agent C): "Smartest Elo"

- **Stack:** Next.js + TypeScript frontend (it can reuse simpler UI patterns), plus a **small Python FastAPI service** in `prototypes/c-maia/elo-service/`.
- **Focus:** the **best-quality estimated Elo**, using **Maia-2** (CSSLab, University of Toronto, MIT licence, `pip install maia2`). Maia-2 is a human-move-prediction model conditioned on player rating.
- **Elo approach — likelihood over rating buckets:**
  - For each of the player's moves, ask Maia-2 for the probability of the move actually played, at each candidate rating.
  - Sum the log-probabilities per candidate rating.
  - The rating that **maximises the total log-likelihood** is the estimate.
  - Derive a confidence value from how peaked the curve is.
  - Optionally blend this with the engine-accuracy heuristic.
  - Use the correct model for the time control: Maia-2 has rapid and blitz checkpoints.
  - Note that Maia-2 is not, by itself, a calibrated individual-rating estimator. Our likelihood procedure is what turns it into one, so validate it against the real ratings in my games and report the MAE.
- **Hosting:** Vercel can't run PyTorch, so:
  - the frontend goes on Vercel;
  - the Elo service runs **locally** by default (`uvicorn`, with a `README` and a one-line start command), with a Dockerfile so it can later go on Hugging Face Spaces or Render (free tiers);
  - the frontend must **degrade gracefully**: if the service is unreachable, show the core heuristic Elo with a "basic estimate" label.

---

## 7. Non-functional requirements

- **Cost:** €0. Free tiers only, and no paid APIs.
- **Privacy:** there is no login system. The deployed URL will technically be public, so don't expose anything sensitive, and add `noindex` (a `robots` meta tag + `X-Robots-Tag`).
- **Performance:** the UI must stay responsive during analysis (the engine always runs in a worker).
- **Code quality:** TypeScript strict mode, ESLint + Prettier, no `any` in core, and a README per prototype covering how to run it, how to deploy it, and its known limitations.
- **Verification:** every agent tests its own work in a real browser (Playwright) before reporting. Use real games from `franciscoboavida`'s archive. Don't claim something works without having seen it work.

---

## 8. Definition of done (per prototype)

- [ ] Importing my games from chess.com works (auto-sync + Sync button), and Paste PGN works.
- [ ] Full-game Stockfish analysis runs in the browser with a progress bar and caching.
- [ ] The review screen has: board, eval bar, eval graph, move list with classification icons, best-move arrows, explanations, and navigation (buttons, keyboard, flip).
- [ ] Accuracy % for both players (Lichess method).
- [ ] All classifications appear, including **Brilliant**, Great, Miss and Book.
- [ ] An estimated Elo is shown for both players, using that prototype's approach.
- [ ] There are no chess.com assets; we use our own icons, an open piece set and our own colours.
- [ ] The layout works on mobile.
- [ ] Tests pass, screenshots are saved in `screenshots/`, and the README is written.
- [ ] The prototype is deployable to Vercel (A and B fully; C's frontend, plus a documented local Elo service).

## 9. Final deliverable from the Lead

`COMPARISON.md` containing:

- a screenshot table;
- a feature checklist per prototype;
- for **5 of my recent games**: our accuracy and Elo next to the real ratings of both players (and next to chess.com's numbers, if I paste them in);
- pros and cons of each prototype;
- a clear recommendation of which one to keep.

Then stop and wait for my choice.
