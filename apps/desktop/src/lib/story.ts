import type { MissablesView, PonrView, QuestItemView, QuestsView } from '@/lib/types';

export interface StoryChapterMeta {
  questId: string;
  regionName: string;
  ponrIds: string[];
}

export interface StoryActMeta {
  id: string;
  actLabel: string;
  title: string;
  regions: string[];
  chapters: StoryChapterMeta[];
}

export const STORY_ACTS: StoryActMeta[] = [
  {
    id: 'ch1',
    actLabel: 'Chapter 1',
    title: 'Weeping Creek · Crimson Forest · Village of Lu',
    regions: ['XiGu', 'FuJiZhiLin', 'LuJiaCun'],
    chapters: [
      { questId: 'MainCh1-NiLiuErShang', regionName: 'Weeping Creek Valley', ponrIds: ['eldest-fu'] },
      { questId: 'MainCh1-2-GangTieJuTa', regionName: 'Weeping Creek Valley', ponrIds: [] },
      { questId: 'MainCh1-LinZhongShaJi', regionName: 'Crimson Forest', ponrIds: ['crimson-boss'] },
      { questId: 'MainCh1-ShiXinCun', regionName: 'Village of Lu', ponrIds: ['village-auntie', 'mu-xiaokui'] },
    ],
  },
  {
    id: 'ch2',
    actLabel: 'Chapter 2',
    title: 'Pangzhen',
    regions: ['PangZhen'],
    chapters: [
      { questId: 'MainCh2-SiZhen', regionName: 'Pangzhen', ponrIds: [] },
      { questId: 'MainCh2-XinZhiZongJi', regionName: 'Pangzhen', ponrIds: [] },
      { questId: 'MainCh2-SiDaSheWu', regionName: 'Pangzhen', ponrIds: ['snake-door'] },
    ],
  },
  {
    id: 'ch3',
    actLabel: 'Chapter 3',
    title: 'Meigu Lake · Mount Soulrend',
    regions: ['ZhengDaoDaYing', 'MeiGuHu', 'DengDingShanDao', 'DuanHunShan'],
    chapters: [
      { questId: 'MainCh3-PoJu', regionName: 'Pangzhen → Meigu Lake', ponrIds: [] },
      { questId: 'MainCh3-LongYuZuo', regionName: 'Mount Soulrend', ponrIds: ['leng-tu', 'soulrend-end'] },
    ],
  },
];

export interface CurrentStoryProgress {
  act: StoryActMeta;
  chapter: StoryChapterMeta;
  quest: QuestItemView | null;
  chaptersDone: number;
  chaptersTotal: number;
  allDone: boolean;
}

export function getCurrentStoryProgress(quests: QuestsView | null): CurrentStoryProgress | null {
  if (!quests) return null;
  const byId = new Map(quests.quests.map((q) => [q.id, q]));
  const flat = STORY_ACTS.flatMap((act) => act.chapters.map((chapter) => ({ act, chapter })));
  const chaptersDone = flat.filter(({ chapter }) => byId.get(chapter.questId)?.status === 'done').length;

  const active =
    flat.find(({ chapter }) => byId.get(chapter.questId)?.status === 'progress') ??
    flat.find(({ chapter }) => byId.get(chapter.questId)?.status !== 'done') ??
    flat[flat.length - 1];

  if (!active) return null;
  return {
    act: active.act,
    chapter: active.chapter,
    quest: byId.get(active.chapter.questId) ?? null,
    chaptersDone,
    chaptersTotal: flat.length,
    allDone: chaptersDone === flat.length,
  };
}

export function getNextUpcomingPonr(missables: MissablesView | null): PonrView | null {
  if (!missables) return null;
  return missables.pointsOfNoReturn.find((p) => !p.passed) ?? null;
}
