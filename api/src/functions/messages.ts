import { discardWith } from '../lib/attachments';
import { cosmosChatStore as store } from '../lib/chat-cosmos';
import { blobFiles } from '../lib/files';
import { readBody } from '../lib/http';
import * as messages from '../lib/messages';
import { messageCreated, messageDeleted, messageUpdated, signalrOutput, unreadUpdated } from '../lib/realtime';
import { ok, route } from '../lib/route';
import { messagePreviews } from '../lib/previews';
import { limits } from '../lib/rate-limit';
import * as unread from '../lib/unread';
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
  { extraOutputs: [signalrOutput], limit: limits.send },
);

route(
  'editMessage',
  'PATCH',
  'rooms/{roomId}/messages/{id}',
  async (req, p, ctx) => {
    const input = await readBody(req, messages.editedMessage);
    const message = await messages.editMessage(store, p.userId, req.params.roomId, req.params.id, input);
    ctx.extraOutputs.set(signalrOutput, [messageUpdated(message)]);
    return ok(message);
  },
  { extraOutputs: [signalrOutput], limit: limits.change },
);

route(
  'deleteMessage',
  'DELETE',
  'rooms/{roomId}/messages/{id}',
  async (req, p, ctx) => {
    const message = await messages.deleteMessage(store, p.userId, req.params.roomId, req.params.id);
    // The message already shows its file as removed; this frees the space.
    await discardWith(store, blobFiles, message);
    ctx.extraOutputs.set(signalrOutput, [messageDeleted(message)]);
    return ok(message);
  },
  { extraOutputs: [signalrOutput], limit: limits.change },
);

route(
  'markRead',
  'POST',
  'rooms/{roomId}/read',
  async (req, p, ctx) => {
    const { messageId } = await readBody(req, unread.readRequest);
    const state = await unread.markRead(store, p.userId, req.params.roomId, messageId);
    ctx.extraOutputs.set(signalrOutput, [unreadUpdated(p.userId, state)]);
    return ok(state);
  },
  { extraOutputs: [signalrOutput] },
);

route(
  'linkPreviews',
  'GET',
  'rooms/{roomId}/messages/{id}/previews',
  async (req, p) => ok(await messagePreviews(store, p.userId, req.params.roomId, req.params.id)),
  { limit: limits.preview },
);
