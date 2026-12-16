import { Attachment, Ban, Community, Membership, Message, Report, Room } from '../models/chat';
import { User } from '../models/user';
import { ChatStore } from './chat';

/** In-memory ChatStore for tests. */
export function memoryChatStore(users: User[] = []): ChatStore {
  const communities = new Map<string, Community>();
  const rooms = new Map<string, Room>();
  const memberships = new Map<string, Membership>();
  const messages = new Map<string, Message>();
  const bans = new Map<string, Ban>();
  const reports = new Map<string, Report>();
  const attachments = new Map<string, Attachment>();
  const usage = new Map<string, number>();
  const key = (userId: string, roomId: string) => `${userId}|${roomId}`;
  const add = <T>(map: Map<string, T>, k: string, v: T) => (map.has(k) ? false : (map.set(k, v), true));
  let version = 0;
  const stamp = <T>(v: T) => ({ ...v, _etag: String(++version) });
  const swap = <T extends { _etag?: string }>(map: Map<string, T>, k: string, v: T) =>
    map.has(k) && map.get(k)!._etag === v._etag ? (map.set(k, stamp(v)), true) : false;
  return {
    getBan: async (r, u) => bans.get(key(u, r)),
    listBans: async (r) => [...bans.values()].filter((b) => b.roomId === r),
    saveBan: async (b) => void bans.set(key(b.userId, b.roomId), b),
    deleteBan: async (r, u) => void bans.delete(key(u, r)),
    listReports: async (r) => [...reports.values()].filter((x) => x.roomId === r),
    saveReport: async (x) => void reports.set(key(x.id, x.roomId), x),
    deleteReport: async (r, id) => void reports.delete(key(id, r)),
    replaceMessage: async (m) => swap(messages, key(m.roomId, m.id), m),
    replaceMembership: async (m) => swap(memberships, key(m.userId, m.roomId), m),
    countMessages: async (roomId, userId, after) => {
      const found = [...messages.values()].filter((m) => m.roomId === roomId && m.id > after && m.userId !== userId && !m.deletedAt);
      return { unread: Math.min(found.length, 100), mentions: Math.min(found.filter((m) => m.mentions?.includes(userId)).length, 100) };
    },
    getCommunity: async (id) => communities.get(id),
    markRoomClosed: async (r) => void (rooms.get(r.id)!.closed = true),
    purgeRoom: async (roomId) => {
      const members = [...memberships.values()].filter((x) => x.roomId === roomId).map((x) => x.userId);
      for (const map of [memberships, messages, bans, reports, attachments] as Map<string, { roomId: string }>[]) {
        for (const [k, v] of map) if (v.roomId === roomId) map.delete(k);
      }
      usage.delete(roomId);
      return members;
    },
    deleteRoom: async (r) => void rooms.delete(r.id),
    listClosedRooms: async () => [...rooms.values()].filter((r) => r.closed).map((r) => ({ ...r })),
    removeMessage: async (r, id) => void messages.delete(key(r, id)),
    takeSeat: async (r) => {
      const room = rooms.get(r.id)!;
      if (room.acceptsMembers === false || (room.maxMembers && room.memberCount >= room.maxMembers)) return false;
      room.memberCount++;
      return true;
    },
    listCommunities: async () => [...communities.values()],
    createCommunity: async (c) => add(communities, c.id, c),
    deleteCommunity: async (id) => void communities.delete(id),
    listRooms: async (communityId) => [...rooms.values()].filter((r) => r.communityId === communityId && !r.closed),
    getRoom: async (_c, id) => rooms.has(id) ? { ...rooms.get(id)! } : undefined,
    searchRooms: async (q, communityId) =>
      [...rooms.values()].filter((r) => !r.closed && r.isPublic !== false && r.name.includes(q) && (!communityId || r.communityId === communityId)),
    createRoom: async (r) => add(rooms, r.id, { ...r }),
    updateRoom: async (r, changes) => void Object.assign(rooms.get(r.id)!, changes),
    addMemberCount: async (r, d) => void (rooms.get(r.id)!.memberCount += d),
    getMembership: async (u, r) => memberships.get(key(u, r)),
    listMemberships: async (u) => [...memberships.values()].filter((m) => m.userId === u),
    listRoomMemberships: async (r) => [...memberships.values()].filter((m) => m.roomId === r),
    createMembership: async (m) => add(memberships, key(m.userId, m.roomId), stamp(m)),
    deleteMembership: async (u, r) => memberships.delete(key(u, r)),
    getMessage: async (r, id) => messages.get(key(r, id)),
    createMessage: async (m) => add(messages, key(m.roomId, m.id), stamp(m)),
    listMessages: async (roomId, { before, after, limit }) => {
      const all = [...messages.values()]
        .filter((m) => m.roomId === roomId && (!before || m.id < before) && (!after || m.id > after))
        .sort((a, b) => (a.id < b.id ? -1 : 1));
      return (after ? all : all.reverse()).slice(0, limit);
    },
    getUsers: async (ids) => users.filter((u) => ids.includes(u.id)),
    getAttachment: async (r, id) => (attachments.has(key(r, id)) ? { ...attachments.get(key(r, id))! } : undefined),
    reserveAttachment: async (a, quota) => {
      const used = usage.get(a.roomId) ?? 0;
      if (used + a.size > quota || attachments.has(key(a.roomId, a.id))) return false;
      attachments.set(key(a.roomId, a.id), stamp(a));
      usage.set(a.roomId, used + a.size);
      return true;
    },
    releaseAttachment: async (a) => {
      const held = attachments.get(key(a.roomId, a.id));
      if (!held) return false;
      attachments.delete(key(a.roomId, a.id));
      usage.set(a.roomId, (usage.get(a.roomId) ?? 0) - held.size);
      return true;
    },
    replaceAttachment: async (a) => swap(attachments, key(a.roomId, a.id), a),
    listAttachments: async (r) => [...attachments.values()].filter((a) => a.roomId === r).map((a) => ({ ...a })),
    attachmentUsage: async (r) => usage.get(r) ?? 0,
    totalAttachmentBytes: async () => [...usage.values()].reduce((sum, n) => sum + n, 0),
    listDueAttachments: async (now, abandonedBefore) =>
      [...attachments.values()]
        .filter((a) => a.expiresAt <= now || (!a.messageId && a.createdAt < abandonedBefore))
        .map((a) => ({ ...a })),
  };
}
