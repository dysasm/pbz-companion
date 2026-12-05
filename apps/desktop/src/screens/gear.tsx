import { ArrowUp, Check, CheckSquare, Plus, Shield, X } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { SearchField, StepperField } from '@/components/fields';
import { EmptyPanel, PageHeader, Toolbar } from '@/components/page';
import { useMultiSelection } from '@/components/selection';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useApp } from '@/lib/store';
import type { GearEntryView } from '@/lib/types';
import { cn } from '@/lib/utils';

export function GearScreen() {
  const gear = useApp((s) => s.gear);
  const pending = useApp((s) => s.pending);
  const showIds = useApp((s) => s.settings.showInternalIds);
  const compact = useApp((s) => s.settings.compactRows);
  const updateGear = useApp((s) => s.updateGear);
  const updateGearBatch = useApp((s) => s.updateGearBatch);

  const [kind, setKind] = useState<'all' | 'accessory' | 'medicine'>('all');
  const [ownership, setOwnership] = useState<'all' | 'owned' | 'missing'>('all');
  const [query, setQuery] = useState('');

  const rows = useMemo(() => {
    if (!gear) return [];
    const needle = query.trim().toLowerCase();
    return gear.filter((g) => {
      if (kind !== 'all' && g.kind !== kind) return false;
      if (ownership === 'owned' && !g.owned) return false;
      if (ownership === 'missing' && g.owned) return false;
      if (!needle) return true;
      return (
        g.name.toLowerCase().includes(needle) ||
        g.nameZh.toLowerCase().includes(needle) ||
        g.id.toLowerCase().includes(needle)
      );
    });
  }, [gear, kind, ownership, query]);

  const keyOf = useCallback((g: GearEntryView) => `${g.kind}:${g.id}`, []);
  const selection = useMultiSelection(rows, keyOf);

  if (!gear) {
    return <div className="h-64 animate-pulse rounded-xl border bg-card/40" />;
  }

  const busy = pending !== null;
  const selectedMissing = selection.selectedRows.filter((g) => !g.owned);
  const selectedMeds = selection.selectedRows.filter((g) => g.kind === 'medicine');

  function bulkUnlock() {
    if (selectedMissing.length === 0) return;
    void updateGearBatch(
      selectedMissing.map((g) => ({
        id: g.id,
        kind: g.kind,
        level: g.kind === 'accessory' ? 1 : 0,
        maxCharges: g.kind === 'medicine' ? 2 : null,
      })),
      `Unlocked ${selectedMissing.length} gear item${selectedMissing.length === 1 ? '' : 's'}`,
    );
    selection.clear();
  }

  function bulkSetLevel(level: number) {
    if (selection.selectedRows.length === 0) return;
    void updateGearBatch(
      selection.selectedRows.map((g) => ({
        id: g.id,
        kind: g.kind,
        level,
        maxCharges: g.kind === 'medicine' ? (g.owned ? g.maxCharges : 2) : null,
      })),
      `Set ${selection.selectedRows.length} gear item${selection.selectedRows.length === 1 ? '' : 's'} to Lv ${level}`,
    );
    selection.clear();
  }

  function bulkMaxMedicineCharges() {
    if (selectedMeds.length === 0) return;
    void updateGearBatch(
      selectedMeds.map((g) => ({
        id: g.id,
        kind: g.kind,
        level: g.owned ? g.level : 0,
        maxCharges: 99,
      })),
      `Set ${selectedMeds.length} medicine${selectedMeds.length === 1 ? '' : 's'} to 99 max charges`,
    );
    selection.clear();
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Accessories & Medicine"
        description="Inspect and edit owned Accessories and Medicines, adjust levels or medicine max charges, or select multiple cards for single-undo bulk edits."
      />

      <Toolbar>
        <SearchField value={query} onChange={setQuery} placeholder="Search accessories or medicine…" />
        <div className="flex gap-1 rounded-lg bg-muted/60 p-0.5">
          {(
            [
              ['all', 'All'],
              ['accessory', 'Accessories'],
              ['medicine', 'Medicine'],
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
                Unlock {selectedMissing.length}
              </Button>
            )}
            <Button size="xs" disabled={busy} onClick={() => bulkSetLevel(10)}>
              <ArrowUp />
              Set Lv 10
            </Button>
            {selectedMeds.length > 0 && (
              <Button size="xs" variant="outline" disabled={busy} onClick={bulkMaxMedicineCharges}>
                Max Charges (99)
              </Button>
            )}
            <Button size="xs" variant="ghost" onClick={selection.clear}>
              <X />
              Clear
            </Button>
          </div>
        </div>
      )}

      {rows.length === 0 ? (
        <EmptyPanel icon={<Shield />} title="No gear matches this filter" />
      ) : (
        <div className={cn('grid gap-3', compact ? 'md:grid-cols-3' : 'md:grid-cols-2')}>
          {rows.map((item) => {
            const key = keyOf(item);
            return (
              <GearCard
                key={key}
                item={item}
                busy={busy}
                compact={compact}
                showIds={showIds}
                selected={selection.isSelected(key)}
                onToggleSelect={(shift) => selection.toggle(key, shift)}
                onUpdate={(level, maxCharges) => void updateGear(item.id, item.kind, level, maxCharges)}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

function GearCard({
  item,
  busy,
  compact,
  showIds,
  selected,
  onToggleSelect,
  onUpdate,
}: {
  item: GearEntryView;
  busy: boolean;
  compact: boolean;
  showIds: boolean;
  selected: boolean;
  onToggleSelect: (shiftKey: boolean) => void;
  onUpdate: (level: number, maxCharges?: number | null) => void;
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
              aria-label={`Select ${item.name}`}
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
                <span className="font-heading text-sm font-semibold">{item.name}</span>
                <Badge variant="secondary" className="text-[10px]">
                  {item.kind === 'accessory' ? 'Accessory' : 'Medicine'}
                </Badge>
                {item.equipped && (
                  <Badge variant="default" className="text-[10px]">
                    Equipped
                  </Badge>
                )}
              </div>
              {showIds && <div className="font-mono text-[10px] text-muted-foreground">{item.id}</div>}
            </div>
          </div>
          <Badge variant={item.owned ? 'ok' : 'outline'}>{item.owned ? 'Owned' : 'Missing'}</Badge>
        </div>
        {!compact && item.description && (
          <p className="line-clamp-3 text-[11px] leading-relaxed text-muted-foreground">{item.description}</p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
        {item.owned ? (
          <>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <label htmlFor={`gl-${item.kind}-${item.id}`}>Level</label>
              <StepperField
                id={`gl-${item.kind}-${item.id}`}
                ariaLabel={`${item.name} level`}
                value={item.level}
                min={0}
                max={100}
                disabled={busy}
                onCommit={(val) => onUpdate(val, item.kind === 'medicine' ? item.maxCharges : null)}
              />
            </div>
            {item.kind === 'medicine' && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <label htmlFor={`gc-${item.id}`}>Max charges</label>
                <StepperField
                  id={`gc-${item.id}`}
                  ariaLabel={`${item.name} max charges`}
                  value={item.maxCharges}
                  min={0}
                  max={99}
                  disabled={busy}
                  onCommit={(val) => onUpdate(item.level, val)}
                />
              </div>
            )}
          </>
        ) : (
          <Button
            size="xs"
            variant="outline"
            disabled={busy}
            onClick={() => onUpdate(item.kind === 'accessory' ? 1 : 0, item.kind === 'medicine' ? 2 : null)}
            className="ml-auto"
          >
            <Plus />
            Unlock
          </Button>
        )}
      </div>
    </div>
  );
}
