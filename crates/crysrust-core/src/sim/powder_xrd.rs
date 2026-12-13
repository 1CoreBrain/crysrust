use crate::crystallography::{
    d_spacing, dot, expand_unit_cell, mat3_mul_vec, norm, reciprocal_matrix,
    reciprocal_metric_tensor,
};
use crate::elements::atomic_scattering_factor;
use crate::types::{
    CrysError, CrysResult, CrystalStructure, ExpandedAtom, PowderPeak, PowderXRDParams,
    PowderXRDResult, ProfileType,
};
use std::collections::BTreeMap;
use std::f64::consts::PI;

/// Compute kinematic structure factor squared |F(hkl)|^2 with Cromer-Mann f(s) and Debye-Waller damping.
pub fn structure_factor_sq(atoms: &[ExpandedAtom], h: i32, k: i32, l: i32, d: f64) -> f64 {
    let s = 1.0 / (2.0 * d);
    let s2 = s * s;
    let two_pi = 2.0 * PI;
    let eight_pi2 = 8.0 * PI * PI;

    let mut re = 0.0;
    let mut im = 0.0;
    let hf = h as f64;
    let kf = k as f64;
    let lf = l as f64;

    for atom in atoms {
        let f0 = atomic_scattering_factor(&atom.element, s);
        // IUCr coreCIF _atom_site_aniso_U_ij. Never apply both damping terms.
        let dw = if let Some(u) = &atom.u_star {
            let hkl = [hf, kf, lf];
            (-2.0 * PI * PI * dot(hkl, mat3_mul_vec(u, hkl))).exp()
        } else {
            (-eight_pi2 * atom.u_iso * s2).exp()
        };
        let w = atom.occupancy * f0 * dw;
        let phase = two_pi * (hf * atom.fract[0] + kf * atom.fract[1] + lf * atom.fract[2]);
        let (sin_p, cos_p) = phase.sin_cos();
        re += w * cos_p;
        im += w * sin_p;
    }

    re * re + im * im
}

fn march_dollase_factor(r: f64, cos_alpha: f64) -> f64 {
    if (r - 1.0).abs() < 1e-6 || r <= 0.0 {
        return 1.0;
    }
    let c2 = (cos_alpha * cos_alpha).clamp(0.0, 1.0);
    let s2 = 1.0 - c2;
    (r * r * c2 + s2 / r).powf(-1.5)
}

fn lorentz_polarization(theta_rad: f64, mono_two_theta_deg: f64) -> f64 {
    let sin_t = theta_rad.sin();
    let cos_t = theta_rad.cos();
    let cos_2t = (2.0 * theta_rad).cos();
    let cos_2tm = mono_two_theta_deg.to_radians().cos();
    let denom = sin_t * sin_t * cos_t;
    if denom.abs() < 1e-12 {
        return 0.0;
    }
    (1.0 + cos_2t * cos_2t * cos_2tm * cos_2tm) / denom
}

fn caglioti_fwhm(theta_rad: f64, u: f64, v: f64, w: f64) -> f64 {
    let tan_t = theta_rad.tan();
    let h2 = u * tan_t * tan_t + v * tan_t + w;
    h2.max(1e-4).sqrt()
}

fn evaluate_profile(dx: f64, fwhm: f64, profile: ProfileType, eta: f64) -> f64 {
    let ln2 = 2.0_f64.ln();
    let gaussian = || {
        let c_g = 2.0 * (ln2 / PI).sqrt() / fwhm;
        c_g * (-4.0 * ln2 * dx * dx / (fwhm * fwhm)).exp()
    };
    let lorentzian = || {
        let c_l = 2.0 / (PI * fwhm);
        c_l / (1.0 + 4.0 * dx * dx / (fwhm * fwhm))
    };
    match profile {
        ProfileType::Gaussian => gaussian(),
        ProfileType::Lorentzian => lorentzian(),
        ProfileType::PseudoVoigt => {
            let e = eta.clamp(0.0, 1.0);
            e * lorentzian() + (1.0 - e) * gaussian()
        }
    }
}

fn canonical_hkl_score(hkl: [i32; 3]) -> (i32, i32, i32, i32) {
    let non_neg = (hkl[0] >= 0) as i32 + (hkl[1] >= 0) as i32 + (hkl[2] >= 0) as i32;
    (non_neg, hkl[0], hkl[1], hkl[2])
}

pub fn simulate_powder_xrd(
    structure: &CrystalStructure,
    params: &PowderXRDParams,
) -> CrysResult<PowderXRDResult> {
    if params.wavelength <= 0.0 {
        return Err(CrysError::InvalidParameter(
            "Wavelength must be positive".to_string(),
        ));
    }
    if params.two_theta_max <= params.two_theta_min || params.step <= 0.0
        || params.two_theta_min < 0.0 || params.two_theta_max > 180.0
        || (params.two_theta_max - params.two_theta_min) / params.step > 1_000_000.0
    {
        return Err(CrysError::InvalidParameter(
            "Invalid 2-theta range or step".to_string(),
        ));
    }

    let (atoms, _, _) = expand_unit_cell(structure)?;
    let g_star = reciprocal_metric_tensor(&structure.cell)?;
    let b_mat = reciprocal_matrix(&structure.cell)?;

    // Determine minimum d-spacing needed for the shortest active wavelength
    let min_lambda = match params.wavelength_ka2 {
        Some(l2) if l2 > 0.0 && params.ka2_ratio > 0.0 => params.wavelength.min(l2),
        _ => params.wavelength,
    };
    let max_sin_theta = (params.two_theta_max * 0.5).to_radians().sin();
    let d_min = min_lambda / (2.0 * max_sin_theta);
    let [h_max, k_max, l_max] = super::reflection_bounds(&structure.cell, d_min)?;

    // Preferred orientation vector in reciprocal space
    let p_vec = mat3_mul_vec(
        &b_mat,
        [
            params.march_dollase_hkl[0] as f64,
            params.march_dollase_hkl[1] as f64,
            params.march_dollase_hkl[2] as f64,
        ],
    );
    let p_norm = norm(p_vec);

    // Group reflections by quantized d-spacing (1e-4 A bins)
    struct PeakBin {
        d_sum: f64,
        count: usize,
        best_hkl: [i32; 3],
        weighted_f2: f64,
        raw_f2_sum: f64,
    }
    let mut bins: BTreeMap<i64, PeakBin> = BTreeMap::new();

    for h in -h_max..=h_max {
        for k in -k_max..=k_max {
            for l in -l_max..=l_max {
                if h == 0 && k == 0 && l == 0 {
                    continue;
                }
                let d = d_spacing(&g_star, h, k, l);
                if d < d_min || !d.is_finite() {
                    continue;
                }
                let f2 = structure_factor_sq(&atoms, h, k, l, d);
                if f2 < 1e-3 {
                    continue;
                }

                // March-Dollase preferred orientation
                let pref = if (params.march_dollase_r - 1.0).abs() > 1e-6 && p_norm > 1e-12 {
                    let g_vec = mat3_mul_vec(&b_mat, [h as f64, k as f64, l as f64]);
                    let g_norm = norm(g_vec);
                    let cos_a = if g_norm > 1e-12 {
                        dot(g_vec, p_vec) / (g_norm * p_norm)
                    } else {
                        1.0
                    };
                    march_dollase_factor(params.march_dollase_r, cos_a)
                } else {
                    1.0
                };

                let key = (d * 10000.0).round() as i64;
                let entry = bins.entry(key).or_insert(PeakBin {
                    d_sum: 0.0,
                    count: 0,
                    best_hkl: [h, k, l],
                    weighted_f2: 0.0,
                    raw_f2_sum: 0.0,
                });
                entry.d_sum += d;
                entry.count += 1;
                entry.weighted_f2 += f2 * pref;
                entry.raw_f2_sum += f2;
                if canonical_hkl_score([h, k, l]) > canonical_hkl_score(entry.best_hkl) {
                    entry.best_hkl = [h, k, l];
                }
            }
        }
    }

    // Build peak list for Ka1 (and optional Ka2)
    let mut wavelengths = vec![(params.wavelength, 1.0, false)];
    if let Some(l2) = params.wavelength_ka2 {
        if l2 > 0.0 && params.ka2_ratio > 0.0 {
            wavelengths.push((l2, params.ka2_ratio, true));
        }
    }

    let mut raw_peaks: Vec<PowderPeak> = Vec::new();
    for bin in bins.values() {
        let d = bin.d_sum / bin.count as f64;
        let q = 2.0 * PI / d;
        for &(lam, w_lam, is_ka2) in &wavelengths {
            let sin_theta = lam / (2.0 * d);
            if sin_theta >= 1.0 || sin_theta <= 0.0 {
                continue;
            }
            let theta = sin_theta.asin();
            let two_theta = (2.0 * theta).to_degrees();
            if two_theta < params.two_theta_min || two_theta > params.two_theta_max {
                continue;
            }
            let lp = lorentz_polarization(theta, params.monochromator_angle);
            let intensity = w_lam * lp * bin.weighted_f2;
            if intensity > 1e-6 {
                raw_peaks.push(PowderPeak {
                    hkl: bin.best_hkl,
                    two_theta,
                    d_spacing: d,
                    q,
                    intensity,
                    f_squared: bin.raw_f2_sum / bin.count as f64,
                    multiplicity: bin.count,
                    is_ka2,
                });
            }
        }
    }

    // Sort peaks by 2-theta
    raw_peaks.sort_by(|a, b| {
        a.two_theta
            .partial_cmp(&b.two_theta)
            .unwrap_or(std::cmp::Ordering::Equal)
    });

    // Generate 2-theta grid and synthesize continuous diffraction profile
    let n_pts = (((params.two_theta_max - params.two_theta_min) / params.step).floor() as usize) + 1;
    let mut two_theta_grid = Vec::with_capacity(n_pts);
    let mut d_grid = Vec::with_capacity(n_pts);
    let mut q_grid = Vec::with_capacity(n_pts);
    let mut intensity_grid = vec![0.0_f64; n_pts];

    for i in 0..n_pts {
        let tt = params.two_theta_min + i as f64 * params.step;
        let sin_t = (tt * 0.5).to_radians().sin().max(1e-6);
        let d = params.wavelength / (2.0 * sin_t);
        two_theta_grid.push(tt);
        d_grid.push(d);
        q_grid.push(2.0 * PI / d);
    }

    for peak in &raw_peaks {
        let theta_rad = (peak.two_theta * 0.5).to_radians();
        let fwhm = caglioti_fwhm(theta_rad, params.caglioti_u, params.caglioti_v, params.caglioti_w);
        // Evaluate within +/- 15 * FWHM for speed and accuracy
        let cutoff = (15.0 * fwhm).max(2.0);
        let i_start = (((peak.two_theta - cutoff - params.two_theta_min) / params.step).floor() as isize)
            .max(0) as usize;
        let i_end = (((peak.two_theta + cutoff - params.two_theta_min) / params.step).ceil() as isize)
            .min((n_pts - 1) as isize) as usize;

        for i in i_start..=i_end {
            let dx = two_theta_grid[i] - peak.two_theta;
            intensity_grid[i] +=
                peak.intensity * evaluate_profile(dx, fwhm, params.profile, params.eta);
        }
    }

    // Normalize both continuous curve and peak list to 0..100
    let max_curve = intensity_grid
        .iter()
        .copied()
        .fold(0.0_f64, f64::max);
    if max_curve > 1e-12 {
        let scale = 100.0 / max_curve;
        for y in &mut intensity_grid {
            *y *= scale;
        }
    }

    let max_peak = raw_peaks
        .iter()
        .map(|p| p.intensity)
        .fold(0.0_f64, f64::max);
    if max_peak > 1e-12 {
        let scale = 100.0 / max_peak;
        for p in &mut raw_peaks {
            p.intensity *= scale;
        }
    }

    // Keep significant peaks (> 0.1% relative intensity)
    raw_peaks.retain(|p| p.intensity >= 0.1);

    Ok(PowderXRDResult {
        two_theta: two_theta_grid,
        d_spacing: d_grid,
        q: q_grid,
        intensity: intensity_grid,
        peaks: raw_peaks,
        wavelength: params.wavelength,
    })
}
