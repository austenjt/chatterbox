import { createHash } from 'node:crypto';
import { ChatStore, requireMember } from './chat';
import { db } from './cosmos';
import { HttpError } from './http';
import { Preview, unfurl } from './unfurl';

const MAX_LINKS = 3;
const DAY = 86_400;

export interface PreviewCache {
  get(id: string): Promise<{ preview: Preview | null } | undefined>;
  put(id: string, preview: Preview | null, ttlSeconds: number): Promise<void>;
}

export const cosmosPreviewCache: PreviewCache = {
  async get(id) {
    const { resource } = await db().container('previews').item(id, id).read<{ preview: Preview | null }>();
    return resource;
  },
  async put(id, preview, ttl) {
    await db().container('previews').items.upsert({ id, preview, ttl });
  },
};

/** Web addresses written in a message, ignoring code. Mirrors the web app's rule. */
export function linksIn(text: string): string[] {
  const prose = text.replace(/```[\s\S]*?(```|$)/g, ' ').replace(/`[^`\n]*`/g, ' ');
  const found = [...prose.matchAll(/https?:\/\/[^\s<>()"'\]]+/g)].map((m) => m[0].replace(/[.,;:!?*_~]+$/, ''));
  return [...new Set(found)].filter((l) => l.length <= 2000);
}

/**
 * Previews for the links of one stored message. Callers name a message, never an address,
 * so the server only fetches what a member has actually posted in a room the caller is in.
 */
export async function messagePreviews(
  store: ChatStore,
  userId: string,
  roomId: string,
  messageId: string,
  cache: PreviewCache = cosmosPreviewCache,
  fetchPreview: (link: string) => Promise<Preview | null> = unfurl,
): Promise<Preview[]> {
  await requireMember(store, userId, roomId);
  const message = /^[0-9A-Z]{26}$/.test(messageId) ? await store.getMessage(roomId, messageId) : undefined;
  if (!message) throw new HttpError(404, 'Message not found');
  const previews = await Promise.all(
    linksIn(message.text)
      .slice(0, MAX_LINKS)
      .map(async (link) => {
        const id = createHash('sha256').update(link).digest('hex');
        const cached = await cache.get(id);
        if (cached) return cached.preview;
        const preview = await fetchPreview(link);
        // Failures are remembered too, but not for long.
        await cache.put(id, preview, preview ? 7 * DAY : DAY / 24);
        return preview;
      }),
  );
  return previews.filter((p): p is Preview => !!p);
}
