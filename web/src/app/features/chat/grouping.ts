import { ChatMessage } from './chat.store';

const BURST_MS = 5 * 60_000;

export interface Row {
  message: ChatMessage;
  /** First message of a calendar day: show a date separator above it. */
  newDay: boolean;
  /** Starts a burst: show avatar, name and time. */
  head: boolean;
}

export function toRows(messages: ChatMessage[]): Row[] {
  return messages.map((message, i) => {
    const previous = messages[i - 1];
    const at = new Date(message.createdAt);
    const before = previous && new Date(previous.createdAt);
    const newDay = !before || before.toDateString() !== at.toDateString();
    const head = newDay || previous.userId !== message.userId || at.getTime() - before!.getTime() > BURST_MS;
    return { message, newDay, head };
  });
}
