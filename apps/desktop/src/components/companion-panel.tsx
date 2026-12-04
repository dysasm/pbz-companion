import {
  Archive,
  Compass,
  FolderOpen,
  Moon,
  RefreshCw,
  RotateCcw,
  Save,
  Settings,
  SlidersHorizontal,
  Sun,
  Undo2,
} from 'lucide-react';
import { toast } from 'sonner';
import { useTheme } from '@/components/theme-provider';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { pickSaveFile } from '@/lib/api';
import { formatEpochMs, formatPbzStamp } from '@/lib/format';
import { type PanelTab, useApp } from '@/lib/store';
import { cn } from '@/lib/utils';
import { ChroniclePanel } from '@/panels/chronicle-panel';
import { CompletionPanel } from '@/panels/completion-panel';
import { LayersPanel } from '@/panels/layers-panel';
import { QuestsPanel } from '@/panels/quests-panel';

const TABS: Array<{ id: PanelTab; label: string }> = [
  { id: 'completion', label: 'Completion' },
  { id: 'chronicle', label: 'Chronicle' },
  { id: 'quests', label: 'Quests' },
  { id: 'layers', label: 'Layers' },
];

export function CompanionPanel() {
  const save = useApp((s) => s.save);
  const scan = useApp((s) => s.scan);
  const scanning = useApp((s) => s.scanning);
  const world = useApp((s) => s.world);
  const overview = useApp((s) => s.overview);
  const pending = useApp((s) => s.pending);

  const workspaceMode = useApp((s) => s.workspaceMode);
  const setWorkspaceMode = useApp((s) => s.setWorkspaceMode);
  const setEditorTab = useApp((s) => s.setEditorTab);
  const panelTab = useApp((s) => s.panelTab);
  const setPanelTab = useApp((s) => s.setPanelTab);
  const activeMapRegion = useApp((s) => s.activeMapRegion);
  const setActiveMapRegion = useApp((s) => s.setActiveMapRegion);

  const openSave = useApp((s) => s.openSave);
  const selectSlot = useApp((s) => s.selectSlot);
  const refreshScan = useApp((s) => s.refreshScan);
  const saveNow = useApp((s) => s.saveNow);
  const undoEdit = useApp((s) => s.undoEdit);
  const discardChanges = useApp((s) => s.discardChanges);
  const backupNow = useApp((s) => s.backupNow);
  const { resolved, setPreference } = useTheme();

  const busy = pending !== null;

  async function handlePickFile() {
    if (save?.dirty) {
      toast.error('Save or discard your changes before opening another save.');
      return;
    }
    try {
      const path = await pickSaveFile();
      if (path) await openSave(path);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }

  const activeRegionStats = world?.regions.find((r) => r.mapRegionId === activeMapRegion) ?? null;
  const missingOnMap = activeRegionStats ? Math.max(0, activeRegionStats.total - activeRegionStats.collected) : 0;

  const hasCustomOpenedSave = Boolean(save && !scan.saves.some((s) => s.path === save.path));
  const saveSelectEnabled = !busy && (scan.saves.length > 0 || Boolean(save));

  return (
    <aside className="flex h-full w-[404px] min-w-[380px] shrink-0 flex-col border-r border-border bg-card">
      {/* PBZ Brand Header with signature 刃 mark */}
      <header className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-lg border border-brand-dim bg-brand-surface text-[21px] leading-none text-brand">
            刃
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-[14px] font-semibold tracking-[0.06em] uppercase">Phantom Blade Zero</h1>
            <p className="text-[11px] text-muted-foreground">Map completion & save companion</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button size="icon-sm" variant="ghost" title="Settings" onClick={() => setEditorTab('settings')}>
            <Settings className="size-3.5" />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            title="Toggle theme"
            onClick={() => setPreference(resolved === 'dark' ? 'light' : 'dark')}
          >
            {resolved === 'dark' ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}
          </Button>
        </div>
      </header>

      {/* Workspace Mode Switcher: Interactive Map vs Full Save Editor */}
      <div className="grid grid-cols-2 gap-1 border-b border-border bg-secondary/50 p-1.5">
        <button
          type="button"
          onClick={() => setWorkspaceMode('map')}
          className={cn(
            'flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors',
            workspaceMode === 'map'
              ? 'border border-brand-dim/70 bg-brand-soft text-brand'
              : 'border border-transparent text-muted-foreground hover:bg-secondary hover:text-foreground',
          )}
        >
          <Compass className="size-3.5" />
          Region Map
        </button>
        <button
          type="button"
          disabled={!save}
          onClick={() => setWorkspaceMode('editor')}
          className={cn(
            'flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors disabled:opacity-40',
            workspaceMode === 'editor'
              ? 'border border-brand-dim/70 bg-brand-soft text-brand'
              : 'border border-transparent text-muted-foreground hover:bg-secondary hover:text-foreground',
          )}
        >
          <SlidersHorizontal className="size-3.5" />
          Save Editor
        </button>
      </div>

      {/* Save File & Slot Picker */}
      <section className="space-y-2 border-b border-border px-4 py-3">
        <div className="flex items-center gap-1.5">
          <Select
            disabled={!saveSelectEnabled}
            value={save?.path ?? ''}
            onValueChange={(val) => {
              if (!val || val === save?.path) return;
              if (save?.dirty) {
                toast.error('Save or discard your changes before switching files.');
                return;
              }
              void openSave(val);
            }}
          >
            <SelectTrigger aria-label="Save file" className="min-w-0 flex-1" title={save?.path ?? undefined}>
              <SelectValue placeholder="No Steam saves detected" />
            </SelectTrigger>
            <SelectContent>
              {hasCustomOpenedSave && save && <SelectItem value={save.path}>{save.fileName} (Opened file)</SelectItem>}
              {scan.saves.map((s) => (
                <SelectItem key={s.path} value={s.path}>
                  {s.kind} · {formatEpochMs(s.modifiedEpochMs)} ({s.folder})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button
            size="icon-sm"
            variant="outline"
            title="Open any .sav file (Ctrl+O)"
            disabled={busy}
            onClick={() => void handlePickFile()}
          >
            <FolderOpen className="size-3.5" />
          </Button>
          <Button
            size="icon-sm"
            variant="outline"
            title="Rescan Steam save folders"
            disabled={scanning}
            onClick={() => void refreshScan()}
          >
            {scanning ? <Spinner className="size-3.5" /> : <RefreshCw className="size-3.5" />}
          </Button>
        </div>

        {save && (
          <Select disabled={busy} value={save.activeSlot} onValueChange={(val) => void selectSlot(val)}>
            <SelectTrigger aria-label="Save slot" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {save.slots.map((slot) => (
                <SelectItem key={slot.name} value={slot.name} disabled={Boolean(slot.error)}>
                  {slot.name}
                  {slot.isNewest ? ' (Newest)' : ''} · {formatPbzStamp(slot.dateTime)}
                  {slot.dirty ? ' •' : ''}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {/* Save status / inline Save-Undo-Discard-Backup action bar */}
        {save ? (
          save.dirty ? (
            <div className="space-y-2 rounded-lg border border-brand-dim/60 bg-brand-soft px-2.5 py-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-brand">
                  {save.pendingChanges} unsaved change{save.pendingChanges === 1 ? '' : 's'} staged
                </span>
                <span className="text-[10px] text-muted-foreground">Auto .bak on save</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Button size="xs" className="flex-1" disabled={busy} onClick={() => void saveNow()}>
                  {busy ? <Spinner className="size-3" /> : <Save className="size-3" />}
                  Save (Ctrl+S)
                </Button>
                {save.canUndo && (
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={busy}
                    title={`Undo last edit (Ctrl+Z · ${save.undoDepth} step${save.undoDepth === 1 ? '' : 's'})`}
                    onClick={() => void undoEdit()}
                  >
                    <Undo2 className="size-3" />
                    Undo
                  </Button>
                )}
                <Button size="xs" variant="outline" disabled={busy} onClick={() => void discardChanges()}>
                  <RotateCcw className="size-3" />
                  Discard
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 rounded-md bg-ok-soft px-2.5 py-1.5 text-[11px] text-jade">
              <span className="truncate">
                {save.activeSlot} · {overview ? `${overview.overallPercent}% overall` : 'Loaded'}
              </span>
              <button
                type="button"
                disabled={busy}
                title="Create a timestamped backup now (Ctrl+B)"
                onClick={() => void backupNow()}
                className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-foreground/80 hover:bg-background/30 hover:text-brand"
              >
                <Archive className="size-3" />
                Backup
              </button>
            </div>
          )
        ) : (
          <div className="flex items-center justify-between gap-2 rounded-md bg-secondary px-2.5 py-2 text-[11px] text-muted-foreground">
            <span>
              Open any <span className="font-mono text-foreground">PBZSaveGame.sav</span>
            </span>
            <Button size="xs" variant="outline" disabled={busy} onClick={() => void handlePickFile()}>
              <FolderOpen className="size-3" />
              Open…
            </Button>
          </div>
        )}
      </section>

      {/* Map Region Picker + Missing Summary Strip */}
      {world && (
        <>
          <section className="flex items-center gap-2.5 border-b border-border px-4 py-2.5">
            <span className="shrink-0 text-[10px] font-medium tracking-[0.1em] text-muted-foreground uppercase">
              Map
            </span>
            <Select
              value={activeMapRegion}
              onValueChange={(val) => {
                setActiveMapRegion(val);
                if (workspaceMode !== 'map') setWorkspaceMode('map');
              }}
            >
              <SelectTrigger aria-label="Map region" className="min-w-0 flex-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {world.mapRegions.map((mr) => {
                  const st = world.regions.find((r) => r.id === mr.completionRegionId);
                  const miss = st ? Math.max(0, st.total - st.collected) : 0;
                  return (
                    <SelectItem key={mr.id} value={mr.id}>
                      {mr.name} — {miss === 0 ? '100%' : `${miss} missing`}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </section>

          <section className="border-b border-border px-4 py-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-2">
                <span
                  className={cn(
                    'numeric text-[24px] leading-none font-bold',
                    missingOnMap === 0 ? 'text-jade' : 'text-ochre',
                  )}
                >
                  {missingOnMap}
                </span>
                <span className="text-xs text-muted-foreground">missing on this map</span>
              </div>
              {overview && (
                <div className="flex items-center gap-1.5">
                  <span className="numeric rounded-full border border-border px-2 py-0.5 text-[10.5px] text-brand">
                    {overview.overallPercent}% overall
                  </span>
                  {overview.counts.missablesMissed > 0 && (
                    <button
                      type="button"
                      onClick={() => setPanelTab('chronicle')}
                      className="numeric rounded-full border border-cinnabar/50 bg-bad-soft px-2 py-0.5 text-[10.5px] text-cinnabar"
                    >
                      {overview.counts.missablesMissed} missed
                    </button>
                  )}
                </div>
              )}
            </div>
          </section>
        </>
      )}

      {/* PBZ Panel Tabs (gold bottom bar) */}
      <nav className="flex border-b border-border" aria-label="Companion panels">
        {TABS.map((t) => {
          const active = panelTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setPanelTab(t.id)}
              className={cn(
                'flex-1 border-b-2 py-2.5 text-xs font-medium transition-colors',
                active ? 'border-brand text-brand' : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              {t.label}
            </button>
          );
        })}
      </nav>

      {/* Active Tab Body */}
      <ScrollArea className="min-h-0 flex-1">
        <div className="px-3 py-3 pb-8">
          {panelTab === 'completion' && <CompletionPanel />}
          {panelTab === 'chronicle' && <ChroniclePanel />}
          {panelTab === 'quests' && <QuestsPanel />}
          {panelTab === 'layers' && <LayersPanel />}
        </div>
      </ScrollArea>

      {/* Subtle footer */}
      <footer className="border-t border-border bg-surface-subtle px-4 py-2 text-[10px] leading-relaxed text-muted-foreground">
        Offline PBZS v3 engine · Auto-backups before every write · Nothing uploaded.
      </footer>
    </aside>
  );
}
