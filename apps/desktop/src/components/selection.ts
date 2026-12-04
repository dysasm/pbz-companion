import { useMemo, useState } from 'react';

/**
 * Multi-select state scoped strictly to currently visible `rows` so filtering
 * never silently bulk-edits hidden entries. Supports click toggle, Ctrl/Cmd-click,
 * Shift-click range selection, Select all visible, and Clear.
 */
export function useMultiSelection<T>(rows: T[], keyOf: (row: T) => string) {
  const [rawSelected, setRawSelected] = useState<string[]>([]);
  const [anchor, setAnchor] = useState<string | null>(null);

  const visibleKeys = useMemo(() => new Set(rows.map(keyOf)), [keyOf, rows]);
  const selectedKeys = useMemo(() => rawSelected.filter((k) => visibleKeys.has(k)), [rawSelected, visibleKeys]);
  const selectedSet = useMemo(() => new Set(selectedKeys), [selectedKeys]);
  const selectedRows = useMemo(() => rows.filter((r) => selectedSet.has(keyOf(r))), [keyOf, rows, selectedSet]);

  function toggle(key: string, shiftKey = false) {
    if (shiftKey && anchor && visibleKeys.has(anchor)) {
      const keys = rows.map(keyOf);
      const a = keys.indexOf(anchor);
      const b = keys.indexOf(key);
      if (a >= 0 && b >= 0) {
        const [lo, hi] = a <= b ? [a, b] : [b, a];
        const range = keys.slice(lo, hi + 1);
        setRawSelected((prev) => {
          const next = new Set(prev.filter((k) => visibleKeys.has(k)));
          for (const k of range) next.add(k);
          return [...next];
        });
        return;
      }
    }
    setAnchor(key);
    setRawSelected((prev) => {
      const filtered = prev.filter((k) => visibleKeys.has(k));
      return filtered.includes(key) ? filtered.filter((k) => k !== key) : [...filtered, key];
    });
  }

  function selectAll() {
    setRawSelected(rows.map(keyOf));
  }

  function clear() {
    setRawSelected([]);
    setAnchor(null);
  }

  return {
    selectedKeys,
    selectedSet,
    selectedRows,
    isSelected: (key: string) => selectedSet.has(key),
    toggle,
    selectAll,
    clear,
  };
}
