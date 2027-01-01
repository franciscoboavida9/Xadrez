import { inject } from '@vercel/analytics';

/** The address without what comes after the kind of page: players' names and games are not sent. */
export function pageKind(url: string): string {
  const { origin, pathname } = new URL(url);
  return origin + (/^\/(player|game)(?=\/)/.exec(pathname)?.[0] ?? '/');
}

/** Counts visits with Vercel Web Analytics, only on the real site, and not of browsers that ask not to be tracked. */
export function countVisits() {
  if (location.hostname !== 'xadrez-review.vercel.app') return;
  // Global Privacy Control: on by default in Brave, a setting in Firefox.
  if ('globalPrivacyControl' in navigator && navigator.globalPrivacyControl) return;
  inject({ beforeSend: (event) => ({ ...event, url: pageKind(event.url) }) });
}
