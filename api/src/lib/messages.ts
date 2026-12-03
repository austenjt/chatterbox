import { decodeTime, monotonicFactory } from 'ulid';
import { z } from 'zod';
import { Message, MessagePage } from '../models/chat';
import { ChatStore, findRoom } from './chat';
import { HttpError } from './http';

const MAX_BYTES = 4096;
const MAX_CLOCK_SKEW_MS = 5 * 60_000;
const nextId = monotonicFactory();

const ulid = z.string().regex(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/, 'must be a ULID');

export const newMessage = z.object({
  id: ulid.optional(),
  text: z
    .string()
    .refine((t) => t.trim().length > 0, 'is empty')
    .refine((t) => Buffer.byteLength(t) <= MAX_BYTES, 'is over 4 KB'),
});

export const historyQuery = z
  .object({ before: ulid.optional(), after: ulid.optional(), limit: z.coerce.number().int().min(1).max(100).default(50) })
  .refine((q) => !(q.before && q.after), 'use either before or after');

async function requireMember(store: ChatStore, userId: string, roomId: string) {
  await findRoom(store, roomId);
  if (!(await store.getMembership(userId, roomId))) throw new HttpError(403, 'Join the room first');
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
    if (earlier) return earlier;
  }
  // Ids order the history, so a client's id is only trusted when its clock roughly agrees.
  const usable = input.id && Math.abs(decodeTime(input.id) - now) <= MAX_CLOCK_SKEW_MS;
  const id = usable ? input.id! : nextId(now);
  const message: Message = {
    id,
    roomId,
    userId,
    author: { username: author.username, displayName: author.displayName },
    text: input.text.trimEnd(),
    createdAt: new Date(now).toISOString(),
    ...(input.id && input.id !== id ? { clientId: input.id } : {}),
  };
  if (await store.createMessage(message)) return message;
  const raced = await stored(id);
  if (raced) return raced;
  throw new HttpError(409, 'That message id is taken');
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
  return { messages: after ? page : page.reverse(), hasMore: found.length > limit };
}
