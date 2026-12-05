import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import { resetStoreState, useApp } from '@/lib/store';
import type { SaveMetadata, SlotSnapshot, WeaponEntryView } from '@/lib/types';

function meta(patch: Partial<SaveMetadata> = {}): SaveMetadata {
  return {
    path: 'C:/saves/SaveGames.sav',
    fileName: 'SaveGames.sav',
    sizeBytes: 1024,
    activeSlot: 'Slot1',
    slots: [],
    dirty: false,
    pendingChanges: 0,
    revision: 0,
    canUndo: false,
    undoDepth: 0,
    backupPath: null,
    ...patch,
  };
}

function snapshot(save: SaveMetadata): SlotSnapshot {
  return {
    save,
    overview: {} as SlotSnapshot['overview'],
    world: { regions: [], mapRegions: [], entries: [], categories: [] } as unknown as SlotSnapshot['world'],
    missables: {} as SlotSnapshot['missables'],
    quests: {} as SlotSnapshot['quests'],
  };
}

function weapon(id: string, level: number): WeaponEntryView {
  return { id, kind: 'weapon', level } as WeaponEntryView;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe('app store guards', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetStoreState();
  });

  it('keeps the editor on settings when no save is loaded', () => {
    useApp.getState().setEditorTab('weapons');
    expect(useApp.getState().workspaceMode).toBe('editor');
    expect(useApp.getState().editorTab).toBe('settings');
  });

  it('rolls back only the patched settings keys on a backend error', async () => {
    vi.spyOn(api, 'updateSettings').mockRejectedValueOnce(new Error('disk full'));
    useApp.setState((s) => ({ settings: { ...s.settings, compactRows: false, showInternalIds: true } }));

    await useApp.getState().setSettings({ compactRows: true });

    expect(useApp.getState().settings.compactRows).toBe(false);
    expect(useApp.getState().settings.showInternalIds).toBe(true);
  });

  it('clears the active quest pin when switching map regions', () => {
    useApp.getState().focusQuestPin({
      questId: 'Q1',
      questTitle: 'Test Quest',
      categoryName: 'Main',
      branchId: '1',
      stepText: 'Step',
      details: null,
      mapRegion: 'xigu',
      u: 0.5,
      v: 0.5,
      insideMap: true,
    });
    expect(useApp.getState().activeQuestPin?.questId).toBe('Q1');

    useApp.getState().setActiveMapRegion('lujiacun');
    expect(useApp.getState().activeQuestPin).toBeNull();
    expect(useApp.getState().activeMapRegion).toBe('lujiacun');
  });

  it('opens a quest in the Chronicle only when a save is loaded', () => {
    useApp.getState().openQuestInChronicle('Q7');
    expect(useApp.getState().workspaceMode).toBe('dashboard');

    useApp.setState({ save: meta() });
    useApp.getState().openQuestInChronicle('Q7');
    expect(useApp.getState().workspaceMode).toBe('chronicle');
    expect(useApp.getState().chronicleTab).toBe('quests');
    expect(useApp.getState().selectedQuestId).toBe('Q7');
  });

  it('sends missable deep links and the ending anchor to the Story Timeline', () => {
    useApp.setState({ save: meta() });
    expect(useApp.getState().chronicleTab).toBe('timeline');

    useApp.getState().openChronicle('quests');
    useApp.getState().openMissable('flesh-lily');
    expect(useApp.getState().chronicleTab).toBe('timeline');
    expect(useApp.getState().highlightMissableId).toBe('flesh-lily');

    useApp.getState().openChronicle('timeline', 'ending');
    expect(useApp.getState().chronicleAnchor).toBe('ending');
    useApp.getState().clearChronicleAnchor();
    expect(useApp.getState().chronicleAnchor).toBeNull();
  });

  it('reports a failed discard so the close dialog keeps the window open', async () => {
    useApp.setState({ save: meta({ dirty: true }) });
    vi.spyOn(api, 'discardChanges').mockRejectedValueOnce(new Error('locked'));

    await expect(useApp.getState().discardChanges()).resolves.toBe(false);
    expect(useApp.getState().save?.dirty).toBe(true);
    expect(useApp.getState().pending).toBeNull();
  });

  it('drops an editor load that resolves after the slot changed', async () => {
    useApp.setState({ save: meta() });
    const slow = deferred<WeaponEntryView[]>();
    const getWeapons = vi.spyOn(api, 'getWeapons').mockReturnValueOnce(slow.promise);
    vi.spyOn(api, 'selectSlot').mockResolvedValue(meta({ activeSlot: 'Slot2' }));
    vi.spyOn(api, 'getSlotSnapshot').mockResolvedValue(snapshot(meta({ activeSlot: 'Slot2' })));

    const load = useApp.getState().ensureEditorData('weapons');
    await useApp.getState().selectSlot('Slot2');
    slow.resolve([weapon('stale', 1)]);
    await load;

    expect(getWeapons).toHaveBeenCalledTimes(1);
    expect(useApp.getState().save?.activeSlot).toBe('Slot2');
    expect(useApp.getState().weapons).toBeNull();
  });

  it('skips undo when there is nothing to undo', async () => {
    useApp.setState({ save: meta({ canUndo: false }) });
    const undo = vi.spyOn(api, 'undoEdit');

    await useApp.getState().undoEdit();

    expect(undo).not.toHaveBeenCalled();
  });

  it('undo refreshes the snapshot and the visible editor tab', async () => {
    useApp.setState({
      save: meta({ dirty: true, canUndo: true, undoDepth: 1, revision: 2 }),
      workspaceMode: 'editor',
      editorTab: 'weapons',
      weapons: [weapon('blade', 50)],
    });
    vi.spyOn(api, 'undoEdit').mockResolvedValue(meta({ revision: 1 }));
    vi.spyOn(api, 'getSlotSnapshot').mockResolvedValue(snapshot(meta({ revision: 1 })));
    vi.spyOn(api, 'getWeapons').mockResolvedValue([weapon('blade', 30)]);

    await useApp.getState().undoEdit();

    expect(useApp.getState().save?.canUndo).toBe(false);
    expect(useApp.getState().save?.revision).toBe(1);
    expect(useApp.getState().weapons?.[0]?.level).toBe(30);
  });

  it('serializes mutations so a later edit sees the earlier one finished', async () => {
    useApp.setState({ save: meta() });
    const order: string[] = [];
    const first = deferred<SaveMetadata>();
    vi.spyOn(api, 'setPlayerResource').mockImplementation(async (field) => {
      order.push(`start:${field}`);
      if (field === 'Dust') await first.promise;
      order.push(`end:${field}`);
      return meta({ dirty: true });
    });
    vi.spyOn(api, 'getSlotSnapshot').mockResolvedValue(snapshot(meta({ dirty: true })));

    const a = useApp.getState().setPlayerResource('Dust', 1);
    const b = useApp.getState().setPlayerResource('SpiritShadow', 2);
    await Promise.resolve();
    first.resolve(meta({ dirty: true }));
    await Promise.all([a, b]);

    expect(order).toEqual(['start:Dust', 'end:Dust', 'start:SpiritShadow', 'end:SpiritShadow']);
  });
});
