import { version } from "../../package.json";
import { invoke } from "@tauri-apps/api/core";
import type {
  CrystalStructure,
  LaueParams,
  LaueResult,
  PowderXRDParams,
  PowderXRDResult,
  SampleInfo,
  Scene3D,
  Scene3DOptions,
} from "../types/crystal";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function listSamples(): Promise<SampleInfo[]> {
  return invoke<SampleInfo[]>("cmd_list_samples");
}

export async function loadSample(id: string): Promise<CrystalStructure> {
  return invoke<CrystalStructure>("cmd_load_sample", { id });
}

export async function parseStructure(
  content: string,
  filename?: string
): Promise<CrystalStructure[]> {
  return invoke<CrystalStructure[]>("cmd_parse_structure", {
    content,
    filename: filename ?? null,
  });
}

export async function loadStructureFromPath(
  path: string
): Promise<{ structures: CrystalStructure[]; filename: string }> {
  return invoke<{ structures: CrystalStructure[]; filename: string }>(
    "cmd_load_structure_from_path",
    { path }
  );
}

export async function exportStructure(
  structure: CrystalStructure,
  format: "cif" | "cmtx"
): Promise<string> {
  return invoke<string>("cmd_export_structure", { structure, format });
}

export async function buildScene3D(
  structure: CrystalStructure,
  options: Scene3DOptions
): Promise<Scene3D> {
  return invoke<Scene3D>("cmd_build_scene_3d", { structure, options });
}

export async function simulatePowderXRD(
  structure: CrystalStructure,
  params: PowderXRDParams
): Promise<PowderXRDResult> {
  return invoke<PowderXRDResult>("cmd_simulate_powder_xrd", {
    structure,
    params,
  });
}

export async function simulateLaue(
  structure: CrystalStructure,
  params: LaueParams
): Promise<LaueResult> {
  return invoke<LaueResult>("cmd_simulate_laue", { structure, params });
}

export async function setWindowIcon(themeId: string): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke<void>("cmd_set_window_icon", { themeId });
}

export async function getAppVersion(): Promise<string> {
  if (!isTauriRuntime()) return version;
  return invoke<string>("cmd_get_app_version");
}

export async function openExternalUrl(url: string): Promise<void> {
  if (!isTauriRuntime()) {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  return invoke<void>("cmd_open_external_url", { url });
}
