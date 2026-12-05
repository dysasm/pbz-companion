import { FolderOpen, Monitor, Moon, RotateCcw, Sun } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader, Panel } from '@/components/page';
import { useTheme } from '@/components/theme-provider';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { pickFolder } from '@/lib/api';
import { useApp } from '@/lib/store';
import type { ThemePreference } from '@/lib/types';

export function SettingsScreen() {
  const settings = useApp((s) => s.settings);
  const info = useApp((s) => s.info);
  const setSettings = useApp((s) => s.setSettings);
  const refreshScan = useApp((s) => s.refreshScan);
  const { preference, setPreference } = useTheme();

  async function chooseGameDir() {
    try {
      const path = await pickFolder('Select Phantom Blade Zero install folder (containing ProjectPBZ)');
      if (!path) return;
      await setSettings({ gameDir: path });
      await refreshScan();
      toast.success('Updated game install folder');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }

  async function resetGameDir() {
    await setSettings({ gameDir: null });
    await refreshScan();
    toast.info('Reset install folder to auto-detect');
  }

  return (
    <div className="space-y-5">
      <PageHeader title="Settings" description="Appearance, save discovery paths, and editor preferences." />

      <Panel title="Appearance" description="Choose dark, light, or follow your system theme.">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['dark', 'Dark', <Moon key="d" />],
              ['light', 'Light', <Sun key="l" />],
              ['system', 'System', <Monitor key="s" />],
            ] as Array<[ThemePreference, string, React.ReactNode]>
          ).map(([id, label, icon]) => (
            <Button
              key={id}
              size="sm"
              variant={preference === id ? 'default' : 'outline'}
              onClick={() => setPreference(id)}
            >
              {icon}
              {label}
            </Button>
          ))}
        </div>
      </Panel>

      <Panel
        title="Phantom Blade Zero Install Folder"
        description="Used to auto-discover live saves and rolling backups."
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 font-mono text-xs text-muted-foreground">
            {settings.gameDir || 'Not configured (using default Steam paths)'}
          </div>
          <div className="flex items-center gap-2">
            {settings.gameDir && (
              <Button size="sm" variant="ghost" onClick={() => void resetGameDir()}>
                <RotateCcw />
                Auto-detect
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => void chooseGameDir()}>
              <FolderOpen />
              Browse…
            </Button>
          </div>
        </div>
      </Panel>

      <Panel title="Interface">
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <label htmlFor="set-compact" className="cursor-pointer text-xs font-medium">
                Compact density
              </label>
              <div className="text-[11px] text-muted-foreground">
                Use tighter cards and row spacing across Weapons, Gear, and Inventory
              </div>
            </div>
            <Switch
              id="set-compact"
              checked={settings.compactRows}
              onCheckedChange={(checked) => void setSettings({ compactRows: checked })}
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <div>
              <label htmlFor="set-ids" className="cursor-pointer text-xs font-medium">
                Show internal game IDs
              </label>
              <div className="text-[11px] text-muted-foreground">
                Display raw Unreal keys (e.g. AC_ResistNonBreak, XiGu:Bell:0) beside item and map entry names
              </div>
            </div>
            <Switch
              id="set-ids"
              checked={settings.showInternalIds}
              onCheckedChange={(checked) => void setSettings({ showInternalIds: checked })}
            />
          </div>
        </div>
      </Panel>

      {info && (
        <Panel title="About PBZ Companion">
          <div className="grid gap-1 text-xs text-muted-foreground">
            <div>Version: {info.version}</div>
            <div>
              Bundled catalog: {info.mapEntries} map completion entries · {info.quests} quests · {info.catalogItems}{' '}
              items · {info.missables} missables
            </div>
            {info.assets.assetsDir && <div>Optional local override folder: {info.assets.assetsDir}</div>}
          </div>
        </Panel>
      )}
    </div>
  );
}
