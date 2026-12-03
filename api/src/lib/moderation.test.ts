import { beforeEach, describe, expect, it } from 'vitest';
import * as chat from './chat';
import { memoryChatStore } from './chat-memory';
import { deleteMessage, editMessage, sendMessage } from './messages';
import * as mod from './moderation';

const room = 'angular~core';

describe('moderation', () => {
  let store: chat.ChatStore;
  beforeEach(async () => {
    store = memoryChatStore();
    await chat.createCommunity(store, 'ann', { slug: 'angular', name: 'Angular' });
    await chat.createRoom(store, 'ann', { communityId: 'angular', slug: 'core', name: 'core', topic: '' });
    for (const id of ['mo', 'bob', 'cat']) await chat.joinRoom(store, id, room);
    await mod.setRole(store, 'ann', room, 'mo', { role: 'moderator' });
  });

  const send = (userId: string, text = 'hi') => sendMessage(store, userId, { username: userId, displayName: userId }, room, { text });

  it('lets only the owner appoint moderators', async () => {
    await expect(mod.setRole(store, 'mo', room, 'bob', { role: 'moderator' })).rejects.toMatchObject({ status: 403 });
    await expect(mod.setRole(store, 'ann', room, 'ann', { role: 'member' })).rejects.toMatchObject({ status: 400 });
  });

  it('lets moderators delete members’ messages but not the owner’s, and never edit them', async () => {
    const [bobs, anns] = [await send('bob'), await send('ann')];
    await expect(deleteMessage(store, 'cat', room, bobs.id)).rejects.toMatchObject({ status: 403 });
    await expect(editMessage(store, 'mo', room, bobs.id, { text: 'x' })).rejects.toMatchObject({ status: 403 });
    await expect(deleteMessage(store, 'mo', room, anns.id)).rejects.toMatchObject({ status: 403 });
    expect((await deleteMessage(store, 'mo', room, bobs.id)).deletedAt).toBeTruthy();
  });

  it('keeps a removed person out until unblocked', async () => {
    await mod.kick(store, 'mo', room, 'bob');
    expect(await store.getMembership('bob', room)).toBeUndefined();
    expect((await chat.findRoom(store, room)).memberCount).toBe(3);
    await expect(chat.joinRoom(store, 'bob', room)).rejects.toMatchObject({ status: 403 });
    expect(await mod.blockedPeople(store, 'mo', room)).toMatchObject([{ id: 'bob' }]);
    await mod.unblock(store, 'mo', room, 'bob');
    await chat.joinRoom(store, 'bob', room);
  });

  it('protects the owner, even after leaving, and restores the role on return', async () => {
    await expect(mod.kick(store, 'mo', room, 'ann')).rejects.toMatchObject({ status: 403 });
    await chat.leaveRoom(store, 'ann', room);
    await expect(mod.kick(store, 'mo', room, 'ann')).rejects.toMatchObject({ status: 403 });
    await chat.joinRoom(store, 'ann', room);
    expect((await store.getMembership('ann', room))?.role).toBe('owner');
  });

  it('shows reports to moderators without the reporter, once per person, until handled', async () => {
    const message = await send('bob', 'rude');
    await expect(mod.reportMessage(store, 'bob', room, message.id, { reason: 'x' })).rejects.toMatchObject({ status: 400 });
    await mod.reportMessage(store, 'cat', room, message.id, { reason: 'one' });
    await mod.reportMessage(store, 'cat', room, message.id, { reason: 'two' });
    await expect(mod.openReports(store, 'cat', room)).rejects.toMatchObject({ status: 403 });
    const open = await mod.openReports(store, 'mo', room);
    expect(open).toMatchObject([{ reason: 'two', text: 'rude' }]);
    expect(open[0]).not.toHaveProperty('reporterId');
    await deleteMessage(store, 'mo', room, message.id);
    expect(await mod.openReports(store, 'mo', room)).toEqual([]);
  });
});
