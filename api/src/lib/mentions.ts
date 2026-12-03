import { ChatStore } from './chat';

/** Handles written as @name, ignoring code and things like email addresses. */
export function mentionedNames(text: string): string[] {
  const prose = text.replace(/```[\s\S]*?(```|$)/g, ' ').replace(/`[^`\n]*`/g, ' ');
  const found = [...prose.matchAll(/(?<![\w@./-])@([a-z0-9][a-z0-9-]*)/gi)].map((m) => m[1].toLowerCase());
  return [...new Set(found)];
}

/** Ids of the room members a message mentions. The server decides this, never the client. */
export async function resolveMentions(store: ChatStore, roomId: string, authorId: string, text: string): Promise<string[]> {
  const names = new Set(mentionedNames(text));
  if (!names.size) return [];
  const memberships = await store.listRoomMemberships(roomId);
  const users = await store.getUsers(memberships.map((m) => m.userId));
  return users.filter((u) => u.id !== authorId && names.has(u.username)).map((u) => u.id);
}
