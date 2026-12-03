import { cosmosChatStore as store } from '../lib/chat-cosmos';
import { readBody } from '../lib/http';
import * as moderation from '../lib/moderation';
import { limits } from '../lib/rate-limit';
import { groupAction, membershipChanged, roomUpdated, signalrOutput } from '../lib/realtime';
import { ok, route } from '../lib/route';

const done = { status: 204 };

route(
  'setRole',
  'PUT',
  'rooms/{roomId}/members/{userId}/role',
  async (req, p, ctx) => {
    const { roomId, userId } = req.params;
    await moderation.setRole(store, p.userId, roomId, userId, await readBody(req, moderation.roleChange));
    ctx.extraOutputs.set(signalrOutput, [membershipChanged(userId, roomId)]);
    return done;
  },
  { extraOutputs: [signalrOutput], limit: limits.moderate },
);

route(
  'kickMember',
  'DELETE',
  'rooms/{roomId}/members/{userId}',
  async (req, p, ctx) => {
    const { roomId, userId } = req.params;
    await moderation.kick(store, p.userId, roomId, userId);
    ctx.extraOutputs.set(signalrOutput, [groupAction('remove', userId, roomId), membershipChanged(userId, roomId), roomUpdated(roomId)]);
    return done;
  },
  { extraOutputs: [signalrOutput], limit: limits.moderate },
);

route('blockedPeople', 'GET', 'rooms/{roomId}/bans', async (req, p) => ok(await moderation.blockedPeople(store, p.userId, req.params.roomId)));

route(
  'unblock',
  'DELETE',
  'rooms/{roomId}/bans/{userId}',
  async (req, p) => {
    await moderation.unblock(store, p.userId, req.params.roomId, req.params.userId);
    return done;
  },
  { limit: limits.moderate },
);

route(
  'reportMessage',
  'POST',
  'rooms/{roomId}/messages/{id}/report',
  async (req, p) => {
    const input = await readBody(req, moderation.newReport);
    await moderation.reportMessage(store, p.userId, req.params.roomId, req.params.id, input);
    return done;
  },
  { limit: limits.report },
);

route('openReports', 'GET', 'rooms/{roomId}/reports', async (req, p) => ok(await moderation.openReports(store, p.userId, req.params.roomId)));

route(
  'dismissReport',
  'DELETE',
  'rooms/{roomId}/reports/{id}',
  async (req, p) => {
    await moderation.dismissReport(store, p.userId, req.params.roomId, req.params.id);
    return done;
  },
  { limit: limits.moderate },
);
