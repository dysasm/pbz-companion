import { toast } from 'sonner';
import { create } from 'zustand';
import { api, isTauri } from './api';
import type {
  AppInfo,
  AppSettings,
  CompletionWorldView,
  GearBatchUpdate,
  GearEntryView,
  InventoryBatchUpdate,
  InventoryEntryView,
  MissablesView,
  OverviewView,
  QuestMapPin,
  QuestsView,
  RawOverviewView,
  SaveMetadata,
  ScanResult,
  WeaponBatchUpdate,
  WeaponEntryView,
} from './types';

export type WorkspaceMode = 'dashboard' | 'map' | 'chronicle' | 'editor';
export type MapDrawerTab = 'completion' | 'quests';
export type ChronicleTab = 'timeline' | 'quests';
export type EditorTab = 'weapons' | 'gear' | 'inventory' | 'raw' | 'settings';

export interface MapFocusRequest {
  mapRegionId: string;
  entryKey: string | null;
  u?: number | null;
  v?: number | null;
  seq: number;
}

interface AppStore {
  booted: boolean;
  desktop: boolean;
  info: AppInfo | null;
  settings: AppSettings;
  scanning: boolean;
  scan: ScanResult;
  save: SaveMetadata | null;
  loading: boolean;
  pending: string | null;
  activeDrafts: number;

  // Navigation & workspace
  workspaceMode: WorkspaceMode;
  mapDrawerOpen: boolean;
  mapDrawerTab: MapDrawerTab;
  chronicleTab: ChronicleTab;
  /** A place in the Story Timeline to scroll to once it renders. */
  chronicleAnchor: 'ending' | null;
  editorTab: EditorTab;
  searchOpen: boolean;

  // Map & Chronicle focus state
  activeMapRegion: string;
  mapLayers: Record<string, string>;
  selectedEntryKey: string | null;
  hoveredEntryKey: string | null;
  activeQuestPin: QuestMapPin | null;
  hiddenCats: string[];
  showCollectedOnMap: boolean;
  showBellLabels: boolean;
  mapFocus: MapFocusRequest | null;
  highlightMissableId: string | null;
  selectedQuestId: string | null;

  // Cached slot data
  overview: OverviewView | null;
  world: CompletionWorldView | null;
  missables: MissablesView | null;
  quests: QuestsView | null;
  weapons: WeaponEntryView[] | null;
  gear: GearEntryView[] | null;
  inventory: InventoryEntryView[] | null;
  rawOverview: RawOverviewView | null;

  boot: () => Promise<void>;
  refreshScan: (extraFolder?: string | null) => Promise<void>;
  setSettings: (patch: Partial<AppSettings>) => Promise<void>;
  markDraft: (active: boolean) => void;
  openSave: (path: string, silent?: boolean) => Promise<void>;
  closeSave: () => Promise<void>;
  selectSlot: (slotName: string) => Promise<void>;

  setWorkspaceMode: (mode: WorkspaceMode) => void;
  setMapDrawerOpen: (open: boolean) => void;
  setMapDrawerTab: (tab: MapDrawerTab) => void;
  setChronicleTab: (tab: ChronicleTab) => void;
  openChronicle: (tab: ChronicleTab, anchor?: 'ending') => void;
  clearChronicleAnchor: () => void;
  openQuestInChronicle: (questId: string) => void;
  setSelectedQuestId: (questId: string | null) => void;
  setEditorTab: (tab: EditorTab) => void;
  setSearchOpen: (open: boolean) => void;
  setActiveMapRegion: (mapRegionId: string) => void;
  setRegionLayer: (mapRegionId: string, layerId: string) => void;
  setSelectedEntryKey: (key: string | null) => void;
  setHoveredEntryKey: (key: string | null) => void;
  setActiveQuestPin: (pin: QuestMapPin | null) => void;
  toggleCategoryHidden: (catId: string) => void;
  setShowCollectedOnMap: (show: boolean) => void;
  setShowBellLabels: (show: boolean) => void;
  focusOnMap: (mapRegionId: string, entryKey?: string | null) => void;
  focusQuestPin: (pin: QuestMapPin) => void;
  openMissable: (missableId: string) => void;
  clearHighlightMissable: () => void;
  ensureEditorData: (tab: EditorTab, force?: boolean) => Promise<void>;

  saveNow: () => Promise<boolean>;
  undoEdit: () => Promise<void>;
  discardChanges: () => Promise<boolean>;
  backupNow: () => Promise<void>;

  // Mutations
  setPlayerResource: (field: string, value: number) => Promise<void>;
  setGameOption: (field: string, value: number | boolean) => Promise<void>;
  markCompletionEntries: (keys: string[], label?: string) => Promise<void>;
  applyMissableFix: (missableId: string, label?: string) => Promise<void>;
  updateWeapon: (id: string, kind: 'weapon' | 'phantom', level: number, snapSoul: boolean) => Promise<void>;
  updateWeaponsBatch: (updates: WeaponBatchUpdate[], label?: string) => Promise<void>;
  updateGear: (id: string, kind: 'accessory' | 'medicine', level: number, maxCharges?: number | null) => Promise<void>;
  updateGearBatch: (updates: GearBatchUpdate[], label?: string) => Promise<void>;
  setInventoryAmount: (id: string, amount: number) => Promise<void>;
  setInventoryBatch: (updates: InventoryBatchUpdate[], label?: string) => Promise<void>;
  addGlobalTag: (tag: string) => Promise<void>;
  removeGlobalTag: (tag: string) => Promise<void>;
}

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  gameDir: null,
  lastFolder: null,
  compactRows: false,
  showInternalIds: false,
};

function clearSlotCache() {
  return {
    overview: null,
    world: null,
    missables: null,
    quests: null,
    weapons: null,
    gear: null,
    inventory: null,
    rawOverview: null,
  };
}

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

let focusSeq = 0;
let sessionGen = 0;
let scanReqId = 0;
let loadingCount = 0;
let editorReqIds: Record<EditorTab, number> = {
  weapons: 0,
  gear: 0,
  inventory: 0,
  raw: 0,
  settings: 0,
};
let mutationChain: Promise<unknown> = Promise.resolve();
let settingsChain: Promise<unknown> = Promise.resolve();
let inFlightSave: Promise<boolean> | null = null;

function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const next = mutationChain.then(fn, fn);
  mutationChain = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

function enqueueSettings<T>(fn: () => Promise<T>): Promise<T> {
  const next = settingsChain.then(fn, fn);
  settingsChain = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

function initialState() {
  return {
    booted: false,
    desktop: isTauri(),
    info: null,
    settings: { ...DEFAULT_SETTINGS },
    scanning: false,
    scan: { roots: [], saves: [] } as ScanResult,
    save: null,
    loading: false,
    pending: null,
    activeDrafts: 0,

    workspaceMode: 'dashboard' as WorkspaceMode,
    mapDrawerOpen: true,
    mapDrawerTab: 'completion' as MapDrawerTab,
    chronicleTab: 'timeline' as ChronicleTab,
    chronicleAnchor: null as 'ending' | null,
    editorTab: 'weapons' as EditorTab,
    searchOpen: false,

    activeMapRegion: 'xigu',
    mapLayers: {} as Record<string, string>,
    selectedEntryKey: null,
    hoveredEntryKey: null,
    activeQuestPin: null,
    hiddenCats: ['key', 'treasure'],
    showCollectedOnMap: true,
    showBellLabels: false,
    mapFocus: null,
    highlightMissableId: null,
    selectedQuestId: null,
    ...clearSlotCache(),
  };
}

export function resetStoreState() {
  focusSeq = 0;
  sessionGen = 0;
  scanReqId = 0;
  loadingCount = 0;
  editorReqIds = { weapons: 0, gear: 0, inventory: 0, raw: 0, settings: 0 };
  mutationChain = Promise.resolve();
  settingsChain = Promise.resolve();
  inFlightSave = null;
  useApp.setState(initialState());
}

export const useApp = create<AppStore>((set, get) => {
  function beginLoading() {
    loadingCount += 1;
    set({ loading: true });
  }
  function endLoading() {
    loadingCount = Math.max(0, loadingCount - 1);
    set({ loading: loadingCount > 0 });
  }

  async function refreshActiveEditorIfNeeded(gen: number) {
    if (gen !== sessionGen) return;
    const { workspaceMode, editorTab, save } = get();
    if (!save || workspaceMode !== 'editor' || editorTab === 'settings') return;
    await get().ensureEditorData(editorTab, true);
  }

  async function runSaveMutation(
    pendingLabel: string,
    mutate: () => Promise<SaveMetadata>,
    opts: {
      refreshTabs?: Array<'weapons' | 'gear' | 'inventory' | 'raw'>;
      invalidateTabs?: Array<'weapons' | 'gear' | 'inventory' | 'raw'>;
      successMessage?: string;
    } = {},
  ): Promise<boolean> {
    return enqueue(async () => {
      const gen = sessionGen;
      if (!get().save) return false;
      set({ pending: pendingLabel });
      try {
        await mutate();
        if (gen !== sessionGen) return false;

        const refreshSet = new Set(opts.refreshTabs ?? []);
        const [snapshot, weapons, gear, inventory, rawOverview] = await Promise.all([
          api.getSlotSnapshot(),
          refreshSet.has('weapons') ? api.getWeapons() : Promise.resolve(undefined),
          refreshSet.has('gear') ? api.getGear() : Promise.resolve(undefined),
          refreshSet.has('inventory') ? api.getInventory() : Promise.resolve(undefined),
          refreshSet.has('raw') ? api.getRawOverview() : Promise.resolve(undefined),
        ]);
        if (gen !== sessionGen) return false;

        const patch: Partial<AppStore> = {
          save: snapshot.save,
          overview: snapshot.overview,
          world: snapshot.world,
          missables: snapshot.missables,
          quests: snapshot.quests,
        };
        if (weapons !== undefined) patch.weapons = weapons;
        if (gear !== undefined) patch.gear = gear;
        if (inventory !== undefined) patch.inventory = inventory;
        if (rawOverview !== undefined) patch.rawOverview = rawOverview;
        for (const tab of opts.invalidateTabs ?? []) {
          if (tab === 'weapons' && !refreshSet.has('weapons')) patch.weapons = null;
          if (tab === 'gear' && !refreshSet.has('gear')) patch.gear = null;
          if (tab === 'inventory' && !refreshSet.has('inventory')) patch.inventory = null;
          if (tab === 'raw' && !refreshSet.has('raw')) patch.rawOverview = null;
        }
        set(patch);
        if (opts.successMessage) {
          toast.success(opts.successMessage);
        }
        return true;
      } catch (err) {
        toast.error(errMsg(err));
        return false;
      } finally {
        set({ pending: null });
      }
    });
  }

  return {
    ...initialState(),

    boot: async () => {
      const desktop = isTauri();
      if (!desktop) {
        set({ booted: true, desktop: false });
        return;
      }
      try {
        const [info, settings] = await Promise.all([api.getAppInfo(), api.getSettings()]);
        set({ info, settings, booted: true, desktop: true });
        await get().refreshScan();
        const saves = get().scan.saves;
        const first = saves.find((s) => s.kind === 'Live save') ?? saves[0];
        if (first) {
          await get().openSave(first.path, true);
        }
      } catch (err) {
        toast.error(errMsg(err));
        set({ booted: true, desktop: true });
      }
    },

    refreshScan: async (extraFolder) => {
      const reqId = ++scanReqId;
      set({ scanning: true });
      try {
        const scan = await api.scanSaves(extraFolder);
        if (reqId === scanReqId) {
          set({ scan });
        }
      } catch (err) {
        if (reqId === scanReqId) {
          toast.error(errMsg(err));
        }
      } finally {
        if (reqId === scanReqId) {
          set({ scanning: false });
        }
      }
    },

    setSettings: async (patch) => {
      const prevSnapshot = get().settings;
      const patchedKeys = Object.keys(patch) as Array<keyof AppSettings>;
      set((s) => ({ settings: { ...s.settings, ...patch } }));
      await enqueueSettings(async () => {
        try {
          const next = await api.updateSettings(patch);
          set({ settings: next });
        } catch (err) {
          set((s) => {
            const rolled = { ...s.settings };
            for (const key of patchedKeys) {
              (rolled as Record<string, unknown>)[key] = prevSnapshot[key];
            }
            return { settings: rolled };
          });
          toast.error(errMsg(err));
        }
      });
    },

    markDraft: (active) =>
      set((s) => ({
        activeDrafts: Math.max(0, s.activeDrafts + (active ? 1 : -1)),
      })),

    openSave: async (path, silent = false) => {
      await enqueue(async () => {
        const gen = ++sessionGen;
        set({ pending: 'Decoding save…' });
        beginLoading();
        try {
          await api.openSave(path);
          if (gen !== sessionGen) return;
          const snapshot = await api.getSlotSnapshot();
          if (gen !== sessionGen) return;
          const firstMissingReg = snapshot.world.regions.find((r) => r.collected < r.total && r.mapRegionId);
          const nextMapRegion = firstMissingReg?.mapRegionId ?? snapshot.world.mapRegions[0]?.id ?? 'xigu';
          set({
            save: snapshot.save,
            overview: snapshot.overview,
            world: snapshot.world,
            missables: snapshot.missables,
            quests: snapshot.quests,
            weapons: null,
            gear: null,
            inventory: null,
            rawOverview: null,
            selectedEntryKey: null,
            activeQuestPin: null,
            selectedQuestId: null,
            highlightMissableId: null,
            mapFocus: null,
            activeMapRegion: nextMapRegion,
          });
          await refreshActiveEditorIfNeeded(gen);
          if (!silent) {
            toast.success(`Loaded ${snapshot.save.fileName} · ${snapshot.save.activeSlot}`);
          }
        } catch (err) {
          toast.error(errMsg(err));
        } finally {
          set({ pending: null });
          endLoading();
        }
      });
    },

    closeSave: async () => {
      await enqueue(async () => {
        sessionGen += 1;
        try {
          await api.closeSave();
          set((s) => ({
            save: null,
            selectedEntryKey: null,
            activeQuestPin: null,
            selectedQuestId: null,
            highlightMissableId: null,
            mapFocus: null,
            workspaceMode: s.workspaceMode === 'editor' && s.editorTab === 'settings' ? 'editor' : 'dashboard',
            editorTab: 'settings',
            ...clearSlotCache(),
          }));
        } catch (err) {
          toast.error(errMsg(err));
        }
      });
    },

    selectSlot: async (slotName) => {
      await enqueue(async () => {
        const gen = ++sessionGen;
        set({ pending: 'Switching slot…' });
        beginLoading();
        try {
          await api.selectSlot(slotName);
          if (gen !== sessionGen) return;
          const snapshot = await api.getSlotSnapshot();
          if (gen !== sessionGen) return;
          set({
            save: snapshot.save,
            overview: snapshot.overview,
            world: snapshot.world,
            missables: snapshot.missables,
            quests: snapshot.quests,
            weapons: null,
            gear: null,
            inventory: null,
            rawOverview: null,
            selectedEntryKey: null,
            activeQuestPin: null,
            selectedQuestId: null,
            highlightMissableId: null,
          });
          await refreshActiveEditorIfNeeded(gen);
          toast.success(`Switched to ${slotName}`);
        } catch (err) {
          toast.error(errMsg(err));
        } finally {
          set({ pending: null });
          endLoading();
        }
      });
    },

    setWorkspaceMode: (mode) => {
      const { save, editorTab } = get();
      if (!save && mode !== 'dashboard' && !(mode === 'editor' && editorTab === 'settings')) {
        return;
      }
      set({ workspaceMode: mode });
      if (mode === 'editor') {
        void get().ensureEditorData(get().editorTab);
      }
    },

    setMapDrawerOpen: (open) => set({ mapDrawerOpen: open }),

    setMapDrawerTab: (tab) => set({ mapDrawerTab: tab, mapDrawerOpen: true }),

    setChronicleTab: (tab) => set({ chronicleTab: tab }),

    openChronicle: (tab, anchor) => {
      if (!get().save) return;
      set({ workspaceMode: 'chronicle', chronicleTab: tab, chronicleAnchor: anchor ?? null });
    },

    clearChronicleAnchor: () => set({ chronicleAnchor: null }),

    openQuestInChronicle: (questId) => {
      if (!get().save) return;
      set({ workspaceMode: 'chronicle', chronicleTab: 'quests', selectedQuestId: questId });
    },

    setSelectedQuestId: (questId) => set({ selectedQuestId: questId }),

    setEditorTab: (tab) => {
      const resolvedTab: EditorTab = !get().save ? 'settings' : tab;
      set({ editorTab: resolvedTab, workspaceMode: 'editor' });
      if (resolvedTab !== 'settings') {
        void get().ensureEditorData(resolvedTab);
      }
    },

    setSearchOpen: (open) => set({ searchOpen: open }),

    setActiveMapRegion: (mapRegionId) =>
      set({
        activeMapRegion: mapRegionId,
        selectedEntryKey: null,
        activeQuestPin: null,
        mapFocus: null,
      }),

    setRegionLayer: (mapRegionId, layerId) => set((s) => ({ mapLayers: { ...s.mapLayers, [mapRegionId]: layerId } })),

    setSelectedEntryKey: (key) =>
      set((s) => ({ selectedEntryKey: key, activeQuestPin: key ? null : s.activeQuestPin })),

    setHoveredEntryKey: (key) => set({ hoveredEntryKey: key }),

    setActiveQuestPin: (pin) => set({ activeQuestPin: pin }),

    toggleCategoryHidden: (catId) =>
      set((s) => ({
        hiddenCats: s.hiddenCats.includes(catId) ? s.hiddenCats.filter((c) => c !== catId) : [...s.hiddenCats, catId],
      })),

    setShowCollectedOnMap: (show) => set({ showCollectedOnMap: show }),

    setShowBellLabels: (show) => set({ showBellLabels: show }),

    focusOnMap: (mapRegionId, entryKey = null) => {
      focusSeq += 1;
      const state = get();
      let nextHidden = state.hiddenCats;
      if (entryKey && state.world) {
        const entry = state.world.entries.find((e) => e.key === entryKey);
        if (entry && nextHidden.includes(entry.cat)) {
          nextHidden = nextHidden.filter((c) => c !== entry.cat);
        }
      }
      set({
        workspaceMode: 'map',
        activeMapRegion: mapRegionId,
        selectedEntryKey: entryKey,
        activeQuestPin: null,
        hiddenCats: nextHidden,
        mapFocus: { mapRegionId, entryKey, seq: focusSeq },
      });
    },

    focusQuestPin: (pin) => {
      focusSeq += 1;
      set({
        workspaceMode: 'map',
        activeMapRegion: pin.mapRegion,
        selectedEntryKey: null,
        activeQuestPin: pin,
        mapFocus: { mapRegionId: pin.mapRegion, entryKey: null, u: pin.u, v: pin.v, seq: focusSeq },
      });
    },

    openMissable: (missableId) => {
      if (!get().save) return;
      set({ workspaceMode: 'chronicle', chronicleTab: 'timeline', highlightMissableId: missableId });
    },

    clearHighlightMissable: () => set({ highlightMissableId: null }),

    ensureEditorData: async (tab, force = false) => {
      const state = get();
      if (!state.save || tab === 'settings') return;
      const need =
        force ||
        (tab === 'weapons' && !state.weapons) ||
        (tab === 'gear' && !state.gear) ||
        (tab === 'inventory' && !state.inventory) ||
        (tab === 'raw' && !state.rawOverview);
      if (!need) return;

      const gen = sessionGen;
      const reqId = ++editorReqIds[tab];
      beginLoading();
      try {
        switch (tab) {
          case 'weapons': {
            const weapons = await api.getWeapons();
            if (gen === sessionGen && reqId === editorReqIds.weapons) set({ weapons });
            break;
          }
          case 'gear': {
            const gear = await api.getGear();
            if (gen === sessionGen && reqId === editorReqIds.gear) set({ gear });
            break;
          }
          case 'inventory': {
            const inventory = await api.getInventory();
            if (gen === sessionGen && reqId === editorReqIds.inventory) set({ inventory });
            break;
          }
          case 'raw': {
            const rawOverview = await api.getRawOverview();
            if (gen === sessionGen && reqId === editorReqIds.raw) set({ rawOverview });
            break;
          }
        }
      } catch (err) {
        if (gen === sessionGen && reqId === editorReqIds[tab]) {
          toast.error(errMsg(err));
        }
      } finally {
        endLoading();
      }
    },

    saveNow: async () => {
      if (inFlightSave) return inFlightSave;
      // Blur any focused input so NumberField commits its draft into the mutation queue first.
      if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
        const tag = document.activeElement.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') {
          document.activeElement.blur();
          await Promise.resolve();
        }
      }

      const promise = enqueue(async () => {
        const gen = sessionGen;
        const state = get();
        if (!state.save) return false;
        if (!state.save.dirty) {
          toast.info('No unsaved changes.');
          return true;
        }
        set({ pending: 'Verifying and writing save…' });
        try {
          const report = await api.writeSave();
          if (gen !== sessionGen) return false;
          const save = await api.getSaveMetadata();
          if (gen !== sessionGen) return false;
          set({ save });
          // Name the file written, not only the backup: copies of a save folder look alike.
          toast.success(`Saved ${report.slotsModified.join(', ')} to ${report.path}`, {
            description: report.backupPath ? `Backup of the previous file: ${report.backupPath}` : undefined,
          });
          return true;
        } catch (err) {
          toast.error(errMsg(err));
          return false;
        } finally {
          set({ pending: null });
        }
      }).finally(() => {
        inFlightSave = null;
      });

      inFlightSave = promise;
      return promise;
    },

    undoEdit: async () => {
      await enqueue(async () => {
        const gen = sessionGen;
        const current = get().save;
        if (!current?.canUndo) return;
        set({ pending: 'Undoing last edit…' });
        try {
          await api.undoEdit();
          if (gen !== sessionGen) return;
          const { workspaceMode, editorTab } = get();
          const activeTab = workspaceMode === 'editor' ? editorTab : null;
          const [snapshot, weapons, gear, inventory, rawOverview] = await Promise.all([
            api.getSlotSnapshot(),
            activeTab === 'weapons' ? api.getWeapons() : Promise.resolve(undefined),
            activeTab === 'gear' ? api.getGear() : Promise.resolve(undefined),
            activeTab === 'inventory' ? api.getInventory() : Promise.resolve(undefined),
            activeTab === 'raw' ? api.getRawOverview() : Promise.resolve(undefined),
          ]);
          if (gen !== sessionGen) return;
          set({
            save: snapshot.save,
            overview: snapshot.overview,
            world: snapshot.world,
            missables: snapshot.missables,
            quests: snapshot.quests,
            weapons: weapons ?? null,
            gear: gear ?? null,
            inventory: inventory ?? null,
            rawOverview: rawOverview ?? null,
          });
          toast.info('Undid last change.');
        } catch (err) {
          toast.error(errMsg(err));
        } finally {
          set({ pending: null });
        }
      });
    },

    discardChanges: async () => {
      return enqueue(async () => {
        const gen = sessionGen;
        if (!get().save) return true;
        set({ pending: 'Discarding edits…' });
        try {
          await api.discardChanges();
          if (gen !== sessionGen) return false;
          const { workspaceMode, editorTab } = get();
          const activeTab = workspaceMode === 'editor' ? editorTab : null;
          const [snapshot, weapons, gear, inventory, rawOverview] = await Promise.all([
            api.getSlotSnapshot(),
            activeTab === 'weapons' ? api.getWeapons() : Promise.resolve(undefined),
            activeTab === 'gear' ? api.getGear() : Promise.resolve(undefined),
            activeTab === 'inventory' ? api.getInventory() : Promise.resolve(undefined),
            activeTab === 'raw' ? api.getRawOverview() : Promise.resolve(undefined),
          ]);
          if (gen !== sessionGen) return false;
          set({
            save: snapshot.save,
            overview: snapshot.overview,
            world: snapshot.world,
            missables: snapshot.missables,
            quests: snapshot.quests,
            weapons: weapons ?? null,
            gear: gear ?? null,
            inventory: inventory ?? null,
            rawOverview: rawOverview ?? null,
          });
          toast.info('Unsaved changes discarded.');
          return true;
        } catch (err) {
          toast.error(errMsg(err));
          return false;
        } finally {
          set({ pending: null });
        }
      });
    },

    backupNow: async () => {
      await enqueue(async () => {
        const gen = sessionGen;
        if (!get().save) return;
        set({ pending: 'Creating backup…' });
        try {
          const path = await api.createBackup();
          if (gen !== sessionGen) return;
          const save = await api.getSaveMetadata();
          if (gen !== sessionGen) return;
          set({ save });
          toast.success('Backup created', { description: path });
        } catch (err) {
          toast.error(errMsg(err));
        } finally {
          set({ pending: null });
        }
      });
    },

    setPlayerResource: async (field, value) => {
      await runSaveMutation(`Updating ${field}…`, () => api.setPlayerResource(field, value), {
        invalidateTabs: ['raw'],
        successMessage: `Updated ${field}`,
      });
    },

    setGameOption: async (field, value) => {
      await runSaveMutation('Updating game option…', () => api.setGameOption(field, value), {
        invalidateTabs: ['raw'],
        successMessage: 'Updated save option',
      });
    },

    markCompletionEntries: async (keys, label) => {
      if (keys.length === 0) return;
      await runSaveMutation('Updating completion…', () => api.markCompletionEntries(keys), {
        invalidateTabs: ['weapons', 'gear', 'inventory', 'raw'],
        successMessage: label ?? `Marked ${keys.length} entr${keys.length === 1 ? 'y' : 'ies'} collected`,
      });
    },

    applyMissableFix: async (missableId, label) => {
      await runSaveMutation('Applying story fix…', () => api.applyMissableFix(missableId), {
        invalidateTabs: ['weapons', 'gear', 'inventory', 'raw'],
        successMessage: label ? `Staged fix for ${label}` : 'Staged story fix',
      });
    },

    updateWeapon: async (id, kind, level, snapSoul) => {
      await runSaveMutation('Updating weapon…', () => api.updateWeapon(id, kind, level, snapSoul), {
        refreshTabs: ['weapons'],
        invalidateTabs: ['raw'],
        successMessage: 'Updated weapon',
      });
    },

    updateWeaponsBatch: async (updates, label) => {
      if (updates.length === 0) return;
      await runSaveMutation('Updating selected weapons…', () => api.updateWeaponsBatch(updates), {
        refreshTabs: ['weapons'],
        invalidateTabs: ['raw'],
        successMessage: label ?? `Updated ${updates.length} weapon${updates.length === 1 ? '' : 's'}`,
      });
    },

    updateGear: async (id, kind, level, maxCharges) => {
      await runSaveMutation('Updating gear…', () => api.updateGear(id, kind, level, maxCharges), {
        refreshTabs: ['gear'],
        invalidateTabs: ['raw'],
        successMessage: 'Updated gear',
      });
    },

    updateGearBatch: async (updates, label) => {
      if (updates.length === 0) return;
      await runSaveMutation('Updating selected gear…', () => api.updateGearBatch(updates), {
        refreshTabs: ['gear'],
        invalidateTabs: ['raw'],
        successMessage: label ?? `Updated ${updates.length} gear item${updates.length === 1 ? '' : 's'}`,
      });
    },

    setInventoryAmount: async (id, amount) => {
      await runSaveMutation('Updating inventory…', () => api.setInventoryAmount(id, amount), {
        refreshTabs: ['inventory'],
        invalidateTabs: ['raw'],
        successMessage: amount === 0 ? 'Removed item' : 'Updated item quantity',
      });
    },

    setInventoryBatch: async (updates, label) => {
      if (updates.length === 0) return;
      await runSaveMutation('Updating selected items…', () => api.setInventoryBatch(updates), {
        refreshTabs: ['inventory'],
        invalidateTabs: ['raw'],
        successMessage: label ?? `Updated ${updates.length} item${updates.length === 1 ? '' : 's'}`,
      });
    },

    addGlobalTag: async (tag) => {
      await runSaveMutation('Adding story flag…', () => api.addGlobalTag(tag), {
        refreshTabs: ['raw'],
        successMessage: `Added flag ${tag}`,
      });
    },

    removeGlobalTag: async (tag) => {
      await runSaveMutation('Removing story flag…', () => api.removeGlobalTag(tag), {
        refreshTabs: ['raw'],
        successMessage: `Removed flag ${tag}`,
      });
    },
  };
});
