import type {
  LaueDetectorMode,
  LaueParams,
  PowderXRDParams,
  Scene3DOptions,
} from "./crystal";

export type AppTab = "3d" | "xrd" | "laue";
export type XrdTargetId = "cu" | "mo" | "co" | "cr" | "custom";

export interface XrdTargetPreset {
  id: Exclude<XrdTargetId, "custom">;
  label: string;
  ka1: number;
  ka2: number;
}

export const XRD_TARGET_PRESETS: XrdTargetPreset[] = [
  { id: "cu", label: "Cu Kα (1.5406 Å)", ka1: 1.540598, ka2: 1.544426 },
  { id: "mo", label: "Mo Kα (0.7093 Å)", ka1: 0.7093, ka2: 0.71359 },
  { id: "co", label: "Co Kα (1.7890 Å)", ka1: 1.78897, ka2: 1.79285 },
  { id: "cr", label: "Cr Kα (2.2897 Å)", ka1: 2.2897, ka2: 2.29361 },
];

export interface AppPreferences {
  defaultTab: AppTab;
  xrdTargetId: XrdTargetId;
  xrdWavelength: number;
  xrdWavelengthKa2: number;
  xrdKa2Ratio: number;
  laueMode: LaueDetectorMode;
  laueShowStereogram: boolean;
  laueStereogramOpacity: number; // 0.10 .. 1.00
  sceneShowPolyhedra: boolean;
  alwaysOnTop: boolean;
}

export const PREFERENCES_STORAGE_KEY = "crysrust-preferences";

export const FACTORY_PREFERENCES: AppPreferences = {
  defaultTab: "3d",
  xrdTargetId: "cu",
  xrdWavelength: 1.540598,
  xrdWavelengthKa2: 1.544426,
  xrdKa2Ratio: 0.5,
  laueMode: "back_reflection",
  laueShowStereogram: true,
  laueStereogramOpacity: 0.36,
  sceneShowPolyhedra: true,
  alwaysOnTop: false,
};

export function detectXrdTargetId(wavelength: number): XrdTargetId {
  const match = XRD_TARGET_PRESETS.find(
    (p) => Math.abs(p.ka1 - wavelength) < 1e-3
  );
  return match ? match.id : "custom";
}

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(min, Math.min(max, value))
    : fallback;
}

export function loadPreferences(): AppPreferences {
  if (typeof window === "undefined") {
    return { ...FACTORY_PREFERENCES };
  }
  try {
    const raw = localStorage.getItem(PREFERENCES_STORAGE_KEY);
    if (!raw) return { ...FACTORY_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<Record<keyof AppPreferences, unknown>>;
    const defaultTab: AppTab =
      parsed.defaultTab === "3d" || parsed.defaultTab === "xrd" || parsed.defaultTab === "laue"
        ? parsed.defaultTab
        : FACTORY_PREFERENCES.defaultTab;
    const xrdTargetId: XrdTargetId =
      parsed.xrdTargetId === "cu" ||
      parsed.xrdTargetId === "mo" ||
      parsed.xrdTargetId === "co" ||
      parsed.xrdTargetId === "cr" ||
      parsed.xrdTargetId === "custom"
        ? parsed.xrdTargetId
        : FACTORY_PREFERENCES.xrdTargetId;
    const xrdWavelength = clampFinite(
      parsed.xrdWavelength,
      FACTORY_PREFERENCES.xrdWavelength,
      0.05,
      20
    );
    const xrdWavelengthKa2 = clampFinite(
      parsed.xrdWavelengthKa2,
      FACTORY_PREFERENCES.xrdWavelengthKa2,
      0.05,
      20
    );
    const xrdKa2Ratio = clampFinite(
      parsed.xrdKa2Ratio,
      FACTORY_PREFERENCES.xrdKa2Ratio,
      0,
      1
    );
    const laueMode: LaueDetectorMode =
      parsed.laueMode === "back_reflection" || parsed.laueMode === "transmission"
        ? parsed.laueMode
        : FACTORY_PREFERENCES.laueMode;
    const laueShowStereogram =
      typeof parsed.laueShowStereogram === "boolean"
        ? parsed.laueShowStereogram
        : FACTORY_PREFERENCES.laueShowStereogram;
    const laueStereogramOpacity = clampFinite(
      parsed.laueStereogramOpacity,
      FACTORY_PREFERENCES.laueStereogramOpacity,
      0.1,
      1.0
    );
    const sceneShowPolyhedra =
      typeof parsed.sceneShowPolyhedra === "boolean"
        ? parsed.sceneShowPolyhedra
        : FACTORY_PREFERENCES.sceneShowPolyhedra;
    const alwaysOnTop =
      typeof parsed.alwaysOnTop === "boolean"
        ? parsed.alwaysOnTop
        : FACTORY_PREFERENCES.alwaysOnTop;

    return {
      defaultTab,
      xrdTargetId,
      xrdWavelength,
      xrdWavelengthKa2,
      xrdKa2Ratio,
      laueMode,
      laueShowStereogram,
      laueStereogramOpacity,
      sceneShowPolyhedra,
      alwaysOnTop,
    };
  } catch {
    return { ...FACTORY_PREFERENCES };
  }
}

export function savePreferences(prefs: AppPreferences): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export function buildDefaultSceneOptions(prefs: AppPreferences): Scene3DOptions {
  return {
    supercell: [1, 1, 1],
    bond_factor: 1.18,
    show_polyhedra: prefs.sceneShowPolyhedra,
    poly_min_coord: 4,
  };
}

export function buildDefaultXrdParams(prefs: AppPreferences): PowderXRDParams {
  return {
    wavelength: prefs.xrdWavelength,
    wavelength_ka2: prefs.xrdKa2Ratio > 0 ? prefs.xrdWavelengthKa2 : null,
    ka2_ratio: prefs.xrdKa2Ratio,
    two_theta_min: 10,
    two_theta_max: 90,
    step: 0.05,
    profile: "pseudo_voigt",
    eta: 0.5,
    caglioti_u: 0.01,
    caglioti_v: -0.005,
    caglioti_w: 0.025,
    march_dollase_r: 1.0,
    march_dollase_hkl: [0, 0, 1],
    monochromator_angle: 0.0,
  };
}

export function buildDefaultLaueParams(prefs: AppPreferences): LaueParams {
  return {
    mode: prefs.laueMode,
    lambda_min: 0.5,
    lambda_max: 2.5,
    d_min: 0.6,
    detector_distance_mm: 35,
    detector_width_mm: 180,
    detector_height_mm: 140,
    zone_axis: [0, 0, 1],
    tilt_x_deg: 0,
    tilt_y_deg: 0,
    spin_z_deg: 0,
    max_hkl: 12,
    orientation_quat: null,
    polarized: true,
    zone_axis_reciprocal: false,
  };
}
