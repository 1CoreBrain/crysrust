use crate::parsers::{cif::parse_cif, cmtx::parse_cmtx};
use crate::types::{CrysError, CrysResult, CrystalStructure, SampleInfo};

pub const SILICON_CIF: &str = r#"data_Silicon
_chemical_name_common 'Silicon (Diamond Cubic)'
_cell_length_a 5.4309
_cell_length_b 5.4309
_cell_length_c 5.4309
_cell_angle_alpha 90.0
_cell_angle_beta 90.0
_cell_angle_gamma 90.0
_space_group_name_H-M_alt 'F d -3 m :2'
_space_group_IT_number 227
loop_
_atom_site_label
_atom_site_type_symbol
_atom_site_fract_x
_atom_site_fract_y
_atom_site_fract_z
_atom_site_occupancy
_atom_site_U_iso_or_equiv
Si1 Si 0.125 0.125 0.125 1.0 0.0058
"#;

pub const HALITE_CMTX: &str = r#"TITL Halite (NaCl)
NOTE Rock-salt structure in CrystalMaker Text (.cmtx) format
CELL 5.6402 5.6402 5.6402 90 90 90
SPGR F m -3 m
ATOM
Na Na1 0.0 0.0 0.0
Cl Cl1 0.5 0.5 0.5
UISO Na1 0.018
UISO Cl1 0.015
BOND Na Cl 2.0 3.2
"#;

pub const QUARTZ_CIF: &str = r#"data_AlphaQuartz
_chemical_name_mineral 'Alpha-Quartz (SiO2)'
_cell_length_a 4.9134
_cell_length_b 4.9134
_cell_length_c 5.4052
_cell_angle_alpha 90.0
_cell_angle_beta 90.0
_cell_angle_gamma 120.0
_space_group_name_H-M_alt 'P 32 2 1'
_space_group_IT_number 154
loop_
_atom_site_label
_atom_site_type_symbol
_atom_site_fract_x
_atom_site_fract_y
_atom_site_fract_z
_atom_site_occupancy
_atom_site_U_iso_or_equiv
Si1 Si 0.4697 0.0000 0.666667 1.0 0.0065
O1  O  0.4135 0.2669 0.785767 1.0 0.0120
"#;

pub const BATIO3_CMTX: &str = r#"TITL Barium Titanate (BaTiO3)
NOTE Tetragonal ferroelectric perovskite phase (P 4 m m)
CELL 3.992 3.992 4.036 90 90 90
SPGR P 4 m m
ATOM
Ba Ba1 0.0 0.0 0.0
Ti Ti1 0.5 0.5 0.514
O  O1  0.5 0.5 0.975
O  O2  0.5 0.0 0.486
UISO Ba1 0.006
UISO Ti1 0.005
UISO O1  0.009
UISO O2  0.009
BOND Ti O 1.5 2.4
"#;

pub const GOLD_CIF: &str = r#"data_Gold
_chemical_name_common 'Gold (FCC)'
_cell_length_a 4.0782
_cell_length_b 4.0782
_cell_length_c 4.0782
_cell_angle_alpha 90.0
_cell_angle_beta 90.0
_cell_angle_gamma 90.0
_space_group_name_H-M_alt 'F m -3 m'
_space_group_IT_number 225
loop_
_atom_site_label
_atom_site_type_symbol
_atom_site_fract_x
_atom_site_fract_y
_atom_site_fract_z
_atom_site_occupancy
_atom_site_U_iso_or_equiv
Au1 Au 0.0 0.0 0.0 1.0 0.0075
"#;

pub fn list_samples() -> Vec<SampleInfo> {
    vec![
        SampleInfo {
            id: "silicon".into(),
            name: "Silicon (Si)".into(),
            format: "cif".into(),
            description: "Diamond cubic, F d -3 m :2 (a = 5.4309 Å)".into(),
        },
        SampleInfo {
            id: "halite".into(),
            name: "Halite (NaCl)".into(),
            format: "cmtx".into(),
            description: "Rock-salt cubic, F m -3 m (a = 5.6402 Å)".into(),
        },
        SampleInfo {
            id: "quartz".into(),
            name: "Alpha-Quartz (SiO2)".into(),
            format: "cif".into(),
            description: "Trigonal SiO4 tetrahedra, P 32 2 1".into(),
        },
        SampleInfo {
            id: "batio3".into(),
            name: "Barium Titanate (BaTiO3)".into(),
            format: "cmtx".into(),
            description: "Tetragonal perovskite, P 4 m m, TiO6 octahedra".into(),
        },
        SampleInfo {
            id: "gold".into(),
            name: "Gold (Au)".into(),
            format: "cif".into(),
            description: "Face-centered cubic metal, F m -3 m (a = 4.0782 Å)".into(),
        },
    ]
}

pub fn load_sample(id: &str) -> CrysResult<CrystalStructure> {
    match id.to_ascii_lowercase().as_str() {
        "silicon" | "si" => parse_cif(SILICON_CIF),
        "halite" | "nacl" => parse_cmtx(HALITE_CMTX),
        "quartz" | "sio2" => parse_cif(QUARTZ_CIF),
        "batio3" => parse_cmtx(BATIO3_CMTX),
        "gold" | "au" => parse_cif(GOLD_CIF),
        _ => Err(CrysError::InvalidParameter(format!(
            "Unknown built-in sample '{}'",
            id
        ))),
    }
}
