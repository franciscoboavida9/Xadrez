# Design

> The look follows chess.com: dark greys, its move signs, and a white bubble for the verdict, with a Lichess
> wood board and Merida pieces. This brief was written for three designs, of which none was kept; what is
> left here still applies.

**Locked on 13 December 2026:** the Merida pieces and the `wood4` board. Francisco is happy with them, so
do not change them unless asked.

In the summary: counts keep their class colour when they are 0, and each player is a column of name,
picture (green edge for the winner) and accuracy, without the rating. On the PC everything down to the Elo
fits without scrolling from 650px of window height, also with a row for Brilliant.

In the game list, the status is one line without the username, so the list does not jump when it changes. A filter
without games says "No games". The green buttons keep white text: darker ones were shown and turned down (26 December).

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
> piece set.
>
> Minimum readability rules:
>
> - accuracy and Elo numbers at least ~32px on desktop and ~28px on mobile;
> - body text at least 14px;
> - no dense tables in the summary.

## Screen flow (second message)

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

### What the chess.com screenshots show (structure only)

- **Summary:** one tall panel beside the board. Labels on the left, my values in the middle, the
  opponent's on the right. Rows are about 50px tall with nothing else competing for attention. Always
  visible: Great, Best, Excellent, Mistake, Miss, Blunder. The "Start Review" button spans the panel.
- **Review:** feedback card, then two equal wide buttons (Explain, Next), then the move list as the
  only scrolling part, then the graph, then five equal navigation buttons.

### Decisions where the messages meet

- The counts table replaces the earlier "no dense tables" rule. Its rows stay large and spaced.
- "My" side is always on the left, whichever colour I played.
- Brilliant also stays visible whenever either player has one.

### Changed since: Review and Analysis (24 December 2026)

Chosen by Francisco from prototypes in the real app, after chess.com's two panels:

- Two tabs on top of the panel. **Review** has the card, the moves and the graph; **Analysis** has the verdict
  in one row, the engine's three lines and the moves. The engine's lines are never in the review.
- **Explain** no longer opens text in the card: the reason is always there, and the button plays the line on the
  board. **Best** shows the better move. Off the game the green button is **Resume**, which leads back.
- One exception to "nothing between the moves": a line the user tries stands in a small row under the move it
  replaces, and only while they look at that move. Judged by colour, without icons or text.
- The mouse on a move of a line shows a small board with the position after it, for whoever does not read the
  notation. Touch has no hover; there a tap plays the move on the board.
- With a mouse the user can draw: dragging with the right button gives a blue arrow, a right click a blue ring around
  the piece, and the same again takes it away (25 December). A left click or another position clears them all. No
  button, and nothing on phones. Where the app already has an arrow, that one stays.
- **Retry** stands between Best and Next, on after an inaccuracy or worse (25 December). It puts the position before the
  move on the board, with the card "Find a better move" and the buttons **Hint** (first the piece, then the whole
  move) and **Stop**. A wrong move also gets the green **Try again**. Solved is an excellent move or better; a good one
  is not enough. Until then nothing on the page gives the answer away, and opening Analysis stops the retry.
- **Best move line**, the arrow next to flip, turns the green arrow on the board on and off, green while it is on. Off,
  the review does not name the better move either, and Explain does not play it: only the Best button does. The lines in
  Analysis stay. The browser remembers it with the settings.
- The browser's back, or a swipe on a phone, leads from the review to the summary, like the arrow in the head, and
  forward returns to the same move (26 December).
- The board has no other colours off the game. An earlier version with a purple edge and white boxes was too much.

## Player bars (third message)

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
- Daily games have no running clock, so their clock is hidden.
- The time bars are included. They carry no text, so the move list stays clean.

## Phones (24 December 2026)

Below 1024 px a game goes through chess.com's phone screens, with our own look:

- **Loading**, while the game is analysed: the board runs through the game above a thick bar with the percentage, and
  nothing else. The first look fills the first 10%. The bar fills up before the summary comes by itself, and an
  analysed game goes straight to the summary. If the analysis fails, the summary comes with what is known.
- **Summary**: the same rows as on the PC, with a lower graph. Up to 480 px wide it is tighter, so that everything from the graph to the
  Elo fits above Start Review at 393x694. Accuracy and Elo are 28 px there, and the note under the Elo shows only as
  a warning.

**Review** and **Analysis** are one column that fills the window without scrolling:

- Head: back, title, a button that switches **Analysis** on and off, Best move line, flip. No tabs.
- The eval bar lies flat, White on the left whichever side is at the bottom.
- The verdict card, or in Analysis the engine's three lines at exactly the same height.
- The board, as wide as the window, or as wide as the height leaves room for (at least 280px; then the page scrolls,
  as on a phone on its side). It has the same place in both and on every move.
- The moves in one row that scrolls sideways, the current one in the middle, between Previous and Next. A line the
  user tries stands in that row on a dark ground, after the move it replaces.
- **Explain**, **Best**, **Retry** and the green **Next** or **Resume**, in Analysis too. Off the game Explain is grey instead
  of gone, so the buttons keep their places.

There are no player bars, clocks, graph, time bars, or buttons for first, last and play.

The tabs **Games** and **Progress** are in a bar at the bottom of the window, so "Load more" is at the end of the list
instead of always in sight. A game has no such bar.

## Progress (25 December 2026)

Chosen by Francisco from prototypes. From top to bottom:

- **Analyse N games**, for the games of the list that are not analysed yet. While it runs the bar stands in its place,
  with the count, the minutes left, pause and cancel, and the tab says "14 / 64". Nothing is there when all are done.
  Before any game is analysed the button is green and alone.
- The same filters as in Games.
- **Accuracy** and **Estimated Elo**, the averages of the last 10 games, each with its change from 10 games before
  (from 15 games on). The one that is pressed shows its chart: a dot for each game, a line for the average, and in the
  Elo a grey line for the real rating. The mouse or a finger on it shows the game. Games that are too short for an Elo
  are left out.
- **Worst blunders**, one at a time and large: on the PC on the big board, on a phone on a board of its own. This one is
  "for now".
