import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { ulid } from 'ulid';
import { describe, expect, it, vi } from 'vitest';
import { ChatApi, Message } from '../../core/api/chat.api';
import { SignalRService } from '../../core/realtime/signalr.service';
import { ChatStore } from './chat.store';

const me = { id: 'ann', username: 'ann', displayName: 'Ann' };
const message = (text: string, id = ulid()): Message => ({
  id, roomId: 'a~b', userId: 'bob', author: { username: 'bob', displayName: 'Bob' }, text, createdAt: new Date().toISOString(),
});
const settle = () => new Promise((resolve) => setTimeout(resolve));

function setup(initial?: Message[]) {
  const first = message('first');
  const chat = { history: vi.fn(() => of({ messages: initial ?? [first], hasMore: false })), send: vi.fn() };
  const realtime = { messageCreated$: new Subject<Message>(), messageChanged$: new Subject<Message>(), resync$: new Subject<void>() };
  TestBed.configureTestingModule({
    providers: [ChatStore, { provide: ChatApi, useValue: chat }, { provide: SignalRService, useValue: realtime }],
  });
  const store = TestBed.inject(ChatStore);
  store.open('a~b');
  return { store, chat, realtime, first };
}

describe('ChatStore', () => {
  it('shows a send at once and confirms it without duplicating the echo', async () => {
    const { store, chat, realtime } = setup();
    const response = new Subject<Message>();
    chat.send.mockReturnValue(response);
    const sending = store.send('hi', me);
    const pending = store.messages().at(-1)!;
    expect(pending.status).toBe('sending');
    const saved = { ...message('hi', pending.id), userId: 'ann' };
    realtime.messageCreated$.next(saved);
    response.next(saved);
    response.complete();
    await sending;
    expect(store.messages().map((m) => [m.text, m.status])).toEqual([['first', undefined], ['hi', undefined]]);
  });

  it('marks a failed send so it can be retried', async () => {
    const { store, chat } = setup();
    chat.send.mockReturnValue(throwError(() => new Error('offline')));
    await store.send('hi', me);
    expect(store.messages().at(-1)!.status).toBe('failed');
  });

  it('fills a gap from before the live message that followed it', async () => {
    const { store, chat, realtime, first } = setup();
    await settle();
    const missed = message('missed');
    const live = message('live');
    realtime.messageCreated$.next(live);
    chat.history.mockReturnValue(of({ messages: [first, missed, live], hasMore: false }));
    realtime.resync$.next();
    await settle();
    const cursor = (chat.history.mock.calls.at(-1) as unknown as [string, { after: string }])[1].after;
    expect(cursor < first.id).toBe(true);
    expect(store.messages()).toHaveLength(3);
  });

  it('ignores messages from other rooms', async () => {
    const { store, realtime } = setup();
    await settle();
    realtime.messageCreated$.next({ ...message('elsewhere'), roomId: 'a~c' });
    expect(store.messages()).toHaveLength(1);
  });
});

describe('ChatStore opened on an empty room', () => {
  it('pages through everything missed, leaving no hole', async () => {
    const { store, chat, realtime } = setup([]);
    await settle();
    const live = message('seen live');
    realtime.messageCreated$.next(live);
    const missed = [message('missed 1'), message('missed 2')];
    chat.history
      .mockReturnValueOnce(of({ messages: [live, missed[0]], hasMore: true }))
      .mockReturnValueOnce(of({ messages: [missed[1]], hasMore: false }));
    realtime.resync$.next();
    await settle();
    const calls = chat.history.mock.calls as unknown as [string, { after?: string }][];
    expect(calls[1][1].after).toBeDefined();
    expect(store.messages()).toHaveLength(3);
  });
});

describe('ChatStore edits', () => {
  it('applies changes to loaded messages only, and never lets an older copy win', async () => {
    const { store, realtime, first } = setup();
    await settle();
    realtime.messageChanged$.next({ ...first, text: 'edited', editedAt: '2026-01-02' });
    realtime.messageChanged$.next(message('never loaded'));
    realtime.messageCreated$.next(first);
    expect(store.messages().map((m) => m.text)).toEqual(['edited']);
  });
});

describe('ChatStore after a disconnect', () => {
  it.each([5, 49, 60])('re-reads up to 50 loaded messages when %i are loaded', async (count) => {
    const start = Date.now() - 3_600_000;
    const loaded = Array.from({ length: count }, (_, i) => message(`m${i}`, ulid(start + i * 30_000)));
    const { chat, realtime } = setup(loaded);
    await settle();
    realtime.resync$.next();
    await settle();
    const { after } = (chat.history.mock.calls.at(-1) as unknown as [string, { after: string }])[1];
    expect(loaded.filter((m) => m.id > after)).toHaveLength(Math.min(count, 50));
  });
});
