//! Save format, game rules, and typed editor engine for Phantom Blade Zero.
//!
//! `pbz-core` decrypts PBZS v3 AES-256-GCM containers and Oodle Kraken slots
//! natively in pure Rust (`unsafe_code = "forbid"`), exposes typed gameplay
//! views, stages lossless UTF-8 JSON patches with exact multi-step undo, and
//! writes saves back atomically with timestamped backups.

pub mod catalog;
pub mod domain;
pub mod error;
pub mod index;
pub mod json_patch;
pub mod pbzs;
pub mod save;
pub mod testing;

pub use catalog::Catalog;
pub use error::{Error, Result};
pub use save::SaveSession;
