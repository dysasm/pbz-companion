use pbz_core::catalog::Catalog;
use pbz_core::domain;
use pbz_core::save::SaveSession;
use std::path::PathBuf;

#[test]
#[ignore = "Set PBZ_SAVE=/path/to/PBZSaveGame.sav to run against a real save copy"]
fn real_save_full_roundtrip() {
    let src = PathBuf::from(
        std::env::var("PBZ_SAVE")
            .expect("Set PBZ_SAVE to a PBZSaveGame.sav path to run this ignored test"),
    );
    assert!(src.exists(), "Real save not found at {}", src.display());

    let cat = Catalog::bundled();
    assert!(cat.status.ready);

    let tmp_dir = std::env::temp_dir().join(format!("pbz-companion-test-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&tmp_dir);
    std::fs::create_dir_all(&tmp_dir).unwrap();
    let copy_path = tmp_dir.join("PBZSaveGame.sav");
    std::fs::copy(&src, &copy_path).unwrap();

    let mut session = SaveSession::open(&copy_path).unwrap();
    let meta = session.metadata();
    assert!(!meta.slots.is_empty(), "Expected at least one save slot");
    println!(
        "Opened {} with {} slots; active={}",
        meta.file_name,
        meta.slots.len(),
        meta.active_slot
    );

    let snap = domain::get_slot_snapshot(&session, &cat).unwrap();
    println!(
        "Overview: overall={}% ({}/{}), dust={}, spirit_shadow={}, quests={}/{}, ending={:?} (route={})",
        snap.overview.overall_percent,
        snap.overview.overall_collected,
        snap.overview.overall_total,
        snap.overview.dust,
        snap.overview.spirit_shadow,
        snap.overview.counts.quests_done,
        snap.overview.counts.quests_total,
        snap.overview.ending.achieved_ending,
        snap.overview.ending.projected_ending,
    );
    assert!(snap.overview.overall_total > 400);
    assert_eq!(snap.world.regions.len(), 8);
    assert!(snap.missables.points_of_no_return.len() >= 6);

    let weapons = domain::get_weapons(&session, &cat).unwrap();
    assert!(weapons.len() >= 40);

    // Mutate Dust, add a test tag, write back, and verify reopening + backup creation
    let next_dust = snap.overview.dust.saturating_add(123);
    domain::set_player_resource(&mut session, "Dust", next_dust).unwrap();
    domain::add_global_tag(&mut session, "pbz.companion.roundtrip.test").unwrap();
    assert!(session.is_dirty());

    let report = session.write().unwrap();
    assert!(report.backup_path.is_some());
    assert!(!session.is_dirty());

    let reopened = SaveSession::open(&copy_path).unwrap();
    let ov2 = domain::get_overview(&reopened, &cat).unwrap();
    assert_eq!(ov2.dust, next_dust);
    let raw2 = domain::get_raw_overview(&reopened).unwrap();
    assert!(
        raw2.global_tags
            .contains(&"pbz.companion.roundtrip.test".to_string())
    );

    let _ = std::fs::remove_dir_all(&tmp_dir);
}
