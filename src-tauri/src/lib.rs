use crysrust_core::{
    build_scene_3d, export_cif, export_cmtx, list_samples, load_sample, parse_auto_all, simulate_laue,
    simulate_powder_xrd, CrystalStructure, LaueParams, LaueResult, PowderXRDParams,
    PowderXRDResult, SampleInfo, Scene3D, Scene3DOptions,
};
use std::path::{Path, PathBuf};
use tauri::{Manager, WebviewWindowBuilder};

#[tauri::command]
fn cmd_list_samples() -> Vec<SampleInfo> {
    list_samples()
}

#[tauri::command]
fn cmd_load_sample(id: String) -> Result<CrystalStructure, String> {
    load_sample(&id).map_err(|e| e.to_string())
}

#[derive(serde::Serialize)]
struct LoadedStructureFile {
    structures: Vec<CrystalStructure>,
    filename: String,
}

#[tauri::command]
fn cmd_parse_structure(
    content: String,
    filename: Option<String>,
) -> Result<Vec<CrystalStructure>, String> {
    parse_auto_all(&content, filename.as_deref()).map_err(|e| e.to_string())
}

#[tauri::command]
fn cmd_load_structure_from_path(path: String) -> Result<LoadedStructureFile, String> {
    let file_path = Path::new(&path);
    let ext = file_path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();

    if !matches!(ext.as_str(), "cif" | "mcif" | "cmtx" | "txt") {
        return Err(format!(
            "Unsupported file type '.{}'. Please drop a .cif, .mcif, or .cmtx file.",
            if ext.is_empty() { "(none)" } else { &ext }
        ));
    }

    let bytes = std::fs::read(file_path)
        .map_err(|e| format!("Failed to read '{}': {}", file_path.display(), e))?;
    // Match File.text() when legacy exports contain non-UTF8 comments.
    let content = String::from_utf8_lossy(&bytes);
    let filename = file_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("structure.cif")
        .to_string();
    let structures = parse_auto_all(&content, Some(&filename)).map_err(|e| e.to_string())?;
    Ok(LoadedStructureFile {
        structures,
        filename,
    })
}

#[tauri::command]
fn cmd_export_structure(structure: CrystalStructure, format: String) -> Result<String, String> {
    match format.to_ascii_lowercase().as_str() {
        "cif" => Ok(export_cif(&structure)),
        "cmtx" => Ok(export_cmtx(&structure)),
        other => Err(format!("Unsupported export format '{}'", other)),
    }
}

#[test]
fn import_commands_and_json_preserve_separate_blocks_and_tensors() {
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../crates/crysrust-core/tests/mono.cif");
    let loaded = cmd_load_structure_from_path(path.to_string_lossy().into_owned()).unwrap();
    assert_eq!(loaded.filename, "mono.cif");
    let text = format!("{}\n{}", include_str!("../../crates/crysrust-core/tests/mono.cif"),
        crysrust_core::samples::SILICON_CIF);
    let blocks = cmd_parse_structure(text, Some("multiple.cif".into())).unwrap();
    let wire = serde_json::to_string(&blocks).unwrap();
    let from_ui: Vec<CrystalStructure> = serde_json::from_str(&wire).unwrap();
    assert_eq!(from_ui.len(), 2);
    assert_eq!(from_ui[1].sites.len(), 1);
    let original = loaded.structures[0].sites[0].u_ani.unwrap();
    for format in ["cif", "cmtx"] {
        let exported = cmd_export_structure(from_ui[0].clone(), format.into()).unwrap();
        let copy = cmd_parse_structure(exported, Some(format!("copy.{format}"))).unwrap();
        assert_eq!(copy[0].sites[0].u_ani.unwrap(), original);
    }
}

#[tauri::command]
fn cmd_build_scene_3d(
    structure: CrystalStructure,
    options: Scene3DOptions,
) -> Result<Scene3D, String> {
    build_scene_3d(&structure, &options).map_err(|e| e.to_string())
}

#[tauri::command]
fn cmd_simulate_powder_xrd(
    structure: CrystalStructure,
    params: PowderXRDParams,
) -> Result<PowderXRDResult, String> {
    simulate_powder_xrd(&structure, &params).map_err(|e| e.to_string())
}

#[tauri::command]
fn cmd_simulate_laue(
    structure: CrystalStructure,
    params: LaueParams,
) -> Result<LaueResult, String> {
    simulate_laue(&structure, &params).map_err(|e| e.to_string())
}

fn dir_is_writable(dir: &Path) -> bool {
    if std::fs::create_dir_all(dir).is_err() {
        return false;
    }
    let probe = dir.join(".crysrust_write_probe");
    match std::fs::write(&probe, b"ok") {
        Ok(_) => {
            let _ = std::fs::remove_file(&probe);
            true
        }
        Err(_) => false,
    }
}

fn pick_writable_webview_dir(app: &tauri::App) -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Some(custom) = std::env::var_os("WEBVIEW2_USER_DATA_FOLDER") {
        if !custom.is_empty() {
            candidates.push(PathBuf::from(custom));
        }
    }
    if let Ok(local_data) = app.path().app_local_data_dir() {
        candidates.push(local_data.join("webview"));
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            candidates.push(parent.join(".crysrust-webview2"));
        }
    }
    candidates.push(std::env::temp_dir().join("crysrust-webview2"));

    candidates.into_iter().find(|dir| dir_is_writable(dir))
}

const LOGO_NORDIC: &[u8] = include_bytes!("../../public/logos/nordic-light.png");
const LOGO_OBSIDIAN: &[u8] = include_bytes!("../../public/logos/obsidian-rust.png");
const LOGO_ALABASTER: &[u8] = include_bytes!("../../public/logos/alabaster-paper.png");

fn logo_bytes_for_theme(theme_id: &str) -> &'static [u8] {
    match theme_id {
        "obsidian-rust" => LOGO_OBSIDIAN,
        "alabaster-paper" => LOGO_ALABASTER,
        _ => LOGO_NORDIC,
    }
}

#[tauri::command]
fn cmd_set_window_icon(window: tauri::Window, theme_id: String) -> Result<(), String> {
    let img = tauri::image::Image::from_bytes(logo_bytes_for_theme(&theme_id))
        .map_err(|e| e.to_string())?;
    window.set_icon(img).map_err(|e| e.to_string())
}

#[tauri::command]
fn cmd_get_app_version(app: tauri::AppHandle) -> String {
    app.package_info().version.to_string()
}

fn is_supported_link(url: &str) -> bool {
    matches!(
        url,
        "https://github.com/1CoreBrain/crysrust"
            | "https://github.com/1CoreBrain/crysrust/issues"
            | "https://github.com/1CoreBrain/crysrust/releases"
            | "https://github.com/sponsors/1CoreBrain"
            | "https://ko-fi.com/onecorebrain"
    ) || url
        .strip_prefix("https://github.com/1CoreBrain/crysrust/releases/tag/")
        .is_some_and(|tag| !tag.is_empty() && !tag.contains(char::is_control))
}

#[cfg(target_os = "windows")]
async fn open_url_windows(url: &str) -> Result<(), String> {
    use windows::{core::HSTRING, Foundation::Uri, System::Launcher};

    // Let Windows activate the default browser. Launching Edge directly via
    // ShellExecuteW can trigger a spurious elevation prompt in an existing session.
    let uri = Uri::CreateUri(&HSTRING::from(url)).map_err(|e| e.to_string())?;
    let launched = Launcher::LaunchUriAsync(&uri)
        .map_err(|e| e.to_string())?
        .await
        .map_err(|e| e.to_string())?;
    if !launched {
        return Err("Windows could not open the default browser.".into());
    }
    Ok(())
}

#[tauri::command]
async fn cmd_open_external_url(url: String) -> Result<(), String> {
    if !is_supported_link(&url) {
        return Err("Unsupported external URL".into());
    }
    #[cfg(target_os = "windows")]
    {
        open_url_windows(&url).await
    }
    #[cfg(not(target_os = "windows"))]
    {
        open::that_detached(&url).map_err(|e| e.to_string())
    }
}

#[cfg(test)]
mod link_tests {
    use super::*;

    #[test]
    fn supports_menu_donations_and_releases() {
        for url in [
            "https://github.com/1CoreBrain/crysrust/issues",
            "https://ko-fi.com/onecorebrain",
            "https://github.com/sponsors/1CoreBrain",
            "https://github.com/1CoreBrain/crysrust",
            "https://github.com/1CoreBrain/crysrust/releases",
            "https://github.com/1CoreBrain/crysrust/releases/tag/v0.2.3",
        ] {
            assert!(is_supported_link(url), "{url}");
        }
    }

    #[test]
    fn rejects_unrelated_links_and_malformed_tags() {
        for url in [
            "file:///C:/example",
            "http://ko-fi.com/onecorebrain",
            "https://github.com/1CoreBrain/crysrust-other",
            "https://github.com/sponsors/1CoreBrain2",
            "https://ko-fi.com/onecorebrain2",
            "https://github.com/1CoreBrain/crysrust/releases/tag/",
            "https://github.com/1CoreBrain/crysrust/releases/tag/v1\0bad",
        ] {
            assert!(!is_supported_link(url), "{url}");
        }
    }

    #[cfg(target_os = "windows")]
    #[test]
    #[ignore = "opens the issues page in the desktop user's default browser"]
    fn launch_issues_page() {
        let url = "https://github.com/1CoreBrain/crysrust/issues";
        tauri::async_runtime::block_on(cmd_open_external_url(url.into())).unwrap();
    }
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
struct SavedWindowState {
    width: f64,
    height: f64,
    #[serde(default)]
    maximized: bool,
}

fn load_window_state(path: &Path) -> Option<SavedWindowState> {
    let raw = std::fs::read_to_string(path).ok()?;
    let state: SavedWindowState = serde_json::from_str(&raw).ok()?;
    if state.width.is_finite()
        && state.height.is_finite()
        && (400.0..=7680.0).contains(&state.width)
        && (300.0..=4320.0).contains(&state.height)
    {
        Some(state)
    } else {
        None
    }
}

fn save_window_state(path: &Path, state: &SavedWindowState) {
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string_pretty(state) {
        let _ = std::fs::write(path, json);
    }
}

fn pick_window_state_path(app: &tauri::App, webview_dir: Option<&Path>) -> Option<PathBuf> {
    if let Ok(local_data) = app.path().app_local_data_dir() {
        if dir_is_writable(&local_data) {
            return Some(local_data.join("window-state.json"));
        }
    }
    if let Some(wv) = webview_dir {
        if dir_is_writable(wv) {
            return Some(wv.join("window-state.json"));
        }
    }
    let tmp = std::env::temp_dir().join("crysrust-state");
    if dir_is_writable(&tmp) {
        return Some(tmp.join("window-state.json"));
    }
    None
}

#[cfg(any(windows, test))]
fn language_from_id(id: &str) -> Option<&'static str> {
    match id {
        "1033" => Some("en"),
        "2052" => Some("zh-CN"),
        _ => None,
    }
}

#[test]
fn only_supported_installer_languages_are_accepted() {
    assert_eq!(language_from_id("1033"), Some("en"));
    assert_eq!(language_from_id("2052"), Some("zh-CN"));
    assert_eq!(language_from_id(""), None);
    assert_eq!(language_from_id("20520"), None);
    assert_eq!(language_from_id("1036"), None);
}

#[cfg(windows)]
fn installer_language(identifier: &str) -> Option<&'static str> {
    use std::io::Read;

    // A failed registry write can leave an older value behind. NSIS removes
    // the fallback file as soon as it can save the selection in HKCU again.
    let fallback = std::env::current_exe().ok().and_then(|exe| {
        let file = std::fs::File::open(exe.with_file_name("crysrust-install-language.txt")).ok()?;
        let mut id = String::new();
        file.take(5).read_to_string(&mut id).ok()?;
        language_from_id(&id)
    });
    fallback.or_else(|| {
        let key = windows_registry::CURRENT_USER
            .open(format!(r"Software\{identifier}"))
            .ok()?;
        language_from_id(&key.get_string("Installer Language").ok()?)
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default().plugin(tauri_plugin_process::init());
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_updater::Builder::new().build());

    builder
        .setup(|app| {
            let data_dir = pick_writable_webview_dir(app);
            let state_path = pick_window_state_path(app, data_dir.as_deref());
            let saved_state = state_path.as_deref().and_then(load_window_state);

            if let Some(mut win_cfg) = app.config().app.windows.first().cloned() {
                let initial_state = saved_state.clone().unwrap_or(SavedWindowState {
                    width: win_cfg.width,
                    height: win_cfg.height,
                    maximized: win_cfg.maximized,
                });

                if let Some(ref s) = saved_state {
                    win_cfg.width = s.width;
                    win_cfg.height = s.height;
                    win_cfg.maximized = s.maximized;
                }

                let mut builder = WebviewWindowBuilder::from_config(app.handle(), &win_cfg)?;
                // Supply only known locale codes before React renders its first frame.
                #[cfg(windows)]
                if let Some(language) = installer_language(&app.config().identifier) {
                    builder = builder.initialization_script(format!(
                        "window.__CRYSRUST_INSTALL_LANGUAGE__ = '{language}';"
                    ));
                }
                if let Some(dir) = data_dir {
                    builder = builder.data_directory(dir);
                }
                let win = builder.build()?;
                if let Some(ref s) = saved_state {
                    if !s.maximized {
                        let _ = win.set_size(tauri::LogicalSize::new(s.width, s.height));
                    }
                }
                if let Ok(img) = tauri::image::Image::from_bytes(LOGO_ALABASTER) {
                    let _ = win.set_icon(img);
                }

                if let Some(path) = state_path {
                    let tracked = std::sync::Arc::new(std::sync::Mutex::new(initial_state));
                    let win_handle = win.clone();
                    win.on_window_event(move |event| match event {
                        tauri::WindowEvent::Resized(phys_size) => {
                            if phys_size.width == 0 || phys_size.height == 0 {
                                return;
                            }
                            if win_handle.is_minimized().unwrap_or(false) {
                                return;
                            }
                            let is_max = win_handle.is_maximized().unwrap_or(false);
                            if let Ok(mut st) = tracked.lock() {
                                st.maximized = is_max;
                                if !is_max {
                                    let scale = win_handle.scale_factor().unwrap_or(1.0).max(0.5);
                                    let lw = (phys_size.width as f64 / scale).round();
                                    let lh = (phys_size.height as f64 / scale).round();
                                    if (400.0..=7680.0).contains(&lw)
                                        && (300.0..=4320.0).contains(&lh)
                                    {
                                        st.width = lw;
                                        st.height = lh;
                                    }
                                }
                                save_window_state(&path, &st);
                            }
                        }
                        tauri::WindowEvent::CloseRequested { .. }
                        | tauri::WindowEvent::Destroyed => {
                            if let Ok(st) = tracked.lock() {
                                save_window_state(&path, &st);
                            }
                        }
                        _ => {}
                    });
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            cmd_list_samples,
            cmd_load_sample,
            cmd_parse_structure,
            cmd_load_structure_from_path,
            cmd_export_structure,
            cmd_build_scene_3d,
            cmd_simulate_powder_xrd,
            cmd_simulate_laue,
            cmd_set_window_icon,
            cmd_get_app_version,
            cmd_open_external_url,
        ])
        .run(tauri::generate_context!())
        .expect("error while running CrysRust Tauri application");
}
