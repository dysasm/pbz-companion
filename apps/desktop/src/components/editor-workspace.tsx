import { Backpack, Code2, Settings, Shield, Swords } from 'lucide-react';
import type { ReactNode } from 'react';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { type EditorTab, useApp } from '@/lib/store';
import { GearScreen } from '@/screens/gear';
import { InventoryScreen } from '@/screens/inventory';
import { RawScreen } from '@/screens/raw';
import { SettingsScreen } from '@/screens/settings';
import { WeaponsScreen } from '@/screens/weapons';

const EDITOR_TABS: Array<{ id: EditorTab; label: string; icon: ReactNode; requiresSave: boolean }> = [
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

  const activeTab: EditorTab = !save ? 'settings' : editorTab;

  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-background">
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-card/75 px-6 py-2">
        <Tabs value={activeTab} onValueChange={(v) => setEditorTab(v as EditorTab)}>
          <TabsList>
            {EDITOR_TABS.map((t) => (
              <TabsTrigger key={t.id} value={t.id} disabled={t.requiresSave && !save}>
                {t.icon}
                <span>{t.label}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div className="hidden text-[11px] text-muted-foreground lg:block">
          Edits stage in memory · <span className="font-mono text-foreground">Ctrl+Z</span> undo ·{' '}
          <span className="font-mono text-foreground">Ctrl+S</span> save
        </div>
      </div>

      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[1220px] px-7 py-6 pb-12">
          {activeTab === 'weapons' && <WeaponsScreen />}
          {activeTab === 'gear' && <GearScreen />}
          {activeTab === 'inventory' && <InventoryScreen />}
          {activeTab === 'raw' && <RawScreen />}
          {activeTab === 'settings' && <SettingsScreen />}
        </div>
      </div>
    </div>
  );
}
