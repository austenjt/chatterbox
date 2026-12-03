import { Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import { decodeTime, encodeTime, ulid } from 'ulid';
import { ChatApi, Me, Message, errorText } from '../../core/api/chat.api';
import { SignalRService } from '../../core/realtime/signalr.service';

export type ChatMessage = Message & { status?: 'sending' | 'failed' };

/** Gap-fill reaches back this far, in case two servers stored messages slightly out of id order. */
const OVERLAP_MS = 10_000;
const MAX_GAP_PAGES = 5;
/** Sorts before every message: the cursor for a room that was empty when read. */
const START = '0'.repeat(26);

/** Messages of the open room: history, live events and optimistic sends. */
@Injectable()
export class ChatStore {
  private readonly chat = inject(ChatApi);

  private readonly byId = signal<ReadonlyMap<string, ChatMessage>>(new Map());
  /** Oldest first, with unconfirmed sends at the end. */
  readonly messages = computed(() =>
    [...this.byId().values()].sort(
      (a, b) => Number(!!a.status) - Number(!!b.status) || (a.id < b.id ? -1 : 1),
    ),
  );
  readonly loading = signal(false);
  readonly hasOlder = signal(false);
  readonly error = signal<string | null>(null);

  private roomId: string | null = null;
  /** Bumped on every room change, so late responses for the previous room are dropped. */
  private generation = 0;
  /** Newest id fetched from history. Live events never move it, so they cannot hide a gap. */
  private syncedId = START;
  private loaded = false;
  private syncing = false;
  private syncAgain = false;

  constructor() {
    const realtime = inject(SignalRService);
    realtime.messageCreated$.pipe(takeUntilDestroyed()).subscribe((m) => {
      if (m.roomId === this.roomId) this.merge([m]);
    });
    realtime.resync$.pipe(takeUntilDestroyed()).subscribe(() => void this.sync());
  }

  open(roomId: string | null) {
    if (roomId === this.roomId) return;
    this.roomId = roomId;
    this.generation++;
    this.byId.set(new Map());
    this.syncedId = START;
    this.loaded = this.syncing = this.syncAgain = false;
    this.loading.set(false);
    this.hasOlder.set(false);
    this.error.set(null);
    if (roomId) void this.loadLatest();
  }

  async loadLatest() {
    await this.load({}, (page) => {
      this.merge(page.messages);
      this.hasOlder.set(page.hasMore);
      this.syncedId = page.messages.at(-1)?.id ?? START;
      this.loaded = true;
    });
  }

  async loadOlder() {
    const oldest = this.messages().find((m) => !m.status);
    if (!oldest || !this.hasOlder() || this.loading()) return;
    await this.load({ before: oldest.id }, (page) => {
      this.merge(page.messages);
      this.hasOlder.set(page.hasMore);
    });
  }

  /** Fetches what arrived since the last history read. */
  async sync(): Promise<void> {
    if (!this.roomId) return;
    if (this.syncing) {
      this.syncAgain = true;
      return;
    }
    if (!this.loaded) return this.loading() ? undefined : this.loadLatest();
    const generation = this.generation;
    this.syncing = true;
    try {
      let after = encodeTime(Math.max(0, decodeTime(this.syncedId) - OVERLAP_MS), 10) + '0'.repeat(16);
      for (let pages = 0; ; pages++) {
        const page = await firstValueFrom(this.chat.history(this.roomId, { after }));
        if (generation !== this.generation) return;
        this.merge(page.messages);
        after = page.messages.at(-1)?.id ?? after;
        if (!page.hasMore) break;
        if (pages + 1 === MAX_GAP_PAGES) {
          // Too far behind to page through: start again from the newest messages.
          this.byId.update((map) => new Map([...map].filter(([, m]) => m.status)));
          await this.loadLatest();
          return;
        }
      }
      this.syncedId = this.messages().filter((m) => !m.status && m.id <= after).at(-1)?.id ?? this.syncedId;
      this.error.set(null);
    } catch (err) {
      if (generation === this.generation) this.error.set(errorText(err));
    } finally {
      if (generation === this.generation) {
        this.syncing = false;
        if (this.syncAgain) {
          this.syncAgain = false;
          void this.sync();
        }
      }
    }
  }

  send(text: string, me: Me) {
    if (!this.roomId) return;
    const message: ChatMessage = {
      id: ulid(),
      roomId: this.roomId,
      userId: me.id,
      author: { username: me.username, displayName: me.displayName },
      text,
      createdAt: new Date().toISOString(),
      status: 'sending',
    };
    this.put(message);
    return this.deliver(message);
  }

  retry(message: ChatMessage) {
    const again: ChatMessage = { ...message, status: 'sending' };
    this.put(again);
    return this.deliver(again);
  }

  private async deliver(message: ChatMessage) {
    const generation = this.generation;
    try {
      const saved = await firstValueFrom(this.chat.send(message.roomId, { id: message.id, text: message.text }));
      if (generation === this.generation) this.merge([saved]);
    } catch {
      // The live echo may have confirmed it even though the response was lost.
      if (generation === this.generation && this.byId().get(message.id)?.status) {
        this.put({ ...message, status: 'failed' });
      }
    }
  }

  private async load(cursor: { before?: string }, apply: (page: { messages: Message[]; hasMore: boolean }) => void) {
    const generation = this.generation;
    this.loading.set(true);
    this.error.set(null);
    try {
      const page = await firstValueFrom(this.chat.history(this.roomId!, cursor));
      if (generation === this.generation) apply(page);
    } catch (err) {
      if (generation === this.generation) this.error.set(errorText(err));
    } finally {
      if (generation === this.generation) this.loading.set(false);
    }
  }

  private put(message: ChatMessage) {
    this.byId.update((map) => new Map(map).set(message.id, message));
  }

  /** Adds confirmed messages, replacing the pending copies they confirm. */
  private merge(messages: Message[]) {
    this.byId.update((map) => {
      const next = new Map(map);
      for (const m of messages) {
        if (m.clientId) next.delete(m.clientId);
        next.set(m.id, m);
      }
      return next;
    });
  }
}
