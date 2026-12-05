//! Story Chronicle queries and mutations: verified endings, world milestones,
//! points of no return, missables, and quest log.

use super::{default_item_record, now_pbz_timestamp};
use crate::catalog::{Catalog, PointOfNoReturn};
use crate::error::{Error, Result};
use crate::index::{SaveIndex, enum_tail};
use crate::json_patch::PatchOp;
use crate::save::SaveSession;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{HashMap, HashSet};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EndingConditionView {
    pub id: String,
    pub name: String,
    pub tag: String,
    pub met: bool,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorldMilestoneView {
    pub id: String,
    pub name: String,
    pub tag: String,
    pub reached: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EndingStatusView {
    pub achieved_ending: Option<String>,
    pub achieved_ending_kind: Option<String>,
    pub projected_ending: String,
    pub projected_ending_kind: String,
    pub settled: bool,
    pub conditions: Vec<EndingConditionView>,
    pub milestones: Vec<WorldMilestoneView>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MissableRewardView {
    pub id: String,
    pub name: String,
    pub owned: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MissableItemView {
    pub id: String,
    pub name: String,
    pub region: String,
    pub before: String,
    pub how: String,
    pub ponr: String,
    pub status: String,
    pub status_note: Option<String>,
    pub rewards: Vec<MissableRewardView>,
    pub progress_current: Option<usize>,
    pub progress_total: Option<usize>,
    pub progress_label: Option<String>,
    pub can_fix: bool,
    pub fix_text: Option<String>,
    pub no_fix_note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PonrView {
    pub id: String,
    pub name: String,
    pub region: String,
    pub tag: String,
    pub minor: bool,
    pub note: String,
    pub chapter: Option<String>,
    pub chapter_next: Option<String>,
    pub passed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MissablesView {
    pub points_of_no_return: Vec<PonrView>,
    pub missables: Vec<MissableItemView>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuestBranchView {
    pub id: String,
    pub text: String,
    pub details: Option<String>,
    pub state: String,
    pub dirty_time: String,
    pub task_done: Option<usize>,
    pub task_total: Option<usize>,
    pub map_region: Option<String>,
    pub u: Option<f64>,
    pub v: Option<f64>,
    pub inside_map: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuestItemView {
    pub id: String,
    pub cls: String,
    pub category: String,
    pub category_name: String,
    pub title: String,
    pub subtitle: Option<String>,
    pub region: Option<String>,
    pub region_name: String,
    pub status: String,
    pub tracked: bool,
    pub start_time: Option<f64>,
    pub current_step: Option<String>,
    pub branches: Vec<QuestBranchView>,
    pub missable_ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuestsView {
    pub done: usize,
    pub in_progress: usize,
    pub not_started: usize,
    pub failed: usize,
    pub quests: Vec<QuestItemView>,
}

pub(crate) fn build_ending_status(idx: &SaveIndex<'_>) -> EndingStatusView {
    let has_tag = |t: &str| idx.global_tags.contains(t);

    let heart_of_lake = has_tag("dhy.结局条件.湖心秘密");
    let bloodline = has_tag("dhy.结局条件.血脉觉醒");
    let flesh_lily = has_tag("dhy.结局条件.血肉之花");

    let settled = has_tag("dhy.结局.结算完成") || has_tag("dhy.结局.开始结算");

    let (achieved_ending, achieved_ending_kind) = if has_tag("dhy.结局.龙魔决战完美") {
        (Some("Final Battle".into()), Some("true".into()))
    } else if has_tag("dhy.结局.真龙之躯") {
        (Some("Lóng's Roar".into()), Some("alternate".into()))
    } else if has_tag("dhy.结局.影境覆灭") {
        (Some("Annihilation".into()), Some("default".into()))
    } else {
        (None, None)
    };

    let (projected_ending, projected_ending_kind) = if heart_of_lake && bloodline {
        ("Final Battle".into(), "true".into())
    } else if heart_of_lake {
        ("Lóng's Roar".into(), "alternate".into())
    } else {
        ("Annihilation".into(), "default".into())
    };

    let conditions = vec![
        EndingConditionView {
            id: "heart-of-lake".into(),
            name: "Secrets at the Heart of the Lake".into(),
            tag: "dhy.结局条件.湖心秘密".into(),
            met: heart_of_lake,
            detail: "Required to unlock Lóng's Roar and Final Battle (complete before crossing Inanis's warning in Mount Soulrend).".into(),
        },
        EndingConditionView {
            id: "bloodline".into(),
            name: "Bloodline Awakening (5 Lóng Pillars)".into(),
            tag: "dhy.结局条件.血脉觉醒".into(),
            met: bloodline,
            detail: "Complete all 5 Lóng Pillar trials together with Heart of the Lake for Final Battle.".into(),
        },
        EndingConditionView {
            id: "flesh-lily".into(),
            name: "Flesh Lily (Yu'er's Tale)".into(),
            tag: "dhy.结局条件.血肉之花".into(),
            met: flesh_lily,
            detail: "Tracked story-outcome flag from Yu'er's Flesh Lily storyline.".into(),
        },
    ];

    let milestone_defs: [(&str, &str, &str); 8] = [
        ("lujiacun", "Village of Lu", "music.解锁条件.进入陆家村章节"),
        ("pangzhen", "Pangzhen", "music.解锁条件.进入庞镇章节"),
        (
            "daying",
            "Mandate Encampment",
            "music.解锁条件.进入正道大营章节",
        ),
        ("meiguhu", "Meigu Lake", "mgh.章节logo已出现"),
        (
            "shandao",
            "Mountain of Imprisonment",
            "music.解锁条件.进入山道章节",
        ),
        ("ximeng", "Mirage Estate", "music.解锁条件.进入戏梦章节"),
        (
            "snowy",
            "Snowy Crimson Forest",
            "music.解锁条件.进入冰雪章节",
        ),
        ("duanhun", "Mount Soulrend", "music.解锁条件.进入断魂章节"),
    ];

    let milestones = milestone_defs
        .into_iter()
        .map(|(id, name, tag)| WorldMilestoneView {
            id: id.into(),
            name: name.into(),
            tag: tag.into(),
            reached: has_tag(tag),
        })
        .collect();

    EndingStatusView {
        achieved_ending,
        achieved_ending_kind,
        projected_ending,
        projected_ending_kind,
        settled,
        conditions,
        milestones,
    }
}

pub(crate) fn build_missables_with_index(cat: &Catalog, idx: &SaveIndex<'_>) -> MissablesView {
    let ponr_map: HashMap<&str, &PointOfNoReturn> = cat
        .missables
        .points_of_no_return
        .iter()
        .map(|p| (p.id.as_str(), p))
        .collect();

    let points_of_no_return = cat
        .missables
        .points_of_no_return
        .iter()
        .map(|p| PonrView {
            id: p.id.clone(),
            name: p.name.clone(),
            region: p.region.clone(),
            tag: p.tag.clone(),
            minor: p.minor,
            note: p.note.clone(),
            chapter: p.chapter.clone(),
            chapter_next: p.chapter_next.clone(),
            passed: idx.global_tags.contains(p.tag.as_str()),
        })
        .collect();

    let missables = cat
        .missables
        .missables
        .iter()
        .map(|m| {
            let ponr = ponr_map.get(m.ponr.as_str()).copied();
            let ponr_passed = ponr.is_some_and(|p| idx.global_tags.contains(p.tag.as_str()));
            let done_met = m.done.as_ref().is_some_and(|c| idx.cond_met(c));
            let ready_met = m.ready.as_ref().is_some_and(|c| idx.cond_met(c));
            let missed_met = m.missed.as_ref().is_some_and(|c| idx.cond_met(c));

            let status = if done_met {
                "done"
            } else if ready_met {
                "ready"
            } else if missed_met {
                "missed"
            } else if ponr_passed {
                if m.locked_by_ponr { "missed" } else { "late" }
            } else if m.missed.is_some() {
                "open"
            } else {
                "todo"
            };

            let status_note = match status {
                "late" => ponr.map(|p| {
                    format!(
                        "Guides say this closes at: {}. You are past it, but it may still be possible; check in game.",
                        p.name
                    )
                }),
                "missed" if m.locked_by_ponr && !missed_met => {
                    ponr.map(|p| format!("Locked when you passed: {}.", p.name))
                }
                "missed" => m.missed.as_ref().and_then(|c| c.text.clone()),
                "ready" => m.ready.as_ref().and_then(|c| c.text.clone()),
                _ => None,
            };

            let rewards = m
                .rewards
                .iter()
                .map(|id| MissableRewardView {
                    id: id.clone(),
                    name: cat.item_display_name(id),
                    owned: idx.all_owned_items.contains(&id.to_lowercase()),
                })
                .collect();

            let (progress_current, progress_total) = if !m.progress_tags.is_empty() {
                let done = m
                    .progress_tags
                    .iter()
                    .filter(|t| idx.global_tags.contains(t.as_str()))
                    .count();
                (Some(done), Some(m.progress_tags.len()))
            } else {
                (None, None)
            };

            let can_fix = m
                .fix
                .as_ref()
                .is_some_and(|f| status != "done" && (f.tags.is_empty() || status == "missed"));

            MissableItemView {
                id: m.id.clone(),
                name: m.name.clone(),
                region: m.region.clone(),
                before: m.before.clone(),
                how: m.how.clone(),
                ponr: m.ponr.clone(),
                status: status.to_string(),
                status_note,
                rewards,
                progress_current,
                progress_total,
                progress_label: m.progress_label.clone(),
                can_fix,
                fix_text: m.fix.as_ref().map(|f| f.text.clone()),
                no_fix_note: m.no_fix.clone(),
            }
        })
        .collect();

    MissablesView {
        points_of_no_return,
        missables,
    }
}

pub fn get_missables(session: &SaveSession, cat: &Catalog) -> Result<MissablesView> {
    let json = session.active_json()?;
    let idx = SaveIndex::build(json);
    Ok(build_missables_with_index(cat, &idx))
}

pub(crate) fn build_quests_with_index(cat: &Catalog, idx: &SaveIndex<'_>) -> QuestsView {
    let cat_names: HashMap<&str, &str> = cat
        .quests
        .categories
        .iter()
        .map(|c| (c.id.as_str(), c.name.as_str()))
        .collect();
    let reg_names: HashMap<&str, &str> = cat
        .quests
        .regions
        .iter()
        .map(|r| (r.id.as_str(), r.name.as_str()))
        .collect();

    let mut quests = Vec::new();
    let mut done_cnt = 0usize;
    let mut prog_cnt = 0usize;
    let mut todo_cnt = 0usize;
    let mut fail_cnt = 0usize;

    for q in &cat.quests.quests {
        let cls_lower = q.cls.to_lowercase();
        let saved = idx.quests.get(&cls_lower).copied();
        if q.cat == "tutorial" || (q.unused && saved.is_none()) {
            continue;
        }

        let mut saved_branches: HashMap<&str, (&str, &str)> = HashMap::new();
        let mut all_completed = false;
        let mut active_branch_id: Option<String> = None;

        let status = if let Some(sq) = saved {
            let comp = sq
                .get("QuestCompletion")
                .and_then(Value::as_str)
                .map(enum_tail)
                .unwrap_or("");
            if let Some(arr) = sq.get("QuestBranches").and_then(Value::as_array) {
                if !arr.is_empty()
                    && arr.iter().all(|b| {
                        b.get("BranchType")
                            .and_then(Value::as_str)
                            .is_some_and(|bt| enum_tail(bt) == "BranchCompleted")
                    })
                {
                    all_completed = true;
                }
                let mut active: Vec<(&str, &str)> = Vec::new();
                for b in arr {
                    if let Some(bid) = b.get("BranchID").and_then(Value::as_str) {
                        let bt = b
                            .get("BranchType")
                            .and_then(Value::as_str)
                            .map(enum_tail)
                            .unwrap_or("None");
                        let dt = b.get("DirtyTime").and_then(Value::as_str).unwrap_or("");
                        saved_branches.insert(bid, (bt, dt));
                        if matches!(bt, "BranchActivating" | "BranchLocked") {
                            active.push((bid, dt));
                        }
                    }
                }
                active.sort_by(|a, b| b.1.cmp(a.1));
                active_branch_id = active.first().map(|(id, _)| (*id).to_string());
            }

            if comp == "QC_Succeded" || all_completed {
                "done"
            } else if comp == "QC_Failed" {
                "failed"
            } else if comp == "QC_NotStarted" {
                "todo"
            } else {
                "progress"
            }
        } else {
            "todo"
        };

        match status {
            "done" => done_cnt += 1,
            "progress" => prog_cnt += 1,
            "failed" => fail_cnt += 1,
            _ => todo_cnt += 1,
        }

        let mut branches: Vec<QuestBranchView> = q
            .branches
            .iter()
            .map(|br| {
                let (bt, dt) = saved_branches
                    .get(br.id.as_str())
                    .copied()
                    .unwrap_or(("None", ""));
                let state = match bt {
                    "BranchCompleted" => "done",
                    "BranchActivating" | "BranchLocked" => "active",
                    "Failed" => "failed",
                    _ => "none",
                };
                let tag_tasks: Vec<&str> =
                    br.tasks.iter().filter_map(|t| t.tag.as_deref()).collect();
                let (task_done, task_total) = if tag_tasks.len() >= 2 {
                    let done = tag_tasks
                        .iter()
                        .filter(|t| idx.global_tags.contains(**t))
                        .count();
                    (Some(done), Some(tag_tasks.len()))
                } else {
                    (None, None)
                };
                QuestBranchView {
                    id: br.id.clone(),
                    text: br.text.clone(),
                    details: br.details.clone(),
                    state: state.to_string(),
                    dirty_time: dt.to_string(),
                    task_done,
                    task_total,
                    map_region: br.map_region.clone().or_else(|| {
                        br.map
                            .as_deref()
                            .and_then(|m| cat.map_region_for_completion_region(m))
                    }),
                    u: br.u,
                    v: br.v,
                    inside_map: br.inside.unwrap_or(true),
                }
            })
            .collect();

        branches.sort_by(|a, b| {
            let ra = a.state != "none";
            let rb = b.state != "none";
            rb.cmp(&ra).then_with(|| a.dirty_time.cmp(&b.dirty_time))
        });

        let current_step = active_branch_id
            .as_deref()
            .and_then(|bid| q.branches.iter().find(|b| b.id == bid))
            .map(|b| b.text.clone());

        quests.push(QuestItemView {
            id: q.id.clone(),
            cls: q.cls.clone(),
            category: q.cat.clone(),
            category_name: cat_names
                .get(q.cat.as_str())
                .copied()
                .unwrap_or(&q.cat)
                .to_string(),
            title: crate::catalog::title_case_if_all_caps(&q.title),
            subtitle: q.subtitle.clone(),
            region: q.region.clone(),
            region_name: q
                .region
                .as_deref()
                .and_then(|r| reg_names.get(r).copied())
                .unwrap_or("Across regions")
                .to_string(),
            status: status.to_string(),
            tracked: !idx.tracked_quest.is_empty() && idx.tracked_quest == cls_lower,
            start_time: idx.quest_times.get(&cls_lower).copied(),
            current_step,
            branches,
            missable_ids: q.missables.clone(),
        });
    }

    QuestsView {
        done: done_cnt,
        in_progress: prog_cnt,
        not_started: todo_cnt,
        failed: fail_cnt,
        quests,
    }
}

pub fn get_quests(session: &SaveSession, cat: &Catalog) -> Result<QuestsView> {
    let json = session.active_json()?;
    let idx = SaveIndex::build(json);
    Ok(build_quests_with_index(cat, &idx))
}

pub fn apply_missable_fix(
    session: &mut SaveSession,
    cat: &Catalog,
    missable_id: &str,
) -> Result<usize> {
    let def = cat
        .missables
        .missables
        .iter()
        .find(|m| m.id == missable_id)
        .ok_or_else(|| Error::NotFound(format!("Missable not found: {missable_id}")))?;
    let fix = def
        .fix
        .as_ref()
        .ok_or_else(|| Error::Validation("This missable has no automated save fix.".into()))?;

    let ops = {
        let json = session.active_json()?;
        let idx = SaveIndex::build(json);
        let ts = now_pbz_timestamp();
        let mut ops = Vec::new();
        let mut seen_tags: HashSet<String> =
            idx.global_tags.iter().map(|s| (*s).to_string()).collect();
        let mut seen_items = idx.all_owned_items.clone();

        for tag in &fix.tags {
            if seen_tags.insert(tag.clone()) {
                ops.push(PatchOp::Push {
                    path: vec!["EventPipeline".into(), "GlobalTags".into()],
                    val_json: serde_json::to_string(tag)?,
                });
            }
        }
        for item_id in &fix.items {
            if seen_items.insert(item_id.to_lowercase()) {
                let table = cat.table_for_item_id(item_id);
                let rec = default_item_record(table, &ts, idx.cycle);
                ops.push(PatchOp::Set {
                    path: vec!["Inventory".into(), table.into()],
                    key: item_id.clone(),
                    val_json: serde_json::to_string(&rec)?,
                });
            }
        }
        for actor_fix in &fix.actor_tags {
            let current: Vec<&str> = json
                .pointer("/EventPipeline/ComponentInfoJson")
                .and_then(|c| c.get(&actor_fix.actor))
                .and_then(|a| a.get("EventTag"))
                .and_then(Value::as_array)
                .map(|arr| arr.iter().filter_map(Value::as_str).collect())
                .unwrap_or_default();
            let mut next: Vec<&str> = actor_fix.tags.iter().map(String::as_str).collect();
            next.extend(
                current
                    .iter()
                    .copied()
                    .filter(|t| !actor_fix.tags.iter().any(|w| w == t)),
            );
            if next != current {
                ops.push(PatchOp::Set {
                    path: vec![
                        "EventPipeline".into(),
                        "ComponentInfoJson".into(),
                        actor_fix.actor.clone(),
                    ],
                    key: "EventTag".into(),
                    val_json: serde_json::to_string(&next)?,
                });
            }
        }
        for quest_id in &fix.complete_quests {
            let quest = cat
                .quests
                .quests
                .iter()
                .find(|q| q.id == *quest_id)
                .ok_or_else(|| Error::NotFound(format!("Quest not found: {quest_id}")))?;
            let has_class = |pointer: &str| {
                json.pointer(pointer)
                    .and_then(Value::as_array)
                    .is_some_and(|arr| {
                        arr.iter().any(|r| {
                            r.get("QuestClass").and_then(Value::as_str) == Some(quest.cls.as_str())
                        })
                    })
            };
            // The fix writes a finished record; it never rewrites one the game already keeps.
            if has_class("/Narrative/NarrativeSavedQuests") {
                return Err(Error::Validation(format!(
                    "{} is already in this save's quest log: finish it in game.",
                    def.name
                )));
            }
            let (when, game_time) = fix
                .dated_by_item
                .as_deref()
                .and_then(|item| dated_by_item(json, cat, item))
                .unwrap_or_else(|| {
                    let now = json
                        .pointer("/PBZGameSystem/HasGameTime")
                        .and_then(Value::as_i64)
                        .unwrap_or(0);
                    (ts.clone(), now)
                });
            let branch_ids: Vec<&str> = quest.branches.iter().map(|b| b.id.as_str()).collect();
            let record = serde_json::json!({
                "QuestClass": quest.cls,
                "QuestBranches": branch_ids
                    .iter()
                    .map(|id| serde_json::json!({
                        "BranchID": id,
                        "BranchType": "EBranchType::BranchCompleted",
                        "DirtyTime": when,
                    }))
                    .collect::<Vec<_>>(),
                "QuestCompletion": "EQuestCompletion::QC_Succeded",
                "CompletedBranches": branch_ids,
                "ReachedStateNames": [],
            });
            ops.push(PatchOp::Push {
                path: vec!["Narrative".into(), "NarrativeSavedQuests".into()],
                val_json: serde_json::to_string(&record)?,
            });
            if !has_class("/Narrative/QuestGameTimes") {
                ops.push(PatchOp::Push {
                    path: vec!["Narrative".into(), "QuestGameTimes".into()],
                    val_json: serde_json::to_string(
                        &serde_json::json!({ "QuestClass": quest.cls, "GameTime": game_time }),
                    )?,
                });
            }
        }
        ops
    };

    let n = ops.len();
    session.apply_to_active(ops)?;
    Ok(n)
}

const PBZ_TIME_FORMAT: &str = "%Y.%m.%d-%H.%M.%S";

fn parse_pbz_time(s: &str) -> Option<chrono::NaiveDateTime> {
    chrono::NaiveDateTime::parse_from_str(s, PBZ_TIME_FORMAT).ok()
}

/// When `item` was obtained, as the save's timestamp text and the game time (play seconds) the
/// game would have stamped then. `None` if the save doesn't own the item or its time is unreadable.
fn dated_by_item(json: &Value, cat: &Catalog, item: &str) -> Option<(String, i64)> {
    let table = cat.table_for_item_id(item);
    let rec = json.pointer("/Inventory")?.get(table)?.get(item)?;
    let when = ["FirstAddTime", "DirtyTime", "DateTime"]
        .iter()
        .find_map(|k| rec.get(*k).and_then(Value::as_str))?;
    let at = parse_pbz_time(when)?;
    Some((when.to_string(), estimate_game_time(json, at)))
}

/// Converts a wall-clock moment into the game time the game would have recorded then.
///
/// The game stamps a quest's `QuestGameTimes` entry at every branch change, so each quest gives
/// an exact (latest branch `DirtyTime`, `GameTime`) pair, and the slot itself gives
/// (`DateTimeString`, `HasGameTime`). Game time runs with the clock while playing, so the
/// estimate is the last pair before `at` plus the time elapsed since; reloading a save rewinds
/// game time but not the clock, so it never reaches the first pair after `at`.
fn estimate_game_time(json: &Value, at: chrono::NaiveDateTime) -> i64 {
    let game_times: HashMap<&str, i64> = json
        .pointer("/Narrative/QuestGameTimes")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(|r| {
                    Some((r.get("QuestClass")?.as_str()?, r.get("GameTime")?.as_i64()?))
                })
                .collect()
        })
        .unwrap_or_default();
    let mut pairs: Vec<(chrono::NaiveDateTime, i64)> = json
        .pointer("/Narrative/NarrativeSavedQuests")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(|r| {
                    let gt = *game_times.get(r.get("QuestClass")?.as_str()?)?;
                    let dt = r
                        .get("QuestBranches")?
                        .as_array()?
                        .iter()
                        .filter_map(|b| parse_pbz_time(b.get("DirtyTime")?.as_str()?))
                        .max()?;
                    Some((dt, gt))
                })
                .collect()
        })
        .unwrap_or_default();
    let slot_pair = json
        .pointer("/PBZGameSystem/DateTimeString")
        .and_then(Value::as_str)
        .and_then(parse_pbz_time)
        .zip(
            json.pointer("/PBZGameSystem/HasGameTime")
                .and_then(Value::as_i64),
        );
    pairs.extend(slot_pair);

    let prev = pairs
        .iter()
        .filter(|(dt, _)| *dt <= at)
        .max_by_key(|(dt, _)| *dt);
    let next = pairs
        .iter()
        .filter(|(dt, _)| *dt > at)
        .min_by_key(|(dt, _)| *dt);
    let estimate = match prev {
        Some((dt, gt)) => gt + (at - *dt).num_seconds().max(0),
        None => next.map_or(0, |(_, gt)| gt - 1),
    };
    next.map_or(estimate, |(_, gt)| estimate.min(gt - 1)).max(0)
}
