import { Community, Membership, Message, Room } from '../models/chat';
import { User } from '../models/user';
import { ChatStore } from './chat';

/** In-memory ChatStore for tests. */
export function memoryChatStore(users: User[] = []): ChatStore {
  const communities = new Map<string, Community>();
  const rooms = new Map<string, Room>();
  const memberships = new Map<string, Membership>();
  const messages = new Map<string, Message>();
  const key = (userId: string, roomId: string) => `${userId}|${roomId}`;
  const add = <T>(map: Map<string, T>, k: string, v: T) => (map.has(k) ? false : (map.set(k, v), true));
  return {
    getCommunity: async (id) => communities.get(id),
    listCommunities: async () => [...communities.values()],
    createCommunity: async (c) => add(communities, c.id, c),
    getRoom: async (_c, id) => rooms.get(id),
    searchRooms: async (q) => [...rooms.values()].filter((r) => r.name.includes(q)),
    createRoom: async (r) => add(rooms, r.id, { ...r }),
    addMemberCount: async (r, d) => void (rooms.get(r.id)!.memberCount += d),
    getMembership: async (u, r) => memberships.get(key(u, r)),
    listMemberships: async (u) => [...memberships.values()].filter((m) => m.userId === u),
    listRoomMemberships: async (r) => [...memberships.values()].filter((m) => m.roomId === r),
    createMembership: async (m) => add(memberships, key(m.userId, m.roomId), m),
    deleteMembership: async (u, r) => memberships.delete(key(u, r)),
    getMessage: async (r, id) => messages.get(key(r, id)),
    createMessage: async (m) => add(messages, key(m.roomId, m.id), m),
    listMessages: async (roomId, { before, after, limit }) => {
      const all = [...messages.values()]
        .filter((m) => m.roomId === roomId && (!before || m.id < before) && (!after || m.id > after))
        .sort((a, b) => (a.id < b.id ? -1 : 1));
      return (after ? all : all.reverse()).slice(0, limit);
    },
    getUsers: async (ids) => users.filter((u) => ids.includes(u.id)),
  };
}
