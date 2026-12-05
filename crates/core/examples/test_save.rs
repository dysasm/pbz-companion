//! Writes a deterministic synthetic PBZSaveGame.sav to the given output path.
//!
//! Usage:
//!   cargo run -p pbz-core --example test_save -- <output.sav>

use pbz_core::catalog::Catalog;
use pbz_core::testing::write_synthetic_save;
use std::path::PathBuf;

fn main() {
    let out = std::env::args()
        .nth(1)
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("target/ui-fixture/PBZSaveGame.sav"));
    let cat = Catalog::bundled();
    write_synthetic_save(&out, &cat).expect("write synthetic save");
    println!("Wrote synthetic save to {}", out.display());
}
