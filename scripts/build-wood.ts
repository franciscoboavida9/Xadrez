/**
 * Draws the wood board and pieces: tsx scripts/build-wood.ts [preview.png]
 *
 * The look follows chess.com's wood theme, but nothing is downloaded: the shapes are the paths
 * below (45x45 grid) and the grain is generated. Writes WebP files into apps/web/src/review.
 */
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT = 'apps/web/src/review';
const PIECE_SIZE = 256;
const BOARD_SIZE = 1600;

/** `body` gets the wood; `lines` are drawn on top of it in the outline colour. */
interface Shape {
  body: string[];
  lines?: string[];
  ink?: string[];
}
const ball = (x: number, y: number, r: number) =>
  `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;

const SHAPES: Record<string, Shape> = {
  P: {
    body: [
      'M18.4 24.4C19 31.5 10.4 31 10.1 40.300H34.900C34.6 31 26 31.5 26.6 24.400z',
      ball(22.5, 14, 6.6),
      'M16.5 20.400H28.500C30.3 21 31 22.7 31 24.500H14C14 22.7 14.7 21 16.5 20.400z',
    ],
  },
  N: {
    body: [
      'M14.5 40.300C14.6 35.7 16.6 33.6 19.5 31C21.7 29 23 27.3 23 24.300C21 25.2 17.5 25.4 15.3 27C14.2 28.2 14.6 30.2 13.2 31.300C12 32.2 10.5 31.8 9.8 30.800C9 31.6 8.4 31.9 7.6 31.600C5 30.6 4 28.5 4.6 26C5.2 23.2 8.6 20.2 9.5 16C9.9 14 10.7 12.6 12 11.300C11.5 9.3 11.2 7.2 11.3 5.200C13 6 14.7 7.3 15.9 8.900C16.5 7.5 17.5 6.3 18.7 5.500C20 6.4 20.9 7.6 21.4 9C34.5 9 41 21 40.6 40.300z',
    ],
    lines: [
      'M15.9 8.900C16 9.6 15.9 10.4 15.7 11.2',
      'M21.4 9L21.9 11.8',
      'M23 24.300C23.5 23 23.7 21.6 23.6 20',
      'M9.8 30.800C10.7 30.4 11.4 29.7 11.8 29',
    ],
    ink: [
      'M12.4 17.400C12.7 15.4 14 14.5 16.1 14.200C15.7 15.4 15.8 16 15.3 16.800C14.7 17.7 13.5 17.5 12.4 17.400z',
      'M7 27.300C7.2 26.2 8 25.7 9.3 25.900C9.2 27 8.3 27.7 7 27.300z',
    ],
  },
  B: {
    body: [
      'M22.5 34C21 37 17.2 37.2 13.6 36.200C10.3 35.3 7.3 35.6 4.5 36.500L6.9 40.400C9 39.5 11 39.5 14 40.100C18.6 41 21.6 39.4 22.5 36.600C23.4 39.4 26.4 41 31 40.100C34 39.5 36 39.5 38.1 40.400L40.5 36.500C37.7 35.6 34.7 35.3 31.4 36.200C27.8 37.2 24 37 22.5 34z',
      'M17.2 26.600C17 29 16.3 31 15.2 33C18.5 34.6 26.5 34.6 29.8 33C28.7 31 28 29 27.8 26.600z',
      'M22.5 9.600C19.5 13.7 13 16 13 21C13 23.8 14.7 26 17.2 27C20.3 26.3 24.7 26.3 27.8 27C30.3 26 32 23.8 32 21C32 16 25.5 13.7 22.5 9.600z',
      ball(22.5, 7.3, 2.6),
    ],
    lines: ['M15.2 33C18.5 31 26.5 31 29.8 33'],
    ink: ['M21.8 16.400h1.400v2.600h2.600v1.400h-2.600v2.600h-1.400v-2.600h-2.600v-1.400h2.600z'],
  },
  R: {
    body: [
      'M10.8 7.600H15.900V10.600H19.900V7.600H25.100V10.600H29.100V7.600H34.200V14.600L29.5 18.400V28.300L32.6 31.600H33.200V36H36.300V40.300H8.700V36H11.800V31.600H12.400L15.5 28.300V18.400L10.8 14.600z',
    ],
    lines: [
      'M10.8 14.600H34.2',
      'M15.5 18.400H29.5',
      'M15.5 28.300H29.5',
      'M12 31.600H33',
      'M11.8 36H33.2',
    ],
  },
  Q: {
    body: [
      ball(5.9, 11.6, 2.5),
      ball(13.8, 8.6, 2.5),
      ball(22.5, 7.5, 2.5),
      ball(31.2, 8.6, 2.5),
      ball(39.1, 11.6, 2.5),
      'M9.7 28.300L6.9 14.200L14 25.200L14.3 11.200L18.7 24.500L22.5 10.100L26.3 24.500L30.7 11.200L31 25.200L38.1 14.200L35.3 28.300L34 31.200L34.3 34.500L35.6 38.300C31 41 14 41 9.4 38.300L10.7 34.500L11 31.200z',
    ],
    lines: [
      'M9.7 28.300C10.7 26.5 12.2 26 13.8 27.300C15.2 25 17.3 24.6 18.9 26.200C20 24.6 21.2 24.2 22.5 25.200C23.8 24.2 25 24.6 26.1 26.200C27.7 24.6 29.8 25 31.2 27.300C32.8 26 34.3 26.5 35.3 28.3',
      'M11 31.200C17 29.3 28 29.3 34 31.2',
      'M10.7 34.500C17 32.6 28 32.6 34.3 34.5',
      'M9.4 38.300C15.5 35.8 29.5 35.8 35.6 38.3',
    ],
  },
  K: {
    body: [
      'M10.2 28.600C6.6 27 4.1 24.4 4.1 20.800C4.1 16.2 8 13.1 12.5 13.100C17.8 13.1 21 17.5 22.5 23C24 17.5 27.2 13.1 32.5 13.100C37 13.1 40.9 16.2 40.9 20.800C40.9 24.4 38.4 27 34.8 28.600L33.6 33.300L35.5 38.300C31 41 14 41 9.5 38.300L11.4 33.300z',
      'M22.5 23C21.3 19.6 19.4 17.3 19.4 14.700C19.4 12.7 20.7 11.6 22.5 11.600C24.3 11.6 25.6 12.7 25.6 14.700C25.6 17.3 23.7 19.6 22.5 23z',
    ],
    lines: [
      'M22.5 23V27.3',
      'M10.2 28.600C17 26.7 28 26.7 34.8 28.6',
      'M11.4 33.300C17 31.7 28 31.7 33.6 33.3',
      'M9.5 38.300C15.5 35.8 29.5 35.8 35.5 38.3',
    ],
    ink: ['M21.75 4.600h1.500v2.500h2.500v1.500h-2.500v3h-1.500v-3h-2.500v-1.500h2.500z'],
  },
};

const WOOD = {
  w: { base: '#f3dfc6', line: '#0d0a08', grain: 0.16, light: 0.5, dark: 0.24, shade: '#8a5a3c' },
  b: { base: '#554e4b', line: '#050404', grain: 0.42, light: 0.42, dark: 0.46, shade: '#000' },
};

/**
 * One piece as an SVG. From the bottom: flat colour, fine slanted grain, a soft light from the top
 * left and a darker rim at the bottom right (both clipped to the shape), then the outlines.
 */
function piece(color: keyof typeof WOOD, name: string, seed: number): string {
  const { body, lines = [], ink = [] } = SHAPES[name]!;
  const wood = WOOD[color];
  const parts = body
    .map(
      (d, i) => `
    <clipPath id="c${i}"><path d="${d}"/></clipPath>
    <g clip-path="url(#c${i})">
      <path d="${d}" fill="${wood.base}"/>
      <g transform="rotate(-14 22.5 22.5)" opacity="${wood.grain}">
        <rect x="-12" y="-12" width="70" height="70" filter="url(#grain)"/>
      </g>
      <path d="${d}" fill="none" stroke="${wood.shade}" stroke-width="3" opacity="${wood.dark}" filter="url(#soft)" transform="translate(-.6 -.6)"/>
      <path d="${d}" fill="url(#shine)"/>
    </g>
    <path d="${d}" fill="none" stroke="${wood.line}" stroke-width="1" stroke-linejoin="round"/>`,
    )
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${PIECE_SIZE}" height="${PIECE_SIZE}" viewBox="0 0 45 45">
  <defs>
    <filter id="grain" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency="0.06 1.7" numOctaves="3" seed="${seed}"/>
      <feColorMatrix values="0 0 0 0 ${color === 'w' ? 0.5 : 0}  0 0 0 0 ${color === 'w' ? 0.26 : 0}  0 0 0 0 ${color === 'w' ? 0.12 : 0}  2.8 0 0 0 -0.95"/>
    </filter>
    <filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.5"/></filter>
    <radialGradient id="shine" gradientUnits="userSpaceOnUse" cx="18" cy="18" r="24">
      <stop offset="0" stop-color="#fff" stop-opacity="${wood.light * (color === 'w' ? 1 : 0.6)}"/>
      <stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  ${parts}
  ${lines.map((d) => `<path d="${d}" fill="none" stroke="${wood.line}" stroke-width="1" stroke-linecap="round"/>`).join('')}
  ${ink.map((d) => `<path d="${d}" fill="${wood.line}"/>`).join('')}
</svg>`;
}

/** The whole board as one picture. It looks right from both sides, so flipping needs no second one. */
function board(): string {
  const square = BOARD_SIZE / 8;
  const squares = Array.from({ length: 64 }, (_, i) => {
    const [x, y] = [i % 8, Math.floor(i / 8)];
    const dark = (x + y) % 2 === 1;
    // Every square is its own piece of wood: the grain is the same sheet, shifted.
    return `<svg x="${x * square}" y="${y * square}" width="${square}" height="${square}">
      <rect width="100%" height="100%" fill="${dark ? '#865d38' : '#cfae7c'}"/>
      <use href="#${dark ? 'dark' : 'light'}" x="${-((i * 397) % 1200)}" y="${-((i * 211) % 1200)}"/>
    </svg>`;
  }).join('');
  const sheet = (id: string, seed: number, dark: string, light: string) => `
    <filter id="${id}-d" color-interpolation-filters="sRGB" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.11 0.004" numOctaves="5" seed="${seed}"/>
      <feColorMatrix values="${dark} 2.6 0 0 0 -1.05"/>
    </filter>
    <filter id="${id}-l" color-interpolation-filters="sRGB" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.018 0.0025" numOctaves="4" seed="${seed + 9}"/>
      <feColorMatrix values="${light} 2.4 0 0 0 -1.05"/>
    </filter>
    <filter id="${id}-f" color-interpolation-filters="sRGB" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.4 0.012" numOctaves="3" seed="${seed + 3}"/>
      <feColorMatrix values="${dark} 3 0 0 0 -1.3"/>
    </filter>
    <g id="${id}">
      <rect width="1500" height="1500" filter="url(#${id}-d)" opacity=".42"/>
      <rect width="1500" height="1500" filter="url(#${id}-l)" opacity=".55"/>
      <rect width="1500" height="1500" filter="url(#${id}-f)" opacity=".28"/>
    </g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${BOARD_SIZE}" height="${BOARD_SIZE}"><defs>
    ${sheet('dark', 4, '0 0 0 0 .24  0 0 0 0 .13  0 0 0 0 .05', '0 0 0 0 .64  0 0 0 0 .46  0 0 0 0 .29')}
    ${sheet('light', 21, '0 0 0 0 .58  0 0 0 0 .40  0 0 0 0 .17', '0 0 0 0 .91  0 0 0 0 .81  0 0 0 0 .64')}
  </defs>${squares}</svg>`;
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 900, height: 900 } });
async function save(file: string, svg: string, size: number, quality: number) {
  const url = await page.evaluate(
    async ([svg, size, quality]) => {
      const image = new Image();
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      canvas.getContext('2d')!.drawImage(image, 0, 0);
      return canvas.toDataURL('image/webp', quality);
    },
    [svg, size, quality] as const,
  );
  const data = Buffer.from(url.split(',')[1]!, 'base64');
  writeFileSync(`${OUT}/${file}`, data);
  console.log(file, `${Math.round(data.length / 1024)} kB`);
  return url;
}

mkdirSync(`${OUT}/pieces`, { recursive: true });
const boardUrl = await save('board.webp', board(), BOARD_SIZE, 0.82);
const urls: Record<string, string> = {};
let seed = 1;
for (const color of ['w', 'b'] as const)
  for (const name of Object.keys(SHAPES))
    urls[color + name] = await save(
      `pieces/${color}${name}.webp`,
      piece(color, name, seed++),
      PIECE_SIZE,
      0.92,
    );

const preview = process.argv[2];
if (preview) {
  const back = [...'RNBQKBNR'];
  const rows = [
    back.map((p) => `b${p}`),
    Array(8).fill('bP'),
    ...Array(4).fill(Array(8).fill('')),
    Array(8).fill('wP'),
    back.map((p) => `w${p}`),
  ];
  await page.setContent(
    `<body style="margin:0"><div style="width:900px;height:900px;background:url(${boardUrl}) 0/100%;display:grid;grid-template-columns:repeat(8,1fr);grid-template-rows:repeat(8,112.500px)">${rows
      .flat()
      .map((p) => `<span>${p ? `<img src="${urls[p]}" width="112" height="112">` : ''}</span>`)
      .join('')}</div>`,
  );
  await page.screenshot({ path: preview });
}
await browser.close();
