import { useEffect, useState } from 'react';
import { store, type ProfileRecord } from '../storage';
import { chesscom, lichess } from './client';
import { noting, refusal } from './jobs';
import { nameOf, siteOf } from './sites';

/** By player, for as long as the page is open. A request that failed is made again next time. */
const requests = new Map<string, Promise<ProfileRecord>>();

/** After this long a player may have another picture. */
const OLD_MS = 30 * 24 * 60 * 60_000;

/** Lichess has no pictures. */
const lichessProfile = async (name: string) => ({
  avatar: null,
  country: await lichess.country(name),
});

async function download(username: string): Promise<ProfileRecord> {
  const site = siteOf(username);
  const refused = refusal(site);
  if (refused) throw refused;
  const profile: ProfileRecord = {
    username,
    ...(await noting(
      site,
      site === 'lichess' ? lichessProfile(nameOf(username)) : chesscom.profile(username),
    )),
    updatedAt: Date.now(),
  };
  await store.putProfile(profile);
  return profile;
}

/** The saved one at once. An old one is replaced for the next time, if the site answers. */
export async function loadProfile(username: string): Promise<ProfileRecord> {
  const saved = await store.getProfile(username);
  if (!saved) return download(username);
  if (Date.now() - saved.updatedAt > OLD_MS) download(username).catch(() => undefined);
  return saved;
}

/** Avatar and country of a player, see `playerOn`. Each one is fetched once a month at most. */
export function useProfile(player: string | null, enabled = true): ProfileRecord | null {
  const username = player?.toLowerCase() ?? null;
  const [profile, setProfile] = useState<ProfileRecord | null>(null);
  useEffect(() => {
    if (!enabled || !username) return;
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
  return profile && profile.username === username ? profile : null;
}
