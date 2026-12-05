import { Backpack, Check, CheckSquare, Plus, Trash2, X } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { NumberField, SearchField } from '@/components/fields';
import { EmptyPanel, PageHeader, Panel, Toolbar } from '@/components/page';
import { useMultiSelection } from '@/components/selection';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { subcategoryLabel } from '@/lib/format';
import { useApp } from '@/lib/store';
import type { InventoryEntryView } from '@/lib/types';
import { cn } from '@/lib/utils';

const PAGE_STEP = 200;

export function InventoryScreen() {
  const inventory = useApp((s) => s.inventory);
  const pending = useApp((s) => s.pending);
  const compact = useApp((s) => s.settings.compactRows);
  const showIds = useApp((s) => s.settings.showInternalIds);
  const setInventoryAmount = useApp((s) => s.setInventoryAmount);
  const setInventoryBatch = useApp((s) => s.setInventoryBatch);

  const [query, setQuery] = useState('');
  const [ownership, setOwnership] = useState<'owned' | 'all' | 'missing'>('owned');
  const [subcat, setSubcat] = useState('all');
  const [limit, setLimit] = useState(PAGE_STEP);
  const [bulkQty, setBulkQty] = useState('10');

  const subcats = useMemo(() => {
    if (!inventory) return [];
    const set = new Set<string>();
    for (const item of inventory) {
      if (item.subcategory) set.add(item.subcategory);
    }
    return [...set].sort((a, b) => subcategoryLabel(a).localeCompare(subcategoryLabel(b)));
  }, [inventory]);

  const rows = useMemo(() => {
    if (!inventory) return [];
    const needle = query.trim().toLowerCase();
    return inventory.filter((item) => {
      if (ownership === 'owned' && !item.owned) return false;
      if (ownership === 'missing' && item.owned) return false;
      if (subcat !== 'all' && item.subcategory !== subcat) return false;
      if (!needle) return true;
      return (
        item.name.toLowerCase().includes(needle) ||
        item.nameZh.toLowerCase().includes(needle) ||
        item.id.toLowerCase().includes(needle)
      );
    });
  }, [inventory, ownership, query, subcat]);

  const shown = useMemo(() => rows.slice(0, limit), [limit, rows]);
  const keyOf = useCallback((item: InventoryEntryView) => item.id, []);
  const selection = useMultiSelection(shown, keyOf);

  if (!inventory) {
    return <div className="h-64 animate-pulse rounded-xl border bg-card/40" />;
  }

  const busy = pending !== null;

  function applyBulkQty(amount: number) {
    if (selection.selectedRows.length === 0) return;
    const clamped = Math.max(0, Math.min(99_999, amount));
    void setInventoryBatch(
      selection.selectedRows.map((item) => ({ id: item.id, amount: clamped })),
      clamped === 0
        ? `Removed ${selection.selectedRows.length} item${selection.selectedRows.length === 1 ? '' : 's'}`
        : `Set ${selection.selectedRows.length} item${selection.selectedRows.length === 1 ? '' : 's'} to ×${clamped}`,
    );
    selection.clear();
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Inventory"
        description="Search all materials, keys, records, memory flowers, and quest items in InventoryInfos. Select multiple rows (Shift-click for ranges) for single-undo batch edits."
      />

      <Toolbar>
        <SearchField
          value={query}
          onChange={(v) => {
            setQuery(v);
            setLimit(PAGE_STEP);
          }}
          placeholder="Search by English name, Chinese name, or item ID…"
        />
        <div className="flex gap-1 rounded-lg bg-muted/60 p-0.5">
          {(
            [
              ['owned', 'Owned'],
              ['all', 'All'],
              ['missing', 'Not Owned'],
            ] as const
          ).map(([id, label]) => (
            <Button
              key={id}
              size="xs"
              variant={ownership === id ? 'secondary' : 'ghost'}
              onClick={() => {
                setOwnership(id);
                setLimit(PAGE_STEP);
              }}
            >
              {label}
            </Button>
          ))}
        </div>
        <Select
          value={subcat}
          onValueChange={(val) => {
            setSubcat(val);
            setLimit(PAGE_STEP);
          }}
        >
          <SelectTrigger aria-label="Filter subcategory" className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Every subcategory</SelectItem>
            {subcats.map((s) => (
              <SelectItem key={s} value={s}>
                {subcategoryLabel(s)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {shown.length > 0 && (
          <Button
            size="xs"
            variant="outline"
            onClick={() => (selection.selectedKeys.length === shown.length ? selection.clear() : selection.selectAll())}
          >
            <CheckSquare className="size-3.5" />
            {selection.selectedKeys.length === shown.length ? 'Clear all' : `Select shown (${shown.length})`}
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
            <Input
              aria-label="Batch quantity"
              type="number"
              min={0}
              max={99999}
              value={bulkQty}
              onChange={(e) => setBulkQty(e.target.value)}
              className="numeric h-7 w-20 font-mono text-xs"
            />
            <Button
              size="xs"
              disabled={busy}
              onClick={() => {
                const parsed = Number.parseInt(bulkQty, 10);
                if (!Number.isNaN(parsed)) applyBulkQty(parsed);
              }}
            >
              Set all
            </Button>
            <Button size="xs" variant="outline" disabled={busy} onClick={() => applyBulkQty(99)}>
              ×99
            </Button>
            <Button
              size="xs"
              variant="outline"
              disabled={busy}
              className="hover:border-destructive hover:text-destructive"
              onClick={() => applyBulkQty(0)}
            >
              <Trash2 />
              Remove
            </Button>
            <Button size="xs" variant="ghost" onClick={selection.clear}>
              <X />
              Clear
            </Button>
          </div>
        </div>
      )}

      {shown.length === 0 ? (
        <EmptyPanel icon={<Backpack />} title="No items match this filter" />
      ) : (
        <Panel
          title="Items"
          description={
            rows.length > shown.length
              ? `Showing ${shown.length} of ${rows.length} matching items`
              : `${rows.length} matching items`
          }
          contentClassName="p-0"
        >
          <ul className="divide-y">
            {shown.map((item) => (
              <InventoryRow
                key={item.id}
                item={item}
                busy={busy}
                compact={compact}
                showIds={showIds}
                selected={selection.isSelected(item.id)}
                onToggleSelect={(shift) => selection.toggle(item.id, shift)}
                onSetAmount={(amt) => void setInventoryAmount(item.id, amt)}
              />
            ))}
          </ul>
          {rows.length > shown.length && (
            <div className="flex items-center justify-center gap-2 border-t bg-card/50 px-4 py-2.5">
              <Button size="xs" variant="outline" onClick={() => setLimit((n) => n + PAGE_STEP)}>
                Show {Math.min(PAGE_STEP, rows.length - shown.length)} more
              </Button>
              <Button size="xs" variant="ghost" onClick={() => setLimit(rows.length)}>
                Show all ({rows.length})
              </Button>
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}

function InventoryRow({
  item,
  busy,
  compact,
  showIds,
  selected,
  onToggleSelect,
  onSetAmount,
}: {
  item: InventoryEntryView;
  busy: boolean;
  compact: boolean;
  showIds: boolean;
  selected: boolean;
  onToggleSelect: (shiftKey: boolean) => void;
  onSetAmount: (amount: number) => void;
}) {
  return (
    <li
      className={cn(
        'flex flex-wrap items-center justify-between gap-3 px-4 text-xs transition-colors hover:bg-accent/25',
        compact ? 'py-1.5' : 'py-2.5',
        selected && 'bg-brand-soft/60',
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <button
          type="button"
          aria-pressed={selected}
          aria-label={`Select ${item.name}`}
          onClick={(e) => onToggleSelect(e.shiftKey)}
          className={cn(
            'flex size-4 shrink-0 items-center justify-center rounded border transition-colors',
            selected
              ? 'border-brand bg-brand text-brand-foreground'
              : 'border-border bg-secondary text-transparent hover:border-brand-dim',
          )}
        >
          <Check className="size-3" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{item.name}</span>
            {item.subcategory && (
              <Badge variant="outline" className="text-[10px]" title={item.subcategory}>
                {subcategoryLabel(item.subcategory)}
              </Badge>
            )}
            {showIds && <span className="font-mono text-[10px] text-muted-foreground">{item.id}</span>}
          </div>
          {!compact && item.description && (
            <p className="mt-0.5 line-clamp-1 text-[11px] text-muted-foreground">{item.description}</p>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {item.owned ? (
          <>
            <NumberField
              ariaLabel={`${item.name} quantity`}
              min={0}
              max={99_999}
              disabled={busy}
              value={item.amount}
              onCommit={onSetAmount}
              className="h-7 w-20"
            />
            <Button
              size="icon-sm"
              variant="ghost"
              disabled={busy}
              title="Remove item"
              onClick={() => onSetAmount(0)}
              className="text-muted-foreground hover:text-destructive"
            >
              <Trash2 />
            </Button>
          </>
        ) : (
          <Button size="xs" variant="outline" disabled={busy} onClick={() => onSetAmount(1)}>
            <Plus />
            Add ×1
          </Button>
        )}
      </div>
    </li>
  );
}
