import { ArrowUp, Check, CheckSquare, Plus, Sparkles, Swords, X } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { SearchField, StepperField } from '@/components/fields';
import { EmptyPanel, PageHeader, Toolbar } from '@/components/page';
import { useMultiSelection } from '@/components/selection';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { useApp } from '@/lib/store';
import type { WeaponEntryView } from '@/lib/types';
import { cn } from '@/lib/utils';

export function WeaponsScreen() {
  const weapons = useApp((s) => s.weapons);
  const pending = useApp((s) => s.pending);
  const showIds = useApp((s) => s.settings.showInternalIds);
  const compact = useApp((s) => s.settings.compactRows);
  const updateWeapon = useApp((s) => s.updateWeapon);
  const updateWeaponsBatch = useApp((s) => s.updateWeaponsBatch);

  const [kind, setKind] = useState<'all' | 'weapon' | 'phantom'>('all');
  const [ownership, setOwnership] = useState<'all' | 'owned' | 'missing'>('all');
  const [query, setQuery] = useState('');

  const rows = useMemo(() => {
    if (!weapons) return [];
    const needle = query.trim().toLowerCase();
    return weapons.filter((w) => {
      if (kind !== 'all' && w.kind !== kind) return false;
      if (ownership === 'owned' && !w.owned) return false;
      if (ownership === 'missing' && w.owned) return false;
      if (!needle) return true;
      return (
        w.name.toLowerCase().includes(needle) ||
        w.nameZh.toLowerCase().includes(needle) ||
        w.id.toLowerCase().includes(needle)
      );
    });
  }, [kind, ownership, query, weapons]);

  const keyOf = useCallback((w: WeaponEntryView) => `${w.kind}:${w.id}`, []);
  const selection = useMultiSelection(rows, keyOf);

  if (!weapons) {
    return <div className="h-64 animate-pulse rounded-xl border bg-card/40" />;
  }

  const busy = pending !== null;
  const selectedMissing = selection.selectedRows.filter((w) => !w.owned);
  const selectedOwned = selection.selectedRows.filter((w) => w.owned);

  function bulkUnlock() {
    if (selectedMissing.length === 0) return;
    void updateWeaponsBatch(
      selectedMissing.map((w) => ({ id: w.id, kind: w.kind, level: 30, snapSoul: true })),
      `Unlocked ${selectedMissing.length} weapon${selectedMissing.length === 1 ? '' : 's'} (Lv 30)`,
    );
    selection.clear();
  }

  function bulkMaxLevel() {
    if (selection.selectedRows.length === 0) return;
    void updateWeaponsBatch(
      selection.selectedRows.map((w) => ({
        id: w.id,
        kind: w.kind,
        level: 100,
        snapSoul: w.owned ? w.snapSoul : true,
      })),
      `Set ${selection.selectedRows.length} weapon${selection.selectedRows.length === 1 ? '' : 's'} to Lv 100`,
    );
    selection.clear();
  }

  function bulkSnapSoul(enabled: boolean) {
    const targets = selectedOwned.length > 0 ? selectedOwned : selection.selectedRows;
    if (targets.length === 0) return;
    void updateWeaponsBatch(
      targets.map((w) => ({
        id: w.id,
        kind: w.kind,
        level: w.owned ? w.level : 30,
        snapSoul: enabled,
      })),
      `${enabled ? 'Enabled' : 'Disabled'} Snap Soul on ${targets.length} weapon${targets.length === 1 ? '' : 's'}`,
    );
    selection.clear();
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Weapons & Phantom Edges"
        description="Edit weapon levels, toggle Snap Soul mastery, or select multiple cards (Shift-click for ranges) for single-undo bulk edits."
      />

      <Toolbar>
        <SearchField value={query} onChange={setQuery} placeholder="Search weapons or Phantom Edges…" />
        <div className="flex gap-1 rounded-lg bg-muted/60 p-0.5">
          {(
            [
              ['all', 'All'],
              ['weapon', 'Main Weapons'],
              ['phantom', 'Phantom Edges'],
            ] as const
          ).map(([id, label]) => (
            <Button key={id} size="xs" variant={kind === id ? 'secondary' : 'ghost'} onClick={() => setKind(id)}>
              {label}
            </Button>
          ))}
        </div>
        <div className="flex gap-1 rounded-lg bg-muted/60 p-0.5">
          {(
            [
              ['all', 'All'],
              ['owned', 'Owned'],
              ['missing', 'Missing'],
            ] as const
          ).map(([id, label]) => (
            <Button
              key={id}
              size="xs"
              variant={ownership === id ? 'secondary' : 'ghost'}
              onClick={() => setOwnership(id)}
            >
              {label}
            </Button>
          ))}
        </div>
        {rows.length > 0 && (
          <Button
            size="xs"
            variant="outline"
            onClick={() => (selection.selectedKeys.length === rows.length ? selection.clear() : selection.selectAll())}
          >
            <CheckSquare className="size-3.5" />
            {selection.selectedKeys.length === rows.length ? 'Clear all' : `Select visible (${rows.length})`}
          </Button>
        )}
      </Toolbar>

      {selection.selectedRows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-dim/70 bg-brand-soft px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2 font-medium text-brand">
            <span className="numeric">{selection.selectedRows.length} selected</span>
            <span className="text-[11px] font-normal text-muted-foreground">· 1 undo step</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {selectedMissing.length > 0 && (
              <Button size="xs" variant="outline" disabled={busy} onClick={bulkUnlock}>
                <Plus />
                Unlock {selectedMissing.length} (Lv 30)
              </Button>
            )}
            <Button size="xs" disabled={busy} onClick={bulkMaxLevel}>
              <ArrowUp />
              Max Lv 100
            </Button>
            <Button size="xs" variant="outline" disabled={busy} onClick={() => bulkSnapSoul(true)}>
              <Sparkles />
              Snap Soul On
            </Button>
            <Button size="xs" variant="outline" disabled={busy} onClick={() => bulkSnapSoul(false)}>
              Snap Soul Off
            </Button>
            <Button size="xs" variant="ghost" onClick={selection.clear}>
              <X />
              Clear
            </Button>
          </div>
        </div>
      )}

      {rows.length === 0 ? (
        <EmptyPanel icon={<Swords />} title="No weapons match this filter" />
      ) : (
        <div className={cn('grid gap-3', compact ? 'md:grid-cols-3' : 'md:grid-cols-2')}>
          {rows.map((w) => {
            const key = keyOf(w);
            return (
              <WeaponCard
                key={key}
                weapon={w}
                busy={busy}
                compact={compact}
                showIds={showIds}
                selected={selection.isSelected(key)}
                onToggleSelect={(shift) => selection.toggle(key, shift)}
                onUpdate={(level, snap) => void updateWeapon(w.id, w.kind, level, snap)}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

function WeaponCard({
  weapon,
  busy,
  compact,
  showIds,
  selected,
  onToggleSelect,
  onUpdate,
}: {
  weapon: WeaponEntryView;
  busy: boolean;
  compact: boolean;
  showIds: boolean;
  selected: boolean;
  onToggleSelect: (shiftKey: boolean) => void;
  onUpdate: (level: number, snapSoul: boolean) => void;
}) {
  return (
    <div
      className={cn(
        'flex flex-col justify-between gap-3 rounded-xl border bg-card/80 shadow-xs transition-colors',
        compact ? 'p-3' : 'p-4',
        selected ? 'border-brand ring-2 ring-brand/40' : 'border-border',
      )}
    >
      <div className="space-y-1.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-2">
            <button
              type="button"
              aria-pressed={selected}
              aria-label={`Select ${weapon.name}`}
              onClick={(e) => onToggleSelect(e.shiftKey)}
              className={cn(
                'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border transition-colors',
                selected
                  ? 'border-brand bg-brand text-brand-foreground'
                  : 'border-border bg-secondary text-transparent hover:border-brand-dim',
              )}
            >
              <Check className="size-3" />
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-heading text-sm font-semibold">{weapon.name}</span>
                <Badge variant={weapon.kind === 'weapon' ? 'secondary' : 'outline'} className="text-[10px]">
                  {weapon.kind === 'weapon' ? 'Main' : 'Phantom Edge'}
                </Badge>
                {weapon.equipped && (
                  <Badge variant="default" className="text-[10px]">
                    Equipped
                  </Badge>
                )}
              </div>
              {showIds && <div className="font-mono text-[10px] text-muted-foreground">{weapon.id}</div>}
            </div>
          </div>
          <Badge variant={weapon.owned ? 'ok' : 'outline'}>{weapon.owned ? 'Owned' : 'Missing'}</Badge>
        </div>
        {!compact && weapon.description && (
          <p className="line-clamp-3 text-[11px] leading-relaxed text-muted-foreground">{weapon.description}</p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
        {weapon.owned ? (
          <>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <label htmlFor={`wl-${weapon.kind}-${weapon.id}`}>Level</label>
              <StepperField
                id={`wl-${weapon.kind}-${weapon.id}`}
                ariaLabel={`${weapon.name} level`}
                value={weapon.level}
                min={0}
                max={100}
                disabled={busy}
                onCommit={(val) => onUpdate(val, weapon.snapSoul)}
              />
            </div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Sparkles className="size-3.5 text-brand" />
              <label htmlFor={`ws-${weapon.kind}-${weapon.id}`} className="cursor-pointer">
                Snap Soul
              </label>
              <Switch
                id={`ws-${weapon.kind}-${weapon.id}`}
                disabled={busy}
                checked={weapon.snapSoul}
                onCheckedChange={(checked) => onUpdate(weapon.level, checked)}
              />
            </div>
          </>
        ) : (
          <Button size="xs" variant="outline" disabled={busy} onClick={() => onUpdate(30, true)} className="ml-auto">
            <Plus />
            Unlock (Lv 30)
          </Button>
        )}
      </div>
    </div>
  );
}
