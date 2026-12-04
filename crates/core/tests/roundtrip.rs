use pbz_core::catalog::Catalog;
use pbz_core::domain;
use pbz_core::save::SaveSession;
use std::path::PathBuf;

#[test]
#[ignore = "Runs against a real PBZSaveGame.sav specified by PBZ_SAVE and copied to a temp folder"]
fn real_save_full_roundtrip() {
    let src = std::env::var("PBZ_SAVE")
        .map(PathBuf::from)
        .expect("Set PBZ_SAVE to the path of a real PBZSaveGame.sav file");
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
    assert!(!meta.slots.is_empty(), "Expected at least one slot");

    let snap = domain::get_slot_snapshot(&session, &cat).unwrap();
    assert!(snap.overview.overall_total > 400);
    assert_eq!(snap.world.regions.len(), 8);
    assert!(!snap.world.entries.is_empty());
    assert!(snap.missables.points_of_no_return.len() >= 7);

    let weapons = domain::get_weapons(&session, &cat).unwrap();
    assert!(weapons.len() >= 40);

    // Mutate Dust, add a test tag, verify undo, re-apply, write back, and verify reopening + backup
    let orig_dust = snap.overview.dust;
    let next_dust = orig_dust.saturating_add(123);
    domain::set_player_resource(&mut session, "Dust", next_dust).unwrap();
    domain::add_global_tag(&mut session, "pbz.companion.roundtrip.test").unwrap();
    assert!(session.is_dirty());
    assert!(session.can_undo());

    assert!(session.undo().unwrap());
    let raw_after_undo = domain::get_raw_overview(&session).unwrap();
    assert!(
        !raw_after_undo
            .global_tags
            .contains(&"pbz.companion.roundtrip.test".to_string())
    );

    domain::add_global_tag(&mut session, "pbz.companion.roundtrip.test").unwrap();
    let report = session.write().unwrap();
    assert!(report.backup_path.is_some());
    assert!(!session.is_dirty());
    assert!(!session.can_undo());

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
