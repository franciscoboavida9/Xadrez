import { useEffect, useState } from 'react';
import { store, type ProfileRecord } from '../storage';
import { chesscom } from './client';

const running = new Map<string, Promise<ProfileRecord | null>>();

async function load(username: string): Promise<ProfileRecord | null> {
  const saved = await store.getProfile(username);
  if (saved) return saved;
  const profile: ProfileRecord = {
    username,
    ...(await chesscom.profile(username)),
    updatedAt: Date.now(),
  };
  await store.putProfile(profile);
  return profile;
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
