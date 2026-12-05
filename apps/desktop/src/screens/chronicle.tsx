import { CheckCircle2, Clock3, MapPin, ScrollText, ShieldAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import { SearchField } from '@/components/fields';
import { EmptyPanel } from '@/components/page';
import { QuestCategoryBadge, getQuestCategoryStyle } from '@/components/quest-category-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { type ChronicleTab, useApp } from '@/lib/store';
import type { QuestItemView } from '@/lib/types';
import { cn } from '@/lib/utils';
import { StoryTimeline } from '@/screens/story-timeline';

type QuestCatFilter = 'all' | 'story' | 'mystery' | 'tale' | 'collect';
type QuestOrder = 'chronological' | 'region';

export function ChronicleScreen() {
  const _overview = useApp((s) => s.overview);
  const quests = useApp((s) => s.quests);
  const missables = useApp((s) => s.missables);
  const pending = useApp((s) => s.pending);
  const chronicleTab = useApp((s) => s.chronicleTab);
  const setChronicleTab = useApp((s) => s.setChronicleTab);
  const _highlightMissableId = useApp((s) => s.highlightMissableId);
  const selectedQuestId = useApp((s) => s.selectedQuestId);
  const setSelectedQuestId = useApp((s) => s.setSelectedQuestId);
  const focusQuestPin = useApp((s) => s.focusQuestPin);
  const focusOnMap = useApp((s) => s.focusOnMap);
  const openMissable = useApp((s) => s.openMissable);
  const _applyMissableFix = useApp((s) => s.applyMissableFix);

  const [questCat, setQuestCat] = useState<QuestCatFilter>('all');
  const [questFilter, setQuestFilter] = useState<'all' | 'progress' | 'notdone' | 'done'>('all');
  const [questOrder, setQuestOrder] = useState<QuestOrder>('chronological');
  const [questQuery, setQuestQuery] = useState('');

  const missableNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of missables?.missables ?? []) {
      map.set(m.id, m.name);
    }
    return map;
  }, [missables]);

  const catCounts = useMemo(() => {
    const all = (quests?.quests ?? []).filter((q) => q.title.trim().length > 0);
    return {
      all: all.length,
      story: all.filter((q) => q.category === 'story').length,
      mystery: all.filter((q) => q.category === 'mystery').length,
      tale: all.filter((q) => q.category === 'tale').length,
      collect: all.filter((q) => q.category === 'collect').length,
    };
  }, [quests]);

  const filteredQuests = useMemo(() => {
    if (!quests) return [];
    const needle = questQuery.trim().toLowerCase();
    return quests.quests.filter((q) => {
      if (q.title.trim().length === 0) return false;
      if (questCat !== 'all' && q.category !== questCat) return false;
      if (questFilter === 'progress' && q.status !== 'progress') return false;
      if (questFilter === 'notdone' && q.status === 'done') return false;
      if (questFilter === 'done' && q.status !== 'done') return false;
      if (!needle) return true;
      return (
        q.title.toLowerCase().includes(needle) ||
        q.regionName.toLowerCase().includes(needle) ||
        q.categoryName.toLowerCase().includes(needle)
      );
    });
  }, [questCat, questFilter, questQuery, quests]);

  const questGroups = useMemo<Array<[string, QuestItemView[]]>>(() => {
    if (questOrder === 'chronological') {
      const started = filteredQuests
        .filter((q) => q.startTime !== null)
        .sort((a, b) => (a.startTime ?? 0) - (b.startTime ?? 0));
      const unstarted = filteredQuests.filter((q) => q.startTime === null);
      const out: Array<[string, QuestItemView[]]> = [];
      if (started.length > 0) out.push(['Started in this save (chronological)', started]);
      if (unstarted.length > 0) out.push(['Not started yet', unstarted]);
      return out;
    }

    const byRegion = new Map<string, QuestItemView[]>();
    for (const q of filteredQuests) {
      const list = byRegion.get(q.regionName) ?? [];
      list.push(q);
      byRegion.set(q.regionName, list);
    }
    return [...byRegion.entries()];
  }, [filteredQuests, questOrder]);

  const selectedQuest = useMemo(() => {
    if (filteredQuests.length === 0) return null;
    if (selectedQuestId) {
      const found = filteredQuests.find((q) => q.id === selectedQuestId);
      if (found) return found;
    }
    return filteredQuests.find((q) => q.status === 'progress') ?? filteredQuests[0] ?? null;
  }, [filteredQuests, selectedQuestId]);

  if (!quests || !missables) {
    return (
      <div className="flex flex-1 items-center justify-center p-8 text-xs text-muted-foreground">
        Load a save to inspect Endings, Points of No Return, and Quests.
      </div>
    );
  }

  const _busy = pending !== null;
  const missablesDone = missables.missables.filter((m) => m.status === 'done').length;
  const missablesMissed = missables.missables.filter((m) => m.status === 'missed' || m.status === 'late').length;

  function jumpToBranch(q: QuestItemView, br: QuestItemView['branches'][number]) {
    if (br.mapRegion && br.u !== null && br.v !== null) {
      focusQuestPin({
        questId: q.id,
        questTitle: q.title || q.id,
        categoryName: q.categoryName,
        branchId: br.id,
        stepText: br.text || `Step ${br.id}`,
        details: br.details,
        mapRegion: br.mapRegion,
        u: br.u,
        v: br.v,
        insideMap: br.insideMap,
      });
    } else if (br.mapRegion) {
      focusOnMap(br.mapRegion);
    }
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background">
      {/* Focused Sub-Navigation Bar (3 clean shadcn Tabs) */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border bg-card/75 px-6 py-2">
        <Tabs value={chronicleTab} onValueChange={(v) => setChronicleTab(v as ChronicleTab)}>
          <TabsList>
            <TabsTrigger value="timeline">
              <ShieldAlert />
              <span>Story Timeline</span>
              <span
                className={cn(
                  'numeric ml-0.5 rounded px-1.5 py-0 text-[10px]',
                  missablesMissed > 0 ? 'bg-bad-soft text-bad-strong' : 'bg-background/70 text-muted-foreground',
                )}
              >
                {missablesMissed > 0 ? `${missablesMissed} missed` : `${missablesDone}/${missables.missables.length}`}
              </span>
            </TabsTrigger>
            <TabsTrigger value="quests">
              <ScrollText />
              <span>Quest Log</span>
              <span className="numeric ml-0.5 rounded bg-background/70 px-1.5 py-0 text-[10px] text-muted-foreground">
                {quests.done}/{catCounts.all}
              </span>
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="hidden items-center gap-1.5 text-[11px] text-muted-foreground lg:flex">
          <span>Quick jump anywhere:</span>
          <Kbd>Ctrl K</Kbd>
        </div>
      </div>

      {chronicleTab === 'timeline' && <StoryTimeline />}

      {/* TAB 3: MASTER-DETAIL QUEST LOG */}
      {chronicleTab === 'quests' && (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {/* Quest Filter Bar */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-b border-border/80 bg-card/45 px-6 py-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['all', 'All', catCounts.all],
                  ['story', 'Story', catCounts.story],
                  ['mystery', 'Mysteries', catCounts.mystery],
                  ['tale', 'Tales', catCounts.tale],
                  ['collect', 'Collectibles', catCounts.collect],
                ] as const
              ).map(([id, label, count]) => {
                const active = questCat === id;
                const style = id === 'all' ? null : getQuestCategoryStyle(id);
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setQuestCat(id)}
                    className={cn(
                      'inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                      active
                        ? style
                          ? style.badgeClass
                          : 'border-brand-dim bg-brand-soft text-brand'
                        : 'border-border bg-secondary/70 text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {style?.icon}
                    <span>{label}</span>
                    <span className="numeric opacity-75">{count}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <SearchField
                value={questQuery}
                onChange={setQuestQuery}
                placeholder="Search quests or regions…"
                className="w-56 flex-none"
              />

              <ToggleGroup
                type="single"
                value={questFilter}
                onValueChange={(v) => {
                  if (v) setQuestFilter(v as 'all' | 'progress' | 'notdone' | 'done');
                }}
              >
                <ToggleGroupItem value="all">All</ToggleGroupItem>
                <ToggleGroupItem value="progress">Active</ToggleGroupItem>
                <ToggleGroupItem value="notdone">Not done</ToggleGroupItem>
                <ToggleGroupItem value="done">Done</ToggleGroupItem>
              </ToggleGroup>

              <ToggleGroup
                type="single"
                value={questOrder}
                onValueChange={(v) => {
                  if (v) setQuestOrder(v as QuestOrder);
                }}
              >
                <ToggleGroupItem value="chronological">
                  <Clock3 />
                  Chronological
                </ToggleGroupItem>
                <ToggleGroupItem value="region">
                  <MapPin />
                  By Region
                </ToggleGroupItem>
              </ToggleGroup>
            </div>
          </div>

          {/* 2-Pane Master-Detail Split */}
          <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-[420px_1fr]">
            {/* Left: Selectable Quest List */}
            <div className="scroll-thin min-h-0 overflow-y-auto border-r border-border p-4">
              {questGroups.length === 0 ? (
                <EmptyPanel icon={<CheckCircle2 />} title="No quests match this filter" />
              ) : (
                <div className="space-y-4">
                  {questGroups.map(([groupLabel, list]) => {
                    const doneInGroup = list.filter((q) => q.status === 'done').length;
                    return (
                      <div key={groupLabel} className="space-y-1.5">
                        <div className="flex items-center justify-between px-1 text-[10px] font-semibold tracking-[0.1em] text-muted-foreground uppercase">
                          <span>{groupLabel}</span>
                          <span className="numeric text-brand-dim">
                            {doneInGroup}/{list.length}
                          </span>
                        </div>
                        <div className="space-y-1">
                          {list.map((q) => {
                            const selected = selectedQuest?.id === q.id;
                            return (
                              <button
                                key={q.id}
                                type="button"
                                aria-pressed={selected}
                                onClick={() => setSelectedQuestId(q.id)}
                                className={cn(
                                  'flex w-full cursor-pointer items-start justify-between gap-2.5 rounded-lg border px-3 py-2.5 text-left text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                                  selected
                                    ? 'border-brand-dim bg-brand-soft'
                                    : 'border-border/60 bg-card/70 hover:border-border hover:bg-secondary/80',
                                )}
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span
                                      className={cn(
                                        'font-medium',
                                        selected ? 'text-brand' : q.status === 'done' && 'text-muted-foreground',
                                      )}
                                    >
                                      {q.title || q.id}
                                    </span>
                                    <QuestCategoryBadge category={q.category} label={q.categoryName} />
                                  </div>
                                  <div className="mt-1 truncate text-[11px] text-muted-foreground">
                                    {q.regionName}
                                    {q.status === 'progress' && q.currentStep ? ` · ${q.currentStep}` : ''}
                                  </div>
                                </div>
                                <Badge
                                  variant={
                                    q.status === 'done'
                                      ? 'ok'
                                      : q.status === 'progress'
                                        ? 'warn'
                                        : q.status === 'failed'
                                          ? 'bad'
                                          : 'secondary'
                                  }
                                  className="shrink-0"
                                >
                                  {q.status === 'done'
                                    ? 'Done'
                                    : q.status === 'progress'
                                      ? 'Active'
                                      : q.status === 'failed'
                                        ? 'Failed'
                                        : 'Open'}
                                </Badge>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right: Selected Quest Full Detail & Map Pins */}
            <div className="scroll-thin min-h-0 overflow-y-auto p-6">
              {selectedQuest ? (
                <div className="mx-auto max-w-2xl space-y-5">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <QuestCategoryBadge category={selectedQuest.category} label={selectedQuest.categoryName} />
                      <Badge variant="outline">{selectedQuest.regionName}</Badge>
                      <Badge
                        variant={
                          selectedQuest.status === 'done'
                            ? 'ok'
                            : selectedQuest.status === 'progress'
                              ? 'warn'
                              : selectedQuest.status === 'failed'
                                ? 'bad'
                                : 'secondary'
                        }
                      >
                        {selectedQuest.status === 'done'
                          ? 'Completed'
                          : selectedQuest.status === 'progress'
                            ? 'In progress'
                            : selectedQuest.status === 'failed'
                              ? 'Failed'
                              : 'Not started'}
                      </Badge>
                    </div>
                    <h2 className="font-heading text-xl font-semibold tracking-tight">{selectedQuest.title}</h2>
                    {selectedQuest.subtitle && (
                      <p className="border-l-2 border-brand-dim pl-3 text-xs italic text-lore">
                        {selectedQuest.subtitle}
                      </p>
                    )}
                  </div>

                  <Separator />

                  <div className="space-y-2.5">
                    <div className="text-[10.5px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                      Objectives & Steps ({selectedQuest.branches.filter((b) => b.state === 'done').length}/
                      {selectedQuest.branches.length})
                    </div>
                    <ul className="space-y-2">
                      {selectedQuest.branches.map((br) => (
                        <li
                          key={br.id}
                          className={cn(
                            'flex items-start gap-3 rounded-xl border border-border/75 bg-card/80 px-3.5 py-2.5 text-xs',
                            br.state === 'none' && 'opacity-55',
                          )}
                        >
                          <span
                            className={cn(
                              'mt-1.5 size-2 shrink-0 rounded-full border',
                              br.state === 'done' && 'border-jade bg-jade',
                              br.state === 'active' && 'border-ochre bg-ochre',
                              br.state === 'failed' && 'border-cinnabar bg-cinnabar',
                              br.state === 'none' && 'border-muted-foreground/50',
                            )}
                          />
                          <div className="min-w-0 flex-1">
                            <div className={cn(br.state === 'done' ? 'text-muted-foreground' : 'text-foreground')}>
                              {br.text || `Step ${br.id}`}
                            </div>
                            {br.details && (
                              <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{br.details}</p>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {br.taskTotal !== null && br.taskDone !== null && (
                              <Badge variant="warn" className="numeric text-[10px]">
                                {br.taskDone}/{br.taskTotal}
                              </Badge>
                            )}
                            {br.mapRegion && (
                              <Button size="xs" variant="outline" onClick={() => jumpToBranch(selectedQuest, br)}>
                                <MapPin />
                                Map
                              </Button>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {selectedQuest.missableIds.length > 0 && (
                    <div className="space-y-2 border-t border-border pt-4">
                      <div className="text-[10.5px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                        Related Missables
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {selectedQuest.missableIds.map((mid) => (
                          <Button key={mid} size="xs" variant="outline" onClick={() => openMissable(mid)}>
                            <ShieldAlert />
                            {missableNames.get(mid) ?? mid}
                          </Button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <EmptyPanel icon={<ScrollText />} title="Select a quest to inspect its steps" />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
