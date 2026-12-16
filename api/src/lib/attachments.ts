import { monotonicFactory } from 'ulid';
import { z } from 'zod';
import { Attachment, AttachmentInfo, Message, RemovedReason } from '../models/chat';
import { ChatStore, findRoom, requireMember } from './chat';
import { disposition, fileType, opensInBrowser } from './file-types';
import { FileStore } from './files';
import { HttpError } from './http';
import { publicMessage } from './messages';
import { requireAuthority } from './roles';

const MB = 1024 * 1024;
const HOUR = 3_600_000;
export const MAX_FILE_BYTES = 10 * MB;
/** Room and site limits can be changed with app settings, without a release. */
export const roomQuota = () => Number(process.env.ROOM_ATTACHMENT_QUOTA_MB ?? 200) * MB;
export const siteCap = () => Number(process.env.SITE_ATTACHMENT_CAP_MB ?? 5120) * MB;
export const LIFETIMES = { '1h': HOUR, '1d': 24 * HOUR, '7d': 7 * 24 * HOUR, '30d': 30 * 24 * HOUR } as const;
/** How long a download link works. */
export const LINK_MINUTES = 60;
/** A file uploaded but never sent is swept after this long. */
export const ABANDONED_MS = 15 * 60_000;

const nextId = monotonicFactory();

export const uploadQuery = z.object({
  name: z.string().trim().min(1).max(200),
  lifetime: z.enum(Object.keys(LIFETIMES) as [keyof typeof LIFETIMES]).default('7d'),
});

export const blobPath = (a: Pick<Attachment, 'roomId' | 'id'>) => `${a.roomId}/${a.id}`;
export const roomPrefix = (roomId: string) => `${roomId}/`;

export const info = ({ id, name, size, contentType, expiresAt }: Attachment): AttachmentInfo => ({ id, name, size, contentType, expiresAt });

const megabytes = (bytes: number) => `${(bytes / MB).toFixed(bytes < 10 * MB ? 1 : 0)} MB`;

/** The last part of a path, without control characters, at most 120 characters with its extension kept. */
export function cleanName(raw: string) {
  const base = raw.split(/[\\/]/).pop()!.replace(/[\x00-\x1f\x7f]/g, '').replace(/\s+/g, ' ').trim();
  if (base.length <= 120) return base || 'file';
  const ext = /\.[^.]{1,5}$/.exec(base)?.[0] ?? '';
  return base.slice(0, 120 - ext.length) + ext;
}

/** Stores one file for a room, counting it against the room's space. It joins the chat when a message names it. */
export async function upload(
  store: ChatStore,
  files: FileStore,
  userId: string,
  author: Message['author'],
  roomId: string,
  input: z.output<typeof uploadQuery>,
  data: Uint8Array,
  now = Date.now(),
): Promise<Attachment> {
  await requireMember(store, userId, roomId);
  const room = await findRoom(store, roomId);
  if (room.attachmentsAllowed === false) throw new HttpError(403, 'This room does not allow attachments');
  if (!data.length) throw new HttpError(400, 'That file is empty');
  if (data.length > MAX_FILE_BYTES) throw new HttpError(413, 'Files are limited to 10 MB');
  const name = cleanName(input.name);
  const type = fileType(name, data);
  if (!type) {
    throw new HttpError(415, 'That kind of file cannot be attached. Images, PDF, text, Office documents, MP3 and M4A audio, and ZIP files can.');
  }
  if ((await store.totalAttachmentBytes()) + data.length > siteCap()) {
    throw new HttpError(507, 'ChatterBox is out of space for attachments right now. Please try again later.');
  }
  const attachment: Attachment = {
    id: nextId(now),
    roomId,
    kind: 'file',
    userId,
    author: { username: author.username, displayName: author.displayName },
    name,
    size: data.length,
    contentType: type.contentType,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + LIFETIMES[input.lifetime]).toISOString(),
  };
  const quota = roomQuota();
  if (!(await store.reserveAttachment(attachment, quota))) {
    const used = await store.attachmentUsage(roomId);
    throw new HttpError(409, `Not enough space left in this room: ${megabytes(used)} of ${megabytes(quota)} is used.`);
  }
  try {
    await files.put(blobPath(attachment), data, type.contentType, disposition(name, type.inline));
  } catch (err) {
    await store.releaseAttachment(attachment);
    throw err;
  }
  const { _etag, ...stored } = attachment;
  return stored;
}

export const linkQuery = z.object({ mode: z.enum(['open', 'download']).default('download') });

/** A short-lived link for a member: to save the file, or to view it in the browser where that is safe. */
export async function link(
  store: ChatStore,
  files: FileStore,
  userId: string,
  roomId: string,
  id: string,
  { mode }: z.output<typeof linkQuery> = { mode: 'download' },
  now = Date.now(),
) {
  await requireMember(store, userId, roomId);
  const attachment = await store.getAttachment(roomId, id);
  if (!attachment || attachment.expiresAt <= new Date(now).toISOString()) throw new HttpError(404, 'That file was removed');
  const inline = mode === 'open' && opensInBrowser(attachment.contentType);
  return {
    url: await files.link(blobPath(attachment), LINK_MINUTES, disposition(attachment.name, inline)),
    expiresAt: new Date(now + LINK_MINUTES * 60_000).toISOString(),
  };
}

/** The room's files that are in the chat, and how much space they take. */
export async function roomFiles(store: ChatStore, userId: string, roomId: string) {
  await requireMember(store, userId, roomId);
  const [found, used] = await Promise.all([store.listAttachments(roomId), store.attachmentUsage(roomId)]);
  const files = found
    .filter((a) => a.messageId)
    .sort((a, b) => a.expiresAt.localeCompare(b.expiresAt))
    .map((a) => ({ ...info(a), userId: a.userId, author: a.author, messageId: a.messageId, createdAt: a.createdAt }));
  return { used, quota: roomQuota(), maxFileBytes: MAX_FILE_BYTES, files };
}

/** Shows a message's file as removed. Resolves the message if this changed it. */
async function markRemoved(store: ChatStore, roomId: string, messageId: string, id: string, reason: RemovedReason, now: number) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const message = await store.getMessage(roomId, messageId);
    if (!message?.attachment || message.attachment.id !== id || message.attachment.removedAt) return undefined;
    const changed = { ...message, attachment: { ...message.attachment, removedAt: new Date(now).toISOString(), removedReason: reason } };
    if (await store.replaceMessage(changed)) return publicMessage(changed);
  }
  throw new HttpError(409, 'The message changed, try again');
}

/**
 * Removes a file for good and gives its space back. Each step can be repeated, so a removal that stopped
 * halfway is finished by the next sweep: the record, and with it the counted space, goes last.
 */
export async function discard(store: ChatStore, files: FileStore, attachment: Attachment, reason: RemovedReason, now = Date.now()) {
  const message = attachment.messageId
    ? await markRemoved(store, attachment.roomId, attachment.messageId, attachment.id, reason, now)
    : undefined;
  await files.delete(blobPath(attachment));
  await store.releaseAttachment(attachment);
  return message;
}

/** The sender, or the room's owner or moderators, remove a file before it expires. */
export async function removeEarly(store: ChatStore, files: FileStore, userId: string, roomId: string, id: string, now = Date.now()) {
  const caller = await requireMember(store, userId, roomId);
  const attachment = await store.getAttachment(roomId, id);
  if (!attachment) throw new HttpError(404, 'That file was already removed');
  if (attachment.userId !== userId) await requireAuthority(store, caller, attachment.userId);
  return discard(store, files, attachment, attachment.userId === userId ? 'sender' : 'moderator', now);
}

/** After a message was deleted: its file goes too. */
export async function discardWith(store: ChatStore, files: FileStore, message: Message, now = Date.now()) {
  if (!message.attachment) return;
  const attachment = await store.getAttachment(message.roomId, message.attachment.id);
  if (attachment) await discard(store, files, attachment, message.attachment.removedReason ?? 'sender', now);
}

/** Removes expired files and files never sent. Resolves the messages that changed, so rooms can be told. */
export async function sweepAttachments(store: ChatStore, files: FileStore, now = Date.now(), onError: (id: string, err: unknown) => void = () => {}) {
  const changed: Message[] = [];
  const failed = new Set<string>();
  for (let round = 0; round < 20; round++) {
    const due = (await store.listDueAttachments(new Date(now).toISOString(), new Date(now - ABANDONED_MS).toISOString())).filter(
      (a) => !failed.has(a.id),
    );
    if (!due.length) break;
    for (const attachment of due) {
      try {
        const message = await discard(store, files, attachment, 'expired', now);
        if (message) changed.push(message);
      } catch (err) {
        // One file failing must not hold up the rest. The next sweep tries it again.
        failed.add(attachment.id);
        onError(attachment.id, err);
      }
    }
  }
  return changed;
}
