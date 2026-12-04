use pbz_core::catalog::Catalog;
use pbz_core::domain::{self, GearBatchUpdate, InventoryBatchUpdate, WeaponBatchUpdate};
use pbz_core::error::Error;
use pbz_core::pbzs::PbzsContainer;
use pbz_core::save::{SaveSession, discover_saves};
use pbz_core::testing::write_synthetic_save;
use serde_json::json;
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};

static TEST_SEQ: AtomicU64 = AtomicU64::new(0);

fn temp_save_path(label: &str) -> (PathBuf, PathBuf) {
    let seq = TEST_SEQ.fetch_add(1, Ordering::Relaxed);
    let dir = std::env::temp_dir().join(format!(
        "pbz-core-test-{}-{}-{seq}",
        label,
        std::process::id()
    ));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    let save = dir.join("PBZSaveGame.sav");
    (dir, save)
}

#[test]
fn synthetic_save_snapshot_matches_individual_queries() {
    let cat = Catalog::bundled();
    let (dir, path) = temp_save_path("snapshot");
    write_synthetic_save(&path, &cat).unwrap();

    let session = SaveSession::open(&path).unwrap();
    let snap = domain::get_slot_snapshot(&session, &cat).unwrap();
    let ov = domain::get_overview(&session, &cat).unwrap();
    let world = domain::get_completion_world(&session, &cat).unwrap();
    let miss = domain::get_missables(&session, &cat).unwrap();
    let quests = domain::get_quests(&session, &cat).unwrap();

    assert_eq!(snap.overview.overall_collected, ov.overall_collected);
    assert_eq!(snap.overview.overall_total, ov.overall_total);
    assert_eq!(snap.world.entries.len(), world.entries.len());
    assert_eq!(snap.missables.missables.len(), miss.missables.len());
    assert_eq!(snap.quests.quests.len(), quests.quests.len());
    assert_eq!(snap.quests.quests.len(), cat.active_quest_count());
    assert_eq!(snap.world.regions.len(), 8);

    // Save-only weapons and inventory items are visible.
    let weapons = domain::get_weapons(&session, &cat).unwrap();
    assert!(
        weapons
            .iter()
            .any(|w| w.id == "SYNTH_CUSTOM_BLADE" && w.owned)
    );
    let inventory = domain::get_inventory(&session, &cat).unwrap();
    assert!(
        inventory
            .iter()
            .any(|i| i.id == "SYNTH_KEY_TOKEN" && i.owned)
    );

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn exact_undo_reverts_single_and_batch_edits_to_clean() {
    let cat = Catalog::bundled();
    let (dir, path) = temp_save_path("undo");
    write_synthetic_save(&path, &cat).unwrap();

    let mut session = SaveSession::open(&path).unwrap();
    let initial_dust = domain::get_overview(&session, &cat).unwrap().dust;
    assert!(!session.is_dirty());
    assert!(!session.can_undo());

    // 1. Single resource edit
    domain::set_player_resource(&mut session, "Dust", 777_777).unwrap();
    assert!(session.is_dirty());
    assert_eq!(session.undo_depth(), 1);
    assert_eq!(domain::get_overview(&session, &cat).unwrap().dust, 777_777);

    // 2. Batch weapon update (one undo step for multiple weapons)
    let weapons = domain::get_weapons(&session, &cat).unwrap();
    let two_weapons: Vec<WeaponBatchUpdate> = weapons
        .iter()
        .take(3)
        .map(|w| WeaponBatchUpdate {
            id: w.id.clone(),
            kind: w.kind.clone(),
            level: 99,
            snap_soul: true,
        })
        .collect();
    domain::update_weapons_batch(&mut session, &two_weapons).unwrap();
    assert_eq!(session.undo_depth(), 2);

    // Undo batch weapon update in one step
    assert!(session.undo().unwrap());
    assert_eq!(session.undo_depth(), 1);
    assert!(session.is_dirty());
    assert_eq!(domain::get_overview(&session, &cat).unwrap().dust, 777_777);

    // Undo Dust edit -> completely clean again
    assert!(session.undo().unwrap());
    assert_eq!(session.undo_depth(), 0);
    assert!(!session.is_dirty());
    assert_eq!(
        domain::get_overview(&session, &cat).unwrap().dust,
        initial_dust
    );
    assert!(!session.undo().unwrap());

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn batch_gear_and_inventory_validation_and_roundtrip() {
    let cat = Catalog::bundled();
    let (dir, path) = temp_save_path("batch");
    write_synthetic_save(&path, &cat).unwrap();

    let mut session = SaveSession::open(&path).unwrap();

    // Validation: unlocking a new medicine with invalid max_charges must fail.
    let missing_med = domain::get_gear(&session, &cat)
        .unwrap()
        .into_iter()
        .find(|g| g.kind == "medicine" && !g.owned)
        .expect("at least one unowned medicine");
    let err =
        domain::update_gear(&mut session, &missing_med.id, "medicine", 1, Some(150)).unwrap_err();
    assert!(matches!(err, Error::Validation(_)));
    assert!(!session.is_dirty());

    // Valid batch gear update
    domain::update_gear_batch(
        &mut session,
        &[GearBatchUpdate {
            id: missing_med.id.clone(),
            kind: "medicine".into(),
            level: 5,
            max_charges: Some(12),
        }],
    )
    .unwrap();
    let gear_after = domain::get_gear(&session, &cat).unwrap();
    let unlocked = gear_after.iter().find(|g| g.id == missing_med.id).unwrap();
    assert!(unlocked.owned);
    assert_eq!(unlocked.level, 5);
    assert_eq!(unlocked.max_charges, 12);

    // Valid batch inventory update (add missing item + update existing + remove one)
    let inv = domain::get_inventory(&session, &cat).unwrap();
    let missing_good = inv.iter().find(|i| !i.owned).unwrap().id.clone();
    let owned_good = inv.iter().find(|i| i.owned).unwrap().id.clone();
    domain::set_inventory_batch(
        &mut session,
        &[
            InventoryBatchUpdate {
                id: missing_good.clone(),
                amount: 42,
            },
            InventoryBatchUpdate {
                id: owned_good.clone(),
                amount: 0,
            },
        ],
    )
    .unwrap();
    let inv_after = domain::get_inventory(&session, &cat).unwrap();
    assert_eq!(
        inv_after
            .iter()
            .find(|i| i.id == missing_good)
            .unwrap()
            .amount,
        42
    );
    assert!(!inv_after.iter().find(|i| i.id == owned_good).unwrap().owned);

    // Write creates a fresh backup on EVERY write and persists edits
    let report1 = session.write().unwrap();
    assert!(report1.backup_path.is_some());
    assert!(!session.is_dirty());

    domain::set_player_resource(&mut session, "SpiritShadow", 55_555).unwrap();
    let report2 = session.write().unwrap();
    assert!(report2.backup_path.is_some());
    assert_ne!(report1.backup_path, report2.backup_path);

    let reopened = SaveSession::open(&path).unwrap();
    assert_eq!(
        domain::get_overview(&reopened, &cat).unwrap().spirit_shadow,
        55_555
    );

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn stale_file_guard_refuses_overwrite() {
    let cat = Catalog::bundled();
    let (dir, path) = temp_save_path("stale");
    write_synthetic_save(&path, &cat).unwrap();

    let mut session = SaveSession::open(&path).unwrap();
    domain::set_player_resource(&mut session, "Dust", 1234).unwrap();

    // Modify file externally on disk (re-writing generates fresh AES-GCM nonces -> new SHA-256).
    write_synthetic_save(&path, &cat).unwrap();

    let err = session.write().unwrap_err();
    assert!(matches!(err, Error::StaleFile));

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn early_game_minimal_save_auto_vivifies_missing_containers() {
    let cat = Catalog::bundled();
    let (dir, path) = temp_save_path("minimal");
    let minimal = json!({
        "PBZGameSystem": { "DateTimeString": "2026.11.20-10.00.00", "CycleCount": 0 },
        "Player": { "Dust": 10 },
        "Inventory": {}
    });
    let bytes = PbzsContainer::build_bytes(&[(
        "AutoSave0".into(),
        serde_json::to_string(&minimal).unwrap(),
    )])
    .unwrap();
    fs::write(&path, bytes).unwrap();

    let mut session = SaveSession::open(&path).unwrap();
    let first_bell = cat
        .gamedata
        .entries
        .iter()
        .find(|e| e.cat == "bell")
        .unwrap()
        .k
        .clone();
    domain::mark_completion_entries(&mut session, &cat, &[first_bell]).unwrap();
    domain::add_global_tag(&mut session, "test.auto.vivify").unwrap();
    domain::update_weapon(&mut session, "W_TEST", "phantom", 25, true).unwrap();

    let raw = domain::get_raw_overview(&session).unwrap();
    assert!(raw.global_tags.contains(&"test.auto.vivify".to_string()));
    assert_eq!(
        domain::get_overview(&session, &cat)
            .unwrap()
            .counts
            .bells_activated,
        1
    );

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn discover_saves_keeps_distinct_paths_with_identical_size_and_mtime() {
    let cat = Catalog::bundled();
    let (dir, live_path) = temp_save_path("discover");
    write_synthetic_save(&live_path, &cat).unwrap();

    let copy_dir = dir.join("CopyFolder");
    fs::create_dir_all(&copy_dir).unwrap();
    let copy_path = copy_dir.join("PBZSaveGame.sav");
    fs::copy(&live_path, &copy_path).unwrap();

    let scan = discover_saves(None, std::slice::from_ref(&dir));
    assert_eq!(scan.saves.len(), 2);

    let _ = fs::remove_dir_all(&dir);
}
