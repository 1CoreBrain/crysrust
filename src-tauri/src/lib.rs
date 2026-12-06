use crysrust_core::{
    build_scene_3d, export_cif, export_cmtx, list_samples, load_sample, parse_auto, simulate_laue,
    simulate_powder_xrd, CrystalStructure, LaueParams, LaueResult, PowderXRDParams,
    PowderXRDResult, SampleInfo, Scene3D, Scene3DOptions,
};

#[tauri::command]
fn cmd_list_samples() -> Vec<SampleInfo> {
    list_samples()
}

#[tauri::command]
fn cmd_load_sample(id: String) -> Result<CrystalStructure, String> {
    load_sample(&id).map_err(|e| e.to_string())
}

#[tauri::command]
fn cmd_parse_structure(
    content: String,
    filename: Option<String>,
) -> Result<CrystalStructure, String> {
    parse_auto(&content, filename.as_deref()).map_err(|e| e.to_string())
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            cmd_list_samples,
            cmd_load_sample,
            cmd_parse_structure,
            cmd_export_structure,
            cmd_build_scene_3d,
            cmd_simulate_powder_xrd,
            cmd_simulate_laue,
        ])
        .run(tauri::generate_context!())
        .expect("error while running CrysRust Tauri application");
}
