# Credits

Xadrez is built on open-source work. Thank you to everyone below.

**Artwork**

| Asset                | Author                                                                                                                      | Licence                                                | Source                                                                                                                                         |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Merida chess pieces  | Armando Hernandez Marroquin                                                                                                 | [GPL-2.0+](https://www.gnu.org/licenses/gpl-2.0.txt)   | [lila, `public/piece/merida`](https://github.com/lichess-org/lila/tree/eab0a91b911ee3ff50b29743fe017000c4e68932/public/piece/merida)           |
| Wood board (`wood4`) | The lila authors and [pirouetti](https://lichess.org/@/pirouetti)                                                           | [AGPL-3.0+](https://www.gnu.org/licenses/agpl-3.0.txt) | [lila, `public/images/board`](https://github.com/lichess-org/lila/blob/eab0a91b911ee3ff50b29743fe017000c4e68932/public/images/board/wood4.jpg) |
| Other list symbols   | Dave Gandy (Font Awesome), GitHub (Octicons), Webalys, Zurb, Daniel Bruce, Shapemade, Sergey Shmidt and the Lichess authors | OFL, MIT, CC BY 3.0, AGPL-3.0+                         | [lila, `public/font/lichess.sfd`](https://github.com/lichess-org/lila/blob/bff9db79cce913d533b9062120d488bd2eba7cc7/public/font/lichess.sfd)   |
| Blitz symbol         | Microsoft                                                                                                                   | MIT                                                    | [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons), `flash-24-filled`                                                |
| Rapid symbol         | Kenan Gündoğan                                                                                                              | MIT                                                    | [Fontisto](https://github.com/kenangundogan/fontisto), `stopwatch`                                                                             |
| Flags                | Panayiotis Lipiridis                                                                                                        | MIT                                                    | `flag-icons` on npm                                                                                                                            |

The Lichess pieces and board are unmodified copies; the symbols are taken from its icon font and
converted to SVG, and the bullet has rounder corners and a new highlight. Their authors and licences are as listed in lila's
[COPYING.md](https://github.com/lichess-org/lila/blob/eab0a91b911ee3ff50b29743fe017000c4e68932/COPYING.md), checked on 13 December 2026.

**Software and data**

| Part                                 | Author                                                                 | Licence      | Source                                                                      |
| ------------------------------------ | ---------------------------------------------------------------------- | ------------ | --------------------------------------------------------------------------- |
| Stockfish 19 (lite, single-threaded) | The Stockfish developers; JavaScript port by Nathan Rugg and Chess.com | GPL-3.0      | `stockfish` on npm                                                          |
| Maia-3 (5M, rating model)            | CSSLab, University of Toronto                                          | AGPL-3.0     | [CSSLab/maia3](https://github.com/CSSLab/maia3)                             |
| ONNX Runtime                         | Microsoft                                                              | MIT          | `onnxruntime-web` on npm                                                    |
| Opening names                        | Lichess                                                                | CC0          | [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) |
| Board component                      | Ryan Gregory                                                           | MIT          | `react-chessboard` on npm                                                   |
| React, React Router                  | Meta; Remix Software and Shopify                                       | MIT          | `react`, `react-dom`, `react-router` on npm                                 |
| Dexie (browser database)             | David Fahlander                                                        | Apache-2.0   | `dexie` on npm                                                              |
| dnd-kit (dragging the pieces)        | Claudéric Demers                                                       | MIT          | `@dnd-kit/core` on npm, with `react-chessboard`                             |
| chess.js                             | Jeff Hlywa                                                             | BSD-2-Clause | `chess.js` on npm                                                           |
| Vercel Web Analytics (counts visits) | Vercel                                                                 | MIT          | `@vercel/analytics` on npm                                                  |

Because of the GPL and AGPL parts, the app as a whole is under AGPL-3.0-or-later (`LICENSE`), and
the settings link to its source: anyone using the app must be able to get the code. The colours are our own and the
move signs our own drawings, inspired by chess.com's; no chess.com files are used,
except its logo below.

**Logos**

| Logo             | Owner               | Terms                                                                                                                   | Source                                                                                                                 |
| ---------------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| chess.com's pawn | Chess.com           | All rights reserved; offered on its brand page for "those seeking to use our brand in their content"                    | [Chess.com Brand Resources](https://www.chess.com/article/view/chess-com-brand-resources)                              |
| Lichess's knight | Lichess (sadsnake1) | Not free: "Only use to refer to lichess.org" ([COPYING.md](https://github.com/lichess-org/lila/blob/master/COPYING.md)) | [lila, `public/logo/lichess-white.svg`](https://github.com/lichess-org/lila/blob/master/public/logo/lichess-white.svg) |

Both are unchanged files, taken on 1 January 2027, and only name the site that games come from. They are not under the
AGPL of the app, which is not affiliated with or endorsed by either site.

**Skills for Claude Code**

Two skills in `.claude/skills` are changed copies; each file says what is different. They are not part of the app.

| Skill            | Author          | Licence | Source                                                                |
| ---------------- | --------------- | ------- | --------------------------------------------------------------------- |
| `grill-me`       | Matt Pocock     | MIT     | [mattpocock/skills](https://github.com/mattpocock/skills)             |
| `ponytail-audit` | Dietrich Gebert | MIT     | [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail) |

Copyright (c) 2026 Matt Pocock\
Copyright (c) 2026 DietrichGebert

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
