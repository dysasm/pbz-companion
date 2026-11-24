import type { MissablesView, PonrView, QuestItemView, QuestsView } from '@/lib/types';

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
