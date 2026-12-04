//! Deterministic synthetic Phantom Blade Zero save builder for tests, browser
//! preview, and README screenshots. Uses only IDs from the bundled `Catalog`
//! and fixed timestamps — never any personal save data.

use crate::catalog::Catalog;
use crate::error::Result;
use crate::pbzs::PbzsContainer;
use serde_json::{Map, Value, json};
use std::collections::HashSet;
use std::fs;
use std::path::Path;

const STAMP_PRIMARY: &str = "2026.11.20-18.30.00";
const STAMP_BACKUP: &str = "2026.11.19-21.15.00";

/// Build a deterministic synthetic slot JSON using real catalog IDs so every
/// UI screen and panel (map, completion, chronicle, quests, overview, weapons,
/// gear, inventory, raw JSON) is populated with realistic edge cases.
pub fn build_synthetic_slot_json(cat: &Catalog, cycle: i64, stamp: &str, dust: i64) -> Value {
    let mut bells: Vec<String> = Vec::new();
    let mut seen_bells = HashSet::new();
    let mut exec_guids = Map::new();
    let mut mob_domains: Vec<String> = Vec::new();
    let mut actors = Map::new();

    // Mark roughly half of each region's entries collected so every region shows
    // realistic progress and missing markers on the map.
    let mut region_counts: std::collections::HashMap<&str, usize> =
        std::collections::HashMap::new();
    for entry in &cat.gamedata.entries {
        let n = region_counts.entry(entry.region.as_str()).or_insert(0);
        *n += 1;
        let mark_done = *n % 2 == 1;
        if !mark_done {
            continue;
        }
        match entry.cat.as_str() {
            "bell" => {
                if let Some(id) = &entry.id
                    && seen_bells.insert(id.to_lowercase())
                {
                    bells.push(id.clone());
                }
            }
            "challenge" => {
                if let Some(g) = entry.guids.first() {
                    exec_guids.insert(g.clone(), json!(true));
                }
            }
            "amber" | "blackstone" => {
                if let Some(m) = &entry.mob {
                    mob_domains.push(m.clone());
                } else if let Some(a) = &entry.actor {
                    actors.insert(a.clone(), json!({ "SwitchState": true }));
                }
            }
            _ => {}
        }
    }

    // Weapons & Phantom Edges: own the first 10 weapons (one from an earlier cycle if cycle > 0)
    // and first 8 Phantom Edges, plus one save-only weapon to test save-only visibility.
    let mut main_weapons = Map::new();
    let mut equipped_main: Vec<String> = Vec::new();
    let mut weapon_count = 0usize;
    for item in cat.items.iter().filter(|i| i.category == "weapon") {
        if weapon_count < 10 {
            let acq = if cycle > 0 && weapon_count == 9 {
                cycle - 1
            } else {
                cycle
            };
            main_weapons.insert(
                item.id.clone(),
                json!({
                    "DateTime": stamp,
                    "WeaponLevel": 20 + (weapon_count as i64 * 5).min(80),
                    "AlreadySnapSoul": i64::from(weapon_count.is_multiple_of(2)),
                    "HasUIRedPoint": false,
                    "AcquiredCycle": acq,
                    "FirstAcquiredCycle": 0
                }),
            );
            if equipped_main.len() < 2 {
                equipped_main.push(item.id.clone());
            }
            weapon_count += 1;
        }
    }
    main_weapons.insert(
        "SYNTH_CUSTOM_BLADE".into(),
        json!({
            "DateTime": stamp,
            "WeaponLevel": 45,
            "AlreadySnapSoul": 1,
            "HasUIRedPoint": false,
            "AcquiredCycle": cycle,
            "FirstAcquiredCycle": cycle
        }),
    );

    let mut phantom_edges = Map::new();
    let mut equipped_phantom: Vec<String> = Vec::new();
    let mut phantom_count = 0usize;
    for item in cat.items.iter().filter(|i| i.category == "phantom") {
        if phantom_count < 8 {
            phantom_edges.insert(
                item.id.clone(),
                json!({
                    "ShaChiWeaponLevel": 15 + (phantom_count as i64 * 5),
                    "AcquiredCycle": cycle,
                    "FirstAcquiredCycle": 0,
                    "DirtyTime": stamp,
                    "AlreadySnapSoul": phantom_count.is_multiple_of(2),
                    "SnapSoulCycle": cycle,
                    "HasUIRedPoint": false
                }),
            );
            if equipped_phantom.len() < 2 {
                equipped_phantom.push(item.id.clone());
            }
            phantom_count += 1;
        }
    }

    // Accessories & Medicine
    let mut accessories = Map::new();
    let mut equipped_acc: Vec<String> = Vec::new();
    let mut acc_count = 0usize;
    for item in cat.items.iter().filter(|i| i.category == "accessory") {
        if acc_count < 10 {
            accessories.insert(
                item.id.clone(),
                json!({
                    "CurrentLevel": 1 + (acc_count as i64 % 5),
                    "HasUIRedPoint": false,
                    "DirtyTime": stamp,
                    "AcquiredCycle": cycle
                }),
            );
            if equipped_acc.len() < 3 {
                equipped_acc.push(item.id.clone());
            }
            acc_count += 1;
        }
    }

    let mut medicines = Map::new();
    let mut med_ids: Vec<String> = Vec::new();
    for item in cat.items.iter().filter(|i| i.category == "medicine") {
        if med_ids.len() < 4 {
            medicines.insert(
                item.id.clone(),
                json!({
                    "CurrentLevel": (med_ids.len() as i64) + 1,
                    "AlreadyHasUIRedPoint": false,
                    "CurrentTime": 2,
                    "MaxTime": 3 + (med_ids.len() as i64),
                    "BuffRemainTime": 0,
                    "DirtyTime": stamp,
                    "AcquiredCycle": cycle
                }),
            );
            med_ids.push(item.id.clone());
        }
    }

    // Inventory goods: 35 items + 1 save-only item
    let mut inv_infos = Map::new();
    for (idx, item) in cat
        .items
        .iter()
        .filter(|i| i.category == "goods")
        .take(35)
        .enumerate()
    {
        let amt = ((idx % 12) + 1) as i64;
        inv_infos.insert(
            item.id.clone(),
            json!({
                "CurrentAmount": amt,
                "MaxAmount": amt.max(5),
                "FirstAddTime": stamp,
                "DirtyTime": stamp,
                "AcquiredCycle": cycle
            }),
        );
    }
    inv_infos.insert(
        "SYNTH_KEY_TOKEN".into(),
        json!({
            "CurrentAmount": 1,
            "MaxAmount": 1,
            "FirstAddTime": stamp,
            "DirtyTime": stamp,
            "AcquiredCycle": cycle
        }),
    );

    // GlobalTags: pass the first two PoNRs (eldest-fu & crimson-boss) so Chronicle shows
    // passed vs ahead PoNRs, missed missables (e.g. boulderguard with fix), and progress tags.
    let mut global_tags: Vec<String> = Vec::new();
    for ponr in cat.missables.points_of_no_return.iter().take(2) {
        global_tags.push(ponr.tag.clone());
    }
    // Seed partial progress on the first missable that has progress_tags.
    if let Some(prog_m) = cat
        .missables
        .missables
        .iter()
        .find(|m| m.progress_tags.len() >= 2)
    {
        global_tags.push(prog_m.progress_tags[0].clone());
        global_tags.push(prog_m.progress_tags[1].clone());
    }
    // Seed one ready missable if one has ready.all_tags (not already missed).
    if let Some(ready_m) = cat.missables.missables.iter().find(|m| {
        m.id != "boulderguard"
            && m.ready
                .as_ref()
                .is_some_and(|r| !r.all_tags.is_empty() && r.none_tags.is_empty())
    }) && let Some(r) = &ready_m.ready
    {
        for t in &r.all_tags {
            if !global_tags.contains(t) {
                global_tags.push(t.clone());
            }
        }
    }

    // Quests: mark first 3 main story chapters done, 4th in progress, and several side quests active/done.
    let mut saved_quests = Vec::new();
    let mut quest_times = Vec::new();
    let mut tracked_quest = String::new();
    let active_quests: Vec<_> = cat
        .quests
        .quests
        .iter()
        .filter(|q| q.cat != "tutorial" && !q.unused)
        .collect();

    let main_ids_done = [
        "MainCh1-NiLiuErShang",
        "MainCh1-2-GangTieJuTa",
        "MainCh1-LinZhongShaJi",
    ];
    let main_id_active = "MainCh1-ShiXinCun";

    for (q_idx, q) in active_quests.iter().enumerate() {
        let state = if main_ids_done.contains(&q.id.as_str()) {
            Some("QC_Succeded")
        } else if q.id == main_id_active {
            tracked_quest = q.cls.clone();
            Some("QC_Started")
        } else if q.cat != "main" && q_idx < 14 {
            if q_idx.is_multiple_of(2) {
                Some("QC_Succeded")
            } else {
                Some("QC_Started")
            }
        } else {
            None
        };

        let Some(comp) = state else {
            continue;
        };

        let branches: Vec<Value> = q
            .branches
            .iter()
            .enumerate()
            .map(|(b_idx, br)| {
                let btype = if comp == "QC_Succeded" {
                    "EQuestBranchType::BranchCompleted"
                } else if q.branches.len() == 1 || b_idx == 1 {
                    "EQuestBranchType::BranchActivating"
                } else if b_idx == 0 {
                    "EQuestBranchType::BranchCompleted"
                } else {
                    "EQuestBranchType::None"
                };
                json!({
                    "BranchID": br.id,
                    "BranchType": btype,
                    "DirtyTime": stamp
                })
            })
            .collect();

        saved_quests.push(json!({
            "QuestClass": q.cls,
            "QuestCompletion": format!("EQuestCompletion::{comp}"),
            "QuestBranches": branches
        }));
        quest_times.push(json!({
            "QuestClass": q.cls,
            "GameTime": 600.0 + (q_idx as f64 * 420.0)
        }));
    }

    let last_bell = bells.first().cloned().unwrap_or_default();

    json!({
        "PBZGameSystem": {
            "DateTimeString": stamp,
            "CycleCount": cycle,
            "DifficultModeByte": 2,
            "bCanSelectNightMare": false,
            "bIsFinishGame": cycle > 0,
            "HasGameTime": 48_320,
            "CurrentCycleGameTime": 19_450,
            "CurrentLevelName": "LJC_Main",
            "LastSaveActorID": last_bell,
            "CompleteAddItemMobDomainNames": mob_domains
        },
        "Player": {
            "Dust": dust,
            "SpiritShadow": 12_850,
            "RemainingDays": 42,
            "UltimateCharge": 100,
            "UltimateChargeCount": 3
        },
        "PBZDeathMeta": {
            "DiedTimes": 17
        },
        "BossRecord": {
            "Boss_FuLaoDa": { "WinCount": 1, "AttemptCount": 3 },
            "Boss_NongShe": { "WinCount": 1, "AttemptCount": 5 },
            "Boss_HuangXing": { "WinCount": 1, "AttemptCount": 2 }
        },
        "BellManager": {
            "ActivateBellIDs": bells
        },
        "Inventory": {
            "MainWeapons": equipped_main,
            "ShaqiWeapons": equipped_phantom,
            "AccessoryIDs": equipped_acc,
            "TopMedicine": med_ids.first().cloned().unwrap_or_default(),
            "BottomMedicine": med_ids.get(1).cloned().unwrap_or_default(),
            "MainWeaponInfos": main_weapons,
            "ShaChiWeaponInfo": phantom_edges,
            "AccessoryInfos": accessories,
            "MedicineInfos": medicines,
            "InventoryInfos": inv_infos
        },
        "EventPipeline": {
            "GlobalTags": global_tags,
            "ExecuteNodeGuid": exec_guids
        },
        "LevelActorManager": actors,
        "Narrative": {
            "TrackedQuestPath": tracked_quest,
            "NarrativeSavedQuests": saved_quests,
            "QuestGameTimes": quest_times
        }
    })
}

/// Build deterministic synthetic PBZS v3 container bytes with two slots
/// (`AutoSave0` and `ManualSave1`).
pub fn build_synthetic_save(cat: &Catalog) -> Result<Vec<u8>> {
    let slot0 = build_synthetic_slot_json(cat, 0, STAMP_PRIMARY, 184_500);
    let slot1 = build_synthetic_slot_json(cat, 1, STAMP_BACKUP, 95_000);
    let slots = vec![
        ("AutoSave0".to_string(), serde_json::to_string(&slot0)?),
        ("ManualSave1".to_string(), serde_json::to_string(&slot1)?),
    ];
    PbzsContainer::build_bytes(&slots)
}

/// Write a deterministic synthetic PBZ save to `path`, creating parent dirs if needed.
pub fn write_synthetic_save(path: &Path, cat: &Catalog) -> Result<()> {
    if let Some(parent) = path.parent()
        && !parent.as_os_str().is_empty()
    {
        fs::create_dir_all(parent)?;
    }
    let bytes = build_synthetic_save(cat)?;
    fs::write(path, bytes)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn synthetic_save_is_deterministic_across_builds() {
        let cat = Catalog::bundled();
        let a = build_synthetic_slot_json(&cat, 0, STAMP_PRIMARY, 184_500);
        let b = build_synthetic_slot_json(&cat, 0, STAMP_PRIMARY, 184_500);
        assert_eq!(a, b);
    }
}
