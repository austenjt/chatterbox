import { roomPrefix } from '../lib/attachments';
import * as chat from '../lib/chat';
import { cosmosChatStore as store } from '../lib/chat-cosmos';
import { blobFiles } from '../lib/files';
import { readBody } from '../lib/http';
import { groupAction, roomClosed, roomUpdated, signalrOutput } from '../lib/realtime';
import { limits } from '../lib/rate-limit';
import { ok, route } from '../lib/route';
import { cosmosUserStore, upsertUser } from '../lib/users';

route('myRooms', 'GET', 'me/rooms', async (_req, p) => ok(await chat.myRooms(store, p.userId)));

route('listCommunities', 'GET', 'communities', async () => ok(await store.listCommunities()));

route(
  'createCommunity',
  'POST',
  'communities',
  async (req, p) => ok(await chat.createCommunity(store, p.userId, await readBody(req, chat.newCommunity)), 201),
  { limit: limits.create },
);

route(
  'deleteCommunity',
  'DELETE',
  'communities/{communityId}',
  async (req, p) => {
    await chat.deleteCommunity(store, p.userId, req.params.communityId);
    return { status: 204 };
  },
  { limit: limits.change },
);

route('searchRooms', 'GET', 'rooms', async (req, p) =>
  ok(await chat.findRooms(store, p.userId, chat.roomSearch.parse(Object.fromEntries(req.query)))),
);

route(
  'createRoom',
  'POST',
  'rooms',
  async (req, p, ctx) => {
    const input = await readBody(req, chat.newRoom);
    await upsertUser(p, cosmosUserStore);
    const room = await chat.createRoom(store, p.userId, input);
    ctx.extraOutputs.set(signalrOutput, [groupAction('add', p.userId, room.id)]);
    return ok(room, 201);
  },
  { extraOutputs: [signalrOutput], limit: limits.create },
);

route('getRoom', 'GET', 'rooms/{roomId}', async (req) => ok(await chat.roomDetails(store, req.params.roomId)));

route(
  'updateRoom',
  'PATCH',
  'rooms/{roomId}',
  async (req, p, ctx) => {
    const { roomId } = req.params;
    const room = await chat.changeRoom(store, p.userId, roomId, await readBody(req, chat.roomChange));
    ctx.extraOutputs.set(signalrOutput, [roomUpdated(roomId)]);
    return ok(room);
  },
  { extraOutputs: [signalrOutput], limit: limits.change },
);

route(
  'joinRoom',
  'POST',
  'rooms/{roomId}/join',
  async (req, p, ctx) => {
    await upsertUser(p, cosmosUserStore);
    await chat.joinRoom(store, p.userId, req.params.roomId);
    ctx.extraOutputs.set(signalrOutput, [groupAction('add', p.userId, req.params.roomId), roomUpdated(req.params.roomId)]);
    return { status: 204 };
  },
  { extraOutputs: [signalrOutput], limit: limits.membership },
);

route(
  'leaveRoom',
  'POST',
  'rooms/{roomId}/leave',
  async (req, p, ctx) => {
    const { roomId } = req.params;
    const evicted = await chat.leaveRoom(store, p.userId, roomId);
    // The room's files go with it. Should this fail, the storage lifecycle rule removes them within 31 days.
    if (evicted) await blobFiles.deleteAll(roomPrefix(roomId)).catch((err) => ctx.error(`Could not delete files of ${roomId}`, err));
    ctx.extraOutputs.set(
      signalrOutput,
      evicted
        ? evicted.flatMap((userId) => [groupAction('remove', userId, roomId), roomClosed(userId, roomId)])
        : [groupAction('remove', p.userId, roomId), roomUpdated(roomId)],
    );
    return { status: 204 };
  },
  { extraOutputs: [signalrOutput], limit: limits.membership },
);

route('roomMembers', 'GET', 'rooms/{roomId}/members', async (req, p) =>
  ok(await chat.roomMembers(store, p.userId, req.params.roomId)),
);
