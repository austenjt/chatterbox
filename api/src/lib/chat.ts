import { encodeTime } from 'ulid';
import { z } from 'zod';
import { Attachment, Ban, Community, Member, Membership, Message, Report, Room, RoomDetails } from '../models/chat';
import { User } from '../models/user';
import { HttpError } from './http';

export interface ChatStore {
  getCommunity(id: string): Promise<Community | undefined>;
  listCommunities(): Promise<Community[]>;
  /** Resolves false when the id is already taken. */
  createCommunity(c: Community): Promise<boolean>;
  deleteCommunity(id: string): Promise<void>;
  getRoom(communityId: string, roomId: string): Promise<Room | undefined>;
  /** Public rooms only. */
  searchRooms(q: string, communityId?: string): Promise<Room[]>;
  /** Every room of a community, public or not. */
  listRooms(communityId: string): Promise<Room[]>;
  createRoom(r: Room): Promise<boolean>;
  updateRoom(room: Room, changes: Partial<Pick<Room, 'topic' | 'isPublic' | 'acceptsMembers' | 'maxMembers' | 'attachmentsAllowed'>>): Promise<void>;
  addMemberCount(room: Room, delta: number): Promise<void>;
  /** Counts one more member, in one step with checking that the room takes one. Resolves false if it does not. */
  takeSeat(room: Room): Promise<boolean>;
  markRoomClosed(room: Room): Promise<void>;
  /** Deletes everything kept for a room except the room itself, and resolves who was in it. */
  purgeRoom(roomId: string): Promise<string[]>;
  deleteRoom(room: Room): Promise<void>;
  /** Rooms marked closed that are still stored, in any community. */
  listClosedRooms(): Promise<Room[]>;
  getMembership(userId: string, roomId: string): Promise<Membership | undefined>;
  listMemberships(userId: string): Promise<Membership[]>;
  listRoomMemberships(roomId: string): Promise<Membership[]>;
  createMembership(m: Membership): Promise<boolean>;
  deleteMembership(userId: string, roomId: string): Promise<boolean>;
  getUsers(ids: string[]): Promise<User[]>;
  getMessage(roomId: string, id: string): Promise<Message | undefined>;
  createMessage(m: Message): Promise<boolean>;
  /** Removes the row altogether. Removing what is already gone is fine. */
  removeMessage(roomId: string, id: string): Promise<void>;
  /** With `after`: ids above it, ascending. Otherwise newest first, below `before` when given. */
  listMessages(roomId: string, q: { before?: string; after?: string; limit: number }): Promise<Message[]>;
  /** Resolves false when the message changed since it was read. */
  replaceMessage(m: Message): Promise<boolean>;
  /** Messages by others above `after`, and how many of those mention the user; each capped at 100. */
  countMessages(roomId: string, userId: string, after: string): Promise<{ unread: number; mentions: number }>;
  /** Resolves false when the membership changed or vanished since it was read. */
  replaceMembership(m: Membership): Promise<boolean>;
  getBan(roomId: string, userId: string): Promise<Ban | undefined>;
  listBans(roomId: string): Promise<Ban[]>;
  saveBan(b: Ban): Promise<void>;
  deleteBan(roomId: string, userId: string): Promise<void>;
  listReports(roomId: string): Promise<Report[]>;
  /** Replaces an earlier report with the same id. */
  saveReport(r: Report): Promise<void>;
  deleteReport(roomId: string, id: string): Promise<void>;
  getAttachment(roomId: string, id: string): Promise<Attachment | undefined>;
  /** Stores the record and counts its size, in one step, only if the room stays within `quotaBytes`. Resolves false if not. */
  reserveAttachment(a: Attachment, quotaBytes: number): Promise<boolean>;
  /** Deletes the record and gives its space back, in one step. Resolves false if it was already gone. */
  releaseAttachment(a: Attachment): Promise<boolean>;
  /** Resolves false when the record changed or vanished since it was read. */
  replaceAttachment(a: Attachment): Promise<boolean>;
  listAttachments(roomId: string): Promise<Attachment[]>;
  /** Bytes counted against a room. */
  attachmentUsage(roomId: string): Promise<number>;
  /** Bytes counted against every room together. */
  totalAttachmentBytes(): Promise<number>;
  /** In any room: files past their expiry, and files never sent that were uploaded before `abandonedBefore`. */
  listDueAttachments(now: string, abandonedBefore: string): Promise<Attachment[]>;
}

/** The cursor just below every message sent from this moment on. */
export const cursorAt = (ms: number) => encodeTime(ms, 10) + '0'.repeat(16);

const RESERVED = ['home', 'explore', 'auth-callback', 'api', 'assets'];
const slug = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9-]{1,39}$/, 'use 2-40 letters, digits or hyphens');
const name = z.string().trim().min(2).max(50);

export const newCommunity = z.object({ slug: slug.refine((s) => !RESERVED.includes(s), 'is reserved'), name });
const topic = z.string().trim().max(200);

export const newRoom = z.object({ communityId: slug, slug, name, topic: topic.default('') });
export const roomChange = z
  .object({
    topic: topic.optional(),
    isPublic: z.boolean().optional(),
    acceptsMembers: z.boolean().optional(),
    maxMembers: z.number().int().min(1).max(10_000).nullable().optional(),
    attachmentsAllowed: z.boolean().optional(),
  })
  .refine((c) => Object.values(c).some((v) => v !== undefined), 'nothing to change');

export async function createCommunity(store: ChatStore, userId: string, input: z.output<typeof newCommunity>) {
  const community: Community = { id: input.slug, name: input.name, ownerId: userId, createdAt: new Date().toISOString() };
  if (!(await store.createCommunity(community))) throw new HttpError(409, 'That community address is taken');
  return community;
}

/** For a community left without rooms; otherwise it goes with its last room. */
export async function deleteCommunity(store: ChatStore, userId: string, communityId: string) {
  const community = await store.getCommunity(communityId);
  if (!community) throw new HttpError(404, 'Community not found');
  if (community.ownerId !== userId) throw new HttpError(403, 'Only the community owner can delete it');
  if ((await store.listRooms(communityId)).length) throw new HttpError(409, 'That community still has rooms');
  await store.deleteCommunity(communityId);
}

export const roomSearch = z.object({ q: z.string().max(50).default(''), communityId: slug.optional() });

export async function findRoom(store: ChatStore, roomId: string): Promise<Room> {
  const match = /^([a-z0-9-]{1,40})~[a-z0-9-]{1,40}$/.exec(roomId);
  const room = match ? await store.getRoom(match[1], roomId) : undefined;
  if (!room || room.closed) throw new HttpError(404, 'Room not found');
  return room;
}

/** Why a person who is not in the room cannot join it now, if they cannot. */
function refusal(room: Room) {
  if (room.acceptsMembers === false) return 'This room is not accepting new members';
  if (room.maxMembers && room.memberCount >= room.maxMembers) return `This room is full: it is limited to ${room.maxMembers} ${room.maxMembers === 1 ? 'member' : 'members'}`;
  return undefined;
}

export async function joinRoom(store: ChatStore, userId: string, roomId: string) {
  const room = await findRoom(store, roomId);
  if (await store.getBan(roomId, userId)) throw new HttpError(403, 'You were removed from this room');
  // The limits are for newcomers.
  if (await store.getMembership(userId, roomId)) return;
  // Whoever created the room owns it.
  const role: Membership['role'] = room.createdBy === userId ? 'owner' : 'member';
  if (role === 'owner') await store.addMemberCount(room, 1);
  else if (!(await store.takeSeat(room))) {
    throw new HttpError(403, refusal(await findRoom(store, roomId)) ?? 'This room is not accepting new members');
  }
  const now = Date.now();
  const added = await store.createMembership({
    id: roomId,
    roomId,
    userId,
    role,
    joinedAt: new Date(now).toISOString(),
    lastReadMessageId: cursorAt(now),
  });
  // Joined twice at once: give the seat back.
  if (!added) await store.addMemberCount(room, -1);
}

/** When the owner leaves, the room is deleted: resolves everyone who was in it. Otherwise resolves nothing. */
export async function leaveRoom(store: ChatStore, userId: string, roomId: string): Promise<string[] | undefined> {
  const room = await findRoom(store, roomId);
  if (room.createdBy === userId && (await store.getMembership(userId, roomId))) return closeRoom(store, room);
  if (await store.deleteMembership(userId, roomId)) await store.addMemberCount(room, -1);
  return undefined;
}

async function closeRoom(store: ChatStore, room: Room) {
  // Closed first, so nobody can join or write while its contents are being deleted.
  await store.markRoomClosed(room);
  const members = await store.purgeRoom(room.id);
  await store.deleteRoom(room);
  // A community goes with its last room.
  if (!(await store.listRooms(room.communityId)).length) await store.deleteCommunity(room.communityId);
  return members;
}

/**
 * Finishes deletions that stopped halfway: a closed room nobody can reach, with messages or members still stored.
 * Resolves who was still listed in each room, so they can be told.
 */
export async function sweepClosedRooms(store: ChatStore, onError: (roomId: string, err: unknown) => void = () => {}) {
  const swept: { roomId: string; members: string[] }[] = [];
  for (const room of await store.listClosedRooms()) {
    try {
      // Someone may have created a new room at this address since the list was read.
      const stillClosed = async () => (await store.getRoom(room.communityId, room.id))?.closed === true;
      if (!(await stillClosed())) continue;
      const members = await store.purgeRoom(room.id);
      if (!(await stillClosed())) continue;
      await store.deleteRoom(room);
      const community = await store.getCommunity(room.communityId);
      // A community newer than the room only shares its address, and stays.
      if (community && community.createdAt <= room.createdAt && !(await store.listRooms(community.id)).length) {
        await store.deleteCommunity(community.id);
      }
      swept.push({ roomId: room.id, members });
    } catch (err) {
      // One room failing must not hold up the rest. The next sweep tries it again.
      onError(room.id, err);
    }
  }
  return swept;
}

export async function createRoom(store: ChatStore, userId: string, input: z.output<typeof newRoom>) {
  const community = await store.getCommunity(input.communityId);
  if (!community) throw new HttpError(404, 'Community not found');
  if (community.ownerId !== userId) throw new HttpError(403, 'Only the community owner can add rooms');
  const room: Room = {
    id: `${community.id}~${input.slug}`,
    communityId: community.id,
    slug: input.slug,
    name: input.name,
    topic: input.topic,
    memberCount: 0,
    createdBy: userId,
    createdAt: new Date().toISOString(),
  };
  if (!(await store.createRoom(room))) {
    // A deletion that failed halfway leaves a closed room behind, which may be replaced.
    const old = await store.getRoom(community.id, room.id);
    if (!old?.closed) throw new HttpError(409, 'That room address is taken');
    await store.deleteRoom(old);
    if (!(await store.createRoom(room))) throw new HttpError(409, 'That room address is taken');
  }
  // Nothing from an earlier room at this address may carry over.
  await store.purgeRoom(room.id);
  await joinRoom(store, userId, room.id);
  return { ...room, memberCount: 1 };
}

export async function requireMember(store: ChatStore, userId: string, roomId: string): Promise<Membership> {
  await findRoom(store, roomId);
  const membership = await store.getMembership(userId, roomId);
  if (!membership) throw new HttpError(403, 'Join the room first');
  return membership;
}

/** Public rooms, and those the user is already in: to a member, a room is never hidden. */
export async function findRooms(store: ChatStore, userId: string, { q, communityId }: z.output<typeof roomSearch>): Promise<Room[]> {
  const [listed, mine] = await Promise.all([store.searchRooms(q, communityId), myRooms(store, userId)]);
  const shown = new Set(listed.map((r) => r.id));
  const wanted = q.toLowerCase();
  const hidden = mine.filter(
    (r) =>
      !shown.has(r.id) &&
      r.isPublic === false &&
      (!communityId || r.communityId === communityId) &&
      (r.name.toLowerCase().includes(wanted) || r.id.includes(wanted)),
  );
  // Only the room itself: the member's own role and unread state stay out of search results.
  const rooms = await Promise.all(hidden.map((r) => findRoom(store, r.id)));
  return [...listed, ...rooms];
}

export async function roomDetails(store: ChatStore, roomId: string): Promise<RoomDetails> {
  const room = await findRoom(store, roomId);
  return {
    ...room,
    isPublic: room.isPublic !== false,
    acceptsMembers: room.acceptsMembers !== false,
    maxMembers: room.maxMembers ?? null,
    attachmentsAllowed: room.attachmentsAllowed !== false,
  };
}

/** The owner changes a room's topic, whether it is listed publicly, or who may still join. */
export async function changeRoom(store: ChatStore, userId: string, roomId: string, changes: z.output<typeof roomChange>) {
  const { role } = await requireMember(store, userId, roomId);
  if (role !== 'owner') throw new HttpError(403, 'Only the room owner can change the room');
  const room = await roomDetails(store, roomId);
  await store.updateRoom(room, changes);
  return roomDetails(store, roomId);
}

export async function myRooms(store: ChatStore, userId: string) {
  const memberships = await store.listMemberships(userId);
  const rooms = await Promise.all(
    memberships.map(async (m) => {
      const room = await store.getRoom(m.roomId.split('~')[0], m.roomId);
      return room && !room.closed && { ...room, role: m.role, unreadCount: m.unreadCount ?? 0, mentionCount: m.mentionCount ?? 0, lastReadMessageId: m.lastReadMessageId };
    }),
  );
  return rooms.filter((r) => !!r).sort((a, b) => a.id.localeCompare(b.id));
}

export async function roomMembers(store: ChatStore, userId: string, roomId: string): Promise<Member[]> {
  const room = await findRoom(store, roomId);
  // Who is in a room that is not public is for its members only.
  if (room.isPublic === false && !(await store.getMembership(userId, roomId))) return [];
  const memberships = await store.listRoomMemberships(roomId);
  const users = new Map((await store.getUsers(memberships.map((m) => m.userId))).map((u) => [u.id, u]));
  return memberships.flatMap((m) => {
    const u = users.get(m.userId);
    return u ? [{ id: u.id, username: u.username, displayName: u.displayName, role: m.role }] : [];
  });
}
