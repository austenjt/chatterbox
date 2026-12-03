import { z } from 'zod';
import { Community, Member, Membership, Message, Room } from '../models/chat';
import { User } from '../models/user';
import { HttpError } from './http';

export interface ChatStore {
  getCommunity(id: string): Promise<Community | undefined>;
  listCommunities(): Promise<Community[]>;
  /** Resolves false when the id is already taken. */
  createCommunity(c: Community): Promise<boolean>;
  getRoom(communityId: string, roomId: string): Promise<Room | undefined>;
  searchRooms(q: string, communityId?: string): Promise<Room[]>;
  createRoom(r: Room): Promise<boolean>;
  addMemberCount(room: Room, delta: number): Promise<void>;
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
}

const RESERVED = ['home', 'explore', 'auth-callback', 'api', 'assets'];
const slug = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9-]{1,39}$/, 'use 2-40 letters, digits or hyphens');
const name = z.string().trim().min(2).max(50);

export const newCommunity = z.object({ slug: slug.refine((s) => !RESERVED.includes(s), 'is reserved'), name });
export const newRoom = z.object({ communityId: slug, slug, name, topic: z.string().trim().max(200).default('') });

export async function createCommunity(store: ChatStore, userId: string, input: z.output<typeof newCommunity>) {
  const community: Community = { id: input.slug, name: input.name, ownerId: userId, createdAt: new Date().toISOString() };
  if (!(await store.createCommunity(community))) throw new HttpError(409, 'That community address is taken');
  return community;
}

export async function findRoom(store: ChatStore, roomId: string): Promise<Room> {
  const match = /^([a-z0-9-]+)~[a-z0-9-]+$/.exec(roomId);
  const room = match ? await store.getRoom(match[1], roomId) : undefined;
  if (!room) throw new HttpError(404, 'Room not found');
  return room;
}

export async function joinRoom(store: ChatStore, userId: string, roomId: string, role: Membership['role'] = 'member') {
  const room = await findRoom(store, roomId);
  const added = await store.createMembership({ id: roomId, roomId, userId, role, joinedAt: new Date().toISOString() });
  if (added) await store.addMemberCount(room, 1);
}

export async function leaveRoom(store: ChatStore, userId: string, roomId: string) {
  const room = await findRoom(store, roomId);
  if (await store.deleteMembership(userId, roomId)) await store.addMemberCount(room, -1);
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
  if (!(await store.createRoom(room))) throw new HttpError(409, 'That room address is taken');
  await joinRoom(store, userId, room.id, 'owner');
  return { ...room, memberCount: 1 };
}

export async function myRooms(store: ChatStore, userId: string): Promise<Room[]> {
  const memberships = await store.listMemberships(userId);
  const rooms = await Promise.all(memberships.map((m) => store.getRoom(m.roomId.split('~')[0], m.roomId)));
  return rooms.filter((r): r is Room => !!r).sort((a, b) => a.id.localeCompare(b.id));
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
