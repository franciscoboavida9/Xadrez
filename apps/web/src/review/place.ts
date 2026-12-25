import { lineMoves, type ParsedGame, type ParsedMove } from '@chess-review/core';
import type { Retry } from './retry';

/** Where the user is: in the game, or in a side line that hangs from one of its positions. */
export interface Place {
  /** The place in the game, and where "back" leads from a side line. */
  ply: number;
  /** The open side line, whole from where it left the game. Null on the game. */
  line: ParsedMove[] | null;
  /** How many moves of the open line are on the board. */
  at: number;
  /** What was tried in this game, oldest first, as far as it was played. None of them is the beginning of another. */
  tries: ParsedMove[][];
  /** Set while the user looks for a better move than the game's. */
  retry: Retry | null;
}

export const START: Place = { ply: 0, line: null, at: 0, tries: [], retry: null };

/** The ply a line hangs from. */
const startOf = (line: ParsedMove[]) => line[0]!.ply - 1;

/** Whether `line` begins with all moves of `other`. Equal positions all along mean equal moves. */
const beginsWith = (line: ParsedMove[], other: ParsedMove[]) =>
  other.every((move, i) => line[i]?.fenAfter === move.fenAfter);

/** The tries with a line added, in the place of the one that it makes longer. */
function withLine(tries: ParsedMove[][], line: ParsedMove[]): ParsedMove[][] {
  const grown = tries.map((other) => (beginsWith(line, other) ? line : other));
  return grown.includes(line) ? grown : [...tries, line];
}

/** Everything the page shows about a place. */
export function viewOf(game: ParsedGame, { ply, line, at, tries, retry }: Place) {
  const start = line ? startOf(line) : ply;
  const played = [...game.moves.slice(0, start), ...(line ?? []).slice(0, at)];
  const shown = played.at(-1) ?? null;
  return {
    side: line && { moves: line, at, start },
    /**
     * The lines to list: the open one and the user's other tries from the same position, or in the
     * game those instead of the move on the board. At its end also those that go on from there.
     * In a retry only the open one: an earlier try can be the answer.
     */
    tries: (line ? withLine(tries, line) : tries).filter((other) =>
      retry
        ? other === line
        : line
          ? startOf(other) === start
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
 * Opens a line with its first `at` moves on the board, and keeps those as a try. Moves that go on
 * from the position on the board continue the open line; others start where they say.
 */
export function openLine(game: ParsedGame, place: Place, moves: ParsedMove[], at: number): Place {
  const [first] = moves;
  if (!first) return place;
  const goesOn = place.line && first.fenBefore === viewOf(game, place).fen;
  const before = goesOn ? place.line!.slice(0, place.at) : [];
  // Moves that the game has too are the game: a line starts where it leaves it.
  const all = [...before, ...moves];
  const same = all.findIndex((move) => move.uci !== game.moves[move.ply - 1]?.uci);
  const step = before.length + at - same;
  if (same < 0 || step <= 0) return toGame(game, place, first.ply - 1 + at);
  const line = all.slice(same);

  const { tries } = place;
  const kept = line.slice(0, step);
  return {
    ...place,
    // The open line comes first: another one can begin with the same moves.
    line: [place.line ?? [], ...tries].find((other) => beginsWith(other, line)) ?? line,
    at: step,
    tries: tries.some((other) => beginsWith(other, kept)) ? tries : withLine(tries, kept),
  };
}

/**
 * Shows a line that is not the user's own: it is gone again once they leave it. If they tried it
 * already, and went on from there, that is the line to show. Moves that hang from the middle of the
 * open line keep what comes before them.
 */
export function showLine(place: Place, moves: ParsedMove[], at: number): Place {
  const before = (place.line ?? []).filter((move) => move.ply < moves[0]!.ply);
  // The same array for the same line: its review would start again.
  const whole = before.length ? [...before, ...moves] : moves;
  const line = place.tries.find((other) => beginsWith(other, whole)) ?? whole;
  const start = startOf(line);
  // Back leads to the move it explains, or else to where the line leaves the game.
  const near = place.ply === start || place.ply === start + 1;
  return { ...place, line, at: before.length + at, ply: near ? place.ply : start };
}

/** Plays the user's own move. The next move of the game goes on in the game. */
export function playMove(game: ParsedGame, place: Place, uci: string): Place {
  const { fen, path } = viewOf(game, place);
  return openLine(game, place, lineMoves(fen, [uci], path.moves.length + 1), 1);
}
