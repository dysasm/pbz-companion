import { AlertTriangle, Compass, MapPin, ScrollText, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Kbd } from '@/components/ui/kbd';
import { useApp } from '@/lib/store';
import { cn } from '@/lib/utils';

type ResultGroup = 'region' | 'missable' | 'quest' | 'entry';

interface SearchResult {
  id: string;
  group: ResultGroup;
  title: string;
  subtitle: string;
  badge: string;
  badgeVariant: 'ok' | 'warn' | 'bad' | 'secondary';
  onSelect: () => void;
}

const GROUP_LABEL: Record<ResultGroup, string> = {
  region: 'Regions',
  missable: 'Missables & PoNRs',
  quest: 'Quests',
  entry: 'Collectibles & Bells',
};

export function SearchPalette() {
  const open = useApp((s) => s.searchOpen);
  const setOpen = useApp((s) => s.setSearchOpen);
  const world = useApp((s) => s.world);
  const quests = useApp((s) => s.quests);
  const missables = useApp((s) => s.missables);
  const focusOnMap = useApp((s) => s.focusOnMap);
  const focusQuestPin = useApp((s) => s.focusQuestPin);
  const openMissable = useApp((s) => s.openMissable);
  const openQuestInChronicle = useApp((s) => s.openQuestInChronicle);

  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const results = useMemo<SearchResult[]>(() => {
    const needle = query.trim().toLowerCase();
    const out: SearchResult[] = [];

    // 1. Regions
    if (world) {
      for (const r of world.regions) {
        if (!r.mapRegionId) continue;
        if (needle && !r.name.toLowerCase().includes(needle)) continue;
        if (!needle) continue; // Show regions when user types a query
        const regionId = r.mapRegionId;
        out.push({
          id: `r:${r.id}`,
          group: 'region',
          title: r.name,
          subtitle: `Region map · ${r.collected}/${r.total} collectibles`,
          badge: `${r.percent}%`,
          badgeVariant: r.collected === r.total ? 'ok' : 'warn',
          onSelect: () => {
            setOpen(false);
            focusOnMap(regionId);
          },
        });
      }
    }

    // 2. Missables
    if (missables) {
      for (const m of missables.missables) {
        if (needle && !m.name.toLowerCase().includes(needle) && !m.region.toLowerCase().includes(needle)) continue;
        if (!needle && m.status === 'done') continue;
        out.push({
          id: `m:${m.id}`,
          group: 'missable',
          title: m.name,
          subtitle: `${m.region} · Before ${m.before}`,
          badge: m.status,
          badgeVariant: m.status === 'done' ? 'ok' : m.status === 'missed' ? 'bad' : 'warn',
          onSelect: () => {
            setOpen(false);
            openMissable(m.id);
          },
        });
      }
    }

    // 3. Quests
    if (quests) {
      for (const q of quests.quests) {
        if (
          needle &&
          !q.title.toLowerCase().includes(needle) &&
          !q.regionName.toLowerCase().includes(needle) &&
          !q.id.toLowerCase().includes(needle)
        ) {
          continue;
        }
        if (!needle && q.status !== 'progress') continue;
        const activeBranch = q.branches.find(
          (b) => b.state === 'active' && b.mapRegion && b.u !== null && b.v !== null,
        );
        const anyBranch = q.branches.find((b) => b.mapRegion && b.u !== null && b.v !== null);
        const pinBranch = activeBranch ?? anyBranch;
        out.push({
          id: `q:${q.id}`,
          group: 'quest',
          title: q.title || q.id,
          subtitle: `${q.regionName} · ${q.categoryName}${q.currentStep ? ` · ${q.currentStep}` : ''}`,
          badge: q.status === 'progress' ? 'In progress' : q.status === 'done' ? 'Done' : 'Not started',
          badgeVariant: q.status === 'done' ? 'ok' : q.status === 'progress' ? 'warn' : 'secondary',
          onSelect: () => {
            setOpen(false);
            if (pinBranch?.mapRegion && pinBranch.u !== null && pinBranch.v !== null) {
              focusQuestPin({
                questId: q.id,
                questTitle: q.title || q.id,
                categoryName: q.categoryName,
                branchId: pinBranch.id,
                stepText: pinBranch.text || `Step ${pinBranch.id}`,
                details: pinBranch.details,
                mapRegion: pinBranch.mapRegion,
                u: pinBranch.u,
                v: pinBranch.v,
                insideMap: pinBranch.insideMap,
              });
            } else {
              openQuestInChronicle(q.id);
            }
          },
        });
      }
    }

    // 4. Collectibles & Bells
    if (world) {
      for (const e of world.entries) {
        if (!e.mapRegion || e.u === null) continue;
        if (
          needle &&
          !e.name.toLowerCase().includes(needle) &&
          !e.subMapName.toLowerCase().includes(needle) &&
          !e.cat.toLowerCase().includes(needle)
        ) {
          continue;
        }
        if (!needle && e.status === 'done') continue;
        out.push({
          id: `e:${e.key}`,
          group: 'entry',
          title: e.name,
          subtitle: `${e.subMapName} · ${e.cat}`,
          badge: e.status === 'done' ? 'Collected' : 'Missing',
          badgeVariant: e.status === 'done' ? 'ok' : 'bad',
          onSelect: () => {
            setOpen(false);
            if (e.mapRegion) focusOnMap(e.mapRegion, e.key);
          },
        });
        if (out.length >= 60) break;
      }
    }

    return out.slice(0, 40);
  }, [focusOnMap, focusQuestPin, missables, openMissable, openQuestInChronicle, query, quests, setOpen, world]);

  useEffect(() => {
    const activeEl = listRef.current?.querySelector<HTMLElement>(`[data-idx="${activeIdx}"]`);
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [activeIdx]);

  // Build grouped display structure preserving flat indices
  const grouped = useMemo(() => {
    const order: ResultGroup[] = ['region', 'missable', 'quest', 'entry'];
    const sections: Array<{ group: ResultGroup; items: Array<{ item: SearchResult; idx: number }> }> = [];
    for (const group of order) {
      const items = results.map((item, idx) => ({ item, idx })).filter(({ item }) => item.group === group);
      if (items.length > 0) sections.push({ group, items });
    }
    return sections;
  }, [results]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-xl gap-0 overflow-hidden p-0">
        <DialogTitle className="sr-only">Quick Search</DialogTitle>
        <div className="flex items-center gap-2.5 border-b border-border px-4 py-3">
          <Search className="size-4 text-brand" />
          <input
            ref={inputRef}
            role="combobox"
            aria-expanded={open}
            aria-controls="pbz-search-listbox"
            aria-activedescendant={results[activeIdx] ? `pbz-opt-${activeIdx}` : undefined}
            aria-label="Search regions, collectibles, bells, quests, and missables"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                if (results.length > 0) setActiveIdx((i) => (i + 1) % results.length);
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                if (results.length > 0) setActiveIdx((i) => (i - 1 + results.length) % results.length);
              } else if (e.key === 'Enter' && results[activeIdx]) {
                e.preventDefault();
                results[activeIdx].onSelect();
              }
            }}
            placeholder="Jump to any region, collectible, bell, quest, or missable…"
            className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
        </div>

        <div ref={listRef} id="pbz-search-listbox" role="listbox" className="scroll-thin max-h-96 overflow-y-auto p-2">
          {results.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted-foreground">
              {query
                ? 'No regions, collectibles, quests, or missables match that search.'
                : 'Everything tracked is complete! Type to search regions, quests, or collected items.'}
            </div>
          ) : (
            <div className="space-y-3">
              {grouped.map((section) => (
                <div key={section.group}>
                  <div className="px-2.5 pb-1 text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                    {GROUP_LABEL[section.group]}
                  </div>
                  <div className="space-y-0.5">
                    {section.items.map(({ item, idx }) => {
                      const active = idx === activeIdx;
                      return (
                        <button
                          key={item.id}
                          id={`pbz-opt-${idx}`}
                          role="option"
                          aria-selected={active}
                          data-idx={idx}
                          type="button"
                          onMouseEnter={() => setActiveIdx(idx)}
                          onClick={item.onSelect}
                          className={cn(
                            'flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                            active ? 'bg-brand-soft ring-1 ring-brand-dim/60' : 'hover:bg-secondary/80',
                          )}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            {item.group === 'region' && <Compass className="size-3.5 shrink-0 text-jade" />}
                            {item.group === 'entry' && <MapPin className="size-3.5 shrink-0 text-brand" />}
                            {item.group === 'quest' && <ScrollText className="size-3.5 shrink-0 text-ochre" />}
                            {item.group === 'missable' && <AlertTriangle className="size-3.5 shrink-0 text-cinnabar" />}
                            <div className="min-w-0">
                              <div className={cn('truncate font-medium', active ? 'text-brand' : 'text-foreground')}>
                                {item.title}
                              </div>
                              <div className="truncate text-[11px] text-muted-foreground">{item.subtitle}</div>
                            </div>
                          </div>
                          <Badge variant={item.badgeVariant} className="shrink-0 text-[10px]">
                            {item.badge}
                          </Badge>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-border bg-card/70 px-3.5 py-2 text-[10.5px] text-muted-foreground">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1">
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd> Navigate
            </span>
            <span className="flex items-center gap-1">
              <Kbd>↵</Kbd> Jump
            </span>
            <span className="flex items-center gap-1">
              <Kbd>Esc</Kbd> Close
            </span>
          </div>
          <span className="numeric">{results.length} results</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
