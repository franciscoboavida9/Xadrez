import { beforeEach, expect, it, vi } from 'vitest';

let saved: string | null;
beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal('localStorage', {
    getItem: () => saved,
    setItem: (_: string, value: string) => (saved = value),
  });
});
const load = async (settings: object) => {
  saved = JSON.stringify(settings);
  return (await import('./settings')).getSettings();
};

it('reads settings from before there was Lichess', async () => {
  const settings = { username: 'Me', strength: 'deep', bestLine: false };
  expect(await load(settings)).toEqual({ ...settings, lichess: '', site: 'chesscom' });
});

it.each([
  [{ username: 'Me', lichess: 'Me2', site: 'lichess' }, 'lichess'],
  [{ username: 'Me', site: 'lichess' }, 'chesscom'],
  [{ lichess: 'Me2' }, 'lichess'],
  [{}, 'chesscom'],
])('%j shows %s', async (settings, site) => expect((await load(settings)).site).toBe(site));
