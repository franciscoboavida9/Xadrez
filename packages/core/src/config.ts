/** Every tunable threshold lives here. Losses are expected points (0-1), win chances are 0-100. */
export const CONFIG = {
  search: {
    /** Enough to draw the graph through opening theory. */
    bookNodes: 5_000,
    /** Share of the budget for a first look at the second-best move... */
    glance: 0.15,
    /** ...which gets the full budget if it costs at least this much win chance. */
    glanceGap: 8,
  },
  /** chess.com's published expected-points limits. */
  loss: { excellent: 0.02, good: 0.05, inaccuracy: 0.1, mistake: 0.2 },
  great: {
    /** The second-best move must cost at least this much. */
    minGapToSecond: 0.12,
    /** Win-chance borders between losing / equal / winning; the two best moves must fall in different zones. */
    losingBelow: 35,
    winningAbove: 65,
  },
  brilliant: {
    maxLoss: 0.02,
    minWinAfter: 50,
    /** Not brilliant if the next-best alternative was already this good. */
    maxAlternativeWin: 90,
    /** Pawns of material offered: 2 is an exchange, 3 a minor piece. */
    minSacrifice: 2,
  },
  miss: {
    /** The opponent's previous move must have lost at least this much. */
    minOpponentLoss: 0.1,
    minLoss: 0.1,
    /** Share of the opponent's gift that was handed back. */
    minGiveBack: 0.5,
    minWinBefore: 60,
    /** Below this the move is an ordinary mistake or blunder, not a missed chance. */
    minWinAfter: 35,
  },
  elo: {
    min: 100,
    max: 2800,
    shortGameMoves: 15,
    /**
     * ln(100 - accuracy) that is typical at a rating: start + perPoint * rating. Straight lines
     * through both players of 260 of Francisco's games, analysed with the Fast budget.
     */
    typicalError: {
      bullet: { start: 3.585, perPoint: -0.000441 },
      blitz: { start: 3.697, perPoint: -0.000755 },
      rapid: { start: 3.495, perPoint: -0.000414 },
    },
    /** Keeps a flawless game from counting as infinitely strong. */
    errorFloor: 3,
    /**
     * Rating points per unit of ln(error), so halving the errors is worth about 280 points. A choice,
     * not a fit: the spread of ratings over the spread of ln(error) gives 475, and it is a bit lower
     * because one game is partly luck.
     */
    pointsPerStep: 400,
  },
} as const;
