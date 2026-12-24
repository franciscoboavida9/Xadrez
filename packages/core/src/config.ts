/** Every tunable threshold lives here. Losses are expected points (0-1), win chances are 0-100. */
export const CONFIG = {
  search: {
    /**
     * Part of every saved analysis's key. Raise it when a change to the code, or to the opening book
     * (scripts/build-openings.ts), changes what the engine returns for a game, so that saved
     * analyses are redone. Changes to the settings here need nothing: `searchKey` includes them.
     */
    version: 4,
    /** Positions searched for each move, by strength. CALIBRATION.md compares them. */
    nodes: { fast: 150_000, deep: 500_000 },
    /** A first look at every position, shown until the real results replace it. Never saved. */
    quickNodes: 20_000,
    /** Phones have slower cores, get warm and run on a battery, so they search this share of it. */
    phoneShare: 0.5,
    /** Enough to draw the graph through opening theory. */
    bookNodes: 5_000,
    /** Share of the budget for a first look at the second-best move... */
    glance: 0.15,
    /** ...which gets the full budget if it costs at least this much win chance. */
    glanceGap: 8,
  },
  /**
   * The engine on the analysis board. It stops at `nodes` to spare the battery: the score hardly
   * changes any more by then. Each extra line makes it slower to get equally deep.
   */
  live: { nodes: 3_000_000, lines: 3 },
  /**
   * A move that is not the engine's choice is Best too if it loses no more than this, which is less
   * than the noise of a search. See CALIBRATION.md.
   */
  best: { margin: 0.005 },
  /** chess.com's published expected-points limits. */
  loss: { excellent: 0.02, good: 0.05, inaccuracy: 0.1, mistake: 0.2 },
  /** Fitted, see accuracy.ts. `shape` above 1 forgives small losses and punishes large ones. */
  accuracy: { decay: 56.94, power: 0.424, shape: 1.6676 },
  great: {
    /** The second-best move must cost at least this much. */
    minGapToSecond: 0.12,
    /** Win-chance borders between losing / equal / winning; the two best moves must fall in different zones. */
    losingBelow: 35,
    winningAbove: 65,
  },
  brilliant: {
    maxLoss: 0.02,
    /** Changing this or `minSacrifice` needs a higher `search.version`, see `searchKey`. */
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
    /** Giving up a forced mate in this many moves or fewer is a Miss. Longer mates are often noise. */
    mateWithin: 3,
  },
  /**
   * A move that lets the opponent force mate in this many moves or fewer is at least a Mistake, as
   * on chess.com; it is a Blunder only if it loses enough win chance. Win chances treat a mate like
   * -10, so from an already lost position walking into mate would otherwise lose almost nothing.
   * Longer mates are left to the usual labels: from a lost position they are often search noise, as
   * every move may be mated.
   */
  allowsMate: { within: 3 },
  elo: {
    min: 100,
    max: 3000,
    /** Estimates are rounded to the nearest multiple of this. `min` and `max` are multiples too. */
    step: 50,
    shortGameMoves: 15,
    /**
     * How far a game moves the Elo from the player's rating, see elo/estimate.ts. Fitted to
     * chess.com's Game Ratings by scripts/fit-elo.ts. `reach` and `middle` are a value at rating 0
     * and its change per rating point.
     */
    game: {
      /** The most a game can add or take away. */
      reach: [957, -0.22],
      /** The accuracy that is normal for a rating, and so changes nothing. */
      middle: [61.9, 0.0073],
      /** Accuracy points that make most of the difference. */
      width: 13.2,
      /** Accuracy taken off per point of win chance below 50. */
      losing: 0.41,
    },
  },
} as const;
