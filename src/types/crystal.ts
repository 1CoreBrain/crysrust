export interface UnitCell {
  a: number;
  b: number;
  c: number;
  alpha: number;
  beta: number;
  gamma: number;
}

export interface AtomSite {
  label: string;
  element: string;
  fract: [number, number, number];
  occupancy: number;
  u_iso: number;
  u_ani?: [number, number, number, number, number, number] | null;
  oxidation?: number | null;
}

export interface BondSpec {
  elem1: string;
  elem2: string;
  min_dist: number;
  max_dist: number;
}

export interface CrystalStructure {
  title: string;
  notes: string[];
  cell: UnitCell;
  space_group: string;
  space_group_number?: number | null;
  sym_ops: string[];
  origin_shift: [number, number, number];
  sites: AtomSite[];
  bond_specs: BondSpec[];
  source_format: string;
}

export interface ExpandedAtom {
  index: number;
  label: string;
  element: string;
  fract: [number, number, number];
  cart: [number, number, number];
  occupancy: number;
  u_iso: number;
  color: string;
  radius: number;
  covalent_radius: number;
}

export interface Bond3D {
  atom1: number;
  atom2: number;
  pos1: [number, number, number];
  pos2: [number, number, number];
  color1: string;
  color2: string;
  length: number;
}

export interface Polyhedron3D {
  center_index: number;
  center_element: string;
  color: string;
  vertices: [number, number, number][];
  triangles: [number, number, number][];
  edges: [number, number][];
}

export interface Scene3D {
  title: string;
  space_group: string;
  space_group_number: number;
  cell: UnitCell;
  volume: number;
  formula: string;
  lattice_vectors: [[number, number, number], [number, number, number], [number, number, number]];
  cell_edges: [[number, number, number], [number, number, number]][];
  atoms: ExpandedAtom[];
  bonds: Bond3D[];
  polyhedra: Polyhedron3D[];
  supercell: [number, number, number];
}

export interface Scene3DOptions {
  supercell: [number, number, number];
  bond_factor: number;
  show_polyhedra: boolean;
  poly_min_coord: number;
}

export type ProfileType = "pseudo_voigt" | "gaussian" | "lorentzian";

export interface PowderXRDParams {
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
}

export interface PowderPeak {
  hkl: [number, number, number];
  two_theta: number;
  d_spacing: number;
  q: number;
  intensity: number;
  f_squared: number;
  multiplicity: number;
  is_ka2: boolean;
}

export interface PowderXRDResult {
  two_theta: number[];
  d_spacing: number[];
  q: number[];
  intensity: number[];
  peaks: PowderPeak[];
  wavelength: number;
}

export type LaueDetectorMode = "back_reflection" | "transmission";

export interface LaueParams {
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
  orientation_quat?: [number, number, number, number] | null;
  polarized: boolean;
  zone_axis_reciprocal: boolean;
}

export interface LaueSpot {
  hkl: [number, number, number];
  harmonics: [number, number, number][];
  x_mm: number;
  y_mm: number;
  wavelength: number;
  d_spacing: number;
  two_theta: number;
  intensity: number;
  multiplicity: number;
}

export interface LaueResult {
  mode: LaueDetectorMode;
  detector_width_mm: number;
  detector_height_mm: number;
  detector_distance_mm: number;
  spots: LaueSpot[];
  stereogram_axes: [[number, number, number], [number, number, number], [number, number, number]];
}

export interface SampleInfo {
  id: string;
  name: string;
  format: string;
  description: string;
}
