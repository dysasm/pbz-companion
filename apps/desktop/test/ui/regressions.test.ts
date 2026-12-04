import { beforeAll, describe, expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import { openEditor, openMapPanel, problems, settle, startApp, viewport } from './harness';
import { layoutProblems } from './layout';

function must<T>(value: T | null | undefined, what: string): T {
  expect(value, `expected ${what}`).toBeTruthy();
  if (value === null || value === undefined) throw new Error(`missing ${what}`);
  return value;
}

describe('UI regressions', () => {
  let useAppRef: Awaited<ReturnType<typeof startApp>>['useApp'];

  beforeAll(async () => {
    const started = await startApp({ theme: 'dark', mode: 'map', panelTab: 'completion' });
    useAppRef = started.useApp;
    await viewport(1280, 800);
  });

  test('#1 Inventory Add ×1 updates the quantity field immediately and Undo reverts it', async () => {
    const beforeProblems = problems.length;
    await openEditor('inventory');

    const notOwnedBtn = must(
      [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Not Owned'),
      'Not Owned button',
    );
    await userEvent.click(notOwnedBtn);
    await settle();

    const firstRow = must(document.querySelector('ul li'), 'first unowned inventory row');
    const itemName = must(firstRow.querySelector('.font-medium')?.textContent?.trim(), 'item name');

    const addBtn = must(
      [...firstRow.querySelectorAll('button')].find((b) => b.textContent?.includes('Add ×1')),
      'Add ×1 button',
    );
    await userEvent.click(addBtn);
    await settle();

    // Switch to Owned and verify the item's quantity input shows "1" (not stale "0")
    const ownedBtn = must(
      [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Owned'),
      'Owned button',
    );
    await userEvent.click(ownedBtn);
    await settle();

    const input = must(
      document.querySelector<HTMLInputElement>(`input[aria-label="${CSS.escape(itemName)} quantity"]`),
      'quantity input',
    );
    expect(input.value).toBe('1');
    expect(useAppRef.getState().save?.dirty).toBe(true);
    expect(useAppRef.getState().save?.canUndo).toBe(true);

    // Undo reverts it back to clean
    await useAppRef.getState().undoEdit();
    await settle();
    expect(useAppRef.getState().save?.dirty).toBe(false);
    expect(problems.slice(beforeProblems)).toEqual([]);
  });

  test('#2 Weapons multi-select bulk Max Lv 100 stages one undo step and Undo reverts all', async () => {
    const beforeProblems = problems.length;
    await openEditor('weapons');

    const selectBtns = [...document.querySelectorAll<HTMLButtonElement>('button[aria-label^="Select "]')];
    expect(selectBtns.length).toBeGreaterThanOrEqual(3);

    await userEvent.click(must(selectBtns[0], 'first weapon select button'));
    await userEvent.click(must(selectBtns[1], 'second weapon select button'));
    await settle();

    expect(document.body.textContent).toContain('2 selected');
    const maxBtn = must(
      [...document.querySelectorAll('button')].find((b) => b.textContent?.includes('Max Lv 100')),
      'Max Lv 100 button',
    );
    await userEvent.click(maxBtn);
    await settle();

    expect(useAppRef.getState().save?.undoDepth).toBe(1);
    const updated = useAppRef.getState().weapons ?? [];
    expect(updated[0]?.level).toBe(100);
    expect(updated[1]?.level).toBe(100);

    await useAppRef.getState().undoEdit();
    await settle();
    expect(useAppRef.getState().save?.dirty).toBe(false);
    expect(problems.slice(beforeProblems)).toEqual([]);
  });

  test('#3 Gear medicine max-charges stepper reflects exact value including 0', async () => {
    const beforeProblems = problems.length;
    await openEditor('gear');

    const medFilter = must(
      [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Medicine'),
      'Medicine filter button',
    );
    await userEvent.click(medFilter);
    await settle();

    const firstOwnedMed = must(
      (useAppRef.getState().gear ?? []).find((g) => g.kind === 'medicine' && g.owned),
      'owned medicine',
    );

    // Set max charges to 0 and ensure input displays "0", not fallback "2"
    await useAppRef.getState().updateGear(firstOwnedMed.id, 'medicine', firstOwnedMed.level, 0);
    await settle();

    const selector = `input[aria-label="${CSS.escape(firstOwnedMed.name)} max charges"]`;
    const input = must(document.querySelector<HTMLInputElement>(selector), 'max charges input');
    expect(input.value).toBe('0');

    await useAppRef.getState().undoEdit();
    await settle();
    const afterUndo = must(document.querySelector<HTMLInputElement>(selector), 'max charges input after undo');
    expect(afterUndo.value).toBe(String(firstOwnedMed.maxCharges));
    expect(problems.slice(beforeProblems)).toEqual([]);
  });

  test('#4 MapCanvas wheel zoom produces no passive-listener warning and Escape closes popups', async () => {
    const beforeProblems = problems.length;
    await openMapPanel('completion');

    const stage = must(document.querySelector<HTMLElement>('[data-map-stage]'), 'map stage');

    // Dispatch a wheel event to verify non-passive wheel handling (no console warning)
    stage.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, clientX: 700, clientY: 400, cancelable: true }));
    await settle();

    // Focus a marker to open its popup, then dismiss with Escape
    const firstRegion = useAppRef.getState().activeMapRegion;
    const sampleEntry = must(
      useAppRef.getState().world?.entries.find((e) => e.mapRegion === firstRegion && e.u !== null && e.v !== null),
      'sample map entry',
    );

    useAppRef.getState().focusOnMap(firstRegion, sampleEntry.key);
    await settle();
    expect(document.querySelector('[data-map-popup]')).not.toBeNull();

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle();
    expect(document.querySelector('[data-map-popup]')).toBeNull();

    // Switching region resets zoom back to default (~108%) even after a previous entry focus
    const otherRegion = must(
      useAppRef.getState().world?.mapRegions.find((r) => r.id !== firstRegion),
      'second map region',
    );
    useAppRef.getState().setActiveMapRegion(otherRegion.id);
    await settle();
    expect(stage.textContent).toContain('108%');
    expect(problems.slice(beforeProblems)).toEqual([]);
  });

  test('#5 Chronicle renders PoNR notes & missable details; Quests shows human-readable missable names & search', async () => {
    const beforeProblems = problems.length;
    await openMapPanel('chronicle');
    expect(document.body.textContent).toContain('Talk to the frightened deserter');

    await openMapPanel('quests');
    const search = must(
      document.querySelector<HTMLInputElement>('input[placeholder*="Search quests"]'),
      'quest search input',
    );

    const questWithMissable = must(
      useAppRef.getState().quests?.quests.find((q) => q.missableIds.length > 0),
      'quest with missable',
    );

    const allBtn = must(
      [...document.querySelectorAll('button')].find((b) => b.textContent?.trim().startsWith('All ')),
      'All quests pill',
    );
    await userEvent.click(allBtn);
    await settle();

    await userEvent.fill(search, questWithMissable.title);
    await settle();

    const questBtn = must(
      [...document.querySelectorAll('button')].find((b) => b.textContent?.includes(questWithMissable.title)),
      'matching quest row',
    );
    await userEvent.click(questBtn);
    await settle();

    const missId = must(questWithMissable.missableIds[0], 'missable id');
    const missName = must(
      useAppRef.getState().missables?.missables.find((m) => m.id === missId)?.name,
      'missable display name',
    );
    expect(document.body.textContent).toContain(`Missable: ${missName}`);
    await userEvent.clear(search);
    await settle();
    expect(problems.slice(beforeProblems)).toEqual([]);
  });

  test('#6 Overview shows First Playthrough (not NG+0) and shadcn Select for Difficulty', async () => {
    const beforeProblems = problems.length;
    await openEditor('overview');

    expect(document.body.textContent).toContain('First Playthrough');
    expect(document.body.textContent).not.toContain('NG+0');
    expect(document.querySelector('select')).toBeNull();
    expect(document.querySelector('[data-slot="select-trigger"][aria-label="Difficulty"]')).not.toBeNull();
    expect(layoutProblems()).toEqual([]);
    expect(problems.slice(beforeProblems)).toEqual([]);
  });

  test('#7 Pointer cursor affordances on enabled controls, grab on map, default on raw JSON', async () => {
    const beforeProblems = problems.length;
    await openEditor('raw');

    const firstSectionBtn = must(
      [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.includes('Player')),
      'Player raw section button',
    );
    expect(getComputedStyle(firstSectionBtn).cursor).toBe('pointer');

    await userEvent.click(firstSectionBtn);
    await settle();
    const pre = must(document.querySelector<HTMLElement>('pre'), 'raw JSON pre');
    expect(pre.textContent).toContain('Dust');
    expect(getComputedStyle(pre).cursor).toBe('default');

    await openMapPanel('completion');
    const stage = must(document.querySelector<HTMLElement>('[data-map-stage]'), 'map stage');
    expect(getComputedStyle(stage).cursor).toBe('grab');
    expect(problems.slice(beforeProblems)).toEqual([]);
  });

  test('#8 Light mode uses warm parchment surfaces (no hardcoded dark hex backgrounds)', async () => {
    const beforeProblems = problems.length;
    await useAppRef.getState().setSettings({ theme: 'light' });
    await openMapPanel('completion');

    expect(document.documentElement.classList.contains('light')).toBe(true);
    const brandBadge = must(document.querySelector<HTMLElement>('aside header div > div'), 'brand badge');
    // Should NOT be the old hardcoded dark hex rgb(27, 24, 18) (#1b1812)
    expect(getComputedStyle(brandBadge).backgroundColor).not.toBe('rgb(27, 24, 18)');

    await useAppRef.getState().setSettings({ theme: 'dark' });
    await settle();
    expect(problems.slice(beforeProblems)).toEqual([]);
  });

  test('#9 Closing save disables save-only editor tabs instead of rendering broken skeletons', async () => {
    const beforeProblems = problems.length;
    await useAppRef.getState().closeSave();
    useAppRef.getState().setEditorTab('settings');
    await settle();

    const weaponsTab = must(
      [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((b) => b.textContent?.includes('Weapons')),
      'Weapons editor tab',
    );
    expect(weaponsTab.disabled).toBe(true);

    const firstSave = useAppRef.getState().scan.saves[0];
    if (firstSave) {
      await useAppRef.getState().openSave(firstSave.path, true);
      await settle();
    }
    expect(problems.slice(beforeProblems)).toEqual([]);
  });
});
