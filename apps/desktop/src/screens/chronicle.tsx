import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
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
import { STORY_ACTS } from '@/lib/story';
import type { MissableItemView, PonrView, QuestItemView } from '@/lib/types';
import { cn } from '@/lib/utils';

const MISS_LABEL: Record<MissableItemView['status'], string> = {
  done: 'Done',
  ready: 'Ready',
  missed: 'Missed',
  open: 'Still possible',
  todo: 'Not done',
  late: 'Past deadline?',
};

export function ChronicleScreen() {
  const quests = useApp((s) => s.quests);
  const missables = useApp((s) => s.missables);
  const pending = useApp((s) => s.pending);
  const highlightMissableId = useApp((s) => s.highlightMissableId);
  const focusQuestPin = useApp((s) => s.focusQuestPin);
  const focusOnMap = useApp((s) => s.focusOnMap);
  const applyMissableFix = useApp((s) => s.applyMissableFix);

  const [selectedAct, setSelectedAct] = useState<'all' | string>('all');
  const [missFilter, setMissFilter] = useState<'all' | 'todo' | 'missed'>('all');
  const [questCat, setQuestCat] = useState<'all' | 'mystery' | 'tale' | 'collect'>('all');
  const [questFilter, setQuestFilter] = useState<'all' | 'progress' | 'notdone' | 'done'>('all');
  const [questQuery, setQuestQuery] = useState('');
  const [openChapters, setOpenChapters] = useState<Set<string>>(() => new Set());
  const [openMissables, setOpenMissables] = useState<Set<string>>(() => new Set());
  const [openQuests, setOpenQuests] = useState<Set<string>>(() => new Set());

  const questById = useMemo(() => {
    const map = new Map<string, QuestItemView>();
    for (const q of quests?.quests ?? []) map.set(q.id, q);
    return map;
  }, [quests]);

  const ponrById = useMemo(() => {
    const map = new Map<string, PonrView>();
    for (const p of missables?.pointsOfNoReturn ?? []) map.set(p.id, p);
    return map;
  }, [missables]);

  useEffect(() => {
    if (!highlightMissableId || !missables) return;
    const item = missables.missables.find((m) => m.id === highlightMissableId);
    if (!item) return;
    setSelectedAct('all');
    setMissFilter('all');
    setOpenMissables((prev) => new Set(prev).add(item.id));
    setTimeout(() => {
      document.getElementById(`missable-${item.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  }, [highlightMissableId, missables]);

  const currentChapterId = useMemo(() => {
    const all = STORY_ACTS.flatMap((a) => a.chapters);
    const active = all.find((c) => questById.get(c.questId)?.status === 'progress');
    if (active) return active.questId;
    return all.find((c) => questById.get(c.questId)?.status !== 'done')?.questId ?? null;
  }, [questById]);

  const visibleActs = useMemo(
    () => (selectedAct === 'all' ? STORY_ACTS : STORY_ACTS.filter((a) => a.id === selectedAct)),
    [selectedAct],
  );

  const sideQuestCounts = useMemo(() => {
    const allowedRegions =
      selectedAct === 'all' ? null : new Set(STORY_ACTS.find((a) => a.id === selectedAct)?.regions ?? []);
    const base = (quests?.quests ?? []).filter(
      (q) => q.category !== 'story' && (!allowedRegions || !q.region || allowedRegions.has(q.region)),
    );
    return {
      all: base.length,
      mystery: base.filter((q) => q.category === 'mystery').length,
      tale: base.filter((q) => q.category === 'tale').length,
      collect: base.filter((q) => q.category === 'collect').length,
    };
  }, [quests, selectedAct]);

  const sideQuests = useMemo(() => {
    if (!quests) return [];
    const allowedRegions =
      selectedAct === 'all' ? null : new Set(STORY_ACTS.find((a) => a.id === selectedAct)?.regions ?? []);
    const needle = questQuery.trim().toLowerCase();
    return quests.quests.filter((q) => {
      if (q.category === 'story') return false;
      if (questCat !== 'all' && q.category !== questCat) return false;
      if (allowedRegions && q.region && !allowedRegions.has(q.region)) return false;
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
  }, [questCat, questFilter, questQuery, quests, selectedAct]);

  if (!quests || !missables) {
    return (
      <div className="p-8 text-center text-xs text-muted-foreground">Load a save to inspect the Story Chronicle.</div>
    );
  }

  const busy = pending !== null;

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

  return (
    <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-[1380px] space-y-6 px-7 py-6 pb-12">
        <PageHeader
          title="Story Chronicle & Quest Log"
          description="Follow Phantom Blade Zero's 3-chapter main story alongside every Point of No Return, missable quest step, and regional side quest—click Map on any step to drop an exact pin on the region painting."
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
              <ToggleGroupItem value="missed">Missed</ToggleGroupItem>
            </ToggleGroup>
          }
        />

        {/* Horizontal 3-Act Progression Bar */}
        <div className="grid gap-3 md:grid-cols-4">
          <button
            type="button"
            aria-pressed={selectedAct === 'all'}
            onClick={() => setSelectedAct('all')}
            className={cn(
              'flex cursor-pointer flex-col justify-between rounded-xl border p-3.5 text-left outline-none transition-all focus-visible:ring-2 focus-visible:ring-ring',
              selectedAct === 'all'
                ? 'border-brand-dim bg-brand-soft'
                : 'border-border bg-card/80 hover:border-brand-dim/60',
            )}
          >
            <div className="text-[10px] font-semibold tracking-[0.12em] text-brand uppercase">Full Journey</div>
            <div className="mt-1 font-heading text-sm font-semibold">All Chapters</div>
            <div className="numeric mt-1 text-[11px] text-muted-foreground">
              {quests.done}/{quests.quests.length} total quests done
            </div>
          </button>

          {STORY_ACTS.map((act) => {
            const doneCh = act.chapters.filter((c) => questById.get(c.questId)?.status === 'done').length;
            const hasCurrent = act.chapters.some((c) => c.questId === currentChapterId);
            const selected = selectedAct === act.id;
            const full = doneCh === act.chapters.length;
            return (
              <button
                key={act.id}
                type="button"
                aria-pressed={selected}
                onClick={() => setSelectedAct(act.id)}
                className={cn(
                  'flex cursor-pointer flex-col justify-between rounded-xl border p-3.5 text-left outline-none transition-all focus-visible:ring-2 focus-visible:ring-ring',
                  selected ? 'border-brand-dim bg-brand-soft' : 'border-border bg-card/80 hover:border-brand-dim/60',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold tracking-[0.12em] text-brand uppercase">
                    {act.actLabel}
                  </span>
                  {hasCurrent ? (
                    <Badge variant="default" className="px-1.5 py-0 text-[9.5px]">
                      Current
                    </Badge>
                  ) : full ? (
                    <Badge variant="ok" className="px-1.5 py-0 text-[9.5px]">
                      Complete
                    </Badge>
                  ) : null}
                </div>
                <div className="mt-1 font-heading text-xs leading-snug font-semibold">{act.title}</div>
                <div className="numeric mt-1 text-[11px] text-muted-foreground">
                  {doneCh}/{act.chapters.length} main quests
                </div>
              </button>
            );
          })}
        </div>

        {/* Two-column layout: Chronological Story + PoNRs (Left) | Side Mysteries, Tales & Collectibles (Right) */}
        <div className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
          {/* Left Column: Chronological Story Chapters + PoNR Gates */}
          <div className="space-y-6">
            {visibleActs.map((act) => (
              <Panel
                key={act.id}
                title={
                  <span className="flex items-center gap-2">
                    <span className="rounded border border-brand-dim/60 bg-brand-soft px-1.5 py-0.5 text-[10px] tracking-wider text-brand uppercase">
                      {act.actLabel}
                    </span>
                    <span>{act.title}</span>
                  </span>
                }
              >
                <div className="pbz-timeline">
                  {act.chapters.map((ch) => {
                    const q = questById.get(ch.questId);
                    const isCurrent = currentChapterId === ch.questId;
                    const chOpen = openChapters.has(ch.questId) || isCurrent;
                    const st = q?.status ?? 'todo';
                    const ponrs = ch.ponrIds.map((id) => ponrById.get(id)).filter((p): p is PonrView => Boolean(p));

                    return (
                      <div key={ch.questId} className="relative pb-5 pl-7 last:pb-1">
                        <span
                          className={cn(
                            'absolute top-1.5 left-0 flex size-3.5 items-center justify-center rounded-full border-2 bg-card',
                            st === 'done' && 'border-jade bg-ok-soft',
                            isCurrent && 'border-brand bg-brand-soft shadow-[0_0_0_4px_rgba(217,185,106,0.2)]',
                            st !== 'done' && !isCurrent && 'border-muted-foreground/50',
                          )}
                        >
                          {st === 'done' && <span className="size-1.5 rounded-full bg-jade" />}
                          {isCurrent && <span className="size-1.5 rounded-full bg-brand" />}
                        </span>

                        <div
                          className={cn(
                            'rounded-xl border transition-colors',
                            isCurrent ? 'border-brand-dim bg-brand-soft' : 'border-border bg-secondary/75',
                          )}
                        >
                          <button
                            type="button"
                            aria-expanded={chOpen}
                            onClick={() =>
                              setOpenChapters((prev) => {
                                const next = new Set(prev);
                                if (next.has(ch.questId)) next.delete(ch.questId);
                                else next.add(ch.questId);
                                return next;
                              })
                            }
                            className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-4 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className={cn('font-heading text-sm font-semibold', isCurrent && 'text-brand')}>
                                  {q?.title ?? ch.questId}
                                </span>
                                {isCurrent && <Badge variant="default">Current Chapter</Badge>}
                                <Badge variant={st === 'done' ? 'ok' : st === 'progress' ? 'warn' : 'secondary'}>
                                  {st === 'done' ? 'Done' : st === 'progress' ? 'In progress' : 'Upcoming'}
                                </Badge>
                              </div>
                              <div className="mt-0.5 text-[11px] text-muted-foreground">
                                {ch.regionName}
                                {q?.currentStep && st === 'progress' ? ` · ${q.currentStep}` : ''}
                              </div>
                            </div>
                            {chOpen ? (
                              <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
                            ) : (
                              <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                            )}
                          </button>

                          {chOpen && q && (
                            <div className="space-y-2 border-t border-border/60 px-4 py-3 text-xs">
                              {q.subtitle && <div className="italic text-muted-foreground">{q.subtitle}</div>}
                              <ul className="space-y-1.5">
                                {q.branches.map((br) => (
                                  <li
                                    key={br.id}
                                    className={cn('flex items-start gap-2.5', br.state === 'none' && 'opacity-50')}
                                  >
                                    <span
                                      className={cn(
                                        'mt-1.5 size-2 shrink-0 rounded-full border',
                                        br.state === 'done' && 'border-jade bg-jade',
                                        br.state === 'active' && 'border-ochre bg-ochre',
                                        br.state === 'none' && 'border-[#5b616b]',
                                      )}
                                    />
                                    <span
                                      className={cn('min-w-0 flex-1', br.state === 'done' && 'text-muted-foreground')}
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
                            </div>
                          )}
                        </div>

                        {/* PoNR Gates anchored to this chapter */}
                        {ponrs.map((p) => {
                          const items = missables.missables.filter((m) => m.ponr === p.id);
                          const visible = items.filter(matchesMissable);
                          const left = items.filter((m) => m.status !== 'done').length;
                          const missedCount = items.filter((m) => m.status === 'missed' || m.status === 'late').length;
                          if (missFilter !== 'all' && visible.length === 0) return null;

                          const gateHasMissed = p.passed && missedCount > 0;
                          const gateAllClear = p.passed && missedCount === 0;

                          return (
                            <div
                              key={p.id}
                              className={cn(
                                'mt-2.5 rounded-xl border bg-background/55 p-3.5',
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
                                  {p.note && <p className="mt-1 text-[11px] text-muted-foreground">{p.note}</p>}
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
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </Panel>
            ))}
          </div>

          {/* Right Column: Side Mysteries, Tales & Collectibles */}
          <div className="space-y-4">
            <Panel
              title="Mysteries, Tales & Collectibles"
              description={`${sideQuests.filter((q) => q.status === 'done').length} of ${sideQuests.length} shown quests completed`}
              contentClassName="space-y-3"
            >
              {/* Official in-game quest category split: Mysteries / Tales / Collectibles */}
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['all', 'All', sideQuestCounts.all],
                    ['mystery', 'Mysteries', sideQuestCounts.mystery],
                    ['tale', 'Tales', sideQuestCounts.tale],
                    ['collect', 'Collectibles', sideQuestCounts.collect],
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
                    placeholder="Search side quests…"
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

              {sideQuests.length === 0 ? (
                <EmptyPanel icon={<CheckCircle2 />} title="No side quests match this filter" />
              ) : (
                <div className="space-y-1.5">
                  {sideQuests.map((q) => {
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
                              <span className={cn('font-medium', q.status === 'done' && 'text-muted-foreground')}>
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
                                      br.state === 'none' && 'border-[#5b616b]',
                                    )}
                                  />
                                  <span
                                    className={cn('min-w-0 flex-1', br.state === 'done' && 'text-muted-foreground')}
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
                          </div>
                        )}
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
