import { describe, expect, it } from 'vitest';
import { difficultyLabel, formatBytes, formatPbzStamp, formatPlayTime, subcategoryLabel } from '../src/lib/format';

describe('format helpers', () => {
  it('formats play time cleanly', () => {
    expect(formatPlayTime(0)).toBe('0m');
    expect(formatPlayTime(1800)).toBe('30m');
    expect(formatPlayTime(148032)).toBe('41h 7m');
  });

  it('formats byte sizes', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(26 * 1024 * 1024)).toBe('26.00 MB');
  });

  it('parses PBZ timestamps', () => {
    expect(formatPbzStamp('2026.11.19-22.21.32')).toContain('2026');
    expect(formatPbzStamp('')).toBe('Unknown time');
  });

  it('maps difficulty labels', () => {
    expect(difficultyLabel(3)).toBe('Hellwalker (Extreme)');
    expect(difficultyLabel(4)).toBe('Nightmare');
  });
});

describe('subcategoryLabel', () => {
  it('translates the catalog subcategories and passes unknown ones through', () => {
    expect(subcategoryLabel('强化材料')).toBe('Upgrade Materials');
    expect(subcategoryLabel('外观组成资产（非可解锁物品）')).toBe('Outfit Parts');
    expect(subcategoryLabel('Something new')).toBe('Something new');
  });
});
