import { input, output } from '@azure/functions';
import { Message } from '../models/chat';

const hub = { hubName: 'chat', connectionStringSetting: 'AzureSignalRConnectionString' };

export const signalrOutput = output.generic({ type: 'signalR', name: 'signalr', ...hub });

/** Connection URL and token for the user named in the route, which the handler must check. */
export const connectionInfo = input.generic({
  type: 'signalRConnectionInfo',
  name: 'connectionInfo',
  userId: '{uid}',
  ...hub,
});

export const roomGroup = (roomId: string) => `room:${roomId}`;

/** Adds or removes every connection of a user, current and future, from a room's group. */
export const groupAction = (action: 'add' | 'remove', userId: string, roomId: string) => ({
  action,
  userId,
  groupName: roomGroup(roomId),
});

export const messageCreated = (message: Message) => ({
  target: 'message.created',
  groupName: roomGroup(message.roomId),
  arguments: [message],
});
