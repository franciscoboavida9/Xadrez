import { Chess, type Move } from 'chess.js';
import type { Color, GameResult, ParsedGame, ParsedMove, PlayerInfo, TimeClass } from './types';

/** Starting time and increment in seconds, from a time control such as "180+2". */
export function parseTimeControl(
  timeControl: string | null,
): { base: number; increment: number } | null {
  const match = timeControl && /^(\d+)(?:\+(\d+(?:\.\d+)?))?$/.exec(timeControl);
  return match ? { base: Number(match[1]), increment: Number(match[2] ?? 0) } : null;
}

/** Estimated duration (base + 40 increments) decides the class, as on chess.com. */
export function timeClassOf(timeControl: string | null): TimeClass {
  if (!timeControl) return 'unknown';
  if (/^1\/\d+$/.test(timeControl)) return 'daily';
  const parsed = parseTimeControl(timeControl);
  if (!parsed) return 'unknown';
  const seconds = parsed.base + 40 * parsed.increment;
  if (seconds < 180) return 'bullet';
  if (seconds < 600) return 'blitz';
  return 'rapid';
}

function parseClock(comment: string | undefined): number | null {
  const match = comment && /\[%clk\s+(\d+):(\d+):(\d+(?:\.\d+)?)\]/.exec(comment);
  if (!match) return null;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

function player(name: string | undefined, rating: string | undefined): PlayerInfo {
  const value = Number(rating);
  return {
    name: name && name !== '?' ? name : 'Unknown',
    rating: Number.isFinite(value) && value > 0 ? value : null,
  };
}

/** A move without clock times. `ply` counts from the start of the game, which the FEN does not know. */
const toMove = (move: Move, ply: number): ParsedMove => ({
  ply,
  moveNumber: Number(move.before.split(' ')[5]),
  color: move.color === 'w' ? 'white' : 'black',
  san: move.san,
  uci: move.lan,
  from: move.from,
  to: move.to,
  piece: move.piece,
  captured: move.captured ?? null,
  promotion: move.promotion ?? null,
  fenBefore: move.before,
  fenAfter: move.after,
  clock: null,
  timeSpent: null,
});

/** Plays UCI moves from a position, up to the first one that is not legal. `ply` is the first move's. */
export function lineMoves(fen: string, line: readonly string[], ply: number): ParsedMove[] {
  const chess = new Chess(fen);
  const moves: ParsedMove[] = [];
  for (const uci of line) {
    try {
      const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      moves.push(toMove(move, ply + moves.length));
    } catch {
      break;
    }
  }
  return moves;
}

export class PgnError extends Error {}

export function parsePgn(pgn: string): ParsedGame {
  const chess = new Chess();
  try {
    // Lichess writes two comments in a row, which chess.js cannot read.
    chess.loadPgn(pgn.trim().replace(/\}\s*\{/g, ' '));
  } catch (cause) {
    throw new PgnError('This PGN could not be read.', { cause });
  }
  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(chess.getHeaders()))
    if (typeof value === 'string') headers[key] = value;

  const variant = headers['Variant']?.toLowerCase();
  if (variant && variant !== 'standard' && variant !== 'from position')
    throw new PgnError(`Only standard chess is supported, not ${headers['Variant']}.`);

  const history = chess.history({ verbose: true });
  if (history.length === 0) throw new PgnError('This PGN contains no moves.');

  const comments = new Map(chess.getComments().map((c) => [c.fen, c.comment]));
  const timeControl =
    headers['TimeControl'] && headers['TimeControl'] !== '-' ? headers['TimeControl'] : null;
  const tc = parseTimeControl(timeControl);
  const base = tc?.base ?? null;
  const increment = tc?.increment ?? 0;
  // In daily games chess.com gives a tenth of the time spent on the move, not the time that is left.
  const daily = timeClassOf(timeControl) === 'daily';
  const lastClock: { w: number | null; b: number | null } = { w: base, b: base };

  const moves = history.map((move, index): ParsedMove => {
    const time = parseClock(comments.get(move.after));
    const clock = daily ? null : time;
    const before = lastClock[move.color];
    const timeSpent = daily
      ? time && time * 10
      : clock !== null && before !== null
        ? Math.max(0, before + increment - clock)
        : null;
    lastClock[move.color] = clock;
    return {
      ...toMove(move, index + 1),
      clock,
      timeSpent: timeSpent === null ? null : Math.round(timeSpent * 10) / 10,
    };
  });

  const rawDate = headers['UTCDate'] ?? headers['Date'] ?? '';
  return {
    headers,
    white: player(headers['White'], headers['WhiteElo']),
    black: player(headers['Black'], headers['BlackElo']),
    result: (['1-0', '0-1', '1/2-1/2'].includes(headers['Result'] ?? '')
      ? headers['Result']
      : '*') as GameResult,
    timeControl,
    timeClass: timeClassOf(timeControl),
    date: /^\d{4}\.\d{2}\.\d{2}$/.test(rawDate) ? rawDate.replaceAll('.', '-') : null,
    initialFen: history[0]!.before,
    moves,
  };
}

/** Seconds on a player's clock after `ply` half-moves. Null for games without clock times. */
export function clockAt(game: ParsedGame, ply: number, color: Color): number | null {
  if (!game.moves.some((move) => move.clock !== null)) return null;
  for (let i = Math.min(ply, game.moves.length) - 1; i >= 0; i--) {
    const move = game.moves[i]!;
    if (move.color === color && move.clock !== null) return move.clock;
  }
  return parseTimeControl(game.timeControl)?.base ?? null;
}
