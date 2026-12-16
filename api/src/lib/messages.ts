import { decodeTime, monotonicFactory } from 'ulid';
import { z } from 'zod';
import { Membership, Message, MessagePage } from '../models/chat';
import { ChatStore, findRoom, requireMember } from './chat';
import { HttpError } from './http';
import { resolveMentions } from './mentions';
import { requireAuthority } from './roles';

const MAX_BYTES = 4096;
const MAX_CLOCK_SKEW_MS = 5 * 60_000;
const nextId = monotonicFactory();

const ulid = z.string().regex(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/, 'must be a ULID');

export const historyQuery = z
  .object({ before: ulid.optional(), after: ulid.optional(), limit: z.coerce.number().int().min(1).max(100).default(50) })
  .refine((q) => !(q.before && q.after), 'use either before or after');

const anyText = z.string().refine((t) => Buffer.byteLength(t) <= MAX_BYTES, 'is over 4 KB');
const text = anyText.refine((t) => t.trim().length > 0, 'is empty');

/** Text may be left out when the message carries a file. */
export const newMessage = z
  .object({ id: ulid.optional(), text: anyText.default(''), attachmentId: ulid.optional() })
  .refine((m) => m.attachmentId || m.text.trim().length > 0, { message: 'is empty', path: ['text'] });
export const editedMessage = z.object({ text });

/** A message as clients see it, without database bookkeeping. */
export function publicMessage(m: Message): Message {
  const { id, roomId, userId, author, createdAt, mentions, editedAt, deletedAt, clientId, attachment } = m;
  return { id, roomId, userId, author, text: m.text, createdAt, mentions, editedAt, deletedAt, clientId, attachment };
}

/** Stores a message. Sending the same client id again returns the stored message. */
export async function sendMessage(
  store: ChatStore,
  userId: string,
  author: Message['author'],
  roomId: string,
  input: z.output<typeof newMessage>,
  now = Date.now(),
): Promise<Message> {
  await requireMember(store, userId, roomId);
  const stored = async (id: string) => {
    const found = await store.getMessage(roomId, id);
    if (found && found.userId !== userId) throw new HttpError(409, 'That message id is taken');
    return found;
  };
  if (input.id) {
    const earlier = await stored(input.id);
    if (earlier) return publicMessage(earlier);
  }
  // Ids order the history, so a client's id is only trusted when its clock roughly agrees.
  const usable = input.id && Math.abs(decodeTime(input.id) - now) <= MAX_CLOCK_SKEW_MS;
  const id = usable ? input.id! : nextId(now);
  const attachment = input.attachmentId ? await claimAttachment(store, userId, roomId, input.attachmentId, id, now) : undefined;
  const message: Message = {
    id,
    roomId,
    userId,
    author: { username: author.username, displayName: author.displayName },
    text: input.text.trimEnd(),
    mentions: await resolveMentions(store, roomId, userId, input.text),
    createdAt: new Date(now).toISOString(),
    ...(input.id && input.id !== id ? { clientId: input.id } : {}),
    ...(attachment ? { attachment } : {}),
  };
  if (await store.createMessage(message)) {
    // The room may have closed, and been emptied, while this was being written.
    try {
      await findRoom(store, roomId);
    } catch (err) {
      if (err instanceof HttpError && err.status === 404) await store.removeMessage(roomId, id);
      throw err;
    }
    return message;
  }
  const raced = await stored(id);
  if (raced) return publicMessage(raced);
  throw new HttpError(409, 'That message id is taken');
}

/** Ties an uploaded file to the message about to be stored. A file belongs to one message only. */
async function claimAttachment(store: ChatStore, userId: string, roomId: string, attachmentId: string, messageId: string, now: number) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const a = await store.getAttachment(roomId, attachmentId);
    if (!a || a.userId !== userId) throw new HttpError(404, 'That file is not available. Attach it again');
    if (a.expiresAt <= new Date(now).toISOString()) throw new HttpError(410, 'That file has expired. Attach it again');
    if (a.messageId && a.messageId !== messageId) throw new HttpError(409, 'That file was already sent');
    if (a.messageId || (await store.replaceAttachment({ ...a, messageId }))) {
      const { id, name, size, contentType, expiresAt } = a;
      return { id, name, size, contentType, expiresAt };
    }
  }
  throw new HttpError(409, 'The file changed, try again');
}

export async function messageHistory(
  store: ChatStore,
  userId: string,
  roomId: string,
  { before, after, limit }: z.output<typeof historyQuery>,
): Promise<MessagePage> {
  await requireMember(store, userId, roomId);
  const found = await store.listMessages(roomId, { before, after, limit: limit + 1 });
  const page = found.slice(0, limit);
  return { messages: (after ? page : page.reverse()).map(publicMessage), hasMore: found.length > limit };
}

/** Applies a change to a message the caller is allowed to touch, retrying if someone else wrote it meanwhile. */
async function changeMessage(
  store: ChatStore,
  userId: string,
  roomId: string,
  id: string,
  allow: (m: Message, caller: Membership) => Promise<void>,
  change: (m: Message) => Promise<Message | undefined>,
): Promise<Message> {
  const caller = await requireMember(store, userId, roomId);
  for (let attempt = 0; attempt < 3; attempt++) {
    const message = ulid.safeParse(id).success ? await store.getMessage(roomId, id) : undefined;
    if (!message) throw new HttpError(404, 'Message not found');
    await allow(message, caller);
    const changed = await change(message);
    if (!changed) return publicMessage(message);
    if (await store.replaceMessage(changed)) return publicMessage(changed);
  }
  throw new HttpError(409, 'The message changed, try again');
}

export function editMessage(store: ChatStore, userId: string, roomId: string, id: string, input: { text: string }, now = Date.now()) {
  const own = async (m: Message) => {
    if (m.userId !== userId) throw new HttpError(403, 'You can only edit your own messages');
  };
  return changeMessage(store, userId, roomId, id, own, async (m) => {
    if (m.deletedAt) throw new HttpError(409, 'That message was deleted');
    const next = input.text.trimEnd();
    if (next === m.text) return undefined;
    return { ...m, text: next, mentions: await resolveMentions(store, roomId, userId, next), editedAt: new Date(now).toISOString() };
  });
}

/**
 * Soft delete: the row stays so history and cursors are unaffected, but its content goes.
 * Authors delete their own; owners and moderators can delete other people's.
 */
export async function deleteMessage(store: ChatStore, userId: string, roomId: string, id: string, now = Date.now()) {
  const allowed = async (m: Message, caller: Membership) => {
    if (m.userId !== userId) await requireAuthority(store, caller, m.userId);
  };
  const at = new Date(now).toISOString();
  const deleted = await changeMessage(store, userId, roomId, id, allowed, async (m) =>
    m.deletedAt
      ? undefined
      : {
          ...m,
          text: '',
          mentions: [],
          deletedAt: at,
          ...(m.attachment && !m.attachment.removedAt
            ? { attachment: { ...m.attachment, removedAt: at, removedReason: m.userId === userId ? ('sender' as const) : ('moderator' as const) } }
            : {}),
        },
  );
  for (const report of await store.listReports(roomId)) {
    if (report.messageId === id) await store.deleteReport(roomId, report.id);
  }
  return deleted;
}
