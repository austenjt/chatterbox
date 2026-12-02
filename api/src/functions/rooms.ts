import { app, HttpMethod, HttpRequest, HttpResponseInit } from '@azure/functions';
import { Principal } from '../lib/auth';
import * as chat from '../lib/chat';
import { cosmosChatStore as store } from '../lib/chat-cosmos';
import { authed, readBody } from '../lib/http';
import { cosmosUserStore, upsertUser } from '../lib/users';

type Handler = (req: HttpRequest, p: Principal) => Promise<HttpResponseInit>;
const ok = (jsonBody: unknown, status = 200): HttpResponseInit => ({ status, jsonBody });

function route(name: string, method: HttpMethod, path: string, handler: Handler) {
  app.http(name, { methods: [method], authLevel: 'anonymous', route: path, handler: authed(handler) });
}

route('myRooms', 'GET', 'me/rooms', async (_req, p) => ok(await chat.myRooms(store, p.userId)));

route('listCommunities', 'GET', 'communities', async () => ok(await store.listCommunities()));

route('createCommunity', 'POST', 'communities', async (req, p) =>
  ok(await chat.createCommunity(store, p.userId, await readBody(req, chat.newCommunity)), 201),
);

route('searchRooms', 'GET', 'rooms', async (req) =>
  ok(await store.searchRooms((req.query.get('q') ?? '').slice(0, 50), req.query.get('communityId') ?? undefined)),
);

route('createRoom', 'POST', 'rooms', async (req, p) => {
  const input = await readBody(req, chat.newRoom);
  await upsertUser(p, cosmosUserStore);
  return ok(await chat.createRoom(store, p.userId, input), 201);
});

route('getRoom', 'GET', 'rooms/{roomId}', async (req) => ok(await chat.findRoom(store, req.params.roomId)));

route('joinRoom', 'POST', 'rooms/{roomId}/join', async (req, p) => {
  await upsertUser(p, cosmosUserStore);
  await chat.joinRoom(store, p.userId, req.params.roomId);
  return { status: 204 };
});

route('leaveRoom', 'POST', 'rooms/{roomId}/leave', async (req, p) => {
  await chat.leaveRoom(store, p.userId, req.params.roomId);
  return { status: 204 };
});

route('roomMembers', 'GET', 'rooms/{roomId}/members', async (req) =>
  ok(await chat.roomMembers(store, req.params.roomId)),
);
