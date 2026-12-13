use crysrust_core::crystallography::{d_spacing, reciprocal_metric_tensor};
use crysrust_core::sim::powder_xrd::structure_factor_sq;
use crysrust_core::*;

fn near(actual: f64, expected: f64, tolerance: f64) {
    assert!(
        (actual - expected).abs() <= tolerance,
        "got {actual}, expected {expected} ± {tolerance}"
    );
}

fn f2(st: &CrystalStructure, [h, k, l]: [i32; 3]) -> f64 {
    let atoms = expand_unit_cell(st).unwrap().0;
    let metric = reciprocal_metric_tensor(&st.cell).unwrap();
    structure_factor_sq(&atoms, h, k, l, d_spacing(&metric, h, k, l))
}

// Gemmi 0.7.5, IT92 neutral atoms and Cu Kα1. Integrated intensities use
// multiplicity and unpolarized Bragg-Brentano LP, normalized to the 111 peak.
#[test]
fn silicon_reference_pattern() {
    let si = load_sample("silicon").unwrap();
    let params = PowderXRDParams {
        wavelength_ka2: None,
        ..Default::default()
    };
    let pattern = simulate_powder_xrd(&si, &params).unwrap();
    for (hkl, mult, angle, squared, relative) in [
        ([1, 1, 1], 8, 28.44259867, 3470.419277, 100.0),
        ([2, 2, 0], 12, 47.30315311, 4571.182809, 64.552703),
        ([3, 1, 1], 24, 56.12285795, 1960.901802, 37.538605),
        ([4, 0, 0], 6, 69.13063480, 3190.231801, 9.671017),
    ] {
        let peak = pattern.peaks.iter().find(|p| p.hkl == hkl).unwrap();
        assert_eq!(peak.multiplicity, mult);
        near(peak.two_theta, angle, 1e-6);
        near(peak.f_squared, squared, 0.01);
        near(peak.intensity, relative, 0.001);
    }
    for hkl in [[1, 0, 0], [2, 0, 0], [2, 2, 2]] {
        near(f2(&si, hkl), 0.0, 1e-12);
    }
}

#[test]
fn gemmi_oblique_cells_and_rotated_anisotropic_sites() {
    let quartz = load_sample("quartz").unwrap();
    let mono = parse_cif(include_str!("mono.cif")).unwrap();
    for (st, hkl, d, squared) in [
        (&quartz, [1, 0, 1], 3.343424691, 651.879772),
        (&quartz, [2, 1, 1], 1.541498066, 272.622320),
        (&mono, [1, 2, 3], 1.653642812, 93.266375),
        (&mono, [2, -1, 1], 2.054547633, 97.705255),
        (&mono, [3, 2, -2], 1.460994769, 116.443859),
        (&mono, [0, 1, 0], 6.2, 0.0),
    ] {
        let g = reciprocal_metric_tensor(&st.cell).unwrap();
        near(d_spacing(&g, hkl[0], hkl[1], hkl[2]), d, 1e-8);
        near(f2(st, hkl), squared, 0.002);
    }
}

#[test]
fn partial_sites_and_isotropic_limit() {
    let mut st = parse_cmtx("CELL 5\nATOM Si Si1 0 0 0\nUISO Si1 0.01").unwrap();
    let full = f2(&st, [1, 2, 3]);
    st.sites[0].u_ani = Some([0.01, 0.01, 0.01, 0., 0., 0.]);
    st.sites[0].u_iso = 0.5;
    st.sites[0].occupancy = 0.5;
    near(f2(&st, [1, 2, 3]), full / 4.0, 1e-10);
    let mut second = st.sites[0].clone();
    second.label = "Si2".into();
    st.sites.push(second);
    near(f2(&st, [1, 2, 3]), full, 1e-10);
}

#[test]
fn laue_rays_intersect_the_correct_detector_plane() {
    let st = parse_cmtx("CELL 2.5\nATOM Si Si1 0 0 0").unwrap();
    // Outgoing unit rays are (4/5,0,±3/5). At |z|=30 mm, x=40 mm.
    for (mode, hkl, lambda, angle) in [
        (LaueDetectorMode::Transmission, [2, 0, -1], 1., 53.130102354),
        (
            LaueDetectorMode::BackReflection,
            [1, 0, -2],
            2.,
            126.869897646,
        ),
    ] {
        let mut p = LaueParams {
            mode,
            lambda_min: lambda - 0.01,
            lambda_max: lambda + 0.01,
            detector_distance_mm: 30.,
            ..Default::default()
        };
        for (spin, x, y) in [(0., 40., 0.), (90., 0., 40.)] {
            p.spin_z_deg = spin;
            let data = simulate_laue(&st, &p).unwrap();
            let spot = data.spots.iter().find(|s| s.hkl == hkl).unwrap();
            near(spot.wavelength, lambda, 1e-9);
            near(spot.x_mm, x, 1e-8);
            near(spot.y_mm, y, 1e-8);
            near(spot.two_theta, angle, 1e-7);
        }
        p.detector_height_mm = 79.;
        assert!(!simulate_laue(&st, &p)
            .unwrap()
            .spots
            .iter()
            .any(|s| s.harmonics.contains(&hkl)));
    }
}

#[test]
fn elongated_cells_keep_high_indices_and_excessive_searches_fail_explicitly() {
    let mut st = parse_cmtx("CELL 3 3 80\nATOM Si Si1 0 0 0").unwrap();
    let params = PowderXRDParams {
        two_theta_min: 55.,
        two_theta_max: 60.,
        wavelength_ka2: None,
        ..Default::default()
    };
    let data = simulate_powder_xrd(&st, &params).unwrap();
    assert!(data.peaks.iter().any(|p| p.hkl == [0, 0, 49]));
    let p = LaueParams {
        lambda_min: 2.2,
        lambda_max: 2.3,
        ..Default::default()
    };
    assert!(simulate_laue(&st, &p)
        .unwrap()
        .spots
        .iter()
        .any(|s| s.harmonics.contains(&[0, 0, -71])));
    st.cell.a = 500.;
    st.cell.b = 500.;
    assert!(simulate_powder_xrd(&st, &params).is_err());
    assert!(simulate_laue(&st, &p).is_err());
}
