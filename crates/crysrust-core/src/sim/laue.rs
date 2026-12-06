use crate::crystallography::{
    cell_matrix, cross, dot, expand_unit_cell, mat3_mul, mat3_mul_vec, norm, normalize,
    reciprocal_matrix, Mat3, Vec3,
};
use crate::sim::powder_xrd::structure_factor_sq;
use crate::types::{
    CrysError, CrysResult, CrystalStructure, LaueDetectorMode, LaueParams, LaueResult, LaueSpot,
};
use std::collections::HashMap;

fn gcd2(mut a: i32, mut b: i32) -> i32 {
    a = a.abs();
    b = b.abs();
    while b != 0 {
        let t = a % b;
        a = b;
        b = t;
    }
    a
}

fn gcd3(a: i32, b: i32, c: i32) -> i32 {
    gcd2(gcd2(a, b), c).max(1)
}

fn rot_x(deg: f64) -> Mat3 {
    let (s, c) = deg.to_radians().sin_cos();
    [[1.0, 0.0, 0.0], [0.0, c, -s], [0.0, s, c]]
}

fn rot_y(deg: f64) -> Mat3 {
    let (s, c) = deg.to_radians().sin_cos();
    [[c, 0.0, s], [0.0, 1.0, 0.0], [-s, 0.0, c]]
}

fn rot_z(deg: f64) -> Mat3 {
    let (s, c) = deg.to_radians().sin_cos();
    [[c, -s, 0.0], [s, c, 0.0], [0.0, 0.0, 1.0]]
}

/// Rodrigues rotation matrix aligning unit vector `from` onto unit vector `to`.
fn align_vectors(from: Vec3, to: Vec3) -> Mat3 {
    let a = normalize(from);
    let b = normalize(to);
    let c = dot(a, b);
    if c > 1.0 - 1e-10 {
        return [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]];
    }
    if c < -1.0 + 1e-10 {
        // 180-degree rotation around an orthogonal axis
        let ortho = if a[0].abs() < 0.9 {
            normalize(cross(a, [1.0, 0.0, 0.0]))
        } else {
            normalize(cross(a, [0.0, 1.0, 0.0]))
        };
        let (x, y, z) = (ortho[0], ortho[1], ortho[2]);
        return [
            [2.0 * x * x - 1.0, 2.0 * x * y, 2.0 * x * z],
            [2.0 * y * x, 2.0 * y * y - 1.0, 2.0 * y * z],
            [2.0 * z * x, 2.0 * z * y, 2.0 * z * z - 1.0],
        ];
    }
    let v = cross(a, b);
    let k = [
        [0.0, -v[2], v[1]],
        [v[2], 0.0, -v[0]],
        [-v[1], v[0], 0.0],
    ];
    let k2 = mat3_mul(&k, &k);
    let factor = 1.0 / (1.0 + c);
    let mut r = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]];
    for i in 0..3 {
        for j in 0..3 {
            r[i][j] += k[i][j] + k2[i][j] * factor;
        }
    }
    r
}

fn quat_to_mat3(q: [f64; 4]) -> Mat3 {
    let n = (q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]).sqrt();
    if n < 1e-12 {
        return [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]];
    }
    let (x, y, z, w) = (q[0] / n, q[1] / n, q[2] / n, q[3] / n);
    let (xx, yy, zz) = (x * x, y * y, z * z);
    let (xy, xz, yz) = (x * y, x * z, y * z);
    let (wx, wy, wz) = (w * x, w * y, w * z);
    [
        [1.0 - 2.0 * (yy + zz), 2.0 * (xy - wz), 2.0 * (xz + wy)],
        [2.0 * (xy + wz), 1.0 - 2.0 * (xx + zz), 2.0 * (yz - wx)],
        [2.0 * (xz - wy), 2.0 * (yz + wx), 1.0 - 2.0 * (xx + yy)],
    ]
}

/// Simulate a white-beam Single-Crystal Laue diffraction pattern (Back-Reflection or Transmission)
/// with zone-axis alignment, quaternion or Euler orientation, and collinear harmonic superposition.
pub fn simulate_laue(
    structure: &CrystalStructure,
    params: &LaueParams,
) -> CrysResult<LaueResult> {
    if params.lambda_min <= 0.0 || params.lambda_max <= params.lambda_min {
        return Err(CrysError::InvalidParameter(
            "Invalid Laue wavelength range".to_string(),
        ));
    }
    if params.detector_distance_mm <= 0.0
        || params.detector_width_mm <= 0.0
        || params.detector_height_mm <= 0.0
    {
        return Err(CrysError::InvalidParameter(
            "Detector dimensions must be positive".to_string(),
        ));
    }

    let (atoms, _, _) = expand_unit_cell(structure)?;
    let m = cell_matrix(&structure.cell)?;
    let b_mat = reciprocal_matrix(&structure.cell)?;

    // Align the requested crystallographic zone axis (direct [u v w] or reciprocal (h k l)*) along +z
    let zone_cart = if params.zone_axis_reciprocal {
        mat3_mul_vec(&b_mat, params.zone_axis)
    } else {
        mat3_mul_vec(&m, params.zone_axis)
    };
    let r_align = if norm(zone_cart) > 1e-10 {
        align_vectors(zone_cart, [0.0, 0.0, 1.0])
    } else {
        [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]]
    };

    // Apply user orientation: quaternion (gimbal-lock-free) when provided, else Euler ZYX
    let r_user = match params.orientation_quat {
        Some(q) => quat_to_mat3(q),
        None => mat3_mul(
            &rot_z(params.spin_z_deg),
            &mat3_mul(&rot_y(params.tilt_y_deg), &rot_x(params.tilt_x_deg)),
        ),
    };
    let r_total = mat3_mul(&r_user, &r_align);
    let rb = mat3_mul(&r_total, &b_mat);

    // Compute rotated direct lattice unit vectors [a, b, c] for the Mini Stereogram
    let a_axis = normalize(mat3_mul_vec(&r_total, [m[0][0], m[1][0], m[2][0]]));
    let b_axis = normalize(mat3_mul_vec(&r_total, [m[0][1], m[1][1], m[2][1]]));
    let c_axis = normalize(mat3_mul_vec(&r_total, [m[0][2], m[1][2], m[2][2]]));
    let stereogram_axes = [a_axis, b_axis, c_axis];

    // Compute per-axis HKL bounds from direct cell lengths and d_min so elongated cells
    // (e.g., layered oxides with c = 28 A) include all allowed reflections along every zone axis.
    let eff_d_min = params.d_min.max(0.25);
    let base_cap = params.max_hkl.clamp(4, 64);
    let mut h_max = ((structure.cell.a / eff_d_min).ceil() as i32)
        .max(base_cap.min(12))
        .min(64);
    let mut k_max = ((structure.cell.b / eff_d_min).ceil() as i32)
        .max(base_cap.min(12))
        .min(64);
    let mut l_max = ((structure.cell.c / eff_d_min).ceil() as i32)
        .max(base_cap.min(12))
        .min(64);

    // Keep total enumeration bounded for very large unit cells while preserving axis aspect ratio
    let max_points: f64 = 120_000.0;
    let total_pts = (2 * h_max + 1) as f64 * (2 * k_max + 1) as f64 * (2 * l_max + 1) as f64;
    if total_pts > max_points {
        let shrink = (max_points / total_pts).cbrt();
        h_max = ((h_max as f64 * shrink).floor() as i32).max(2);
        k_max = ((k_max as f64 * shrink).floor() as i32).max(2);
        l_max = ((l_max as f64 * shrink).floor() as i32).max(2);
    }

    let half_w = params.detector_width_mm * 0.5;
    let half_h = params.detector_height_mm * 0.5;
    let d_mm = params.detector_distance_mm;

    struct HarmonicGroup {
        x_mm: f64,
        y_mm: f64,
        two_theta: f64,
        total_intensity: f64,
        best_intensity: f64,
        best_hkl: [i32; 3],
        best_wavelength: f64,
        best_d: f64,
        harmonics: Vec<[i32; 3]>,
    }

    let mut groups: HashMap<[i32; 3], HarmonicGroup> = HashMap::new();

    for h in -h_max..=h_max {
        for k in -k_max..=k_max {
            for l in -l_max..=l_max {
                if h == 0 && k == 0 && l == 0 {
                    continue;
                }

                let g = mat3_mul_vec(&rb, [h as f64, k as f64, l as f64]);
                let g2 = dot(g, g);
                if g2 <= 1e-12 {
                    continue;
                }
                let d = 1.0 / g2.sqrt();
                if d < params.d_min {
                    continue;
                }

                // Incident beam along +z: k0 = (0, 0, 1/lambda)
                // Ewald sphere: |k0 + g|^2 = |k0|^2 => lambda = -2 * g_z / |g|^2
                if g[2] >= -1e-9 {
                    continue;
                }
                let lambda = -2.0 * g[2] / g2;
                if lambda < params.lambda_min || lambda > params.lambda_max {
                    continue;
                }

                // Diffracted ray k' = k0 + g
                let kp = [g[0], g[1], (1.0 / lambda) + g[2]];
                let (x_mm, y_mm) = match params.mode {
                    LaueDetectorMode::Transmission => {
                        if kp[2] <= 1e-9 {
                            continue;
                        }
                        (d_mm * kp[0] / kp[2], d_mm * kp[1] / kp[2])
                    }
                    LaueDetectorMode::BackReflection => {
                        if kp[2] >= -1e-9 {
                            continue;
                        }
                        (-d_mm * kp[0] / kp[2], -d_mm * kp[1] / kp[2])
                    }
                };

                if x_mm.abs() > half_w || y_mm.abs() > half_h {
                    continue;
                }

                let f2 = structure_factor_sq(&atoms, h, k, l, d);
                if f2 < 1e-3 {
                    continue;
                }

                let sin_theta = (lambda / (2.0 * d)).clamp(1e-6, 1.0);
                let theta = sin_theta.asin();
                let two_theta_deg = (2.0 * theta).to_degrees();
                let cos_2t = (2.0 * theta).cos();
                let pol = if params.polarized {
                    0.5 * (1.0 + cos_2t * cos_2t)
                } else {
                    1.0
                };
                // White-beam Laue Lorentz factor: lambda^4 / sin^2(theta)
                let lorentz = lambda.powi(4) / (sin_theta * sin_theta);
                let intensity = f2 * lorentz * pol;

                // Superpose collinear harmonics (nh, nk, nl) onto the same detector spot
                let div = gcd3(h, k, l);
                let prim = [h / div, k / div, l / div];
                let entry = groups.entry(prim).or_insert(HarmonicGroup {
                    x_mm,
                    y_mm,
                    two_theta: two_theta_deg,
                    total_intensity: 0.0,
                    best_intensity: -1.0,
                    best_hkl: [h, k, l],
                    best_wavelength: lambda,
                    best_d: d,
                    harmonics: Vec::new(),
                });
                entry.total_intensity += intensity;
                entry.harmonics.push([h, k, l]);
                if intensity > entry.best_intensity {
                    entry.best_intensity = intensity;
                    entry.best_hkl = [h, k, l];
                    entry.best_wavelength = lambda;
                    entry.best_d = d;
                }
            }
        }
    }

    let max_int = groups
        .values()
        .map(|g| g.total_intensity)
        .fold(0.0_f64, f64::max);

    let mut spots: Vec<LaueSpot> = groups
        .into_values()
        .map(|g| {
            let norm_i = if max_int > 1e-12 {
                (g.total_intensity / max_int) * 100.0
            } else {
                0.0
            };
            let mult = g.harmonics.len();
            LaueSpot {
                hkl: g.best_hkl,
                harmonics: g.harmonics,
                x_mm: g.x_mm,
                y_mm: g.y_mm,
                wavelength: g.best_wavelength,
                d_spacing: g.best_d,
                two_theta: g.two_theta,
                intensity: norm_i,
                multiplicity: mult,
            }
        })
        .filter(|s| s.intensity >= 0.05)
        .collect();

    spots.sort_by(|a, b| {
        b.intensity
            .partial_cmp(&a.intensity)
            .unwrap_or(std::cmp::Ordering::Equal)
    });

    Ok(LaueResult {
        mode: params.mode,
        detector_width_mm: params.detector_width_mm,
        detector_height_mm: params.detector_height_mm,
        detector_distance_mm: params.detector_distance_mm,
        spots,
        stereogram_axes,
    })
}
