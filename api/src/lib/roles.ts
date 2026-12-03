import { Membership } from '../models/chat';
import type { ChatStore } from './chat';
import { HttpError } from './http';

const rank: Record<Membership['role'], number> = { member: 0, moderator: 1, owner: 2 };

export function requireModerator(caller: Membership) {
  if (rank[caller.role] < rank.moderator) throw new HttpError(403, 'Only the room owner or a moderator can do that');
}

/** Moderators act on ordinary members; the owner acts on anyone. People who have left count as members. */
export async function requireAuthority(store: ChatStore, caller: Membership, targetId: string) {
  requireModerator(caller);
  const target = await store.getMembership(targetId, caller.roomId);
  if (target && rank[target.role] >= rank[caller.role]) throw new HttpError(403, 'You cannot do that to this person');
}
