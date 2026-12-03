import { describe, it, expect, beforeEach } from 'vitest';
import * as chat from './chat';
import { memoryChatStore } from './chat-memory';
import { sendMessage } from './messages';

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
    const change = (who: string, topic: string) => chat.changeRoom(store, who, 'angular~core', { topic });
    await expect(change('bob', 'mine now')).rejects.toMatchObject({ status: 403 });
    await chat.joinRoom(store, 'bob', 'angular~core');
    await expect(change('bob', 'mine now')).rejects.toMatchObject({ status: 403 });
    await expect(change('ann', 'Signals')).resolves.toMatchObject({ topic: 'Signals', memberCount: 2 });
    expect(await chat.findRoom(store, 'angular~core')).toMatchObject({ topic: 'Signals', memberCount: 2 });
    await change('ann', '');
    expect((await chat.findRoom(store, 'angular~core')).topic).toBe('');
  });

  it('hides a room that is not public from search, and its members from outsiders, but not from people with the link', async () => {
    await expect(chat.changeRoom(store, 'bob', 'angular~core', { isPublic: false })).rejects.toMatchObject({ status: 403 });
    await chat.changeRoom(store, 'ann', 'angular~core', { isPublic: false });
    expect(await store.searchRooms('')).toEqual([]);
    expect(await chat.roomMembers(store, 'bob', 'angular~core')).toEqual([]);
    await chat.joinRoom(store, 'bob', 'angular~core');
    expect(await chat.roomMembers(store, 'bob', 'angular~core')).toHaveLength(2);
  });

  it('refuses newcomers to a room that takes none, without affecting members', async () => {
    await chat.joinRoom(store, 'bob', 'angular~core');
    await chat.changeRoom(store, 'ann', 'angular~core', { acceptsMembers: false });
    await expect(chat.joinRoom(store, 'eve', 'angular~core')).rejects.toMatchObject({ status: 403, message: 'This room is not accepting new members' });
    await expect(chat.joinRoom(store, 'bob', 'angular~core')).resolves.toBeUndefined();
    expect((await chat.findRoom(store, 'angular~core')).memberCount).toBe(2);
    await chat.changeRoom(store, 'ann', 'angular~core', { acceptsMembers: true });
    await chat.joinRoom(store, 'eve', 'angular~core');
  });

  it('holds a room to its maximum size', async () => {
    await chat.changeRoom(store, 'ann', 'angular~core', { maxMembers: 2 });
    await chat.joinRoom(store, 'bob', 'angular~core');
    await expect(chat.joinRoom(store, 'eve', 'angular~core')).rejects.toMatchObject({ status: 403, message: 'This room is full: it is limited to 2 members' });
    // Lowering the limit removes nobody.
    await chat.changeRoom(store, 'ann', 'angular~core', { maxMembers: 1 });
    expect(await chat.myRooms(store, 'bob')).toHaveLength(1);
    await chat.changeRoom(store, 'ann', 'angular~core', { maxMembers: null });
    await chat.joinRoom(store, 'eve', 'angular~core');
    expect((await chat.findRoom(store, 'angular~core')).memberCount).toBe(3);
  });

  it('checks room settings', () => {
    expect(chat.roomChange.safeParse({ maxMembers: 0 }).success).toBe(false);
    expect(chat.roomChange.safeParse({ maxMembers: 2.5 }).success).toBe(false);
    expect(chat.roomChange.safeParse({ maxMembers: null }).success).toBe(true);
    expect(chat.roomChange.safeParse({}).success).toBe(false);
  });

  it('keeps a hidden room visible to the people already in it', async () => {
    await chat.joinRoom(store, 'bob', 'angular~core');
    await chat.changeRoom(store, 'ann', 'angular~core', { isPublic: false });
    const seen = async (who: string, q = '') => (await chat.findRooms(store, who, { q })).map((r) => r.id);
    expect(await seen('bob')).toEqual(['angular~core']);
    expect(await seen('bob', 'CO')).toEqual(['angular~core']);
    expect(await seen('bob', 'zzz')).toEqual([]);
    expect(await seen('eve')).toEqual([]);
    expect((await chat.findRooms(store, 'bob', { q: '' }))[0]).not.toHaveProperty('role');
    await chat.leaveRoom(store, 'bob', 'angular~core');
    expect(await seen('bob')).toEqual([]);
  });

  it('keeps a community whose remaining rooms are hidden', async () => {
    await chat.createRoom(store, 'ann', { communityId: 'angular', slug: 'cli', name: 'cli', topic: '' });
    await chat.changeRoom(store, 'ann', 'angular~cli', { isPublic: false });
    await chat.leaveRoom(store, 'ann', 'angular~core');
    expect(await store.getCommunity('angular')).toBeDefined();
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
    expect(await chat.leaveRoom(store, 'bob', 'angular~core')).toBeUndefined();
    await chat.leaveRoom(store, 'bob', 'angular~core');
    expect((await chat.findRoom(store, 'angular~core')).memberCount).toBe(1);
  });

  it('deletes the room and everyone’s membership when the owner leaves', async () => {
    await chat.joinRoom(store, 'bob', 'angular~core');
    await store.createMessage({ id: '1', roomId: 'angular~core', userId: 'bob', author: { username: 'bob', displayName: 'bob' }, text: 'hi', createdAt: '' });
    await store.saveBan({ id: 'eve', roomId: 'angular~core', userId: 'eve', createdBy: 'ann', createdAt: '' });
    expect((await chat.leaveRoom(store, 'ann', 'angular~core'))!.sort()).toEqual(['ann', 'bob']);
    await expect(chat.findRoom(store, 'angular~core')).rejects.toMatchObject({ status: 404 });
    await expect(chat.joinRoom(store, 'bob', 'angular~core')).rejects.toMatchObject({ status: 404 });
    expect(await chat.myRooms(store, 'bob')).toEqual([]);
    expect(await store.listMessages('angular~core', { limit: 10 })).toEqual([]);
    expect(await store.listBans('angular~core')).toEqual([]);
  });

  it('deletes a community only with its last room', async () => {
    await chat.createRoom(store, 'ann', { communityId: 'angular', slug: 'cli', name: 'cli', topic: '' });
    await chat.leaveRoom(store, 'ann', 'angular~core');
    expect(await store.getCommunity('angular')).toBeDefined();
    await chat.leaveRoom(store, 'ann', 'angular~cli');
    expect(await store.getCommunity('angular')).toBeUndefined();
    // The address is free again, for anyone.
    await expect(chat.createCommunity(store, 'bob', { slug: 'angular', name: 'Angular' })).resolves.toMatchObject({ ownerId: 'bob' });
  });

  it('lets only its owner delete a community, and only once it has no rooms', async () => {
    await chat.createCommunity(store, 'ann', { slug: 'empty', name: 'Empty' });
    await expect(chat.deleteCommunity(store, 'bob', 'empty')).rejects.toMatchObject({ status: 403 });
    await expect(chat.deleteCommunity(store, 'ann', 'angular')).rejects.toMatchObject({ status: 409 });
    await chat.deleteCommunity(store, 'ann', 'empty');
    expect(await store.getCommunity('empty')).toBeUndefined();
    await expect(chat.deleteCommunity(store, 'ann', 'empty')).rejects.toMatchObject({ status: 404 });
  });

  it('starts empty when a deleted address is used again, even after a deletion that failed halfway', async () => {
    await chat.joinRoom(store, 'bob', 'angular~core');
    await store.markRoomClosed(await chat.findRoom(store, 'angular~core'));
    expect(await chat.myRooms(store, 'bob')).toEqual([]);
    await chat.createRoom(store, 'ann', { communityId: 'angular', slug: 'core', name: 'core', topic: '' });
    expect(await chat.roomMembers(store, 'ann', 'angular~core')).toMatchObject([{ id: 'ann', role: 'owner' }]);
  });

  it('never exposes member emails', async () => {
    const members = await chat.roomMembers(store, 'ann', 'angular~core');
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

describe('closed rooms', () => {
  const input = { id: undefined, text: 'hello' };
  const author = { username: 'ann', displayName: 'Ann' };
  const roomId = 'angular~core';
  let store: ReturnType<typeof memoryChatStore>;

  beforeEach(async () => {
    store = memoryChatStore();
    await chat.createCommunity(store, 'ann', { slug: 'angular', name: 'Angular' });
    await chat.createRoom(store, 'ann', { communityId: 'angular', slug: 'core', name: 'Core', topic: '' });
    await sendMessage(store, 'ann', author, roomId, input);
  });

  const messagesLeft = async () => (await store.listMessages(roomId, { limit: 10 })).length;

  it('deletes the messages when the owner leaves', async () => {
    await chat.leaveRoom(store, 'ann', roomId);
    expect(await messagesLeft()).toBe(0);
  });

  it('finishes a deletion that failed halfway', async () => {
    const purge = store.purgeRoom;
    store.purgeRoom = async () => {
      throw new Error('database unavailable');
    };
    await expect(chat.leaveRoom(store, 'ann', roomId)).rejects.toThrow('database unavailable');
    expect(await messagesLeft()).toBe(1);

    store.purgeRoom = purge;
    expect(await chat.sweepClosedRooms(store)).toEqual([{ roomId, members: ['ann'] }]);
    expect(await messagesLeft()).toBe(0);
    expect(await store.getRoom('angular', roomId)).toBeUndefined();
    expect(await store.getCommunity('angular')).toBeUndefined();
  });

  it('leaves open rooms alone', async () => {
    expect(await chat.sweepClosedRooms(store)).toEqual([]);
    expect(await messagesLeft()).toBe(1);
  });

  it('does not keep a message written while the room was closing', async () => {
    const create = store.createMessage;
    store.createMessage = async (m) => {
      await chat.leaveRoom(store, 'ann', roomId);
      return create(m);
    };
    await expect(sendMessage(store, 'ann', author, roomId, input)).rejects.toThrow('Room not found');
    expect(await messagesLeft()).toBe(0);
  });
});
