import { input, output } from '@azure/functions';
import { Message, ReadState } from '../models/chat';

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

const toRoom = (target: string) => (message: Message) => ({
  target,
  groupName: roomGroup(message.roomId),
  arguments: [message],
});

/** Tells everyone in a room that its details or members changed, so they should read them again. */
export const roomUpdated = (roomId: string) => ({ target: 'room.updated', groupName: roomGroup(roomId), arguments: [{ roomId }] });

export const messageCreated = toRoom('message.created');
export const messageUpdated = toRoom('message.updated');
export const messageDeleted = toRoom('message.deleted');

/** Tells one user that a room they were in has been deleted. */
export const roomClosed = (userId: string, roomId: string) => ({ target: 'room.closed', userId, arguments: [{ roomId }] });

/** Sent to every connection of one user. */
export const unreadUpdated = (userId: string, state: ReadState) => ({ target: 'unread.updated', userId, arguments: [state] });

/** Tells one user that their rooms or their role in one changed, so they should list them again. */
export const membershipChanged = (userId: string, roomId: string) => ({ target: 'membership.changed', userId, arguments: [{ roomId }] });
