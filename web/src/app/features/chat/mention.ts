import { Member } from '../../core/api/chat.api';

/** The @name being typed just before the caret, if any. */
export function mentionAt(text: string, caret: number): { start: number; query: string } | null {
  const match = /(^|[\s(])@([a-z0-9-]*)$/i.exec(text.slice(0, caret));
  return match ? { start: caret - match[2].length - 1, query: match[2].toLowerCase() } : null;
}

export function suggest(members: Member[], query: string): Member[] {
  return members
    .filter((m) => m.username.startsWith(query) || m.displayName.toLowerCase().startsWith(query))
    .slice(0, 6);
}
