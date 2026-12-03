import { app, InvocationContext } from '@azure/functions';
import { cosmosChatStore as store } from '../lib/chat-cosmos';
import { signalrOutput, unreadUpdated } from '../lib/realtime';
import { refreshRooms } from '../lib/unread';
import { Message } from '../models/chat';

app.cosmosDB('onMessagesChanged', {
  // Settings named COSMOS__accountEndpoint and so on: sign-in is by identity, with no key.
  connection: 'COSMOS',
  databaseName: '%COSMOS_DATABASE%',
  containerName: 'messages',
  leaseContainerName: 'leases',
  // Each environment keeps its own place in the feed, so a local host never takes over the deployed one's.
  leaseContainerPrefix: '%CHANGEFEED_PREFIX%',
  createLeaseContainerIfNotExists: false,
  feedPollDelay: 2000,
  retry: { strategy: 'fixedDelay', maxRetryCount: 5, delayInterval: { seconds: 5 } },
  extraOutputs: [signalrOutput],
  handler: async (documents: unknown[], ctx: InvocationContext) => {
    const updates = await refreshRooms(store, (documents as Message[]).map((m) => m.roomId));
    ctx.extraOutputs.set(signalrOutput, updates.map((u) => unreadUpdated(u.userId, u.state)));
  },
});
