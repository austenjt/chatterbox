import { cosmosChatStore as store } from '../lib/chat-cosmos';
import { readBody } from '../lib/http';
import * as messages from '../lib/messages';
import { messageCreated, signalrOutput } from '../lib/realtime';
import { ok, route } from '../lib/route';
import { cosmosUserStore, upsertUser } from '../lib/users';

route('messageHistory', 'GET', 'rooms/{roomId}/messages', async (req, p) =>
  ok(
    await messages.messageHistory(
      store,
      p.userId,
      req.params.roomId,
      messages.historyQuery.parse(Object.fromEntries(req.query)),
    ),
  ),
);

route(
  'sendMessage',
  'POST',
  'rooms/{roomId}/messages',
  async (req, p, ctx) => {
    const input = await readBody(req, messages.newMessage);
    const author = (await cosmosUserStore.find(p.userId)) ?? (await upsertUser(p, cosmosUserStore));
    const message = await messages.sendMessage(store, p.userId, author, req.params.roomId, input);
    ctx.extraOutputs.set(signalrOutput, [messageCreated(message)]);
    return ok(message, 201);
  },
  { extraOutputs: [signalrOutput] },
);
