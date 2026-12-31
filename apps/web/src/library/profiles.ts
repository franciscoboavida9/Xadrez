import { useEffect, useState } from 'react';
import { store, type ProfileRecord } from '../storage';
import { chesscom } from './client';
import { noting, refusal } from './jobs';

/** By username, for as long as the page is open. A request that failed is made again next time. */
const requests = new Map<string, Promise<ProfileRecord>>();

/** After this long a player may have another picture. */
const OLD_MS = 30 * 24 * 60 * 60_000;

async function download(username: string): Promise<ProfileRecord> {
  const refused = refusal();
  if (refused) throw refused;
  const profile: ProfileRecord = {
    username,
    ...(await noting(chesscom.profile(username))),
    updatedAt: Date.now(),
  };
  await store.putProfile(profile);
  return profile;
}

/** The saved one at once. An old one is replaced for the next time, if chess.com answers. */
export async function loadProfile(username: string): Promise<ProfileRecord> {
  const saved = await store.getProfile(username);
  if (!saved) return download(username);
  if (Date.now() - saved.updatedAt > OLD_MS) download(username).catch(() => undefined);
  return saved;
}

/** Avatar and country of a chess.com player. Each player is fetched once a month at most. */
export function useProfile(name: string, enabled: boolean): ProfileRecord | null {
  const username = name.toLowerCase();
  const [profile, setProfile] = useState<ProfileRecord | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const request = requests.get(username) ?? loadProfile(username);
    requests.set(username, request);
    request.then(
      (result) => active && setProfile(result),
      () => requests.delete(username),
    );
    return () => {
      active = false;
    };
  }, [username, enabled]);
  return profile?.username === username ? profile : null;
}
