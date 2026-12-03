import { app, InvocationContext, Timer } from '@azure/functions';
import { sweepClosedRooms } from '../lib/chat';
import { cosmosChatStore as store } from '../lib/chat-cosmos';
import { groupAction, roomClosed, signalrOutput } from '../lib/realtime';

app.timer('sweepClosedRooms', {
  // Hourly, on the hour.
  schedule: '0 0 * * * *',
  extraOutputs: [signalrOutput],
  handler: async (_timer: Timer, ctx: InvocationContext) => {
    const swept = await sweepClosedRooms(store, (roomId, err) => ctx.error(`Could not delete closed room ${roomId}`, err));
    if (!swept.length) return;
    ctx.log(`Deleted ${swept.length} closed room(s)`);
    ctx.extraOutputs.set(
      signalrOutput,
      swept.flatMap(({ roomId, members }) => members.flatMap((userId) => [groupAction('remove', userId, roomId), roomClosed(userId, roomId)])),
    );
  },
});
