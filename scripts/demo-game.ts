/** A made-up pairing with the moves of Morphy's Opera Game, so no real player is shown or asked for. */
import type { ChessComGame } from '../packages/core/src';

export const PLAYER = 'example-player';
const MOVES =
  '1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 ' +
  '10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8#';
export const PLIES = 33;
const url = 'https://www.chess.com/game/live/1';
export const game: ChessComGame = {
  url,
  uuid: 'site-check',
  time_control: '600',
  time_class: 'rapid',
  end_time: Date.UTC(2026, 11, 1, 12) / 1000,
  rated: true,
  rules: 'chess',
  white: { username: PLAYER, rating: 1500, result: 'win' },
  black: { username: 'example-opponent', rating: 1500, result: 'checkmated' },
  pgn: `[White "${PLAYER}"]
[Black "example-opponent"]
[Result "1-0"]
[UTCDate "2026.12.01"]
[UTCTime "11:50:00"]
[WhiteElo "1500"]
[BlackElo "1500"]
[TimeControl "600"]
[Link "${url}"]

${MOVES} 1-0`,
};
