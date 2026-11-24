import {
  CheckCircle2,
  Circle,
  Clock3,
  Crown,
  Flag,
  Lock,
  MapPin,
  ScrollText,
  Search,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { EmptyPanel, PageHeader, Panel } from '@/components/page';
import { getQuestCategoryStyle, QuestCategoryBadge } from '@/components/quest-category-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Kbd } from '@/components/ui/kbd';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useApp } from '@/lib/store';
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

export function ChronicleScreen() {
  const overview = useApp((s) => s.overview);
  const quests = useApp((s) => s.quests);
  const missables = useApp((s) => s.missables);
  const pending = useApp((s) => s.pending);
  const highlightMissableId = useApp((s) => s.highlightMissableId);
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
  const [openQuests, setOpenQuests] = useState<Set<string>>(() => new Set());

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

  if (!quests || !missables) {
    return (
      <div className="p-8 text-center text-xs text-muted-foreground">
        Load a save to inspect Points of No Return, missables, and quests.
      </div>
    );
  }

  const busy = pending !== null;
  const ponrsPassed = missables.pointsOfNoReturn.filter((p) => p.passed).length;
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

  // Group missables by their verified PoNR gate (and surface any unlinked missables safely)
  const ponrIds = new Set(missables.pointsOfNoReturn.map((p) => p.id));
  const standaloneMissables = missables.missables.filter((m) => !ponrIds.has(m.ponr)).filter(matchesMissable);

  return (
    <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-[1380px] space-y-6 px-7 py-6 pb-12">
        <PageHeader
          title="Story Chronicle & Quest Log"
          description="Track every verified Point of No Return and missable alongside all four in-game quest categories (Story, Mysteries, Tales, Collectibles)—ordered by your save's real chronological start times or by region."
          actions={
            <ToggleGroup
              type="single"
              value={missFilter}
              onValueChange={(v) => {
                if (v) setMissFilter(v as 'all' | 'todo' | 'missed');
              }}
            >
              <ToggleGroupItem value="all">All Missables</ToggleGroupItem>
              <ToggleGroupItem value="todo">Open</ToggleGroupItem>
              <ToggleGroupItem value="missed">Missed ({missablesMissed})</ToggleGroupItem>
            </ToggleGroup>
          }
        />

        {/* Factual Summary Strip (derived directly from real save & game data) */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <SummaryCard
            label="Points of No Return"
            value={`${ponrsPassed} / ${missables.pointsOfNoReturn.length}`}
            detail={
              ponrsPassed === missables.pointsOfNoReturn.length
                ? 'All gates crossed'
                : `${missables.pointsOfNoReturn.length - ponrsPassed} still ahead`
            }
          />
          <SummaryCard
            label="Missables"
            value={`${missablesDone} / ${missables.missables.length}`}
            detail={missablesMissed > 0 ? `${missablesMissed} missed (check fixes below)` : 'None missed'}
            tone={missablesMissed > 0 ? 'bad' : missablesDone === missables.missables.length ? 'ok' : 'warn'}
          />
          <SummaryCard
            label="Story Quests"
            value={`${quests.quests.filter((q) => q.category === 'story' && q.status === 'done').length} / ${catCounts.story}`}
            detail={`${quests.quests.filter((q) => q.category === 'story' && q.status === 'progress').length} active`}
            tone="brand"
          />
          <SummaryCard
            label="Total Quests"
            value={`${quests.done} / ${catCounts.all}`}
            detail={`${quests.inProgress} in progress · ${catCounts.mystery} mysteries · ${catCounts.tale} tales`}
          />
        </div>

        {/* Two-column layout: Ending Route + Verified PoNR & Missables (Left) | Complete 4-Category Quest Log (Right) */}
        <div className="grid gap-6 xl:grid-cols-[1.08fr_0.92fr]">
          {/* Left Column: Ending Route + Chronological Points of No Return & Missables */}
          <div className="space-y-4">
            {overview && (
              <Panel
                title={
                  <span className="flex items-center gap-2">
                    <Crown className="size-4 text-brand" />
                    <span>Ending Route & World Milestones</span>
                  </span>
                }
                description="Read directly from your save's EventPipeline.GlobalTags."
                actions={
                  overview.ending.achievedEnding ? (
                    <Badge
                      variant={
                        overview.ending.achievedEndingKind === 'true'
                          ? 'ok'
                          : overview.ending.achievedEndingKind === 'alternate'
                            ? 'warn'
                            : 'secondary'
                      }
                    >
                      Ending Reached · {overview.ending.achievedEnding}
                      {overview.ending.achievedEndingKind === 'true' ? ' (True)' : ''}
                    </Badge>
                  ) : (
                    <Badge
                      variant={
                        overview.ending.projectedEndingKind === 'true'
                          ? 'ok'
                          : overview.ending.projectedEndingKind === 'alternate'
                            ? 'warn'
                            : 'secondary'
                      }
                    >
                      Projected · {overview.ending.projectedEnding}
                    </Badge>
                  )
                }
                contentClassName="space-y-4"
              >
                <div className="space-y-2">
                  {overview.ending.conditions.map((cond) => (
                    <div
                      key={cond.id}
                      className="flex items-start gap-2.5 rounded-lg border border-border/75 bg-secondary/55 px-3 py-2 text-xs"
                    >
                      {cond.met ? (
                        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-jade" />
                      ) : (
                        <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground/60" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className={cn('font-medium', cond.met ? 'text-foreground' : 'text-muted-foreground')}>
                            {cond.name}
                          </span>
                          <Badge variant={cond.met ? 'ok' : 'secondary'}>{cond.met ? 'Met' : 'Not yet'}</Badge>
                        </div>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">{cond.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="space-y-2 border-t border-border/70 pt-3">
                  <div className="flex items-center justify-between text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                    <span>World Milestones Reached</span>
                    <span className="numeric text-brand">
                      {overview.ending.milestones.filter((m) => m.reached).length}/{overview.ending.milestones.length}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {overview.ending.milestones.map((m) => (
                      <Badge
                        key={m.id}
                        variant={m.reached ? 'ok' : 'outline'}
                        className={cn(!m.reached && 'opacity-55')}
                      >
                        {m.reached ? '✓ ' : ''}
                        {m.name}
                      </Badge>
                    ))}
                  </div>
                </div>
              </Panel>
            )}

            <Panel
              title="Points of No Return & Quest Lockouts"
              description="Major Points of No Return close multiple quests or alter regions. Single-Quest Lockouts only affect one individual reward if you defeat a target before talking to its NPC."
            >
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
                          'absolute top-2 left-0 flex size-3.5 items-center justify-center rounded-full border-2 bg-card',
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
                          'rounded-xl border bg-background/55 p-3.5',
                          gateHasMissed ? 'border-cinnabar/45' : 'border-border/90',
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
                              <span className="text-xs font-semibold text-foreground">{p.name}</span>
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

                            {p.note && (
                              <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">{p.note}</p>
                            )}
                          </div>
                        </div>

                        {visible.length > 0 && (
                          <div className="mt-3 space-y-1.5 border-t border-border/60 pt-2.5">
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
                                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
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
                                    <div className="space-y-2.5 border-t border-border/60 px-3 py-2.5 pl-7 text-xs">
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
                <div className="mt-4 space-y-1.5 border-t border-border pt-3">
                  <div className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                    Other Missables
                  </div>
                  {standaloneMissables.map((m) => (
                    <div
                      key={m.id}
                      id={`missable-${m.id}`}
                      className="rounded-lg border border-border/70 bg-secondary/70 px-3 py-2 text-xs"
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
                </div>
              )}
            </Panel>
          </div>

          {/* Right Column: Complete 4-Category Quest Log (Story, Mysteries, Tales, Collectibles) */}
          <div className="space-y-4">
            <Panel
              title="Quest Log"
              description={`${filteredQuests.filter((q) => q.status === 'done').length} of ${filteredQuests.length} shown quests completed`}
              actions={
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
              }
              contentClassName="space-y-3"
            >
              {/* Official in-game quest categories */}
              <div className="flex flex-wrap gap-1.5">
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
                <div className="relative min-w-44 flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={questQuery}
                    onChange={(e) => setQuestQuery(e.target.value)}
                    placeholder="Search quests or regions…"
                    className="pl-8"
                  />
                </div>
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
              </div>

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
                        <div className="space-y-1.5">
                          {list.map((q) => {
                            const open = openQuests.has(q.id);
                            return (
                              <div key={q.id} className="rounded-lg border border-border/80 bg-secondary/75">
                                <button
                                  type="button"
                                  aria-expanded={open}
                                  onClick={() =>
                                    setOpenQuests((prev) => {
                                      const next = new Set(prev);
                                      if (next.has(q.id)) next.delete(q.id);
                                      else next.add(q.id);
                                      return next;
                                    })
                                  }
                                  className="flex w-full cursor-pointer items-start justify-between gap-3 rounded-lg px-3.5 py-2.5 text-left text-xs outline-none hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span
                                        className={cn('font-medium', q.status === 'done' && 'text-muted-foreground')}
                                      >
                                        {q.title || q.id}
                                      </span>
                                      <QuestCategoryBadge category={q.category} label={q.categoryName} />
                                    </div>
                                    <div className="mt-0.5 text-[11px] text-muted-foreground">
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

                                {open && (
                                  <div className="space-y-2 border-t border-border/60 px-3.5 py-2.5 text-xs">
                                    {q.subtitle && <div className="italic text-muted-foreground">{q.subtitle}</div>}
                                    <ul className="space-y-1.5">
                                      {q.branches.map((br) => (
                                        <li
                                          key={br.id}
                                          className={cn('flex items-start gap-2', br.state === 'none' && 'opacity-50')}
                                        >
                                          <span
                                            className={cn(
                                              'mt-1.5 size-2 shrink-0 rounded-full border',
                                              br.state === 'done' && 'border-jade bg-jade',
                                              br.state === 'active' && 'border-ochre bg-ochre',
                                              br.state === 'none' && 'border-muted-foreground/50',
                                            )}
                                          />
                                          <span
                                            className={cn(
                                              'min-w-0 flex-1',
                                              br.state === 'done' && 'text-muted-foreground',
                                            )}
                                          >
                                            {br.text || `Step ${br.id}`}
                                          </span>
                                          {br.mapRegion && (
                                            <Button size="xs" variant="ghost" onClick={() => jumpToBranch(q, br)}>
                                              <MapPin />
                                              Map
                                            </Button>
                                          )}
                                        </li>
                                      ))}
                                    </ul>

                                    {q.missableIds.length > 0 && (
                                      <div className="flex flex-wrap gap-1 pt-1">
                                        {q.missableIds.map((mid) => (
                                          <button
                                            key={mid}
                                            type="button"
                                            onClick={() => openMissable(mid)}
                                            className="cursor-pointer rounded border border-brand-dim/50 bg-brand-soft px-2 py-0.5 text-[10px] text-brand outline-none hover:border-brand focus-visible:ring-2 focus-visible:ring-ring"
                                          >
                                            Linked missable: {mid} →
                                          </button>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Panel>

            <div className="flex items-center gap-2 rounded-xl border border-border/70 bg-card/60 px-4 py-3 text-xs text-muted-foreground">
              <ScrollText className="size-4 shrink-0 text-brand" />
              <span>
                Tip: press <Kbd>Ctrl K</Kbd> anytime to jump straight to any region, quest, collectible, or missable.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  detail,
  tone,
}: {
  label: string;
  value: string;
  detail: string;
  tone?: 'brand' | 'ok' | 'warn' | 'bad';
}) {
  return (
    <div className="rounded-xl border border-border bg-card/85 p-3.5 shadow-xs">
      <div className="text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">{label}</div>
      <div
        className={cn(
          'numeric mt-1 font-heading text-lg font-semibold',
          tone === 'brand' && 'text-brand',
          tone === 'ok' && 'text-jade',
          tone === 'warn' && 'text-ochre',
          tone === 'bad' && 'text-cinnabar',
        )}
      >
        {value}
      </div>
      <div className="mt-0.5 text-[11px] text-muted-foreground">{detail}</div>
    </div>
  );
}
