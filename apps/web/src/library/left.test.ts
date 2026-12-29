import { expect, it } from 'vitest';
import { NO_FILTER } from './games';
import { leftOf } from './left';

it('remembers the place in the list of each player', () => {
  leftOf('Me').scroll = 300;
  Object.assign(leftOf('other'), { scroll: 20, oldest: '2026/11' });
  expect(leftOf('me')).toEqual({ scroll: 300, oldest: null, filter: NO_FILTER });
  expect(leftOf('other').oldest).toBe('2026/11');
});
