import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CheckCircle2,
  Clock3,
  Coins,
  Compass,
  Flame,
  FolderOpen,
  Hourglass,
  MapPin,
  ScrollText,
  Search,
  Shield,
  ShieldAlert,
  Skull,
  Sparkles,
  Swords,
} from 'lucide-react';
import { useMemo } from 'react';
import { toast } from 'sonner';
import { NumberField } from '@/components/fields';
import { categoryIconUrl } from '@/components/game-assets';
import { StatTile } from '@/components/page';
import { QuestCategoryBadge } from '@/components/quest-category-badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card';
import { Kbd } from '@/components/ui/kbd';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import { HintTooltip } from '@/components/ui/tooltip';
import { pickSaveFile } from '@/lib/api';
import {
  DIFFICULTIES,
  difficultyLabel,
  formatEpochMs,
  formatNumber,
  formatPbzStamp,
  formatPlayTime,
} from '@/lib/format';
import { useApp } from '@/lib/store';
import { bellEntry, getNextUpcomingPonr, getStoryQuestProgress, levelName } from '@/lib/story';
import type { QuestItemView } from '@/lib/types';
import { cn } from '@/lib/utils';

export function OverviewScreen() {
  const save = useApp((s) => s.save);
  const scan = useApp((s) => s.scan);
  const overview = useApp((s) => s.overview);
  const world = useApp((s) => s.world);
  const showIds = useApp((s) => s.settings.showInternalIds);
  const quests = useApp((s) => s.quests);
  const missables = useApp((s) => s.missables);
  const pending = useApp((s) => s.pending);

  const openSave = useApp((s) => s.openSave);
  const setPlayerResource = useApp((s) => s.setPlayerResource);
  const setGameOption = useApp((s) => s.setGameOption);
  const setWorkspaceMode = useApp((s) => s.setWorkspaceMode);
  const openChronicle = useApp((s) => s.openChronicle);
  const openQuestInChronicle = useApp((s) => s.openQuestInChronicle);
  const setEditorTab = useApp((s) => s.setEditorTab);
  const setSearchOpen = useApp((s) => s.setSearchOpen);
  const focusOnMap = useApp((s) => s.focusOnMap);
  const focusQuestPin = useApp((s) => s.focusQuestPin);
  const openMissable = useApp((s) => s.openMissable);

  const story = useMemo(() => getStoryQuestProgress(quests), [quests]);
  const lastBell = useMemo(() => bellEntry(overview?.lastBellId ?? '', world), [overview?.lastBellId, world]);
  const nextPonr = useMemo(() => getNextUpcomingPonr(missables), [missables]);

  const urgentMissables = useMemo(() => {
    if (!missables) return [];
    const missed = missables.missables.filter((m) => m.status === 'missed' || m.status === 'late');
    const open = missables.missables.filter((m) => m.status === 'open' || m.status === 'ready');
    return [...missed, ...open].slice(0, 4);
  }, [missables]);

  const activeQuests = useMemo(() => {
    if (!quests) return [];
    return quests.quests.filter((q) => q.status === 'progress').slice(0, 5);
  }, [quests]);

  const regionCategoryStats = useMemo(() => {
    if (!world) return new Map<string, Array<{ id: string; name: string; done: number; total: number }>>();
    const byRegion = new Map<string, Array<{ id: string; name: string; done: number; total: number }>>();
    const mainCats = world.categories.filter((c) => !c.extra);
    for (const reg of world.regions) {
      const list = mainCats
        .map((cat) => {
          const seen = new Set<string>();
          const entries = world.entries.filter((e) => {
            if (e.region !== reg.id || e.cat !== cat.id) return false;
            if (['bell', 'weapon', 'accessory'].includes(e.cat)) {
              const k = `${e.cat}:${e.itemId ?? ''}`;
              if (seen.has(k)) return false;
              seen.add(k);
            }
            return true;
          });
          return {
            id: cat.id,
            name: cat.name,
            done: entries.filter((e) => e.status === 'done').length,
            total: entries.length,
          };
        })
        .filter((x) => x.total > 0);
      byRegion.set(reg.id, list);
    }
    return byRegion;
  }, [world]);

  if (!save) {
    return (
      <div className="scroll-thin flex min-h-0 flex-1 items-center justify-center overflow-y-auto p-6">
        <Card className="w-full max-w-xl">
          <CardHeader>
            <div className="flex items-center gap-3">
              <img src="/icon.png" alt="" className="size-11 rounded-xl ring-1 ring-brand-dim/70" />
              <div>
                <CardTitle className="text-base">Open a Phantom Blade Zero Save</CardTitle>
                <CardDescription>
                  Select an auto-detected Steam save below or browse for any <span className="font-mono">.sav</span>{' '}
                  file.
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {scan.saves.length > 0 && (
              <div className="space-y-1.5">
                {scan.saves.map((entry) => (
                  <button
                    key={entry.path}
                    type="button"
                    onClick={() => void openSave(entry.path)}
                    className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg border border-border bg-secondary/70 px-3.5 py-2.5 text-left text-xs transition-colors hover:border-brand-dim hover:bg-secondary"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Badge variant={entry.kind === 'Live save' ? 'default' : 'secondary'}>{entry.kind}</Badge>
                        <span className="truncate font-mono text-[11px]">{entry.fileName}</span>
                      </div>
                      <div className="mt-1 truncate text-[11px] text-muted-foreground">
                        {entry.folder} · {formatEpochMs(entry.modifiedEpochMs)}
                      </div>
                    </div>
                    <ArrowRight className="size-4 shrink-0 text-brand" />
                  </button>
                ))}
              </div>
            )}
            <Button
              className="w-full"
              onClick={async () => {
                try {
                  const path = await pickSaveFile();
                  if (path) await openSave(path);
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : String(err));
                }
              }}
            >
              <FolderOpen />
              Browse for PBZSaveGame.sav
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!overview) {
    return (
      <div className="flex flex-1 items-center justify-center p-8">
        <div className="h-44 w-full max-w-4xl animate-pulse rounded-xl border bg-card/40" />
      </div>
    );
  }

  const busy = pending !== null;

  function pinQuest(q: QuestItemView) {
    const activeBranch = q.branches.find((b) => b.state === 'active' && b.mapRegion && b.u !== null && b.v !== null);
    const anyBranch = q.branches.find((b) => b.mapRegion && b.u !== null && b.v !== null);
    const br = activeBranch ?? anyBranch;
    if (br?.mapRegion && br.u !== null && br.v !== null) {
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
    } else {
      openQuestInChronicle(q.id);
    }
  }

  return (
    <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-[1380px] space-y-5 px-7 py-6 pb-12">
        {/* Hero Save Overview Card */}
        <section className="relative overflow-hidden rounded-2xl border border-brand-dim/55 bg-[linear-gradient(135deg,color-mix(in_srgb,var(--card)_94%,var(--brand)_6%)_0%,var(--card)_55%,color-mix(in_srgb,var(--card)_92%,#000_8%)_100%)] p-6 shadow-md">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
            <div className="min-w-0 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded border border-brand-dim/60 bg-brand-soft px-2 py-0.5 text-[10px] font-semibold tracking-[0.14em] text-brand uppercase">
                  Active Save Slot
                </span>
                <Badge variant="outline" className="font-mono text-[11px]">
                  {overview.cycleCount === 0 ? 'First Playthrough' : `NG+${overview.cycleCount}`}
                </Badge>
                <Badge variant="secondary">{difficultyLabel(overview.difficulty)}</Badge>
                <HintTooltip label="See what decides the ending" side="bottom">
                  <button
                    type="button"
                    aria-label="See what decides the ending"
                    onClick={() => openChronicle('timeline', 'ending')}
                    className="rounded-md outline-none hover:brightness-110 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {overview.ending.achievedEnding ? (
                      <Badge
                        variant={
                          overview.ending.achievedEndingKind === 'true'
                            ? 'ok'
                            : overview.ending.achievedEndingKind === 'alternate'
                              ? 'warn'
                              : 'secondary'
                        }
                      >
                        Ending · {overview.ending.achievedEnding}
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
                        Route · {overview.ending.projectedEnding}
                      </Badge>
                    )}
                  </button>
                </HintTooltip>
                {overview.finishedGame && !overview.ending.achievedEnding && <Badge variant="ok">Story Cleared</Badge>}
                {story?.activeQuest && !overview.finishedGame && (
                  <Badge variant="warn">Story · {story.activeQuest.title}</Badge>
                )}
              </div>

              <div>
                <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                  {overview.slotName}
                </h1>
                <p className="mt-1 text-xs text-muted-foreground">
                  Saved {formatPbzStamp(overview.dateTime)} · In{' '}
                  <span className="text-foreground/90">{levelName(overview.currentLevel, world)}</span> · Last bell{' '}
                  {lastBell?.mapRegion ? (
                    <HintTooltip label="Show this bell on the map" side="bottom">
                      <button
                        type="button"
                        onClick={() => focusOnMap(lastBell.mapRegion ?? '', lastBell.key)}
                        className="rounded-sm text-foreground/90 underline decoration-border underline-offset-2 outline-none hover:text-brand hover:decoration-brand focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {lastBell.name}
                      </button>
                    </HintTooltip>
                  ) : (
                    <span className="font-mono text-foreground/85">
                      {lastBell?.name ?? (overview.lastBellId || '—')}
                    </span>
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button size="sm" onClick={() => setWorkspaceMode('map')}>
                  <Compass />
                  Explore Region Map
                </Button>
                <Button size="sm" variant="outline" onClick={() => openChronicle('timeline')}>
                  <ScrollText />
                  Story Chronicle
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setSearchOpen(true)}>
                  <Search />
                  Quick Jump
                  <Kbd className="ml-1">Ctrl K</Kbd>
                </Button>
              </div>
            </div>

            {/* Antique-Gold Completion Ring */}
            <div className="flex shrink-0 items-center gap-5 self-start rounded-xl border border-border/80 bg-background/55 px-5 py-3.5 backdrop-blur-xs lg:self-center">
              <CompletionRing percent={overview.overallPercent} />
              <div className="space-y-1">
                <div className="text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                  World Completion
                </div>
                <div className="numeric font-heading text-xl font-bold text-foreground">
                  {formatNumber(overview.overallCollected)}{' '}
                  <span className="text-sm font-normal text-muted-foreground">
                    / {formatNumber(overview.overallTotal)}
                  </span>
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {overview.overallTotal - overview.overallCollected === 0
                    ? 'All tracked collectibles found'
                    : `${formatNumber(overview.overallTotal - overview.overallCollected)} collectibles remaining`}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Urgent Missables / Next Point of No Return Alert */}
        {missables && (
          <Alert
            variant={overview.counts.missablesMissed > 0 ? 'destructive' : urgentMissables.length > 0 ? 'warn' : 'ok'}
          >
            {overview.counts.missablesMissed > 0 ? (
              <ShieldAlert />
            ) : urgentMissables.length > 0 ? (
              <AlertTriangle />
            ) : (
              <CheckCircle2 />
            )}
            <AlertTitle className="flex flex-wrap items-center justify-between gap-2">
              <span>
                {overview.counts.missablesMissed > 0
                  ? `${overview.counts.missablesMissed} missed story item${overview.counts.missablesMissed === 1 ? '' : 's'} detected in this save`
                  : nextPonr
                    ? `Next Point of No Return: ${nextPonr.name}`
                    : 'All Story Missables Accounted For'}
              </span>
              <Button size="xs" variant="outline" onClick={() => openChronicle('timeline')}>
                Open Story Chronicle
                <ArrowRight />
              </Button>
            </AlertTitle>
            <AlertDescription className="mt-1 space-y-2">
              <div>
                {overview.counts.missablesMissed > 0
                  ? 'Review affected quests in the Story Chronicle—eligible items can be fixed directly in your save.'
                  : nextPonr
                    ? nextPonr.note || `Check open missables in ${nextPonr.region} before crossing this gate.`
                    : 'Every tracked missable quest and reward is complete or safely handled.'}
              </div>
              {urgentMissables.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {urgentMissables.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => openMissable(m.id)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-background/70 px-2 py-1 text-[11px] font-medium text-foreground transition-colors hover:border-brand-dim hover:text-brand"
                    >
                      <span
                        className={cn(
                          'size-1.5 rounded-full',
                          m.status === 'missed' || m.status === 'late' ? 'bg-cinnabar' : 'bg-ochre',
                        )}
                      />
                      <span>{m.name}</span>
                      <span className="text-[10px] text-muted-foreground">· {m.region}</span>
                    </button>
                  ))}
                </div>
              )}
            </AlertDescription>
          </Alert>
        )}

        {/* 4-Column Core KPI Tiles */}
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatTile
            icon={<ScrollText />}
            label="Story & Quests"
            value={`${overview.counts.questsDone} / ${overview.counts.questsTotal}`}
            detail={
              story
                ? `${story.storyDone}/${story.storyTotal} story quests · ${overview.counts.questsInProgress} active`
                : `${overview.counts.questsInProgress} in progress`
            }
            accent
          />
          <StatTile
            icon={<Clock3 />}
            label="Play Time"
            value={formatPlayTime(overview.gameTimeSeconds)}
            detail={`Current cycle ${formatPlayTime(overview.cycleGameTimeSeconds)}`}
          />
          <StatTile
            icon={<Skull />}
            label="Deaths & Bosses"
            value={`${formatNumber(overview.diedTimes)} deaths`}
            detail={`${formatNumber(overview.counts.bossesRecorded)} boss encounters recorded`}
          />
          <StatTile
            icon={<Bell />}
            label="Bells & Arsenal"
            value={`${overview.counts.bellsActivated} bells`}
            detail={`${overview.counts.weaponsOwned}/${overview.counts.weaponsTotal} weapons · ${overview.counts.phantomOwned}/${overview.counts.phantomTotal} edges`}
          />
        </div>

        {/* Main 2-Column Dashboard Grid */}
        <div className="grid gap-5 xl:grid-cols-[1.2fr_0.8fr]">
          {/* Left Column: 8-Region Atlas + Active Quests */}
          <div className="space-y-5">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Region Atlas Progress</CardTitle>
                  <CardDescription>
                    Exact in-game completion counters. Hover a region for its breakdown, or click to jump straight to
                    the map.
                  </CardDescription>
                </div>
                <Button variant="ghost" size="xs" onClick={() => setWorkspaceMode('map')}>
                  Open map
                  <ArrowRight />
                </Button>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-2">
                {overview.regions.map((reg) => {
                  const full = reg.total > 0 && reg.collected === reg.total;
                  const breakdown = regionCategoryStats.get(reg.id) ?? [];
                  return (
                    <HoverCard key={reg.id}>
                      <HoverCardTrigger asChild>
                        <button
                          type="button"
                          onClick={() => {
                            if (reg.mapRegionId) focusOnMap(reg.mapRegionId);
                            else setWorkspaceMode('map');
                          }}
                          className="group flex cursor-pointer flex-col gap-2 rounded-xl border border-border bg-secondary/55 p-3.5 text-left transition-all hover:border-brand-dim hover:bg-secondary"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs font-semibold group-hover:text-brand">{reg.name}</span>
                            <span className={cn('numeric text-xs font-bold', full ? 'text-jade' : 'text-ochre')}>
                              {reg.percent}%
                            </span>
                          </div>
                          <Progress value={reg.percent} className="h-1.5" />
                          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                            <span className="numeric">
                              {reg.collected} / {reg.total}
                            </span>
                            <span className={cn(full ? 'text-jade' : 'text-muted-foreground')}>
                              {full ? 'Complete' : `${reg.total - reg.collected} missing`}
                            </span>
                          </div>
                        </button>
                      </HoverCardTrigger>
                      {breakdown.length > 0 && (
                        <HoverCardContent align="start" className="w-64 space-y-2 p-3">
                          <div className="flex items-center justify-between text-xs font-semibold">
                            <span>{reg.name}</span>
                            <span className="numeric text-brand">{reg.percent}%</span>
                          </div>
                          <Separator />
                          <div className="space-y-1.5">
                            {breakdown.map((cat) => {
                              const icon = categoryIconUrl(cat.id, false);
                              const catFull = cat.done === cat.total;
                              return (
                                <div key={cat.id} className="flex items-center justify-between gap-2 text-[11px]">
                                  <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
                                    {icon && (
                                      <img src={icon} alt="" className="ink-icon size-3.5 shrink-0 object-contain" />
                                    )}
                                    <span className="truncate">{cat.name}</span>
                                  </span>
                                  <span className={cn('numeric font-medium', catFull ? 'text-jade' : 'text-ochre')}>
                                    {cat.done}/{cat.total}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </HoverCardContent>
                      )}
                    </HoverCard>
                  );
                })}
              </CardContent>
            </Card>

            {/* Active Quests Snapshot */}
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Active Quests</CardTitle>
                  <CardDescription>
                    {activeQuests.length > 0
                      ? `${overview.counts.questsInProgress} currently tracked or in progress — show any objective on the map.`
                      : 'No quests currently in progress in this slot.'}
                  </CardDescription>
                </div>
                <Button variant="ghost" size="xs" onClick={() => openChronicle('quests')}>
                  Full log
                  <ArrowRight />
                </Button>
              </CardHeader>
              <CardContent>
                {activeQuests.length === 0 ? (
                  <div className="flex items-center gap-2 rounded-lg border border-dashed border-border px-4 py-6 text-xs text-muted-foreground">
                    <CheckCircle2 className="size-4 text-jade" />
                    <span>
                      {overview.counts.questsDone} of {overview.counts.questsTotal} quests completed. Open the Story
                      Chronicle to inspect all chapters and side mysteries.
                    </span>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {activeQuests.map((q) => {
                      const hasPin = q.branches.some((b) => b.mapRegion && b.u !== null && b.v !== null);
                      return (
                        <div
                          key={q.id}
                          className="flex items-start justify-between gap-3 rounded-lg border border-border/80 bg-secondary/60 px-3.5 py-2.5"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-semibold text-foreground">{q.title || q.id}</span>
                              <QuestCategoryBadge category={q.category} label={q.categoryName} />
                              {q.tracked && (
                                <Badge variant="default" className="px-1.5 py-0 text-[9.5px]">
                                  Tracked
                                </Badge>
                              )}
                            </div>
                            <div className="mt-0.5 text-[11px] text-muted-foreground">
                              {q.regionName}
                              {q.currentStep ? ` · ${q.currentStep}` : ''}
                            </div>
                          </div>
                          <Button
                            size="xs"
                            variant="outline"
                            aria-label={hasPin ? `Show ${q.title || q.id} on the map` : `Open ${q.title || q.id}`}
                            onClick={() => pinQuest(q)}
                          >
                            {hasPin ? <MapPin /> : <ScrollText />}
                            {hasPin ? 'Map' : 'Quest'}
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Right Column: Player Resources, Difficulty & Equipped Loadout */}
          <div className="space-y-5">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Player Resources & Difficulty</CardTitle>
                  <CardDescription>Edits stage safely in memory until you press Save (Ctrl+S).</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-3.5">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <label
                      htmlFor="res-dust"
                      className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground"
                    >
                      <Coins className="size-3 text-brand" /> Dust
                    </label>
                    <NumberField
                      id="res-dust"
                      ariaLabel="Dust"
                      min={0}
                      max={999999999}
                      disabled={busy}
                      value={overview.dust}
                      onCommit={(val) => setPlayerResource('Dust', val)}
                      className="w-full text-left"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="res-shadow"
                      className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground"
                    >
                      <Flame className="size-3 text-brand" /> Spirit Shadow
                    </label>
                    <NumberField
                      id="res-shadow"
                      ariaLabel="Spirit Shadow"
                      min={0}
                      max={999999999}
                      disabled={busy}
                      value={overview.spiritShadow}
                      onCommit={(val) => setPlayerResource('SpiritShadow', val)}
                      className="w-full text-left"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="res-days"
                      className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground"
                    >
                      <Hourglass className="size-3 text-brand" /> Days Left
                    </label>
                    <NumberField
                      id="res-days"
                      ariaLabel="Days Left"
                      min={0}
                      max={999}
                      disabled={busy}
                      value={overview.remainingDays}
                      onCommit={(val) => setPlayerResource('RemainingDays', val)}
                      className="w-full text-left"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/80 bg-secondary/45 p-3">
                  <div>
                    <div className="text-xs font-medium">Difficulty</div>
                    <div className="text-[11px] text-muted-foreground">
                      {showIds ? 'PBZGameSystem.DifficultModeByte' : 'Game difficulty for this save'}
                    </div>
                  </div>
                  <div className="w-48">
                    <Select
                      disabled={busy}
                      value={String(overview.difficulty)}
                      onValueChange={(val) => void setGameOption('DifficultModeByte', Number(val))}
                    >
                      <SelectTrigger aria-label="Difficulty">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {DIFFICULTIES.map((d) => (
                          <SelectItem key={d.value} value={String(d.value)}>
                            {d.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-lg border border-border/80 bg-secondary/45 p-3">
                  <div>
                    <div className="text-xs font-medium">Nightmare Mode Unlocked</div>
                    <div className="text-[11px] text-muted-foreground">Allows selecting Nightmare difficulty</div>
                  </div>
                  <Switch
                    disabled={busy}
                    checked={overview.canSelectNightmare}
                    onCheckedChange={(checked) => void setGameOption('bCanSelectNightMare', checked)}
                  />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Equipped Loadout & Collection</CardTitle>
                  <CardDescription>Current gear equipped on Soul in this save slot.</CardDescription>
                </div>
                <Button variant="ghost" size="xs" onClick={() => setEditorTab('weapons')}>
                  Edit gear
                  <ArrowRight />
                </Button>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2.5 text-xs">
                  <LoadoutRow icon={<Swords />} label="Main Weapons" items={overview.equippedWeapons} />
                  <LoadoutRow icon={<Sparkles />} label="Phantom Edges" items={overview.equippedPhantomEdges} />
                  <LoadoutRow icon={<Shield />} label="Accessories" items={overview.equippedAccessories} />
                  <LoadoutRow
                    icon={<Bell />}
                    label="Medicine Slots"
                    items={[overview.topMedicine, overview.bottomMedicine].filter(Boolean)}
                  />
                </div>

                <Separator />

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <MiniCount label="Bells" value={`${overview.counts.bellsActivated}`} />
                  <MiniCount
                    label="Weapons"
                    value={`${overview.counts.weaponsOwned}/${overview.counts.weaponsTotal}`}
                  />
                  <MiniCount label="Edges" value={`${overview.counts.phantomOwned}/${overview.counts.phantomTotal}`} />
                  <MiniCount
                    label="Accessories"
                    value={`${overview.counts.accessoriesOwned}/${overview.counts.accessoriesTotal}`}
                  />
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}

function CompletionRing({ percent }: { percent: number }) {
  const clamped = Math.max(0, Math.min(100, percent));
  const r = 30;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - clamped / 100);
  const full = clamped >= 100;

  return (
    <div className="relative flex size-[74px] items-center justify-center">
      <svg viewBox="0 0 74 74" className="size-full -rotate-90" aria-hidden="true">
        <circle cx="37" cy="37" r={r} fill="none" stroke="var(--border)" strokeWidth="6" />
        <circle
          cx="37"
          cy="37"
          r={r}
          fill="none"
          stroke={full ? 'var(--jade)' : 'var(--brand)'}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          className="transition-all duration-500"
        />
      </svg>
      <span className={cn('numeric absolute text-sm font-bold', full ? 'text-jade' : 'text-brand')}>{clamped}%</span>
    </div>
  );
}

function LoadoutRow({ icon, label, items }: { icon: React.ReactNode; label: string; items: string[] }) {
  // The same accessory or medicine can be slotted twice: show it once with a count.
  const counted = [...items.reduce((acc, name) => acc.set(name, (acc.get(name) ?? 0) + 1), new Map<string, number>())];
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground [&_svg]:size-3.5">
        {icon}
        {label}
      </span>
      <div className="flex flex-wrap justify-end gap-1">
        {counted.length > 0 ? (
          counted.map(([name, count]) => (
            <Badge key={name} variant="secondary" className="text-[11px]">
              {name}
              {count > 1 && <span className="numeric text-muted-foreground">×{count}</span>}
            </Badge>
          ))
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </div>
    </div>
  );
}

function MiniCount({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border/80 bg-secondary/45 px-2.5 py-2 text-center">
      <div className="numeric text-xs font-semibold">{value}</div>
      <div className="text-[10px] text-muted-foreground">{label}</div>
    </div>
  );
}
