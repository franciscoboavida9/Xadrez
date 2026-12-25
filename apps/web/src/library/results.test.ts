import { beforeEach, expect, it, vi } from 'vitest';
import type { GameNumbers } from './result';
import type { ResultsRequest, ResultsResponse } from './results.worker';

vi.mock('./results.worker?worker&url', () => ({ default: 'worker.js' }));
vi.mock('../analysis/analyse', () => ({ analysisKey: vi.fn() }));
vi.mock('../settings', () => ({ useSettings: vi.fn() }));
vi.mock('../storage', () => ({ store: {} }));

class FakeWorker extends EventTarget {
  static all: FakeWorker[] = [];
  asked: string[][] = [];
  constructor() {
    super();
    FakeWorker.all.push(this);
  }
  postMessage = ({ games }: ResultsRequest) => this.asked.push(games.map(({ key }) => key));
  terminate = vi.fn();
  answer = (data: ResultsResponse) => this.dispatchEvent(new MessageEvent('message', { data }));
}
vi.stubGlobal('Worker', FakeWorker);
vi.spyOn(console, 'warn').mockImplementation(() => {});

const numbers = (elo: number | null) => ({ elo: { white: elo, black: elo } }) as GameNumbers;
let results: typeof import('./results');
const ask = (...keys: string[]) => results.request(keys.map((key) => ({ key, id: key })));
beforeEach(async () => {
  FakeWorker.all = [];
  vi.resetModules();
  results = await import('./results');
});

it('asks once for each analysis', () => {
  ask('a', 'b');
  ask('a', 'b', 'c');
  const [worker] = FakeWorker.all;
  worker!.answer([['a', numbers(800)]]);
  ask('a');
  expect(worker!.asked).toEqual([['a', 'b'], ['c']]);
  expect(results.numbersOf('a')).toEqual(numbers(800));
  expect(results.numbersOf('b')).toBeUndefined();
});

it('asks again while an Elo waits for the rating model', () => {
  ask('a');
  const [worker] = FakeWorker.all;
  worker!.answer([['a', numbers(null)]]);
  ask('a');
  // What is known stays on the screen meanwhile.
  expect(results.numbersOf('a')).toEqual(numbers(null));
  worker!.answer([['a', numbers(900)]]);
  ask('a');
  expect(worker!.asked).toEqual([['a'], ['a']]);
});

it('asks a new worker for the rest after the first one failed', () => {
  ask('a', 'b');
  const [first] = FakeWorker.all;
  first!.answer([['a', numbers(800)]]);
  first!.dispatchEvent(new Event('error'));
  expect(first!.terminate).toHaveBeenCalled();
  expect(results.numbersOf('b')).toBeNull();
  ask('a', 'b');
  expect(results.numbersOf('b')).toBeUndefined();
  expect(FakeWorker.all[1]!.asked).toEqual([['b']]);
});

it('asks again for a game that did not work out', () => {
  ask('a');
  const [worker] = FakeWorker.all;
  worker!.answer([['a', null]]);
  expect(results.numbersOf('a')).toBeNull();
  ask('a');
  expect(worker!.asked).toEqual([['a'], ['a']]);
});
