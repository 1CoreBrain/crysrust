import type {
  LaueDetectorMode,
  LaueParams,
  PowderXRDParams,
  ProfileType,
  Scene3DOptions,
} from "./crystal";

export type AppTab = "3d" | "xrd" | "laue";
export type XrdTargetId = "cu" | "mo" | "co" | "cr" | "custom";
export type AxisMode = "two_theta" | "d_spacing" | "q";

export const SECTION_LABELS: Record<AppTab, string> = {
  "3d": "3D Structure",
  xrd: "Powder XRD",
  laue: "Single-Crystal Laue",
};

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

export interface Structure3DDefaults {
  supercell: [number, number, number];
  bond_factor: number;
  show_polyhedra: boolean;
  showCell: boolean;
  showBonds: boolean;
}

export interface PowderXRDDefaults {
  wavelength: number;
  wavelength_ka2: number | null;
  ka2_ratio: number;
  two_theta_min: number;
  two_theta_max: number;
  step: number;
  profile: ProfileType;
  eta: number;
  caglioti_u: number;
  caglioti_v: number;
  caglioti_w: number;
  march_dollase_r: number;
  march_dollase_hkl: [number, number, number];
  monochromator_angle: number;
  axis: AxisMode;
}

export interface LaueDetectorDisplaySettings {
  spotSize: number; // multiplier 0.4 .. 2.5
  saturation: number; // 5 .. 100
  gamma: number; // 0.3 .. 4.0
  show000: boolean;
  intensity000: number; // % (e.g., 400)
}

export interface LaueDefaults {
  mode: LaueDetectorMode;
  lambda_min: number;
  lambda_max: number;
  d_min: number;
  detector_distance_mm: number;
  detector_width_mm: number;
  detector_height_mm: number;
  zone_axis: [number, number, number];
  tilt_x_deg: number;
  tilt_y_deg: number;
  spin_z_deg: number;
  max_hkl: number;
  polarized: boolean;
  zone_axis_reciprocal: boolean;
  spotSize: number;
  saturation: number;
  gamma: number;
  show000: boolean;
  intensity000: number;
  showLabels: boolean;
  showStereogram: boolean;
  stereogramOpacity: number;
}

export interface AppPreferences {
  alwaysOnTop: boolean;
  structure3d: Structure3DDefaults;
  powderXrd: PowderXRDDefaults;
  laue: LaueDefaults;
}

export const PREFERENCES_STORAGE_KEY = "crysrust-preferences";

export const FACTORY_STRUCTURE_3D: Structure3DDefaults = {
  supercell: [1, 1, 1],
  bond_factor: 1.18,
  show_polyhedra: true,
  showCell: true,
  showBonds: true,
};

export const FACTORY_POWDER_XRD: PowderXRDDefaults = {
  wavelength: 1.540598,
  wavelength_ka2: 1.544426,
  ka2_ratio: 0.5,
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
  axis: "two_theta",
};

export const FACTORY_LAUE: LaueDefaults = {
  mode: "back_reflection",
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
  polarized: true,
  zone_axis_reciprocal: false,
  spotSize: 1.0,
  saturation: 100,
  gamma: 2.0,
  show000: false,
  intensity000: 400,
  showLabels: true,
  showStereogram: true,
  stereogramOpacity: 0.36,
};

export const FACTORY_PREFERENCES: AppPreferences = {
  alwaysOnTop: false,
  structure3d: { ...FACTORY_STRUCTURE_3D, supercell: [...FACTORY_STRUCTURE_3D.supercell] },
  powderXrd: {
    ...FACTORY_POWDER_XRD,
    march_dollase_hkl: [...FACTORY_POWDER_XRD.march_dollase_hkl],
  },
  laue: { ...FACTORY_LAUE, zone_axis: [...FACTORY_LAUE.zone_axis] },
};

export function cloneFactoryPreferences(): AppPreferences {
  return {
    alwaysOnTop: FACTORY_PREFERENCES.alwaysOnTop,
    structure3d: { ...FACTORY_STRUCTURE_3D, supercell: [...FACTORY_STRUCTURE_3D.supercell] },
    powderXrd: {
      ...FACTORY_POWDER_XRD,
      march_dollase_hkl: [...FACTORY_POWDER_XRD.march_dollase_hkl],
    },
    laue: { ...FACTORY_LAUE, zone_axis: [...FACTORY_LAUE.zone_axis] },
  };
}

export function detectXrdTargetId(wavelength: number): XrdTargetId {
  const match = XRD_TARGET_PRESETS.find((p) => Math.abs(p.ka1 - wavelength) < 1e-3);
  return match ? match.id : "custom";
}

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(min, Math.min(max, value))
    : fallback;
}

function boolOr(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function tuple3Or(
  value: unknown,
  fallback: [number, number, number],
  min?: number,
  max?: number
): [number, number, number] {
  if (!Array.isArray(value) || value.length !== 3) return [...fallback];
  const out = value.map((v, i) => {
    if (typeof v !== "number" || !Number.isFinite(v)) return fallback[i];
    let n = v;
    if (min !== undefined) n = Math.max(min, n);
    if (max !== undefined) n = Math.min(max, n);
    return n;
  });
  return [out[0], out[1], out[2]];
}

export function loadPreferences(): AppPreferences {
  if (typeof window === "undefined") {
    return cloneFactoryPreferences();
  }
  try {
    const raw = localStorage.getItem(PREFERENCES_STORAGE_KEY);
    if (!raw) return cloneFactoryPreferences();
    const parsed = JSON.parse(raw) as Record<string, unknown>;

    const s3 = (parsed.structure3d ?? {}) as Record<string, unknown>;
    const xrd = (parsed.powderXrd ?? {}) as Record<string, unknown>;
    const laue = (parsed.laue ?? {}) as Record<string, unknown>;

    // Backward compatibility with v0.2.0 flat preference keys
    const legacyShowPoly =
      typeof parsed.sceneShowPolyhedra === "boolean" ? parsed.sceneShowPolyhedra : undefined;
    const legacyXrdWl =
      typeof parsed.xrdWavelength === "number" ? parsed.xrdWavelength : undefined;
    const legacyXrdKa2 =
      typeof parsed.xrdWavelengthKa2 === "number" ? parsed.xrdWavelengthKa2 : undefined;
    const legacyXrdRatio =
      typeof parsed.xrdKa2Ratio === "number" ? parsed.xrdKa2Ratio : undefined;
    const legacyLaueMode =
      parsed.laueMode === "back_reflection" || parsed.laueMode === "transmission"
        ? parsed.laueMode
        : undefined;
    const legacyShowStereo =
      typeof parsed.laueShowStereogram === "boolean" ? parsed.laueShowStereogram : undefined;
    const legacyStereoOp =
      typeof parsed.laueStereogramOpacity === "number" ? parsed.laueStereogramOpacity : undefined;

    const profile: ProfileType =
      xrd.profile === "pseudo_voigt" || xrd.profile === "gaussian" || xrd.profile === "lorentzian"
        ? xrd.profile
        : FACTORY_POWDER_XRD.profile;

    const axis: AxisMode =
      xrd.axis === "two_theta" || xrd.axis === "d_spacing" || xrd.axis === "q"
        ? xrd.axis
        : FACTORY_POWDER_XRD.axis;

    const laueMode: LaueDetectorMode =
      laue.mode === "back_reflection" || laue.mode === "transmission"
        ? laue.mode
        : (legacyLaueMode ?? FACTORY_LAUE.mode);

    const ka2Val =
      xrd.wavelength_ka2 === null
        ? null
        : clampFinite(
            xrd.wavelength_ka2 ?? legacyXrdKa2,
            FACTORY_POWDER_XRD.wavelength_ka2 ?? 1.544426,
            0.05,
            20
          );

    return {
      alwaysOnTop: boolOr(parsed.alwaysOnTop, FACTORY_PREFERENCES.alwaysOnTop),
      structure3d: {
        supercell: tuple3Or(s3.supercell, FACTORY_STRUCTURE_3D.supercell, 1, 4),
        bond_factor: clampFinite(s3.bond_factor, FACTORY_STRUCTURE_3D.bond_factor, 0.8, 1.5),
        show_polyhedra: boolOr(
          s3.show_polyhedra ?? legacyShowPoly,
          FACTORY_STRUCTURE_3D.show_polyhedra
        ),
        showCell: boolOr(s3.showCell, FACTORY_STRUCTURE_3D.showCell),
        showBonds: boolOr(s3.showBonds, FACTORY_STRUCTURE_3D.showBonds),
      },
      powderXrd: {
        wavelength: clampFinite(
          xrd.wavelength ?? legacyXrdWl,
          FACTORY_POWDER_XRD.wavelength,
          0.05,
          20
        ),
        wavelength_ka2: ka2Val,
        ka2_ratio: clampFinite(
          xrd.ka2_ratio ?? legacyXrdRatio,
          FACTORY_POWDER_XRD.ka2_ratio,
          0,
          1
        ),
        two_theta_min: clampFinite(xrd.two_theta_min, FACTORY_POWDER_XRD.two_theta_min, 2, 150),
        two_theta_max: clampFinite(xrd.two_theta_max, FACTORY_POWDER_XRD.two_theta_max, 15, 170),
        step: clampFinite(xrd.step, FACTORY_POWDER_XRD.step, 0.005, 1),
        profile,
        eta: clampFinite(xrd.eta, FACTORY_POWDER_XRD.eta, 0, 1),
        caglioti_u: clampFinite(xrd.caglioti_u, FACTORY_POWDER_XRD.caglioti_u, -1, 5),
        caglioti_v: clampFinite(xrd.caglioti_v, FACTORY_POWDER_XRD.caglioti_v, -1, 5),
        caglioti_w: clampFinite(xrd.caglioti_w, FACTORY_POWDER_XRD.caglioti_w, 0.002, 0.25),
        march_dollase_r: clampFinite(
          xrd.march_dollase_r,
          FACTORY_POWDER_XRD.march_dollase_r,
          0.3,
          2.0
        ),
        march_dollase_hkl: tuple3Or(xrd.march_dollase_hkl, FACTORY_POWDER_XRD.march_dollase_hkl),
        monochromator_angle: clampFinite(
          xrd.monochromator_angle,
          FACTORY_POWDER_XRD.monochromator_angle,
          0,
          90
        ),
        axis,
      },
      laue: {
        mode: laueMode,
        lambda_min: clampFinite(laue.lambda_min, FACTORY_LAUE.lambda_min, 0.1, 5),
        lambda_max: clampFinite(laue.lambda_max, FACTORY_LAUE.lambda_max, 0.5, 8),
        d_min: clampFinite(laue.d_min, FACTORY_LAUE.d_min, 0.25, 4.0),
        detector_distance_mm: clampFinite(
          laue.detector_distance_mm,
          FACTORY_LAUE.detector_distance_mm,
          15,
          100
        ),
        detector_width_mm: clampFinite(
          laue.detector_width_mm,
          FACTORY_LAUE.detector_width_mm,
          20,
          500
        ),
        detector_height_mm: clampFinite(
          laue.detector_height_mm,
          FACTORY_LAUE.detector_height_mm,
          20,
          500
        ),
        zone_axis: tuple3Or(laue.zone_axis, FACTORY_LAUE.zone_axis),
        tilt_x_deg: clampFinite(laue.tilt_x_deg, FACTORY_LAUE.tilt_x_deg, -180, 180),
        tilt_y_deg: clampFinite(laue.tilt_y_deg, FACTORY_LAUE.tilt_y_deg, -180, 180),
        spin_z_deg: clampFinite(laue.spin_z_deg, FACTORY_LAUE.spin_z_deg, -180, 180),
        max_hkl: clampFinite(laue.max_hkl, FACTORY_LAUE.max_hkl, 4, 30),
        polarized: boolOr(laue.polarized, FACTORY_LAUE.polarized),
        zone_axis_reciprocal: boolOr(
          laue.zone_axis_reciprocal,
          FACTORY_LAUE.zone_axis_reciprocal
        ),
        spotSize: clampFinite(laue.spotSize, FACTORY_LAUE.spotSize, 0.4, 2.5),
        saturation: clampFinite(laue.saturation, FACTORY_LAUE.saturation, 5, 100),
        gamma: clampFinite(laue.gamma, FACTORY_LAUE.gamma, 0.3, 4.0),
        show000: boolOr(laue.show000, FACTORY_LAUE.show000),
        intensity000: clampFinite(laue.intensity000, FACTORY_LAUE.intensity000, 20, 1000),
        showLabels: boolOr(laue.showLabels, FACTORY_LAUE.showLabels),
        showStereogram: boolOr(
          laue.showStereogram ?? legacyShowStereo,
          FACTORY_LAUE.showStereogram
        ),
        stereogramOpacity: clampFinite(
          laue.stereogramOpacity ?? legacyStereoOp,
          FACTORY_LAUE.stereogramOpacity,
          0.1,
          1.0
        ),
      },
    };
  } catch {
    return cloneFactoryPreferences();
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
    supercell: [...prefs.structure3d.supercell],
    bond_factor: prefs.structure3d.bond_factor,
    show_polyhedra: prefs.structure3d.show_polyhedra,
    poly_min_coord: 4,
  };
}

export function buildDefaultXrdParams(prefs: AppPreferences): PowderXRDParams {
  return {
    wavelength: prefs.powderXrd.wavelength,
    wavelength_ka2: prefs.powderXrd.wavelength_ka2,
    ka2_ratio: prefs.powderXrd.ka2_ratio,
    two_theta_min: prefs.powderXrd.two_theta_min,
    two_theta_max: prefs.powderXrd.two_theta_max,
    step: prefs.powderXrd.step,
    profile: prefs.powderXrd.profile,
    eta: prefs.powderXrd.eta,
    caglioti_u: prefs.powderXrd.caglioti_u,
    caglioti_v: prefs.powderXrd.caglioti_v,
    caglioti_w: prefs.powderXrd.caglioti_w,
    march_dollase_r: prefs.powderXrd.march_dollase_r,
    march_dollase_hkl: [...prefs.powderXrd.march_dollase_hkl],
    monochromator_angle: prefs.powderXrd.monochromator_angle,
  };
}

export function buildDefaultLaueParams(prefs: AppPreferences): LaueParams {
  return {
    mode: prefs.laue.mode,
    lambda_min: prefs.laue.lambda_min,
    lambda_max: prefs.laue.lambda_max,
    d_min: prefs.laue.d_min,
    detector_distance_mm: prefs.laue.detector_distance_mm,
    detector_width_mm: prefs.laue.detector_width_mm,
    detector_height_mm: prefs.laue.detector_height_mm,
    zone_axis: [...prefs.laue.zone_axis],
    tilt_x_deg: prefs.laue.tilt_x_deg,
    tilt_y_deg: prefs.laue.tilt_y_deg,
    spin_z_deg: prefs.laue.spin_z_deg,
    max_hkl: prefs.laue.max_hkl,
    orientation_quat: null,
    polarized: prefs.laue.polarized,
    zone_axis_reciprocal: prefs.laue.zone_axis_reciprocal,
  };
}

export function buildDefaultLaueDetectorSettings(
  prefs: AppPreferences
): LaueDetectorDisplaySettings {
  return {
    spotSize: prefs.laue.spotSize,
    saturation: prefs.laue.saturation,
    gamma: prefs.laue.gamma,
    show000: prefs.laue.show000,
    intensity000: prefs.laue.intensity000,
  };
}
