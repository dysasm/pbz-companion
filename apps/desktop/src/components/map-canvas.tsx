import {
  CheckCircle2,
  Crosshair,
  Eye,
  EyeOff,
  Minus,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RotateCcw,
  Snowflake,
  Sun,
  Tag,
  X,
} from 'lucide-react';
import { type PointerEvent, useCallback, useEffect, useMemo, useRef, useState, type WheelEvent } from 'react';
import { categoryIconUrl, entryIconUrl, mapBellIconUrl, mapImageUrl } from '@/components/game-assets';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { HintTooltip } from '@/components/ui/tooltip';
import { type MapDrawerTab, useApp } from '@/lib/store';
import type { CategoryProgress, CompletionEntryView } from '@/lib/types';
import { cn } from '@/lib/utils';
import { CompletionPanel } from '@/panels/completion-panel';
import { QuestsPanel } from '@/panels/quests-panel';

export function MapCanvas() {
  const world = useApp((s) => s.world);
  const pending = useApp((s) => s.pending);
  const activeMapRegion = useApp((s) => s.activeMapRegion);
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

  const containerRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ width: 1100, height: 760 });
  const [zoom, setZoom] = useState(1.04);
  const [pan, setPan] = useState({ x: 190, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragRef = useRef({ active: false, moved: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  // Measure actual container bounds so the map plane ALWAYS matches the painting's exact aspect ratio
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

  // Exact fitted pixel dimensions of the painting (zero letterboxing -> 100% pixel-accurate UV pins!)
  const plane = useMemo(() => {
    const aspect = activeRegion ? activeRegion.width / Math.max(1, activeRegion.height) : 1;
    const padW = Math.max(240, viewport.width * 0.92);
    const padH = Math.max(240, viewport.height * 0.92);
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
      if (done && !showCollectedOnMap && e.cat !== 'bell') return false;
      return true;
    });
  }, [hiddenCats, regionEntries, showCollectedOnMap]);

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

  const drawerOffsetX = mapDrawerOpen ? 190 : 0;

  const centerOnUv = useCallback(
    (u: number, v: number, targetZoom: number) => {
      setZoom(targetZoom);
      setPan({
        x: (0.5 - u) * plane.w * targetZoom + drawerOffsetX,
        y: (0.5 - v) * plane.h * targetZoom,
      });
    },
    [drawerOffsetX, plane.h, plane.w],
  );

  const prevRegionRef = useRef<string | null>(null);
  useEffect(() => {
    if (!activeRegion) return;
    if (prevRegionRef.current && prevRegionRef.current !== activeRegion.id && !mapFocus?.entryKey && !mapFocus?.u) {
      setZoom(1.04);
      setPan({ x: drawerOffsetX, y: 0 });
    }
    prevRegionRef.current = activeRegion.id;
  }, [activeRegion, drawerOffsetX, mapFocus]);

  // Center on requested entry or quest pin
  useEffect(() => {
    if (!mapFocus || !world) return;
    if (mapFocus.u !== undefined && mapFocus.u !== null && mapFocus.v !== undefined && mapFocus.v !== null) {
      centerOnUv(mapFocus.u, mapFocus.v, 2.3);
      return;
    }
    if (!mapFocus.entryKey) {
      setZoom(1.04);
      setPan({ x: drawerOffsetX, y: 0 });
      return;
    }
    const entry = world.entries.find((e) => e.key === mapFocus.entryKey);
    if (!entry || entry.u === null || entry.v === null) return;
    centerOnUv(entry.u, entry.v, 2.3);
  }, [centerOnUv, drawerOffsetX, mapFocus, world]);

  // Keyboard shortcuts while exploring the map (+/-/0/Esc)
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
        setPan({ x: drawerOffsetX, y: 0 });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOffsetX, setActiveQuestPin, setSelectedEntryKey]);

  function frameMissing() {
    if (missingPoints.length === 0) {
      setZoom(1.04);
      setPan({ x: drawerOffsetX, y: 0 });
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
    const usableW = Math.max(320, viewport.width - (mapDrawerOpen ? 410 : 40));
    const spanU = Math.max(0.14, maxU - minU);
    const spanV = Math.max(0.14, maxV - minV);
    const fitZ = Math.min((usableW * 0.72) / (spanU * plane.w), (viewport.height * 0.72) / (spanV * plane.h));
    centerOnUv(cx, cy, Math.max(1.05, Math.min(3.2, Number(fitZ.toFixed(2)))));
  }

  function handleWheel(e: WheelEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest('[data-map-hud]')) return;
    e.preventDefault();
    const box = containerRef.current?.getBoundingClientRect();
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    const nextZoom = Math.max(0.65, Math.min(5.5, Number((zoom * factor).toFixed(3))));
    if (!box || nextZoom === zoom) return;
    const mx = e.clientX - (box.left + box.width / 2);
    const my = e.clientY - (box.top + box.height / 2);
    const ratio = nextZoom / zoom;
    setPan({
      x: mx - (mx - pan.x) * ratio,
      y: my - (my - pan.y) * ratio,
    });
    setZoom(nextZoom);
  }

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
    setPan({ x: dragRef.current.origX + dx, y: dragRef.current.origY + dy });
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

  if (!activeRegion || !activeLayer) {
    return (
      <div className="flex flex-1 items-center justify-center bg-[#090b0e] text-xs text-muted-foreground">
        Open a Phantom Blade Zero save from the top bar to explore the region maps.
      </div>
    );
  }

  const imgSrc = mapImageUrl(activeLayer.path);
  const showMissingLabels = zoom >= 1.5;
  const busy = pending !== null;
  const regionStats = world?.regions.find((r) => r.id === activeRegion.completionRegionId);
  const hasPopup = Boolean(selectedEntry || (activeQuestPin && activeQuestPin.mapRegion === activeRegion.id));

  function renderLayerPill(cat: CategoryProgress) {
    const visible = !hiddenCats.includes(cat.id);
    const list = regionEntries.filter((e) => e.cat === cat.id);
    if (list.length === 0) return null;
    const miss = list.filter((e) => e.status !== 'done').length;
    const icon = categoryIconUrl(cat.id, cat.extra);
    const tip = `${cat.name} · ${miss > 0 ? `${miss} missing of ${list.length}` : `${list.length} on map`} (${visible ? 'Click to hide' : 'Click to show'})`;

    return (
      <HintTooltip key={cat.id} label={tip} side="top">
        <button
          type="button"
          aria-pressed={visible}
          aria-label={tip}
          onClick={() => toggleCategoryHidden(cat.id)}
          className={cn(
            'relative flex h-7.5 cursor-pointer items-center gap-1 rounded-md border px-1.5 text-[10.5px] outline-none transition-all focus-visible:ring-2 focus-visible:ring-ring',
            visible
              ? 'border-brand-dim/70 bg-brand-soft text-foreground shadow-2xs hover:border-brand'
              : 'border-transparent bg-secondary/50 text-muted-foreground opacity-45 hover:opacity-80',
          )}
        >
          {icon && <img src={icon} alt="" draggable={false} className="size-4 object-contain" />}
          {miss > 0 && !cat.extra ? (
            <span className="numeric font-semibold text-ochre">{miss}</span>
          ) : (
            <span className="numeric text-[10px] text-muted-foreground">{list.length}</span>
          )}
        </button>
      </HintTooltip>
    );
  }

  return (
    <div
      ref={containerRef}
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      className={cn(
        'relative flex flex-1 items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_center,#12151b_0%,#080a0d_100%)] select-none',
        isDragging ? 'cursor-grabbing' : 'cursor-grab',
      )}
    >
      {/* Exact Pixel-Fitted Map Plane (width/height match painting aspect ratio 1:1 — zero drift!) */}
      <div
        className={cn(
          'relative shrink-0 will-change-transform',
          !isDragging && 'transition-transform duration-150 ease-out',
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
            className="block size-full rounded-sm shadow-[0_24px_80px_rgba(0,0,0,0.85)] ring-1 ring-white/10"
          />
        )}

        {visibleEntries.map((entry) => {
          if (entry.u === null || entry.v === null) return null;
          const done = entry.status === 'done';
          const isBell = entry.cat === 'bell';
          const selected = selectedEntryKey === entry.key;
          const hovered = hoveredEntryKey === entry.key;
          const iconSrc = done && isBell ? mapBellIconUrl() : entryIconUrl(entry.cat, entry.arr);
          const invScale = 1 / Math.max(0.85, Math.min(3.8, zoom));

          // 1. Discovered Bells
          if (done && isBell) {
            return (
              <button
                key={entry.key}
                type="button"
                aria-label={`${entry.name} — Discovered bell`}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedEntryKey(entry.key);
                }}
                style={{
                  left: `${entry.u * 100}%`,
                  top: `${entry.v * 100}%`,
                  transform: `translate(-50%, -50%) scale(${invScale})`,
                }}
                className={cn(
                  'group absolute z-10 flex size-7 cursor-pointer items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-brand',
                  (selected || hovered) && 'z-30',
                )}
              >
                {iconSrc && (
                  <img
                    src={iconSrc}
                    alt=""
                    draggable={false}
                    className={cn(
                      'size-6.5 object-contain drop-shadow-[0_2px_3px_rgba(0,0,0,0.95)] transition-transform group-hover:scale-115',
                      hovered && 'scale-120',
                    )}
                  />
                )}
                <span
                  className={cn(
                    'pointer-events-none absolute bottom-7 left-1/2 -translate-x-1/2 rounded border border-brand/35 bg-[#0c0e12]/82 px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap text-[#f3e3b5] shadow-md transition-opacity group-hover:border-brand group-hover:opacity-100',
                    showBellLabels || selected || hovered ? 'opacity-100' : 'opacity-0',
                    (selected || hovered) && 'border-brand bg-[#1f190d] text-white',
                  )}
                >
                  {entry.name}
                </span>
              </button>
            );
          }

          // 2. Missing Collectibles
          if (!done) {
            return (
              <button
                key={entry.key}
                type="button"
                aria-label={`${entry.name} — Missing ${entry.cat}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedEntryKey(entry.key);
                }}
                style={{
                  left: `${entry.u * 100}%`,
                  top: `${entry.v * 100}%`,
                  transform: `translate(-50%, -50%) scale(${invScale})`,
                }}
                className={cn(
                  'pbz-pin-missing group absolute z-20 flex size-8 cursor-pointer items-center justify-center rounded-full border-2 border-cinnabar bg-[radial-gradient(circle_at_50%_40%,#2b2e35_0%,#121418_78%)] shadow-[0_3px_10px_rgba(0,0,0,0.9)] outline-none focus-visible:ring-2 focus-visible:ring-brand',
                  !entry.insideMap && 'border-dashed',
                  (selected || hovered) && 'z-30 scale-115 ring-2 ring-brand ring-offset-2 ring-offset-[#0a0c0e]',
                )}
              >
                {iconSrc && (
                  <img
                    src={iconSrc}
                    alt=""
                    draggable={false}
                    className="size-4.5 object-contain drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
                  />
                )}
                <span
                  className={cn(
                    'pointer-events-none absolute bottom-8 left-1/2 -translate-x-1/2 rounded border border-cinnabar/40 bg-[#0d0f12]/90 px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap text-[#ffa396] shadow-md transition-opacity',
                    showMissingLabels || selected || hovered ? 'opacity-100' : 'opacity-0 group-hover:opacity-100',
                  )}
                >
                  {entry.name}
                </span>
              </button>
            );
          }

          // 3. Collected Collectibles
          return (
            <button
              key={entry.key}
              type="button"
              title={`${entry.name} (Collected)`}
              onClick={(e) => {
                e.stopPropagation();
                setSelectedEntryKey(entry.key);
              }}
              style={{
                left: `${entry.u * 100}%`,
                top: `${entry.v * 100}%`,
                transform: `translate(-50%, -50%) scale(${invScale})`,
              }}
              className={cn(
                'group absolute z-0 flex size-5 cursor-pointer items-center justify-center rounded-full border border-[#3a3f47] bg-[#121417]/80 opacity-60 transition-all hover:z-20 hover:scale-115 hover:border-brand/70 hover:opacity-100',
                (selected || hovered) && 'z-30 scale-120 border-brand opacity-100 ring-2 ring-brand/60',
              )}
            >
              {iconSrc && <img src={iconSrc} alt="" draggable={false} className="size-3 object-contain opacity-90" />}
            </button>
          );
        })}

        {/* Glowing Antique-Gold Quest Target Pin */}
        {activeQuestPin && activeQuestPin.mapRegion === activeRegion.id && (
          <button
            type="button"
            title={activeQuestPin.questTitle}
            onClick={(e) => e.stopPropagation()}
            style={{
              left: `${activeQuestPin.u * 100}%`,
              top: `${activeQuestPin.v * 100}%`,
              transform: `translate(-50%, -50%) scale(${1 / Math.max(0.85, Math.min(3.8, zoom))})`,
            }}
            className={cn(
              'absolute z-40 flex size-7 cursor-pointer items-center justify-center rounded-full border-2 border-brand bg-brand/25 shadow-[0_0_0_5px_rgba(217,185,106,0.2),0_0_18px_rgba(0,0,0,0.85)]',
              !activeQuestPin.insideMap && 'border-dashed',
            )}
          >
            <span className="size-2.5 rounded-full bg-brand" />
            <span className="pointer-events-none absolute bottom-8 left-1/2 -translate-x-1/2 rounded border border-brand bg-[#1b160c]/95 px-2 py-0.5 text-[10.5px] font-semibold whitespace-nowrap text-brand shadow-lg">
              {activeQuestPin.questTitle}
            </span>
          </button>
        )}
      </div>

      {/* FLOATING LEFT GLASS-INK INSPECTOR DRAWER (Collapsible, focused on Completion + Quests) */}
      {mapDrawerOpen ? (
        <aside
          data-map-hud
          className="absolute top-3 bottom-3 left-3 z-30 flex w-[372px] max-w-[calc(100%-1.5rem)] flex-col overflow-hidden rounded-xl border border-border/90 bg-card/92 shadow-[0_20px_60px_rgba(0,0,0,0.65)] backdrop-blur-md"
        >
          <div className="flex items-center justify-between gap-2 border-b border-border/80 px-3 py-2">
            <Tabs value={mapDrawerTab} onValueChange={(v) => setMapDrawerTab(v as MapDrawerTab)}>
              <TabsList>
                <TabsTrigger value="completion">Completion</TabsTrigger>
                <TabsTrigger value="quests">Quests</TabsTrigger>
              </TabsList>
            </Tabs>
            <HintTooltip label="Collapse panel for full-screen map" side="right">
              <Button size="icon-sm" variant="ghost" onClick={() => setMapDrawerOpen(false)}>
                <PanelLeftClose className="size-3.5" />
              </Button>
            </HintTooltip>
          </div>

          <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-3 pb-6">
            {mapDrawerTab === 'completion' && <CompletionPanel />}
            {mapDrawerTab === 'quests' && <QuestsPanel />}
          </div>
        </aside>
      ) : (
        <div data-map-hud className="absolute top-3 left-3 z-30">
          <Button
            size="sm"
            variant="outline"
            className="border-border/90 bg-card/92 shadow-lg backdrop-blur-md hover:border-brand-dim"
            onClick={() => setMapDrawerOpen(true)}
          >
            <PanelLeftOpen className="size-3.5 text-brand" />
            Panel
          </Button>
        </div>
      )}

      {/* TOP FLOATING REGION HUD PILL */}
      <div
        data-map-hud
        className={cn(
          'absolute top-3 z-30 flex items-center gap-2.5 rounded-xl border border-border/90 bg-card/90 px-3.5 py-1.5 text-xs shadow-xl backdrop-blur-md transition-all',
          mapDrawerOpen ? 'left-[398px]' : 'left-28',
        )}
      >
        <span className="font-heading font-semibold tracking-wide text-foreground">{activeRegion.name}</span>
        {regionStats && (
          <Badge variant={regionStats.collected === regionStats.total ? 'ok' : 'warn'} className="numeric">
            {regionStats.percent}% · {regionStats.collected}/{regionStats.total}
          </Badge>
        )}
        {activeRegion.layers.length > 1 && (
          <>
            <Separator orientation="vertical" className="h-4" />
            <ToggleGroup
              type="single"
              value={activeLayer.id}
              onValueChange={(val) => {
                if (val) setRegionLayer(activeRegion.id, val);
              }}
              className="border-0 bg-transparent p-0"
            >
              {activeRegion.layers.map((layer) => (
                <ToggleGroupItem key={layer.id} value={layer.id} className="h-6 px-2 text-[11px]">
                  {layer.id === 'winter' ? <Snowflake className="size-3" /> : <Sun className="size-3" />}
                  {layer.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </>
        )}
      </div>

      {/* TOP-RIGHT FLOATING MAP CONTROLS */}
      <div data-map-hud className="absolute top-3 right-3 z-30 flex flex-col gap-1.5">
        <MapToolButton label="Zoom in" onClick={() => setZoom((z) => Math.min(5.5, Number((z * 1.28).toFixed(3))))}>
          <Plus className="size-4" />
        </MapToolButton>
        <MapToolButton label="Zoom out" onClick={() => setZoom((z) => Math.max(0.65, Number((z / 1.28).toFixed(3))))}>
          <Minus className="size-4" />
        </MapToolButton>
        <MapToolButton label="Frame missing collectibles" onClick={frameMissing}>
          <Crosshair className="size-4" />
        </MapToolButton>
        <MapToolButton
          label={showBellLabels ? 'Hide bell labels' : 'Show bell labels'}
          active={showBellLabels}
          onClick={() => setShowBellLabels(!showBellLabels)}
        >
          <Tag className="size-3.5" />
        </MapToolButton>
        <MapToolButton
          label="Reset view"
          onClick={() => {
            setZoom(1.04);
            setPan({ x: drawerOffsetX, y: 0 });
          }}
        >
          <RotateCcw className="size-3.5" />
        </MapToolButton>
      </div>

      {/* ALWAYS-VISIBLE BOTTOM FLOATING LAYERS DOCK */}
      <div
        data-map-hud
        className={cn(
          'absolute bottom-3 z-30 flex flex-wrap items-center gap-1 rounded-xl border border-border/90 bg-card/92 px-2 py-1.5 shadow-[0_12px_40px_rgba(0,0,0,0.65)] backdrop-blur-md transition-all',
          mapDrawerOpen ? 'left-[398px]' : 'left-3',
          hasPopup ? 'right-[360px]' : 'right-3',
          'w-fit max-w-[calc(100%-24px)]',
        )}
      >
        <span className="px-1 text-[10px] font-semibold tracking-[0.1em] text-muted-foreground uppercase">Layers</span>
        {mainCats.map(renderLayerPill)}

        {extraCats.some((c) => regionEntries.some((e) => e.cat === c.id)) && (
          <>
            <Separator orientation="vertical" className="mx-0.5 h-5" />
            {extraCats.map(renderLayerPill)}
          </>
        )}

        <Separator orientation="vertical" className="mx-0.5 h-5" />

        <HintTooltip
          label={
            showCollectedOnMap ? 'Hide collected pins (discovered bells stay visible)' : 'Show collected pins (dimmed)'
          }
          side="top"
        >
          <button
            type="button"
            aria-pressed={showCollectedOnMap}
            onClick={() => setShowCollectedOnMap(!showCollectedOnMap)}
            className={cn(
              'inline-flex h-7.5 cursor-pointer items-center gap-1 rounded-md border px-2 text-[11px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
              showCollectedOnMap
                ? 'border-brand-dim/70 bg-brand-soft text-brand'
                : 'border-border/70 bg-secondary/60 text-muted-foreground hover:text-foreground',
            )}
          >
            {showCollectedOnMap ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
            <span className="hidden xl:inline">Collected</span>
          </button>
        </HintTooltip>

        <span className="numeric hidden pl-1 text-[10.5px] text-muted-foreground lg:inline">
          {Math.round(zoom * 100)}%
        </span>
      </div>

      {/* FLOATING MARKER INSPECTOR POPUP (Bottom-Right) */}
      {selectedEntry && (
        <FloatingMarkerPopup
          entry={selectedEntry}
          busy={busy}
          onClose={() => setSelectedEntryKey(null)}
          onMarkCollected={() =>
            void markCompletionEntries([selectedEntry.key], `Marked ${selectedEntry.name} as collected`)
          }
        />
      )}

      {/* FLOATING QUEST TARGET POPUP (Bottom-Right) */}
      {!selectedEntry && activeQuestPin && activeQuestPin.mapRegion === activeRegion.id && (
        <div
          data-map-hud
          className="absolute right-3 bottom-3 z-40 w-[340px] max-w-[calc(100%-1.5rem)] overflow-hidden rounded-xl border border-brand-dim bg-popover/96 p-4 shadow-[0_20px_60px_rgba(0,0,0,0.8)] backdrop-blur-md"
        >
          <HintTooltip label="Close" side="left">
            <button
              type="button"
              onClick={() => setActiveQuestPin(null)}
              className="absolute top-3 right-3 cursor-pointer rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          </HintTooltip>
          <div className="pr-6">
            <div className="text-[10px] font-semibold tracking-[0.12em] text-brand uppercase">
              Quest Target · {activeQuestPin.categoryName}
            </div>
            <h4 className="mt-0.5 font-heading text-[15px] leading-tight font-semibold text-foreground">
              {activeQuestPin.questTitle}
            </h4>
          </div>
          <div className="mt-2.5 border-l-2 border-brand-dim pl-2.5 text-xs leading-relaxed text-foreground/95">
            {activeQuestPin.stepText}
          </div>
          {activeQuestPin.details && (
            <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">{activeQuestPin.details}</p>
          )}
          {!activeQuestPin.insideMap && (
            <div className="mt-2 text-[10.5px] text-ochre">Approximate position outside painted region bounds.</div>
          )}
        </div>
      )}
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
      <button
        type="button"
        aria-label={label}
        onClick={onClick}
        className={cn(
          'flex size-9 cursor-pointer items-center justify-center rounded-lg border bg-card/92 shadow-lg backdrop-blur-md outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
          active
            ? 'border-brand-dim text-brand'
            : 'border-border/90 text-foreground hover:border-brand-dim hover:text-brand',
        )}
      >
        {children}
      </button>
    </HintTooltip>
  );
}

function FloatingMarkerPopup({
  entry,
  busy,
  onClose,
  onMarkCollected,
}: {
  entry: CompletionEntryView;
  busy: boolean;
  onClose: () => void;
  onMarkCollected: () => void;
}) {
  const icon = entryIconUrl(entry.cat, entry.arr);
  const done = entry.status === 'done';

  return (
    <div
      data-map-hud
      className="absolute right-3 bottom-3 z-40 w-[340px] max-w-[calc(100%-1.5rem)] overflow-hidden rounded-xl border border-border bg-popover/96 p-4 shadow-[0_20px_60px_rgba(0,0,0,0.8)] backdrop-blur-md"
    >
      <HintTooltip label="Close" side="left">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3 right-3 cursor-pointer rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <X className="size-3.5" />
        </button>
      </HintTooltip>

      <div className="flex items-center gap-3 pr-6">
        {icon && (
          <div className="flex size-10 shrink-0 items-center justify-center rounded-full border border-border bg-secondary p-1.5">
            <img src={icon} alt="" className="size-full object-contain" />
          </div>
        )}
        <div className="min-w-0">
          <div className="text-[10px] font-semibold tracking-[0.12em] text-brand uppercase">
            {entry.cat} · {entry.subMapName}
          </div>
          <h4 className="mt-0.5 font-heading text-[15px] leading-tight font-semibold text-foreground">{entry.name}</h4>
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <Badge variant={done ? 'ok' : entry.status === 'oldcycle' ? 'warn' : 'bad'}>
          {done ? 'Collected' : entry.status === 'oldcycle' ? 'Owned from earlier cycle' : 'Missing'}
        </Badge>
        {!entry.insideMap && <Badge variant="outline">Edge of map</Badge>}
      </div>

      {entry.how && <div className="mt-2.5 rounded-md bg-secondary/70 px-2.5 py-1.5 text-[11px]">{entry.how}</div>}
      {entry.petal && <div className="mt-1.5 text-[11px] text-ochre">Memory petal: {entry.petal}</div>}

      {entry.description && (
        <div className="scroll-thin mt-2.5 max-h-32 overflow-y-auto border-l-2 border-brand-dim pl-2.5 text-xs leading-relaxed whitespace-pre-line text-lore">
          {entry.description}
        </div>
      )}

      {!done && (
        <div className="mt-3 border-t border-border pt-3">
          <Button size="sm" className="w-full" disabled={busy} onClick={onMarkCollected}>
            <CheckCircle2 />
            Mark as collected in save
          </Button>
        </div>
      )}
    </div>
  );
}
