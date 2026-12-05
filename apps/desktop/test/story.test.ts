import { describe, expect, it } from 'vitest';
import { bellEntry, levelName } from '../src/lib/story';
import type { CompletionEntryView, CompletionWorldView } from '../src/lib/types';

const bell = {
  key: 'XiGu:Bell:0',
  cat: 'bell',
  itemId: 'Bell_NLES_017',
  name: 'Flesh Lily Fields',
  subMap: 'XiGu',
  subMapName: 'Weeping Creek Valley',
} as CompletionEntryView;

const sub = { ...bell, key: 'PangZhen:HeiShi:0', cat: 'blackstone', subMap: 'HouJie', subMapName: 'Back Street' };

const world = {
  regions: [{ id: 'PangZhen', name: 'Pangzhen' }],
  entries: [bell, sub],
} as unknown as CompletionWorldView;

describe('levelName', () => {
  it('names a level by its region, then its sub-map', () => {
    expect(levelName('PBZ_Pangzhen_WP', world)).toBe('Pangzhen');
    expect(levelName('PBZ_HouJie_WP', world)).toBe('Back Street');
  });

  it('falls back to the raw level when nothing matches', () => {
    expect(levelName('PBZ_Unknown_WP', world)).toBe('PBZ_Unknown_WP');
    expect(levelName('', world)).toBe('Unknown');
    expect(levelName('PBZ_Pangzhen_WP', null)).toBe('PBZ_Pangzhen_WP');
  });
});

describe('bellEntry', () => {
  it('finds the bell by its item id', () => {
    expect(bellEntry('Bell_NLES_017', world)?.name).toBe('Flesh Lily Fields');
    expect(bellEntry('Bell_Missing', world)).toBeNull();
    expect(bellEntry('', world)).toBeNull();
  });
});
