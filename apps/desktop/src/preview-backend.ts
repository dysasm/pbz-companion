// Browser preview & UI test stand-in for the Rust Tauri backend.
// Replays recordings written by `crates/core/examples/preview_fixture.rs` via
// `@tauri-apps/api/mocks`, and maintains stateful in-memory mutations + undo
// so interactive UI flows and regression tests work identically in Chromium.
import { mockIPC, mockWindows } from '@tauri-apps/api/mocks';
import type {
  AppInfo,
  AppSettings,
  GearBatchUpdate,
  GearEntryView,
  InventoryBatchUpdate,
  InventoryEntryView,
  RawOverviewView,
  SaveMetadata,
  ScanResult,
  SlotSnapshot,
  WeaponBatchUpdate,
  WeaponEntryView,
} from '@/lib/types';

export interface SlotFixture {
  snapshot: SlotSnapshot;
  weapons: WeaponEntryView[];
  gear: GearEntryView[];
  inventory: InventoryEntryView[];
  rawOverview: RawOverviewView;
  rawSections: Record<string, string>;
}

export interface PreviewFixture {
  appInfo: AppInfo;
  settings: AppSettings;
  scan: ScanResult;
  save: SaveMetadata;
  slots: Record<string, SlotFixture>;
}

export interface PreviewBackendOptions {
  fixture: PreviewFixture;
  settings?: Partial<AppSettings>;
  /** Start with no saves discovered (for empty-state / Settings-without-save tests). */
  empty?: boolean;
  onUnrecorded?: (command: string) => void;
}

/** Every command the preview backend received, in order (for UI tests). */
export const previewCalls: string[] = [];

interface HistorySnapshot {
  slotName: string;
  slotData: SlotFixture;
  dirty: boolean;
  pendingChanges: number;
}

export function installPreviewBackend({
  fixture: rawFixture,
  settings: settingOverrides,
  empty = false,
  onUnrecorded,
}: PreviewBackendOptions): void {
  const initialFixture = structuredClone(rawFixture);
  let stateFixture = structuredClone(rawFixture);
  let settings: AppSettings = { ...stateFixture.settings, ...settingOverrides };
  let open = false;
  let activeSlot = stateFixture.save.activeSlot;
  let dirty = false;
  let pendingChanges = 0;
  let revision = 0;
  const history: HistorySnapshot[] = [];

  function currentSlot(): SlotFixture {
    const slot = stateFixture.slots[activeSlot];
    if (!slot) throw new Error(`Slot not found: ${activeSlot}`);
    return slot;
  }

  function metadata(): SaveMetadata {
    return {
      ...stateFixture.save,
      activeSlot,
      dirty,
      pendingChanges,
      revision,
      canUndo: history.length > 0,
      undoDepth: history.length,
      slots: stateFixture.save.slots.map((s) => ({
        ...s,
        dirty: dirty && s.name === activeSlot,
      })),
    };
  }

  function pushUndo(changeCount = 1) {
    history.push({
      slotName: activeSlot,
      slotData: structuredClone(currentSlot()),
      dirty,
      pendingChanges,
    });
    if (history.length > 50) history.shift();
    dirty = true;
    pendingChanges += changeCount;
    revision += 1;
  }

  function recomputeCompletion(slot: SlotFixture) {
    const regions = slot.snapshot.world.regions.map((reg) => {
      const seen = new Set<string>();
      let collected = 0;
      let total = 0;
      for (const e of slot.snapshot.world.entries) {
        if (e.region !== reg.id || e.extra) continue;
        if (['bell', 'weapon', 'accessory'].includes(e.cat)) {
          const dk = `${e.cat}:${e.itemId ?? ''}`;
          if (seen.has(dk)) continue;
          seen.add(dk);
        }
        total += 1;
        if (e.status === 'done') collected += 1;
      }
      const percent = total > 0 ? Math.floor((collected * 100) / total) : 0;
      return { ...reg, collected, total, percent };
    });
    const overallCollected = regions.filter((r) => r.totals).reduce((a, r) => a + r.collected, 0);
    const overallTotal = regions.filter((r) => r.totals).reduce((a, r) => a + r.total, 0);
    const overallPercent = overallTotal > 0 ? Math.floor((overallCollected * 100) / overallTotal) : 0;
    slot.snapshot.world.regions = regions;
    slot.snapshot.world.overallCollected = overallCollected;
    slot.snapshot.world.overallTotal = overallTotal;
    slot.snapshot.world.overallPercent = overallPercent;
    slot.snapshot.overview.regions = structuredClone(regions);
    slot.snapshot.overview.overallCollected = overallCollected;
    slot.snapshot.overview.overallTotal = overallTotal;
    slot.snapshot.overview.overallPercent = overallPercent;
  }

  mockWindows('main');
  mockIPC(
    (command, rawArgs) => {
      const args = (rawArgs ?? {}) as Record<string, unknown>;
      previewCalls.push(command);

      switch (command) {
        case 'get_app_info':
          return structuredClone(stateFixture.appInfo);
        case 'get_settings':
          return structuredClone(settings);
        case 'update_settings': {
          const patch = (args.patch ?? {}) as Partial<AppSettings>;
          settings = { ...settings, ...patch };
          return structuredClone(settings);
        }
        case 'scan_saves':
          return empty ? { roots: [], saves: [] } : structuredClone(stateFixture.scan);
        case 'open_save': {
          open = true;
          stateFixture = structuredClone(initialFixture);
          activeSlot = stateFixture.save.activeSlot;
          dirty = false;
          pendingChanges = 0;
          history.length = 0;
          revision += 1;
          return metadata();
        }
        case 'close_save':
          open = false;
          dirty = false;
          pendingChanges = 0;
          history.length = 0;
          return null;
        case 'select_slot': {
          const slotName = String(args.slotName);
          if (!stateFixture.slots[slotName]) throw new Error(`Slot not found: ${slotName}`);
          activeSlot = slotName;
          return metadata();
        }
        case 'get_save_metadata':
          if (!open) throw new Error('No save file is currently open.');
          return metadata();
        case 'undo_edit': {
          const last = history.pop();
          if (last) {
            stateFixture.slots[last.slotName] = last.slotData;
            dirty = last.dirty;
            pendingChanges = last.pendingChanges;
            revision += 1;
          }
          return metadata();
        }
        case 'discard_changes': {
          stateFixture = structuredClone(initialFixture);
          dirty = false;
          pendingChanges = 0;
          history.length = 0;
          revision += 1;
          return metadata();
        }
        case 'create_backup':
          return `${stateFixture.save.path}.20261120-183000.bak`;
        case 'write_save': {
          dirty = false;
          pendingChanges = 0;
          history.length = 0;
          revision += 1;
          return {
            path: stateFixture.save.path,
            backupPath: `${stateFixture.save.path}.20261120-183000.bak`,
            slotsModified: [activeSlot],
            totalBytes: stateFixture.save.sizeBytes,
          };
        }
        case 'get_slot_snapshot':
          return { ...structuredClone(currentSlot().snapshot), save: metadata() };
        case 'get_overview':
          return structuredClone(currentSlot().snapshot.overview);
        case 'get_completion_world':
          return structuredClone(currentSlot().snapshot.world);
        case 'get_missables':
          return structuredClone(currentSlot().snapshot.missables);
        case 'get_quests':
          return structuredClone(currentSlot().snapshot.quests);
        case 'get_weapons':
          return structuredClone(currentSlot().weapons);
        case 'get_gear':
          return structuredClone(currentSlot().gear);
        case 'get_inventory':
          return structuredClone(currentSlot().inventory);
        case 'get_raw_overview':
          return structuredClone(currentSlot().rawOverview);
        case 'get_raw_section': {
          const section = String(args.section);
          const raw = currentSlot().rawSections[section];
          if (raw === undefined) throw new Error(`Section not found: ${section}`);
          return raw;
        }
        case 'set_player_resource': {
          const field = String(args.field);
          const value = Number(args.value);
          pushUndo(1);
          const ov = currentSlot().snapshot.overview;
          if (field === 'Dust') ov.dust = value;
          else if (field === 'SpiritShadow') ov.spiritShadow = value;
          else if (field === 'RemainingDays') ov.remainingDays = value;
          return metadata();
        }
        case 'set_game_option': {
          const field = String(args.field);
          pushUndo(1);
          const ov = currentSlot().snapshot.overview;
          if (field === 'DifficultModeByte') ov.difficulty = Number(args.value);
          else if (field === 'bCanSelectNightMare') ov.canSelectNightmare = Boolean(args.value);
          return metadata();
        }
        case 'mark_completion_entries': {
          const keys = new Set((args.keys as string[]) ?? []);
          const slot = currentSlot();
          pushUndo(keys.size);
          for (const e of slot.snapshot.world.entries) {
            if (keys.has(e.key)) e.status = 'done';
          }
          recomputeCompletion(slot);
          return metadata();
        }
        case 'apply_missable_fix': {
          const id = String(args.missableId);
          const slot = currentSlot();
          pushUndo(1);
          const item = slot.snapshot.missables.missables.find((m) => m.id === id);
          if (item) {
            item.status = 'ready';
            item.canFix = false;
          }
          return metadata();
        }
        case 'update_weapon': {
          const u: WeaponBatchUpdate = {
            id: String(args.id),
            kind: args.kind as 'weapon' | 'phantom',
            level: Number(args.level),
            snapSoul: Boolean(args.snapSoul),
          };
          const slot = currentSlot();
          pushUndo(1);
          const w = slot.weapons.find((x) => x.id === u.id && x.kind === u.kind);
          if (w) {
            w.owned = true;
            w.level = u.level;
            w.snapSoul = u.snapSoul;
          }
          return metadata();
        }
        case 'update_weapons_batch': {
          const updates = (args.updates as WeaponBatchUpdate[]) ?? [];
          const slot = currentSlot();
          pushUndo(updates.length);
          for (const u of updates) {
            const w = slot.weapons.find((x) => x.id === u.id && x.kind === u.kind);
            if (w) {
              w.owned = true;
              w.level = u.level;
              w.snapSoul = u.snapSoul;
            }
          }
          return metadata();
        }
        case 'update_gear': {
          const u: GearBatchUpdate = {
            id: String(args.id),
            kind: args.kind as 'accessory' | 'medicine',
            level: Number(args.level),
            maxCharges: args.maxCharges === null || args.maxCharges === undefined ? null : Number(args.maxCharges),
          };
          const slot = currentSlot();
          pushUndo(1);
          const g = slot.gear.find((x) => x.id === u.id && x.kind === u.kind);
          if (g) {
            g.owned = true;
            g.level = u.level;
            if (g.kind === 'medicine' && u.maxCharges !== null && u.maxCharges !== undefined) {
              g.maxCharges = u.maxCharges;
            }
          }
          return metadata();
        }
        case 'update_gear_batch': {
          const updates = (args.updates as GearBatchUpdate[]) ?? [];
          const slot = currentSlot();
          pushUndo(updates.length);
          for (const u of updates) {
            const g = slot.gear.find((x) => x.id === u.id && x.kind === u.kind);
            if (g) {
              g.owned = true;
              g.level = u.level;
              if (g.kind === 'medicine' && u.maxCharges !== null && u.maxCharges !== undefined) {
                g.maxCharges = u.maxCharges;
              }
            }
          }
          return metadata();
        }
        case 'set_inventory_amount': {
          const id = String(args.id);
          const amount = Number(args.amount);
          const slot = currentSlot();
          pushUndo(1);
          const item = slot.inventory.find((x) => x.id === id);
          if (item) {
            item.owned = amount > 0;
            item.amount = amount;
            if (amount > item.maxAmount) item.maxAmount = amount;
          }
          return metadata();
        }
        case 'set_inventory_batch': {
          const updates = (args.updates as InventoryBatchUpdate[]) ?? [];
          const slot = currentSlot();
          pushUndo(updates.length);
          for (const u of updates) {
            const item = slot.inventory.find((x) => x.id === u.id);
            if (item) {
              item.owned = u.amount > 0;
              item.amount = u.amount;
              if (u.amount > item.maxAmount) item.maxAmount = u.amount;
            }
          }
          return metadata();
        }
        case 'add_global_tag': {
          const tag = String(args.tag).trim();
          const slot = currentSlot();
          if (tag && !slot.rawOverview.globalTags.includes(tag)) {
            pushUndo(1);
            slot.rawOverview.globalTags = [...slot.rawOverview.globalTags, tag].sort();
            slot.rawSections.EventPipeline = JSON.stringify({ GlobalTags: slot.rawOverview.globalTags }, null, 2);
          }
          return metadata();
        }
        case 'remove_global_tag': {
          const tag = String(args.tag);
          const slot = currentSlot();
          pushUndo(1);
          slot.rawOverview.globalTags = slot.rawOverview.globalTags.filter((t) => t !== tag);
          slot.rawSections.EventPipeline = JSON.stringify({ GlobalTags: slot.rawOverview.globalTags }, null, 2);
          return metadata();
        }
        case 'close_request_cancelled':
        case 'close_window':
          return null;
        default:
          if (onUnrecorded && !command.startsWith('plugin:')) onUnrecorded(command);
          return null;
      }
    },
    { shouldMockEvents: true },
  );
}
