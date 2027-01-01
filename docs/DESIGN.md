# Design

> Dark greys with a touch of petrol, blue-petrol for the controls, and a dark card for the verdict with an edge in its
> colour, around a Lichess wood board and Merida pieces. The flow of the screens was inspired by chess.com's Game Review;
> the colours and the drawn signs are our own.

**Colours** (31 December 2026, chosen from prototypes, to look less like chess.com). The values are in `index.css`.

- Blue-petrol (`--accent`) is the identity colour. In the app it is for controls only: main buttons, progress, what is
  switched on. `--accent-light` is the same for icons and lines on a dark ground.
- The colours of the move classes are for moves. Green also means won, and red lost.
- The panel is lighter than the page. The verdict card is dark, never white.
- Turned down: cream or light grey as the main colour, neutral or warm greys, flat or outlined buttons, and three
  light designs with the board on the right. Then violet, and blue or petrol boards: the board stays wood, like the one
  the user plays on.
- The icon is the white Merida rook on blue-petrol, lit from above, with a soft shadow.

**Locked on 13 December 2026:** the Merida pieces and the `wood4` board. They are settled, so
do not change them unless asked.

In the summary: counts keep their class colour when they are 0, and each player is a column of name,
picture (green edge for the winner) and accuracy, without the rating. On the PC everything down to the Elo
fits without scrolling from 650px of window height, also with a row for Brilliant.

In the game list, the status is one line without the username, so the list does not jump when it changes. A filter
without games says "No games". The main buttons have white text.

**Names lead to that player's games** (29 December), without a button or a mark: they are underlined under the mouse. In
the list only on the PC, because on a phone a finger would hit them by accident; there the names in the summary do it. Names
in pasted games do nothing. On another player's page their name is the title, and the back arrow, straight to the user's own
games, stands in the place of Sync.

**chess.com and Lichess** (1 January 2027, chosen from previews in the real app): two buttons with the logo and the name, above
the username field. Somebody with a username on both gets the same two, smaller, as tabs above the list; they hide while the
settings are open, and on a phone they scroll away with the title. With one username, and on the page of another player, there are
none. Turned down: one logo next to the settings button, and switching only in the settings.

## What it should feel like

Lichess's review has tiny accuracy numbers, and everything in it is cramped. Aim for:

- big, bold accuracy numbers as the hero of the summary card;
- chunky rounded buttons;
- generous spacing;
- a clear hierarchy (summary first, details on demand);
- large, readable classification icons and counts.

chess.com is inspiration only, not something to copy.

Minimum readability rules:

- accuracy and Elo numbers at least ~32px on desktop and ~28px on mobile;
- body text at least 14px;
- no dense tables in the summary.

## Screen flow

The move list must not become like Lichess's, which is cluttered: every mistake inserts a block of text ("Blunder. h4
was best.") plus a full engine line between the moves.

chess.com's screens have the right structure. They are used for flow and layout only: no copying of their icons,
colours, coach character or exact styling.

**Screen 1: Summary** ("home" of a game), shown before the review starts:

- Both players (name and rating) at the top.
- Accuracy for each player in large, bold boxes.
- A table of classification counts: one row per class (Brilliant, Great, Best, Excellent, Good, Book, Inaccuracy,
  Mistake, Miss, Blunder). Each row has the user's count on the left, our icon in the middle and the opponent's count on
  the right. Each count has its class colour. The rarer classes hide behind a "show more" chevron.
- The estimated Elo ("Game Rating") for each player in large boxes below the table.
- One big primary "Start Review" button at the bottom.

**Screen 2: Review** (opens after pressing Start Review):

- At the top, a single feedback card for the current move only: its classification icon, a one-line message ("cxb5 is
  best" / "Blunder — Kh8 was best") and the eval. An "Explain" button expands the short explanation and best line inside
  that card, next to a "Next" button. It is a plain card, not a coach character.
- The move list comes next: a clean 2-column table (move number, white, black). Classified moves are shown only by
  colour plus a small icon next to the move. There must be no text and no engine lines inserted between moves, ever.
- Clicking a move jumps the board to it and updates the feedback card.
- The eval graph sits at the bottom of the panel. It's an area chart with white/black fill and coloured dots for key
  moments (brilliant, great, mistake, miss, blunder), plus a vertical marker for the current move. The graph is
  clickable.
- Big navigation buttons at the very bottom: first, previous, play/autoplay, next, last.

### What the chess.com screenshots show (structure only)

- **Summary:** one tall panel beside the board. Labels on the left, the user's values in the middle, the
  opponent's on the right. Rows are about 50px tall with nothing else competing for attention. Always
  visible: Great, Best, Excellent, Mistake, Miss, Blunder. The "Start Review" button spans the panel.
- **Review:** feedback card, then two equal wide buttons (Explain, Next), then the move list as the
  only scrolling part, then the graph, then five equal navigation buttons.

### Decisions where these meet

- The counts table replaces the earlier "no dense tables" rule. Its rows stay large and spaced.
- The user's side is always on the left, whichever colour they played.
- Brilliant also stays visible whenever either player has one.
- A move without a choice is **Forced**: an arrow on a quiet grey-green, on the board, in the moves and in the card. The
  summary has no row for it, because these moves are not counted (29 December).

### Changed since: Review and Analysis (24 December 2026)

Chosen from prototypes in the real app, after chess.com's two panels:

- Two tabs on top of the panel. **Review** has the card, the moves and the graph; **Analysis** has the verdict
  in one row, the engine's three lines and the moves. The engine's lines are never in the review.
- **Explain** no longer opens text in the card: the reason is always there, and the button plays the line on the
  board. **Best** shows the better move. Off the game the blue button is **Resume**, which leads back.
- One exception to "nothing between the moves": a line the user tries stands in a small row under the move it
  replaces, and only while they look at that move. Judged by colour, without icons or text.
- The mouse on a move of a line shows a small board with the position after it, for whoever does not read the
  notation. Touch has no hover; there a tap plays the move on the board.
- With a mouse the user can draw: dragging with the right button gives a blue arrow, a right click a blue ring around
  the piece, and the same again takes it away (25 December). A left click or another position clears them all. No
  button, and nothing on phones. Where the app already has an arrow, that one stays.
- **Retry** stands between Best and Next, on after an inaccuracy or worse (25 December). It puts the position before the
  move on the board, with the card "Find a better move" and the buttons **Hint** (first the piece, then the whole
  move) and **Stop**. A wrong move also gets the blue **Try again**. Solved is an excellent move or better; a good one
  is not enough. Until then nothing on the page gives the answer away, and opening Analysis stops the retry.
- **Best move line**, the arrow next to flip, turns the green arrow on the board on and off, blue while it is on. Off,
  the review does not name the better move either, and Explain does not play it: only the Best button does. The lines in
  Analysis stay. The browser remembers it with the settings.
- The browser's back, or a swipe on a phone, leads from the review to the summary, like the arrow in the head, and
  forward returns to the same move (26 December).
- The board has no other colours off the game. An earlier version with a purple edge and white boxes was too much.

## Player bars

A player bar above and below the board, the opponent on top and the user at the bottom. By default the board is turned so
that the user's pieces are at the bottom. When the board is flipped, the bars swap with it.

Each bar shows: avatar, username, rating in brackets, a country flag, and a clock on the right.

**Avatar and flag data**

- From `https://api.chess.com/pub/player/{username}`. It returns `avatar` (an image URL) and `country` (an API URL ending
  in the ISO code, e.g. `/pub/country/PT`).
- On Lichess from `POST https://lichess.org/api/users`, many players at once: only `profile.flag`, as it has no pictures.
- Profiles are cached locally, so each player is fetched only once.
- Missing avatar: our own generic placeholder, not chess.com's pawn image.
- Flags: emoji flags or an open-licensed flag icon set (e.g. flag-icons, MIT), not chess.com's flag images.

**Clock**

- The `[%clk h:mm:ss]` comments are parsed in core (`pgn.ts`), so that each clock shows the time that player had left at
  the move on the board.
- At the start position, the initial time from the TimeControl header (e.g. 300 → 5:00, 180+2 → 3:00).
- The clock's colour matches the player's pieces: a light box with dark digits for White, a dark box with light digits
  for Black. The clock of the side to move is highlighted (e.g. a brighter border or a small active indicator). Low time
  (< 20s) is red.

**Extra:** in the move list, a small bar next to each move shows how long that move took, computed from consecutive
`%clk` values. Its width is proportional to the time spent.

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
- **Explain**, **Best**, **Retry** and the blue **Next** or **Resume**, in Analysis too. Off the game Explain is grey instead
  of gone, so the buttons keep their places.

There are no player bars, clocks, graph, time bars, or buttons for first, last and play.

The list scrolls with the page, so its buttons are at the end of it instead of always in sight.

## Analyse many games (29 December 2026)

Chosen from three prototypes, over the line with the status and the bar on top:

- **Analyse 14** stands between Load more and Paste PGN: the games of the list, with its filter, that are not analysed yet.
  Without any it is gone.
- While it runs, a row above the buttons has the count, a bar, the minutes left, pause and cancel. The accuracies come into
  the list one by one.
- On phones it is at the end of the list too, although that means scrolling: chosen knowing that.
