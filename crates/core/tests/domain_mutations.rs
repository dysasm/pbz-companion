use pbz_core::catalog::Catalog;
use pbz_core::domain::{self, GearBatchUpdate, InventoryBatchUpdate, WeaponBatchUpdate};
use pbz_core::error::Error;
use pbz_core::save::SaveSession;
use pbz_core::testing::write_synthetic_save;
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};

static TEST_COUNTER: AtomicU64 = AtomicU64::new(1);

fn temp_save(label: &str) -> (PathBuf, PathBuf, Catalog) {
    let cat = Catalog::bundled();
    let id = TEST_COUNTER.fetch_add(1, Ordering::Relaxed);
    let dir =
        std::env::temp_dir().join(format!("pbz-core-test-{label}-{}-{id}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    let path = dir.join("PBZSaveGame.sav");
    write_synthetic_save(&path, &cat).unwrap();
    (dir, path, cat)
}

#[test]
fn synthetic_save_snapshot_and_endings_decode_cleanly() {
    let (dir, path, cat) = temp_save("snapshot");
    let session = SaveSession::open(&path).unwrap();
    let snap = domain::get_slot_snapshot(&session, &cat).unwrap();

    assert_eq!(snap.save.active_slot, "AutoSave0");
    assert_eq!(snap.save.slots.len(), 2);
    assert!(!snap.save.dirty);
    assert!(!snap.save.can_undo);
    assert_eq!(snap.save.revision, 0);

    assert_eq!(snap.overview.dust, 128_500);
    assert_eq!(snap.overview.ending.projected_ending, "Lóng's Roar");
    assert_eq!(snap.overview.ending.projected_ending_kind, "alternate");
    assert!(snap.overview.ending.achieved_ending.is_none());
    assert_eq!(
        snap.overview
            .ending
            .milestones
            .iter()
            .filter(|m| m.reached)
            .count(),
        5
    );
    assert_eq!(snap.world.regions.len(), 8);
    assert!(snap.world.overall_total > 400);
    assert!(snap.quests.done >= 10);
    assert!(snap.quests.in_progress >= 5);

    // Verify empirically fixed missables behavior on synthetic save:
    // flesh-lily should be `ready` (gave lily before Bai Chilian), not `late`!
    let flesh_lily = snap
        .missables
        .missables
        .iter()
        .find(|m| m.id == "flesh-lily")
        .unwrap();
    assert_eq!(flesh_lily.status, "ready");

    // boulderguard should be `missed` and fixable
    let boulderguard = snap
        .missables
        .missables
        .iter()
        .find(|m| m.id == "boulderguard")
        .unwrap();
    assert_eq!(boulderguard.status, "missed");
    assert!(boulderguard.can_fix);

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn multi_step_exact_undo_and_discard() {
    let (dir, path, cat) = temp_save("undo");
    let mut session = SaveSession::open(&path).unwrap();

    domain::set_player_resource(&mut session, "Dust", 200_000).unwrap();
    domain::set_player_resource(&mut session, "SpiritShadow", 9999).unwrap();
    domain::add_global_tag(&mut session, "test.undo.flag").unwrap();

    let meta = session.metadata();
    assert!(meta.dirty);
    assert!(meta.can_undo);
    assert_eq!(meta.undo_depth, 3);
    assert_eq!(meta.revision, 3);

    // Undo tag addition
    assert!(session.undo());
    let raw = domain::get_raw_overview(&session).unwrap();
    assert!(!raw.global_tags.iter().any(|t| t == "test.undo.flag"));
    assert_eq!(session.undo_depth(), 2);

    // Undo SpiritShadow
    assert!(session.undo());
    let ov = domain::get_overview(&session, &cat).unwrap();
    assert_eq!(ov.spirit_shadow, 4200);
    assert_eq!(ov.dust, 200_000);

    // Undo Dust -> returns completely clean!
    assert!(session.undo());
    assert!(!session.is_dirty());
    assert_eq!(session.undo_depth(), 0);
    assert!(!session.undo());
    let ov2 = domain::get_overview(&session, &cat).unwrap();
    assert_eq!(ov2.dust, 128_500);

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn single_undo_bulk_mutations_weapons_gear_inventory() {
    let (dir, path, cat) = temp_save("bulk");
    let mut session = SaveSession::open(&path).unwrap();

    let weapons = domain::get_weapons(&session, &cat).unwrap();
    // Save-only weapon must be visible
    assert!(weapons.iter().any(|w| w.id == "SYNTH_CUSTOM_BLADE"));

    let target_weapons: Vec<WeaponBatchUpdate> = weapons
        .iter()
        .take(3)
        .map(|w| WeaponBatchUpdate {
            id: w.id.clone(),
            kind: w.kind.clone(),
            level: 100,
            snap_soul: true,
        })
        .collect();
    domain::update_weapons_batch(&mut session, &target_weapons).unwrap();
    assert_eq!(session.undo_depth(), 1);
    let updated_weapons = domain::get_weapons(&session, &cat).unwrap();
    for u in &target_weapons {
        let found = updated_weapons
            .iter()
            .find(|w| w.id == u.id && w.kind == u.kind)
            .unwrap();
        assert_eq!(found.level, 100);
        assert!(found.snap_soul);
    }
    // Single undo reverts all 3 weapons back to clean!
    assert!(session.undo());
    assert!(!session.is_dirty());

    // Gear batch + validation of unowned medicine max_charges > 99
    let gear = domain::get_gear(&session, &cat).unwrap();
    let unowned_med = gear
        .iter()
        .find(|g| g.kind == "medicine" && !g.owned)
        .unwrap();
    let err =
        domain::update_gear(&mut session, &unowned_med.id, "medicine", 1, Some(150)).unwrap_err();
    assert!(matches!(err, Error::Validation(_)));

    let target_gear: Vec<GearBatchUpdate> = gear
        .iter()
        .take(2)
        .map(|g| GearBatchUpdate {
            id: g.id.clone(),
            kind: g.kind.clone(),
            level: 50,
            max_charges: if g.kind == "medicine" { Some(9) } else { None },
        })
        .collect();
    domain::update_gear_batch(&mut session, &target_gear).unwrap();
    assert_eq!(session.undo_depth(), 1);
    assert!(session.undo());
    assert!(!session.is_dirty());

    // Inventory batch
    let inv = domain::get_inventory(&session, &cat).unwrap();
    let inv_updates: Vec<InventoryBatchUpdate> = inv
        .iter()
        .take(3)
        .map(|i| InventoryBatchUpdate {
            id: i.id.clone(),
            amount: 77,
        })
        .collect();
    domain::set_inventory_batch(&mut session, &inv_updates).unwrap();
    assert_eq!(session.undo_depth(), 1);
    let updated_inv = domain::get_inventory(&session, &cat).unwrap();
    for u in &inv_updates {
        assert_eq!(
            updated_inv.iter().find(|i| i.id == u.id).unwrap().amount,
            77
        );
    }
    assert!(session.undo());
    assert!(!session.is_dirty());

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn write_creates_fresh_backups_reopens_cleanly_and_blocks_stale_file() {
    let (dir, path, cat) = temp_save("write");
    let mut session = SaveSession::open(&path).unwrap();

    domain::set_player_resource(&mut session, "Dust", 555_555).unwrap();
    let report1 = session.write().unwrap();
    assert!(report1.backup_path.is_some());
    assert!(!session.is_dirty());
    assert_eq!(session.undo_depth(), 0);

    // Second write creates a second distinct backup file
    domain::set_player_resource(&mut session, "Dust", 666_666).unwrap();
    let report2 = session.write().unwrap();
    assert_ne!(report1.backup_path, report2.backup_path);

    // Reopen and verify persistence
    let reopened = SaveSession::open(&path).unwrap();
    assert_eq!(domain::get_overview(&reopened, &cat).unwrap().dust, 666_666);

    // Mutate file externally -> stale-file guard refuses write
    domain::set_player_resource(&mut session, "Dust", 777_777).unwrap();
    let mut disk = fs::read(&path).unwrap();
    disk.push(0);
    fs::write(&path, disk).unwrap();
    let err = session.write().unwrap_err();
    assert!(matches!(err, Error::StaleFile));

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn missable_empirical_edge_cases_dont_false_positive() {
    let (dir, path, cat) = temp_save("missable-edges");
    let mut session = SaveSession::open(&path).unwrap();

    // 1. Completing Liu Yi's quest sets both `ddsd.柳义.完成任务` and `ddsd.柳义.任务死亡`;
    //    even before getting Zhou Pingzi's AC_UltimateBreak, `dont-forget-me` must NOT be marked missed!
    domain::add_global_tag(&mut session, "ddsd.柳义.完成任务").unwrap();
    domain::add_global_tag(&mut session, "ddsd.柳义.任务死亡").unwrap();
    let miss = domain::get_missables(&session, &cat).unwrap();
    let dfm = miss
        .missables
        .iter()
        .find(|m| m.id == "dont-forget-me")
        .unwrap();
    assert_ne!(
        dfm.status, "missed",
        "Liu Yi completing his quest must not falsely mark dont-forget-me missed"
    );

    // 2. Three-Faced Puppet initial `fjzl.三头魔偶.死亡` without `击杀成就计数` must NOT falsely mark missed
    domain::add_global_tag(&mut session, "fjzl.三头魔偶.死亡").unwrap();
    let miss2 = domain::get_missables(&session, &cat).unwrap();
    let tfp = miss2
        .missables
        .iter()
        .find(|m| m.id == "three-faced-puppet")
        .unwrap();
    assert_ne!(
        tfp.status, "missed",
        "Initial Three-Faced Puppet death tag before return fight completion must not mark missed"
    );

    // Once `击杀成就计数` fires without `p3`, THEN it is genuinely missed
    domain::add_global_tag(&mut session, "fjzl.三头魔偶.击杀成就计数").unwrap();
    let miss3 = domain::get_missables(&session, &cat).unwrap();
    let tfp3 = miss3
        .missables
        .iter()
        .find(|m| m.id == "three-faced-puppet")
        .unwrap();
    assert_eq!(tfp3.status, "missed");

    // 3. Applying boulderguard fix transitions it from missed -> ready
    domain::apply_missable_fix(&mut session, &cat, "boulderguard").unwrap();
    let miss4 = domain::get_missables(&session, &cat).unwrap();
    let bg = miss4
        .missables
        .iter()
        .find(|m| m.id == "boulderguard")
        .unwrap();
    assert_eq!(bg.status, "ready");

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn mark_completion_entries_deduplicates_duplicate_keys() {
    let (dir, path, cat) = temp_save("mark-dedupe");
    let mut session = SaveSession::open(&path).unwrap();
    let world = domain::get_completion_world(&session, &cat).unwrap();
    let missing_bell = world
        .entries
        .iter()
        .find(|e| e.cat == "bell" && e.status == "missing")
        .unwrap();

    let marked = domain::mark_completion_entries(
        &mut session,
        &cat,
        &[missing_bell.key.clone(), missing_bell.key.clone()],
    )
    .unwrap();
    assert_eq!(marked, 1);

    let after = domain::get_completion_world(&session, &cat).unwrap();
    let bell_after = after
        .entries
        .iter()
        .find(|e| e.key == missing_bell.key)
        .unwrap();
    assert_eq!(bell_after.status, "done");

    let _ = fs::remove_dir_all(&dir);
}
