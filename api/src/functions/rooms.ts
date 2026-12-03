import * as chat from '../lib/chat';
import { cosmosChatStore as store } from '../lib/chat-cosmos';
import { readBody } from '../lib/http';
import { groupAction, roomClosed, roomUpdated, signalrOutput } from '../lib/realtime';
import { limits } from '../lib/rate-limit';
import { ok, route } from '../lib/route';
import { cosmosUserStore, upsertUser } from '../lib/users';

route('myRooms', 'GET', 'me/rooms', async (_req, p) => ok(await chat.myRooms(store, p.userId)));

route('listCommunities', 'GET', 'communities', async (_req, p) => ok(await chat.visibleCommunities(store, p.userId)));

route(
  'updateCommunity',
  'PATCH',
  'communities/{communityId}',
  async (req, p, ctx) => {
    const input = await readBody(req, chat.communityChange);
    const rooms = await chat.changeCommunity(store, p.userId, req.params.communityId, input);
    ctx.extraOutputs.set(signalrOutput, rooms.map(roomUpdated));
    return { status: 204 };
  },
  { extraOutputs: [signalrOutput], limit: limits.change },
);

route(
  'createCommunity',
  'POST',
  'communities',
  async (req, p) => ok(await chat.createCommunity(store, p.userId, await readBody(req, chat.newCommunity)), 201),
  { limit: limits.create },
);

route('searchRooms', 'GET', 'rooms', async (req) => {
  const { q, communityId } = chat.roomSearch.parse(Object.fromEntries(req.query));
  return ok(await store.searchRooms(q, communityId));
});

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
    ctx.extraOutputs.set(signalrOutput, [groupAction('add', p.userId, req.params.roomId)]);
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
    ctx.extraOutputs.set(
      signalrOutput,
      evicted
        ? evicted.flatMap((userId) => [groupAction('remove', userId, roomId), roomClosed(userId, roomId)])
        : [groupAction('remove', p.userId, roomId)],
    );
    return { status: 204 };
  },
  { extraOutputs: [signalrOutput], limit: limits.membership },
);

route('roomMembers', 'GET', 'rooms/{roomId}/members', async (req) =>
  ok(await chat.roomMembers(store, req.params.roomId)),
);
