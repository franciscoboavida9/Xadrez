import { lineMoves, type ParsedGame, type ParsedMove } from '@chess-review/core';

/** Where the user is: in the game, or in a side line that hangs from one of its positions. */
export interface Place {
  /** The place in the game, and where "back" leads from a side line. */
  ply: number;
  /** The open side line, whole from where it left the game. Null on the game. */
  line: ParsedMove[] | null;
  /** How many moves of the open line are on the board. */
  at: number;
  /** Every line tried in this game, oldest first. None of them is the beginning of another. */
  tries: ParsedMove[][];
}

export const START: Place = { ply: 0, line: null, at: 0, tries: [] };

/** The ply a line hangs from. */
const startOf = (line: ParsedMove[]) => line[0]!.ply - 1;

/** Whether `line` begins with all moves of `other`. Equal positions all along mean equal moves. */
const beginsWith = (line: ParsedMove[], other: ParsedMove[]) =>
  other.every((move, i) => line[i]?.fenAfter === move.fenAfter);

/** Everything the page shows about a place. */
export function viewOf(game: ParsedGame, { ply, line, at, tries }: Place) {
  const start = line ? startOf(line) : ply;
  const played = [...game.moves.slice(0, start), ...(line ?? []).slice(0, at)];
  const shown = played.at(-1) ?? null;
  return {
    side: line && { moves: line, at, start },
    /**
     * The lines to list: the open one and the user's other tries from the same position, or in the
     * game those instead of the move on the board. At its end also those that go on from there.
     */
    tries: (line && !tries.includes(line) ? [...tries, line] : tries).filter((other) =>
      line
        ? startOf(other) === start && (other === line || !beginsWith(line, other))
        : startOf(other) === ply - 1 || (startOf(other) === ply && ply === game.moves.length),
    ),
    shown,
    fen: shown?.fenAfter ?? game.initialFen,
    path: { start: game.initialFen, moves: played.map((move) => move.uci) },
    canPrevious: line !== null || ply > 0,
    canNext: line ? at < line.length : ply < game.moves.length,
  };
}

/** Goes to a position of the game, out of any line. */
export function toGame(game: ParsedGame, place: Place, ply: number): Place {
  return { ...place, line: null, at: 0, ply: Math.max(0, Math.min(game.moves.length, ply)) };
}

/** Goes to a step of the open line, or of the game. Before the start of a line is the game again. */
export function toStep(game: ParsedGame, place: Place, step: number): Place {
  const { line } = place;
  if (!line) return toGame(game, place, step);
  if (step < 0) return toGame(game, place, startOf(line) - 1);
  return { ...place, at: Math.min(line.length, step) };
}

/**
 * Opens a line with its first `at` moves on the board. Moves that go on from the position on the
 * board continue the open line; others start where they say.
 */
export function openLine(game: ParsedGame, place: Place, moves: ParsedMove[], at: number): Place {
  if (!moves[0]) return place;
  const goesOn = moves[0].fenBefore === viewOf(game, place).fen;
  const before = goesOn && place.line ? place.line.slice(0, place.at) : [];
  const line = [...before, ...moves];
  const step = before.length + at;

  const { tries } = place;
  // The open line comes first: another one can begin with the same moves.
  const known = [place.line ?? [], ...tries].find((other) => beginsWith(other, line));
  if (known) return { ...place, line: known, at: step, tries };
  const grown = tries.map((other) => (beginsWith(line, other) ? line : other));
  return {
    ...place,
    line,
    at: step,
    tries: grown.includes(line) ? grown : [...tries, line],
  };
}

/**
 * Shows a line that is not the user's own: it is gone again once they leave it. Moves that hang from
 * the middle of the open line keep what comes before them.
 */
export function showLine(place: Place, moves: ParsedMove[], at: number): Place {
  const before = (place.line ?? []).filter((move) => move.ply < moves[0]!.ply);
  const line = [...before, ...moves];
  const start = startOf(line);
  // Back leads to the move it explains, or else to where the line leaves the game.
  const near = place.ply === start || place.ply === start + 1;
  return { ...place, line, at: before.length + at, ply: near ? place.ply : start };
}

/** Plays the user's own move. The next move of the game goes on in the game. */
export function playMove(game: ParsedGame, place: Place, uci: string): Place {
  const { fen, path } = viewOf(game, place);
  const ply = path.moves.length + 1;
  const moves = lineMoves(fen, [uci], ply);
  if (place.at === 0 && moves[0] && moves[0].uci === game.moves[ply - 1]?.uci)
    return toGame(game, place, ply);
  return openLine(game, place, moves, 1);
}
