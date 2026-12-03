import { beforeEach, describe, expect, it } from 'vitest';
import { ulid } from 'ulid';
import * as chat from './chat';
import { memoryChatStore } from './chat-memory';
import { mentionedNames } from './mentions';
import { deleteMessage, editMessage, sendMessage } from './messages';
import { markRead, refreshRooms } from './unread';

const user = (id: string) => ({ id, username: `${id}-abc123`, displayName: id, createdAt: '', lastSeenAt: '' });
const room = 'angular~core';

describe('unread, mentions, edit and delete', () => {
  let store: chat.ChatStore;
  beforeEach(async () => {
    store = memoryChatStore([user('ann'), user('bob'), user('eve')]);
    await chat.createCommunity(store, 'ann', { slug: 'angular', name: 'Angular' });
    await chat.createRoom(store, 'ann', { communityId: 'angular', slug: 'core', name: 'core', topic: '' });
    await chat.joinRoom(store, 'bob', room);
  });

  const send = (text: string, userId = 'ann') => sendMessage(store, userId, user(userId), room, { text });
  const bob = async () => (await chat.myRooms(store, 'bob'))[0];

  it('counts others’ messages once however often the feed replays', async () => {
    await send('hello');
    await send('hi @bob-abc123');
    await send('my own', 'bob');
    expect((await refreshRooms(store, [room, room])).map((u) => u.userId).sort()).toEqual(['ann', 'bob']);
    expect(await refreshRooms(store, [room])).toEqual([]);
    expect(await bob()).toMatchObject({ unreadCount: 2, mentionCount: 1 });
  });

  it('clears up to the message read and never moves backwards', async () => {
    const first = await send('1');
    const second = await send('2');
    await refreshRooms(store, [room]);
    expect(await markRead(store, 'bob', room, first.id)).toMatchObject({ unreadCount: 1 });
    expect(await markRead(store, 'bob', room, second.id)).toMatchObject({ unreadCount: 0 });
    expect(await markRead(store, 'bob', room, first.id)).toMatchObject({ unreadCount: 0, lastReadMessageId: second.id });
  });

  it('rejects read cursors from the future and from non-members', async () => {
    await expect(markRead(store, 'bob', room, ulid(Date.now() + 3_600_000))).rejects.toMatchObject({ status: 400 });
    await expect(markRead(store, 'eve', room, ulid())).rejects.toMatchObject({ status: 403 });
  });

  it('mentions only other members', async () => {
    const m = await send('@bob-abc123 @eve-abc123 @ann-abc123 mail x@bob-abc123 `@bob-abc123`');
    expect(m.mentions).toEqual(['bob']);
    expect(mentionedNames('```\n@a\n``` (@B), me@c.com')).toEqual(['b']);
  });

  it('lets only the author edit or delete, and recounts afterwards', async () => {
    const m = await send('hi @bob-abc123');
    await refreshRooms(store, [room]);
    await expect(editMessage(store, 'bob', room, m.id, { text: 'x' })).rejects.toMatchObject({ status: 403 });
    await expect(deleteMessage(store, 'bob', room, m.id)).rejects.toMatchObject({ status: 403 });
    const edited = await editMessage(store, 'ann', room, m.id, { text: 'hi all' });
    expect(edited).toMatchObject({ text: 'hi all', mentions: [] });
    expect(edited.editedAt).toBeDefined();
    await refreshRooms(store, [room]);
    expect(await bob()).toMatchObject({ unreadCount: 1, mentionCount: 0 });
    expect(await deleteMessage(store, 'ann', room, m.id)).toMatchObject({ text: '' });
    await expect(editMessage(store, 'ann', room, m.id, { text: 'back' })).rejects.toMatchObject({ status: 409 });
    await refreshRooms(store, [room]);
    expect(await bob()).toMatchObject({ unreadCount: 0 });
  });
});
