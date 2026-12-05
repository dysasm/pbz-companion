import {
  Archive,
  ChevronDown,
  Compass,
  FolderOpen,
  HardDrive,
  LayoutDashboard,
  MapPin,
  Moon,
  RefreshCw,
  RotateCcw,
  Save,
  ScrollText,
  Search,
  Settings,
  SlidersHorizontal,
  Sun,
  Undo2,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { useTheme } from '@/components/theme-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Spinner } from '@/components/ui/spinner';
import { HintTooltip } from '@/components/ui/tooltip';
import { pickSaveFile } from '@/lib/api';
import { formatEpochMs, formatPbzStamp } from '@/lib/format';
import { type WorkspaceMode, useApp } from '@/lib/store';
import { cn } from '@/lib/utils';

const MODES: Array<{ id: WorkspaceMode; label: string; shortcut: string; icon: React.ReactNode }> = [
  { id: 'dashboard', label: 'Dashboard', shortcut: 'Ctrl+1', icon: <LayoutDashboard /> },
  { id: 'map', label: 'Region Map', shortcut: 'Ctrl+2', icon: <Compass /> },
  { id: 'chronicle', label: 'Story Chronicle', shortcut: 'Ctrl+3', icon: <ScrollText /> },
  { id: 'editor', label: 'Save Editor', shortcut: 'Ctrl+4', icon: <SlidersHorizontal /> },
];

export function CommandBar() {
  const save = useApp((s) => s.save);
  const scan = useApp((s) => s.scan);
  const scanning = useApp((s) => s.scanning);
  const world = useApp((s) => s.world);
  const overview = useApp((s) => s.overview);
  const pending = useApp((s) => s.pending);

  const workspaceMode = useApp((s) => s.workspaceMode);
  const setWorkspaceMode = useApp((s) => s.setWorkspaceMode);
  const setEditorTab = useApp((s) => s.setEditorTab);
  const setSearchOpen = useApp((s) => s.setSearchOpen);
  const activeMapRegion = useApp((s) => s.activeMapRegion);
  const setActiveMapRegion = useApp((s) => s.setActiveMapRegion);

  const openSave = useApp((s) => s.openSave);
  const selectSlot = useApp((s) => s.selectSlot);
  const refreshScan = useApp((s) => s.refreshScan);
  const saveNow = useApp((s) => s.saveNow);
  const undoEdit = useApp((s) => s.undoEdit);
  const discardChanges = useApp((s) => s.discardChanges);
  const backupNow = useApp((s) => s.backupNow);
  const closeSave = useApp((s) => s.closeSave);
  const { resolved, setPreference } = useTheme();

  const [regionOpen, setRegionOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);

  const busy = pending !== null;
  const activeRegion = world?.mapRegions.find((r) => r.id === activeMapRegion) ?? null;

  async function handlePickFile() {
    if (save?.dirty) {
      toast.error('Save or discard your changes before opening another save.');
      return;
    }
    try {
      const path = await pickSaveFile();
      if (path) {
        setSaveOpen(false);
        await openSave(path);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <header className="grid h-12 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 border-b border-border bg-card/95 px-3.5 backdrop-blur-md">
      {/* Left: Infernal Rouge Emblem + Brand + Fixed-Width Region Switcher */}
      <div className="flex min-w-0 items-center gap-2.5">
        <button
          type="button"
          onClick={() => setWorkspaceMode('dashboard')}
          className="flex shrink-0 cursor-pointer items-center gap-2.5 rounded-lg pr-1 outline-none transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring"
        >
          <img src="/icon.png" alt="" className="size-7 rounded-md ring-1 ring-brand-dim/60" />
          <div className="hidden text-left xl:block">
            <div className="font-heading text-xs leading-none font-semibold tracking-[0.08em] uppercase">
              PBZ Companion
            </div>
            <div className="mt-0.5 text-[10px] leading-none text-muted-foreground">Phantom Blade Zero</div>
          </div>
        </button>

        {world && (
          <>
            <Separator orientation="vertical" className="hidden h-5 xl:block" />
            <Popover open={regionOpen} onOpenChange={setRegionOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label="Jump to region"
                  className="inline-flex h-8 w-[184px] shrink-0 cursor-pointer items-center justify-between gap-1.5 rounded-lg border border-border bg-secondary/80 px-2.5 text-xs font-medium text-foreground outline-none transition-colors hover:border-brand-dim focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <MapPin className="size-3.5 shrink-0 text-brand" />
                    <span className="truncate">{activeRegion?.name ?? 'Regions'}</span>
                  </span>
                  <ChevronDown className="size-3 shrink-0 text-muted-foreground" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-80 p-2">
                <div className="mb-1.5 flex items-center justify-between px-2 py-1 text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                  <span>Jump to region</span>
                  <span className="numeric text-brand">{world.overallPercent}% overall</span>
                </div>
                <div className="space-y-1">
                  {world.regions.map((r) => {
                    const active = r.mapRegionId === activeMapRegion && workspaceMode === 'map';
                    const full = r.total > 0 && r.collected === r.total;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          if (r.mapRegionId) setActiveMapRegion(r.mapRegionId);
                          setWorkspaceMode('map');
                          setRegionOpen(false);
                        }}
                        className={cn(
                          'flex w-full cursor-pointer flex-col gap-1 rounded-lg px-2.5 py-2 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                          active ? 'bg-brand-soft ring-1 ring-brand-dim/60' : 'hover:bg-secondary',
                        )}
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className={cn('font-medium', active && 'text-brand')}>{r.name}</span>
                          <span className={cn('numeric text-[11px] font-semibold', full ? 'text-jade' : 'text-ochre')}>
                            {r.percent}% · {r.collected}/{r.total}
                          </span>
                        </div>
                        <Progress value={r.percent} className="h-1" />
                      </button>
                    );
                  })}
                </div>
              </PopoverContent>
            </Popover>
          </>
        )}
      </div>

      {/* Center: 4-Workspace Navigation */}
      <nav
        aria-label="Primary workspaces"
        className="flex items-center gap-0.5 rounded-lg border border-border bg-secondary/80 p-0.5"
      >
        {MODES.map((m) => {
          const active = workspaceMode === m.id;
          const disabled = !save && m.id !== 'dashboard';
          return (
            <HintTooltip key={m.id} label={`${m.label} (${m.shortcut})`} side="bottom">
              <button
                type="button"
                disabled={disabled}
                aria-current={active ? 'page' : undefined}
                onClick={() => setWorkspaceMode(m.id)}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium outline-none transition-all focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40 [&_svg]:size-3.5',
                  active
                    ? 'bg-brand-soft text-brand shadow-xs ring-1 ring-brand-dim/55'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {m.icon}
                <span className="hidden sm:inline">{m.label}</span>
                {m.id === 'chronicle' && overview && overview.counts.missablesMissed > 0 && (
                  <span className="numeric rounded-full bg-cinnabar/20 px-1.5 text-[10px] font-semibold text-cinnabar">
                    {overview.counts.missablesMissed}
                  </span>
                )}
              </button>
            </HintTooltip>
          );
        })}
      </nav>

      {/* Right: Ctrl+K Search + Save/Slot Popover + Save/Discard + Settings + Theme */}
      <div className="flex items-center justify-self-end gap-1.5">
        <HintTooltip label="Quick search across regions, quests & collectibles (Ctrl+K)" side="bottom">
          <button
            type="button"
            disabled={!save}
            aria-label="Open quick search"
            onClick={() => setSearchOpen(true)}
            className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-lg border border-border bg-secondary/70 px-2.5 text-xs text-muted-foreground outline-none transition-colors hover:border-brand-dim hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
          >
            <Search className="size-3.5" />
            <span className="hidden lg:inline">Search…</span>
            <Kbd className="hidden lg:inline-flex">Ctrl K</Kbd>
          </button>
        </HintTooltip>

        {/* Save File & Slot Popover */}
        <Popover open={saveOpen} onOpenChange={setSaveOpen}>
          <HintTooltip
            label={save ? <span className="font-mono text-[10.5px] break-all">{save.path}</span> : 'Open a save file'}
            side="bottom"
          >
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label="Manage save file and slot"
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-secondary/80 px-2.5 text-xs outline-none transition-colors hover:border-brand-dim focus-visible:ring-2 focus-visible:ring-ring"
              >
                <HardDrive className={cn('size-3.5', save ? 'text-jade' : 'text-muted-foreground')} />
                <span className="max-w-[115px] truncate font-medium">{save ? save.activeSlot : 'Open save'}</span>
                <ChevronDown className="size-3 text-muted-foreground" />
              </button>
            </PopoverTrigger>
          </HintTooltip>
          <PopoverContent align="end" className="w-96 space-y-3 p-3.5">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold">Save File & Slot</div>
              <div className="flex items-center gap-1">
                <Button size="xs" variant="outline" disabled={busy} onClick={() => void handlePickFile()}>
                  <FolderOpen />
                  Open .sav
                </Button>
                <HintTooltip label="Rescan Steam & AppData folders" side="bottom">
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Rescan save folders"
                    disabled={scanning}
                    onClick={() => void refreshScan()}
                  >
                    {scanning ? <Spinner className="size-3" /> : <RefreshCw className="size-3" />}
                  </Button>
                </HintTooltip>
              </div>
            </div>

            {save && (
              <div className="space-y-1" data-open-save-path>
                <div className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                  Open file
                </div>
                <div className="rounded-md border border-border bg-secondary/60 px-2.5 py-1.5 font-mono text-[10.5px] leading-snug break-all text-foreground/90">
                  {save.path}
                </div>
              </div>
            )}

            {save && (
              <div className="space-y-1.5">
                <div className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                  Active Slot ({save.slots.length})
                </div>
                <Select
                  disabled={busy}
                  value={save.activeSlot}
                  onValueChange={(val) => {
                    void selectSlot(val);
                    setSaveOpen(false);
                  }}
                >
                  <SelectTrigger aria-label="Select save slot">
                    <SelectValue placeholder="Choose slot…" />
                  </SelectTrigger>
                  <SelectContent>
                    {save.slots.map((slot) => (
                      <SelectItem key={slot.name} value={slot.name} disabled={Boolean(slot.error)}>
                        <span className="font-medium">{slot.name}</span>
                        {slot.isNewest ? ' (Newest)' : ''} ·{' '}
                        <span className="text-muted-foreground">{formatPbzStamp(slot.dateTime)}</span>
                        {slot.dirty ? ' •' : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-1.5">
              <div className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                Detected Saves ({scan.saves.length})
              </div>
              <div className="scroll-thin max-h-48 space-y-1 overflow-y-auto pr-1">
                {scan.saves.map((entry) => {
                  const isCurrent = save?.path === entry.path;
                  return (
                    <button
                      key={entry.path}
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        if (save?.dirty && !isCurrent) {
                          toast.error('Save or discard changes before switching save files.');
                          return;
                        }
                        setSaveOpen(false);
                        if (!isCurrent) void openSave(entry.path);
                      }}
                      className={cn(
                        'flex w-full cursor-pointer items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                        isCurrent
                          ? 'border-brand-dim bg-brand-soft'
                          : 'border-transparent bg-secondary/70 hover:border-border hover:bg-secondary',
                      )}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <Badge
                            variant={entry.kind === 'Live save' ? 'default' : 'secondary'}
                            className="px-1.5 py-0 text-[10px]"
                          >
                            {entry.kind}
                          </Badge>
                          <span className="truncate font-mono text-[10px] text-muted-foreground">{entry.folder}</span>
                        </div>
                        <div className="mt-0.5 text-[10.5px] text-muted-foreground">
                          {formatEpochMs(entry.modifiedEpochMs)}
                        </div>
                      </div>
                      {isCurrent && <span className="text-[10px] font-medium text-brand">Open</span>}
                    </button>
                  );
                })}
                {scan.saves.length === 0 && (
                  <div className="py-3 text-center text-xs text-muted-foreground">
                    No saves found automatically. Click Open .sav above.
                  </div>
                )}
              </div>
            </div>

            {save && (
              <>
                <Separator />
                <div className="flex items-center justify-end gap-2">
                  <div className="flex items-center gap-1">
                    <Button size="xs" variant="outline" disabled={busy} onClick={() => void backupNow()}>
                      <Archive />
                      Backup
                    </Button>
                    <Button
                      size="xs"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => {
                        if (save.dirty) {
                          toast.error('Save or discard changes before closing the save.');
                          return;
                        }
                        setSaveOpen(false);
                        void closeSave();
                      }}
                    >
                      Close
                    </Button>
                  </div>
                </div>
              </>
            )}
          </PopoverContent>
        </Popover>

        {save?.dirty && (
          <>
            {save.canUndo && (
              <HintTooltip
                label={`Undo last edit (Ctrl+Z · ${save.undoDepth} step${save.undoDepth === 1 ? '' : 's'})`}
                side="bottom"
              >
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Undo last edit"
                  disabled={busy}
                  onClick={() => void undoEdit()}
                >
                  <Undo2 className="size-3.5" />
                </Button>
              </HintTooltip>
            )}
            <HintTooltip label="Discard all unsaved edits" side="bottom">
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="Discard unsaved edits"
                className="text-muted-foreground hover:text-destructive"
                disabled={busy}
                onClick={() => void discardChanges()}
              >
                <RotateCcw className="size-3.5" />
              </Button>
            </HintTooltip>
            <HintTooltip label="Write changes to save with automatic backup (Ctrl+S)" side="bottom">
              <Button size="sm" disabled={busy} onClick={() => void saveNow()}>
                {busy ? <Spinner className="size-3.5" /> : <Save />}
                <span>Save ({save.pendingChanges})</span>
              </Button>
            </HintTooltip>
          </>
        )}

        <Separator orientation="vertical" className="mx-0.5 h-5" />

        <HintTooltip label="App settings" side="bottom">
          <Button size="icon-sm" variant="ghost" aria-label="App settings" onClick={() => setEditorTab('settings')}>
            <Settings className="size-3.5" />
          </Button>
        </HintTooltip>
        <HintTooltip
          label={resolved === 'dark' ? 'Switch to warm parchment theme' : 'Switch to obsidian ink theme'}
          side="bottom"
        >
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={resolved === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            onClick={() => setPreference(resolved === 'dark' ? 'light' : 'dark')}
          >
            {resolved === 'dark' ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}
          </Button>
        </HintTooltip>
      </div>
    </header>
  );
}
