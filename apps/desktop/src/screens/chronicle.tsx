import { CheckCircle2, Circle, Clock3, Crown, Flag, Lock, MapPin, ScrollText, ShieldAlert, Wrench } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { SearchField } from '@/components/fields';
import { EmptyPanel, Panel } from '@/components/page';
import { QuestCategoryBadge, getQuestCategoryStyle } from '@/components/quest-category-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Kbd } from '@/components/ui/kbd';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { type ChronicleTab, useApp } from '@/lib/store';
import type { MissableItemView, QuestItemView } from '@/lib/types';
import { cn } from '@/lib/utils';

type QuestCatFilter = 'all' | 'story' | 'mystery' | 'tale' | 'collect';
type QuestOrder = 'chronological' | 'region';

const MISS_LABEL: Record<MissableItemView['status'], string> = {
  done: 'Done',
  ready: 'Ready',
  missed: 'Missed',
  open: 'Still possible',
  todo: 'Not done',
  late: 'Past deadline?',
};

const ENDING_CARDS = [
  {
    id: 'true' as const,
    name: 'Final Battle',
    subtitle: 'True / Perfect Ending',
    requirement:
      "Complete Secrets at the Heart of the Lake and all 5 Lóng Pillar trials (Bloodline Awakening) before crossing Inanis's warning in Mount Soulrend.",
  },
  {
    id: 'alternate' as const,
    name: "Lóng's Roar",
    subtitle: 'Alternate Ending',
    requirement: 'Complete Secrets at the Heart of the Lake while leaving at least one Lóng Pillar trial incomplete.',
  },
  {
    id: 'default' as const,
    name: 'Annihilation',
    subtitle: 'Default Ending',
    requirement: 'Reach the Mount Soulrend finale without completing Secrets at the Heart of the Lake.',
  },
];

export function ChronicleScreen() {
  const overview = useApp((s) => s.overview);
  const quests = useApp((s) => s.quests);
  const missables = useApp((s) => s.missables);
  const pending = useApp((s) => s.pending);
  const chronicleTab = useApp((s) => s.chronicleTab);
  const setChronicleTab = useApp((s) => s.setChronicleTab);
  const highlightMissableId = useApp((s) => s.highlightMissableId);
  const selectedQuestId = useApp((s) => s.selectedQuestId);
  const setSelectedQuestId = useApp((s) => s.setSelectedQuestId);
  const focusQuestPin = useApp((s) => s.focusQuestPin);
  const focusOnMap = useApp((s) => s.focusOnMap);
  const openMissable = useApp((s) => s.openMissable);
  const applyMissableFix = useApp((s) => s.applyMissableFix);

  const [missFilter, setMissFilter] = useState<'all' | 'todo' | 'missed'>('all');
  const [questCat, setQuestCat] = useState<QuestCatFilter>('all');
  const [questFilter, setQuestFilter] = useState<'all' | 'progress' | 'notdone' | 'done'>('all');
  const [questOrder, setQuestOrder] = useState<QuestOrder>('chronological');
  const [questQuery, setQuestQuery] = useState('');
  const [openMissables, setOpenMissables] = useState<Set<string>>(() => new Set());

  const missableNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of missables?.missables ?? []) {
      map.set(m.id, m.name);
    }
    return map;
  }, [missables]);

  useEffect(() => {
    if (!highlightMissableId || !missables) return;
    const item = missables.missables.find((m) => m.id === highlightMissableId);
    if (!item) return;
    setMissFilter('all');
    setOpenMissables((prev) => new Set(prev).add(item.id));
    setTimeout(() => {
      document.getElementById(`missable-${item.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  }, [highlightMissableId, missables]);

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

  const busy = pending !== null;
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

  function matchesMissable(m: MissableItemView): boolean {
    if (missFilter === 'all') return true;
    if (missFilter === 'missed') return m.status === 'missed' || m.status === 'late';
    return m.status !== 'done';
  }

  const ponrIds = new Set(missables.pointsOfNoReturn.map((p) => p.id));
  const standaloneMissables = missables.missables.filter((m) => !ponrIds.has(m.ponr)).filter(matchesMissable);

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background">
      {/* Focused Sub-Navigation Bar (3 clean shadcn Tabs) */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border bg-card/75 px-6 py-2">
        <Tabs value={chronicleTab} onValueChange={(v) => setChronicleTab(v as ChronicleTab)}>
          <TabsList>
            <TabsTrigger value="endings">
              <Crown />
              <span>Endings & Milestones</span>
              {overview && (
                <span className="ml-0.5 rounded bg-background/70 px-1.5 py-0 text-[10px] text-foreground/85">
                  {overview.ending.achievedEnding ?? overview.ending.projectedEnding}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="missables">
              <ShieldAlert />
              <span>Missables & PoNRs</span>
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

      {/* TAB 1: ENDINGS & WORLD MILESTONES */}
      {chronicleTab === 'endings' && overview && (
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[1220px] space-y-6 px-7 py-6 pb-12">
            {/* 3 Side-by-Side Ending Route Cards */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h1 className="font-heading text-xl font-semibold tracking-tight">Ending Route & Conditions</h1>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Evaluated directly from your save&apos;s <span className="font-mono">EventPipeline.GlobalTags</span>
                    .
                  </p>
                </div>
                <Badge
                  variant={
                    (overview.ending.achievedEndingKind ?? overview.ending.projectedEndingKind) === 'true'
                      ? 'ok'
                      : (overview.ending.achievedEndingKind ?? overview.ending.projectedEndingKind) === 'alternate'
                        ? 'warn'
                        : 'secondary'
                  }
                >
                  {overview.ending.achievedEnding
                    ? `Ending Reached · ${overview.ending.achievedEnding}`
                    : `Current Route · ${overview.ending.projectedEnding}`}
                </Badge>
              </div>

              <div className="grid gap-3.5 md:grid-cols-3">
                {ENDING_CARDS.map((card) => {
                  const reached = overview.ending.achievedEndingKind === card.id;
                  const projected = !overview.ending.achievedEnding && overview.ending.projectedEndingKind === card.id;
                  const highlighted = reached || projected;

                  return (
                    <Card
                      key={card.id}
                      className={cn(
                        'transition-colors',
                        reached && 'border-jade bg-ok-soft/35',
                        projected && 'border-brand-dim bg-brand-soft/65',
                        !highlighted && 'opacity-70',
                      )}
                    >
                      <CardHeader className="pb-2.5">
                        <div>
                          <CardTitle className="flex items-center gap-2 text-sm">
                            <span>{card.name}</span>
                          </CardTitle>
                          <CardDescription>{card.subtitle}</CardDescription>
                        </div>
                        {reached && <Badge variant="ok">Reached</Badge>}
                        {projected && <Badge variant="default">Current Route</Badge>}
                      </CardHeader>
                      <CardContent className="pt-3 text-xs leading-relaxed text-muted-foreground">
                        {card.requirement}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </div>

            {/* Inanis's Ending Conditions Checklist */}
            <Panel
              title="Inanis & Story Ending Flags"
              description="These flags determine which ending plays when you cross Mount Soulrend."
              contentClassName="grid gap-3 md:grid-cols-3"
            >
              {overview.ending.conditions.map((cond) => (
                <div
                  key={cond.id}
                  className={cn(
                    'flex flex-col justify-between gap-2.5 rounded-xl border p-3.5 text-xs',
                    cond.met ? 'border-ok/35 bg-ok-soft/25' : 'border-border bg-secondary/55',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2">
                      {cond.met ? (
                        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-jade" />
                      ) : (
                        <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground/60" />
                      )}
                      <span className="font-semibold text-foreground">{cond.name}</span>
                    </div>
                    <Badge variant={cond.met ? 'ok' : 'secondary'}>{cond.met ? 'Met' : 'Pending'}</Badge>
                  </div>
                  <p className="text-[11px] leading-relaxed text-muted-foreground">{cond.detail}</p>
                </div>
              ))}
            </Panel>

            {/* World Milestones Progression Grid */}
            <Panel
              title="World Milestones Reached"
              description="Verified zone and world-state transition tags recorded in this save."
              actions={
                <span className="numeric text-xs font-semibold text-brand">
                  {overview.ending.milestones.filter((m) => m.reached).length} / {overview.ending.milestones.length}
                </span>
              }
              contentClassName="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4"
            >
              {overview.ending.milestones.map((m, idx) => (
                <div
                  key={m.id}
                  className={cn(
                    'flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs',
                    m.reached
                      ? 'border-ok/35 bg-ok-soft/25 text-foreground'
                      : 'border-border bg-secondary/45 text-muted-foreground opacity-65',
                  )}
                >
                  <span
                    className={cn(
                      'numeric flex size-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold',
                      m.reached
                        ? 'border-jade bg-ok-soft text-jade'
                        : 'border-border bg-background text-muted-foreground',
                    )}
                  >
                    {m.reached ? '✓' : idx + 1}
                  </span>
                  <span className="truncate font-medium">{m.name}</span>
                </div>
              ))}
            </Panel>
          </div>
        </div>
      )}

      {/* TAB 2: MISSABLES & POINTS OF NO RETURN */}
      {chronicleTab === 'missables' && (
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[1040px] space-y-5 px-7 py-6 pb-12">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h1 className="font-heading text-xl font-semibold tracking-tight">
                  Points of No Return & Quest Lockouts
                </h1>
                <p className="mt-0.5 max-w-2xl text-xs text-muted-foreground">
                  Major Points of No Return close multiple quests or alter regions. Single-Quest Lockouts only affect
                  one individual reward if a target is defeated before talking to its NPC.
                </p>
              </div>
              <ToggleGroup
                type="single"
                value={missFilter}
                onValueChange={(v) => {
                  if (v) setMissFilter(v as 'all' | 'todo' | 'missed');
                }}
              >
                <ToggleGroupItem value="all">All ({missables.missables.length})</ToggleGroupItem>
                <ToggleGroupItem value="todo">Open</ToggleGroupItem>
                <ToggleGroupItem value="missed">Missed ({missablesMissed})</ToggleGroupItem>
              </ToggleGroup>
            </div>

            <div className="pbz-timeline">
              {missables.pointsOfNoReturn.map((p) => {
                const items = missables.missables.filter((m) => m.ponr === p.id);
                const visible = items.filter(matchesMissable);
                const left = items.filter((m) => m.status !== 'done').length;
                const missedCount = items.filter((m) => m.status === 'missed' || m.status === 'late').length;
                if (missFilter !== 'all' && visible.length === 0) return null;

                const gateHasMissed = p.passed && missedCount > 0;
                const gateAllClear = p.passed && missedCount === 0;

                return (
                  <div key={p.id} className="relative pb-5 pl-7 last:pb-1">
                    <span
                      className={cn(
                        'absolute top-3 left-0 flex size-3.5 items-center justify-center rounded-full border-2 bg-card',
                        gateHasMissed && 'border-cinnabar bg-bad-soft',
                        gateAllClear && 'border-muted-foreground/60 bg-secondary',
                        !p.passed && left > 0 && 'border-ochre bg-warn-soft',
                        !p.passed && left === 0 && 'border-jade bg-ok-soft',
                      )}
                    >
                      {gateHasMissed && <span className="size-1.5 rounded-full bg-cinnabar" />}
                      {!p.passed && left > 0 && <span className="size-1.5 rounded-full bg-ochre" />}
                      {!p.passed && left === 0 && <span className="size-1.5 rounded-full bg-jade" />}
                    </span>

                    <div
                      className={cn(
                        'rounded-xl border bg-card/85 p-4 shadow-xs',
                        gateHasMissed ? 'border-cinnabar/45' : 'border-border',
                      )}
                    >
                      <div className="flex items-start gap-2.5">
                        {gateHasMissed ? (
                          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-cinnabar" />
                        ) : gateAllClear ? (
                          <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                        ) : p.minor ? (
                          <Flag className="mt-0.5 size-4 shrink-0 text-ochre" />
                        ) : (
                          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-ochre" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-foreground">{p.name}</span>
                            {p.minor && (
                              <Badge variant="outline" className="text-[10px]">
                                Quest Lockout
                              </Badge>
                            )}
                            {gateHasMissed ? (
                              <Badge variant="bad">Passed · {missedCount} missed</Badge>
                            ) : gateAllClear ? (
                              <Badge variant="secondary">Passed</Badge>
                            ) : left > 0 ? (
                              <Badge variant="warn">Ahead · {left} open</Badge>
                            ) : (
                              <Badge variant="ok">Ahead · All set</Badge>
                            )}
                            {items.length > 0 && (
                              <span className="numeric text-[11px] text-muted-foreground">
                                {items.length - left}/{items.length} done
                              </span>
                            )}
                          </div>

                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                            <span>{p.region}</span>
                            {p.chapter && (
                              <span>
                                · Around <span className="text-foreground/85">{p.chapter}</span>
                                {p.chapterNext ? ` → ${p.chapterNext}` : ''}
                              </span>
                            )}
                          </div>

                          {p.note && <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{p.note}</p>}
                        </div>
                      </div>

                      {visible.length > 0 && (
                        <div className="mt-3.5 space-y-1.5 border-t border-border/70 pt-3">
                          {visible.map((m) => {
                            const open = openMissables.has(m.id);
                            const highlighted = highlightMissableId === m.id;
                            return (
                              <div
                                key={m.id}
                                id={`missable-${m.id}`}
                                className={cn(
                                  'rounded-lg border bg-secondary/70 transition-colors',
                                  highlighted ? 'border-brand ring-1 ring-brand/40' : 'border-border/60',
                                )}
                              >
                                <button
                                  type="button"
                                  aria-expanded={open}
                                  onClick={() =>
                                    setOpenMissables((prev) => {
                                      const next = new Set(prev);
                                      if (next.has(m.id)) next.delete(m.id);
                                      else next.add(m.id);
                                      return next;
                                    })
                                  }
                                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3.5 py-2.5 text-left text-xs outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  <span
                                    className={cn(
                                      'size-2 shrink-0 rounded-full',
                                      m.status === 'done' && 'bg-jade',
                                      m.status === 'missed' && 'bg-cinnabar',
                                      m.status === 'late' && 'border-[1.5px] border-cinnabar',
                                      (m.status === 'open' || m.status === 'ready') && 'bg-ochre',
                                      m.status === 'todo' && 'bg-muted-foreground/60',
                                    )}
                                  />
                                  <span
                                    className={cn(
                                      'min-w-0 flex-1 font-medium',
                                      m.status === 'done' && 'text-muted-foreground',
                                    )}
                                  >
                                    {m.name}
                                  </span>
                                  {m.progressTotal !== null && m.progressCurrent !== null && (
                                    <span className="numeric shrink-0 rounded bg-background/70 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                                      {m.progressCurrent}/{m.progressTotal}
                                      {m.progressLabel ? ` ${m.progressLabel}` : ''}
                                    </span>
                                  )}
                                  <Badge
                                    variant={
                                      m.status === 'done'
                                        ? 'ok'
                                        : m.status === 'missed'
                                          ? 'bad'
                                          : m.status === 'ready' || m.status === 'late'
                                            ? 'warn'
                                            : 'secondary'
                                    }
                                  >
                                    {MISS_LABEL[m.status]}
                                  </Badge>
                                </button>

                                {open && (
                                  <div className="space-y-2.5 border-t border-border/60 px-3.5 py-3 pl-8 text-xs">
                                    {m.before && (
                                      <div className="text-[11px] text-muted-foreground">
                                        <span className="font-medium text-foreground/80">Deadline:</span> Before{' '}
                                        {m.before}
                                      </div>
                                    )}
                                    <p className="leading-relaxed text-foreground/85">{m.how}</p>
                                    {m.statusNote && (
                                      <div className="rounded-md bg-warn-soft px-2.5 py-1.5 text-[11px] text-warn-strong">
                                        {m.statusNote}
                                      </div>
                                    )}
                                    {m.rewards.length > 0 && (
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="text-[11px] text-muted-foreground">Rewards:</span>
                                        {m.rewards.map((r) => (
                                          <Badge key={r.id} variant={r.owned ? 'ok' : 'outline'}>
                                            {r.owned ? '✓ ' : ''}
                                            {r.name}
                                          </Badge>
                                        ))}
                                      </div>
                                    )}
                                    {m.canFix && m.fixText && (
                                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-brand-dim/60 bg-brand-soft p-2.5">
                                        <span className="text-[11px] text-brand">{m.fixText}</span>
                                        <Button
                                          size="xs"
                                          disabled={busy}
                                          onClick={() => void applyMissableFix(m.id, m.name)}
                                        >
                                          <Wrench />
                                          Apply fix
                                        </Button>
                                      </div>
                                    )}
                                    {!m.canFix && m.noFixNote && m.status !== 'done' && (
                                      <div className="rounded-md border border-border/70 bg-background/60 px-2.5 py-1.5 text-[11px] text-muted-foreground">
                                        {m.noFixNote}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {standaloneMissables.length > 0 && (
              <Panel title="Other Missables" contentClassName="space-y-2">
                {standaloneMissables.map((m) => (
                  <div
                    key={m.id}
                    id={`missable-${m.id}`}
                    className="rounded-lg border border-border/70 bg-secondary/70 px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{m.name}</span>
                      <Badge variant={m.status === 'done' ? 'ok' : m.status === 'missed' ? 'bad' : 'warn'}>
                        {MISS_LABEL[m.status]}
                      </Badge>
                    </div>
                    <p className="mt-1 text-[11px] text-muted-foreground">{m.how}</p>
                  </div>
                ))}
              </Panel>
            )}
          </div>
        </div>
      )}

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
