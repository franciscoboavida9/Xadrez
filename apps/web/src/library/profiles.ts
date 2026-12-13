import { useEffect, useState } from 'react';
import { store, type ProfileRecord } from '../storage';

const running = new Map<string, Promise<ProfileRecord | null>>();
let queue: Promise<unknown> = Promise.resolve();

async function load(username: string): Promise<ProfileRecord | null> {
  const saved = await store.getProfile(username);
  if (saved) return saved;
  // One request at a time, as chess.com asks. It also insists on lowercase names.
  const request = queue.then(async () => {
    const response = await fetch(
      `https://api.chess.com/pub/player/${encodeURIComponent(username)}`,
    );
    if (response.status !== 404 && !response.ok) throw new Error(String(response.status));
    const body = (response.ok ? await response.json() : {}) as {
      avatar?: string;
      country?: string;
    };
    const profile: ProfileRecord = {
      username,
      avatar: body.avatar ?? null,
      country: body.country?.split('/').pop() ?? null,
      updatedAt: Date.now(),
    };
    await store.putProfile(profile);
    return profile;
  });
  queue = request.catch(() => undefined);
  return request;
}

/** Avatar and country of a chess.com player. Each player is fetched once, then kept locally. */
export function useProfile(name: string, enabled: boolean): ProfileRecord | null {
  const username = name.toLowerCase();
  const [profile, setProfile] = useState<ProfileRecord | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const request = running.get(username) ?? load(username);
    running.set(username, request);
    request.then(
      (result) => active && setProfile(result),
      () => running.delete(username),
    );
    return () => {
      active = false;
    };
  }, [username, enabled]);
  return profile?.username === username ? profile : null;
}
