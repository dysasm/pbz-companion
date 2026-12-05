import { act, useState } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NumberField } from '@/components/fields';
import { useMultiSelection } from '@/components/selection';
import { resetStoreState, useApp } from '@/lib/store';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  resetStoreState();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(node: React.ReactNode) {
  act(() => root.render(node));
}

function typeInto(input: HTMLInputElement, text: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  act(() => {
    setter?.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function input(): HTMLInputElement {
  const el = container.querySelector('input');
  if (!el) throw new Error('no input rendered');
  return el;
}

describe('NumberField', () => {
  it('follows the value prop after undo or discard instead of keeping a stale draft', () => {
    render(<NumberField value={10} onCommit={() => undefined} ariaLabel="Level" />);
    expect(input().value).toBe('10');

    render(<NumberField value={20} onCommit={() => undefined} ariaLabel="Level" />);
    expect(input().value).toBe('20');
  });

  it('commits a clamped integer on blur and releases the draft guard', () => {
    const onCommit = vi.fn();
    render(<NumberField value={10} max={100} onCommit={onCommit} ariaLabel="Level" />);

    act(() => input().focus());
    typeInto(input(), '1,250');
    expect(useApp.getState().activeDrafts).toBe(1);
    act(() => input().blur());

    expect(onCommit).toHaveBeenCalledWith(100);
    expect(useApp.getState().activeDrafts).toBe(0);
  });

  it('reverts on Escape without committing', () => {
    const onCommit = vi.fn();
    render(<NumberField value={10} onCommit={onCommit} ariaLabel="Level" />);

    act(() => input().focus());
    typeInto(input(), '55');
    act(() => {
      input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });

    expect(onCommit).not.toHaveBeenCalled();
    expect(input().value).toBe('10');
    expect(useApp.getState().activeDrafts).toBe(0);
  });

  it('ignores text that is not a whole number', () => {
    const onCommit = vi.fn();
    render(<NumberField value={10} onCommit={onCommit} ariaLabel="Level" />);

    act(() => input().focus());
    typeInto(input(), '12abc');
    act(() => input().blur());

    expect(onCommit).not.toHaveBeenCalled();
    expect(input().value).toBe('10');
  });
});

const keyOf = (row: string) => row;
let api: ReturnType<typeof useMultiSelection<string>> | null = null;

function Harness({ initial }: { initial: string[] }) {
  const [rows, setRows] = useState(initial);
  api = useMultiSelection(rows, keyOf);
  return (
    <button type="button" onClick={() => setRows(rows.filter((r) => r !== 'b'))}>
      hide b
    </button>
  );
}

describe('useMultiSelection', () => {
  it('never keeps rows selected once a filter hides them', () => {
    render(<Harness initial={['a', 'b', 'c']} />);
    act(() => api?.selectAll());
    expect(api?.selectedKeys).toEqual(['a', 'b', 'c']);

    act(() => container.querySelector('button')?.click());
    expect(api?.selectedKeys).toEqual(['a', 'c']);
  });

  it('selects a range with Shift-click', () => {
    render(<Harness initial={['a', 'b', 'c', 'd']} />);
    act(() => api?.toggle('a'));
    act(() => api?.toggle('c', true));
    expect(api?.selectedKeys).toEqual(['a', 'b', 'c']);
  });
});
