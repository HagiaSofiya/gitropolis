import { describe, expect, it } from 'vitest';
import { cardLines, exportScale, screenshotName, type CardInfo } from '../../src/render/screenshot';

const base: CardInfo = {
  login: 'octocat', repos: 8, totalRepos: 8, commits: 1234, estimated: false, weather: 'Sunny', night: false,
};

describe('cardLines', () => {
  it('says repos and commits with thousands separators', () => {
    expect(cardLines(base)).toEqual({ title: 'octocat', stats: '8 repos · 1,234 commits', scene: 'Sunny day' });
  });
  it('uses the singular for one repo', () => {
    expect(cardLines({ ...base, repos: 1, totalRepos: 1 }).stats).toMatch(/^1 repo ·/);
  });
  it('shows "n of total" when the city is capped or forks are hidden', () => {
    expect(cardLines({ ...base, repos: 150, totalRepos: 1148 }).stats).toMatch(/^150 of 1,148 repos/);
  });
  it('marks the commit total as a floor when some counts are estimates', () => {
    expect(cardLines({ ...base, estimated: true }).stats).toContain('1,234+ commits');
  });
  it('names the time of day', () => {
    expect(cardLines({ ...base, night: true, weather: 'Rain' }).scene).toBe('Rain night');
  });
});

describe('screenshotName', () => {
  it('is a safe lowercase filename', () => {
    expect(screenshotName('HagiaSofiya')).toBe('gitropolis-hagiasofiya.png');
    expect(screenshotName('a/b c')).toBe('gitropolis-a-b-c.png');
  });
});

describe('exportScale', () => {
  it('is at least 2 so the PNG is crisp from a 1x screen, and at most 3', () => {
    expect(exportScale(1)).toBe(2);
    expect(exportScale(2)).toBe(2);
    expect(exportScale(3)).toBe(3);
    expect(exportScale(5)).toBe(3);
  });
});
