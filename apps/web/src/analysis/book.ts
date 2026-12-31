import type { OpeningBook } from '@chess-review/core';

/** Large, so it is loaded once, when it is first needed. */
let book: Promise<OpeningBook> | null = null;
export const loadBook = (): Promise<OpeningBook> =>
  (book ??= import('@chess-review/core/openings-data').then(
    (module) => module.default as unknown as OpeningBook,
    (error: unknown) => {
      // The next game tries again.
      book = null;
      throw error;
    },
  ));
