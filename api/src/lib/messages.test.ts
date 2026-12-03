import { beforeEach, describe, expect, it } from 'vitest';
import { ulid } from 'ulid';
import * as chat from './chat';
import { memoryChatStore } from './chat-memory';
import { historyQuery, messageHistory, newMessage, sendMessage } from './messages';

const ann = { username: 'ann', displayName: 'Ann' };
const room = 'angular~core';

describe('messages', () => {
  let store: chat.ChatStore;
  beforeEach(async () => {
    store = memoryChatStore();
    await chat.createCommunity(store, 'ann', { slug: 'angular', name: 'Angular' });
    await chat.createRoom(store, 'ann', { communityId: 'angular', slug: 'core', name: 'core', topic: '' });
  });

  const send = (text: string, id?: string, userId = 'ann') => sendMessage(store, userId, ann, room, { text, id });
  const page = (q: object) => messageHistory(store, 'ann', room, historyQuery.parse(q));

  it('requires membership to read or send', async () => {
    await expect(send('hi', undefined, 'bob')).rejects.toMatchObject({ status: 403 });
    await expect(messageHistory(store, 'bob', room, historyQuery.parse({}))).rejects.toMatchObject({ status: 403 });
  });

  it('pages backwards and forwards by cursor, oldest first', async () => {
    const sent = [];
    for (const text of ['1', '2', '3', '4', '5']) sent.push(await send(text));
    const latest = await page({ limit: 2 });
    expect(latest).toMatchObject({ hasMore: true, messages: [{ text: '4' }, { text: '5' }] });
    const older = await page({ limit: 5, before: latest.messages[0].id });
    expect(older.hasMore).toBe(false);
    expect(older.messages.map((m) => m.text)).toEqual(['1', '2', '3']);
    const newer = await page({ limit: 2, after: sent[1].id });
    expect(newer).toMatchObject({ hasMore: true, messages: [{ text: '3' }, { text: '4' }] });
  });

  it('stores a retried send once', async () => {
    const id = ulid();
    const first = await send('hi', id);
    expect(first.id).toBe(id);
    expect(await send('hi', id)).toEqual(first);
    expect((await page({})).messages).toHaveLength(1);
  });

  it("refuses another member's message id", async () => {
    await chat.joinRoom(store, 'bob', room);
    const { id } = await send('hi', ulid());
    await expect(send('mine', id, 'bob')).rejects.toMatchObject({ status: 409 });
  });

  it('replaces an id from a badly set clock and echoes it back', async () => {
    const stale = ulid(Date.now() - 3_600_000);
    const message = await send('hi', stale);
    expect(message.id).not.toBe(stale);
    expect(message.clientId).toBe(stale);
  });

  it('validates text and cursors', () => {
    expect(newMessage.safeParse({ text: '  \n ' }).success).toBe(false);
    expect(newMessage.safeParse({ text: 'é'.repeat(2049) }).success).toBe(false);
    expect(newMessage.safeParse({ text: 'é'.repeat(2048) }).success).toBe(true);
    expect(historyQuery.safeParse({ before: 'x' }).success).toBe(false);
    expect(historyQuery.safeParse({ before: ulid(), after: ulid() }).success).toBe(false);
  });
});
