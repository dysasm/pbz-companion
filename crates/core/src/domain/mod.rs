//! Phantom Blade Zero domain queries and validated save mutations.
//!
//! Organized by gameplay area:
//! - [`world`]: exact map completion (`MapItemCompletion.js` / `DT_MapItemData`) and marker batch updates
//! - [`chronicle`]: verified endings, world milestones, missables/PoNRs, and quests
//! - [`editor`]: weapons, Phantom Edges, accessories, medicine, inventory, resources, and raw JSON/tags

mod chronicle;
mod editor;
mod world;

pub use chronicle::{
    EndingConditionView, EndingStatusView, MissableItemView, MissableRewardView, MissablesView,
    PonrView, QuestBranchView, QuestItemView, QuestsView, WorldMilestoneView, apply_missable_fix,
    get_missables, get_quests,
};
pub use editor::{
    GearBatchUpdate, GearEntryView, InventoryBatchUpdate, InventoryEntryView, RawOverviewView,
    RawSectionSummary, WeaponBatchUpdate, WeaponEntryView, add_global_tag, get_gear, get_inventory,
    get_raw_overview, get_raw_section, get_weapons, remove_global_tag, set_game_option,
    set_inventory_amount, set_inventory_batch, set_player_resource, update_gear, update_gear_batch,
    update_weapon, update_weapons_batch,
};
pub use world::{
    CategoryProgress, CompletionEntryView, CompletionWorldView, MapLayerView,
    RegionCompletionSummary, RegionMapMetaView, get_completion_world, mark_completion_entries,
};

use crate::catalog::Catalog;
use crate::error::Result;
use crate::index::SaveIndex;
use crate::save::{SaveMetadata, SaveSession};
use chrono::Local;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::HashMap;

pub fn now_pbz_timestamp() -> String {
    Local::now().format("%Y.%m.%d-%H.%M.%S").to_string()
}

pub(crate) fn default_item_record(table: &str, ts: &str, cycle: i64) -> Value {
    match table {
        "AccessoryInfos" => json!({
            "CurrentLevel": 1,
            "HasUIRedPoint": false,
            "DirtyTime": ts,
            "AcquiredCycle": cycle
        }),
        "MedicineInfos" => json!({
            "CurrentLevel": 0,
            "AlreadyHasUIRedPoint": false,
            "CurrentTime": 0,
            "MaxTime": 2,
            "BuffRemainTime": 0,
            "DirtyTime": ts,
            "AcquiredCycle": cycle
        }),
        "MainWeaponInfos" => json!({
            "DateTime": ts,
            "WeaponLevel": 30,
            "AlreadySnapSoul": 1,
            "HasUIRedPoint": false,
            "AcquiredCycle": cycle,
            "FirstAcquiredCycle": cycle
        }),
        "ShaChiWeaponInfo" => json!({
            "ShaChiWeaponLevel": 30,
            "AcquiredCycle": cycle,
            "FirstAcquiredCycle": cycle,
            "DirtyTime": ts,
            "AlreadySnapSoul": true,
            "SnapSoulCycle": cycle,
            "HasUIRedPoint": false
        }),
        _ => json!({
            "CurrentAmount": 1,
            "MaxAmount": 1,
            "FirstAddTime": ts,
            "DirtyTime": ts,
            "AcquiredCycle": cycle
        }),
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OverviewCounts {
    pub bells_activated: usize,
    pub weapons_owned: usize,
    pub weapons_total: usize,
    pub phantom_owned: usize,
    pub phantom_total: usize,
    pub accessories_owned: usize,
    pub accessories_total: usize,
    pub medicines_owned: usize,
    pub medicines_total: usize,
    pub inventory_items: usize,
    pub quests_done: usize,
    pub quests_in_progress: usize,
    pub quests_total: usize,
    pub missables_missed: usize,
    pub missables_open: usize,
    pub bosses_recorded: usize,
    pub global_tags: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OverviewView {
    pub slot_name: String,
    pub date_time: String,
    pub cycle_count: i64,
    pub difficulty: i64,
    pub can_select_nightmare: bool,
    pub finished_game: bool,
    pub game_time_seconds: i64,
    pub cycle_game_time_seconds: i64,
    pub died_times: i64,
    pub current_level: String,
    pub last_bell_id: String,
    pub dust: i64,
    pub spirit_shadow: i64,
    pub remaining_days: i64,
    pub ultimate_charge: i64,
    pub ultimate_charge_count: i64,
    pub overall_percent: u32,
    pub overall_collected: usize,
    pub overall_total: usize,
    pub regions: Vec<RegionCompletionSummary>,
    pub equipped_weapons: Vec<String>,
    pub equipped_phantom_edges: Vec<String>,
    pub equipped_accessories: Vec<String>,
    pub top_medicine: String,
    pub bottom_medicine: String,
    pub counts: OverviewCounts,
    pub ending: EndingStatusView,
}

/// Single-pass slot refresh payload bundling metadata + all core dashboard/map/chronicle views
/// computed from a single `SaveIndex::build`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SlotSnapshot {
    pub save: SaveMetadata,
    pub overview: OverviewView,
    pub world: CompletionWorldView,
    pub missables: MissablesView,
    pub quests: QuestsView,
}

struct RegionTotals {
    regions: Vec<RegionCompletionSummary>,
    collected: usize,
    total: usize,
}

fn build_overview_with_index(
    slot_name: &str,
    json: &Value,
    cat: &Catalog,
    idx: &SaveIndex<'_>,
    region_totals: RegionTotals,
    quests: &QuestsView,
    missables: &MissablesView,
) -> OverviewView {
    let gs = json.get("PBZGameSystem");
    let player = json.get("Player");
    let inv = json.get("Inventory");
    let RegionTotals {
        regions,
        collected: overall_collected,
        total: overall_total,
    } = region_totals;
    let overall_percent = (overall_collected * 100)
        .checked_div(overall_total)
        .unwrap_or(0) as u32;

    let read_str_list = |obj: Option<&Value>, key: &str| -> Vec<String> {
        obj.and_then(|o| o.get(key))
            .and_then(Value::as_array)
            .map(|a| {
                a.iter()
                    .filter_map(Value::as_str)
                    .filter(|s| !s.is_empty() && *s != "None")
                    .map(|id| cat.item_display_name(id))
                    .collect()
            })
            .unwrap_or_default()
    };

    let cat_count = |category: &str| cat.items.iter().filter(|i| i.category == category).count();

    OverviewView {
        slot_name: slot_name.to_string(),
        date_time: gs
            .and_then(|g| g.get("DateTimeString"))
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string(),
        cycle_count: idx.cycle,
        difficulty: gs
            .and_then(|g| g.get("DifficultModeByte"))
            .and_then(Value::as_i64)
            .unwrap_or(0),
        can_select_nightmare: gs
            .and_then(|g| g.get("bCanSelectNightMare"))
            .and_then(Value::as_bool)
            .unwrap_or(false),
        finished_game: gs
            .and_then(|g| g.get("bIsFinishGame"))
            .and_then(Value::as_bool)
            .unwrap_or(false),
        game_time_seconds: gs
            .and_then(|g| g.get("HasGameTime"))
            .and_then(Value::as_i64)
            .unwrap_or(0),
        cycle_game_time_seconds: gs
            .and_then(|g| g.get("CurrentCycleGameTime"))
            .and_then(Value::as_i64)
            .unwrap_or(0),
        died_times: json
            .get("PBZDeathMeta")
            .and_then(|d| d.get("DiedTimes"))
            .and_then(Value::as_i64)
            .unwrap_or(0),
        current_level: gs
            .and_then(|g| g.get("CurrentLevelName"))
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string(),
        last_bell_id: gs
            .and_then(|g| g.get("LastSaveActorID"))
            .and_then(Value::as_str)
            .or_else(|| json.get("BellSaveID").and_then(Value::as_str))
            .unwrap_or("")
            .to_string(),
        dust: player
            .and_then(|p| p.get("Dust"))
            .and_then(Value::as_i64)
            .unwrap_or(0),
        spirit_shadow: player
            .and_then(|p| p.get("SpiritShadow"))
            .and_then(Value::as_i64)
            .unwrap_or(0),
        remaining_days: player
            .and_then(|p| p.get("RemainingDays"))
            .and_then(Value::as_i64)
            .unwrap_or(0),
        ultimate_charge: player
            .and_then(|p| p.get("UltimateCharge"))
            .and_then(Value::as_i64)
            .unwrap_or(0),
        ultimate_charge_count: player
            .and_then(|p| p.get("UltimateChargeCount"))
            .and_then(Value::as_i64)
            .unwrap_or(0),
        overall_percent,
        overall_collected,
        overall_total,
        regions,
        equipped_weapons: read_str_list(inv, "MainWeapons"),
        equipped_phantom_edges: read_str_list(inv, "ShaqiWeapons"),
        equipped_accessories: read_str_list(inv, "AccessoryIDs"),
        top_medicine: inv
            .and_then(|i| i.get("TopMedicine"))
            .and_then(Value::as_str)
            .map(|id| cat.item_display_name(id))
            .unwrap_or_default(),
        bottom_medicine: inv
            .and_then(|i| i.get("BottomMedicine"))
            .and_then(Value::as_str)
            .map(|id| cat.item_display_name(id))
            .unwrap_or_default(),
        counts: OverviewCounts {
            bells_activated: idx.bells.len(),
            weapons_owned: idx.inv_keys.get("MainWeaponInfos").map_or(0, HashMap::len),
            weapons_total: cat_count("weapon"),
            phantom_owned: idx.inv_keys.get("ShaChiWeaponInfo").map_or(0, HashMap::len),
            phantom_total: cat_count("phantom"),
            accessories_owned: idx.inv_keys.get("AccessoryInfos").map_or(0, HashMap::len),
            accessories_total: cat_count("accessory"),
            medicines_owned: idx.inv_keys.get("MedicineInfos").map_or(0, HashMap::len),
            medicines_total: cat_count("medicine"),
            inventory_items: idx.inv_keys.get("InventoryInfos").map_or(0, HashMap::len),
            quests_done: quests.done,
            quests_in_progress: quests.in_progress,
            quests_total: quests.quests.len(),
            missables_missed: missables
                .missables
                .iter()
                .filter(|m| m.status == "missed" || m.status == "late")
                .count(),
            missables_open: missables
                .missables
                .iter()
                .filter(|m| m.status != "done" && m.status != "missed" && m.status != "late")
                .count(),
            bosses_recorded: json
                .get("BossRecord")
                .and_then(Value::as_object)
                .map_or(0, serde_json::Map::len),
            global_tags: idx.global_tags.len(),
        },
        ending: chronicle::build_ending_status(idx),
    }
}

pub fn get_overview(session: &SaveSession, cat: &Catalog) -> Result<OverviewView> {
    let json = session.active_json()?;
    let idx = SaveIndex::build(json);
    let (regions, collected, total) = world::compute_region_stats(cat, &idx);
    let quests = chronicle::build_quests_with_index(cat, &idx);
    let missables = chronicle::build_missables_with_index(cat, &idx);
    Ok(build_overview_with_index(
        session.active_slot_name(),
        json,
        cat,
        &idx,
        RegionTotals {
            regions,
            collected,
            total,
        },
        &quests,
        &missables,
    ))
}

pub fn get_slot_snapshot(session: &SaveSession, cat: &Catalog) -> Result<SlotSnapshot> {
    let json = session.active_json()?;
    let idx = SaveIndex::build(json);
    let world_view = world::build_completion_world_with_index(cat, &idx);
    let quests = chronicle::build_quests_with_index(cat, &idx);
    let missables = chronicle::build_missables_with_index(cat, &idx);
    let overview = build_overview_with_index(
        session.active_slot_name(),
        json,
        cat,
        &idx,
        RegionTotals {
            regions: world_view.regions.clone(),
            collected: world_view.overall_collected,
            total: world_view.overall_total,
        },
        &quests,
        &missables,
    );
    Ok(SlotSnapshot {
        save: session.metadata(),
        overview,
        world: world_view,
        missables,
        quests,
    })
}

#[cfg(test)]
mod tests {
    use super::default_item_record;

    fn key_order(v: &serde_json::Value) -> Vec<String> {
        // Parse the serialized text back with order preserved: this is the order written to the save.
        let text = serde_json::to_string(v).unwrap();
        let parsed: serde_json::Map<String, serde_json::Value> =
            serde_json::from_str(&text).unwrap();
        parsed.keys().cloned().collect()
    }

    /// Records the app adds must list their fields in the order the game itself writes them,
    /// as seen in every record of each table in a real save (2026-11-20, 727 records).
    #[test]
    fn new_item_records_use_the_games_field_order() {
        let cases: [(&str, &[&str]); 5] = [
            (
                "AccessoryInfos",
                &[
                    "CurrentLevel",
                    "HasUIRedPoint",
                    "DirtyTime",
                    "AcquiredCycle",
                ],
            ),
            (
                "MedicineInfos",
                &[
                    "CurrentLevel",
                    "AlreadyHasUIRedPoint",
                    "CurrentTime",
                    "MaxTime",
                    "BuffRemainTime",
                    "DirtyTime",
                    "AcquiredCycle",
                ],
            ),
            (
                "MainWeaponInfos",
                &[
                    "DateTime",
                    "WeaponLevel",
                    "AlreadySnapSoul",
                    "HasUIRedPoint",
                    "AcquiredCycle",
                    "FirstAcquiredCycle",
                ],
            ),
            (
                "ShaChiWeaponInfo",
                &[
                    "ShaChiWeaponLevel",
                    "AcquiredCycle",
                    "FirstAcquiredCycle",
                    "DirtyTime",
                    "AlreadySnapSoul",
                    "SnapSoulCycle",
                    "HasUIRedPoint",
                ],
            ),
            (
                "InventoryInfos",
                &[
                    "CurrentAmount",
                    "MaxAmount",
                    "FirstAddTime",
                    "DirtyTime",
                    "AcquiredCycle",
                ],
            ),
        ];
        for (table, expected) in cases {
            let rec = default_item_record(table, "2026.12.05-12.00.00", 0);
            assert_eq!(key_order(&rec), expected, "{table}");
        }
    }
}
