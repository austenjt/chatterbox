import { BulkOperationType, Container, OperationInput, SqlQuerySpec } from '@azure/cosmos';
import { Attachment, AttachmentUsage, Ban, Community, Membership, Message, Report, Room } from '../models/chat';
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

/** Replaces an item only if nobody else wrote it since it was read. */
async function replace(container: string, item: { id: string; _etag?: string }, partitionKey: string): Promise<boolean> {
  try {
    await c(container)
      .item(item.id, partitionKey)
      .replace(item, { accessCondition: { type: 'IfMatch', condition: item._etag! } });
    return true;
  } catch (err) {
    const code = (err as { code?: number }).code;
    if (code === 412 || code === 404) return false;
    throw err;
  }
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

/** Deleting what is already gone is fine. */
async function remove(container: string, id: string, partitionKey: string) {
  try {
    await c(container).item(id, partitionKey).delete();
  } catch (err) {
    if ((err as { code?: number }).code !== 404) throw err;
  }
}

/** Deletes what a query over `SELECT c.id ...` finds, a batch at a time until nothing is left. */
async function removeAll<T extends { id: string }>(container: string, find: () => Promise<T[]>, partitionKey: (item: T) => string) {
  const removed: T[] = [];
  for (let batch = await find(); batch.length; batch = await find()) {
    await Promise.all(batch.map((item) => remove(container, item.id, partitionKey(item))));
    removed.push(...batch);
  }
  return removed;
}

/** Runs operations on one partition as a single transaction. Resolves false if any of them was refused. */
async function transaction(container: string, partitionKey: string, operations: OperationInput[]): Promise<boolean> {
  try {
    const { result } = await c(container).items.batch(operations, partitionKey);
    return !!result && result.every((r) => r.statusCode < 400);
  } catch (err) {
    const code = (err as { code?: number }).code;
    if (code === 404 || code === 409 || code === 412) return false;
    throw err;
  }
}

const USAGE = 'usage';

export const cosmosChatStore: ChatStore = {
  async markRoomClosed(room) {
    await c('rooms').item(room.id, room.communityId).patch([{ op: 'set', path: '/closed', value: true }]);
  },
  async purgeRoom(roomId) {
    for (const container of ['messages', 'bans', 'reports', 'attachments']) {
      await removeAll(container, () => query<{ id: string }>(container, { query: 'SELECT TOP 50 c.id FROM c' }, roomId), () => roomId);
    }
    // Last, so that the members are still known if anything above fails.
    const members = await removeAll(
      'memberships',
      () =>
        query<{ id: string; userId: string }>('memberships', {
          query: 'SELECT TOP 50 c.id, c.userId FROM c WHERE c.roomId = @roomId',
          parameters: [{ name: '@roomId', value: roomId }],
        }),
      (m) => m.userId,
    );
    return [...new Set(members.map((m) => m.userId))];
  },
  deleteRoom: (room) => remove('rooms', room.id, room.communityId),
  listClosedRooms: () => query<Room>('rooms', { query: 'SELECT TOP 20 * FROM c WHERE c.closed = true' }),
  removeMessage: (roomId, id) => remove('messages', id, roomId),
  getBan: (roomId, userId) => read<Ban>('bans', userId, roomId),
  listBans: (roomId) => query<Ban>('bans', { query: 'SELECT TOP 200 * FROM c' }, roomId),
  async saveBan(ban) {
    await c('bans').items.upsert(ban);
  },
  deleteBan: (roomId, userId) => remove('bans', userId, roomId),
  listReports: (roomId) => query<Report>('reports', { query: 'SELECT TOP 100 * FROM c ORDER BY c.createdAt DESC' }, roomId),
  async saveReport(report) {
    await c('reports').items.upsert(report);
  },
  deleteReport: (roomId, id) => remove('reports', id, roomId),
  getCommunity: (id) => read<Community>('communities', id, id),
  listCommunities: () => query<Community>('communities', { query: 'SELECT TOP 100 * FROM c' }),
  createCommunity: (community) => create('communities', community),
  deleteCommunity: (id) => remove('communities', id, id),
  listRooms: (communityId) => query<Room>('rooms', { query: 'SELECT * FROM c WHERE NOT IS_DEFINED(c.closed)' }, communityId),
  getRoom: (communityId, roomId) => read<Room>('rooms', roomId, communityId),
  searchRooms: (q, communityId) =>
    query<Room>(
      'rooms',
      {
        query: 'SELECT TOP 50 * FROM c WHERE NOT IS_DEFINED(c.closed) AND (NOT IS_DEFINED(c.isPublic) OR c.isPublic = true) AND (@q = "" OR CONTAINS(c.name, @q, true) OR CONTAINS(c.id, @q, true))',
        parameters: [{ name: '@q', value: q }],
      },
      communityId,
    ),
  createRoom: (room) => create('rooms', room),
  async takeSeat(room) {
    try {
      await c('rooms').item(room.id, room.communityId).patch({
        condition:
          'FROM c WHERE (NOT IS_DEFINED(c.acceptsMembers) OR c.acceptsMembers = true) AND (NOT IS_DEFINED(c.maxMembers) OR IS_NULL(c.maxMembers) OR c.memberCount < c.maxMembers)',
        operations: [{ op: 'incr', path: '/memberCount', value: 1 }],
      });
      return true;
    } catch (err) {
      if ((err as { code?: number }).code === 412) return false;
      throw err;
    }
  },
  async updateRoom(room, changes) {
    // A patch, so a member count changing at the same moment is not overwritten.
    await c('rooms')
      .item(room.id, room.communityId)
      .patch(Object.entries(changes).map(([key, value]) => ({ op: 'set' as const, path: `/${key}`, value })));
  },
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
        query: `SELECT TOP @limit c.id, c.roomId, c.userId, c.author, c.text, c.createdAt, c.clientId, c.mentions, c.editedAt, c.deletedAt, c.attachment FROM c ${where} ORDER BY c.id ${after ? 'ASC' : 'DESC'}`,
        parameters: [{ name: '@limit', value: limit }, ...(cursor ? [{ name: '@cursor', value: cursor }] : [])],
      },
      roomId,
    );
  },
  replaceMessage: (m) => replace('messages', m, m.roomId),
  replaceMembership: (m) => replace('memberships', m, m.userId),
  async countMessages(roomId, userId, after) {
    const count = async (extra: string) =>
      (
        await query<string>(
          'messages',
          {
            query: `SELECT TOP 100 VALUE c.id FROM c WHERE c.id > @after AND c.userId != @userId AND NOT IS_DEFINED(c.deletedAt) ${extra}`,
            parameters: [
              { name: '@after', value: after },
              { name: '@userId', value: userId },
            ],
          },
          roomId,
        )
      ).length;
    const unread = await count('');
    return { unread, mentions: unread ? await count('AND ARRAY_CONTAINS(c.mentions, @userId)') : 0 };
  },
  async getUsers(ids) {
    if (!ids.length) return [];
    return query<User>('users', {
      query: 'SELECT * FROM c WHERE ARRAY_CONTAINS(@ids, c.id)',
      parameters: [{ name: '@ids', value: ids }],
    });
  },
  getAttachment: async (roomId, id) => {
    const found = await read<Attachment>('attachments', id, roomId);
    return found?.kind === 'file' ? found : undefined;
  },
  async reserveAttachment(a, quota) {
    // The room's running total has to exist before the transaction can add to it.
    await create<AttachmentUsage>('attachments', { id: USAGE, roomId: a.roomId, kind: 'usage', bytes: 0 });
    return transaction('attachments', a.roomId, [
      { operationType: BulkOperationType.Create, resourceBody: { ...a } },
      {
        operationType: BulkOperationType.Patch,
        id: USAGE,
        resourceBody: {
          condition: `FROM c WHERE c.bytes + ${Math.trunc(a.size)} <= ${Math.trunc(quota)}`,
          operations: [{ op: 'incr', path: '/bytes', value: a.size }],
        },
      },
    ]);
  },
  releaseAttachment: (a) =>
    transaction('attachments', a.roomId, [
      { operationType: BulkOperationType.Delete, id: a.id },
      { operationType: BulkOperationType.Patch, id: USAGE, resourceBody: { operations: [{ op: 'incr', path: '/bytes', value: -a.size }] } },
    ]),
  replaceAttachment: (a) => replace('attachments', a, a.roomId),
  listAttachments: (roomId) => query<Attachment>('attachments', { query: "SELECT TOP 500 * FROM c WHERE c.kind = 'file'" }, roomId),
  async attachmentUsage(roomId) {
    return (await read<AttachmentUsage>('attachments', USAGE, roomId))?.bytes ?? 0;
  },
  async totalAttachmentBytes() {
    const [sum] = await query<number>('attachments', { query: "SELECT VALUE SUM(c.bytes) FROM c WHERE c.kind = 'usage'" });
    return sum ?? 0;
  },
  listDueAttachments: (now, abandonedBefore) =>
    query<Attachment>('attachments', {
      query:
        "SELECT TOP 50 * FROM c WHERE c.kind = 'file' AND (c.expiresAt <= @now OR (NOT IS_DEFINED(c.messageId) AND c.createdAt < @abandoned))",
      parameters: [
        { name: '@now', value: now },
        { name: '@abandoned', value: abandonedBefore },
      ],
    }),
};
