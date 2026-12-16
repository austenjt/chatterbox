import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ChatApi } from '../../core/api/chat.api';

/** Download links last an hour; one is reused until 5 minutes before it ends. */
@Injectable({ providedIn: 'root' })
export class FileLinks {
  private readonly chat = inject(ChatApi);
  private readonly links = new Map<string, Promise<{ url: string; until: number }>>();

  async get(roomId: string, id: string): Promise<string> {
    const held = this.links.get(id);
    if (held) {
      try {
        const link = await held;
        if (link.until - Date.now() > 5 * 60_000) return link.url;
      } catch {
        // Ask again below.
      }
    }
    const next = firstValueFrom(this.chat.fileLink(roomId, id)).then((l) => ({ url: l.url, until: Date.parse(l.expiresAt) }));
    this.links.set(id, next);
    next.catch(() => this.links.delete(id));
    return (await next).url;
  }

  forget(id: string) {
    this.links.delete(id);
  }
}
