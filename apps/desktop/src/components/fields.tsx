import { Minus, Plus, Search, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useApp } from '@/lib/store';
import { cn } from '@/lib/utils';

/**
 * Controlled integer input that renders `value` directly when idle (`draft === null`)
 * and commits on Enter or blur. Prevents stale draft values across Undo, Discard,
 * slot switches, clamping, and programmatic updates (like "Add ×1").
 */
export function NumberField({
  id,
  value,
  onCommit,
  min = 0,
  max,
  disabled,
  className,
  placeholder,
  ariaLabel,
}: {
  id?: string;
  value: number;
  onCommit: (value: number) => unknown;
  min?: number;
  max?: number;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
  ariaLabel?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const draftActive = useRef(false);

  const markDraft = (active: boolean): void => {
    if (draftActive.current === active) return;
    draftActive.current = active;
    useApp.getState().markDraft(active);
  };

  useEffect(() => {
    return () => {
      if (draftActive.current) {
        draftActive.current = false;
        useApp.getState().markDraft(false);
      }
    };
  }, []);

  const commit = (): void => {
    if (!draftActive.current || draft === null) {
      setDraft(null);
      return;
    }
    markDraft(false);
    const currentDraft = draft;
    setDraft(null);
    const cleaned = currentDraft.replace(/[,\s_]/g, '');
    if (!/^-?\d+$/.test(cleaned)) return;
    const parsed = Number.parseInt(cleaned, 10);
    if (!Number.isSafeInteger(parsed)) return;
    const clamped = Math.max(min, max !== undefined ? Math.min(max, parsed) : parsed);
    if (clamped === value) return;
    void onCommit(clamped);
  };

  return (
    <Input
      id={id}
      type="text"
      inputMode="numeric"
      aria-label={ariaLabel}
      className={cn('numeric h-8 w-24 font-mono text-right', className)}
      value={draft ?? String(value)}
      disabled={disabled}
      placeholder={placeholder}
      onChange={(event) => {
        setDraft(event.target.value);
        markDraft(true);
      }}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.currentTarget.blur();
        } else if (event.key === 'Escape') {
          markDraft(false);
          setDraft(null);
          event.currentTarget.blur();
        }
      }}
    />
  );
}

/**
 * Compact integer stepper (− / NumberField / +) for levels and charges.
 * Uses `onMouseDown={(e) => e.preventDefault()}` so clicking steppers never
 * races blur on an active input.
 */
export function StepperField({
  id,
  value,
  onCommit,
  min = 0,
  max,
  disabled,
  className,
  ariaLabel,
}: {
  id?: string;
  value: number;
  onCommit: (value: number) => unknown;
  min?: number;
  max: number;
  disabled?: boolean;
  className?: string;
  ariaLabel: string;
}) {
  return (
    <div className={cn('flex items-center gap-1', className)}>
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        className="size-7"
        title={`Lower ${ariaLabel}`}
        disabled={disabled || value <= min}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => void onCommit(Math.max(min, value - 1))}
      >
        <Minus className="size-3" />
        <span className="sr-only">Lower {ariaLabel}</span>
      </Button>
      <NumberField
        id={id}
        value={value}
        onCommit={onCommit}
        min={min}
        max={max}
        disabled={disabled}
        ariaLabel={ariaLabel}
        className="h-7 w-14 text-center"
      />
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        className="size-7"
        title={`Raise ${ariaLabel}`}
        disabled={disabled || value >= max}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => void onCommit(Math.min(max, value + 1))}
      >
        <Plus className="size-3" />
        <span className="sr-only">Raise {ariaLabel}</span>
      </Button>
    </div>
  );
}

export function SearchField({
  value,
  onChange,
  placeholder,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <div className={cn('relative min-w-44 flex-1', className)}>
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder ?? 'Search…'}
        className={cn('h-8 pl-8 text-xs', value && 'pr-7')}
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onChange('')}
          className="absolute top-1/2 right-1.5 flex size-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-sm text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  );
}
