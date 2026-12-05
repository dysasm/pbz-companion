import { beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import { openChronicle, openDashboard, openEditor, openMap, problems, settle, startApp, viewport } from './harness';
import { layoutProblems } from './layout';

function must<T>(value: T | null | undefined, what: string): T {
  expect(value, `expected ${what}`).toBeTruthy();
  if (value === null || value === undefined) throw new Error(`missing ${what}`);
  return value;
}

function button(text: string, scope: ParentNode = document): HTMLButtonElement {
  return must(
    [...scope.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === text),
    `a "${text}" button`,
  );
}

function buttonContaining(text: string, scope: ParentNode = document): HTMLButtonElement {
  return must(
    [...scope.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.includes(text)),
    `a button containing "${text}"`,
  );
}

function pressCtrl(key: string, target: EventTarget = document.body) {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: true, bubbles: true, cancelable: true }));
}

describe('UI regressions', () => {
  let useApp: Awaited<ReturnType<typeof startApp>>['useApp'];
  let before = 0;

  beforeAll(async () => {
    ({ useApp } = await startApp({ theme: 'dark' }));
    await viewport(1280, 800);
  });

  beforeEach(async () => {
    // Every test starts from the clean recorded save.
    if (useApp.getState().save?.dirty) await useApp.getState().discardChanges();
    await settle();
    before = problems.length;
  });

  function noNewProblems() {
    expect(problems.slice(before)).toEqual([]);
  }

  test('Inventory "Add ×1" shows the new quantity at once, and undo reverts it', async () => {
    await openEditor('inventory');
    await userEvent.click(button('Not Owned'));
    await settle();

    const row = must(document.querySelector('ul li'), 'an unowned inventory row');
    const name = must(row.querySelector('.font-medium')?.textContent?.trim(), 'the item name');
    await userEvent.click(buttonContaining('Add ×1', row));
    await settle();

    await userEvent.click(button('Owned'));
    await settle();
    const input = must(
      document.querySelector<HTMLInputElement>(`input[aria-label="${CSS.escape(name)} quantity"]`),
      'the quantity field',
    );
    expect(input.value).toBe('1');
    expect(useApp.getState().save?.canUndo).toBe(true);

    await useApp.getState().undoEdit();
    await settle();
    expect(useApp.getState().save?.dirty).toBe(false);
    noNewProblems();
  });

  test('Weapons bulk "Max Lv 100" is one undo step, and undo reverts every card', async () => {
    await openEditor('weapons');
    const selects = [...document.querySelectorAll<HTMLButtonElement>('button[aria-label^="Select "]')];
    expect(selects.length).toBeGreaterThanOrEqual(3);
    const levelsBefore = (useApp.getState().weapons ?? []).slice(0, 2).map((w) => w.level);

    await userEvent.click(must(selects[0], 'the first card checkbox'));
    await userEvent.click(must(selects[1], 'the second card checkbox'));
    expect(document.body.textContent).toContain('2 selected');
    await userEvent.click(buttonContaining('Max Lv 100'));
    await settle();

    expect(useApp.getState().save?.undoDepth).toBe(1);
    expect((useApp.getState().weapons ?? []).slice(0, 2).map((w) => w.level)).toEqual([100, 100]);

    await useApp.getState().undoEdit();
    await settle();
    expect((useApp.getState().weapons ?? []).slice(0, 2).map((w) => w.level)).toEqual(levelsBefore);
    expect(useApp.getState().save?.dirty).toBe(false);
    noNewProblems();
  });

  test('a stepper shows 0 max charges (not a fallback), and the restored value after undo', async () => {
    await openEditor('gear');
    await userEvent.click(button('Medicine'));
    await settle();
    const medicine = must(
      (useApp.getState().gear ?? []).find((g) => g.kind === 'medicine' && g.owned),
      'an owned medicine',
    );
    const selector = `input[aria-label="${CSS.escape(medicine.name)} max charges"]`;

    await useApp.getState().updateGear(medicine.id, 'medicine', medicine.level, 0);
    await settle();
    expect(must(document.querySelector<HTMLInputElement>(selector), 'the max charges field').value).toBe('0');

    await useApp.getState().undoEdit();
    await settle();
    expect(must(document.querySelector<HTMLInputElement>(selector), 'the max charges field').value).toBe(
      String(medicine.maxCharges),
    );
    noNewProblems();
  });

  test('Ctrl+Z undoes outside a text field but leaves typing in a field alone', async () => {
    await openDashboard();
    const dust = must(useApp.getState().overview?.dust, 'the Dust amount');
    await useApp.getState().setPlayerResource('Dust', dust + 5);
    await settle();
    expect(useApp.getState().save?.undoDepth).toBe(1);

    const field = must(document.querySelector<HTMLInputElement>('#res-dust'), 'the Dust field');
    field.focus();
    pressCtrl('z', field);
    await settle();
    expect(useApp.getState().save?.undoDepth).toBe(1);
    field.blur();

    pressCtrl('z');
    await settle();
    expect(useApp.getState().save?.undoDepth).toBe(0);
    expect(useApp.getState().overview?.dust).toBe(dust);
    noNewProblems();
  });

  test('map wheel zoom raises no passive-listener warning; Escape closes the inspector; a new region resets zoom', async () => {
    await openMap('completion');
    const stage = must(document.querySelector<HTMLElement>('[data-map-stage]'), 'the map stage');
    const box = stage.getBoundingClientRect();
    stage.dispatchEvent(
      new WheelEvent('wheel', {
        deltaY: -120,
        clientX: box.left + box.width / 2,
        clientY: box.top + box.height / 2,
        bubbles: true,
        cancelable: true,
      }),
    );
    await settle();
    expect(stage.textContent).toContain('123%');

    const region = useApp.getState().activeMapRegion;
    const entry = must(
      useApp.getState().world?.entries.find((e) => e.mapRegion === region && e.u !== null && e.v !== null),
      'an entry on the map',
    );
    useApp.getState().focusOnMap(region, entry.key);
    await settle();
    expect(document.querySelector('[data-map-popup="marker"]')).not.toBeNull();

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle();
    expect(document.querySelector('[data-map-popup="marker"]')).toBeNull();

    const other = must(
      useApp.getState().world?.mapRegions.find((r) => r.id !== region),
      'a second map region',
    );
    useApp.getState().setActiveMapRegion(other.id);
    await settle();
    expect(stage.textContent).toContain('104%');
    noNewProblems();
  });

  test('the zoomed map plane is not a standing GPU layer, so markers re-rasterize sharp at every zoom', async () => {
    await openMap('completion');
    const plane = must(document.querySelector<HTMLElement>('[data-map-plane]'), 'the map plane');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true }));
    await settle();
    expect(plane.style.transform).toContain('scale(1.625)');
    expect(getComputedStyle(plane).willChange).not.toContain('transform');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '0', bubbles: true }));
    await settle();
    noNewProblems();
  });

  test('the save menu shows which file is open, and saving names the file written', async () => {
    await openDashboard();
    const path = must(useApp.getState().save, 'an open save').path;
    await userEvent.click(
      must(document.querySelector<HTMLElement>('button[aria-label="Manage save file and slot"]'), 'the save menu'),
    );
    await settle();
    const shown = must(document.querySelector('[data-open-save-path]'), 'the open file path');
    expect(shown.textContent).toContain(path);
    await userEvent.keyboard('{Escape}');

    // Stage an edit and save: the confirmation names the file it wrote, not just the backup.
    await useApp.getState().addGlobalTag('ui.test.save-path');
    await useApp.getState().saveNow();
    await settle();
    const toastText = [...document.querySelectorAll('[data-sonner-toast]')].map((t) => t.textContent ?? '').join(' ');
    expect(toastText).toContain(`to ${path}`);
    noNewProblems();
  });

  test('a completion entry has one control that shows it on the map, not two', async () => {
    await openMap('completion');
    const locators = () => [
      ...document.querySelectorAll<HTMLButtonElement>('button[aria-label^="Show "][aria-label$=" on the map"]'),
    ];
    if (locators().length === 0) {
      await userEvent.click(
        must(document.querySelector<HTMLButtonElement>('button[aria-expanded="false"]'), 'a category'),
      );
      await settle();
    }

    const names = locators();
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      const row = must(name.parentElement, 'the entry row');
      const others = [...row.querySelectorAll('button')].filter((b) => b !== name);
      // Besides the name, a row may only offer "mark collected".
      for (const b of others) expect(b.getAttribute('aria-label') ?? '').toMatch(/^Mark .* collected$/);
    }

    const first = must(names[0], 'an entry name');
    useApp.setState({ selectedEntryKey: null });
    await userEvent.click(first);
    await settle();
    expect(useApp.getState().selectedEntryKey).not.toBeNull();
    noNewProblems();
  });

  test('the Story Timeline opens first, centred on the next point of no return', async () => {
    useApp.setState({ chronicleTab: 'timeline' });
    await openChronicle('timeline');
    const ponrs = must(useApp.getState().missables, 'missables').pointsOfNoReturn;
    const next = must(
      ponrs.find((p) => !p.passed),
      'an upcoming point of no return',
    );

    const gate = must(document.querySelector<HTMLElement>(`[data-gate="${next.id}"]`), 'the next gate');
    expect(gate.dataset.next).toBe('true');
    expect(gate.querySelector('button[aria-expanded]')?.getAttribute('aria-expanded')).toBe('true');
    expect(gate.textContent).toContain('Next point of no return');
    expect(gate.previousElementSibling?.hasAttribute('data-here')).toBe(true);

    // Every other gate starts folded, and folded means the header alone: no note, no items.
    const all = must(useApp.getState().missables, 'missables').missables;
    for (const p of ponrs.filter((g) => g.id !== next.id)) {
      const folded = must(document.querySelector<HTMLElement>(`[data-gate="${p.id}"]`), `gate ${p.id}`);
      const toggle = must(folded.querySelector<HTMLButtonElement>('button[aria-expanded]'), `toggle of ${p.id}`);
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      expect(folded.querySelectorAll('[id^="missable-"]').length).toBe(0);
      if (p.note) expect(folded.textContent).not.toContain(p.note);

      // Opening it shows its note and all of its items; folding it hides them again.
      await userEvent.click(toggle);
      const rows = all.filter((m) => m.ponr === p.id);
      expect(folded.querySelectorAll('[id^="missable-"]').length).toBe(rows.length);
      if (p.note) expect(folded.textContent).toContain(p.note);
      await userEvent.click(toggle);
      expect(folded.querySelectorAll('[id^="missable-"]').length).toBe(0);
    }

    // "N missed so far" switches to the Missed filter, which opens every gate holding a missed item.
    const missed = all.filter((m) => m.status === 'missed' || m.status === 'late');
    expect(missed.length).toBeGreaterThan(0);
    await userEvent.click(buttonContaining(`${missed.length} missed so far`));
    await settle();
    for (const m of missed) expect(document.getElementById(`missable-${m.id}`)).not.toBeNull();
    expect(document.querySelectorAll('[id^="missable-"]').length).toBe(missed.length);
    await userEvent.click(
      buttonContaining('All', must(document.querySelector('[aria-label="Filter missables"]'), 'the filter')),
    );
    await settle();
    expect(document.querySelector('[data-ending]')).not.toBeNull();
    expect(layoutProblems()).toEqual([]);
    noNewProblems();
  });

  test('a deep link to a missable opens its gate without folding the next one', async () => {
    const state = useApp.getState();
    const missables = must(state.missables, 'missables');
    const next = must(
      missables.pointsOfNoReturn.find((p) => !p.passed),
      'the next gate',
    );
    const inNext = missables.missables.find((m) => m.ponr === next.id);
    const passedGate = missables.pointsOfNoReturn.find((p) => p.passed);
    const inPassed = missables.missables.find((m) => m.ponr === passedGate?.id && m.status === 'done');

    for (const target of [inNext, inPassed]) {
      if (!target) continue;
      state.openMissable(target.id);
      await settle();
      await new Promise((resolve) => setTimeout(resolve, 100));
      const row = must(document.getElementById(`missable-${target.id}`), `the row for ${target.id}`);
      expect(row.querySelector('button[aria-expanded]')?.getAttribute('aria-expanded')).toBe('true');
      const gate = must(document.querySelector(`[data-gate="${target.ponr}"]`), 'its gate');
      expect(gate.querySelector('button[aria-expanded]')?.getAttribute('aria-expanded')).toBe('true');
    }
    const nextGate = must(document.querySelector(`[data-gate="${next.id}"]`), 'the next gate');
    expect(nextGate.querySelector('button[aria-expanded]')?.getAttribute('aria-expanded')).toBe('true');
    useApp.getState().clearHighlightMissable();
    noNewProblems();
  });

  test('the dashboard route badge scrolls the timeline to the ending', async () => {
    await openDashboard();
    await userEvent.click(
      must(document.querySelector('button[aria-label="See what decides the ending"]'), 'the route badge'),
    );
    await settle();
    expect(useApp.getState().chronicleTab).toBe('timeline');
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(useApp.getState().chronicleAnchor).toBeNull();
    const ending = must(document.getElementById('story-ending'), 'the ending node');
    const scroller = must(ending.closest<HTMLElement>('.overflow-y-auto'), 'the timeline scroller');
    expect(scroller.scrollTop).toBeGreaterThan(0);
    noNewProblems();
  });

  test('a quest opened from elsewhere lands selected in the Chronicle, with missables named', async () => {
    const quest = must(
      useApp.getState().quests?.quests.find((q) => q.missableIds.length > 0),
      'a quest with a missable',
    );
    const missableId = must(quest.missableIds[0], 'a missable id');
    const missable = must(
      useApp.getState().missables?.missables.find((m) => m.id === missableId),
      'the missable',
    );

    useApp.getState().openQuestInChronicle(quest.id);
    await settle();
    expect(useApp.getState().workspaceMode).toBe('chronicle');
    expect(useApp.getState().selectedQuestId).toBe(quest.id);
    buttonContaining(missable.name);
    expect(layoutProblems()).toEqual([]);
    noNewProblems();
  });

  test('the map drawer filters quests by text', async () => {
    await openMap('quests');
    const search = must(
      document.querySelector<HTMLInputElement>('input[placeholder="Filter quests or regions…"]'),
      'the quest filter',
    );
    await userEvent.fill(search, 'zzzz-no-such-quest');
    await settle();
    expect(document.body.textContent).toContain('No quests match that search.');

    await userEvent.click(must(document.querySelector('button[aria-label="Clear search"]'), 'the clear button'));
    await settle();
    expect(search.value).toBe('');
    noNewProblems();
  });

  test('the dashboard says "First Playthrough" and uses the shadcn Select for difficulty', async () => {
    await openDashboard();
    expect(document.body.textContent).toContain('First Playthrough');
    expect(document.body.textContent).not.toContain('NG+0');
    expect(document.querySelector('select')).toBeNull();
    expect(document.querySelector('[data-slot="select-trigger"][aria-label="Difficulty"]')).not.toBeNull();
    noNewProblems();
  });

  test('controls show a pointer, the map a grab hand, and raw JSON the default cursor', async () => {
    await openEditor('raw');
    const section = buttonContaining('Player');
    expect(getComputedStyle(section).cursor).toBe('pointer');
    await userEvent.click(section);
    await settle();
    const pre = must(document.querySelector<HTMLElement>('pre'), 'the raw JSON');
    expect(pre.textContent).toContain('Dust');
    expect(getComputedStyle(pre).cursor).toBe('default');

    await openMap('completion');
    expect(getComputedStyle(must(document.querySelector<HTMLElement>('[data-map-stage]'), 'the map')).cursor).toBe(
      'grab',
    );
    noNewProblems();
  });

  test('Escape on the close dialog tells the backend the close was cancelled', async () => {
    await useApp.getState().setPlayerResource('Dust', 1);
    await settle();
    const { emit } = await import('@tauri-apps/api/event');
    const { previewCalls } = await import('@/preview-backend');
    await emit('window-close-requested', true);
    await settle();
    const dialog = must(document.querySelector('[role="dialog"]'), 'the close dialog');
    expect(dialog.textContent).toContain('Close PBZ Companion?');
    expect(layoutProblems()).toEqual([]);

    const calls = previewCalls.length;
    await userEvent.keyboard('{Escape}');
    await settle();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(previewCalls.slice(calls)).toContain('close_request_cancelled');
    noNewProblems();
  });

  test('closing the save disables the save-only editor tabs', async () => {
    await useApp.getState().closeSave();
    useApp.getState().setEditorTab('settings');
    await settle();

    const weapons = must(
      [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((b) => b.textContent?.includes('Weapons')),
      'the Weapons tab',
    );
    expect(weapons.disabled).toBe(true);
    expect(layoutProblems()).toEqual([]);

    const first = must(useApp.getState().scan.saves[0], 'a discovered save');
    await useApp.getState().openSave(first.path, true);
    await settle();
    expect(useApp.getState().save).not.toBeNull();
    noNewProblems();
  });
});
