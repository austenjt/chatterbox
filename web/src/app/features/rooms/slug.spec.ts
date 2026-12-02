import { toSlug } from './slug';

describe('toSlug', () => {
  it('makes URL-safe addresses', () => {
    expect(toSlug('  Angular Core! ')).toBe('angular-core');
    expect(toSlug('!!!')).toBe('');
  });
});
