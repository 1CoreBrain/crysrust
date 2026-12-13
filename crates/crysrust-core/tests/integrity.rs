use crysrust_core::*;

const MONO: &str = include_str!("mono.cif");

#[test]
fn separate_isotropic_values_are_joined_by_label() {
    let text =
        format!("{MONO}\nloop_\n_atom_site_label_1\n_atom_site_B_iso_or_equiv\nO1 0.8\nSi1 0.5\n");
    let st = parse_cif(&text.replace("0.007", "?")).unwrap();
    assert_eq!(st.sites[0].u_iso, 0.01234);
    assert!((st.sites[1].u_iso - 0.8 / (8.0 * std::f64::consts::PI.powi(2))).abs() < 1e-12);
}

#[test]
fn multi_block_import_never_combines_structures() {
    let text = format!(
        "data_publication
_publ_section_title 'data_fake'
_publ_section_abstract
;
data_also_fake
;
{MONO}
DATA_gold
_cell_length_a 7
_chemical_name_common 'data_not_a_block'
loop_
_atom_site_label
_atom_site_type_symbol
_atom_site_fract_x
_atom_site_fract_y
_atom_site_fract_z
Si1 Au 0 0 0
"
    );
    let blocks = parse_auto_all(&text, Some("mixed.cif")).unwrap();
    assert_eq!(blocks.len(), 2);
    assert_eq!(blocks[0].cell.a, 5.1);
    assert_eq!(blocks[0].sites.len(), 2);
    assert!(blocks[0].sites[0].u_ani.is_some());
    assert_eq!(blocks[1].title, "data_not_a_block");
    assert_eq!(blocks[1].cell.a, 7.0);
    assert_eq!(blocks[1].sites.len(), 1);
    assert_eq!(blocks[1].sites[0].element, "Au");
    assert_eq!(blocks[1].sites[0].u_ani, None);
    assert_eq!(expand_unit_cell(&blocks[1]).unwrap().0.len(), 1);
    assert!(parse_cif(&text).is_err());
    assert!(parse_auto(&text, None).is_err());
    assert!(parse_cif_blocks(&text.replace("_cell_length_a 7", ""))
        .unwrap_err()
        .to_string()
        .contains("data_gold"));
}

#[test]
fn displacement_and_occupancy_survive_both_formats() {
    let original = parse_cif(MONO).unwrap();
    for copy in [
        parse_cif(&export_cif(&original)).unwrap(),
        parse_cmtx(&export_cmtx(&original)).unwrap(),
    ] {
        assert_eq!(original.sites.len(), copy.sites.len());
        for (a, b) in original.sites.iter().zip(&copy.sites) {
            assert_eq!(a.label, b.label);
            assert_eq!(a.u_ani, b.u_ani);
            assert_eq!(a.occupancy, b.occupancy);
            assert_eq!(a.u_iso, b.u_iso);
        }
    }
}

#[test]
fn b_tensors_convert_to_u_and_invalid_data_is_rejected() {
    let cif = MONO.replace("_aniso_U_", "_aniso_B_");
    let a = parse_cif(&cif).unwrap();
    let b = parse_cmtx("CELL 5\nATOM Si Si1 0 0 0\nBANI Si1 0.011 0.022 0.034 0.004 -0.003 0.002")
        .unwrap();
    let expected = [0.011, 0.022, 0.034, 0.004, -0.003, 0.002];
    for st in [a, b] {
        for (u, b) in st.sites[0].u_ani.unwrap().iter().zip(expected) {
            assert!((u * 8.0 * std::f64::consts::PI.powi(2) - b).abs() < 1e-12);
        }
    }
    assert!(parse_cif(&MONO.replace("0.034", "?")).is_err());
    assert!(parse_cif(&MONO.replace("0.034", "")).is_err());
    assert!(parse_cif(&MONO.replace("Si1 0.011", "X1 0.011")).is_err());
    assert!(parse_cmtx("CELL 5\nATOM Si Si1 0 0 0\nUANI Si1 0.1 0.1").is_err());
}

#[test]
fn equivalent_u_is_derived_only_if_missing() {
    let cmtx = "CELL 4\nATOM Si Si1 0 0 0\nUANI Si1 0.01 0.02 0.03 0 0 0";
    let st = parse_cmtx(cmtx).unwrap();
    assert!((st.sites[0].u_iso - 0.02).abs() < 1e-12);
    let explicit = parse_cmtx(&cmtx.replace("UANI", "UISO Si1 0.005\nUANI")).unwrap();
    let back = parse_cmtx(&export_cmtx(&explicit)).unwrap();
    assert_eq!(back.sites[0].u_iso, 0.005);
    let missing = parse_cif(&MONO.replace("0.01234", "?")).unwrap();
    let beta = 104.0_f64.to_radians();
    let expected = (0.022 + (0.011 + 0.034 - 0.006 * beta.cos()) / beta.sin().powi(2)) / 3.0;
    assert!((missing.sites[0].u_iso - expected).abs() < 1e-12);
}

#[test]
fn empty_alternative_and_multiline_metadata_do_not_hide_structures() {
    let text = format!(
        "{MONO}
loop_
_citation_id
_citation_title
_citation_year
id1
;Example
citation
; 2020
data_alternative
_cell_length_a 5
loop_
_atom_site_label
_atom_site_fract_x
_atom_site_fract_y
_atom_site_fract_z
? ? ? ?
"
    );
    assert_eq!(parse_cif(&text).unwrap().sites.len(), 2);
    assert!(parse_cif_blocks(&text.replace("? ? ? ?", "X1 0 ? 0")).is_err());
}

#[test]
fn superspace_cannot_fall_back_to_three_dimensional_symmetry() {
    for declaration in [
        "_cell_modulation_dimension 1",
        "_space_group_ssg_name 'example'",
    ] {
        let text = format!("{MONO}\n{declaration}\n");
        assert!(parse_cif(&text)
            .unwrap_err()
            .to_string()
            .contains("superspace"));
    }
}

#[test]
fn mixed_atom_types_share_occupancy_and_displacement() {
    let text = MONO.replace("Si1 Si ", "Si1 '0.75Si + 0.25Ge' ");
    let st = parse_cif(&text).unwrap();
    assert_eq!(st.sites.len(), 3);
    assert_eq!(st.sites[0].element, "Si");
    assert_eq!(st.sites[1].element, "Ge");
    assert_eq!(st.sites[0].occupancy, 0.75 * 0.625);
    assert_eq!(st.sites[1].occupancy, 0.25 * 0.625);
    assert_eq!(st.sites[0].u_ani, st.sites[1].u_ani);
    assert!(st.sites[1].u_ani.is_some());
    assert_eq!(parse_cif(&export_cif(&st)).unwrap().sites.len(), 3);
    assert_eq!(parse_cmtx(&export_cmtx(&st)).unwrap().sites.len(), 3);
    assert!(parse_cif(&text.replace("0.25Ge", "0.35Ge")).is_err());
}
