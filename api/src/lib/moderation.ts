import { z } from 'zod';
import { Report } from '../models/chat';
import { ChatStore, findRoom, requireMember } from './chat';
import { HttpError } from './http';
import { requireAuthority, requireModerator } from './roles';

export const roleChange = z.object({ role: z.enum(['moderator', 'member']) });
export const newReport = z.object({ reason: z.string().trim().min(1, 'is empty').max(500) });

const userId = z.string().regex(/^[\w-]{1,64}$/);
function checkedUser(id: string) {
  if (!userId.safeParse(id).success) throw new HttpError(404, 'Person not found');
  return id;
}

/** Only the owner appoints and dismisses moderators. */
export async function setRole(store: ChatStore, callerId: string, roomId: string, targetId: string, input: z.output<typeof roleChange>) {
  const caller = await requireMember(store, callerId, roomId);
  if (caller.role !== 'owner') throw new HttpError(403, 'Only the room owner can change roles');
  if (targetId === callerId) throw new HttpError(400, 'The owner’s role cannot change');
  for (let attempt = 0; attempt < 3; attempt++) {
    const target = await store.getMembership(checkedUser(targetId), roomId);
    if (!target) throw new HttpError(404, 'That person is not in the room');
    if (target.role === input.role || (await store.replaceMembership({ ...target, role: input.role }))) return;
  }
  throw new HttpError(409, 'The membership changed, try again');
}

/** Removes a person and keeps them out until unblocked. */
export async function kick(store: ChatStore, callerId: string, roomId: string, targetId: string, now = Date.now()) {
  const caller = await requireMember(store, callerId, roomId);
  checkedUser(targetId);
  if (targetId === callerId) throw new HttpError(400, 'Leave the room instead');
  await requireAuthority(store, caller, targetId);
  const room = await findRoom(store, roomId);
  // The owner stays protected while away from the room.
  if (targetId === room.createdBy) throw new HttpError(403, 'You cannot do that to this person');
  // Blocked first, so a quick rejoin cannot slip in between.
  await store.saveBan({ id: targetId, roomId, userId: targetId, createdBy: callerId, createdAt: new Date(now).toISOString() });
  if (await store.deleteMembership(targetId, roomId)) await store.addMemberCount(room, -1);
}

export async function blockedPeople(store: ChatStore, callerId: string, roomId: string) {
  requireModerator(await requireMember(store, callerId, roomId));
  const bans = await store.listBans(roomId);
  const users = new Map((await store.getUsers(bans.map((b) => b.userId))).map((u) => [u.id, u]));
  return bans.map((b) => ({ id: b.userId, displayName: users.get(b.userId)?.displayName ?? 'Unknown person' }));
}

export async function unblock(store: ChatStore, callerId: string, roomId: string, targetId: string) {
  requireModerator(await requireMember(store, callerId, roomId));
  await store.deleteBan(roomId, checkedUser(targetId));
}

export async function reportMessage(
  store: ChatStore,
  reporterId: string,
  roomId: string,
  messageId: string,
  { reason }: z.output<typeof newReport>,
  now = Date.now(),
) {
  await requireMember(store, reporterId, roomId);
  const message = /^[0-9A-Z]{26}$/.test(messageId) ? await store.getMessage(roomId, messageId) : undefined;
  if (!message || message.deletedAt) throw new HttpError(404, 'Message not found');
  if (message.userId === reporterId) throw new HttpError(400, 'That is your own message');
  const report: Report = {
    id: `${messageId}_${reporterId}`,
    roomId,
    messageId,
    author: message.author,
    text: message.text,
    reason,
    reporterId,
    createdAt: new Date(now).toISOString(),
  };
  await store.saveReport(report);
}

/** Open reports, without saying who made them. */
export async function openReports(store: ChatStore, callerId: string, roomId: string) {
  requireModerator(await requireMember(store, callerId, roomId));
  return (await store.listReports(roomId)).map(({ id, messageId, author, text, reason, createdAt }) => ({ id, messageId, author, text, reason, createdAt }));
}

export async function dismissReport(store: ChatStore, callerId: string, roomId: string, reportId: string) {
  requireModerator(await requireMember(store, callerId, roomId));
  if (!/^[0-9A-Z]{26}_[\w-]{1,64}$/.test(reportId)) throw new HttpError(404, 'Report not found');
  await store.deleteReport(roomId, reportId);
}
