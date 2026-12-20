# Review screen design brief

> None of the three designs below was kept. The current look follows chess.com: dark greys, its move
> signs, and a white bubble for the verdict, with a Lichess wood board and Merida pieces. The readability rules, the screen flow
> and the player bars below still apply.

**Locked on 13 December 2026:** the Merida pieces and the `wood4` board. Francisco is happy with them, so
do not change them unless asked. The rest of the look is still open.

In the summary: counts keep their class colour when they are 0, and each player is a column of name,
picture (green edge for the winner) and accuracy, without the rating.

It was written for three review designs and refines section 3.4 of `SPEC.md`.

## Guidance from Francisco

> I don't like Lichess's review UI: the accuracy numbers are tiny and everything is cramped. I want
> the visual style of chess.com's Game Review instead. That means:
>
> - big, bold accuracy numbers as the hero of the summary card;
> - chunky rounded buttons;
> - generous spacing;
> - a clear hierarchy (summary first, details on demand);
> - large, readable classification icons and counts.
>
> Use chess.com as inspiration only, not something to copy. We still use our own colours, icons and
> piece set, as in SPEC.md.
>
> Each prototype should have its own variation of that style, so they don't all look the same:
>
> - **A (classic):** closest in spirit to chess.com. A dark theme, a big summary card with the two
>   accuracies side by side, and a large "Start Review" button.
> - **B (library):** a lighter, dashboard-like look. Card-based, with the accuracy shown as a large
>   circular gauge or progress ring, and the same big-number readability.
> - **C (maia):** a bolder, more modern take. Glassy or gradient cards, a big estimated Elo as the
>   hero number, and accuracy secondary but still large.
>
> Minimum readability rules for all three:
>
> - accuracy and Elo numbers at least ~32px on desktop and ~28px on mobile;
> - body text at least 14px;
> - no dense tables in the summary.
>
> Include screenshots so I can compare.

## How it maps to the app

The three prototypes are now three designs inside one app: `classic`, `library` and `maia`. They
share the engine, storage, Elo estimate, board and icons. Only layout, styling and flow differ.

## Screen flow (second message, same for all three designs)

> The Lichess move list is what I DON'T want. It is cluttered: every mistake inserts a block of text
> ("Blunder. h4 was best.") plus a full engine line between the moves.
>
> The chess.com screenshots show the structure I want. Use them for flow and layout only. Don't copy
> their icons, colours, coach character or exact styling.
>
> **Screen 1 — Summary** ("home" of a game), shown before the review starts:
>
> - Both players (name and rating) at the top.
> - Accuracy for each player in large, bold boxes.
> - A table of classification counts: one row per class (Brilliant, Great, Best, Excellent, Good,
>   Book, Inaccuracy, Mistake, Miss, Blunder). Each row has my count on the left, our icon in the
>   middle and the opponent's count on the right. Colour each count with its class colour. Hide the
>   rarer classes behind a "show more" chevron.
> - The estimated Elo ("Game Rating") for each player in large boxes below the table.
> - One big primary "Start Review" button at the bottom.
>
> **Screen 2 — Review** (opens after pressing Start Review):
>
> - At the top, a single feedback card for the current move only: its classification icon, a one-line
>   message ("cxb5 is best" / "Blunder — Kh8 was best") and the eval. Add an "Explain" button that
>   expands the short explanation and best line inside that card, plus a "Next" button. Use a plain
>   card here, not a coach character.
> - The move list comes next: a clean 2-column table (move number, white, black). Classified moves
>   are shown only by colour plus a small icon next to the move. There must be no text and no engine
>   lines inserted between moves, ever.
> - Clicking a move jumps the board to it and updates the feedback card.
> - The eval graph sits at the bottom of the panel. It's an area chart with white/black fill and
>   coloured dots for key moments (brilliant, great, mistake, miss, blunder), plus a vertical marker
>   for the current move. The graph is clickable.
> - Big navigation buttons at the very bottom: first, previous, play/autoplay, next, last.
>
> Each prototype keeps its own visual variation of this, but they all use this same two-screen flow
> and the clean move list. Please send updated screenshots of both screens when done.

### What the chess.com screenshots show (structure only)

- **Summary:** one tall panel beside the board. Labels on the left, my values in the middle, the
  opponent's on the right. Rows are about 50px tall with nothing else competing for attention. Always
  visible: Great, Best, Excellent, Mistake, Miss, Blunder. The "Start Review" button spans the panel.
- **Review:** feedback card, then two equal wide buttons (Explain, Next), then the move list as the
  only scrolling part, then the graph, then five equal navigation buttons.

### Decisions where the messages meet

- The counts table replaces the earlier "no dense tables" rule. Its rows stay large and spaced.
- `maia` keeps the estimated Elo as its hero at the top of the summary, then accuracy, then the
  table. `classic` and `library` put the Elo boxes below the table.
- "My" side is always on the left, whichever colour I played.
- Brilliant also stays visible whenever either player has one.
- The eval graph, marker, dots and move list behaviour are shared components with per-design styling.

## Player bars (third message, same for all three designs)

> Add a player bar above and below the board. Opponent on top, me (franciscoboavida) at the bottom.
> Default the board orientation so my pieces are at the bottom. When the board is flipped, the bars
> swap with it.
>
> Each bar shows: avatar, username, rating in brackets, a country flag, and a clock on the right.
>
> **Avatar and flag data**
>
> - Fetch `https://api.chess.com/pub/player/{username}`. It returns `avatar` (an image URL) and
>   `country` (an API URL ending in the ISO code, e.g. `/pub/country/PT`).
> - Cache profiles locally so each player is fetched only once.
> - Missing avatar: use our own generic placeholder, not chess.com's pawn image.
> - Flags: use emoji flags or an open-licensed flag icon set (e.g. flag-icons, MIT). Don't use
>   chess.com's flag images.
>
> **Clock**
>
> - Parse the `[%clk h:mm:ss]` comments in core (`pgn.ts`) so that, as I step through the game, each
>   clock shows the time that player had left at that move.
> - At the start position, show the initial time from the TimeControl header (e.g. 300 → 5:00,
>   180+2 → 3:00).
> - Clock colour matches the player's piece colour: a light box with dark digits for White, a dark
>   box with light digits for Black. Highlight the clock of the side to move (e.g. a brighter border
>   or a small active indicator). Show low time (< 20s) in red.
>
> **Nice extra (optional):** in the move list, a small bar next to each move showing how long that
> move took, computed from consecutive `%clk` values. The bar width is proportional to the time spent.

### Decisions

- Flags use `flag-icons` (MIT). Windows has no emoji flags and would show two letters instead.
- The player bar, clocks and time bars are shared components; designs style them through CSS
  variables. Daily games have no running clock, so their clock is hidden.
- The time bars are included. They carry no text, so the move list stays clean.
