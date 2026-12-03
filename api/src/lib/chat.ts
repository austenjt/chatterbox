import { encodeTime } from 'ulid';
import { z } from 'zod';
import { Ban, Community, Member, Membership, Message, Report, Room, RoomDetails } from '../models/chat';
import { User } from '../models/user';
import { HttpError } from './http';

export interface ChatStore {
  getCommunity(id: string): Promise<Community | undefined>;
  listCommunities(): Promise<Community[]>;
  /** Resolves false when the id is already taken. */
  createCommunity(c: Community): Promise<boolean>;
  deleteCommunity(id: string): Promise<void>;
  setCommunityPublic(id: string, isPublic: boolean): Promise<void>;
  getRoom(communityId: string, roomId: string): Promise<Room | undefined>;
  /** Public rooms only. */
  searchRooms(q: string, communityId?: string): Promise<Room[]>;
  /** Every room of a community, public or not. */
  listRooms(communityId: string): Promise<Room[]>;
  createRoom(r: Room): Promise<boolean>;
  updateRoom(room: Room, changes: Partial<Pick<Room, 'topic' | 'isPublic'>>): Promise<void>;
  addMemberCount(room: Room, delta: number): Promise<void>;
  markRoomClosed(room: Room): Promise<void>;
  /** Deletes everything kept for a room except the room itself, and resolves who was in it. */
  purgeRoom(roomId: string): Promise<string[]>;
  deleteRoom(room: Room): Promise<void>;
  getMembership(userId: string, roomId: string): Promise<Membership | undefined>;
  listMemberships(userId: string): Promise<Membership[]>;
  listRoomMemberships(roomId: string): Promise<Membership[]>;
  createMembership(m: Membership): Promise<boolean>;
  deleteMembership(userId: string, roomId: string): Promise<boolean>;
  getUsers(ids: string[]): Promise<User[]>;
  getMessage(roomId: string, id: string): Promise<Message | undefined>;
  createMessage(m: Message): Promise<boolean>;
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
  .object({ topic: topic.optional(), isPublic: z.boolean().optional() })
  .refine((c) => c.topic !== undefined || c.isPublic !== undefined, 'nothing to change');
export const communityChange = z.object({ isPublic: z.boolean() });

export async function createCommunity(store: ChatStore, userId: string, input: z.output<typeof newCommunity>) {
  const community: Community = { id: input.slug, name: input.name, ownerId: userId, createdAt: new Date().toISOString() };
  if (!(await store.createCommunity(community))) throw new HttpError(409, 'That community address is taken');
  return community;
}

export const roomSearch = z.object({ q: z.string().max(50).default(''), communityId: slug.optional() });

export async function findRoom(store: ChatStore, roomId: string): Promise<Room> {
  const match = /^([a-z0-9-]{1,40})~[a-z0-9-]{1,40}$/.exec(roomId);
  const room = match ? await store.getRoom(match[1], roomId) : undefined;
  if (!room || room.closed) throw new HttpError(404, 'Room not found');
  return room;
}

export async function joinRoom(store: ChatStore, userId: string, roomId: string) {
  const room = await findRoom(store, roomId);
  if (await store.getBan(roomId, userId)) throw new HttpError(403, 'You were removed from this room');
  // Whoever created the room owns it.
  const role: Membership['role'] = room.createdBy === userId ? 'owner' : 'member';
  const now = Date.now();
  const added = await store.createMembership({
    id: roomId,
    roomId,
    userId,
    role,
    joinedAt: new Date(now).toISOString(),
    lastReadMessageId: cursorAt(now),
  });
  if (added) await store.addMemberCount(room, 1);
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
    isPublic: community.isPublic !== false,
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

/** Communities that are public, the user's own, and those with a room the user is in. */
export async function visibleCommunities(store: ChatStore, userId: string) {
  const joined = new Set((await store.listMemberships(userId)).map((m) => m.roomId.split('~')[0]));
  return (await store.listCommunities()).filter((c) => c.isPublic !== false || c.ownerId === userId || joined.has(c.id));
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
  const community = await store.getCommunity(room.communityId);
  return { ...room, isPublic: room.isPublic !== false, communityIsPublic: community?.isPublic !== false };
}

/** The owner changes a room's topic or whether it is listed publicly. */
export async function changeRoom(store: ChatStore, userId: string, roomId: string, changes: z.output<typeof roomChange>) {
  const { role } = await requireMember(store, userId, roomId);
  if (role !== 'owner') throw new HttpError(403, 'Only the room owner can change the room');
  const room = await roomDetails(store, roomId);
  if (changes.isPublic && !room.communityIsPublic) throw new HttpError(409, 'Make the community public first');
  await store.updateRoom(room, changes);
  return { ...room, ...changes };
}

/** Hiding a community hides all its rooms. Showing it again leaves each room as it is. Resolves the rooms that changed. */
export async function changeCommunity(store: ChatStore, userId: string, communityId: string, { isPublic }: z.output<typeof communityChange>) {
  const community = /^[a-z0-9-]{1,40}$/.test(communityId) ? await store.getCommunity(communityId) : undefined;
  if (!community) throw new HttpError(404, 'Community not found');
  if (community.ownerId !== userId) throw new HttpError(403, 'Only the community owner can change it');
  const rooms = await store.listRooms(communityId);
  // Rooms first, so that none is ever public inside a community that is not.
  if (!isPublic) for (const room of rooms) await store.updateRoom(room, { isPublic: false });
  await store.setCommunityPublic(communityId, isPublic);
  return rooms.map((r) => r.id);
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

export async function roomMembers(store: ChatStore, roomId: string): Promise<Member[]> {
  await findRoom(store, roomId);
  const memberships = await store.listRoomMemberships(roomId);
  const users = new Map((await store.getUsers(memberships.map((m) => m.userId))).map((u) => [u.id, u]));
  return memberships.flatMap((m) => {
    const u = users.get(m.userId);
    return u ? [{ id: u.id, username: u.username, displayName: u.displayName, role: m.role }] : [];
  });
}
