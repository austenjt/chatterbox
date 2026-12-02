import { describe, it, expect } from 'vitest';
import { upsertUser, toUsername, UserStore } from './users';
import { User } from '../models/user';

function memoryStore(): UserStore {
  const map = new Map<string, User>();
  return { find: async (id) => map.get(id), save: async (u) => void map.set(u.id, u) };
}

describe('users', () => {
  it('creates once, then only refreshes lastSeenAt', async () => {
    const store = memoryStore();
    const p = { userId: '1234abcd-0000', displayName: 'Ada Lovelace' };
    const first = await upsertUser(p, store, new Date('2026-01-01'));
    const second = await upsertUser({ ...p, displayName: 'Changed' }, store, new Date('2026-01-02'));
    expect(first.username).toBe('ada-lovelace-1234ab');
    expect(second.displayName).toBe('Ada Lovelace');
    expect(second.createdAt).toBe(first.createdAt);
    expect(second.lastSeenAt).not.toBe(first.lastSeenAt);
  });
  it('falls back for names with no usable characters', () => {
    expect(toUsername('!!!', 'abcdef12')).toBe('user-abcdef');
  });
});
