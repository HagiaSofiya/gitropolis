import { describe, expect, it } from 'vitest';
import { formatSize, relativeTime } from '../../src/ui/format';

const NOW = Date.parse('2026-06-30T12:00:00Z');

describe('relativeTime', () => {
  it('formats past times in the largest sensible unit', () => {
    expect(relativeTime('2026-06-30T11:59:40Z', NOW)).toBe('just now');
    expect(relativeTime('2026-06-30T10:00:00Z', NOW)).toBe('2 hours ago');
    expect(relativeTime('2026-06-27T12:00:00Z', NOW)).toBe('3 days ago');
    expect(relativeTime('2026-05-30T12:00:00Z', NOW)).toBe('last month');
    expect(relativeTime('2026-05-01T12:00:00Z', NOW)).toBe('2 months ago');
    expect(relativeTime('2023-06-30T12:00:00Z', NOW)).toBe('3 years ago');
  });
  it('does not blow up on garbage', () => {
    expect(relativeTime('nope', NOW)).toBe('unknown');
  });
});

describe('formatSize', () => {
  it('scales KB to MB to GB', () => {
    expect(formatSize(512)).toBe('512 KB');
    expect(formatSize(2048)).toBe('2.0 MB');
    expect(formatSize(300 * 1024)).toBe('300 MB');
    expect(formatSize(3 * 1024 * 1024)).toBe('3.0 GB');
  });
});
