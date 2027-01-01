/** A chess site did not give what it was asked for. */
export class SiteError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'SiteError';
  }

  /** The site has had enough: ask for nothing that can wait. */
  get refused(): boolean {
    return this.status === 403 || this.status === 429;
  }
}

interface Job {
  run: () => Promise<void>;
  drop: (error: Error) => void;
}

export interface ClientOptions {
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  /** Longest wait for one answer, body included. */
  timeoutMs?: number;
}

interface Site {
  name: string;
  /** What a 404 means. */
  unknown: string;
  /** Whether asking again a few seconds after a 429 can help. */
  retryBusy: boolean;
}

interface Ask<T> {
  kind?: 'games' | 'profiles';
  retries?: number;
  timeoutMs?: number;
  init?: RequestInit;
  read?: (answer: Response) => Promise<T>;
}

const MAX_RETRIES = 4;
/** Longest wait a site can ask for before the request fails instead, in seconds. */
const MAX_RETRY_AFTER = 60;
/** Pictures and flags get this long, because games may be waiting behind them. */
export const PROFILE_TIMEOUT_MS = 10_000;

/** Requests to one site run strictly one at a time, games first, and back off when it is busy. */
export class SiteClient {
  private readonly waiting: { games: Job[]; profiles: Job[] } = { games: [], profiles: [] };
  private busy = false;
  private readonly fetchFn: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly timeoutMs: number;

  constructor(
    private readonly site: Site,
    options: ClientOptions,
  ) {
    this.fetchFn = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.timeoutMs = options.timeoutMs ?? 120_000;
  }

  protected ask<T>(
    url: string,
    {
      kind = 'games',
      retries = MAX_RETRIES,
      timeoutMs = this.timeoutMs,
      init = {},
      read = (answer) => answer.json() as Promise<T>,
    }: Ask<T> = {},
  ): Promise<{ body: T; response: Response }> {
    return new Promise((resolve, reject) => {
      const limit = Math.min(this.timeoutMs, timeoutMs);
      this.waiting[kind].push({
        run: () => this.request(url, retries, limit, init, read).then(resolve, reject),
        drop: reject,
      });
      void this.drain();
    });
  }

  private async drain(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const { games, profiles } = this.waiting;
    for (let job; (job = games.shift() ?? profiles.shift());) await job.run();
    this.busy = false;
  }

  private async request<T>(
    url: string,
    retries: number,
    timeoutMs: number,
    init: RequestInit,
    read: (answer: Response) => Promise<T>,
  ): Promise<{ body: T; response: Response }> {
    const timedOut = (error: unknown): never => {
      if (error instanceof DOMException && error.name === 'TimeoutError')
        throw new SiteError(`${this.site.name} did not answer in time.`, 0);
      throw error;
    };
    for (let attempt = 0; ; attempt++) {
      // Always ask the site, but let the browser send its ETag so unchanged months cost nothing.
      // A request that never ends would hold up the whole queue. The limit is generous because a
      // busy player's month is several MB on a slow phone, and a timeout is not retried.
      const signal = AbortSignal.timeout(timeoutMs);
      const response = await this.fetchFn(url, { cache: 'no-cache', signal, ...init }).catch(
        timedOut,
      );
      if (response.ok) return { body: await read(response).catch(timedOut), response };
      const retryable = (response.status === 429 && this.site.retryBusy) || response.status >= 500;
      const retryAfter = Number(response.headers.get('retry-after'));
      if (!retryable || attempt >= retries || retryAfter > MAX_RETRY_AFTER) {
        const error = new SiteError(
          response.status === 404
            ? this.site.unknown
            : `${this.site.name} answered with status ${response.status}.`,
          response.status,
        );
        // The pictures that wait would be refused too.
        if (error.refused) for (const job of this.waiting.profiles.splice(0)) job.drop(error);
        throw error;
      }
      await this.sleep(retryAfter > 0 ? retryAfter * 1000 : 1000 * 2 ** attempt);
    }
  }
}
