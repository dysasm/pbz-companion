//! Map completion queries (`MapItemCompletion.js` / `DT_MapItemData`) and bulk completion mutations.

use super::{default_item_record, now_pbz_timestamp};
use crate::catalog::Catalog;
use crate::error::Result;
use crate::index::{SaveIndex, table_of_arr};
use crate::json_patch::PatchOp;
use crate::save::SaveSession;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

const EXTRA_CATS: &[&str] = &["key", "treasure"];
const DEDUPE_CATS: &[&str] = &["bell", "weapon", "accessory"];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RegionCompletionSummary {
    pub id: String,
    pub name: String,
    pub map_region_id: Option<String>,
    pub collected: usize,
    pub total: usize,
    pub percent: u32,
    pub totals: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompletionEntryView {
    pub key: String,
    pub cat: String,
    pub arr: String,
    pub region: String,
    pub sub_map: String,
    pub sub_map_name: String,
    pub item_id: Option<String>,
    pub name: String,
    pub description: Option<String>,
    pub how: Option<String>,
    pub petal: Option<String>,
    pub status: String,
    pub extra: bool,
    pub map_region: Option<String>,
    pub u: Option<f64>,
    pub v: Option<f64>,
    pub inside_map: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryProgress {
    pub id: String,
    pub name: String,
    pub extra: bool,
    pub collected: usize,
    pub total: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MapLayerView {
    pub id: String,
    pub path: String,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RegionMapMetaView {
    pub id: String,
    pub completion_region_id: String,
    pub name: String,
    pub width: u32,
    pub height: u32,
    pub layers: Vec<MapLayerView>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompletionWorldView {
    pub overall_percent: u32,
    pub overall_collected: usize,
    pub overall_total: usize,
    pub regions: Vec<RegionCompletionSummary>,
    pub map_regions: Vec<RegionMapMetaView>,
    pub categories: Vec<CategoryProgress>,
    pub entries: Vec<CompletionEntryView>,
}

pub(crate) fn compute_region_stats(
    cat: &Catalog,
    idx: &SaveIndex<'_>,
) -> (Vec<RegionCompletionSummary>, usize, usize) {
    let mut regions = Vec::with_capacity(cat.gamedata.regions.len());
    let mut overall_cur = 0usize;
    let mut overall_tot = 0usize;

    for reg in &cat.gamedata.regions {
        let mut seen = HashSet::new();
        let mut cur = 0usize;
        let mut tot = 0usize;
        for entry in &cat.gamedata.entries {
            if entry.region != reg.id || EXTRA_CATS.contains(&entry.cat.as_str()) {
                continue;
            }
            if DEDUPE_CATS.contains(&entry.cat.as_str()) {
                let dkey = format!("{}:{}", entry.cat, entry.id.as_deref().unwrap_or(""));
                if !seen.insert(dkey) {
                    continue;
                }
            }
            let done = idx.entry_status(entry) == "done";
            tot += 1;
            if done {
                cur += 1;
            }
            if reg.totals && !entry.no_total {
                overall_tot += 1;
                if done {
                    overall_cur += 1;
                }
            }
        }
        let pct = (cur * 100).checked_div(tot).unwrap_or(0) as u32;
        regions.push(RegionCompletionSummary {
            id: reg.id.clone(),
            name: reg.name.clone(),
            map_region_id: cat.map_region_for_completion_region(&reg.id),
            collected: cur,
            total: tot,
            percent: pct,
            totals: reg.totals,
        });
    }

    (regions, overall_cur, overall_tot)
}

pub(crate) fn build_completion_world_with_index(
    cat: &Catalog,
    idx: &SaveIndex<'_>,
) -> CompletionWorldView {
    let (regions, overall_collected, overall_total) = compute_region_stats(cat, idx);
    let overall_percent = (overall_collected * 100)
        .checked_div(overall_total)
        .unwrap_or(0) as u32;

    let mut cat_totals: HashMap<&str, (usize, usize)> = HashMap::new();
    let mut entries = Vec::with_capacity(cat.gamedata.entries.len());

    for entry in &cat.gamedata.entries {
        let status = idx.entry_status(entry);
        let extra = EXTRA_CATS.contains(&entry.cat.as_str());
        let counter = cat_totals.entry(entry.cat.as_str()).or_insert((0, 0));
        counter.1 += 1;
        if status == "done" {
            counter.0 += 1;
        }
        let pos = cat.positions.get(&entry.k);
        entries.push(CompletionEntryView {
            key: entry.k.clone(),
            cat: entry.cat.clone(),
            arr: entry.arr.clone(),
            region: entry.region.clone(),
            sub_map: entry.sub.clone(),
            sub_map_name: cat
                .gamedata
                .sub_maps
                .get(&entry.sub)
                .cloned()
                .unwrap_or_else(|| entry.sub.clone()),
            item_id: entry.id.clone(),
            name: entry.name.clone(),
            description: entry.desc.clone(),
            how: entry.how.clone(),
            petal: entry.petal.clone(),
            status: status.to_string(),
            extra,
            map_region: pos.map(|p| p.region.clone()),
            u: pos.map(|p| p.u),
            v: pos.map(|p| p.v),
            inside_map: pos.is_some_and(|p| p.inside),
        });
    }

    let categories = cat
        .gamedata
        .categories
        .iter()
        .map(|c| {
            let (collected, total) = cat_totals.get(c.id.as_str()).copied().unwrap_or((0, 0));
            CategoryProgress {
                id: c.id.clone(),
                name: c.name.clone(),
                extra: c.extra,
                collected,
                total,
            }
        })
        .collect();

    let mut map_regions = Vec::new();
    for reg in &cat.gamedata.regions {
        if let Some(gm_id) = cat.map_region_for_completion_region(&reg.id)
            && let Some(meta) = cat.map_regions.get(&gm_id)
        {
            let layers = if meta.layers.is_empty() {
                vec![MapLayerView {
                    id: "default".into(),
                    path: meta.path.clone(),
                    label: "Normal".into(),
                }]
            } else {
                meta.layers
                    .iter()
                    .map(|l| MapLayerView {
                        id: l.id.clone(),
                        path: l.path.clone(),
                        label: if l.id == "winter" {
                            "Snowy".into()
                        } else {
                            "Normal".into()
                        },
                    })
                    .collect()
            };
            map_regions.push(RegionMapMetaView {
                id: gm_id,
                completion_region_id: reg.id.clone(),
                name: reg.name.clone(),
                width: meta.width,
                height: meta.height,
                layers,
            });
        }
    }

    CompletionWorldView {
        overall_percent,
        overall_collected,
        overall_total,
        regions,
        map_regions,
        categories,
        entries,
    }
}

pub fn get_completion_world(session: &SaveSession, cat: &Catalog) -> Result<CompletionWorldView> {
    let json = session.active_json()?;
    let idx = SaveIndex::build(json);
    Ok(build_completion_world_with_index(cat, &idx))
}

pub fn mark_completion_entries(
    session: &mut SaveSession,
    cat: &Catalog,
    keys: &[String],
) -> Result<usize> {
    let (ops, count) = {
        let json = session.active_json()?;
        let idx = SaveIndex::build(json);
        let ts = now_pbz_timestamp();
        let mut ops = Vec::new();
        let mut seen_keys = HashSet::new();
        let mut added_bells = idx.bells.clone();
        let mut added_tags: HashSet<String> =
            idx.global_tags.iter().map(|s| (*s).to_string()).collect();
        let mut added_mobs: HashSet<String> =
            idx.mob_domains.iter().map(|s| (*s).to_string()).collect();
        let mut added_actors: HashSet<String> =
            idx.actors.iter().map(|s| (*s).to_string()).collect();
        let mut added_guids: HashSet<String> =
            idx.exec_guids.iter().map(|s| (*s).to_string()).collect();
        let mut added_items: HashSet<(String, String)> = HashSet::new();
        let mut count = 0usize;

        for key in keys {
            if !seen_keys.insert(key.as_str()) {
                continue;
            }
            let Some(entry) = cat.entry(key) else {
                continue;
            };
            let status = idx.entry_status(entry);
            if status == "done" {
                continue;
            }
            let before = ops.len();
            match entry.cat.as_str() {
                "bell" => {
                    if let Some(id) = &entry.id
                        && added_bells.insert(id.to_lowercase())
                    {
                        ops.push(PatchOp::Push {
                            path: vec!["BellManager".into(), "ActivateBellIDs".into()],
                            val_json: serde_json::to_string(id)?,
                        });
                    }
                }
                "weapon" | "accessory" | "flower" => {
                    if let (Some(table), Some(id)) = (table_of_arr(&entry.arr), entry.id.as_deref())
                        && added_items.insert((table.to_string(), id.to_lowercase()))
                    {
                        if status == "oldcycle"
                            && let Some((existing_key, _)) = idx.inv_entry(table, id)
                        {
                            ops.push(PatchOp::Set {
                                path: vec![
                                    "Inventory".into(),
                                    table.into(),
                                    existing_key.to_string(),
                                ],
                                key: "AcquiredCycle".into(),
                                val_json: idx.cycle.to_string(),
                            });
                        } else {
                            let rec = default_item_record(table, &ts, idx.cycle);
                            ops.push(PatchOp::Set {
                                path: vec!["Inventory".into(), table.into()],
                                key: id.to_string(),
                                val_json: serde_json::to_string(&rec)?,
                            });
                        }
                    }
                }
                "key" => {
                    if let Some(id) = entry.id.as_deref() {
                        if idx.inv_entry("InventoryInfos", id).is_none()
                            && added_items.insert(("InventoryInfos".into(), id.to_lowercase()))
                        {
                            let rec = default_item_record("InventoryInfos", &ts, idx.cycle);
                            ops.push(PatchOp::Set {
                                path: vec!["Inventory".into(), "InventoryInfos".into()],
                                key: id.to_string(),
                                val_json: serde_json::to_string(&rec)?,
                            });
                        }
                    } else if let Some(mob) = &entry.mob {
                        if added_mobs.insert(mob.clone()) {
                            ops.push(PatchOp::Push {
                                path: vec![
                                    "PBZGameSystem".into(),
                                    "CompleteAddItemMobDomainNames".into(),
                                ],
                                val_json: serde_json::to_string(mob)?,
                            });
                        }
                    } else if let Some(guid) = entry.guids.first()
                        && added_guids.insert(guid.clone())
                    {
                        ops.push(PatchOp::Set {
                            path: vec!["EventPipeline".into(), "ExecuteNodeGuid".into()],
                            key: guid.clone(),
                            val_json: "true".into(),
                        });
                    }
                }
                "challenge" => {
                    if let Some(guid) = entry.guids.first()
                        && added_guids.insert(guid.clone())
                    {
                        ops.push(PatchOp::Set {
                            path: vec!["EventPipeline".into(), "ExecuteNodeGuid".into()],
                            key: guid.clone(),
                            val_json: "true".into(),
                        });
                        // Human-Faced Banyan challenges also track `rszx.榕树之心.完成挑战N` tags.
                        if entry.arr == "RongShu"
                            && let Some(num) = entry
                                .flow
                                .as_deref()
                                .and_then(|f| f.rsplit('_').next())
                                .filter(|n| !n.is_empty() && n.chars().all(|c| c.is_ascii_digit()))
                        {
                            let tag = format!("rszx.榕树之心.完成挑战{num}");
                            if added_tags.insert(tag.clone()) {
                                ops.push(PatchOp::Push {
                                    path: vec!["EventPipeline".into(), "GlobalTags".into()],
                                    val_json: serde_json::to_string(&tag)?,
                                });
                            }
                        }
                    }
                }
                _ => {
                    if let Some(mob) = &entry.mob {
                        if added_mobs.insert(mob.clone()) {
                            ops.push(PatchOp::Push {
                                path: vec![
                                    "PBZGameSystem".into(),
                                    "CompleteAddItemMobDomainNames".into(),
                                ],
                                val_json: serde_json::to_string(mob)?,
                            });
                        }
                    } else if let Some(actor) = &entry.actor {
                        if added_actors.insert(actor.clone()) {
                            ops.push(PatchOp::Set {
                                path: vec!["LevelActorManager".into()],
                                key: actor.clone(),
                                val_json: r#"{"SwitchState":true}"#.into(),
                            });
                        }
                    } else if let Some(guid) = entry.guids.first()
                        && added_guids.insert(guid.clone())
                    {
                        ops.push(PatchOp::Set {
                            path: vec!["EventPipeline".into(), "ExecuteNodeGuid".into()],
                            key: guid.clone(),
                            val_json: "true".into(),
                        });
                    }
                }
            }
            if ops.len() > before {
                count += 1;
            }
        }
        (ops, count)
    };

    session.apply_to_active(ops)?;
    Ok(count)
}
