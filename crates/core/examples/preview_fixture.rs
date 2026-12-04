//! Generates a JSON fixture capturing every Tauri read command's payload from
//! a synthetic save (or an optional save path passed as the second argument).
//!
//! Usage:
//!   cargo run -p pbz-core --example preview_fixture -- <output.json> [save.sav]

use pbz_core::catalog::Catalog;
use pbz_core::domain;
use pbz_core::save::SaveSession;
use pbz_core::testing::write_synthetic_save;
use serde_json::{Map, json};
use std::fs;
use std::path::PathBuf;

fn main() {
    let mut args = std::env::args().skip(1);
    let out_path = args
        .next()
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("target/ui-fixture/synthetic.json"));
    let save_arg = args.next().map(PathBuf::from);

    let cat = Catalog::bundled();
    let temp_dir = std::env::temp_dir().join(format!("pbz-fixture-{}", std::process::id()));
    let save_path = match save_arg {
        Some(p) => p,
        None => {
            let p = temp_dir.join("PBZSaveGame.sav");
            write_synthetic_save(&p, &cat).expect("write synthetic save");
            p
        }
    };

    let mut session = SaveSession::open(&save_path).expect("open save");
    let mut meta = session.metadata();
    let display_path = r"C:\Saves\synthetic\PBZSaveGame.sav".to_string();
    meta.path = display_path.clone();

    // Capture per-slot data so slot switching works in browser preview & tests.
    let mut slots_data = Map::new();
    let slot_names: Vec<String> = meta
        .slots
        .iter()
        .filter(|s| s.error.is_none())
        .map(|s| s.name.clone())
        .collect();

    for name in &slot_names {
        session.set_active_slot(name).expect("select slot");
        let snapshot = domain::get_slot_snapshot(&session, &cat).expect("snapshot");
        let weapons = domain::get_weapons(&session, &cat).expect("weapons");
        let gear = domain::get_gear(&session, &cat).expect("gear");
        let inventory = domain::get_inventory(&session, &cat).expect("inventory");
        let raw_overview = domain::get_raw_overview(&session).expect("raw overview");

        let mut raw_sections = Map::new();
        for sec in &raw_overview.sections {
            let text = domain::get_raw_section(&session, &sec.key).expect("raw section");
            raw_sections.insert(sec.key.clone(), json!(text));
        }

        slots_data.insert(
            name.clone(),
            json!({
                "snapshot": snapshot,
                "weapons": weapons,
                "gear": gear,
                "inventory": inventory,
                "rawOverview": raw_overview,
                "rawSections": raw_sections
            }),
        );
    }

    let fixture = json!({
        "appInfo": {
            "version": env!("CARGO_PKG_VERSION"),
            "catalogItems": cat.items.len(),
            "mapEntries": cat.gamedata.entries.len(),
            "quests": cat.active_quest_count(),
            "missables": cat.missables.missables.len(),
            "regions": cat.gamedata.regions.len(),
            "assets": cat.status
        },
        "settings": {
            "theme": "dark",
            "gameDir": r"C:\Program Files (x86)\Steam\steamapps\common\PBZ",
            "lastFolder": r"C:\Saves\synthetic",
            "compactRows": false,
            "showInternalIds": false
        },
        "scan": {
            "roots": [r"C:\Saves\synthetic"],
            "saves": [{
                "path": display_path,
                "fileName": "PBZSaveGame.sav",
                "kind": "Live save",
                "folder": "synthetic",
                "modifiedEpochMs": 1795113000000u64,
                "sizeBytes": meta.size_bytes
            }]
        },
        "save": meta,
        "slots": slots_data
    });

    if let Some(parent) = out_path.parent()
        && !parent.as_os_str().is_empty()
    {
        fs::create_dir_all(parent).expect("create fixture parent dir");
    }
    fs::write(&out_path, serde_json::to_string_pretty(&fixture).unwrap()).expect("write fixture");
    let _ = fs::remove_dir_all(&temp_dir);
    println!("Wrote preview fixture to {}", out_path.display());
}
