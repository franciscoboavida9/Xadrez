import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const DAY = 24 * 60 * 60_000;
const fetch = vi.fn<() => Promise<Response>>();
let store: (typeof import('../storage'))['store'];
let loadProfile: (typeof import('./profiles'))['loadProfile'];
beforeEach(async () => {
  vi.resetModules();
  fetch.mockReset();
  vi.stubGlobal('fetch', fetch);
  ({ store } = await import('../storage'));
  ({ loadProfile } = await import('./profiles'));
});
const answer = (avatar: string) => new Response(JSON.stringify({ avatar }));
const save = (username: string, days: number) =>
  store.putProfile({ username, avatar: 'old', country: 'PT', updatedAt: Date.now() - days * DAY });

describe('loadProfile', () => {
  it('asks once, and again after a month', async () => {
    await save('recent', 29);
    expect((await loadProfile('recent')).avatar).toBe('old');
    expect(fetch).not.toHaveBeenCalled();
    await save('old', 31);
    fetch.mockResolvedValueOnce(answer('new'));
    // Nobody waits for it: the new one is there the next time.
    expect((await loadProfile('old')).avatar).toBe('old');
    await vi.waitFor(async () => expect((await store.getProfile('old'))?.avatar).toBe('new'));
  });

  it('keeps the old one when chess.com does not answer', async () => {
    await save('offline', 31);
    fetch.mockRejectedValueOnce(new Error('offline'));
    expect((await loadProfile('offline')).avatar).toBe('old');
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    expect((await store.getProfile('offline'))?.avatar).toBe('old');
  });

  it('asks for no pictures for a while after chess.com refused one', async () => {
    fetch.mockResolvedValueOnce(new Response('', { status: 429 }));
    await expect(loadProfile('first')).rejects.toMatchObject({ status: 429 });
    await expect(loadProfile('second')).rejects.toMatchObject({ status: 429 });
    expect(fetch).toHaveBeenCalledOnce();
  });
});
