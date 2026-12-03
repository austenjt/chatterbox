import { cosmosChatStore as store } from '../lib/chat-cosmos';
import { HttpError } from '../lib/http';
import { connectionInfo, groupAction, signalrOutput } from '../lib/realtime';
import { limits } from '../lib/rate-limit';
import { ok, route } from '../lib/route';

// The user id is in the route because the input binding can only read it from the request.
// The connection info it produces is returned only when that id matches the validated token.
route(
  'negotiate',
  'POST',
  'signalr/{uid}/negotiate',
  async (req, p, ctx) => {
    const overridden = [...req.query.keys()].some((k) => k.toLowerCase() === 'uid');
    if (req.params.uid !== p.userId || overridden) throw new HttpError(403, 'Forbidden');
    // Re-adding on every connect repairs groups for rooms joined before real-time existed.
    const memberships = await store.listMemberships(p.userId);
    ctx.extraOutputs.set(signalrOutput, memberships.map((m) => groupAction('add', p.userId, m.roomId)));
    return ok(ctx.extraInputs.get(connectionInfo));
  },
  { extraInputs: [connectionInfo], extraOutputs: [signalrOutput], limit: limits.connect },
);
