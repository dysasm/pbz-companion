import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import { resetStoreState, useApp } from '@/lib/store';

describe('app store guards', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetStoreState();
  });

  it('keeps editor on settings when no save is loaded', () => {
    useApp.getState().setEditorTab('weapons');
    expect(useApp.getState().workspaceMode).toBe('editor');
    expect(useApp.getState().editorTab).toBe('settings');
  });

  it('rolls back only patched settings keys on backend error', async () => {
    vi.spyOn(api, 'updateSettings').mockRejectedValueOnce(new Error('disk full'));
    useApp.setState((s) => ({ settings: { ...s.settings, compactRows: false, showInternalIds: true } }));

    await useApp.getState().setSettings({ compactRows: true });

    expect(useApp.getState().settings.compactRows).toBe(false);
    expect(useApp.getState().settings.showInternalIds).toBe(true);
  });

  it('clears active quest pin when switching map regions', () => {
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
});
