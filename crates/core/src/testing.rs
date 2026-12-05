//! Deterministic synthetic Phantom Blade Zero save builder for tests, browser
//! preview, and README screenshots. Uses only IDs from the bundled [`Catalog`]
//! and fixed timestamps — never any personal save data.

use crate::catalog::Catalog;
use crate::error::Result;
use crate::pbzs::PbzsContainer;
use serde_json::{Map, Value, json};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;

const STAMP_PRIMARY: &str = "2026.11.20-18.30.00";
const STAMP_BACKUP: &str = "2026.11.19-21.15.00";

/// Build a deterministic synthetic slot JSON using real catalog IDs so every
/// UI workspace and screen (Dashboard, Region Map, Story Chronicle Endings /
/// Missables / Quests, Weapons, Gear, Inventory, Raw JSON) is richly populated
/// with realistic progress and edge cases.
pub fn build_synthetic_slot_json(cat: &Catalog, cycle: i64, stamp: &str, dust: i64) -> Value {
    let mut bells: Vec<String> = Vec::new();
    let mut seen_bells = HashSet::new();
    let mut exec_guids = Map::new();
    let mut mob_domains: Vec<String> = Vec::new();
    let mut actors = Map::new();

    // Mark roughly half of each region's entries collected so every region shows
    // realistic progress and vivid missing markers alongside discovered Crane Bells.
    let mut region_counts: HashMap<&str, usize> = HashMap::new();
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

    // Weapons & Phantom Edges: own the first 10 weapons (with one old-cycle item if cycle > 0)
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

    // Accessories & Medicine (include one medicine with MaxTime: 0 to guard against falsy-zero UI bugs)
    let mut accessories = Map::new();
    let mut equipped_acc: Vec<String> = Vec::new();
    let mut acc_count = 0usize;
    for item in cat.items.iter().filter(|i| i.category == "accessory") {
        if acc_count < 8 {
            accessories.insert(
                item.id.clone(),
                json!({
                    "CurrentLevel": 1 + (acc_count as i64 % 3),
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
    let mut top_med = String::new();
    let mut bot_med = String::new();
    let mut med_count = 0usize;
    for item in cat.items.iter().filter(|i| i.category == "medicine") {
        if med_count < 4 {
            let max_time = if med_count == 3 {
                0
            } else {
                2 + med_count as i64
            };
            medicines.insert(
                item.id.clone(),
                json!({
                    "CurrentLevel": 1 + med_count as i64,
                    "AlreadyHasUIRedPoint": false,
                    "CurrentTime": max_time,
                    "MaxTime": max_time,
                    "BuffRemainTime": 0,
                    "DirtyTime": stamp,
                    "AcquiredCycle": cycle
                }),
            );
            if med_count == 0 {
                top_med = item.id.clone();
            } else if med_count == 1 {
                bot_med = item.id.clone();
            }
            med_count += 1;
        }
    }

    // Inventory goods: first 24 catalog goods + one save-only item
    let mut inv_infos = Map::new();
    let mut goods_count = 0usize;
    for item in cat.items.iter().filter(|i| i.category == "goods") {
        if goods_count < 24 {
            let amt = 1 + (goods_count as i64 * 3) % 25;
            inv_infos.insert(
                item.id.clone(),
                json!({
                    "CurrentAmount": amt,
                    "MaxAmount": amt.max(10),
                    "FirstAddTime": stamp,
                    "DirtyTime": stamp,
                    "AcquiredCycle": cycle
                }),
            );
            goods_count += 1;
        }
    }
    inv_infos.insert(
        "SYNTH_SAVE_ONLY_TOKEN".into(),
        json!({
            "CurrentAmount": 3,
            "MaxAmount": 99,
            "FirstAddTime": stamp,
            "DirtyTime": stamp,
            "AcquiredCycle": cycle
        }),
    );

    // Ensure key rewards for done missables (`medicine-case`, `honor-among-thieves`) are owned
    accessories.insert(
        "AC_Drink".into(),
        json!({
            "CurrentLevel": 2,
            "HasUIRedPoint": false,
            "DirtyTime": stamp,
            "AcquiredCycle": cycle
        }),
    );
    accessories.insert(
        "AC_Stealth".into(),
        json!({
            "CurrentLevel": 2,
            "HasUIRedPoint": false,
            "DirtyTime": stamp,
            "AcquiredCycle": cycle
        }),
    );

    // Verified story, PoNR, ending-condition, milestone, and missable-progress tags:
    // - Early PoNRs passed (`xg.击杀.斧老大`, `fjzl.击杀.弄蛇`, `ljc.击杀.大娘亲`)
    // - Late PoNRs still ahead (`hp.击杀.沐小葵`, `pz.77号人偶锁.开启`, `dhy.迎宾路.就位`)
    // - Boulderguard missed + fixable (Axemaster dead without deserter tip)
    // - Flesh Lily ready (gave lily before Bai Chilian)
    // - Weaver missed and fixable (`ljc.女织.死亡` without the first talk)
    // - Mu Xiaokui ribbons 3/5 progress; Spectral Blade Primal Stones 2/3 progress
    // - Ending route: `Lóng's Roar` projected (`湖心秘密` + `血肉之花` met, `血脉觉醒` pending)
    // - 5 of 8 World Milestones reached
    let global_tags = vec![
        "music.解锁条件.进入陆家村章节",
        "music.解锁条件.进入庞镇章节",
        "music.解锁条件.进入正道大营章节",
        "mgh.章节logo已出现",
        "music.解锁条件.进入山道章节",
        "dhy.结局条件.湖心秘密",
        "dhy.结局条件.血肉之花",
        "xg.击杀.斧老大",
        "xg.玉儿.给玉儿血肉花",
        "xg.老弓手.交还羽弓",
        "fjzl.小张.打开笼子",
        "fjzl.击杀.弄蛇",
        "ljc.击杀.大娘亲",
        "ljc.女织.死亡",
        "ljc.沐小葵.获得丝带1",
        "ljc.沐小葵.获得丝带2",
        "ljc.沐小葵.获得丝带3",
        "ljc.老根头.同意请求",
        "xg.鬼差.给鬼差浑源石",
        "jmkd.鬼差.给鬼差浑源石",
    ];

    // Quests: populate active, completed, and not-started quests across all categories
    let mut saved_quests = Vec::new();
    let mut quest_times = Vec::new();
    let mut tracked_quest = String::new();
    let mut active_idx = 0usize;
    let mut done_idx = 0usize;
    for q in cat
        .quests
        .quests
        .iter()
        .filter(|q| q.cat != "tutorial" && !q.unused && !q.title.trim().is_empty())
    {
        if done_idx < 14 {
            let branches: Vec<Value> = q
                .branches
                .iter()
                .enumerate()
                .map(|(i, b)| {
                    json!({
                        "BranchID": b.id,
                        "BranchType": "EBranchType::BranchCompleted",
                        "DirtyTime": format!("2026.11.{:02}-10.{:02}.00", 1 + (done_idx % 15), i % 60)
                    })
                })
                .collect();
            saved_quests.push(json!({
                "QuestClass": q.cls,
                "QuestCompletion": "EQuestCompletion::QC_Succeded",
                "QuestBranches": branches
            }));
            quest_times.push(json!({
                "QuestClass": q.cls,
                "GameTime": 1200.0 + (done_idx as f64) * 900.0
            }));
            done_idx += 1;
        } else if active_idx < 6 {
            let mut branches = Vec::new();
            for (i, b) in q.branches.iter().enumerate() {
                let bt = if i == 0 && q.branches.len() > 1 {
                    "EBranchType::BranchCompleted"
                } else if i == 1 || (i == 0 && q.branches.len() == 1) {
                    "EBranchType::BranchActivating"
                } else {
                    "EBranchType::None"
                };
                branches.push(json!({
                    "BranchID": b.id,
                    "BranchType": bt,
                    "DirtyTime": if bt == "EBranchType::None" {
                        String::new()
                    } else {
                        format!("2026.11.18-{:02}.{:02}.00", 10 + active_idx, i * 5)
                    }
                }));
            }
            if tracked_quest.is_empty() {
                tracked_quest = q.cls.clone();
            }
            saved_quests.push(json!({
                "QuestClass": q.cls,
                "QuestCompletion": "EQuestCompletion::QC_Started",
                "QuestBranches": branches
            }));
            quest_times.push(json!({
                "QuestClass": q.cls,
                "GameTime": 18000.0 + (active_idx as f64) * 1200.0
            }));
            active_idx += 1;
        }
    }

    let last_bell = bells
        .first()
        .cloned()
        .unwrap_or_else(|| "XiGu:Bell:0".into());

    json!({
        "PBZGameSystem": {
            "DateTimeString": stamp,
            "CycleCount": cycle,
            "DifficultModeByte": 1,
            "bCanSelectNightMare": false,
            "bIsFinishGame": false,
            "HasGameTime": 48_600,
            "CurrentCycleGameTime": 48_600,
            "CurrentLevelName": "PBZ_Pangzhen_WP",
            "LastSaveActorID": last_bell,
            "CompleteAddItemMobDomainNames": mob_domains
        },
        "Player": {
            "Dust": dust,
            "SpiritShadow": 4200,
            "RemainingDays": 48,
            "UltimateCharge": 65,
            "UltimateChargeCount": 2
        },
        "PBZDeathMeta": {
            "DiedTimes": 17
        },
        "BellManager": {
            "ActivateBellIDs": bells
        },
        "Inventory": {
            "MainWeapons": equipped_main,
            "ShaqiWeapons": equipped_phantom,
            "AccessoryIDs": equipped_acc,
            "TopMedicine": top_med,
            "BottomMedicine": bot_med,
            "MainWeaponInfos": main_weapons,
            "ShaChiWeaponInfo": phantom_edges,
            "AccessoryInfos": accessories,
            "MedicineInfos": medicines,
            "InventoryInfos": inv_infos
        },
        "EventPipeline": {
            "ExecuteNodeGuid": exec_guids,
            "GlobalTags": global_tags
        },
        "LevelActorManager": actors,
        "Narrative": {
            "TrackedQuestPath": tracked_quest,
            "NarrativeSavedQuests": saved_quests,
            "QuestGameTimes": quest_times
        },
        "BossRecord": {
            "Boss_FuLaoDa": { "KillCount": 1 },
            "Boss_NongShe": { "KillCount": 1 },
            "Boss_ZhuiMing": { "KillCount": 1 },
            "Boss_JianChi": { "KillCount": 1 },
            "Boss_WuLengShuang": { "KillCount": 1 }
        }
    })
}

/// Build a deterministic two-slot synthetic PBZS save container and write it to `out_path`.
pub fn write_synthetic_save(out_path: &Path, cat: &Catalog) -> Result<()> {
    let slot0 = build_synthetic_slot_json(cat, 0, STAMP_PRIMARY, 128_500);
    let slot1 = build_synthetic_slot_json(cat, 1, STAMP_BACKUP, 64_200);
    let s0_text = serde_json::to_string(&slot0)?;
    let s1_text = serde_json::to_string(&slot1)?;

    let container =
        PbzsContainer::from_json_slots(&[("AutoSave0", &s0_text), ("ManualSave1", &s1_text)])?;
    let bytes = container.write_with_replacements(&HashMap::new())?;
    if let Some(parent) = out_path.parent()
        && !parent.as_os_str().is_empty()
    {
        fs::create_dir_all(parent)?;
    }
    fs::write(out_path, bytes)?;
    Ok(())
}
