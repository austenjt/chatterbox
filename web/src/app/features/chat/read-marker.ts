import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, effect, inject, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ChatApi } from '../../core/api/chat.api';
import { RoomsStore } from '../../core/api/rooms.store';
import { ChatStore } from './chat.store';

const DELAY_MS = 500;

/** Marks the open room read while its newest message is actually in front of the reader. */
@Injectable()
export class ReadMarker {
  constructor() {
    const chat = inject(ChatApi);
    const rooms = inject(RoomsStore);
    const messages = inject(ChatStore);
    const document = inject(DOCUMENT);

    const visible = signal(document.visibilityState === 'visible');
    const watch = () => visible.set(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', watch);
    inject(DestroyRef).onDestroy(() => document.removeEventListener('visibilitychange', watch));

    let posted = '';
    effect((onCleanup) => {
      const newest = messages.newest();
      if (!newest || !visible() || !messages.following()) return;
      const room = rooms.find(newest.roomId);
      if (!room) return;
      const behind = newest.id > (room.lastReadMessageId ?? '');
      if (!behind && !room.unreadCount && !room.mentionCount) return;
      // Asking twice about the same situation would change nothing, and could loop.
      const key = `${room.id}|${newest.id}|${room.unreadCount}|${room.mentionCount}`;
      if (key === posted) return;
      const timer = setTimeout(async () => {
        posted = key;
        try {
          const state = await firstValueFrom(chat.markRead(room.id, newest.id));
          untracked(() => rooms.apply(state));
        } catch (err) {
          posted = '';
          console.warn(err);
        }
      }, DELAY_MS);
      onCleanup(() => clearTimeout(timer));
    });
  }
}
