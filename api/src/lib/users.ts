import { User } from '../models/user';
import { Principal } from './auth';
import { db } from './cosmos';

export interface UserStore {
  find(id: string): Promise<User | undefined>;
  save(user: User): Promise<void>;
}

export const cosmosUserStore: UserStore = {
  async find(id) {
    const { resource } = await db().container('users').item(id, id).read<User>();
    return resource;
  },
  async save(user) {
    await db().container('users').items.upsert(user);
  },
};

/** Mentionable handle: readable display name plus a short id suffix to keep it unique. */
export function toUsername(displayName: string, userId: string): string {
  const base = displayName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24);
  return `${base || 'user'}-${userId.replace(/-/g, '').slice(0, 6)}`;
}

/** Creates the user on first sign-in; afterwards only refreshes lastSeenAt. */
export async function upsertUser(p: Principal, store: UserStore, now = new Date()): Promise<User> {
  const existing = await store.find(p.userId);
  const timestamp = now.toISOString();
  const user: User = existing
    ? { ...existing, lastSeenAt: timestamp }
    : {
        id: p.userId,
        username: toUsername(p.displayName, p.userId),
        displayName: p.displayName,
        email: p.email,
        createdAt: timestamp,
        lastSeenAt: timestamp,
      };
  await store.save(user);
  return user;
}
