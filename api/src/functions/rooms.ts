import * as chat from '../lib/chat';
import { cosmosChatStore as store } from '../lib/chat-cosmos';
import { readBody } from '../lib/http';
import { groupAction, signalrOutput } from '../lib/realtime';
import { ok, route } from '../lib/route';
import { cosmosUserStore, upsertUser } from '../lib/users';

route('myRooms', 'GET', 'me/rooms', async (_req, p) => ok(await chat.myRooms(store, p.userId)));

route('listCommunities', 'GET', 'communities', async () => ok(await store.listCommunities()));

route('createCommunity', 'POST', 'communities', async (req, p) =>
  ok(await chat.createCommunity(store, p.userId, await readBody(req, chat.newCommunity)), 201),
);

route('searchRooms', 'GET', 'rooms', async (req) =>
  ok(await store.searchRooms((req.query.get('q') ?? '').slice(0, 50), req.query.get('communityId') ?? undefined)),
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
  { extraOutputs: [signalrOutput] },
);

route('getRoom', 'GET', 'rooms/{roomId}', async (req) => ok(await chat.findRoom(store, req.params.roomId)));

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
  { extraOutputs: [signalrOutput] },
);

route(
  'leaveRoom',
  'POST',
  'rooms/{roomId}/leave',
  async (req, p, ctx) => {
    await chat.leaveRoom(store, p.userId, req.params.roomId);
    ctx.extraOutputs.set(signalrOutput, [groupAction('remove', p.userId, req.params.roomId)]);
    return { status: 204 };
  },
  { extraOutputs: [signalrOutput] },
);

route('roomMembers', 'GET', 'rooms/{roomId}/members', async (req) =>
  ok(await chat.roomMembers(store, req.params.roomId)),
);
