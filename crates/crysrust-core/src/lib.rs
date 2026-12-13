pub mod crystallography;
pub mod elements;
pub mod parsers;
pub mod samples;
pub mod sim;
pub mod spacegroups;
pub mod types;

pub use crystallography::{build_scene_3d, expand_unit_cell};
pub use parsers::{
    cif::{export_cif, parse_cif, parse_cif_blocks},
    cmtx::{export_cmtx, parse_cmtx},
    parse_auto, parse_auto_all,
};
pub use samples::{list_samples, load_sample};
pub use sim::{laue::simulate_laue, powder_xrd::simulate_powder_xrd};
pub use types::*;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_simulation_fields_keep_their_defaults() {
        let scene: Scene3DOptions = serde_json::from_str("{}").unwrap();
        let laue: LaueParams = serde_json::from_str("{}").unwrap();
        let powder: PowderXRDParams = serde_json::from_str(r#"{"step":0.1}"#).unwrap();
        let expected = PowderXRDParams {
            step: 0.1,
            wavelength_ka2: None,
            ..Default::default()
        };
        assert_eq!(PowderXRDParams::default().wavelength_ka2, Some(1.544426));
        assert_eq!(serde_json::json!(powder), serde_json::json!(expected));
        assert_eq!(
            serde_json::json!(scene),
            serde_json::json!(Scene3DOptions::default())
        );
        assert_eq!(
            serde_json::json!(laue),
            serde_json::json!(LaueParams::default())
        );
    }

    #[test]
    fn test_spacegroup_table_loaded() {
        assert!(spacegroups::total_space_groups() >= 500);
        let fd3m2 = spacegroups::find_space_group("F d -3 m :2", None).unwrap();
        assert_eq!(fd3m2.number, 227);
        assert_eq!(fd3m2.ext, "2");
        let ops = spacegroups::expand_space_group_ops(fd3m2).unwrap();
        assert_eq!(ops.len(), 192);
    }

    #[test]
    fn test_silicon_cif_and_xrd_peaks() {
        let si = load_sample("silicon").unwrap();
        let (atoms, sg_name, sg_num) = expand_unit_cell(&si).unwrap();
        assert_eq!(sg_num, 227);
        assert!(sg_name.contains("F d -3 m"));
        assert_eq!(atoms.len(), 8, "Diamond cubic Si must have 8 atoms per unit cell");

        // Powder XRD with Cu Ka1 only for exact 2-theta check
        let params = PowderXRDParams {
            wavelength: 1.540598,
            wavelength_ka2: None,
            two_theta_min: 20.0,
            two_theta_max: 90.0,
            ..Default::default()
        };
        let xrd = simulate_powder_xrd(&si, &params).unwrap();
        assert!(!xrd.peaks.is_empty());

        // Si (111) peak should be at ~28.44 deg, (220) at ~47.30 deg, (311) at ~56.12 deg
        let p111 = &xrd.peaks[0];
        assert!(
            (p111.two_theta - 28.442).abs() < 0.05,
            "Expected Si (111) near 28.44 deg, got {:.3}",
            p111.two_theta
        );
        assert!(
            (p111.d_spacing - 3.1355).abs() < 0.005,
            "Expected d(111) near 3.1355 A, got {:.4}",
            p111.d_spacing
        );

        let p220 = &xrd.peaks[1];
        assert!(
            (p220.two_theta - 47.303).abs() < 0.05,
            "Expected Si (220) near 47.30 deg, got {:.3}",
            p220.two_theta
        );
    }

    #[test]
    fn test_halite_cmtx_expansion_and_bonds() {
        let nacl = load_sample("halite").unwrap();
        assert_eq!(nacl.source_format, "cmtx");
        let (atoms, _, sg_num) = expand_unit_cell(&nacl).unwrap();
        assert_eq!(sg_num, 225);
        assert_eq!(atoms.len(), 8, "NaCl conventional cell has 4 Na + 4 Cl = 8 atoms");

        let scene = build_scene_3d(
            &nacl,
            &Scene3DOptions {
                supercell: [2, 2, 2],
                ..Default::default()
            },
        )
        .unwrap();
        assert!(scene.atoms.len() >= 64);
        assert!(!scene.bonds.is_empty());
        // Na-Cl bond length is a / 2 = 2.8201 A
        assert!((scene.bonds[0].length - 2.8201).abs() < 0.01);
        // 2x2x2 supercell wireframe has (3*3)*3 = 27 grid lines
        assert_eq!(scene.cell_edges.len(), 27);
    }

    #[test]
    fn test_quartz_sio4_tetrahedra_and_batio3_octahedra() {
        let quartz = load_sample("quartz").unwrap();
        let (q_atoms, _, q_num) = expand_unit_cell(&quartz).unwrap();
        assert_eq!(q_num, 154);
        assert_eq!(q_atoms.len(), 9, "Alpha-quartz unit cell has 3 Si + 6 O = 9 atoms");

        let q_scene = build_scene_3d(
            &quartz,
            &Scene3DOptions {
                supercell: [1, 1, 2],
                show_polyhedra: true,
                ..Default::default()
            },
        )
        .unwrap();
        // 1x1x2 wireframe has (2*3) + (2*3) + (2*2) = 16 grid lines
        assert_eq!(q_scene.cell_edges.len(), 16);
        assert!(
            q_scene.atoms.iter().all(|a| {
                a.fract[0] >= -1e-4
                    && a.fract[0] <= 1.0 + 1e-4
                    && a.fract[1] >= -1e-4
                    && a.fract[1] <= 1.0 + 1e-4
                    && a.fract[2] >= -1e-4
                    && a.fract[2] <= 2.0 + 1e-4
            }),
            "All displayed atoms must remain strictly within the selected unit cell bounds"
        );

        let batio3 = load_sample("batio3").unwrap();
        let scene = build_scene_3d(
            &batio3,
            &Scene3DOptions {
                supercell: [2, 2, 2],
                show_polyhedra: true,
                poly_min_coord: 4,
                ..Default::default()
            },
        )
        .unwrap();
        assert!(!scene.polyhedra.is_empty(), "BaTiO3 should generate TiO6 polyhedra");
        assert!(scene.polyhedra.iter().any(|p| p.center_element == "Ti"));
    }

    #[test]
    fn test_gold_laue_back_reflection_and_transmission() {
        let au = load_sample("gold").unwrap();
        let (atoms, _, _) = expand_unit_cell(&au).unwrap();
        assert_eq!(atoms.len(), 4, "FCC Gold has 4 atoms per unit cell");

        let br = simulate_laue(
            &au,
            &LaueParams {
                mode: LaueDetectorMode::BackReflection,
                zone_axis: [0.0, 0.0, 1.0],
                ..Default::default()
            },
        )
        .unwrap();
        assert!(
            br.spots.len() >= 10,
            "Expected >=10 back-reflection Laue spots for Au [001], got {}",
            br.spots.len()
        );

        let tr = simulate_laue(
            &au,
            &LaueParams {
                mode: LaueDetectorMode::Transmission,
                zone_axis: [0.0, 0.0, 1.0],
                ..Default::default()
            },
        )
        .unwrap();
        assert!(
            tr.spots.len() >= 10,
            "Expected >=10 transmission Laue spots for Au [001], got {}",
            tr.spots.len()
        );
    }

    #[test]
    fn test_elongated_cell_pr4ni3o10_laue_001_and_111() {
        let cif = r#"data_Pr4Ni3O10
_symmetry_space_group_name_H-M 'I 4/m m m'
_symmetry_Int_Tables_number 139
_cell_length_a 3.7560
_cell_length_b 3.7560
_cell_length_c 28.0200
_cell_angle_alpha 90.0
_cell_angle_beta 90.0
_cell_angle_gamma 90.0
loop_
_atom_site_label
_atom_site_type_symbol
_atom_site_fract_x
_atom_site_fract_y
_atom_site_fract_z
_atom_site_occupancy
_atom_site_B_iso_or_equiv
Pr1 Pr 0.0 0.0 0.431 1.0 0.5
Pr2 Pr 0.0 0.0 0.298 1.0 0.5
Ni1 Ni 0.0 0.0 0.000 1.0 0.5
Ni2 Ni 0.0 0.0 0.140 1.0 0.5
O1  O  0.0 0.5 0.000 1.0 0.8
O2  O  0.0 0.0 0.069 1.0 0.8
O3  O  0.0 0.5 0.1395 1.0 0.8
O4  O  0.0 0.0 0.219 1.0 0.8
"#;
        let pno = parse_cif(cif).unwrap();
        for zone in [[0.0, 0.0, 1.0], [1.0, 1.0, 1.0]] {
            let br = simulate_laue(
                &pno,
                &LaueParams {
                    mode: LaueDetectorMode::BackReflection,
                    zone_axis: zone,
                    ..Default::default()
                },
            )
            .unwrap();
            assert!(
                br.spots.len() >= 10,
                "Expected >=10 back-reflection Laue spots for Pr4Ni3O10 {:?}, got {}",
                zone,
                br.spots.len()
            );
        }
    }

    #[test]
    fn test_cif_and_cmtx_roundtrip() {
        let si = load_sample("silicon").unwrap();
        let cmtx_text = export_cmtx(&si);
        let reparsed_cmtx = parse_auto(&cmtx_text, Some("si.cmtx")).unwrap();
        assert_eq!(expand_unit_cell(&reparsed_cmtx).unwrap().0.len(), 8);

        let nacl = load_sample("halite").unwrap();
        let cif_text = export_cif(&nacl);
        let reparsed_cif = parse_auto(&cif_text, Some("nacl.cif")).unwrap();
        assert_eq!(expand_unit_cell(&reparsed_cif).unwrap().0.len(), 8);
    }
}
