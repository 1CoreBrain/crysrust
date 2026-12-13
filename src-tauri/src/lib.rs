use crysrust_core::{
    build_scene_3d, export_cif, export_cmtx, list_samples, load_sample, parse_auto, simulate_laue,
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
    structure: CrystalStructure,
    filename: String,
}

#[tauri::command]
fn cmd_parse_structure(
    content: String,
    filename: Option<String>,
) -> Result<CrystalStructure, String> {
    parse_auto(&content, filename.as_deref()).map_err(|e| e.to_string())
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

    let content = std::fs::read_to_string(file_path)
        .map_err(|e| format!("Failed to read '{}': {}", file_path.display(), e))?;
    let filename = file_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("structure.cif")
        .to_string();
    let structure = parse_auto(&content, Some(&filename)).map_err(|e| e.to_string())?;
    Ok(LoadedStructureFile {
        structure,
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

#[tauri::command]
fn cmd_open_external_url(url: String) -> Result<(), String> {
    let allowed = url.starts_with("https://github.com/1CoreBrain/crysrust")
        || url.starts_with("https://github.com/sponsors/1CoreBrain")
        || url.starts_with("https://ko-fi.com/onecorebrain");
    if !allowed {
        return Err("Unsupported external URL".to_string());
    }
    #[cfg(target_os = "windows")]
    let status = std::process::Command::new("rundll32")
        .args(["url.dll,FileProtocolHandler", &url])
        .spawn();
    #[cfg(target_os = "macos")]
    let status = std::process::Command::new("open").arg(&url).spawn();
    #[cfg(all(unix, not(target_os = "macos")))]
    let status = std::process::Command::new("xdg-open").arg(&url).spawn();

    status.map(|_| ()).map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default().plugin(tauri_plugin_process::init());
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_updater::Builder::new().build());

    builder
        .setup(|app| {
            let data_dir = pick_writable_webview_dir(app);
            if let Some(win_cfg) = app.config().app.windows.first().cloned() {
                let mut builder = WebviewWindowBuilder::from_config(app.handle(), &win_cfg)?;
                if let Some(dir) = data_dir {
                    builder = builder.data_directory(dir);
                }
                let win = builder.build()?;
                if let Ok(img) = tauri::image::Image::from_bytes(LOGO_ALABASTER) {
                    let _ = win.set_icon(img);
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
