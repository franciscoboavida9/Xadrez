/**
 * Plays with the phone screens the way a person does: tsx scripts/phone-check.ts [webkit|chromium]
 * WebKit, the default, is Safari's engine. Prints what is wrong, and ends with 1 if anything is.
 */
import { chromium, devices, webkit, type BrowserContextOptions, type Page } from '@playwright/test';
import { movesFrom, parsePgn } from '../packages/core/src';
import { linkTo, openApp, URL_BASE } from './browser';
import { allGames } from './games';

/** Windows, and the least the board must measure in them. */
const SIZES = [
  [393, 694, 393],
  [390, 664, 355],
  [375, 553, 260],
  [360, 640, 320],
  [430, 739, 420],
  [768, 1024, 640],
] as const;
/** White can take the rook on a8 and promote. */
const PROMOTION =
  '[WhiteElo "900"]\n[BlackElo "900"]\n\n1. e4 d5 2. exd5 c6 3. dxc6 Nf6 4. cxb7 e6 *';

/** The newest game of about 40 moves: it is on the list without loading older months. */
const { uuid, pgn } = (await allGames())
  .sort((a, b) => b.end_time - a.end_time)
  .find(({ pgn }) => pgn?.includes(' 35. ') && !pgn.includes(' 45. '))!;
const game = parsePgn(pgn!);
const fens = [game.initialFen, ...game.moves.map((move) => move.fenAfter)];
const SQUARES = [...'87654321'].flatMap((rank) => [...'abcdefgh'].map((file) => file + rank));
/** A legal move that was not played in the game. */
const otherMove = (fen: string) =>
  SQUARES.flatMap((from) => movesFrom(fen, from).map((move) => ({ from, ...move }))).find(
    (move) => !fens.includes(move.fenAfter),
  )!;

let failed = 0;

/** What is on the screen. No functions with names in here: tsx breaks them. */
const look = async (page: Page) => {
  // The review comes a moment after the tap.
  await page.getByTestId('move-list').waitFor();
  return page.evaluate(
    ({ squares, size }) => {
      scrollTo(99, 99);
      const board = document.querySelector<HTMLElement>('[data-testid=board]')!;
      const list = document.querySelector('[data-testid=move-list]')!;
      const row = list.getBoundingClientRect();
      const now = list.querySelector('[aria-current=true]')?.getBoundingClientRect();
      const { x, y, width, height } = board.getBoundingClientRect();
      return {
        fen: board.dataset['fen']!,
        orientation: board.dataset['orientation'],
        box: [x, y, width, height].map((n) => n.toFixed(1)).join(),
        width,
        scrolls: scrollX + scrollY > 0 || document.documentElement.scrollWidth > size.width,
        /** Whether the row shows all of the current move. */
        marked: Boolean(
          now &&
          now.left >= Math.max(0, row.left) - 1 &&
          now.right <= Math.min(size.width, row.right) + 1 &&
          now.top >= row.top - 1 &&
          now.bottom <= Math.min(size.height, row.bottom) + 1,
        ),
        /** The pieces as in a FEN, with a 1 for every empty square. */
        pieces: squares.map((square) => {
          const piece = board.querySelector<HTMLElement>(`[data-square=${square}] [data-piece]`);
          const [color, type] = piece?.dataset['piece'] ?? '';
          return !type ? '1' : color === 'w' ? type : type.toLowerCase();
        }),
        /** Buttons that are cut off, too low for a finger, or covered. Moves scroll: not counted. */
        bad: [...document.querySelectorAll('button, a[href]')]
          .filter((button) => !button.closest('.moves, .moves-side') && button.clientHeight)
          .map((button) => ({ button, box: button.getBoundingClientRect() }))
          .filter(
            ({ button, box }) =>
              Math.min(box.left, box.top, size.width - box.right, size.height - box.bottom) <
                -0.5 ||
              box.height < 43.5 ||
              !button.contains(
                document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2),
              ),
          )
          .map(
            ({ button, box }) => `${button.ariaLabel ?? button.textContent} ${box.y}+${box.height}`,
          ),
      };
    },
    { squares: SQUARES, size: page.viewportSize()! },
  );
};

/** One browser with the app, and what a person does in it. */
async function open(part: string, device: BrowserContextOptions) {
  const engine = process.argv[2] === 'chromium' ? chromium : webkit;
  const [width, height] = SIZES[0];
  const app = await openApp({ width, height }, { ...devices['iPhone 15'], ...device, engine });
  const { page } = app;
  // The first sync alone takes 8 seconds in WebKit on Windows.
  page.setDefaultTimeout(20_000);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'hardwareConcurrency', { value: 5 });
    // An iPhone scrolls past the end of a list when it is asked to. The browsers here stop at the end.
    for (const name of ['scrollTo', 'scrollBy'] as const) {
      const original: (options: ScrollToOptions) => void = Element.prototype[name];
      Element.prototype[name] = function (this: Element, options: ScrollToOptions) {
        const from = name === 'scrollBy' ? [this.scrollTop, this.scrollLeft] : [0, 0];
        const top = from[0]! + (options.top ?? 0);
        const left = from[1]! + (options.left ?? 0);
        const { scrollHeight, clientHeight, scrollWidth, clientWidth } = this;
        if (
          Math.min(top, left, scrollHeight - clientHeight - top, scrollWidth - clientWidth - left) <
          -1
        )
          console.error(`${this.className} scrolls past its end: top ${top}, left ${left}`);
        original.call(this, options);
      };
    }
    // What the loading screen shows, for as long as it is there.
    Object.assign(window, { seen: [] });
    setInterval(() => {
      const bar = document.querySelector('.cl-loading [role=progressbar]');
      if (bar) (window as unknown as { seen: number[] }).seen.push(Number(bar.ariaValueNow));
    }, 30);
  });
  const check = (what: string, ok: boolean, detail: unknown = '') => {
    if (ok) return;
    failed++;
    console.log(`FAILED ${part}: ${what}`, detail);
  };
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  return {
    ...app,
    check,
    button,
    tap: (name: string) => button(name).tap(),
    /** Faster than a finger, and without waiting for the app. */
    tapFast: async (name: string, times: number) => {
      const { x, y, width, height } = (await button(name).boundingBox())!;
      for (let i = 0; i < times; i++) {
        await page.touchscreen.tap(x + width / 2, y + height / 2);
        await page.waitForTimeout(40);
      }
    },
    square: (name: string) => page.locator(`[data-square=${name}]`),
    move: (ply: number) => page.locator('.move').nth(ply - 1),
    seen: () => page.evaluate(() => (window as unknown as { seen: number[] }).seen),
    review: async () => {
      await page.goto(`${URL_BASE}/game/${uuid}`);
      await button('Start Review').tap();
    },
    /** Goes on until a button can be used, and returns the position there. */
    nextWith: async (name: string) => {
      while (await button(name).isDisabled()) await button('Next').tap();
      return (await look(page)).fen;
    },
    /** Waits until the board shows a position with all its pieces, and the row its move. */
    until: async (what: string, test: string | ((fen: string) => boolean)) => {
      for (const end = Date.now() + 2500; ; await page.waitForTimeout(50)) {
        const { fen, pieces, marked, scrolls } = await look(page);
        const wanted = fen.split(' ')[0]!.replace(/\d/g, (n) => '1'.repeat(Number(n)));
        const drawn = pieces.join('') === wanted.replaceAll('/', '');
        const right = typeof test === 'string' ? fen === test : test(fen);
        if (right && drawn && marked && !scrolls) return fen;
        if (Date.now() < end) continue;
        check(what, false, { fen, right, drawn, marked, scrolls });
        return fen;
      }
    },
  };
}
type App = Awaited<ReturnType<typeof open>>;

async function flow({ page, check, until, button, tap, seen }: App) {
  await page.goto(URL_BASE);
  await (await linkTo(page, uuid)).tap();
  await button('Start Review').waitFor({ timeout: 60_000 });
  const values = await seen();
  check(
    'progress only grows',
    values.every((v, i) => v >= (values[i - 1] ?? 0)),
    values.join(),
  );
  check('progress from start to end', values[0]! < 15 && values.at(-1)! > 85, values.join());
  await page.reload();
  await button('Start Review').waitFor();
  check('an analysed game does not load again', (await seen()).length === 0);
  await tap('Start Review');
  await until('the review starts at the first move', fens[1]!);
  await tap('Next');
  await until('the second move', fens[2]!);
  await page.goBack();
  await button('Start Review').waitFor();
  await page.goForward();
  await until('back and forward keep the move', fens[2]!);
  await tap('Back to the summary');
  await button('Start Review').waitFor();
}

/** Two minutes in another app: the page and the engine stood still, and every timer is due on the way back. */
async function away({ page, check, button }: App) {
  await page.addInitScript(`
    const [set, clear, timers] = [setTimeout, clearTimeout, new Map()];
    window.setTimeout = (work, ms, ...rest) => {
      const id = set(work, ms, ...rest);
      if (ms >= 60000) timers.set(id, work);
      return id;
    };
    window.clearTimeout = (id) => { timers.delete(id); clear(id); };
    let hidden = false;
    Object.defineProperty(document, 'hidden', { get: () => hidden });
    const turn = (to) => { hidden = to; document.dispatchEvent(new Event('visibilitychange')); };
    window.leaveAndReturn = () => {
      turn(true);
      for (const [id, work] of [...timers]) { clearTimeout(id); work(); }
      turn(false);
    };
  `);
  await page.goto(URL_BASE);
  await (await linkTo(page, uuid)).tap();
  await page.waitForFunction(
    () => Number(document.querySelector('.cl-loading [role=progressbar]')?.ariaValueNow) > 20,
  );
  await page.evaluate('leaveAndReturn()');
  await button('Start Review').or(page.getByRole('alert')).first().waitFor({ timeout: 60_000 });
  check('an analysis goes on after a break', (await page.getByRole('alert').count()) === 0);
}

async function layout({ page, check, tap, review }: App) {
  await review();
  for (const [width, height, least] of SIZES) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(300);
    const { box, width: board } = await look(page);
    const lines = page.locator('.cl-engine-line').first();
    const wrong = new Set(board < least ? [`the board measures ${board}`] : []);
    for (const step of ['Next', 'Previous move']) {
      if (step !== 'Next') {
        await tap('Analysis');
        await lines.waitFor();
      }
      for (let i = 0; i <= 10; i++) {
        if (i) await tap(step);
        const now = await look(page);
        if (now.box !== box) wrong.add(`the board moved from ${box} to ${now.box}`);
        if (now.scrolls) wrong.add('the page scrolls');
        for (const bad of now.bad) wrong.add(bad);
      }
    }
    await tap('Analysis');
    await lines.waitFor({ state: 'detached' });
    check(`${width}x${height}`, wrong.size === 0, [...wrong]);
  }
}

async function moves({ page, until, tap, tapFast, square, move, review, nextWith }: App) {
  await review();
  await until('first move', fens[1]!);
  await tapFast('Next', 60);
  await until('60 fast taps on Next', fens[61]!);
  await move(62).tap();
  await until('a tap in the row', fens[62]!);
  await move(game.moves.length).tap();
  await until('last move', fens.at(-1)!);
  await move(8).tap();
  const fen = await nextWith('Best');
  const { from, to, fenAfter } = otherMove(fen);
  await square(from).tap();
  await square(to).tap();
  await until('a tried move', fenAfter);
  await tap('Resume');
  await until('Resume after a tried move', fen);
  await tap('Previous move');
  await tap('Analysis');
  await page.locator('.cl-engine-line').first().locator('button').nth(2).tap();
  await until('a move of an engine line', (now) => !fens.includes(now));
  await tap('Resume');
  await until('Resume after an engine line', fens[fens.indexOf(fen) - 1]!);
}

async function play({ page, check, until, button, tap, tapFast, square, ...app }: App) {
  await app.review();
  const explained = await app.nextWith('Explain');
  await tap('Explain');
  const first = await until('Explain starts', (fen) => fen !== explained);
  await until('Explain plays on', (fen) => fen !== first && fen !== explained);
  await tap('Previous move');
  const { fen: stopped } = await look(page);
  await page.waitForTimeout(1500);
  await until('a tap stops Explain', stopped);
  await tap('Resume');
  await until('Resume after Explain', explained);

  const fen = await app.nextWith('Best');
  await tap('Best');
  await until('Best', (now) => !fens.includes(now));
  await tap('Resume');
  await until('Resume after Best', fen);
  const { from, to, fenAfter } = otherMove(fen);
  await drag(page, from, to);
  await until('a move dragged by a finger', fenAfter);
  await tap('Resume');
  await until('Resume after a dragged move', fen);

  const before = await look(page);
  await tap('Flip board');
  await until('a turned board', fen);
  const turned = await look(page);
  check('the board turns in its place', turned.box === before.box, turned.box);
  check('the board turns', turned.orientation !== before.orientation);
  await tapFast('Analysis', 21);
  await page.locator('.cl-engine-line').nth(2).waitFor();
  await until('Analysis on after 21 fast taps', fen);
  check('Analysis moves the board', (await look(page)).box === before.box);

  await page.goto(URL_BASE);
  await tap('Paste PGN');
  await page.locator('textarea').fill(PROMOTION);
  await tap('Analyse this game');
  await button('Start Review').tap({ timeout: 30_000 });
  await tapFast('Next', 7);
  await square('b7').tap();
  await square('a8').tap();
  await tap('knight');
  await until('promotion to a knight', (now) => now.startsWith('Nnbqkb1r/p4ppp/4pn2/8'));
}

/** Moves a piece like a finger does. */
const drag = (page: Page, from: string, to: string) =>
  page.evaluate(
    async (squares) => {
      const target = document.querySelector(`[data-square=${squares[0]}] [data-piece]`)!;
      const [start, end] = squares.map((square) =>
        document.querySelector(`[data-square=${square}]`)!.getBoundingClientRect(),
      );
      const half = start!.width / 2;
      for (const share of [0, 0.3, 0.7, 1, 1, null]) {
        const clientX = start!.x + half + (end!.x - start!.x) * (share ?? 1);
        const clientY = start!.y + half + (end!.y - start!.y) * (share ?? 1);
        const type = share === null ? 'touchend' : share ? 'touchmove' : 'touchstart';
        const event = new TouchEvent(type, { bubbles: true, cancelable: true });
        // Safari's engine does not let a page make a `Touch`.
        const finger = [{ identifier: 1, target, clientX, clientY }];
        Object.defineProperty(event, 'touches', { value: share === null ? [] : finger });
        Object.defineProperty(event, 'changedTouches', { value: finger });
        target.dispatchEvent(event);
        await new Promise((resolve) => setTimeout(resolve, 80));
      }
    },
    [from, to],
  );

async function run(part: (app: App) => Promise<void>, device: BrowserContextOptions = {}) {
  const app = await open(part.name, device);
  await part(app).catch((error: Error) => app.check('it stopped', false, error.message));
  app.check('errors in the console', app.errors.length === 0, app.errors);
  const state = await app.page.context().storageState({ indexedDB: true });
  await app.close();
  return state;
}

// The other parts start with the game that the first one analysed. Two browsers at a time.
const storageState = await run(flow);
await Promise.all([
  run(layout, { storageState }).then(() => run(away)),
  run(moves, { storageState }).then(() => run(play, { storageState })),
]);
console.log(failed ? `${failed} failed` : 'All fine');
process.exit(failed ? 1 : 0);
