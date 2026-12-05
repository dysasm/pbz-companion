//! Zero-clone borrowed lookup index over a single Phantom Blade Zero save slot's JSON.

use crate::catalog::{MapEntry, MissableCond};
use serde_json::{Map, Value};
use std::collections::{HashMap, HashSet};

pub fn table_of_arr(arr: &str) -> Option<&'static str> {
    match arr {
        "Weapon" => Some("MainWeaponInfos"),
        "ShaChiWeapon" => Some("ShaChiWeaponInfo"),
        "Accessory" => Some("AccessoryInfos"),
        "Medicine" => Some("MedicineInfos"),
        "MemoryFlower" => Some("InventoryInfos"),
        _ => None,
    }
}

pub fn bare_actor(actor: &str) -> &str {
    match actor.find('-') {
        Some(idx) => &actor[idx + 1..],
        None => actor,
    }
}

pub fn enum_tail(value: &str) -> &str {
    value.rsplit("::").next().unwrap_or(value)
}

/// Fast, mostly borrowed index over a single save slot's JSON tree.
/// Reused across Overview, World Completion, Missables, and Quests in a single pass.
pub struct SaveIndex<'a> {
    pub cycle: i64,
    pub bells: HashSet<String>,
    pub inv_keys: HashMap<&'static str, HashMap<String, &'a str>>,
    pub inv_root: Option<&'a Map<String, Value>>,
    pub exec_guids: HashSet<&'a str>,
    pub mob_domains: HashSet<&'a str>,
    pub actors: HashSet<&'a str>,
    pub bare_actors: HashSet<&'a str>,
    pub global_tags: HashSet<&'a str>,
    pub quests: HashMap<String, &'a Value>,
    pub quest_times: HashMap<String, f64>,
    pub tracked_quest: String,
    pub all_owned_items: HashSet<String>,
}

impl<'a> SaveIndex<'a> {
    pub fn build(json: &'a Value) -> Self {
        let gs = json.get("PBZGameSystem");
        let cycle = gs
            .and_then(|g| g.get("CycleCount"))
            .and_then(Value::as_i64)
            .unwrap_or(0);

        let bells: HashSet<String> = json
            .get("BellManager")
            .and_then(|b| b.get("ActivateBellIDs"))
            .and_then(Value::as_array)
            .map(|arr| {
                arr.iter()
                    .filter_map(Value::as_str)
                    .map(str::to_lowercase)
                    .collect()
            })
            .unwrap_or_default();

        let inv_root = json.get("Inventory").and_then(Value::as_object);
        let mut inv_keys: HashMap<&'static str, HashMap<String, &'a str>> =
            HashMap::with_capacity(5);
        let mut all_owned_items = HashSet::new();
        for table in [
            "InventoryInfos",
            "MainWeaponInfos",
            "ShaChiWeaponInfo",
            "AccessoryInfos",
            "MedicineInfos",
        ] {
            let mut map = HashMap::new();
            if let Some(obj) = inv_root
                .and_then(|i| i.get(table))
                .and_then(Value::as_object)
            {
                map.reserve(obj.len());
                for k in obj.keys() {
                    let lower = k.to_lowercase();
                    all_owned_items.insert(lower.clone());
                    map.insert(lower, k.as_str());
                }
            }
            inv_keys.insert(table, map);
        }

        let exec_guids: HashSet<&'a str> = json
            .get("EventPipeline")
            .and_then(|e| e.get("ExecuteNodeGuid"))
            .and_then(Value::as_object)
            .map(|obj| obj.keys().map(String::as_str).collect())
            .unwrap_or_default();

        let global_tags: HashSet<&'a str> = json
            .get("EventPipeline")
            .and_then(|e| e.get("GlobalTags"))
            .and_then(Value::as_array)
            .map(|arr| arr.iter().filter_map(Value::as_str).collect())
            .unwrap_or_default();

        let mob_domains: HashSet<&'a str> = gs
            .and_then(|g| g.get("CompleteAddItemMobDomainNames"))
            .and_then(Value::as_array)
            .map(|arr| arr.iter().filter_map(Value::as_str).collect())
            .unwrap_or_default();

        let mut actors = HashSet::new();
        let mut bare_actors = HashSet::new();
        if let Some(lam) = json.get("LevelActorManager").and_then(Value::as_object) {
            actors.reserve(lam.len());
            bare_actors.reserve(lam.len());
            for k in lam.keys() {
                actors.insert(k.as_str());
                bare_actors.insert(bare_actor(k.as_str()));
            }
        }

        let mut quests = HashMap::new();
        if let Some(arr) = json
            .get("Narrative")
            .and_then(|n| n.get("NarrativeSavedQuests"))
            .and_then(Value::as_array)
        {
            quests.reserve(arr.len());
            for q in arr {
                if let Some(cls) = q.get("QuestClass").and_then(Value::as_str) {
                    quests.insert(cls.to_lowercase(), q);
                }
            }
        }

        let mut quest_times = HashMap::new();
        if let Some(arr) = json
            .get("Narrative")
            .and_then(|n| n.get("QuestGameTimes"))
            .and_then(Value::as_array)
        {
            quest_times.reserve(arr.len());
            for t in arr {
                if let (Some(cls), Some(gt)) = (
                    t.get("QuestClass").and_then(Value::as_str),
                    t.get("GameTime").and_then(Value::as_f64),
                ) {
                    quest_times.insert(cls.to_lowercase(), gt);
                }
            }
        }

        let tracked_quest = json
            .get("Narrative")
            .and_then(|n| n.get("TrackedQuestPath"))
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_lowercase();

        Self {
            cycle,
            bells,
            inv_keys,
            inv_root,
            exec_guids,
            mob_domains,
            actors,
            bare_actors,
            global_tags,
            quests,
            quest_times,
            tracked_quest,
            all_owned_items,
        }
    }

    pub fn inv_entry(&self, table: &'static str, id: &str) -> Option<(&'a str, &'a Value)> {
        let &actual_key = self.inv_keys.get(table)?.get(&id.to_lowercase())?;
        let val = self.inv_root?.get(table)?.as_object()?.get(actual_key)?;
        Some((actual_key, val))
    }

    pub fn entry_status(&self, entry: &MapEntry) -> &'static str {
        match entry.cat.as_str() {
            "bell" => {
                if entry
                    .id
                    .as_deref()
                    .is_some_and(|id| self.bells.contains(&id.to_lowercase()))
                {
                    "done"
                } else {
                    "missing"
                }
            }
            "weapon" | "accessory" | "flower" => {
                let Some(table) = table_of_arr(&entry.arr) else {
                    return "missing";
                };
                let Some(id) = entry.id.as_deref() else {
                    return "missing";
                };
                match self.inv_entry(table, id) {
                    None => "missing",
                    Some((_, row)) => {
                        let acq = row
                            .get("AcquiredCycle")
                            .and_then(Value::as_i64)
                            .unwrap_or(0);
                        if acq == self.cycle {
                            "done"
                        } else {
                            "oldcycle"
                        }
                    }
                }
            }
            "challenge" => {
                if entry
                    .guids
                    .iter()
                    .any(|g| self.exec_guids.contains(g.as_str()))
                {
                    "done"
                } else {
                    "missing"
                }
            }
            "key" => {
                if entry
                    .id
                    .as_deref()
                    .is_some_and(|id| self.inv_entry("InventoryInfos", id).is_some())
                {
                    return "done";
                }
                if entry
                    .mob
                    .as_deref()
                    .is_some_and(|m| self.mob_domains.contains(m))
                {
                    return "done";
                }
                if entry
                    .guids
                    .iter()
                    .any(|g| self.exec_guids.contains(g.as_str()))
                {
                    return "done";
                }
                "missing"
            }
            _ => {
                if entry.actor.as_deref().is_some_and(|a| {
                    self.actors.contains(a) || self.bare_actors.contains(bare_actor(a))
                }) {
                    return "done";
                }
                if entry
                    .mob
                    .as_deref()
                    .is_some_and(|m| self.mob_domains.contains(m))
                {
                    return "done";
                }
                if entry
                    .guids
                    .iter()
                    .any(|g| self.exec_guids.contains(g.as_str()))
                {
                    return "done";
                }
                "missing"
            }
        }
    }

    pub fn quest_record_by_path(&self, path: &str) -> Option<&'a Value> {
        let needle = format!("/{path}.").to_lowercase();
        self.quests
            .iter()
            .find(|(cls, _)| cls.contains(&needle))
            .map(|(_, v)| *v)
    }

    pub fn cond_met(&self, cond: &MissableCond) -> bool {
        let mut any_checks = Vec::new();
        if !cond.any_tag.is_empty() {
            any_checks.push(
                cond.any_tag
                    .iter()
                    .any(|t| self.global_tags.contains(t.as_str())),
            );
        }
        if !cond.any_item.is_empty() {
            any_checks.push(
                cond.any_item
                    .iter()
                    .any(|id| self.all_owned_items.contains(&id.to_lowercase())),
            );
        }
        if !cond.all_items.is_empty() {
            any_checks.push(
                cond.all_items
                    .iter()
                    .all(|id| self.all_owned_items.contains(&id.to_lowercase())),
            );
        }
        if let Some(path) = &cond.quest_done {
            let ok = self
                .quest_record_by_path(path)
                .and_then(|q| q.get("QuestCompletion"))
                .and_then(Value::as_str)
                .is_some_and(|c| enum_tail(c) == "QC_Succeded");
            any_checks.push(ok);
        }
        if let Some(path) = &cond.quest_started {
            let ok = self
                .quest_record_by_path(path)
                .and_then(|q| q.get("QuestCompletion"))
                .and_then(Value::as_str)
                .is_some_and(|c| enum_tail(c) == "QC_Started");
            any_checks.push(ok);
        }
        if !cond.any_quest_branch.is_empty() {
            let ok = cond.any_quest_branch.iter().any(|(path, branch_id)| {
                self.quest_record_by_path(path)
                    .and_then(|q| q.get("QuestBranches"))
                    .and_then(Value::as_array)
                    .is_some_and(|branches| {
                        branches.iter().any(|b| {
                            b.get("BranchID").and_then(Value::as_str) == Some(branch_id.as_str())
                                && b.get("BranchType")
                                    .and_then(Value::as_str)
                                    .is_some_and(|bt| enum_tail(bt) != "None")
                        })
                    })
            });
            any_checks.push(ok);
        }

        if !any_checks.is_empty() && !any_checks.iter().any(|&b| b) {
            return false;
        }
        if !cond.all_tags.is_empty()
            && !cond
                .all_tags
                .iter()
                .all(|t| self.global_tags.contains(t.as_str()))
        {
            return false;
        }
        if !cond.none_tags.is_empty()
            && cond
                .none_tags
                .iter()
                .any(|t| self.global_tags.contains(t.as_str()))
        {
            return false;
        }
        !any_checks.is_empty() || !cond.all_tags.is_empty()
    }
}
