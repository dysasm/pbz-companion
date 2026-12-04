import { Backpack, Code2, FolderOpen, LayoutDashboard, Settings, Shield, Swords } from 'lucide-react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { EmptyPanel } from '@/components/page';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { pickSaveFile } from '@/lib/api';
import { type EditorTab, useApp } from '@/lib/store';
import { cn } from '@/lib/utils';
import { GearScreen } from '@/screens/gear';
import { InventoryScreen } from '@/screens/inventory';
import { OverviewScreen } from '@/screens/overview';
import { RawScreen } from '@/screens/raw';
import { SettingsScreen } from '@/screens/settings';
import { WeaponsScreen } from '@/screens/weapons';

const EDITOR_TABS: Array<{ id: EditorTab; label: string; icon: ReactNode; requiresSave: boolean }> = [
  { id: 'overview', label: 'Overview & Resources', icon: <LayoutDashboard />, requiresSave: true },
  { id: 'weapons', label: 'Weapons & Edges', icon: <Swords />, requiresSave: true },
  { id: 'gear', label: 'Accessories & Meds', icon: <Shield />, requiresSave: true },
  { id: 'inventory', label: 'Inventory', icon: <Backpack />, requiresSave: true },
  { id: 'raw', label: 'Flags & Raw JSON', icon: <Code2 />, requiresSave: true },
  { id: 'settings', label: 'Settings', icon: <Settings />, requiresSave: false },
];

export function EditorWorkspace() {
  const save = useApp((s) => s.save);
  const editorTab = useApp((s) => s.editorTab);
  const setEditorTab = useApp((s) => s.setEditorTab);
  const openSave = useApp((s) => s.openSave);

  const effectiveTab: EditorTab = !save && editorTab !== 'settings' ? 'settings' : editorTab;

  async function handleOpen() {
    try {
      const path = await pickSaveFile();
      if (path) await openSave(path);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-background">
      <div
        role="tablist"
        aria-label="Save editor sections"
        className="flex shrink-0 flex-wrap items-center gap-1 border-b border-border bg-card/80 px-5 py-2"
      >
        {EDITOR_TABS.map((t) => {
          const active = effectiveTab === t.id;
          const disabled = t.requiresSave && !save;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              disabled={disabled}
              onClick={() => setEditorTab(t.id)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-3.5',
                active
                  ? 'border-brand-dim/70 bg-brand-soft text-brand'
                  : 'border-transparent text-muted-foreground hover:bg-secondary hover:text-foreground',
              )}
            >
              {t.icon}
              {t.label}
            </button>
          );
        })}
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <div className="mx-auto w-full max-w-[1180px] px-7 py-6">
          {effectiveTab === 'settings' ? (
            <SettingsScreen />
          ) : !save ? (
            <EmptyPanel
              icon={<FolderOpen />}
              title="No save file open"
              description="Open a Phantom Blade Zero PBZSaveGame.sav file to edit resources, weapons, gear, inventory, and story flags."
              action={
                <Button size="sm" onClick={() => void handleOpen()}>
                  <FolderOpen />
                  Open save…
                </Button>
              }
            />
          ) : (
            <>
              {effectiveTab === 'overview' && <OverviewScreen />}
              {effectiveTab === 'weapons' && <WeaponsScreen />}
              {effectiveTab === 'gear' && <GearScreen />}
              {effectiveTab === 'inventory' && <InventoryScreen />}
              {effectiveTab === 'raw' && <RawScreen />}
            </>
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
