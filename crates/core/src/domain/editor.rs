//! Save editor queries and single-undo / batch mutations for weapons, Phantom Edges,
//! accessories, medicine, inventory, player resources, game options, and raw JSON/tags.

use super::{default_item_record, now_pbz_timestamp};
use crate::catalog::Catalog;
use crate::error::{Error, Result};
use crate::index::SaveIndex;
use crate::json_patch::PatchOp;
use crate::save::SaveSession;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::HashSet;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeaponEntryView {
    pub id: String,
    pub name: String,
    pub name_zh: String,
    pub description: String,
    pub kind: String, // "weapon" | "phantom"
    pub owned: bool,
    pub equipped: bool,
    pub level: i64,
    pub snap_soul: bool,
    pub acquired_cycle: i64,
    pub save_key: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GearEntryView {
    pub id: String,
    pub name: String,
    pub name_zh: String,
    pub description: String,
    pub kind: String, // "accessory" | "medicine"
    pub owned: bool,
    pub equipped: bool,
    pub level: i64,
    pub current_charges: i64,
    pub max_charges: i64,
    pub acquired_cycle: i64,
    pub save_key: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InventoryEntryView {
    pub id: String,
    pub name: String,
    pub name_zh: String,
    pub subcategory: String,
    pub description: String,
    pub owned: bool,
    pub amount: i64,
    pub max_amount: i64,
    pub acquired_cycle: i64,
    pub save_key: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RawSectionSummary {
    pub key: String,
    pub kind: String,
    pub len: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RawOverviewView {
    pub sections: Vec<RawSectionSummary>,
    pub global_tags: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeaponBatchUpdate {
    pub id: String,
    pub kind: String,
    pub level: i64,
    pub snap_soul: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GearBatchUpdate {
    pub id: String,
    pub kind: String,
    pub level: i64,
    pub max_charges: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InventoryBatchUpdate {
    pub id: String,
    pub amount: i64,
}

pub fn get_weapons(session: &SaveSession, cat: &Catalog) -> Result<Vec<WeaponEntryView>> {
    let json = session.active_json()?;
    let idx = SaveIndex::build(json);
    let inv = json.get("Inventory");

    let eq_main: HashSet<String> = inv
        .and_then(|i| i.get("MainWeapons"))
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .filter_map(Value::as_str)
                .map(str::to_lowercase)
                .collect()
        })
        .unwrap_or_default();
    let eq_shachi: HashSet<String> = inv
        .and_then(|i| i.get("ShaqiWeapons"))
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .filter_map(Value::as_str)
                .map(str::to_lowercase)
                .collect()
        })
        .unwrap_or_default();

    let mut out = Vec::new();
    let mut seen: HashSet<(String, String)> = HashSet::new();

    for item in &cat.items {
        if item.category != "weapon" && item.category != "phantom" {
            continue;
        }
        let lower = item.id.to_lowercase();
        if !seen.insert((item.category.clone(), lower.clone())) {
            continue;
        }
        let table = if item.category == "weapon" {
            "MainWeaponInfos"
        } else {
            "ShaChiWeaponInfo"
        };
        let entry = idx.inv_entry(table, &item.id);
        let owned = entry.is_some();
        let save_key = entry
            .map(|(k, _)| k.to_string())
            .unwrap_or_else(|| item.id.clone());
        let level = entry
            .and_then(|(_, v)| {
                v.get(if item.category == "weapon" {
                    "WeaponLevel"
                } else {
                    "ShaChiWeaponLevel"
                })
            })
            .and_then(Value::as_i64)
            .unwrap_or(0);
        let snap_soul = entry
            .and_then(|(_, v)| v.get("AlreadySnapSoul"))
            .is_some_and(|v| v.as_bool().unwrap_or(false) || v.as_i64().unwrap_or(0) > 0);
        let acquired_cycle = entry
            .and_then(|(_, v)| v.get("AcquiredCycle"))
            .and_then(Value::as_i64)
            .unwrap_or(0);
        let equipped = if item.category == "weapon" {
            eq_main.contains(&lower)
        } else {
            eq_shachi.contains(&lower)
        };

        out.push(WeaponEntryView {
            id: item.id.clone(),
            name: cat.item_display_name(&item.id),
            name_zh: item.name.clone(),
            description: if item.description_en.is_empty() {
                item.description.clone()
            } else {
                item.description_en.clone()
            },
            kind: item.category.clone(),
            owned,
            equipped,
            level,
            snap_soul,
            acquired_cycle,
            save_key,
        });
    }

    // Include save-only MainWeaponInfos / ShaChiWeaponInfo entries not present in the catalog.
    for (table, kind, level_field, eq_set) in [
        ("MainWeaponInfos", "weapon", "WeaponLevel", &eq_main),
        (
            "ShaChiWeaponInfo",
            "phantom",
            "ShaChiWeaponLevel",
            &eq_shachi,
        ),
    ] {
        if let Some(map) = idx
            .inv_root
            .and_then(|i| i.get(table))
            .and_then(Value::as_object)
        {
            for (k, v) in map {
                let lower = k.to_lowercase();
                if seen.insert((kind.to_string(), lower.clone())) {
                    out.push(WeaponEntryView {
                        id: k.clone(),
                        name: k.clone(),
                        name_zh: String::new(),
                        description: String::new(),
                        kind: kind.to_string(),
                        owned: true,
                        equipped: eq_set.contains(&lower),
                        level: v.get(level_field).and_then(Value::as_i64).unwrap_or(0),
                        snap_soul: v.get("AlreadySnapSoul").is_some_and(|s| {
                            s.as_bool().unwrap_or(false) || s.as_i64().unwrap_or(0) > 0
                        }),
                        acquired_cycle: v.get("AcquiredCycle").and_then(Value::as_i64).unwrap_or(0),
                        save_key: k.clone(),
                    });
                }
            }
        }
    }

    out.sort_by(|a, b| {
        b.owned
            .cmp(&a.owned)
            .then_with(|| b.equipped.cmp(&a.equipped))
            .then_with(|| a.name.cmp(&b.name))
    });
    Ok(out)
}

pub fn get_gear(session: &SaveSession, cat: &Catalog) -> Result<Vec<GearEntryView>> {
    let json = session.active_json()?;
    let idx = SaveIndex::build(json);
    let inv = json.get("Inventory");

    let eq_acc: HashSet<String> = inv
        .and_then(|i| i.get("AccessoryIDs"))
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .filter_map(Value::as_str)
                .map(str::to_lowercase)
                .collect()
        })
        .unwrap_or_default();
    let top_med = inv
        .and_then(|i| i.get("TopMedicine"))
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_lowercase();
    let bot_med = inv
        .and_then(|i| i.get("BottomMedicine"))
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_lowercase();

    let mut out = Vec::new();
    let mut seen: HashSet<(String, String)> = HashSet::new();

    for item in &cat.items {
        if item.category != "accessory" && item.category != "medicine" {
            continue;
        }
        let lower = item.id.to_lowercase();
        if !seen.insert((item.category.clone(), lower.clone())) {
            continue;
        }
        let table = if item.category == "accessory" {
            "AccessoryInfos"
        } else {
            "MedicineInfos"
        };
        let entry = idx.inv_entry(table, &item.id);
        let owned = entry.is_some();
        let save_key = entry
            .map(|(k, _)| k.to_string())
            .unwrap_or_else(|| item.id.clone());
        let level = entry
            .and_then(|(_, v)| v.get("CurrentLevel"))
            .and_then(Value::as_i64)
            .unwrap_or(0);
        let current_charges = entry
            .and_then(|(_, v)| v.get("CurrentTime"))
            .and_then(Value::as_i64)
            .unwrap_or(0);
        let max_charges = entry
            .and_then(|(_, v)| v.get("MaxTime"))
            .and_then(Value::as_i64)
            .unwrap_or(0);
        let acquired_cycle = entry
            .and_then(|(_, v)| v.get("AcquiredCycle"))
            .and_then(Value::as_i64)
            .unwrap_or(0);
        let equipped = if item.category == "accessory" {
            eq_acc.contains(&lower)
        } else {
            lower == top_med || lower == bot_med
        };

        out.push(GearEntryView {
            id: item.id.clone(),
            name: cat.item_display_name(&item.id),
            name_zh: item.name.clone(),
            description: if item.description_en.is_empty() {
                item.description.clone()
            } else {
                item.description_en.clone()
            },
            kind: item.category.clone(),
            owned,
            equipped,
            level,
            current_charges,
            max_charges,
            acquired_cycle,
            save_key,
        });
    }

    // Include save-only AccessoryInfos / MedicineInfos entries not present in the catalog.
    for (table, kind) in [
        ("AccessoryInfos", "accessory"),
        ("MedicineInfos", "medicine"),
    ] {
        if let Some(map) = idx
            .inv_root
            .and_then(|i| i.get(table))
            .and_then(Value::as_object)
        {
            for (k, v) in map {
                let lower = k.to_lowercase();
                if seen.insert((kind.to_string(), lower.clone())) {
                    let equipped = if kind == "accessory" {
                        eq_acc.contains(&lower)
                    } else {
                        lower == top_med || lower == bot_med
                    };
                    out.push(GearEntryView {
                        id: k.clone(),
                        name: k.clone(),
                        name_zh: String::new(),
                        description: String::new(),
                        kind: kind.to_string(),
                        owned: true,
                        equipped,
                        level: v.get("CurrentLevel").and_then(Value::as_i64).unwrap_or(0),
                        current_charges: v.get("CurrentTime").and_then(Value::as_i64).unwrap_or(0),
                        max_charges: v.get("MaxTime").and_then(Value::as_i64).unwrap_or(0),
                        acquired_cycle: v.get("AcquiredCycle").and_then(Value::as_i64).unwrap_or(0),
                        save_key: k.clone(),
                    });
                }
            }
        }
    }

    out.sort_by(|a, b| {
        b.owned
            .cmp(&a.owned)
            .then_with(|| b.equipped.cmp(&a.equipped))
            .then_with(|| a.name.cmp(&b.name))
    });
    Ok(out)
}

pub fn get_inventory(session: &SaveSession, cat: &Catalog) -> Result<Vec<InventoryEntryView>> {
    let json = session.active_json()?;
    let idx = SaveIndex::build(json);

    let mut out = Vec::new();
    let mut seen = HashSet::new();

    for item in &cat.items {
        if item.category != "goods" {
            continue;
        }
        let lower = item.id.to_lowercase();
        if !seen.insert(lower) {
            continue;
        }
        let entry = idx.inv_entry("InventoryInfos", &item.id);
        let owned = entry.is_some();
        let save_key = entry
            .map(|(k, _)| k.to_string())
            .unwrap_or_else(|| item.id.clone());
        let amount = entry
            .and_then(|(_, v)| v.get("CurrentAmount"))
            .and_then(Value::as_i64)
            .unwrap_or(0);
        let max_amount = entry
            .and_then(|(_, v)| v.get("MaxAmount"))
            .and_then(Value::as_i64)
            .unwrap_or(1);
        let acquired_cycle = entry
            .and_then(|(_, v)| v.get("AcquiredCycle"))
            .and_then(Value::as_i64)
            .unwrap_or(0);

        out.push(InventoryEntryView {
            id: item.id.clone(),
            name: cat.item_display_name(&item.id),
            name_zh: item.name.clone(),
            subcategory: item.subcategory.clone(),
            description: if item.description_en.is_empty() {
                item.description.clone()
            } else {
                item.description_en.clone()
            },
            owned,
            amount,
            max_amount,
            acquired_cycle,
            save_key,
        });
    }

    if let Some(inv_map) = idx
        .inv_root
        .and_then(|i| i.get("InventoryInfos"))
        .and_then(Value::as_object)
    {
        for (k, v) in inv_map {
            let lower = k.to_lowercase();
            if seen.insert(lower) {
                out.push(InventoryEntryView {
                    id: k.clone(),
                    name: k.clone(),
                    name_zh: String::new(),
                    subcategory: "Save-only".into(),
                    description: String::new(),
                    owned: true,
                    amount: v.get("CurrentAmount").and_then(Value::as_i64).unwrap_or(1),
                    max_amount: v.get("MaxAmount").and_then(Value::as_i64).unwrap_or(1),
                    acquired_cycle: v.get("AcquiredCycle").and_then(Value::as_i64).unwrap_or(0),
                    save_key: k.clone(),
                });
            }
        }
    }

    out.sort_by(|a, b| b.owned.cmp(&a.owned).then_with(|| a.name.cmp(&b.name)));
    Ok(out)
}

pub fn get_raw_overview(session: &SaveSession) -> Result<RawOverviewView> {
    let json = session.active_json()?;
    let obj = json
        .as_object()
        .ok_or_else(|| Error::InvalidFormat("Save slot root is not a JSON object".into()))?;
    let mut sections: Vec<RawSectionSummary> = obj
        .iter()
        .map(|(k, v)| {
            let (kind, len) = match v {
                Value::Object(m) => ("object", m.len()),
                Value::Array(a) => ("array", a.len()),
                Value::String(s) => ("string", s.len()),
                Value::Number(_) => ("number", 1),
                Value::Bool(_) => ("bool", 1),
                Value::Null => ("null", 0),
            };
            RawSectionSummary {
                key: k.clone(),
                kind: kind.to_string(),
                len,
            }
        })
        .collect();
    sections.sort_by(|a, b| a.key.cmp(&b.key));

    let mut global_tags: Vec<String> = json
        .get("EventPipeline")
        .and_then(|e| e.get("GlobalTags"))
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(Value::as_str)
                .map(String::from)
                .collect()
        })
        .unwrap_or_default();
    global_tags.sort();

    Ok(RawOverviewView {
        sections,
        global_tags,
    })
}

pub fn get_raw_section(session: &SaveSession, section: &str) -> Result<String> {
    let json = session.active_json()?;
    let val = json
        .get(section)
        .ok_or_else(|| Error::NotFound(format!("Section not found: {section}")))?;
    Ok(serde_json::to_string_pretty(val)?)
}

/* ==================== MUTATIONS ==================== */

pub fn set_player_resource(session: &mut SaveSession, field: &str, value: i64) -> Result<()> {
    let max_val = match field {
        "Dust" | "SpiritShadow" => 999_999_999,
        "RemainingDays" => 999,
        "UltimateCharge" | "UltimateChargeCount" => 100,
        _ => {
            return Err(Error::Validation(format!(
                "Unsupported player field: {field}"
            )));
        }
    };
    if value < 0 || value > max_val {
        return Err(Error::Validation(format!(
            "{field} must be between 0 and {max_val}"
        )));
    }
    session.apply_to_active(vec![PatchOp::Set {
        path: vec!["Player".into()],
        key: field.to_string(),
        val_json: value.to_string(),
    }])
}

pub fn set_game_option(session: &mut SaveSession, field: &str, value: Value) -> Result<()> {
    match field {
        "DifficultModeByte" => {
            let v = value
                .as_i64()
                .ok_or_else(|| Error::Validation("Difficulty must be an integer".into()))?;
            if !(0..=4).contains(&v) {
                return Err(Error::Validation(
                    "Difficulty must be between 0 and 4".into(),
                ));
            }
        }
        "bCanSelectNightMare" => {
            if !value.is_boolean() {
                return Err(Error::Validation(
                    "bCanSelectNightMare must be a boolean".into(),
                ));
            }
        }
        _ => {
            return Err(Error::Validation(format!(
                "Unsupported game option: {field}"
            )));
        }
    }
    session.apply_to_active(vec![PatchOp::Set {
        path: vec!["PBZGameSystem".into()],
        key: field.to_string(),
        val_json: serde_json::to_string(&value)?,
    }])
}

fn weapon_patch_ops(
    idx: &SaveIndex<'_>,
    ts: &str,
    id: &str,
    kind: &str,
    level: i64,
    snap_soul: bool,
    ops: &mut Vec<PatchOp>,
) -> Result<()> {
    if !(0..=100).contains(&level) {
        return Err(Error::Validation(
            "Weapon level must be between 0 and 100".into(),
        ));
    }
    let table = match kind {
        "weapon" => "MainWeaponInfos",
        "phantom" => "ShaChiWeaponInfo",
        _ => return Err(Error::Validation(format!("Invalid weapon kind: {kind}"))),
    };

    if let Some((save_key, _)) = idx.inv_entry(table, id) {
        let level_field = if kind == "weapon" {
            "WeaponLevel"
        } else {
            "ShaChiWeaponLevel"
        };
        let snap_val = if kind == "weapon" {
            if snap_soul { "1" } else { "0" }
        } else if snap_soul {
            "true"
        } else {
            "false"
        };
        ops.push(PatchOp::Set {
            path: vec!["Inventory".into(), table.into(), save_key.to_string()],
            key: level_field.into(),
            val_json: level.to_string(),
        });
        ops.push(PatchOp::Set {
            path: vec!["Inventory".into(), table.into(), save_key.to_string()],
            key: "AlreadySnapSoul".into(),
            val_json: snap_val.into(),
        });
    } else {
        let mut rec = default_item_record(table, ts, idx.cycle);
        if let Some(obj) = rec.as_object_mut() {
            if kind == "weapon" {
                obj.insert("WeaponLevel".into(), json!(level));
                obj.insert(
                    "AlreadySnapSoul".into(),
                    json!(if snap_soul { 1 } else { 0 }),
                );
            } else {
                obj.insert("ShaChiWeaponLevel".into(), json!(level));
                obj.insert("AlreadySnapSoul".into(), json!(snap_soul));
            }
        }
        ops.push(PatchOp::Set {
            path: vec!["Inventory".into(), table.into()],
            key: id.to_string(),
            val_json: serde_json::to_string(&rec)?,
        });
    }
    Ok(())
}

pub fn update_weapon(
    session: &mut SaveSession,
    id: &str,
    kind: &str,
    level: i64,
    snap_soul: bool,
) -> Result<()> {
    let ops = {
        let json = session.active_json()?;
        let idx = SaveIndex::build(json);
        let ts = now_pbz_timestamp();
        let mut ops = Vec::with_capacity(2);
        weapon_patch_ops(&idx, &ts, id, kind, level, snap_soul, &mut ops)?;
        ops
    };
    session.apply_to_active(ops)
}

pub fn update_weapons_batch(
    session: &mut SaveSession,
    updates: &[WeaponBatchUpdate],
) -> Result<usize> {
    if updates.is_empty() {
        return Ok(0);
    }
    let ops = {
        let json = session.active_json()?;
        let idx = SaveIndex::build(json);
        let ts = now_pbz_timestamp();
        let mut ops = Vec::with_capacity(updates.len() * 2);
        for u in updates {
            weapon_patch_ops(&idx, &ts, &u.id, &u.kind, u.level, u.snap_soul, &mut ops)?;
        }
        ops
    };
    session.apply_to_active(ops)?;
    Ok(updates.len())
}

fn gear_patch_ops(
    idx: &SaveIndex<'_>,
    ts: &str,
    id: &str,
    kind: &str,
    level: i64,
    max_charges: Option<i64>,
    ops: &mut Vec<PatchOp>,
) -> Result<()> {
    if !(0..=100).contains(&level) {
        return Err(Error::Validation("Level must be between 0 and 100".into()));
    }
    let table = match kind {
        "accessory" => "AccessoryInfos",
        "medicine" => "MedicineInfos",
        _ => return Err(Error::Validation(format!("Invalid gear kind: {kind}"))),
    };
    if kind == "medicine"
        && let Some(mc) = max_charges
        && !(0..=99).contains(&mc)
    {
        return Err(Error::Validation(
            "Max charges must be between 0 and 99".into(),
        ));
    }

    if let Some((save_key, _)) = idx.inv_entry(table, id) {
        ops.push(PatchOp::Set {
            path: vec!["Inventory".into(), table.into(), save_key.to_string()],
            key: "CurrentLevel".into(),
            val_json: level.to_string(),
        });
        if kind == "medicine"
            && let Some(mc) = max_charges
        {
            ops.push(PatchOp::Set {
                path: vec!["Inventory".into(), table.into(), save_key.to_string()],
                key: "MaxTime".into(),
                val_json: mc.to_string(),
            });
        }
    } else {
        let mut rec = default_item_record(table, ts, idx.cycle);
        if let Some(obj) = rec.as_object_mut() {
            obj.insert("CurrentLevel".into(), json!(level));
            if kind == "medicine"
                && let Some(mc) = max_charges
            {
                obj.insert("MaxTime".into(), json!(mc));
            }
        }
        ops.push(PatchOp::Set {
            path: vec!["Inventory".into(), table.into()],
            key: id.to_string(),
            val_json: serde_json::to_string(&rec)?,
        });
    }
    Ok(())
}

pub fn update_gear(
    session: &mut SaveSession,
    id: &str,
    kind: &str,
    level: i64,
    max_charges: Option<i64>,
) -> Result<()> {
    let ops = {
        let json = session.active_json()?;
        let idx = SaveIndex::build(json);
        let ts = now_pbz_timestamp();
        let mut ops = Vec::with_capacity(2);
        gear_patch_ops(&idx, &ts, id, kind, level, max_charges, &mut ops)?;
        ops
    };
    session.apply_to_active(ops)
}

pub fn update_gear_batch(session: &mut SaveSession, updates: &[GearBatchUpdate]) -> Result<usize> {
    if updates.is_empty() {
        return Ok(0);
    }
    let ops = {
        let json = session.active_json()?;
        let idx = SaveIndex::build(json);
        let ts = now_pbz_timestamp();
        let mut ops = Vec::with_capacity(updates.len() * 2);
        for u in updates {
            gear_patch_ops(&idx, &ts, &u.id, &u.kind, u.level, u.max_charges, &mut ops)?;
        }
        ops
    };
    session.apply_to_active(ops)?;
    Ok(updates.len())
}

fn inventory_patch_ops(
    idx: &SaveIndex<'_>,
    ts: &str,
    id: &str,
    amount: i64,
    ops: &mut Vec<PatchOp>,
) -> Result<()> {
    if !(0..=99_999).contains(&amount) {
        return Err(Error::Validation(
            "Amount must be between 0 and 99,999".into(),
        ));
    }
    if let Some((save_key, row)) = idx.inv_entry("InventoryInfos", id) {
        if amount == 0 {
            ops.push(PatchOp::RemoveKey {
                path: vec!["Inventory".into(), "InventoryInfos".into()],
                key: save_key.to_string(),
            });
        } else {
            let cur_max = row.get("MaxAmount").and_then(Value::as_i64).unwrap_or(1);
            ops.push(PatchOp::Set {
                path: vec![
                    "Inventory".into(),
                    "InventoryInfos".into(),
                    save_key.to_string(),
                ],
                key: "CurrentAmount".into(),
                val_json: amount.to_string(),
            });
            if amount > cur_max {
                ops.push(PatchOp::Set {
                    path: vec![
                        "Inventory".into(),
                        "InventoryInfos".into(),
                        save_key.to_string(),
                    ],
                    key: "MaxAmount".into(),
                    val_json: amount.to_string(),
                });
            }
        }
    } else if amount > 0 {
        let mut rec = default_item_record("InventoryInfos", ts, idx.cycle);
        if let Some(obj) = rec.as_object_mut() {
            obj.insert("CurrentAmount".into(), json!(amount));
            obj.insert("MaxAmount".into(), json!(amount.max(1)));
        }
        ops.push(PatchOp::Set {
            path: vec!["Inventory".into(), "InventoryInfos".into()],
            key: id.to_string(),
            val_json: serde_json::to_string(&rec)?,
        });
    }
    Ok(())
}

pub fn set_inventory_amount(session: &mut SaveSession, id: &str, amount: i64) -> Result<()> {
    let ops = {
        let json = session.active_json()?;
        let idx = SaveIndex::build(json);
        let ts = now_pbz_timestamp();
        let mut ops = Vec::with_capacity(2);
        inventory_patch_ops(&idx, &ts, id, amount, &mut ops)?;
        ops
    };
    session.apply_to_active(ops)
}

pub fn set_inventory_batch(
    session: &mut SaveSession,
    updates: &[InventoryBatchUpdate],
) -> Result<usize> {
    if updates.is_empty() {
        return Ok(0);
    }
    let ops = {
        let json = session.active_json()?;
        let idx = SaveIndex::build(json);
        let ts = now_pbz_timestamp();
        let mut ops = Vec::with_capacity(updates.len() * 2);
        for u in updates {
            inventory_patch_ops(&idx, &ts, &u.id, u.amount, &mut ops)?;
        }
        ops
    };
    session.apply_to_active(ops)?;
    Ok(updates.len())
}

pub fn add_global_tag(session: &mut SaveSession, tag: &str) -> Result<()> {
    let trimmed = tag.trim();
    if trimmed.is_empty() {
        return Err(Error::Validation("Tag cannot be empty".into()));
    }
    let already_present = {
        let json = session.active_json()?;
        let idx = SaveIndex::build(json);
        idx.global_tags.contains(trimmed)
    };
    if already_present {
        return Ok(());
    }
    session.apply_to_active(vec![PatchOp::Push {
        path: vec!["EventPipeline".into(), "GlobalTags".into()],
        val_json: serde_json::to_string(trimmed)?,
    }])
}

pub fn remove_global_tag(session: &mut SaveSession, tag: &str) -> Result<()> {
    session.apply_to_active(vec![PatchOp::RemoveArrayString {
        path: vec!["EventPipeline".into(), "GlobalTags".into()],
        value: tag.to_string(),
    }])
}
