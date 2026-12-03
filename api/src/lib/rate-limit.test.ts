import { describe, expect, it } from 'vitest';
import { Counter, checkLimit } from './rate-limit';

const memory = (): Counter => {
  const counts = new Map<string, number>();
  return { hit: async (id) => counts.set(id, (counts.get(id) ?? 0) + 1).get(id)! };
};

describe('rate limits', () => {
  const rule = { name: 'send', max: 2, seconds: 60 };

  it('refuses calls over the budget until the next window, per user', async () => {
    const counter = memory();
    await checkLimit(counter, 'ann', rule, 0);
    await checkLimit(counter, 'ann', rule, 1000);
    await expect(checkLimit(counter, 'ann', rule, 15_000)).rejects.toMatchObject({ status: 429, headers: { 'retry-after': '45' } });
    await checkLimit(counter, 'bob', rule, 15_000);
    await checkLimit(counter, 'ann', rule, 60_000);
  });
});
