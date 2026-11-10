import { describe, expect, it } from 'vitest';
import { normalizeLogin, parseRoute } from '../../src/ui/useRoute';

describe('normalizeLogin', () => {
  it('accepts plain names, @names and profile URLs', () => {
    expect(normalizeLogin('torvalds')).toBe('torvalds');
    expect(normalizeLogin('  @torvalds ')).toBe('torvalds');
    expect(normalizeLogin('https://github.com/NousResearch')).toBe('NousResearch');
    expect(normalizeLogin('https://www.github.com/sindresorhus/some-repo?tab=x')).toBe('sindresorhus');
  });
  it('rejects empty and invalid input', () => {
    expect(normalizeLogin('')).toBeNull();
    expect(normalizeLogin('   ')).toBeNull();
    expect(normalizeLogin('-leading-hyphen')).toBeNull();
    expect(normalizeLogin('has_underscore')).toBeNull();
    expect(normalizeLogin('a'.repeat(40))).toBeNull();
  });
});

describe('parseRoute', () => {
  it('reads user, forks and sample from the query string', () => {
    expect(parseRoute('?user=torvalds')).toEqual({ user: 'torvalds', forks: false, sample: false, weather: null });
    expect(parseRoute('?user=torvalds&forks=1&sample=1')).toEqual({ user: 'torvalds', forks: true, sample: true, weather: null });
    expect(parseRoute('?user=x&weather=rain').weather).toBe('rain');
    expect(parseRoute('?user=x&weather=blizzard').weather).toBeNull();
    expect(parseRoute('')).toEqual({ user: null, forks: false, sample: false, weather: null });
  });
});
