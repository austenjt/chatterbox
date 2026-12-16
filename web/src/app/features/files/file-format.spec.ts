import { describe, expect, it } from 'vitest';
import { endingSoon, formatSize, isGone, removedText, timeLeft } from './file-format';

const MIN = 60_000;

describe('file format', () => {
  it('counts down in whole units, never promising more time than is left', () => {
    expect(timeLeft(6.9 * 24 * 60 * MIN)).toBe('in 6 days');
    expect(timeLeft(24 * 60 * MIN)).toBe('in 1 day');
    expect(timeLeft(5.5 * 60 * MIN)).toBe('in 5 hours');
    expect(timeLeft(12.4 * MIN)).toBe('in 12 minutes');
    expect(timeLeft(30_000)).toBe('in less than a minute');
  });

  it('warns in the last hour', () => {
    expect(endingSoon(59 * MIN)).toBe(true);
    expect(endingSoon(61 * MIN)).toBe(false);
  });

  it('shows a file as gone once removed or once its time is up', () => {
    const file = { id: 'x', name: 'a.pdf', size: 1, contentType: 'application/pdf', expiresAt: '2026-12-16T12:00:00Z' };
    expect(isGone(file, Date.parse('2026-12-16T11:59:00Z'))).toBe(false);
    expect(isGone(file, Date.parse('2026-12-16T12:00:00Z'))).toBe(true);
    expect(isGone({ ...file, removedAt: '2026-12-16T10:00:00Z' }, 0)).toBe(true);
    expect(removedText({ ...file, removedReason: 'moderator' })).toBe('Removed by a moderator');
  });

  it('formats sizes', () => {
    expect(formatSize(2.4 * 1024 * 1024)).toBe('2.4 MB');
    expect(formatSize(200 * 1024 * 1024)).toBe('200 MB');
    expect(formatSize(5000)).toBe('5 KB');
  });
});
