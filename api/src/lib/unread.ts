import { decodeTime } from 'ulid';
import { z } from 'zod';
import { Membership, ReadState } from '../models/chat';
import { ChatStore, cursorAt, requireMember } from './chat';
import { HttpError } from './http';

export const readRequest = z.object({ messageId: z.string().regex(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/, 'must be a ULID') });

/**
 * Recounts one membership from the messages themselves, so replaying the change feed
 * (or two hosts processing it) can never double count.
 */
async function recount(store: ChatStore, userId: string, roomId: string, readUpTo?: string) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const membership: Membership | undefined = await store.getMembership(userId, roomId);
    if (!membership) return undefined;
    const known = membership.lastReadMessageId ?? cursorAt(Date.parse(membership.joinedAt));
    const lastReadMessageId = readUpTo && readUpTo > known ? readUpTo : known;
    const { unread, mentions } = await store.countMessages(roomId, userId, lastReadMessageId);
    const state: ReadState = { roomId, unreadCount: unread, mentionCount: mentions, lastReadMessageId };
    const changed =
      unread !== (membership.unreadCount ?? 0) ||
      mentions !== (membership.mentionCount ?? 0) ||
      lastReadMessageId !== membership.lastReadMessageId;
    if (!changed || (await store.replaceMembership({ ...membership, ...state, id: membership.id }))) {
      return { state, changed };
    }
  }
  throw new Error(`Unread state of ${roomId} kept changing`);
}

export async function markRead(store: ChatStore, userId: string, roomId: string, messageId: string, now = Date.now()) {
  await requireMember(store, userId, roomId);
  // A cursor from the future would silently swallow messages that have not been sent yet.
  if (decodeTime(messageId) > now + 5 * 60_000) throw new HttpError(400, 'messageId is in the future');
  const result = await recount(store, userId, roomId, messageId);
  if (!result) throw new HttpError(403, 'Join the room first');
  return result.state;
}

/** After messages changed in these rooms: the members whose counts moved. */
export async function refreshRooms(store: ChatStore, roomIds: Iterable<string>) {
  const updates: { userId: string; state: ReadState }[] = [];
  for (const roomId of new Set(roomIds)) {
    for (const { userId } of await store.listRoomMemberships(roomId)) {
      const result = await recount(store, userId, roomId);
      if (result?.changed) updates.push({ userId, state: result.state });
    }
  }
  return updates;
}
