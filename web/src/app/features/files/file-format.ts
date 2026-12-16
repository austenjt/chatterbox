import { AttachmentInfo, Lifetime } from '../../core/api/chat.api';

export const LIFETIMES: { value: Lifetime; label: string }[] = [
  { value: '1h', label: '1 hour' },
  { value: '1d', label: '1 day' },
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
];
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
/** What the file picker offers; the server checks every file again. */
export const ACCEPT = '.jpg,.jpeg,.png,.gif,.webp,.pdf,.txt,.csv,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.mp3,.m4a,.zip';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  const mb = bytes / (1024 * 1024);
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;

/** "in 6 days", "in 5 hours", "in 12 minutes": rounded down, so it never promises more time than is left. */
export function timeLeft(ms: number) {
  if (ms >= DAY) return `in ${plural(Math.floor(ms / DAY), 'day')}`;
  if (ms >= HOUR) return `in ${plural(Math.floor(ms / HOUR), 'hour')}`;
  if (ms >= MINUTE) return `in ${plural(Math.floor(ms / MINUTE), 'minute')}`;
  return 'in less than a minute';
}

/** The last hour: time to download it. */
export const endingSoon = (ms: number) => ms < HOUR;

export const isImage = (contentType: string) => /^image\/(jpeg|png|gif|webp)$/.test(contentType);

/** What the browser can show by itself. The server decides again, and never lets HTML or SVG open. */
export const opensInBrowser = (contentType: string) => isImage(contentType) || contentType === 'application/pdf';

/** Removed for good, or past its time and waiting for the server to catch up. */
export const isGone = (a: AttachmentInfo, now: number) => !!a.removedAt || Date.parse(a.expiresAt) <= now;

export function removedText(a: AttachmentInfo) {
  switch (a.removedReason) {
    case 'sender':
      return 'Removed by the sender';
    case 'moderator':
      return 'Removed by a moderator';
    default:
      return 'Expired';
  }
}

export function fileIcon(contentType: string) {
  if (isImage(contentType)) return '🖼️';
  if (contentType === 'application/pdf') return '📄';
  if (contentType.startsWith('audio/')) return '🎵';
  if (contentType.includes('zip')) return '🗜️';
  if (contentType.includes('sheet') || contentType.includes('excel') || contentType.startsWith('text/csv')) return '📊';
  if (contentType.includes('presentation') || contentType.includes('powerpoint')) return '📽️';
  return '📎';
}
