import { describe, expect, it } from 'vitest';
import { mentionAt, suggest } from './mention';

const bob = { id: 'b', username: 'bob-abc123', displayName: 'Robert', role: 'member' as const };

describe('mention autocomplete', () => {
  it('finds the handle being typed, not email addresses', () => {
    expect(mentionAt('hi @bo', 6)).toEqual({ start: 3, query: 'bo' });
    expect(mentionAt('@', 1)).toEqual({ start: 0, query: '' });
    expect(mentionAt('me@bo', 5)).toBeNull();
    expect(mentionAt('@bob done', 9)).toBeNull();
  });

  it('matches by handle or display name', () => {
    expect(suggest([bob], 'rob')).toEqual([bob]);
    expect(suggest([bob], 'bob')).toEqual([bob]);
    expect(suggest([bob], 'x')).toEqual([]);
  });
});
