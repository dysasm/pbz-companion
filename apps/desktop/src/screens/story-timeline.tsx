import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Crown,
  Lock,
  MapPin,
  Navigation,
  ScrollText,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useApp } from '@/lib/store';
import type { EndingStatusView, MissableItemView, PonrView, QuestItemView, WorldMilestoneView } from '@/lib/types';
import { cn } from '@/lib/utils';

type Filter = 'all' | 'open' | 'missed';

const MISS_LABEL: Record<MissableItemView['status'], string> = {
  done: 'Done',
  ready: 'Ready',
  missed: 'Missed',
  open: 'Still possible',
  todo: 'Not done',
  late: 'Past deadline?',
};

const ENDINGS = [
  {
    id: 'true' as const,
    name: 'Final Battle',
    subtitle: 'True ending',
    requirement: 'Secrets at the Heart of the Lake and all 5 Lóng Pillar trials, before crossing Inanis’s warning.',
  },
  {
    id: 'alternate' as const,
    name: 'Lóng’s Roar',
    subtitle: 'Alternate ending',
    requirement: 'Secrets at the Heart of the Lake, with at least one Lóng Pillar trial left undone.',
  },
  {
    id: 'default' as const,
    name: 'Annihilation',
    subtitle: 'Default ending',
    requirement: 'Reach the finale without finishing Secrets at the Heart of the Lake.',
  },
];

function isMissed(m: MissableItemView): boolean {
  return m.status === 'missed' || m.status === 'late';
}

function matches(filter: Filter, m: MissableItemView): boolean {
  if (filter === 'missed') return isMissed(m);
  if (filter === 'open') return m.status !== 'done' && !isMissed(m);
  return true;
}

/**
 * The Story Chronicle's main view: every point of no return in story order, centred on
 * where the save is now. Passed gates fold to one line (keeping anything missed and its
 * fix in view), the next gate opens as a checklist of what is still open before it, later
 * gates stay folded, and the ending is the last stop.
 */
export function StoryTimeline() {
  const overview = useApp((s) => s.overview);
  const quests = useApp((s) => s.quests);
  const missables = useApp((s) => s.missables);
  const pending = useApp((s) => s.pending);
  const highlightMissableId = useApp((s) => s.highlightMissableId);
  const chronicleAnchor = useApp((s) => s.chronicleAnchor);
  const clearChronicleAnchor = useApp((s) => s.clearChronicleAnchor);
  const applyMissableFix = useApp((s) => s.applyMissableFix);
  const openQuestInChronicle = useApp((s) => s.openQuestInChronicle);
  const focusQuestPin = useApp((s) => s.focusQuestPin);
  const focusOnMap = useApp((s) => s.focusOnMap);

  const [filter, setFilter] = useState<Filter>('all');
  const [gateOpen, setGateOpen] = useState<Record<string, boolean>>({});
  const [showPassed, setShowPassed] = useState(false);
  const [openItems, setOpenItems] = useState<Set<string>>(() => new Set());

  const ponrs = missables?.pointsOfNoReturn ?? [];
  const items = missables?.missables ?? [];
  const nextGate = ponrs.find((p) => !p.passed) ?? null;
  const passedCount = ponrs.filter((p) => p.passed).length;

  const questByMissable = useMemo(() => {
    const map = new Map<string, QuestItemView>();
    for (const q of quests?.quests ?? []) {
      for (const id of q.missableIds) if (!map.has(id)) map.set(id, q);
    }
    return map;
  }, [quests]);

  // Deep links (search palette, dashboard, quest log) open the item's gate and scroll to it.
  useEffect(() => {
    if (!highlightMissableId) return;
    const item = items.find((m) => m.id === highlightMissableId);
    if (!item) return;
    setFilter('all');
    setGateOpen((prev) => ({ ...prev, [item.ponr]: true }));
    if (ponrs.some((p) => p.id === item.ponr && p.passed)) setShowPassed(true);
    setOpenItems((prev) => new Set(prev).add(item.id));
    const timer = setTimeout(() => {
      document.getElementById(`missable-${item.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
    return () => clearTimeout(timer);
  }, [highlightMissableId, items, ponrs]);

  useEffect(() => {
    if (chronicleAnchor !== 'ending') return;
    const timer = setTimeout(() => {
      document.getElementById('story-ending')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      clearChronicleAnchor();
    }, 60);
    return () => clearTimeout(timer);
  }, [chronicleAnchor, clearChronicleAnchor]);

  if (!missables || !overview) {
    return (
      <div className="flex flex-1 items-center justify-center p-8 text-xs text-muted-foreground">
        Load a save to see the story timeline.
      </div>
    );
  }

  const busy = pending !== null;
  const missedTotal = items.filter(isMissed).length;
  const openBeforeNext = nextGate
    ? items.filter((m) => m.ponr === nextGate.id && m.status !== 'done' && !isMissed(m)).length
    : 0;
  const ponrIds = new Set(ponrs.map((p) => p.id));
  const unattached = items.filter((m) => !ponrIds.has(m.ponr) && matches(filter, m));

  function toggleItem(id: string) {
    setOpenItems((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function showQuestOnMap(q: QuestItemView) {
    const branch =
      q.branches.find((b) => b.state === 'active' && b.mapRegion && b.u !== null && b.v !== null) ??
      q.branches.find((b) => b.mapRegion && b.u !== null && b.v !== null);
    if (branch?.mapRegion && branch.u !== null && branch.v !== null) {
      focusQuestPin({
        questId: q.id,
        questTitle: q.title || q.id,
        categoryName: q.categoryName,
        branchId: branch.id,
        stepText: branch.text || `Step ${branch.id}`,
        details: branch.details,
        mapRegion: branch.mapRegion,
        u: branch.u,
        v: branch.v,
        insideMap: branch.insideMap,
      });
      return;
    }
    const region = q.branches.find((b) => b.mapRegion)?.mapRegion;
    if (region) focusOnMap(region);
  }

  function row(m: MissableItemView) {
    const quest = questByMissable.get(m.id) ?? null;
    return (
      <MissableRow
        key={m.id}
        item={m}
        quest={quest}
        open={openItems.has(m.id)}
        highlighted={highlightMissableId === m.id}
        busy={busy}
        onToggle={() => toggleItem(m.id)}
        onFix={() => void applyMissableFix(m.id, m.name)}
        onOpenQuest={quest ? () => openQuestInChronicle(quest.id) : undefined}
        onShowOnMap={quest?.branches.some((b) => b.mapRegion) ? () => showQuestOnMap(quest) : undefined}
      />
    );
  }

  const passedGates = ponrs.filter((p) => p.passed);
  const aheadGates = ponrs.filter((p) => !p.passed);

  function gate(p: PonrView) {
    const isNext = p.id === nextGate?.id;
    const isOpen = gateOpen[p.id] ?? isNext; // the next gate starts open
    return (
      <Gate
        key={p.id}
        ponr={p}
        items={items.filter((m) => m.ponr === p.id)}
        filter={filter}
        isNext={isNext}
        isOpen={isOpen}
        onToggle={() => setGateOpen((prev) => ({ ...prev, [p.id]: !isOpen }))}
        renderRow={row}
      />
    );
  }

  return (
    <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-[1040px] space-y-5 px-7 py-6 pb-12">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-heading text-xl font-semibold tracking-tight">Story Timeline</h1>
            <p className="mt-0.5 max-w-2xl text-xs text-muted-foreground">
              {nextGate ? (
                <>
                  {passedCount} of {ponrs.length} points of no return passed.{' '}
                  {openBeforeNext > 0 ? (
                    <button
                      type="button"
                      onClick={() =>
                        document.querySelector('[data-next]')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                      }
                      className="cursor-pointer rounded-sm text-foreground/90 underline decoration-border underline-offset-2 outline-none hover:text-brand hover:decoration-brand focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {openBeforeNext} {openBeforeNext === 1 ? 'thing is' : 'things are'} still open before the next
                      one.
                    </button>
                  ) : (
                    'Nothing is left open before the next one.'
                  )}
                </>
              ) : (
                'Every point of no return is behind you.'
              )}
              {missedTotal > 0 && <span className="text-bad-strong"> {missedTotal} missed so far.</span>}
            </p>
          </div>
          <ToggleGroup
            type="single"
            value={filter}
            aria-label="Filter missables"
            onValueChange={(v) => {
              if (v) setFilter(v as Filter);
            }}
          >
            <ToggleGroupItem value="all">All</ToggleGroupItem>
            <ToggleGroupItem value="open">Open</ToggleGroupItem>
            <ToggleGroupItem value="missed">Missed {missedTotal > 0 ? missedTotal : ''}</ToggleGroupItem>
          </ToggleGroup>
        </div>

        <JourneyStrip milestones={overview.ending.milestones} />

        <ol className="pbz-timeline" aria-label="Points of no return in story order">
          {passedGates.length > 0 && (
            <BehindYou
              gates={passedGates}
              items={items}
              filter={filter}
              open={showPassed}
              onToggle={() => setShowPassed((v) => !v)}
              renderRow={row}
            />
          )}
          {showPassed && passedGates.map(gate)}
          <HereMarker />
          {aheadGates.map(gate)}
          <EndingNode ending={overview.ending} />
        </ol>

        {unattached.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-xs font-semibold tracking-[0.12em] text-muted-foreground uppercase">
              Missable at any time
            </h2>
            <div className="space-y-1.5">{unattached.map(row)}</div>
          </section>
        )}
      </div>
    </div>
  );
}

function JourneyStrip({ milestones }: { milestones: WorldMilestoneView[] }) {
  if (milestones.length === 0) return null;
  const reached = milestones.filter((m) => m.reached).length;
  return (
    <section
      aria-label="World milestones"
      className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-card/70 px-4 py-3 text-[11px]"
    >
      <span className="mr-1.5 font-semibold tracking-[0.12em] text-muted-foreground uppercase">
        Journey{' '}
        <span className="numeric text-brand">
          {reached}/{milestones.length}
        </span>
      </span>
      {milestones.map((m) => (
        <span
          key={m.id}
          className={cn(
            'inline-flex items-center gap-1 rounded-full border px-2 py-0.5',
            m.reached ? 'border-ok/40 bg-ok-soft/40 text-foreground' : 'border-border text-muted-foreground',
          )}
        >
          {m.reached ? <CheckCircle2 className="size-3 text-jade" /> : <Circle className="size-3 opacity-60" />}
          {m.name}
        </span>
      ))}
    </section>
  );
}

function HereMarker() {
  return (
    <li className="relative pb-4 pl-7" data-here>
      <span className="absolute top-1/2 left-[-3px] flex size-5 -translate-y-1/2 items-center justify-center rounded-full bg-brand text-brand-foreground shadow">
        <Navigation className="size-3" />
      </span>
      <div className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.14em] text-brand uppercase">
        You are here
        <span className="h-px flex-1 bg-brand/40" />
      </div>
    </li>
  );
}

function BehindYou({
  gates,
  items,
  filter,
  open,
  onToggle,
  renderRow,
}: {
  gates: PonrView[];
  items: MissableItemView[];
  filter: Filter;
  open: boolean;
  onToggle: () => void;
  renderRow: (m: MissableItemView) => ReactNode;
}) {
  const ids = new Set(gates.map((g) => g.id));
  const missed = items.filter((m) => ids.has(m.ponr) && isMissed(m));
  const fixable = missed.filter((m) => m.canFix).length;
  // Folded, the card keeps what was missed in view (that is where the fixes are), grouped by gate.
  const groups = open
    ? []
    : gates
        .map((g) => ({ gate: g, rows: items.filter((m) => m.ponr === g.id && isMissed(m) && matches(filter, m)) }))
        .filter((g) => g.rows.length > 0);

  return (
    <li className="relative pb-4 pl-7" data-behind>
      <span
        className={cn(
          'absolute top-3.5 left-0 size-3.5 rounded-full border-2',
          missed.length > 0 ? 'border-cinnabar bg-bad-soft' : 'border-muted-foreground/50 bg-secondary',
        )}
      />
      <div
        className={cn(
          'rounded-xl border bg-card/70 shadow-xs',
          missed.length > 0 ? 'border-cinnabar/35' : 'border-border',
        )}
      >
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-4 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Lock className="size-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
              Behind you
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-foreground/85">
                {gates.length} {gates.length === 1 ? 'point' : 'points'} of no return passed
              </span>
              {missed.length > 0 ? (
                <Badge variant="bad">
                  {missed.length} missed{fixable > 0 ? ` · ${fixable} fixable` : ''}
                </Badge>
              ) : (
                <Badge variant="ok">Nothing missed</Badge>
              )}
            </div>
          </div>
          <span className="shrink-0 text-[11px] text-muted-foreground">{open ? 'Hide gates' : 'Show gates'}</span>
          {open ? (
            <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
          ) : (
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
          )}
        </button>
        {groups.length > 0 && (
          <div className="space-y-3 border-t border-border/70 px-4 pt-3 pb-3.5">
            {groups.map(({ gate, rows }) => (
              <div key={gate.id} className="space-y-1.5">
                <div className="text-[11px] text-muted-foreground">
                  After <span className="text-foreground/80">{gate.name}</span>
                </div>
                {rows.map(renderRow)}
              </div>
            ))}
          </div>
        )}
      </div>
    </li>
  );
}

function Gate({
  ponr,
  items,
  filter,
  isNext,
  isOpen,
  onToggle,
  renderRow,
}: {
  ponr: PonrView;
  items: MissableItemView[];
  filter: Filter;
  isNext: boolean;
  isOpen: boolean;
  onToggle: () => void;
  renderRow: (m: MissableItemView) => ReactNode;
}) {
  const visible = items.filter((m) => matches(filter, m));
  if (filter !== 'all' && visible.length === 0) return null;

  const missed = items.filter(isMissed);
  const open = items.filter((m) => m.status !== 'done' && !isMissed(m));
  const done = items.length - open.length - missed.length;
  // A folded passed gate still shows what was missed there: that is where the fixes live.
  const alwaysShown = !isOpen && ponr.passed ? visible.filter(isMissed) : [];
  const shown = isOpen ? visible : alwaysShown;

  let status: ReactNode;
  if (ponr.passed) {
    status =
      missed.length > 0 ? (
        <Badge variant="bad">Passed · {missed.length} missed</Badge>
      ) : (
        <Badge variant="secondary">Passed</Badge>
      );
  } else if (open.length > 0) {
    status = <Badge variant="warn">{open.length} still open</Badge>;
  } else {
    status = <Badge variant="ok">All set</Badge>;
  }

  return (
    <li className="relative scroll-mt-4 pb-4 pl-7 last:pb-1" data-gate={ponr.id} data-next={isNext || undefined}>
      <span
        className={cn(
          'absolute top-3.5 left-0 flex size-3.5 items-center justify-center rounded-full border-2 bg-card',
          ponr.passed && missed.length > 0 && 'border-cinnabar bg-bad-soft',
          ponr.passed && missed.length === 0 && 'border-muted-foreground/50 bg-secondary',
          !ponr.passed && open.length > 0 && 'border-ochre bg-warn-soft',
          !ponr.passed && open.length === 0 && 'border-jade bg-ok-soft',
        )}
      />
      <div
        className={cn(
          'rounded-xl border bg-card/85 shadow-xs',
          isNext
            ? 'border-brand-dim ring-1 ring-brand/25'
            : ponr.passed && missed.length > 0
              ? 'border-cinnabar/40'
              : 'border-border',
          ponr.passed && missed.length === 0 && !isOpen && 'bg-card/50',
        )}
      >
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={onToggle}
          className="flex w-full cursor-pointer items-start gap-2.5 rounded-xl px-4 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {ponr.passed ? (
            <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          ) : (
            <ShieldAlert className={cn('mt-0.5 size-4 shrink-0', isNext ? 'text-brand' : 'text-ochre')} />
          )}
          <div className="min-w-0 flex-1">
            {isNext && (
              <div className="mb-0.5 text-[10px] font-semibold tracking-[0.14em] text-brand uppercase">
                Next point of no return
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <span className={cn('text-sm font-semibold', ponr.passed && !isOpen && 'text-foreground/80')}>
                {ponr.name}
              </span>
              {ponr.minor && (
                <Badge variant="outline" className="text-[10px]">
                  One quest only
                </Badge>
              )}
              {status}
              {items.length > 0 && (
                <span className="numeric text-[11px] text-muted-foreground">
                  {done}/{items.length} done
                </span>
              )}
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">
              {ponr.region}
              {ponr.chapter && (
                <>
                  {' · '}during <span className="text-foreground/80">{ponr.chapter}</span>
                </>
              )}
            </div>
            {isOpen && ponr.note && <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{ponr.note}</p>}
          </div>
          {isOpen ? (
            <ChevronDown className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          ) : (
            <ChevronRight className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          )}
        </button>

        {shown.length > 0 && (
          <div className="space-y-1.5 border-t border-border/70 px-4 pt-3 pb-3.5">{shown.map(renderRow)}</div>
        )}
      </div>
    </li>
  );
}

function MissableRow({
  item: m,
  quest,
  open,
  highlighted,
  busy,
  onToggle,
  onFix,
  onOpenQuest,
  onShowOnMap,
}: {
  item: MissableItemView;
  quest: QuestItemView | null;
  open: boolean;
  highlighted: boolean;
  busy: boolean;
  onToggle: () => void;
  onFix: () => void;
  onOpenQuest?: () => void;
  onShowOnMap?: () => void;
}) {
  return (
    <div
      id={`missable-${m.id}`}
      className={cn(
        'rounded-lg border bg-secondary/70 transition-colors',
        highlighted ? 'border-brand ring-1 ring-brand/40' : 'border-border/60',
      )}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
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
        <span className={cn('min-w-0 flex-1 font-medium', m.status === 'done' && 'text-muted-foreground')}>
          {m.name}
          {quest && <span className="ml-1.5 text-[10px] font-normal text-muted-foreground">· {quest.title}</span>}
        </span>
        {m.progressTotal !== null && m.progressCurrent !== null && (
          <span className="numeric shrink-0 rounded bg-background/70 px-1.5 py-0.5 text-[10px] text-muted-foreground">
            {m.progressCurrent}/{m.progressTotal}
            {m.progressLabel ? ` ${m.progressLabel}` : ''}
          </span>
        )}
        {m.canFix && m.status !== 'done' && (
          <Badge variant="outline" className="text-[10px] text-brand">
            Fixable
          </Badge>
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
              <span className="font-medium text-foreground/80">Deadline:</span> before {m.before}
            </div>
          )}
          <p className="leading-relaxed text-foreground/85">{m.how}</p>
          {m.statusNote && (
            <div className="rounded-md bg-warn-soft px-2.5 py-1.5 text-[11px] text-warn-strong">{m.statusNote}</div>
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
          {(onOpenQuest || onShowOnMap) && (
            <div className="flex flex-wrap gap-1.5">
              {onOpenQuest && (
                <Button size="xs" variant="outline" onClick={onOpenQuest}>
                  <ScrollText />
                  Open quest
                </Button>
              )}
              {onShowOnMap && (
                <Button size="xs" variant="outline" onClick={onShowOnMap}>
                  <MapPin />
                  Show on map
                </Button>
              )}
            </div>
          )}
          {m.canFix && m.fixText && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-brand-dim/60 bg-brand-soft p-2.5">
              <span className="text-[11px] text-brand">{m.fixText}</span>
              <Button size="xs" disabled={busy} onClick={onFix}>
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
}

function EndingNode({ ending }: { ending: EndingStatusView }) {
  const kind = ending.achievedEndingKind ?? ending.projectedEndingKind;
  const title = ending.achievedEnding
    ? `Ending reached: ${ending.achievedEnding}`
    : `Heading for ${ending.projectedEnding}`;
  return (
    <li id="story-ending" className="relative scroll-mt-4 pl-7" data-ending>
      <span className="absolute top-3.5 left-[-3px] flex size-5 items-center justify-center rounded-full border-2 border-brand bg-card">
        <Crown className="size-3 text-brand" />
      </span>
      <div className="space-y-3.5 rounded-xl border border-brand-dim/70 bg-card/85 p-4 shadow-xs">
        <div>
          <div className="text-[10px] font-semibold tracking-[0.14em] text-brand uppercase">The ending</div>
          <div className="mt-0.5 text-sm font-semibold">{title}</div>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Decided when you go past Inanis’s warning in Mount Soulrend, by the flags below.
          </p>
        </div>

        <div className="grid gap-2 md:grid-cols-3">
          {ending.conditions.map((c) => (
            <div
              key={c.id}
              className={cn(
                'flex gap-2 rounded-lg border p-2.5 text-xs',
                c.met ? 'border-ok/35 bg-ok-soft/25' : 'border-border bg-secondary/55',
              )}
            >
              {c.met ? (
                <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-jade" />
              ) : (
                <Circle className="mt-0.5 size-3.5 shrink-0 text-muted-foreground/60" />
              )}
              <div className="min-w-0">
                <div className="font-medium">{c.name}</div>
                <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">{c.detail}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="grid gap-2 md:grid-cols-3">
          {ENDINGS.map((e) => {
            const current = e.id === kind;
            return (
              <div
                key={e.id}
                className={cn(
                  'rounded-lg border p-2.5 text-xs',
                  current ? 'border-brand-dim bg-brand-soft/70' : 'border-border/70 opacity-75',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{e.name}</span>
                  {current && <Badge variant="default">{ending.achievedEnding ? 'Reached' : 'Current route'}</Badge>}
                </div>
                <div className="text-[10px] text-muted-foreground">{e.subtitle}</div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">{e.requirement}</p>
              </div>
            );
          })}
        </div>
      </div>
    </li>
  );
}
