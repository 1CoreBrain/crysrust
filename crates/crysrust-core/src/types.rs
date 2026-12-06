use serde::{Deserialize, Serialize};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum CrysError {
    #[error("Parse error: {0}")]
    Parse(String),
    #[error("Unknown space group: {0}")]
    UnknownSpaceGroup(String),
    #[error("Invalid crystallographic parameter: {0}")]
    InvalidParameter(String),
    #[error("Simulation error: {0}")]
    Simulation(String),
}

pub type CrysResult<T> = Result<T, CrysError>;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UnitCell {
    pub a: f64,
    pub b: f64,
    pub c: f64,
    pub alpha: f64,
    pub beta: f64,
    pub gamma: f64,
}

impl UnitCell {
    pub fn volume(&self) -> f64 {
        let ca = self.alpha.to_radians().cos();
        let cb = self.beta.to_radians().cos();
        let cg = self.gamma.to_radians().cos();
        let term = (1.0 - ca * ca - cb * cb - cg * cg + 2.0 * ca * cb * cg).max(0.0);
        self.a * self.b * self.c * term.sqrt()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AtomSite {
    pub label: String,
    pub element: String,
    pub fract: [f64; 3],
    #[serde(default = "default_occupancy")]
    pub occupancy: f64,
    #[serde(default = "default_u_iso")]
    pub u_iso: f64,
    #[serde(default)]
    pub u_ani: Option<[f64; 6]>,
    #[serde(default)]
    pub oxidation: Option<f64>,
}

fn default_occupancy() -> f64 {
    1.0
}

fn default_u_iso() -> f64 {
    0.005
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BondSpec {
    pub elem1: String,
    pub elem2: String,
    pub min_dist: f64,
    pub max_dist: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CrystalStructure {
    pub title: String,
    #[serde(default)]
    pub notes: Vec<String>,
    pub cell: UnitCell,
    pub space_group: String,
    #[serde(default)]
    pub space_group_number: Option<u16>,
    #[serde(default)]
    pub sym_ops: Vec<String>,
    #[serde(default)]
    pub origin_shift: [f64; 3],
    pub sites: Vec<AtomSite>,
    #[serde(default)]
    pub bond_specs: Vec<BondSpec>,
    #[serde(default)]
    pub source_format: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExpandedAtom {
    pub index: usize,
    pub label: String,
    pub element: String,
    pub fract: [f64; 3],
    pub cart: [f64; 3],
    pub occupancy: f64,
    pub u_iso: f64,
    pub color: String,
    pub radius: f64,
    pub covalent_radius: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Bond3D {
    pub atom1: usize,
    pub atom2: usize,
    pub pos1: [f64; 3],
    pub pos2: [f64; 3],
    pub color1: String,
    pub color2: String,
    pub length: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PolyhedronFace {
    pub vertices: Vec<[f64; 3]>,
    pub normal: [f64; 3],
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Polyhedron3D {
    pub center_index: usize,
    pub center_element: String,
    pub color: String,
    pub vertices: Vec<[f64; 3]>,
    pub triangles: Vec<[usize; 3]>,
    pub edges: Vec<[usize; 2]>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Scene3D {
    pub title: String,
    pub space_group: String,
    pub space_group_number: u16,
    pub cell: UnitCell,
    pub volume: f64,
    pub formula: String,
    pub lattice_vectors: [[f64; 3]; 3],
    pub cell_edges: Vec<[[f64; 3]; 2]>,
    pub atoms: Vec<ExpandedAtom>,
    pub bonds: Vec<Bond3D>,
    pub polyhedra: Vec<Polyhedron3D>,
    pub supercell: [usize; 3],
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Scene3DOptions {
    #[serde(default = "default_supercell")]
    pub supercell: [usize; 3],
    #[serde(default = "default_bond_factor")]
    pub bond_factor: f64,
    #[serde(default = "default_true")]
    pub show_polyhedra: bool,
    #[serde(default = "default_poly_min_coord")]
    pub poly_min_coord: usize,
}

fn default_supercell() -> [usize; 3] {
    [1, 1, 1]
}
fn default_bond_factor() -> f64 {
    1.18
}
fn default_true() -> bool {
    true
}
fn default_poly_min_coord() -> usize {
    4
}

impl Default for Scene3DOptions {
    fn default() -> Self {
        Self {
            supercell: [1, 1, 1],
            bond_factor: 1.18,
            show_polyhedra: true,
            poly_min_coord: 4,
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ProfileType {
    PseudoVoigt,
    Gaussian,
    Lorentzian,
}

impl Default for ProfileType {
    fn default() -> Self {
        Self::PseudoVoigt
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PowderXRDParams {
    #[serde(default = "default_lambda1")]
    pub wavelength: f64,
    #[serde(default)]
    pub wavelength_ka2: Option<f64>,
    #[serde(default = "default_ka2_ratio")]
    pub ka2_ratio: f64,
    #[serde(default = "default_two_theta_min")]
    pub two_theta_min: f64,
    #[serde(default = "default_two_theta_max")]
    pub two_theta_max: f64,
    #[serde(default = "default_step")]
    pub step: f64,
    #[serde(default)]
    pub profile: ProfileType,
    #[serde(default = "default_eta")]
    pub eta: f64,
    #[serde(default = "default_u")]
    pub caglioti_u: f64,
    #[serde(default = "default_v")]
    pub caglioti_v: f64,
    #[serde(default = "default_w")]
    pub caglioti_w: f64,
    #[serde(default = "default_march_r")]
    pub march_dollase_r: f64,
    #[serde(default = "default_march_hkl")]
    pub march_dollase_hkl: [i32; 3],
    #[serde(default)]
    pub monochromator_angle: f64,
}

fn default_lambda1() -> f64 {
    1.540598
}
fn default_ka2_ratio() -> f64 {
    0.5
}
fn default_two_theta_min() -> f64 {
    5.0
}
fn default_two_theta_max() -> f64 {
    90.0
}
fn default_step() -> f64 {
    0.05
}
fn default_eta() -> f64 {
    0.5
}
fn default_u() -> f64 {
    0.01
}
fn default_v() -> f64 {
    -0.005
}
fn default_w() -> f64 {
    0.02
}
fn default_march_r() -> f64 {
    1.0
}
fn default_march_hkl() -> [i32; 3] {
    [0, 0, 1]
}

impl Default for PowderXRDParams {
    fn default() -> Self {
        Self {
            wavelength: 1.540598,
            wavelength_ka2: Some(1.544426),
            ka2_ratio: 0.5,
            two_theta_min: 5.0,
            two_theta_max: 90.0,
            step: 0.05,
            profile: ProfileType::PseudoVoigt,
            eta: 0.5,
            caglioti_u: 0.01,
            caglioti_v: -0.005,
            caglioti_w: 0.02,
            march_dollase_r: 1.0,
            march_dollase_hkl: [0, 0, 1],
            monochromator_angle: 0.0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PowderPeak {
    pub hkl: [i32; 3],
    pub two_theta: f64,
    pub d_spacing: f64,
    pub q: f64,
    pub intensity: f64,
    pub f_squared: f64,
    pub multiplicity: usize,
    pub is_ka2: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PowderXRDResult {
    pub two_theta: Vec<f64>,
    pub d_spacing: Vec<f64>,
    pub q: Vec<f64>,
    pub intensity: Vec<f64>,
    pub peaks: Vec<PowderPeak>,
    pub wavelength: f64,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum LaueDetectorMode {
    BackReflection,
    Transmission,
}

impl Default for LaueDetectorMode {
    fn default() -> Self {
        Self::BackReflection
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LaueParams {
    #[serde(default)]
    pub mode: LaueDetectorMode,
    #[serde(default = "default_laue_lmin")]
    pub lambda_min: f64,
    #[serde(default = "default_laue_lmax")]
    pub lambda_max: f64,
    #[serde(default = "default_laue_dmin")]
    pub d_min: f64,
    #[serde(default = "default_detector_dist")]
    pub detector_distance_mm: f64,
    #[serde(default = "default_detector_size")]
    pub detector_width_mm: f64,
    #[serde(default = "default_detector_size")]
    pub detector_height_mm: f64,
    #[serde(default = "default_zone_axis")]
    pub zone_axis: [f64; 3],
    #[serde(default)]
    pub tilt_x_deg: f64,
    #[serde(default)]
    pub tilt_y_deg: f64,
    #[serde(default)]
    pub spin_z_deg: f64,
    #[serde(default = "default_max_hkl")]
    pub max_hkl: i32,
    /// Optional unit quaternion [x, y, z, w] applied after zone-axis alignment (replaces Euler angles when present, avoiding gimbal lock).
    #[serde(default)]
    pub orientation_quat: Option<[f64; 4]>,
    /// Apply X-ray polarization factor (1 + cos^2(2*theta))/2 when true.
    #[serde(default = "default_true")]
    pub polarized: bool,
    /// If true, interpret `zone_axis` in reciprocal space (a*, b*, c*); otherwise direct space (a, b, c).
    #[serde(default)]
    pub zone_axis_reciprocal: bool,
}

fn default_laue_lmin() -> f64 {
    0.5
}
fn default_laue_lmax() -> f64 {
    2.5
}
fn default_laue_dmin() -> f64 {
    0.6
}
fn default_detector_dist() -> f64 {
    35.0
}
fn default_detector_size() -> f64 {
    100.0
}
fn default_zone_axis() -> [f64; 3] {
    [0.0, 0.0, 1.0]
}
fn default_max_hkl() -> i32 {
    12
}

impl Default for LaueParams {
    fn default() -> Self {
        Self {
            mode: LaueDetectorMode::BackReflection,
            lambda_min: 0.5,
            lambda_max: 2.5,
            d_min: 0.6,
            detector_distance_mm: 35.0,
            detector_width_mm: 100.0,
            detector_height_mm: 100.0,
            zone_axis: [0.0, 0.0, 1.0],
            tilt_x_deg: 0.0,
            tilt_y_deg: 0.0,
            spin_z_deg: 0.0,
            max_hkl: 12,
            orientation_quat: None,
            polarized: true,
            zone_axis_reciprocal: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LaueSpot {
    pub hkl: [i32; 3],
    pub harmonics: Vec<[i32; 3]>,
    pub x_mm: f64,
    pub y_mm: f64,
    pub wavelength: f64,
    pub d_spacing: f64,
    pub two_theta: f64,
    pub intensity: f64,
    pub multiplicity: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LaueResult {
    pub mode: LaueDetectorMode,
    pub detector_width_mm: f64,
    pub detector_height_mm: f64,
    pub detector_distance_mm: f64,
    pub spots: Vec<LaueSpot>,
    /// Unit vectors of rotated crystal axes [a, b, c] in the detector frame for the Mini Stereogram.
    pub stereogram_axes: [[f64; 3]; 3],
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SampleInfo {
    pub id: String,
    pub name: String,
    pub format: String,
    pub description: String,
}
