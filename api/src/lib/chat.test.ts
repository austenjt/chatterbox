import { describe, it, expect, beforeEach } from 'vitest';
import * as chat from './chat';
import { memoryChatStore } from './chat-memory';

const user = (id: string) => ({ id, username: id, displayName: id, email: `${id}@example.com`, createdAt: '', lastSeenAt: '' });

describe('communities and rooms', () => {
  let store: chat.ChatStore;
  beforeEach(async () => {
    store = memoryChatStore([user('ann'), user('bob')]);
    await chat.createCommunity(store, 'ann', { slug: 'angular', name: 'Angular' });
    await chat.createRoom(store, 'ann', { communityId: 'angular', slug: 'core', name: 'core', topic: '' });
  });

  it('rejects duplicate addresses', async () => {
    await expect(chat.createCommunity(store, 'bob', { slug: 'angular', name: 'x2' })).rejects.toMatchObject({ status: 409 });
    await expect(chat.createRoom(store, 'ann', { communityId: 'angular', slug: 'core', name: 'core', topic: '' })).rejects.toMatchObject({ status: 409 });
  });

  it('lets only the owner add rooms', async () => {
    await expect(chat.createRoom(store, 'bob', { communityId: 'angular', slug: 'cli', name: 'cli', topic: '' })).rejects.toMatchObject({ status: 403 });
  });

  it('lets only the room owner change the topic', async () => {
    const change = (who: string, topic: string) => chat.changeTopic(store, who, 'angular~core', { topic });
    await expect(change('bob', 'mine now')).rejects.toMatchObject({ status: 403 });
    await chat.joinRoom(store, 'bob', 'angular~core');
    await expect(change('bob', 'mine now')).rejects.toMatchObject({ status: 403 });
    await expect(change('ann', 'Signals')).resolves.toMatchObject({ topic: 'Signals', memberCount: 2 });
    expect(await chat.findRoom(store, 'angular~core')).toMatchObject({ topic: 'Signals', memberCount: 2 });
    await change('ann', '');
    expect((await chat.findRoom(store, 'angular~core')).topic).toBe('');
  });

  it('trims topics and limits their length', () => {
    expect(chat.roomChange.parse({ topic: '  hi  ' })).toEqual({ topic: 'hi' });
    expect(chat.roomChange.safeParse({ topic: 'x'.repeat(201) }).success).toBe(false);
    expect(chat.roomChange.safeParse({}).success).toBe(false);
  });

  it('counts joins and leaves once each', async () => {
    await chat.joinRoom(store, 'bob', 'angular~core');
    await chat.joinRoom(store, 'bob', 'angular~core');
    expect((await chat.findRoom(store, 'angular~core')).memberCount).toBe(2);
    expect(await chat.myRooms(store, 'bob')).toHaveLength(1);
    await chat.leaveRoom(store, 'bob', 'angular~core');
    await chat.leaveRoom(store, 'bob', 'angular~core');
    expect((await chat.findRoom(store, 'angular~core')).memberCount).toBe(1);
  });

  it('never exposes member emails', async () => {
    const members = await chat.roomMembers(store, 'angular~core');
    expect(members).toEqual([{ id: 'ann', username: 'ann', displayName: 'ann', role: 'owner' }]);
  });

  it('returns 404 for unknown or malformed rooms', async () => {
    await expect(chat.findRoom(store, 'angular~nope')).rejects.toMatchObject({ status: 404 });
    await expect(chat.findRoom(store, '../x')).rejects.toMatchObject({ status: 404 });
  });

  it('validates input', () => {
    expect(chat.newCommunity.safeParse({ slug: 'explore', name: 'Nope' }).success).toBe(false);
    expect(chat.newRoom.safeParse({ communityId: 'angular', slug: 'a b', name: 'ab' }).success).toBe(false);
  });
});
