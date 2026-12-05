import type {
  CompletionEntryView,
  CompletionWorldView,
  MissablesView,
  PonrView,
  QuestItemView,
  QuestsView,
} from '@/lib/types';

export interface StoryQuestProgress {
  activeQuest: QuestItemView | null;
  storyDone: number;
  storyTotal: number;
  allDone: boolean;
}

/**
 * Purely factual summary derived from the save's real `story`-category quests
 * (no hardcoded or guessed chapter groupings).
 */
export function getStoryQuestProgress(quests: QuestsView | null): StoryQuestProgress | null {
  if (!quests) return null;
  const storyQuests = quests.quests.filter((q) => q.category === 'story' && q.title.trim().length > 0);
  if (storyQuests.length === 0) return null;

  const storyDone = storyQuests.filter((q) => q.status === 'done').length;
  const activeQuest =
    storyQuests.find((q) => q.status === 'progress') ??
    storyQuests.filter((q) => q.startTime !== null).sort((a, b) => (b.startTime ?? 0) - (a.startTime ?? 0))[0] ??
    null;

  return {
    activeQuest,
    storyDone,
    storyTotal: storyQuests.length,
    allDone: storyDone === storyQuests.length,
  };
}

export function getNextUpcomingPonr(missables: MissablesView | null): PonrView | null {
  if (!missables) return null;
  return missables.pointsOfNoReturn.find((p) => !p.passed) ?? null;
}

/**
 * Turns a save's `CurrentLevelName` (such as `PBZ_Pangzhen_WP`) into the region or
 * sub-map name players see in game, falling back to the raw level name.
 */
export function levelName(level: string, world: CompletionWorldView | null): string {
  if (!level) return 'Unknown';
  const key = level
    .replace(/^PBZ_/i, '')
    .replace(/_WP$/i, '')
    .replace(/[^a-z0-9]/gi, '')
    .toLowerCase();
  if (!world || !key) return level;
  const region = world.regions.find((r) => r.id.toLowerCase() === key);
  if (region) return region.name;
  const sub = world.entries.find((e) => e.subMap.replace(/[^a-z0-9]/gi, '').toLowerCase() === key);
  return sub?.subMapName || level;
}

/** The map entry of the save's last rested bell, if the catalog knows it. */
export function bellEntry(bellId: string, world: CompletionWorldView | null): CompletionEntryView | null {
  if (!bellId || !world) return null;
  return world.entries.find((e) => e.cat === 'bell' && e.itemId === bellId) ?? null;
}
