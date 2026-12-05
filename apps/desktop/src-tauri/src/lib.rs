mod settings;

use pbz_core::catalog::{AssetStatus, Catalog};
use pbz_core::domain::{
    self, CompletionWorldView, GearBatchUpdate, GearEntryView, InventoryBatchUpdate,
    InventoryEntryView, MissablesView, OverviewView, QuestsView, RawOverviewView, SlotSnapshot,
    WeaponBatchUpdate, WeaponEntryView,
};
use pbz_core::save::{SaveMetadata, SaveSession, ScanResult, WriteReport, discover_saves};
use serde::Serialize;
use serde_json::Value;
use settings::{AppSettings, is_valid_theme, load_settings, save_settings};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU8, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};

const SESSION_CLOSED: u8 = 0;
const SESSION_CLEAN: u8 = 1;
const SESSION_DIRTY: u8 = 2;
const CLOSE_FALLBACK_WINDOW: Duration = Duration::from_secs(3);

struct AppState {
    session: Arc<Mutex<Option<SaveSession>>>,
    session_status: Arc<AtomicU8>,
    catalog: Arc<Catalog>,
    settings: Arc<Mutex<AppSettings>>,
    config_dir: PathBuf,
    last_close_req: Mutex<Option<Instant>>,
    fallback_open: AtomicBool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct AppInfo {
    version: String,
    catalog_items: usize,
    map_entries: usize,
    quests: usize,
    missables: usize,
    regions: usize,
    assets: AssetStatus,
}

fn sync_session_status(status: &AtomicU8, session: Option<&SaveSession>) {
    let next = match session {
        None => SESSION_CLOSED,
        Some(s) if s.is_dirty() => SESSION_DIRTY,
        Some(_) => SESSION_CLEAN,
    };
    status.store(next, Ordering::Release);
}

impl AppState {
    fn session_dirty(&self) -> bool {
        self.session_status.load(Ordering::Acquire) == SESSION_DIRTY
    }

    fn clear_close_timer(&self) {
        if let Ok(mut guard) = self.last_close_req.lock() {
            *guard = None;
        }
    }

    fn is_repeat_close(&self) -> bool {
        let now = Instant::now();
        if let Ok(mut guard) = self.last_close_req.lock() {
            if let Some(prev) = *guard
                && now.duration_since(prev) <= CLOSE_FALLBACK_WINDOW
            {
                *guard = None;
                return true;
            }
            *guard = Some(now);
        }
        false
    }
}

async fn run_blocking<T, F>(f: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, String> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| format!("Background task failed: {e}"))?
}

async fn with_session<T, F>(state: &State<'_, AppState>, f: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce(&SaveSession, &Catalog) -> pbz_core::Result<T> + Send + 'static,
{
    let session = Arc::clone(&state.session);
    let cat = Arc::clone(&state.catalog);
    run_blocking(move || {
        let guard = session
            .lock()
            .map_err(|_| "Session lock poisoned".to_string())?;
        let s = guard
            .as_ref()
            .ok_or_else(|| "No save file is currently open.".to_string())?;
        f(s, &cat).map_err(|e| e.to_string())
    })
    .await
}

async fn with_session_mut<T, F>(state: &State<'_, AppState>, f: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce(&mut SaveSession, &Catalog) -> pbz_core::Result<T> + Send + 'static,
{
    let session = Arc::clone(&state.session);
    let status = Arc::clone(&state.session_status);
    let cat = Arc::clone(&state.catalog);
    run_blocking(move || {
        let mut guard = session
            .lock()
            .map_err(|_| "Session lock poisoned".to_string())?;
        let s = guard
            .as_mut()
            .ok_or_else(|| "No save file is currently open.".to_string())?;
        let result = f(s, &cat).map_err(|e| e.to_string());
        sync_session_status(&status, guard.as_ref());
        result
    })
    .await
}

#[tauri::command]
fn get_app_info(state: State<'_, AppState>) -> AppInfo {
    let cat = &state.catalog;
    AppInfo {
        version: env!("CARGO_PKG_VERSION").to_string(),
        catalog_items: cat.items.len(),
        map_entries: cat.gamedata.entries.len(),
        quests: cat.active_quest_count(),
        missables: cat.missables.missables.len(),
        regions: cat.gamedata.regions.len(),
        assets: cat.status.clone(),
    }
}

#[tauri::command]
fn get_settings(state: State<'_, AppState>) -> Result<AppSettings, String> {
    let guard = state
        .settings
        .lock()
        .map_err(|_| "Settings lock poisoned".to_string())?;
    Ok(guard.clone())
}

#[tauri::command]
async fn update_settings(state: State<'_, AppState>, patch: Value) -> Result<AppSettings, String> {
    let settings = Arc::clone(&state.settings);
    let config_dir = state.config_dir.clone();
    run_blocking(move || {
        let mut guard = settings
            .lock()
            .map_err(|_| "Settings lock poisoned".to_string())?;
        let mut next = guard.clone();
        if let Some(theme) = patch.get("theme").and_then(Value::as_str) {
            if !is_valid_theme(theme) {
                return Err(format!("Unsupported theme preference: {theme}"));
            }
            next.theme = theme.to_string();
        }
        if let Some(v) = patch.get("gameDir") {
            next.game_dir = v
                .as_str()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(String::from);
        }
        if let Some(v) = patch.get("lastFolder") {
            next.last_folder = v
                .as_str()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(String::from);
        }
        if let Some(v) = patch.get("compactRows").and_then(Value::as_bool) {
            next.compact_rows = v;
        }
        if let Some(v) = patch.get("showInternalIds").and_then(Value::as_bool) {
            next.show_internal_ids = v;
        }
        save_settings(&config_dir, &next)?;
        *guard = next.clone();
        Ok(next)
    })
    .await
}

#[tauri::command]
async fn scan_saves(
    state: State<'_, AppState>,
    extra_folder: Option<String>,
) -> Result<ScanResult, String> {
    let settings = Arc::clone(&state.settings);
    run_blocking(move || {
        let s = settings
            .lock()
            .map_err(|_| "Settings lock poisoned".to_string())?
            .clone();
        let game_dir = s.game_dir.as_deref().map(PathBuf::from);
        let mut extras = Vec::new();
        if let Some(f) = s.last_folder {
            extras.push(PathBuf::from(f));
        }
        if let Some(f) = extra_folder {
            extras.push(PathBuf::from(f));
        }
        Ok(discover_saves(game_dir.as_deref(), &extras))
    })
    .await
}

#[tauri::command]
async fn open_save(state: State<'_, AppState>, path: String) -> Result<SaveMetadata, String> {
    let session_arc = Arc::clone(&state.session);
    let status_arc = Arc::clone(&state.session_status);
    let settings_arc = Arc::clone(&state.settings);
    let config_dir = state.config_dir.clone();

    run_blocking(move || {
        // Decode off-lock so reading/decompressing never stalls other state access.
        let session = SaveSession::open(&path).map_err(|e| e.to_string())?;
        let meta = session.metadata();
        let parent_folder = Path::new(&path)
            .parent()
            .map(|p| p.to_string_lossy().to_string());

        {
            let mut guard = session_arc
                .lock()
                .map_err(|_| "Session lock poisoned".to_string())?;
            *guard = Some(session);
            sync_session_status(&status_arc, guard.as_ref());
        }

        if let Some(folder) = parent_folder
            && let Ok(mut s) = settings_arc.lock()
            && s.last_folder.as_deref() != Some(folder.as_str())
        {
            s.last_folder = Some(folder);
            let _ = save_settings(&config_dir, &s);
        }

        Ok(meta)
    })
    .await
}

#[tauri::command]
async fn close_save(state: State<'_, AppState>) -> Result<(), String> {
    let session = Arc::clone(&state.session);
    let status = Arc::clone(&state.session_status);
    run_blocking(move || {
        let mut guard = session
            .lock()
            .map_err(|_| "Session lock poisoned".to_string())?;
        *guard = None;
        sync_session_status(&status, None);
        Ok(())
    })
    .await
}

#[tauri::command]
async fn select_slot(
    state: State<'_, AppState>,
    slot_name: String,
) -> Result<SaveMetadata, String> {
    with_session_mut(&state, move |s, _| {
        s.set_active_slot(&slot_name)?;
        Ok(s.metadata())
    })
    .await
}

#[tauri::command]
async fn get_save_metadata(state: State<'_, AppState>) -> Result<SaveMetadata, String> {
    with_session(&state, |s, _| Ok(s.metadata())).await
}

#[tauri::command]
async fn undo_edit(state: State<'_, AppState>) -> Result<SaveMetadata, String> {
    with_session_mut(&state, |s, _| {
        s.undo();
        Ok(s.metadata())
    })
    .await
}

#[tauri::command]
async fn discard_changes(state: State<'_, AppState>) -> Result<SaveMetadata, String> {
    with_session_mut(&state, |s, _| {
        s.discard();
        Ok(s.metadata())
    })
    .await
}

#[tauri::command]
async fn create_backup(state: State<'_, AppState>) -> Result<String, String> {
    with_session_mut(&state, |s, _| {
        let p = s.create_backup()?;
        Ok(p.to_string_lossy().to_string())
    })
    .await
}

#[tauri::command]
async fn write_save(state: State<'_, AppState>) -> Result<WriteReport, String> {
    with_session_mut(&state, |s, _| s.write()).await
}

#[tauri::command]
async fn get_slot_snapshot(state: State<'_, AppState>) -> Result<SlotSnapshot, String> {
    with_session(&state, domain::get_slot_snapshot).await
}

#[tauri::command]
async fn get_overview(state: State<'_, AppState>) -> Result<OverviewView, String> {
    with_session(&state, domain::get_overview).await
}

#[tauri::command]
async fn get_completion_world(state: State<'_, AppState>) -> Result<CompletionWorldView, String> {
    with_session(&state, domain::get_completion_world).await
}

#[tauri::command]
async fn get_missables(state: State<'_, AppState>) -> Result<MissablesView, String> {
    with_session(&state, domain::get_missables).await
}

#[tauri::command]
async fn get_quests(state: State<'_, AppState>) -> Result<QuestsView, String> {
    with_session(&state, domain::get_quests).await
}

#[tauri::command]
async fn get_weapons(state: State<'_, AppState>) -> Result<Vec<WeaponEntryView>, String> {
    with_session(&state, domain::get_weapons).await
}

#[tauri::command]
async fn get_gear(state: State<'_, AppState>) -> Result<Vec<GearEntryView>, String> {
    with_session(&state, domain::get_gear).await
}

#[tauri::command]
async fn get_inventory(state: State<'_, AppState>) -> Result<Vec<InventoryEntryView>, String> {
    with_session(&state, domain::get_inventory).await
}

#[tauri::command]
async fn get_raw_overview(state: State<'_, AppState>) -> Result<RawOverviewView, String> {
    with_session(&state, |s, _| domain::get_raw_overview(s)).await
}

#[tauri::command]
async fn get_raw_section(state: State<'_, AppState>, section: String) -> Result<String, String> {
    with_session(&state, move |s, _| domain::get_raw_section(s, &section)).await
}

#[tauri::command]
async fn set_player_resource(
    state: State<'_, AppState>,
    field: String,
    value: i64,
) -> Result<SaveMetadata, String> {
    with_session_mut(&state, move |s, _| {
        domain::set_player_resource(s, &field, value)?;
        Ok(s.metadata())
    })
    .await
}

#[tauri::command]
async fn set_game_option(
    state: State<'_, AppState>,
    field: String,
    value: Value,
) -> Result<SaveMetadata, String> {
    with_session_mut(&state, move |s, _| {
        domain::set_game_option(s, &field, value)?;
        Ok(s.metadata())
    })
    .await
}

#[tauri::command]
async fn mark_completion_entries(
    state: State<'_, AppState>,
    keys: Vec<String>,
) -> Result<SaveMetadata, String> {
    with_session_mut(&state, move |s, cat| {
        domain::mark_completion_entries(s, cat, &keys)?;
        Ok(s.metadata())
    })
    .await
}

#[tauri::command]
async fn apply_missable_fix(
    state: State<'_, AppState>,
    missable_id: String,
) -> Result<SaveMetadata, String> {
    with_session_mut(&state, move |s, cat| {
        domain::apply_missable_fix(s, cat, &missable_id)?;
        Ok(s.metadata())
    })
    .await
}

#[tauri::command]
async fn update_weapon(
    state: State<'_, AppState>,
    id: String,
    kind: String,
    level: i64,
    snap_soul: bool,
) -> Result<SaveMetadata, String> {
    with_session_mut(&state, move |s, _| {
        domain::update_weapon(s, &id, &kind, level, snap_soul)?;
        Ok(s.metadata())
    })
    .await
}

#[tauri::command]
async fn update_weapons_batch(
    state: State<'_, AppState>,
    updates: Vec<WeaponBatchUpdate>,
) -> Result<SaveMetadata, String> {
    with_session_mut(&state, move |s, _| {
        domain::update_weapons_batch(s, &updates)?;
        Ok(s.metadata())
    })
    .await
}

#[tauri::command]
async fn update_gear(
    state: State<'_, AppState>,
    id: String,
    kind: String,
    level: i64,
    max_charges: Option<i64>,
) -> Result<SaveMetadata, String> {
    with_session_mut(&state, move |s, _| {
        domain::update_gear(s, &id, &kind, level, max_charges)?;
        Ok(s.metadata())
    })
    .await
}

#[tauri::command]
async fn update_gear_batch(
    state: State<'_, AppState>,
    updates: Vec<GearBatchUpdate>,
) -> Result<SaveMetadata, String> {
    with_session_mut(&state, move |s, _| {
        domain::update_gear_batch(s, &updates)?;
        Ok(s.metadata())
    })
    .await
}

#[tauri::command]
async fn set_inventory_amount(
    state: State<'_, AppState>,
    id: String,
    amount: i64,
) -> Result<SaveMetadata, String> {
    with_session_mut(&state, move |s, _| {
        domain::set_inventory_amount(s, &id, amount)?;
        Ok(s.metadata())
    })
    .await
}

#[tauri::command]
async fn set_inventory_batch(
    state: State<'_, AppState>,
    updates: Vec<InventoryBatchUpdate>,
) -> Result<SaveMetadata, String> {
    with_session_mut(&state, move |s, _| {
        domain::set_inventory_batch(s, &updates)?;
        Ok(s.metadata())
    })
    .await
}

#[tauri::command]
async fn add_global_tag(state: State<'_, AppState>, tag: String) -> Result<SaveMetadata, String> {
    with_session_mut(&state, move |s, _| {
        domain::add_global_tag(s, &tag)?;
        Ok(s.metadata())
    })
    .await
}

#[tauri::command]
async fn remove_global_tag(
    state: State<'_, AppState>,
    tag: String,
) -> Result<SaveMetadata, String> {
    with_session_mut(&state, move |s, _| {
        domain::remove_global_tag(s, &tag)?;
        Ok(s.metadata())
    })
    .await
}

#[tauri::command]
fn close_request_cancelled(state: State<'_, AppState>) {
    state.clear_close_timer();
}

#[tauri::command]
fn close_window(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    state.clear_close_timer();
    state
        .session_status
        .store(SESSION_CLOSED, Ordering::Release);
    if let Some(window) = app.get_webview_window("main") {
        window.destroy().map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn show_close_fallback(app: AppHandle) {
    let state = app.state::<AppState>();
    if state.fallback_open.swap(true, Ordering::AcqRel) {
        return;
    }
    let handle = app.clone();
    app.dialog()
        .message("You have unsaved changes. Close without saving?")
        .title("Close PBZ Companion?")
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancelCustom(
            "Discard and close".into(),
            "Stay".into(),
        ))
        .show(move |discard| {
            let st = handle.state::<AppState>();
            st.fallback_open.store(false, Ordering::Release);
            st.clear_close_timer();
            if discard {
                if let Ok(mut guard) = st.session.lock() {
                    *guard = None;
                }
                sync_session_status(&st.session_status, None);
                if let Some(win) = handle.get_webview_window("main") {
                    let _ = win.destroy();
                }
            }
        });
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let config_dir = app
                .path()
                .app_config_dir()
                .unwrap_or_else(|_| PathBuf::from("."));
            let assets_dir = config_dir.join("game-assets");
            let loaded_settings = load_settings(&config_dir);
            let loaded_catalog = Arc::new(Catalog::load_from_dir(&assets_dir));
            app.manage(AppState {
                session: Arc::new(Mutex::new(None)),
                session_status: Arc::new(AtomicU8::new(SESSION_CLOSED)),
                catalog: loaded_catalog,
                settings: Arc::new(Mutex::new(loaded_settings)),
                config_dir,
                last_close_req: Mutex::new(None),
                fallback_open: AtomicBool::new(false),
            });
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let state = window.state::<AppState>();
                if !state.session_dirty() {
                    return;
                }
                api.prevent_close();
                if state.is_repeat_close() {
                    show_close_fallback(window.app_handle().clone());
                } else {
                    let _ = window.emit("window-close-requested", true);
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_app_info,
            get_settings,
            update_settings,
            scan_saves,
            open_save,
            close_save,
            select_slot,
            get_save_metadata,
            undo_edit,
            discard_changes,
            create_backup,
            write_save,
            get_slot_snapshot,
            get_overview,
            get_completion_world,
            get_missables,
            get_quests,
            get_weapons,
            get_gear,
            get_inventory,
            get_raw_overview,
            get_raw_section,
            set_player_resource,
            set_game_option,
            mark_completion_entries,
            apply_missable_fix,
            update_weapon,
            update_weapons_batch,
            update_gear,
            update_gear_batch,
            set_inventory_amount,
            set_inventory_batch,
            add_global_tag,
            remove_global_tag,
            close_request_cancelled,
            close_window,
        ])
        .run(tauri::generate_context!())
        .expect("error while running PBZ Companion");
}
