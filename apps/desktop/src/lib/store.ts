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

export type PanelTab = 'completion' | 'chronicle' | 'quests' | 'layers';
export type EditorTab = 'overview' | 'weapons' | 'gear' | 'inventory' | 'raw' | 'settings';
export type WorkspaceMode = 'map' | 'editor';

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

  // Map-first PBZ workspace state
  workspaceMode: WorkspaceMode;
  panelTab: PanelTab;
  editorTab: EditorTab;
  activeMapRegion: string;
  mapLayers: Record<string, string>;
  selectedEntryKey: string | null;
  activeQuestPin: QuestMapPin | null;
  hiddenCats: string[];
  showCollectedOnMap: boolean;
  mapFocus: MapFocusRequest | null;
  highlightMissableId: string | null;

  // Cached screen data for active slot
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
  openSave: (path: string, silent?: boolean) => Promise<void>;
  closeSave: () => Promise<void>;
  selectSlot: (slotName: string) => Promise<void>;

  setWorkspaceMode: (mode: WorkspaceMode) => void;
  setPanelTab: (tab: PanelTab) => void;
  setEditorTab: (tab: EditorTab) => void;
  setActiveMapRegion: (mapRegionId: string) => void;
  setRegionLayer: (mapRegionId: string, layerId: string) => void;
  setSelectedEntryKey: (key: string | null) => void;
  setActiveQuestPin: (pin: QuestMapPin | null) => void;
  toggleCategoryHidden: (catId: string) => void;
  setShowCollectedOnMap: (show: boolean) => void;
  focusOnMap: (mapRegionId: string, entryKey?: string | null) => void;
  focusQuestPin: (pin: QuestMapPin) => void;
  openMissable: (missableId: string) => void;
  clearHighlightMissable: () => void;
  ensureEditorData: (tab: EditorTab, force?: boolean) => Promise<void>;
  markDraft: (active: boolean) => void;

  saveNow: () => Promise<boolean>;
  undoEdit: () => Promise<void>;
  discardChanges: () => Promise<boolean>;
  backupNow: () => Promise<void>;

  // Mutations (serialized through the mutation queue)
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

// Coordination state outside Zustand so async closures read live generations/queues without re-renders.
let focusSeq = 0;
let sessionGen = 0;
let scanReqId = 0;
let loadingCount = 0;
let inFlight = 0;
let mutationQueue: Promise<unknown> = Promise.resolve();
let settingsQueue: Promise<unknown> = Promise.resolve();
let savePromise: Promise<boolean> | null = null;
const editorReqIds: Record<EditorTab, number> = {
  overview: 0,
  weapons: 0,
  gear: 0,
  inventory: 0,
  raw: 0,
  settings: 0,
};

export function resetStoreState() {
  focusSeq = 0;
  sessionGen += 1;
  scanReqId += 1;
  loadingCount = 0;
  inFlight = 0;
  mutationQueue = Promise.resolve();
  settingsQueue = Promise.resolve();
  savePromise = null;
  for (const k of Object.keys(editorReqIds) as EditorTab[]) {
    editorReqIds[k] += 1;
  }
  useApp.setState({
    booted: false,
    desktop: isTauri(),
    info: null,
    settings: DEFAULT_SETTINGS,
    scanning: false,
    scan: { roots: [], saves: [] },
    save: null,
    loading: false,
    pending: null,
    activeDrafts: 0,
    workspaceMode: 'map',
    panelTab: 'completion',
    editorTab: 'overview',
    activeMapRegion: 'xigu',
    mapLayers: {},
    selectedEntryKey: null,
    activeQuestPin: null,
    hiddenCats: ['key', 'treasure'],
    showCollectedOnMap: true,
    mapFocus: null,
    highlightMissableId: null,
    ...clearSlotCache(),
  });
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

  /**
   * Serialize mutations/writes so saves wait for in-flight edits and overlapping
   * mutations never clobber `pending`.
   */
  function enqueue<T>(label: string, task: () => Promise<T>): Promise<T> {
    inFlight += 1;
    set({ pending: label });
    const run = mutationQueue.then(task, task);
    mutationQueue = run.then(
      () => undefined,
      () => undefined,
    );
    return run.finally(() => {
      inFlight = Math.max(0, inFlight - 1);
      if (inFlight === 0) {
        set({ pending: null });
      }
    });
  }

  async function fetchActiveEditorSlice() {
    if (get().workspaceMode !== 'editor') return {};
    switch (get().editorTab) {
      case 'weapons':
        return { weapons: await api.getWeapons() };
      case 'gear':
        return { gear: await api.getGear() };
      case 'inventory':
        return { inventory: await api.getInventory() };
      case 'raw':
        return { rawOverview: await api.getRawOverview() };
      default:
        return {};
    }
  }

  async function refreshActiveEditorTab(gen: number) {
    if (gen !== sessionGen) return;
    if (get().workspaceMode === 'editor') {
      await get().ensureEditorData(get().editorTab, true);
    }
  }

  return {
    booted: false,
    desktop: isTauri(),
    info: null,
    settings: DEFAULT_SETTINGS,
    scanning: false,
    scan: { roots: [], saves: [] },
    save: null,
    loading: false,
    pending: null,
    activeDrafts: 0,

    workspaceMode: 'map',
    panelTab: 'completion',
    editorTab: 'overview',
    activeMapRegion: 'xigu',
    mapLayers: {},
    selectedEntryKey: null,
    activeQuestPin: null,
    hiddenCats: ['key', 'treasure'],
    showCollectedOnMap: true,
    mapFocus: null,
    highlightMissableId: null,
    ...clearSlotCache(),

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
      const prev = get().settings;
      const prevSlice: Partial<AppSettings> = {};
      for (const key of Object.keys(patch) as Array<keyof AppSettings>) {
        prevSlice[key] = prev[key] as never;
      }
      // Apply optimistically right away
      set((s) => ({ settings: { ...s.settings, ...patch } }));
      const run = settingsQueue.then(async () => {
        try {
          const next = await api.updateSettings(patch);
          set({ settings: next });
        } catch (err) {
          // Roll back only the keys this call touched
          set((s) => ({ settings: { ...s.settings, ...prevSlice } }));
          toast.error(errMsg(err));
        }
      });
      settingsQueue = run.then(
        () => undefined,
        () => undefined,
      );
      await run;
    },

    openSave: async (path, silent = false) => {
      await enqueue('Decoding save…', async () => {
        const gen = ++sessionGen;
        beginLoading();
        try {
          const save = await api.openSave(path);
          if (gen !== sessionGen) return;
          const snapshot = await api.getSlotSnapshot();
          if (gen !== sessionGen) return;
          const firstMissingReg = snapshot.world.regions.find((r) => r.collected < r.total && r.mapRegionId);
          const nextMapRegion = firstMissingReg?.mapRegionId ?? snapshot.world.mapRegions[0]?.id ?? 'xigu';
          set({
            save,
            selectedEntryKey: null,
            activeQuestPin: null,
            highlightMissableId: null,
            mapFocus: null,
            ...clearSlotCache(),
            overview: snapshot.overview,
            world: snapshot.world,
            missables: snapshot.missables,
            quests: snapshot.quests,
            activeMapRegion: nextMapRegion,
          });
          await refreshActiveEditorTab(gen);
          if (!silent) {
            toast.success(`Loaded ${save.fileName} · ${save.activeSlot}`);
          }
        } catch (err) {
          if (gen === sessionGen) {
            toast.error(errMsg(err));
          }
        } finally {
          endLoading();
        }
      });
    },

    closeSave: async () => {
      await enqueue('Closing save…', async () => {
        sessionGen += 1;
        try {
          await api.closeSave();
          set({
            save: null,
            selectedEntryKey: null,
            activeQuestPin: null,
            highlightMissableId: null,
            mapFocus: null,
            ...clearSlotCache(),
          });
        } catch (err) {
          toast.error(errMsg(err));
        }
      });
    },

    selectSlot: async (slotName) => {
      await enqueue('Switching slot…', async () => {
        const gen = ++sessionGen;
        beginLoading();
        try {
          const save = await api.selectSlot(slotName);
          if (gen !== sessionGen) return;
          const snapshot = await api.getSlotSnapshot();
          if (gen !== sessionGen) return;
          set({
            save,
            selectedEntryKey: null,
            activeQuestPin: null,
            highlightMissableId: null,
            ...clearSlotCache(),
            overview: snapshot.overview,
            world: snapshot.world,
            missables: snapshot.missables,
            quests: snapshot.quests,
          });
          await refreshActiveEditorTab(gen);
          toast.success(`Switched to ${slotName}`);
        } catch (err) {
          if (gen === sessionGen) {
            toast.error(errMsg(err));
          }
        } finally {
          endLoading();
        }
      });
    },

    setWorkspaceMode: (mode) => {
      if (mode === 'editor' && !get().save) {
        set({ workspaceMode: 'editor', editorTab: 'settings' });
        return;
      }
      set({ workspaceMode: mode });
      if (mode === 'editor') {
        void get().ensureEditorData(get().editorTab);
      }
    },

    setPanelTab: (tab) => set({ panelTab: tab }),

    setEditorTab: (tab) => {
      if (!get().save && tab !== 'settings') {
        set({ editorTab: 'settings', workspaceMode: 'editor' });
        return;
      }
      set({ editorTab: tab, workspaceMode: 'editor' });
      void get().ensureEditorData(tab);
    },

    setActiveMapRegion: (mapRegionId) =>
      set({
        activeMapRegion: mapRegionId,
        selectedEntryKey: null,
        activeQuestPin: null,
      }),

    setRegionLayer: (mapRegionId, layerId) => set((s) => ({ mapLayers: { ...s.mapLayers, [mapRegionId]: layerId } })),

    setSelectedEntryKey: (key) => set({ selectedEntryKey: key, activeQuestPin: key ? null : get().activeQuestPin }),

    setActiveQuestPin: (pin) => set({ activeQuestPin: pin }),

    toggleCategoryHidden: (catId) =>
      set((s) => ({
        hiddenCats: s.hiddenCats.includes(catId) ? s.hiddenCats.filter((c) => c !== catId) : [...s.hiddenCats, catId],
      })),

    setShowCollectedOnMap: (show) => set({ showCollectedOnMap: show }),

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
      set({ panelTab: 'chronicle', highlightMissableId: missableId });
    },

    clearHighlightMissable: () => {
      set({ highlightMissableId: null });
    },

    markDraft: (active) => {
      set((s) => ({ activeDrafts: Math.max(0, s.activeDrafts + (active ? 1 : -1)) }));
    },

    ensureEditorData: async (tab, force = false) => {
      const state = get();
      if (!state.save || tab === 'settings') return;
      const need =
        force ||
        (tab === 'overview' && !state.overview) ||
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
          case 'overview': {
            const overview = await api.getOverview();
            if (gen === sessionGen && reqId === editorReqIds.overview) set({ overview });
            break;
          }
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
      // Blur any focused input so NumberField commits its draft into the queue first.
      if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      if (savePromise) return savePromise;
      savePromise = enqueue('Verifying and writing save…', async () => {
        const state = get();
        if (!state.save) return false;
        if (!state.save.dirty) {
          toast.info('No unsaved changes.');
          return true;
        }
        try {
          const report = await api.writeSave();
          const save = await api.getSaveMetadata();
          set({ save });
          toast.success(`Saved ${report.slotsModified.join(', ')}`, {
            description: report.backupPath ? `Backup saved: ${report.backupPath}` : undefined,
          });
          return true;
        } catch (err) {
          toast.error(errMsg(err));
          return false;
        }
      }).finally(() => {
        savePromise = null;
      });
      return savePromise;
    },

    undoEdit: async () => {
      if (!get().save?.canUndo) return;
      await enqueue('Undoing last edit…', async () => {
        const gen = sessionGen;
        beginLoading();
        try {
          const save = await api.undoEdit();
          if (gen !== sessionGen) return;
          const [snapshot, editorSlice] = await Promise.all([api.getSlotSnapshot(), fetchActiveEditorSlice()]);
          if (gen !== sessionGen) return;
          set({
            save,
            ...clearSlotCache(),
            overview: snapshot.overview,
            world: snapshot.world,
            missables: snapshot.missables,
            quests: snapshot.quests,
            ...editorSlice,
          });
          toast.info('Undid last change');
        } catch (err) {
          toast.error(errMsg(err));
        } finally {
          endLoading();
        }
      });
    },

    discardChanges: async () => {
      return enqueue('Discarding edits…', async () => {
        const gen = sessionGen;
        beginLoading();
        try {
          const save = await api.discardChanges();
          if (gen !== sessionGen) return false;
          const [snapshot, editorSlice] = await Promise.all([api.getSlotSnapshot(), fetchActiveEditorSlice()]);
          if (gen !== sessionGen) return false;
          set({
            save,
            ...clearSlotCache(),
            overview: snapshot.overview,
            world: snapshot.world,
            missables: snapshot.missables,
            quests: snapshot.quests,
            ...editorSlice,
          });
          toast.info('Unsaved changes discarded.');
          return true;
        } catch (err) {
          toast.error(errMsg(err));
          return false;
        } finally {
          endLoading();
        }
      });
    },

    backupNow: async () => {
      await enqueue('Creating backup…', async () => {
        try {
          const path = await api.createBackup();
          const save = await api.getSaveMetadata();
          set({ save });
          toast.success('Backup created', { description: path });
        } catch (err) {
          toast.error(errMsg(err));
        }
      });
    },

    setPlayerResource: async (field, value) => {
      await enqueue(`Updating ${field}…`, async () => {
        const gen = sessionGen;
        try {
          const save = await api.setPlayerResource(field, value);
          const overview = await api.getOverview();
          if (gen !== sessionGen) return;
          set({ save, overview, rawOverview: null });
          toast.success(`Updated ${field}`);
        } catch (err) {
          toast.error(errMsg(err));
        }
      });
    },

    setGameOption: async (field, value) => {
      await enqueue('Updating game option…', async () => {
        const gen = sessionGen;
        try {
          const save = await api.setGameOption(field, value);
          const overview = await api.getOverview();
          if (gen !== sessionGen) return;
          set({ save, overview, rawOverview: null });
          toast.success('Updated save option');
        } catch (err) {
          toast.error(errMsg(err));
        }
      });
    },

    markCompletionEntries: async (keys, label) => {
      if (keys.length === 0) return;
      await enqueue('Updating completion…', async () => {
        const gen = sessionGen;
        try {
          const save = await api.markCompletionEntries(keys);
          const snapshot = await api.getSlotSnapshot();
          if (gen !== sessionGen) return;
          set({
            save,
            overview: snapshot.overview,
            world: snapshot.world,
            missables: snapshot.missables,
            quests: snapshot.quests,
            weapons: null,
            gear: null,
            inventory: null,
            rawOverview: null,
          });
          toast.success(label ?? `Marked ${keys.length} entr${keys.length === 1 ? 'y' : 'ies'} collected`);
        } catch (err) {
          toast.error(errMsg(err));
        }
      });
    },

    applyMissableFix: async (missableId, label) => {
      await enqueue('Applying story fix…', async () => {
        const gen = sessionGen;
        try {
          const save = await api.applyMissableFix(missableId);
          const snapshot = await api.getSlotSnapshot();
          if (gen !== sessionGen) return;
          set({
            save,
            overview: snapshot.overview,
            world: snapshot.world,
            missables: snapshot.missables,
            quests: snapshot.quests,
            weapons: null,
            gear: null,
            inventory: null,
            rawOverview: null,
          });
          toast.success(label ? `Staged fix for ${label}` : 'Staged story fix');
        } catch (err) {
          toast.error(errMsg(err));
        }
      });
    },

    updateWeapon: async (id, kind, level, snapSoul) => {
      await enqueue('Updating weapon…', async () => {
        const gen = sessionGen;
        try {
          const save = await api.updateWeapon(id, kind, level, snapSoul);
          const [weapons, snapshot] = await Promise.all([api.getWeapons(), api.getSlotSnapshot()]);
          if (gen !== sessionGen) return;
          set({
            save,
            weapons,
            overview: snapshot.overview,
            world: snapshot.world,
            missables: snapshot.missables,
            quests: snapshot.quests,
            rawOverview: null,
          });
          toast.success('Updated weapon');
        } catch (err) {
          toast.error(errMsg(err));
        }
      });
    },

    updateWeaponsBatch: async (updates, label) => {
      if (updates.length === 0) return;
      await enqueue('Updating weapons…', async () => {
        const gen = sessionGen;
        try {
          const save = await api.updateWeaponsBatch(updates);
          const [weapons, snapshot] = await Promise.all([api.getWeapons(), api.getSlotSnapshot()]);
          if (gen !== sessionGen) return;
          set({
            save,
            weapons,
            overview: snapshot.overview,
            world: snapshot.world,
            missables: snapshot.missables,
            quests: snapshot.quests,
            rawOverview: null,
          });
          toast.success(label ?? `Updated ${updates.length} weapon${updates.length === 1 ? '' : 's'}`);
        } catch (err) {
          toast.error(errMsg(err));
        }
      });
    },

    updateGear: async (id, kind, level, maxCharges) => {
      await enqueue('Updating gear…', async () => {
        const gen = sessionGen;
        try {
          const save = await api.updateGear(id, kind, level, maxCharges);
          const [gear, snapshot] = await Promise.all([api.getGear(), api.getSlotSnapshot()]);
          if (gen !== sessionGen) return;
          set({
            save,
            gear,
            overview: snapshot.overview,
            world: snapshot.world,
            missables: snapshot.missables,
            quests: snapshot.quests,
            rawOverview: null,
          });
          toast.success('Updated gear');
        } catch (err) {
          toast.error(errMsg(err));
        }
      });
    },

    updateGearBatch: async (updates, label) => {
      if (updates.length === 0) return;
      await enqueue('Updating gear…', async () => {
        const gen = sessionGen;
        try {
          const save = await api.updateGearBatch(updates);
          const [gear, snapshot] = await Promise.all([api.getGear(), api.getSlotSnapshot()]);
          if (gen !== sessionGen) return;
          set({
            save,
            gear,
            overview: snapshot.overview,
            world: snapshot.world,
            missables: snapshot.missables,
            quests: snapshot.quests,
            rawOverview: null,
          });
          toast.success(label ?? `Updated ${updates.length} gear item${updates.length === 1 ? '' : 's'}`);
        } catch (err) {
          toast.error(errMsg(err));
        }
      });
    },

    setInventoryAmount: async (id, amount) => {
      await enqueue('Updating inventory…', async () => {
        const gen = sessionGen;
        try {
          const save = await api.setInventoryAmount(id, amount);
          const [inventory, snapshot] = await Promise.all([api.getInventory(), api.getSlotSnapshot()]);
          if (gen !== sessionGen) return;
          set({
            save,
            inventory,
            overview: snapshot.overview,
            world: snapshot.world,
            missables: snapshot.missables,
            quests: snapshot.quests,
            rawOverview: null,
          });
          toast.success(amount === 0 ? 'Removed item' : 'Updated item quantity');
        } catch (err) {
          toast.error(errMsg(err));
        }
      });
    },

    setInventoryBatch: async (updates, label) => {
      if (updates.length === 0) return;
      await enqueue('Updating inventory…', async () => {
        const gen = sessionGen;
        try {
          const save = await api.setInventoryBatch(updates);
          const [inventory, snapshot] = await Promise.all([api.getInventory(), api.getSlotSnapshot()]);
          if (gen !== sessionGen) return;
          set({
            save,
            inventory,
            overview: snapshot.overview,
            world: snapshot.world,
            missables: snapshot.missables,
            quests: snapshot.quests,
            rawOverview: null,
          });
          toast.success(label ?? `Updated ${updates.length} item${updates.length === 1 ? '' : 's'}`);
        } catch (err) {
          toast.error(errMsg(err));
        }
      });
    },

    addGlobalTag: async (tag) => {
      await enqueue('Adding story flag…', async () => {
        const gen = sessionGen;
        try {
          const save = await api.addGlobalTag(tag);
          const [rawOverview, snapshot] = await Promise.all([api.getRawOverview(), api.getSlotSnapshot()]);
          if (gen !== sessionGen) return;
          set({
            save,
            rawOverview,
            overview: snapshot.overview,
            world: snapshot.world,
            missables: snapshot.missables,
            quests: snapshot.quests,
          });
          toast.success(`Added flag ${tag}`);
        } catch (err) {
          toast.error(errMsg(err));
        }
      });
    },

    removeGlobalTag: async (tag) => {
      await enqueue('Removing story flag…', async () => {
        const gen = sessionGen;
        try {
          const save = await api.removeGlobalTag(tag);
          const [rawOverview, snapshot] = await Promise.all([api.getRawOverview(), api.getSlotSnapshot()]);
          if (gen !== sessionGen) return;
          set({
            save,
            rawOverview,
            overview: snapshot.overview,
            world: snapshot.world,
            missables: snapshot.missables,
            quests: snapshot.quests,
          });
          toast.info(`Removed flag ${tag}`);
        } catch (err) {
          toast.error(errMsg(err));
        }
      });
    },
  };
});
