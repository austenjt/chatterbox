import { app, InvocationContext, Timer } from '@azure/functions';
import { roomPrefix, sweepAttachments } from '../lib/attachments';
import { sweepClosedRooms } from '../lib/chat';
import { cosmosChatStore as store } from '../lib/chat-cosmos';
import { blobFiles } from '../lib/files';
import { groupAction, messageUpdated, roomClosed, signalrOutput } from '../lib/realtime';

app.timer('sweepClosedRooms', {
  // Hourly, on the hour.
  schedule: '0 0 * * * *',
  extraOutputs: [signalrOutput],
  handler: async (_timer: Timer, ctx: InvocationContext) => {
    const swept = await sweepClosedRooms(store, (roomId, err) => ctx.error(`Could not delete closed room ${roomId}`, err));
    if (!swept.length) return;
    for (const { roomId } of swept) await blobFiles.deleteAll(roomPrefix(roomId));
    ctx.log(`Deleted ${swept.length} closed room(s)`);
    ctx.extraOutputs.set(
      signalrOutput,
      swept.flatMap(({ roomId, members }) => members.flatMap((userId) => [groupAction('remove', userId, roomId), roomClosed(userId, roomId)])),
    );
  },
});

app.timer('sweepAttachments', {
  // Every 15 minutes. Browsers already show a file as removed once its time is up; this frees the space.
  schedule: '0 */15 * * * *',
  extraOutputs: [signalrOutput],
  handler: async (_timer: Timer, ctx: InvocationContext) => {
    const changed = await sweepAttachments(store, blobFiles, Date.now(), (id, err) => ctx.error(`Could not remove attachment ${id}`, err));
    if (!changed.length) return;
    ctx.log(`Removed ${changed.length} expired attachment(s)`);
    ctx.extraOutputs.set(signalrOutput, changed.map(messageUpdated));
  },
});
