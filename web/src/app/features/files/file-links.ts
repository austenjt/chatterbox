import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ChatApi } from '../../core/api/chat.api';

/** Download links last an hour; one is reused until 5 minutes before it ends. */
@Injectable({ providedIn: 'root' })
export class FileLinks {
  private readonly chat = inject(ChatApi);
  private readonly links = new Map<string, Promise<{ url: string; until: number }>>();

  async get(roomId: string, id: string, mode: 'open' | 'download'): Promise<string> {
    const key = `${id}:${mode}`;
    const held = this.links.get(key);
    if (held) {
      try {
        const link = await held;
        if (link.until - Date.now() > 5 * 60_000) return link.url;
      } catch {
        // Ask again below.
      }
    }
    const next = firstValueFrom(this.chat.fileLink(roomId, id, mode)).then((l) => ({ url: l.url, until: Date.parse(l.expiresAt) }));
    this.links.set(key, next);
    next.catch(() => this.links.delete(key));
    return (await next).url;
  }

  forget(id: string) {
    this.links.delete(`${id}:open`);
    this.links.delete(`${id}:download`);
  }
}
