import * as attachments from '../lib/attachments';
import { cosmosChatStore as store } from '../lib/chat-cosmos';
import { blobFiles as files } from '../lib/files';
import { HttpError } from '../lib/http';
import { messageUpdated, signalrOutput } from '../lib/realtime';
import { limits } from '../lib/rate-limit';
import { ok, route } from '../lib/route';
import { cosmosUserStore, upsertUser } from '../lib/users';

/** The file is the raw request body; its name and lifetime are in the query. */
route(
  'uploadAttachment',
  'POST',
  'rooms/{roomId}/attachments',
  async (req, p) => {
    const input = attachments.uploadQuery.parse(Object.fromEntries(req.query));
    const declared = Number(req.headers.get('content-length') ?? 0);
    if (declared > attachments.MAX_FILE_BYTES) throw new HttpError(413, 'Files are limited to 10 MB');
    const data = new Uint8Array(await req.arrayBuffer());
    const author = (await cosmosUserStore.find(p.userId)) ?? (await upsertUser(p, cosmosUserStore));
    return ok(await attachments.upload(store, files, p.userId, author, req.params.roomId, input, data), 201);
  },
  { limit: limits.upload },
);

route('roomFiles', 'GET', 'rooms/{roomId}/attachments', async (req, p) => ok(await attachments.roomFiles(store, p.userId, req.params.roomId)));

route(
  'attachmentLink',
  'GET',
  'rooms/{roomId}/attachments/{id}/link',
  async (req, p) => ok(
      await attachments.link(store, files, p.userId, req.params.roomId, req.params.id, attachments.linkQuery.parse(Object.fromEntries(req.query))),
    ),
  { limit: limits.link },
);

route(
  'removeAttachment',
  'DELETE',
  'rooms/{roomId}/attachments/{id}',
  async (req, p, ctx) => {
    const message = await attachments.removeEarly(store, files, p.userId, req.params.roomId, req.params.id);
    if (message) ctx.extraOutputs.set(signalrOutput, [messageUpdated(message)]);
    return message ? ok(message) : { status: 204 };
  },
  { extraOutputs: [signalrOutput], limit: limits.change },
);
