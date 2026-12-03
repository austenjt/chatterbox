import { Container, SqlQuerySpec } from '@azure/cosmos';
import { Community, Membership, Message, Room } from '../models/chat';
import { User } from '../models/user';
import { ChatStore } from './chat';
import { db } from './cosmos';

const c = (name: string): Container => db().container(name);

async function read<T extends object>(container: string, id: string, partitionKey: string): Promise<T | undefined> {
  const { resource } = await c(container).item(id, partitionKey).read();
  return resource as T | undefined;
}

async function query<T>(container: string, spec: SqlQuerySpec, partitionKey?: string): Promise<T[]> {
  const { resources } = await c(container).items.query<T>(spec, { partitionKey }).fetchAll();
  return resources;
}

async function create<T extends object>(container: string, item: T): Promise<boolean> {
  try {
    await c(container).items.create(item);
    return true;
  } catch (err) {
    if ((err as { code?: number }).code === 409) return false;
    throw err;
  }
}

export const cosmosChatStore: ChatStore = {
  getCommunity: (id) => read<Community>('communities', id, id),
  listCommunities: () => query<Community>('communities', { query: 'SELECT TOP 100 * FROM c' }),
  createCommunity: (community) => create('communities', community),
  getRoom: (communityId, roomId) => read<Room>('rooms', roomId, communityId),
  searchRooms: (q, communityId) =>
    query<Room>(
      'rooms',
      {
        query: 'SELECT TOP 50 * FROM c WHERE @q = "" OR CONTAINS(c.name, @q, true) OR CONTAINS(c.id, @q, true)',
        parameters: [{ name: '@q', value: q }],
      },
      communityId,
    ),
  createRoom: (room) => create('rooms', room),
  async addMemberCount(room, delta) {
    await c('rooms').item(room.id, room.communityId).patch([{ op: 'incr', path: '/memberCount', value: delta }]);
  },
  getMembership: (userId, roomId) => read<Membership>('memberships', roomId, userId),
  listMemberships: (userId) => query<Membership>('memberships', { query: 'SELECT * FROM c' }, userId),
  listRoomMemberships: (roomId) =>
    query<Membership>('memberships', {
      query: 'SELECT TOP 200 * FROM c WHERE c.roomId = @roomId',
      parameters: [{ name: '@roomId', value: roomId }],
    }),
  createMembership: (m) => create('memberships', m),
  async deleteMembership(userId, roomId) {
    try {
      await c('memberships').item(roomId, userId).delete();
      return true;
    } catch (err) {
      if ((err as { code?: number }).code === 404) return false;
      throw err;
    }
  },
  getMessage: (roomId, id) => read<Message>('messages', id, roomId),
  createMessage: (m) => create('messages', m),
  listMessages(roomId, { before, after, limit }) {
    const cursor = after ?? before;
    const where = cursor ? `WHERE c.id ${after ? '>' : '<'} @cursor` : '';
    return query<Message>(
      'messages',
      {
        query: `SELECT TOP @limit c.id, c.roomId, c.userId, c.author, c.text, c.createdAt, c.clientId FROM c ${where} ORDER BY c.id ${after ? 'ASC' : 'DESC'}`,
        parameters: [{ name: '@limit', value: limit }, ...(cursor ? [{ name: '@cursor', value: cursor }] : [])],
      },
      roomId,
    );
  },
  async getUsers(ids) {
    if (!ids.length) return [];
    return query<User>('users', {
      query: 'SELECT * FROM c WHERE ARRAY_CONTAINS(@ids, c.id)',
      parameters: [{ name: '@ids', value: ids }],
    });
  },
};
