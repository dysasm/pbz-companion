import {
  CheckCircle2,
  Crosshair,
  Layers,
  Minus,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  RotateCcw,
  Snowflake,
  Sun,
  Tag,
  X,
} from 'lucide-react';
import { type CSSProperties, type PointerEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { categoryIconUrl, entryIconUrl, mapBellIconUrl, mapImageUrl } from '@/components/game-assets';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { HintTooltip } from '@/components/ui/tooltip';
import { getCategoryColor } from '@/lib/category-colors';
import { type MapDrawerTab, useApp } from '@/lib/store';
import type { CategoryProgress, CompletionEntryView } from '@/lib/types';
import { cn } from '@/lib/utils';
import { CompletionPanel } from '@/panels/completion-panel';
import { QuestsPanel } from '@/panels/quests-panel';

export function MapCanvas() {
  const world = useApp((s) => s.world);
  const pending = useApp((s) => s.pending);
  const showInternalIds = useApp((s) => s.settings.showInternalIds);
  const activeMapRegion = useApp((s) => s.activeMapRegion);
  const setActiveMapRegion = useApp((s) => s.setActiveMapRegion);
  const mapLayers = useApp((s) => s.mapLayers);
  const setRegionLayer = useApp((s) => s.setRegionLayer);
  const selectedEntryKey = useApp((s) => s.selectedEntryKey);
  const setSelectedEntryKey = useApp((s) => s.setSelectedEntryKey);
  const hoveredEntryKey = useApp((s) => s.hoveredEntryKey);
  const activeQuestPin = useApp((s) => s.activeQuestPin);
  const setActiveQuestPin = useApp((s) => s.setActiveQuestPin);
  const hiddenCats = useApp((s) => s.hiddenCats);
  const toggleCategoryHidden = useApp((s) => s.toggleCategoryHidden);
  const showCollectedOnMap = useApp((s) => s.showCollectedOnMap);
  const setShowCollectedOnMap = useApp((s) => s.setShowCollectedOnMap);
  const showBellLabels = useApp((s) => s.showBellLabels);
  const setShowBellLabels = useApp((s) => s.setShowBellLabels);
  const mapDrawerOpen = useApp((s) => s.mapDrawerOpen);
  const setMapDrawerOpen = useApp((s) => s.setMapDrawerOpen);
  const mapDrawerTab = useApp((s) => s.mapDrawerTab);
  const setMapDrawerTab = useApp((s) => s.setMapDrawerTab);
  const mapFocus = useApp((s) => s.mapFocus);
  const markCompletionEntries = useApp((s) => s.markCompletionEntries);

  const [rightOpen, setRightOpen] = useState(true);
  const [pinFilter, setPinFilter] = useState<'all' | 'missing' | 'done'>('all');
  const containerRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ width: 820, height: 700 });
  const [zoom, setZoom] = useState(1.04);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragRef = useRef({ active: false, moved: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;
    const update = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setViewport({ width: r.width, height: r.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const activeRegion = useMemo(
    () => world?.mapRegions.find((r) => r.id === activeMapRegion) ?? world?.mapRegions[0] ?? null,
    [activeMapRegion, world],
  );

  const activeLayer = useMemo(() => {
    if (!activeRegion) return null;
    const chosenId = mapLayers[activeRegion.id];
    return activeRegion.layers.find((l) => l.id === chosenId) ?? activeRegion.layers[0] ?? null;
  }, [activeRegion, mapLayers]);

  // Exact fitted pixel dimensions of the map painting (zero letterboxing -> pixel-accurate markers)
  const plane = useMemo(() => {
    const aspect = activeRegion ? activeRegion.width / Math.max(1, activeRegion.height) : 1;
    const padW = Math.max(220, viewport.width * 0.94);
    const padH = Math.max(220, viewport.height * 0.94);
    let w = padW;
    let h = w / aspect;
    if (h > padH) {
      h = padH;
      w = h * aspect;
    }
    return { w: Math.round(w), h: Math.round(h) };
  }, [activeRegion, viewport]);

  const regionEntries = useMemo(() => {
    if (!world || !activeRegion) return [];
    return world.entries.filter((e) => e.mapRegion === activeRegion.id && e.u !== null && e.v !== null);
  }, [activeRegion, world]);

  const visibleEntries = useMemo(() => {
    const hidden = new Set(hiddenCats);
    return regionEntries.filter((e) => {
      if (hidden.has(e.cat)) return false;
      const done = e.status === 'done';
      if (pinFilter === 'missing') return !done || e.cat === 'bell';
      if (pinFilter === 'done') return done;
      if (done && !showCollectedOnMap && e.cat !== 'bell') return false;
      return true;
    });
  }, [hiddenCats, pinFilter, regionEntries, showCollectedOnMap]);

  const missingPoints = useMemo(
    () => visibleEntries.filter((e) => !e.extra && e.status !== 'done' && e.u !== null && e.v !== null),
    [visibleEntries],
  );

  const selectedEntry = useMemo(
    () => (selectedEntryKey ? (regionEntries.find((e) => e.key === selectedEntryKey) ?? null) : null),
    [regionEntries, selectedEntryKey],
  );

  const mainCats = useMemo(() => world?.categories.filter((c) => !c.extra) ?? [], [world]);
  const extraCats = useMemo(() => world?.categories.filter((c) => c.extra) ?? [], [world]);

  const clampPan = useCallback(
    (x: number, y: number, targetZoom: number) => {
      const limitX = Math.max(viewport.width * 0.45, (plane.w * targetZoom) / 2 + viewport.width * 0.25);
      const limitY = Math.max(viewport.height * 0.45, (plane.h * targetZoom) / 2 + viewport.height * 0.25);
      return {
        x: Math.max(-limitX, Math.min(limitX, x)),
        y: Math.max(-limitY, Math.min(limitY, y)),
      };
    },
    [plane.h, plane.w, viewport.height, viewport.width],
  );

  const centerOnUv = useCallback(
    (u: number, v: number, targetZoom: number) => {
      setZoom(targetZoom);
      setPan(clampPan((0.5 - u) * plane.w * targetZoom, (0.5 - v) * plane.h * targetZoom, targetZoom));
    },
    [clampPan, plane.h, plane.w],
  );

  const prevRegionRef = useRef<string | null>(null);
  const lastFocusSeqRef = useRef<number>(0);

  useEffect(() => {
    if (!activeRegion) return;
    const isFreshFocus = Boolean(mapFocus && mapFocus.seq !== lastFocusSeqRef.current);
    if (prevRegionRef.current && prevRegionRef.current !== activeRegion.id && !isFreshFocus) {
      setZoom(1.04);
      setPan({ x: 0, y: 0 });
    }
    prevRegionRef.current = activeRegion.id;
  }, [activeRegion, mapFocus]);

  useEffect(() => {
    if (!mapFocus || !world || mapFocus.seq === lastFocusSeqRef.current) return;
    lastFocusSeqRef.current = mapFocus.seq;
    if (mapFocus.u !== undefined && mapFocus.u !== null && mapFocus.v !== undefined && mapFocus.v !== null) {
      centerOnUv(mapFocus.u, mapFocus.v, 2.3);
      return;
    }
    if (!mapFocus.entryKey) {
      setZoom(1.04);
      setPan({ x: 0, y: 0 });
      return;
    }
    const entry = world.entries.find((e) => e.key === mapFocus.entryKey);
    if (!entry || entry.u === null || entry.v === null) return;
    centerOnUv(entry.u, entry.v, 2.3);
  }, [centerOnUv, mapFocus, world]);

  const frameMissing = useCallback(() => {
    if (missingPoints.length === 0) {
      setZoom(1.04);
      setPan({ x: 0, y: 0 });
      return;
    }
    let minU = 1;
    let maxU = 0;
    let minV = 1;
    let maxV = 0;
    for (const p of missingPoints) {
      if (p.u === null || p.v === null) continue;
      if (p.u < minU) minU = p.u;
      if (p.u > maxU) maxU = p.u;
      if (p.v < minV) minV = p.v;
      if (p.v > maxV) maxV = p.v;
    }
    const cx = (minU + maxU) / 2;
    const cy = (minV + maxV) / 2;
    const spanU = Math.max(0.14, maxU - minU);
    const spanV = Math.max(0.14, maxV - minV);
    const fitZ = Math.min((viewport.width * 0.72) / (spanU * plane.w), (viewport.height * 0.72) / (spanV * plane.h));
    centerOnUv(cx, cy, Math.max(1.05, Math.min(3.2, Number(fitZ.toFixed(2)))));
  }, [centerOnUv, missingPoints, plane.h, plane.w, viewport.height, viewport.width]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (event.key === 'Escape') {
        setSelectedEntryKey(null);
        setActiveQuestPin(null);
      } else if (event.key === '+' || event.key === '=') {
        setZoom((z) => Math.min(5.5, Number((z * 1.25).toFixed(3))));
      } else if (event.key === '-') {
        setZoom((z) => Math.max(0.65, Number((z / 1.25).toFixed(3))));
      } else if (event.key === '0') {
        setZoom(1.04);
        setPan({ x: 0, y: 0 });
      } else if (event.key.toLowerCase() === 'f') {
        frameMissing();
      } else if ((event.key === '[' || event.key === ']') && world && activeRegion) {
        const idx = world.mapRegions.findIndex((r) => r.id === activeRegion.id);
        if (idx >= 0 && world.mapRegions.length > 1) {
          const delta = event.key === ']' ? 1 : -1;
          const next = world.mapRegions[(idx + delta + world.mapRegions.length) % world.mapRegions.length];
          if (next) setActiveMapRegion(next.id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeRegion, frameMissing, setActiveMapRegion, setActiveQuestPin, setSelectedEntryKey, world]);

  // Native `{ passive: false }` wheel listener avoids Chromium passive-listener console warnings
  const zoomPanRef = useRef({ zoom, pan });
  zoomPanRef.current = { zoom, pan };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;
    const onWheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement | null)?.closest('[data-map-hud]')) return;
      e.preventDefault();
      const box = el.getBoundingClientRect();
      const { zoom: curZoom, pan: curPan } = zoomPanRef.current;
      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      const nextZoom = Math.max(0.65, Math.min(5.5, Number((curZoom * factor).toFixed(3))));
      if (nextZoom === curZoom) return;
      const mx = e.clientX - (box.left + box.width / 2);
      const my = e.clientY - (box.top + box.height / 2);
      const ratio = nextZoom / curZoom;
      setPan(clampPan(mx - (mx - curPan.x) * ratio, my - (my - curPan.y) * ratio, nextZoom));
      setZoom(nextZoom);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [clampPan]);

  function handlePointerDown(e: PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest('button, [data-map-hud]')) return;
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) dragRef.current.moved = true;
    setPan(clampPan(dragRef.current.origX + dx, dragRef.current.origY + dy, zoom));
  }

  function handlePointerUp(e: PointerEvent<HTMLDivElement>) {
    const wasClick = dragRef.current.active && !dragRef.current.moved;
    dragRef.current.active = false;
    setIsDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (wasClick) {
      setSelectedEntryKey(null);
      setActiveQuestPin(null);
    }
  }

  if (!world || !activeRegion || !activeLayer) {
    return (
      <div className="flex flex-1 items-center justify-center bg-background text-xs text-muted-foreground">
        Open a Phantom Blade Zero save from the top bar to explore the region maps.
      </div>
    );
  }

  const imgSrc = mapImageUrl(activeLayer.path);
  const busy = pending !== null;
  const regionStats = world.regions.find((r) => r.id === activeRegion.completionRegionId);
  const totalMissingInRegion = regionEntries.filter((e) => !e.extra && e.status !== 'done').length;

  function renderLayerRow(cat: CategoryProgress) {
    const on = !hiddenCats.includes(cat.id);
    const list = regionEntries.filter((e) => e.cat === cat.id);
    if (list.length === 0) return null;
    const miss = list.filter((e) => e.status !== 'done').length;
    const icon = categoryIconUrl(cat.id, cat.extra);
    const color = getCategoryColor(cat.id);

    return (
      <button
        key={cat.id}
        type="button"
        aria-pressed={on}
        onClick={() => toggleCategoryHidden(cat.id)}
        className={cn(
          'flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
          on ? 'bg-secondary/85 text-foreground hover:bg-accent' : 'text-muted-foreground opacity-45 hover:opacity-80',
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          <span
            className="size-2 shrink-0 rounded-full transition-opacity"
            style={{ backgroundColor: color.accent, opacity: on ? 1 : 0.25 }}
          />
          {icon && <img src={icon} alt="" className="ink-icon size-4 shrink-0 object-contain" />}
          <span className={cn('truncate', !on && 'line-through')}>{cat.name}</span>
        </span>
        <span
          className={cn(
            'numeric shrink-0 text-[11px]',
            miss > 0 && !cat.extra ? 'font-semibold text-ochre' : 'text-muted-foreground',
          )}
        >
          {miss > 0 ? `${miss} left · ` : ''}
          {list.length}
        </span>
      </button>
    );
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background">
      {/* Refined Underline Region Strip (minimal wuxia scroll bar, zero boxed clutter) */}
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-card/60 px-3.5">
        <div className="scroll-thin flex min-w-0 items-center gap-1 overflow-x-auto">
          <HintTooltip label={mapDrawerOpen ? 'Collapse completion panel' : 'Expand completion panel'} side="bottom">
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={mapDrawerOpen ? 'Collapse completion panel' : 'Expand completion panel'}
              onClick={() => setMapDrawerOpen(!mapDrawerOpen)}
              className="mr-1 shrink-0"
            >
              {mapDrawerOpen ? <PanelLeftClose /> : <PanelLeftOpen />}
            </Button>
          </HintTooltip>

          {world.mapRegions.map((mr) => {
            const stats = world.regions.find((r) => r.id === mr.completionRegionId);
            const active = mr.id === activeRegion.id;
            const full = stats && stats.total > 0 && stats.collected === stats.total;
            return (
              <button
                key={mr.id}
                type="button"
                aria-pressed={active}
                onClick={() => setActiveMapRegion(mr.id)}
                className={cn(
                  'relative inline-flex shrink-0 cursor-pointer items-center gap-1.5 px-2.5 py-2.5 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
                  active ? 'text-brand' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <span>{mr.name}</span>
                {stats && (
                  <span className={cn('numeric text-[10.5px]', full ? 'text-jade' : 'opacity-75')}>
                    {stats.percent}%
                  </span>
                )}
                {active && <span className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-brand" />}
              </button>
            );
          })}
        </div>

        <div className="flex shrink-0 items-center py-1.5">
          <HintTooltip label={rightOpen ? 'Collapse inspector & legend' : 'Expand inspector & legend'} side="bottom">
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={rightOpen ? 'Collapse inspector & legend' : 'Expand inspector & legend'}
              onClick={() => setRightOpen(!rightOpen)}
            >
              {rightOpen ? <PanelRightClose /> : <PanelRightOpen />}
            </Button>
          </HintTooltip>
        </div>
      </div>

      {/* 3-Pane Workspace: Completion Progress Bars (Left) | Unobstructed Map (Center) | Inspector & Always-Visible Layers (Right) */}
      <div className="flex min-h-0 flex-1 gap-3 overflow-hidden p-3">
        {/* LEFT PANE: Completion Category Progress Bars + Quests */}
        {mapDrawerOpen && (
          <aside className="flex w-[334px] shrink-0 flex-col overflow-hidden rounded-xl border border-border bg-card/85 shadow-xs">
            <div className="flex items-center justify-between gap-2 border-b border-border/80 px-3 py-2">
              <Tabs value={mapDrawerTab} onValueChange={(v) => setMapDrawerTab(v as MapDrawerTab)}>
                <TabsList>
                  <TabsTrigger value="completion">Completion</TabsTrigger>
                  <TabsTrigger value="quests">Quests</TabsTrigger>
                </TabsList>
              </Tabs>
              {regionStats && (
                <Badge variant={regionStats.collected === regionStats.total ? 'ok' : 'warn'} className="numeric">
                  {regionStats.percent}%
                </Badge>
              )}
            </div>
            <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-3 pb-6">
              {mapDrawerTab === 'completion' && <CompletionPanel hideRegionChips />}
              {mapDrawerTab === 'quests' && <QuestsPanel />}
            </div>
          </aside>
        )}

        {/* CENTER PANE: Unobstructed Hand-Painted Map with Original Wuxia Seal Markers */}
        <div
          ref={containerRef}
          data-map-stage
          data-layout-ok="overflow"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          className={cn(
            'relative flex min-h-0 min-w-0 flex-1 items-center justify-center overflow-hidden rounded-xl border border-border bg-[radial-gradient(circle_at_center,#14171d_0%,#090b0e_100%)] select-none',
            isDragging ? 'cursor-grabbing' : 'cursor-grab',
          )}
        >
          {/* Only promote the plane while dragging: a layer with a standing `will-change: transform`
              is rasterized once, so zooming in would just stretch that bitmap and blur every marker. */}
          <div
            data-map-plane
            className={cn(
              'relative shrink-0',
              isDragging ? 'will-change-transform' : 'transition-transform duration-150 ease-out',
            )}
            style={{
              width: `${plane.w}px`,
              height: `${plane.h}px`,
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            }}
          >
            {imgSrc && (
              <img
                src={imgSrc}
                alt={activeRegion.name}
                draggable={false}
                className="block size-full rounded-lg shadow-2xl ring-1 ring-white/10"
              />
            )}

            {/* Map Markers:
                - Discovered Bells: Larger unboxed Crane Bell artwork (36px) with strong ink drop-shadow — no circle!
                - Missing Collectibles: 32px color-coded round medallions (dark tinted fill + vivid category rim + matching pulse)
                - Collected Collectibles: 24px color-coded round medallions (subtler opacity, still readable by category) */}
            {visibleEntries.map((entry) => {
              if (entry.u === null || entry.v === null) return null;
              const done = entry.status === 'done';
              const isBell = entry.cat === 'bell';
              const selected = selectedEntryKey === entry.key;
              const hovered = hoveredEntryKey === entry.key;
              const active = selected || hovered;
              const iconSrc = done && isBell ? mapBellIconUrl() : entryIconUrl(entry.cat, entry.arr);
              const invScale = 1 / Math.max(0.8, Math.min(3.5, zoom));
              const theme = getCategoryColor(entry.cat);

              // 1. Discovered Bells — Large unboxed Crane Bell shrine landmark (40px, zero hover drift)
              if (done && isBell) {
                return (
                  <button
                    key={entry.key}
                    type="button"
                    aria-label={`${entry.name} — Discovered bell`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedEntryKey(entry.key);
                      setRightOpen(true);
                    }}
                    style={{
                      left: `${entry.u * 100}%`,
                      top: `${entry.v * 100}%`,
                      transform: `translate(-50%, -50%) scale(${invScale})`,
                    }}
                    className={cn(
                      'group absolute z-10 flex size-12 cursor-pointer items-center justify-center rounded-full bg-[radial-gradient(circle,rgba(10,12,16,0.8)_0%,rgba(10,12,16,0.42)_48%,transparent_72%)] outline-none hover:z-30 focus-visible:ring-2 focus-visible:ring-brand',
                      active && 'z-30',
                    )}
                  >
                    {iconSrc && (
                      <img
                        src={iconSrc}
                        alt=""
                        draggable={false}
                        className={cn(
                          'size-10 origin-center object-contain transition-[transform,filter] duration-150 group-hover:scale-112',
                          active
                            ? 'scale-112 drop-shadow-[0_0_10px_rgba(217,185,106,0.95)] drop-shadow-[0_2px_4px_rgba(0,0,0,1)]'
                            : 'drop-shadow-[0_0_2px_rgba(0,0,0,1)] drop-shadow-[0_3px_6px_rgba(0,0,0,0.95)]',
                        )}
                      />
                    )}
                    <span
                      className={cn(
                        'pointer-events-none absolute bottom-11 left-1/2 -translate-x-1/2 rounded-md border border-brand-dim/80 bg-[#111317]/95 px-2 py-0.5 text-[10.5px] font-medium whitespace-nowrap text-[#f2e2b6] shadow-lg transition-opacity',
                        active || showBellLabels ? 'opacity-100' : 'opacity-0 group-hover:opacity-100',
                      )}
                    >
                      {entry.name}
                    </span>
                  </button>
                );
              }

              // 2. Missing Collectibles — Big (40px) vivid category-colored medallion + pulse (ONLY missing items are colorful!)
              if (!done) {
                const medallionStyle = {
                  borderColor: active ? 'var(--brand)' : theme.accent,
                  backgroundColor: theme.fill,
                  '--pin-color': theme.accent,
                } as CSSProperties;

                return (
                  <button
                    key={entry.key}
                    type="button"
                    aria-label={`${entry.name} — Missing ${entry.cat}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedEntryKey(entry.key);
                      setRightOpen(true);
                    }}
                    style={{
                      left: `${entry.u * 100}%`,
                      top: `${entry.v * 100}%`,
                      transform: `translate(-50%, -50%) scale(${invScale})`,
                    }}
                    className={cn(
                      'group absolute z-20 flex size-10 cursor-pointer items-center justify-center rounded-full outline-none hover:z-30 focus-visible:ring-2 focus-visible:ring-brand',
                      active && 'z-30',
                    )}
                  >
                    <span
                      style={medallionStyle}
                      className={cn(
                        'pbz-pin-missing relative flex size-full origin-center items-center justify-center rounded-full border-2 shadow-[0_3px_14px_rgba(0,0,0,0.95)] transition-transform duration-150 group-hover:scale-110',
                        !entry.insideMap && 'border-dashed',
                        active && 'scale-112 ring-2 ring-brand ring-offset-2 ring-offset-[#0a0c0e]',
                      )}
                    >
                      {iconSrc ? (
                        <img
                          src={iconSrc}
                          alt=""
                          draggable={false}
                          className="size-6 object-contain brightness-110 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]"
                        />
                      ) : (
                        <span className="size-2.5 rounded-full" style={{ backgroundColor: theme.accent }} />
                      )}
                    </span>
                    <span
                      style={{ borderColor: `${theme.accent}99`, color: theme.label }}
                      className={cn(
                        'pointer-events-none absolute bottom-11.5 left-1/2 -translate-x-1/2 rounded-md border bg-[#111317]/95 px-2 py-0.5 text-[10.5px] font-semibold whitespace-nowrap shadow-lg transition-opacity',
                        active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100',
                      )}
                    >
                      {entry.name}
                    </span>
                  </button>
                );
              }

              // 3. Collected Collectibles — Calm monochrome slate circle (30px, 45% opacity, tiny jade check) so Missing pins stand out effortlessly
              return (
                <button
                  key={entry.key}
                  type="button"
                  aria-label={`${entry.name} — Collected`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedEntryKey(entry.key);
                    setRightOpen(true);
                  }}
                  style={{
                    left: `${entry.u * 100}%`,
                    top: `${entry.v * 100}%`,
                    transform: `translate(-50%, -50%) scale(${invScale})`,
                  }}
                  className={cn(
                    'group absolute z-0 flex size-7.5 cursor-pointer items-center justify-center rounded-full outline-none hover:z-20 focus-visible:ring-2 focus-visible:ring-brand',
                    active && 'z-30',
                  )}
                >
                  <span
                    className={cn(
                      'relative flex size-full origin-center items-center justify-center rounded-full border border-white/20 bg-[#121519]/75 opacity-45 grayscale shadow-[0_2px_6px_rgba(0,0,0,0.8)] transition-[transform,opacity,filter,border-color] duration-150 group-hover:scale-110 group-hover:border-jade/80 group-hover:opacity-95 group-hover:grayscale-0',
                      active &&
                        'scale-112 border-brand opacity-100 grayscale-0 ring-2 ring-brand ring-offset-2 ring-offset-[#0a0c0e]',
                    )}
                  >
                    {iconSrc && (
                      <img src={iconSrc} alt="" draggable={false} className="size-4.5 object-contain opacity-90" />
                    )}
                    <span className="pointer-events-none absolute -right-0.5 -bottom-0.5 flex size-3 items-center justify-center rounded-full border border-[#0d1112] bg-jade text-[8px] font-bold text-[#0b130e]">
                      ✓
                    </span>
                  </span>
                  <span
                    className={cn(
                      'pointer-events-none absolute bottom-9 left-1/2 -translate-x-1/2 rounded-md border border-border bg-[#111317]/95 px-2 py-0.5 text-[10.5px] font-medium whitespace-nowrap text-muted-foreground shadow-lg transition-opacity',
                      active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100',
                    )}
                  >
                    {entry.name} · Collected
                  </span>
                </button>
              );
            })}

            {/* Antique-Gold Quest Target Pin */}
            {activeQuestPin && activeQuestPin.mapRegion === activeRegion.id && (
              <button
                type="button"
                aria-label={`Quest target: ${activeQuestPin.questTitle}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setRightOpen(true);
                }}
                style={{
                  left: `${activeQuestPin.u * 100}%`,
                  top: `${activeQuestPin.v * 100}%`,
                  transform: `translate(-50%, -50%) scale(${1 / Math.max(0.8, Math.min(3.5, zoom))})`,
                }}
                className={cn(
                  'absolute z-40 flex size-7 cursor-pointer items-center justify-center rounded-full border-2 border-brand bg-[#1b160c]/90 shadow-[0_0_0_5px_rgba(217,185,106,0.22),0_0_18px_rgba(0,0,0,0.9)] outline-none focus-visible:ring-2 focus-visible:ring-brand',
                  !activeQuestPin.insideMap && 'border-dashed',
                )}
              >
                <span className="size-2.5 rounded-full bg-brand" />
                <span className="pointer-events-none absolute bottom-9 left-1/2 -translate-x-1/2 rounded-md border border-brand bg-[#1b160c]/95 px-2 py-0.5 text-[10.5px] font-semibold whitespace-nowrap text-brand shadow-lg">
                  {activeQuestPin.questTitle}
                </span>
              </button>
            )}
          </div>

          {/* Minimal Top-Left Compass Pill */}
          <div
            data-map-hud
            className="pointer-events-none absolute top-3 left-3 z-20 flex items-center gap-2 rounded-lg border border-border/80 bg-card/85 px-2.5 py-1 text-[11px] shadow-md backdrop-blur-md"
          >
            <span className="font-semibold text-foreground">{activeRegion.name}</span>
            <span className="text-muted-foreground">·</span>
            <span className="numeric text-muted-foreground">{visibleEntries.length} pins</span>
            {missingPoints.length > 0 && (
              <>
                <span className="text-muted-foreground">·</span>
                <span className="numeric font-medium text-cinnabar">{missingPoints.length} missing</span>
              </>
            )}
            <span className="text-muted-foreground">·</span>
            <span className="numeric text-muted-foreground">{Math.round(zoom * 100)}%</span>
          </div>

          {/* Floating Top-Right Map State Toggle (e.g., Normal / Snowy on Crimson Forest — never shifts the region strip!) */}
          {activeRegion.layers.length > 1 && (
            <div data-map-hud className="absolute top-3 right-3 z-20">
              <ToggleGroup
                type="single"
                value={activeLayer.id}
                onValueChange={(val) => {
                  if (val) setRegionLayer(activeRegion.id, val);
                }}
                className="bg-card/90 shadow-lg backdrop-blur-md"
              >
                {activeRegion.layers.map((layer) => (
                  <ToggleGroupItem key={layer.id} value={layer.id}>
                    {layer.id === 'winter' ? <Snowflake /> : <Sun />}
                    {layer.label}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
          )}

          {/* Compact Bottom-Right Map Tools */}
          <div
            data-map-hud
            className="absolute right-3 bottom-3 z-20 flex flex-col gap-1 rounded-lg border border-border/85 bg-card/88 p-1 shadow-lg backdrop-blur-md"
          >
            <MapToolButton
              label="Zoom in (+)"
              onClick={() => setZoom((z) => Math.min(5.5, Number((z * 1.25).toFixed(3))))}
            >
              <Plus className="size-3.5" />
            </MapToolButton>
            <MapToolButton
              label="Zoom out (-)"
              onClick={() => setZoom((z) => Math.max(0.65, Number((z / 1.25).toFixed(3))))}
            >
              <Minus className="size-3.5" />
            </MapToolButton>
            <MapToolButton label="Frame missing collectibles (F)" onClick={frameMissing}>
              <Crosshair className="size-3.5" />
            </MapToolButton>
            <MapToolButton
              label={showBellLabels ? 'Hide bell names' : 'Show bell names'}
              active={showBellLabels}
              onClick={() => setShowBellLabels(!showBellLabels)}
            >
              <Tag className="size-3.5" />
            </MapToolButton>
            <MapToolButton
              label="Reset view (0)"
              onClick={() => {
                setZoom(1.04);
                setPan({ x: 0, y: 0 });
              }}
            >
              <RotateCcw className="size-3.5" />
            </MapToolButton>
          </div>
        </div>

        {/* RIGHT PANE: Pin Inspector + Always-Visible Map Layers */}
        {rightOpen && (
          <aside className="scroll-thin flex w-[288px] shrink-0 flex-col gap-3 overflow-y-auto pr-0.5">
            {selectedEntry ? (
              <MarkerInspectorCard
                entry={selectedEntry}
                busy={busy}
                showInternalIds={showInternalIds}
                onClose={() => setSelectedEntryKey(null)}
                onMarkCollected={() =>
                  void markCompletionEntries([selectedEntry.key], `Marked ${selectedEntry.name} as collected`)
                }
              />
            ) : activeQuestPin && activeQuestPin.mapRegion === activeRegion.id ? (
              <Card data-map-popup="quest" className="border-brand-dim/75">
                <CardHeader className="pb-2.5">
                  <div className="min-w-0 pr-5">
                    <div className="text-[10px] font-semibold tracking-[0.12em] text-brand uppercase">
                      Quest Target · {activeQuestPin.categoryName}
                    </div>
                    <CardTitle className="mt-0.5 leading-snug">{activeQuestPin.questTitle}</CardTitle>
                  </div>
                  <HintTooltip label="Clear pin" side="left">
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label="Clear quest pin"
                      onClick={() => setActiveQuestPin(null)}
                    >
                      <X className="size-3.5" />
                    </Button>
                  </HintTooltip>
                </CardHeader>
                <CardContent className="space-y-2 pt-3 text-xs">
                  <div className="border-l-2 border-brand-dim pl-2.5 leading-relaxed text-foreground/95">
                    {activeQuestPin.stepText}
                  </div>
                  {activeQuestPin.details && (
                    <p className="text-[11px] leading-relaxed text-muted-foreground">{activeQuestPin.details}</p>
                  )}
                  {!activeQuestPin.insideMap && (
                    <Badge variant="warn">Approximate position outside painted bounds</Badge>
                  )}
                </CardContent>
              </Card>
            ) : (
              <Card className="bg-card/70">
                <CardContent className="p-3.5 text-xs text-muted-foreground">
                  <div className="flex items-center gap-2 font-medium text-foreground">
                    <Crosshair className="size-3.5 text-brand" />
                    Select a seal or landmark
                  </div>
                  <p className="mt-1.5 leading-relaxed">
                    Click any marker on the painting to read its lore, obtain hint, and status—or mark a collectible as
                    collected.
                  </p>
                </CardContent>
              </Card>
            )}

            {/* Always-Visible Map Legend & Filter Card */}
            <Card>
              <CardHeader className="px-3.5 py-2.5">
                <CardTitle className="flex items-center gap-1.5 text-xs">
                  <Layers className="size-3.5 text-brand" />
                  Map Legend
                </CardTitle>
                <span className="numeric text-[10px] text-muted-foreground">{visibleEntries.length} shown</span>
              </CardHeader>
              <CardContent className="space-y-3 p-3">
                <ToggleGroup
                  type="single"
                  value={pinFilter}
                  onValueChange={(val) => {
                    if (val) setPinFilter(val as 'all' | 'missing' | 'done');
                  }}
                  className="grid w-full grid-cols-3"
                >
                  <ToggleGroupItem value="missing" className="gap-1 whitespace-nowrap">
                    Missing <span className="numeric opacity-75">{totalMissingInRegion}</span>
                  </ToggleGroupItem>
                  <ToggleGroupItem value="all">All</ToggleGroupItem>
                  <ToggleGroupItem value="done">Done</ToggleGroupItem>
                </ToggleGroup>

                <div className="space-y-1">{mainCats.map(renderLayerRow)}</div>

                {extraCats.some((c) => regionEntries.some((e) => e.cat === c.id)) && (
                  <>
                    <Separator />
                    <div className="space-y-1">
                      <div className="px-2 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                        Other Markers
                      </div>
                      {extraCats.map(renderLayerRow)}
                    </div>
                  </>
                )}

                <Separator />

                <div className="flex items-center justify-between gap-2 px-1 text-xs">
                  <label htmlFor="map-show-collected" className="cursor-pointer leading-snug text-muted-foreground">
                    Show collected tokens
                  </label>
                  <Switch
                    id="map-show-collected"
                    checked={showCollectedOnMap}
                    onCheckedChange={setShowCollectedOnMap}
                  />
                </div>
              </CardContent>
            </Card>
          </aside>
        )}
      </div>
    </div>
  );
}

function MapToolButton({
  label,
  active,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <HintTooltip label={label} side="left">
      <Button
        size="icon-sm"
        variant={active ? 'secondary' : 'ghost'}
        aria-label={label}
        aria-pressed={active}
        onClick={onClick}
        className={cn(active && 'text-brand')}
      >
        {children}
      </Button>
    </HintTooltip>
  );
}

function MarkerInspectorCard({
  entry,
  busy,
  showInternalIds,
  onClose,
  onMarkCollected,
}: {
  entry: CompletionEntryView;
  busy: boolean;
  showInternalIds: boolean;
  onClose: () => void;
  onMarkCollected: () => void;
}) {
  const icon = entryIconUrl(entry.cat, entry.arr);
  const done = entry.status === 'done';

  return (
    <Card data-map-popup="marker">
      <CardHeader className="items-start px-3.5 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          {icon && (
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-secondary p-1.5">
              <img src={icon} alt="" className="ink-icon size-full object-contain" />
            </div>
          )}
          <div className="min-w-0">
            <div className="text-[10px] font-semibold tracking-[0.1em] text-brand uppercase">
              {entry.cat} · {entry.subMapName}
            </div>
            <CardTitle className="mt-0.5 text-sm leading-snug">{entry.name}</CardTitle>
          </div>
        </div>
        <HintTooltip label="Close inspector" side="left">
          <Button size="icon-sm" variant="ghost" aria-label="Close inspector" onClick={onClose}>
            <X className="size-3.5" />
          </Button>
        </HintTooltip>
      </CardHeader>

      <CardContent className="space-y-2.5 p-3.5 pt-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant={done ? 'ok' : entry.status === 'oldcycle' ? 'warn' : 'bad'}>
            {done ? 'Collected' : entry.status === 'oldcycle' ? 'Owned from earlier cycle' : 'Missing'}
          </Badge>
          {!entry.insideMap && <Badge variant="outline">Edge of map</Badge>}
        </div>

        {showInternalIds && (
          <div className="rounded-md border border-border/70 bg-secondary/50 px-2 py-1 font-mono text-[10px] break-all text-muted-foreground">
            {entry.key}
            {entry.itemId ? ` · ${entry.itemId}` : ''}
          </div>
        )}

        {entry.how && <div className="rounded-md bg-secondary/70 px-2.5 py-1.5 text-[11px]">{entry.how}</div>}
        {entry.petal && <div className="text-[11px] text-ochre">Memory petal: {entry.petal}</div>}

        {entry.description && (
          <div className="scroll-thin max-h-36 overflow-y-auto border-l-2 border-brand-dim pl-2.5 text-xs leading-relaxed whitespace-pre-line text-lore">
            {entry.description}
          </div>
        )}

        {!done && (
          <div className="border-t border-border pt-2.5">
            <Button size="sm" className="w-full" disabled={busy} onClick={onMarkCollected}>
              <CheckCircle2 />
              Mark as collected in save
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
