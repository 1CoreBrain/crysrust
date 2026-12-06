use crate::elements::{element_color, element_covalent_radius, element_display_radius};
use crate::spacegroups::{expand_space_group_ops, find_space_group, parse_sym_op, SymOp};
use crate::types::{
    Bond3D, BondSpec, CrysError, CrysResult, CrystalStructure, ExpandedAtom, Polyhedron3D, Scene3D,
    Scene3DOptions, UnitCell,
};
use std::collections::{BTreeMap, HashSet};

pub type Mat3 = [[f64; 3]; 3];
pub type Vec3 = [f64; 3];

pub fn dot(a: Vec3, b: Vec3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

pub fn cross(a: Vec3, b: Vec3) -> Vec3 {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

pub fn sub(a: Vec3, b: Vec3) -> Vec3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

pub fn add(a: Vec3, b: Vec3) -> Vec3 {
    [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}

pub fn scale(a: Vec3, s: f64) -> Vec3 {
    [a[0] * s, a[1] * s, a[2] * s]
}

pub fn norm(a: Vec3) -> f64 {
    dot(a, a).sqrt()
}

pub fn normalize(a: Vec3) -> Vec3 {
    let n = norm(a);
    if n > 1e-12 {
        scale(a, 1.0 / n)
    } else {
        [0.0, 0.0, 0.0]
    }
}

pub fn mat3_mul_vec(m: &Mat3, v: Vec3) -> Vec3 {
    [
        m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
        m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
        m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
    ]
}

pub fn mat3_mul(a: &Mat3, b: &Mat3) -> Mat3 {
    let mut out = [[0.0; 3]; 3];
    for i in 0..3 {
        for j in 0..3 {
            out[i][j] = a[i][0] * b[0][j] + a[i][1] * b[1][j] + a[i][2] * b[2][j];
        }
    }
    out
}

pub fn mat3_transpose(m: &Mat3) -> Mat3 {
    [
        [m[0][0], m[1][0], m[2][0]],
        [m[0][1], m[1][1], m[2][1]],
        [m[0][2], m[1][2], m[2][2]],
    ]
}

pub fn mat3_inverse(m: &Mat3) -> CrysResult<Mat3> {
    let c00 = m[1][1] * m[2][2] - m[1][2] * m[2][1];
    let c01 = -(m[1][0] * m[2][2] - m[1][2] * m[2][0]);
    let c02 = m[1][0] * m[2][1] - m[1][1] * m[2][0];
    let det = m[0][0] * c00 + m[0][1] * c01 + m[0][2] * c02;
    if det.abs() < 1e-14 {
        return Err(CrysError::InvalidParameter(
            "Singular unit cell matrix".to_string(),
        ));
    }
    let inv_det = 1.0 / det;
    Ok([
        [
            c00 * inv_det,
            -(m[0][1] * m[2][2] - m[0][2] * m[2][1]) * inv_det,
            (m[0][1] * m[1][2] - m[0][2] * m[1][1]) * inv_det,
        ],
        [
            c01 * inv_det,
            (m[0][0] * m[2][2] - m[0][2] * m[2][0]) * inv_det,
            -(m[0][0] * m[1][2] - m[0][2] * m[1][0]) * inv_det,
        ],
        [
            c02 * inv_det,
            -(m[0][0] * m[2][1] - m[0][1] * m[2][0]) * inv_det,
            (m[0][0] * m[1][1] - m[0][1] * m[1][0]) * inv_det,
        ],
    ])
}

/// Crystallographic orthogonalization matrix M (columns are direct lattice vectors a, b, c).
/// Standard convention: a along +x, b in xy-plane, c completing right-handed frame.
pub fn cell_matrix(cell: &UnitCell) -> CrysResult<Mat3> {
    if cell.a <= 0.0 || cell.b <= 0.0 || cell.c <= 0.0 {
        return Err(CrysError::InvalidParameter(
            "Unit cell lengths must be positive".to_string(),
        ));
    }
    let alpha = cell.alpha.to_radians();
    let beta = cell.beta.to_radians();
    let gamma = cell.gamma.to_radians();

    let ca = alpha.cos();
    let cb = beta.cos();
    let cg = gamma.cos();
    let sg = gamma.sin();
    if sg.abs() < 1e-10 {
        return Err(CrysError::InvalidParameter(
            "Invalid gamma angle".to_string(),
        ));
    }

    let ax = cell.a;
    let bx = cell.b * cg;
    let by = cell.b * sg;
    let cx = cell.c * cb;
    let cy = cell.c * (ca - cb * cg) / sg;
    let cz_sq = (cell.c * cell.c - cx * cx - cy * cy).max(0.0);
    let cz = cz_sq.sqrt();
    if cz < 1e-10 {
        return Err(CrysError::InvalidParameter(
            "Degenerate unit cell volume".to_string(),
        ));
    }

    // Columns are a, b, c
    Ok([[ax, bx, cx], [0.0, by, cy], [0.0, 0.0, cz]])
}

/// Reciprocal lattice matrix B = (M^-1)^T (crystallographic convention: |a*| = 1/d_100, without 2*pi).
/// For Miller indices h = [h, k, l], reciprocal vector g = B * h has |g| = 1 / d_hkl.
pub fn reciprocal_matrix(cell: &UnitCell) -> CrysResult<Mat3> {
    let m = cell_matrix(cell)?;
    let inv = mat3_inverse(&m)?;
    Ok(mat3_transpose(&inv))
}

/// Reciprocal metric tensor G* = B^T * B, such that 1 / d_hkl^2 = h^T * G* * h.
pub fn reciprocal_metric_tensor(cell: &UnitCell) -> CrysResult<Mat3> {
    let b = reciprocal_matrix(cell)?;
    let bt = mat3_transpose(&b);
    Ok(mat3_mul(&bt, &b))
}

pub fn d_spacing(g_star: &Mat3, h: i32, k: i32, l: i32) -> f64 {
    let hv = [h as f64, k as f64, l as f64];
    let gh = mat3_mul_vec(g_star, hv);
    let inv_d2 = dot(hv, gh);
    if inv_d2 <= 1e-16 {
        f64::INFINITY
    } else {
        1.0 / inv_d2.sqrt()
    }
}

pub fn resolve_sym_ops(structure: &CrystalStructure) -> CrysResult<(Vec<SymOp>, String, u16)> {
    if !structure.sym_ops.is_empty() {
        let mut ops = Vec::with_capacity(structure.sym_ops.len());
        for s in &structure.sym_ops {
            ops.push(parse_sym_op(s)?);
        }
        let (sg_name, sg_num) =
            match find_space_group(&structure.space_group, structure.space_group_number) {
                Ok(sg) => (sg.xhm.clone(), sg.number),
                Err(_) => (
                    if structure.space_group.is_empty() {
                        "P 1".to_string()
                    } else {
                        structure.space_group.clone()
                    },
                    structure.space_group_number.unwrap_or(1),
                ),
            };
        return Ok((ops, sg_name, sg_num));
    }

    let sg = if structure.space_group.trim().is_empty() && structure.space_group_number.is_none() {
        find_space_group("P 1", Some(1))?
    } else {
        find_space_group(&structure.space_group, structure.space_group_number)?
    };
    let ops = expand_space_group_ops(sg)?;
    Ok((ops, sg.xhm.clone(), sg.number))
}

fn wrap_fract(x: f64) -> f64 {
    let mut v = x.rem_euclid(1.0);
    if (1.0 - v).abs() < 1e-6 || v.abs() < 1e-6 {
        v = 0.0;
    }
    v
}

fn periodic_fract_diff(a: Vec3, b: Vec3) -> Vec3 {
    let mut d = [0.0; 3];
    for i in 0..3 {
        let mut x = a[i] - b[i];
        x -= x.round();
        d[i] = x;
    }
    d
}

/// Expand asymmetric unit sites into the full conventional unit cell using symmetry operations.
pub fn expand_unit_cell(structure: &CrystalStructure) -> CrysResult<(Vec<ExpandedAtom>, String, u16)> {
    let m = cell_matrix(&structure.cell)?;
    let (ops, sg_name, sg_num) = resolve_sym_ops(structure)?;
    let shift = structure.origin_shift;

    let mut atoms: Vec<ExpandedAtom> = Vec::new();
    let merge_tol_ang = 0.05;

    for site in &structure.sites {
        let base_f = [
            site.fract[0] + shift[0],
            site.fract[1] + shift[1],
            site.fract[2] + shift[2],
        ];
        for op in &ops {
            let raw = op.apply(base_f);
            let wrapped = [wrap_fract(raw[0]), wrap_fract(raw[1]), wrap_fract(raw[2])];

            let mut duplicate = false;
            for existing in &atoms {
                if existing.element == site.element {
                    let df = periodic_fract_diff(wrapped, existing.fract);
                    let dc = mat3_mul_vec(&m, df);
                    if norm(dc) < merge_tol_ang {
                        duplicate = true;
                        break;
                    }
                }
            }
            if !duplicate {
                let cart = mat3_mul_vec(&m, wrapped);
                let idx = atoms.len();
                atoms.push(ExpandedAtom {
                    index: idx,
                    label: site.label.clone(),
                    element: site.element.clone(),
                    fract: wrapped,
                    cart,
                    occupancy: site.occupancy,
                    u_iso: site.u_iso,
                    color: element_color(&site.element),
                    radius: element_display_radius(&site.element),
                    covalent_radius: element_covalent_radius(&site.element),
                });
            }
        }
    }

    Ok((atoms, sg_name, sg_num))
}

pub fn format_formula(atoms: &[ExpandedAtom]) -> String {
    let mut counts: BTreeMap<&str, f64> = BTreeMap::new();
    for a in atoms {
        *counts.entry(&a.element).or_insert(0.0) += a.occupancy;
    }
    let mut out = String::new();
    for (el, count) in counts {
        let rounded = count.round();
        if (count - rounded).abs() < 1e-3 {
            let n = rounded as i64;
            if n == 1 {
                out.push_str(el);
            } else {
                out.push_str(&format!("{}{}", el, n));
            }
        } else {
            out.push_str(&format!("{}{:.2}", el, count));
        }
    }
    out
}

fn bond_limits(
    el1: &str,
    r1: f64,
    el2: &str,
    r2: f64,
    bond_specs: &[BondSpec],
    bond_factor: f64,
) -> Option<(f64, f64)> {
    if !bond_specs.is_empty() {
        for spec in bond_specs {
            let match_fwd = (spec.elem1 == "*" || spec.elem1.eq_ignore_ascii_case(el1))
                && (spec.elem2 == "*" || spec.elem2.eq_ignore_ascii_case(el2));
            let match_rev = (spec.elem1 == "*" || spec.elem1.eq_ignore_ascii_case(el2))
                && (spec.elem2 == "*" || spec.elem2.eq_ignore_ascii_case(el1));
            if match_fwd || match_rev {
                return Some((spec.min_dist.max(0.4), spec.max_dist));
            }
        }
    }
    let max_d = (r1 + r2) * bond_factor;
    Some((0.4, max_d))
}

/// Build the complete 3D visualization scene (supercell atoms, bonds, convex-hull polyhedra, unit cell wireframe).
pub fn build_scene_3d(
    structure: &CrystalStructure,
    options: &Scene3DOptions,
) -> CrysResult<Scene3D> {
    let m = cell_matrix(&structure.cell)?;
    let (unit_atoms, sg_name, sg_num) = expand_unit_cell(structure)?;
    let formula = format_formula(&unit_atoms);

    let na = options.supercell[0].clamp(1, 5);
    let nb = options.supercell[1].clamp(1, 5);
    let nc = options.supercell[2].clamp(1, 5);

    // Center the supercell around the origin for comfortable viewing
    let center_f = [na as f64 * 0.5, nb as f64 * 0.5, nc as f64 * 0.5];
    let center_c = mat3_mul_vec(&m, center_f);

    let mut atoms: Vec<ExpandedAtom> = Vec::with_capacity(unit_atoms.len() * na * nb * nc);
    let boundary_eps = 1e-4;
    let merge_tol_ang = 0.05;

    let push_unique_atom = |atoms: &mut Vec<ExpandedAtom>, ua: &ExpandedAtom, f: Vec3| {
        let c = sub(mat3_mul_vec(&m, f), center_c);
        for existing in atoms.iter() {
            if existing.element == ua.element && norm(sub(existing.cart, c)) < merge_tol_ang {
                return;
            }
        }
        let idx = atoms.len();
        atoms.push(ExpandedAtom {
            index: idx,
            label: ua.label.clone(),
            element: ua.element.clone(),
            fract: f,
            cart: c,
            occupancy: ua.occupancy,
            u_iso: ua.u_iso,
            color: ua.color.clone(),
            radius: ua.radius,
            covalent_radius: ua.covalent_radius,
        });
    };

    // 1. Populate supercell [0, na] x [0, nb] x [0, nc], including atoms on outer faces/edges/corners (f == 0 -> f == n)
    for ia in 0..=na {
        for ib in 0..=nb {
            for ic in 0..=nc {
                for ua in &unit_atoms {
                    if (ia == na && ua.fract[0] > boundary_eps)
                        || (ib == nb && ua.fract[1] > boundary_eps)
                        || (ic == nc && ua.fract[2] > boundary_eps)
                    {
                        continue;
                    }
                    let f = [
                        ua.fract[0] + ia as f64,
                        ua.fract[1] + ib as f64,
                        ua.fract[2] + ic as f64,
                    ];
                    push_unique_atom(&mut atoms, ua, f);
                }
            }
        }
    }

    // 2. Complete covalent/coordination bonds across periodic boundaries for atoms inside the supercell
    //    so no boundary atom is left with missing bonds or dangling unbonded ligands.
    let base_count = atoms.len();
    let mut extra_boundary_atoms: Vec<(ExpandedAtom, Vec3)> = Vec::new();
    for i in 0..base_count {
        let a_i = &atoms[i];
        let base_ia = a_i.fract[0].floor() as i32;
        let base_ib = a_i.fract[1].floor() as i32;
        let base_ic = a_i.fract[2].floor() as i32;

        for da in -1..=1 {
            for db in -1..=1 {
                for dc in -1..=1 {
                    let tia = base_ia + da;
                    let tib = base_ib + db;
                    let tic = base_ic + dc;
                    // Only search periodic images outside the already-generated [0, na) x [0, nb) x [0, nc) interior
                    let inside_interior = tia >= 0
                        && tia < na as i32
                        && tib >= 0
                        && tib < nb as i32
                        && tic >= 0
                        && tic < nc as i32;
                    if inside_interior {
                        continue;
                    }
                    for ua in &unit_atoms {
                        if let Some((min_d, max_d)) = bond_limits(
                            &a_i.element,
                            a_i.covalent_radius,
                            &ua.element,
                            ua.covalent_radius,
                            &structure.bond_specs,
                            options.bond_factor,
                        ) {
                            let f_cand = [
                                ua.fract[0] + tia as f64,
                                ua.fract[1] + tib as f64,
                                ua.fract[2] + tic as f64,
                            ];
                            let c_cand = sub(mat3_mul_vec(&m, f_cand), center_c);
                            let d = norm(sub(a_i.cart, c_cand));
                            if d >= min_d && d <= max_d {
                                extra_boundary_atoms.push((ua.clone(), f_cand));
                            }
                        }
                    }
                }
            }
        }
    }
    for (ua, f) in extra_boundary_atoms {
        push_unique_atom(&mut atoms, &ua, f);
    }

    // 3. Build bonds between all displayed atoms
    let mut bonds: Vec<Bond3D> = Vec::new();
    let mut neighbors: Vec<Vec<usize>> = vec![Vec::new(); atoms.len()];

    for i in 0..atoms.len() {
        for j in (i + 1)..atoms.len() {
            if let Some((min_d, max_d)) = bond_limits(
                &atoms[i].element,
                atoms[i].covalent_radius,
                &atoms[j].element,
                atoms[j].covalent_radius,
                &structure.bond_specs,
                options.bond_factor,
            ) {
                let d = norm(sub(atoms[i].cart, atoms[j].cart));
                if d >= min_d && d <= max_d {
                    bonds.push(Bond3D {
                        atom1: i,
                        atom2: j,
                        pos1: atoms[i].cart,
                        pos2: atoms[j].cart,
                        color1: atoms[i].color.clone(),
                        color2: atoms[j].color.clone(),
                        length: d,
                    });
                    neighbors[i].push(j);
                    neighbors[j].push(i);
                }
            }
        }
    }

    // 4. Build coordination polyhedra via 3D convex hull of ligand coordinates (centered on interior supercell atoms)
    let mut polyhedra: Vec<Polyhedron3D> = Vec::new();
    if options.show_polyhedra {
        let min_coord = options.poly_min_coord.max(4);
        let distinct_elements: HashSet<&str> =
            unit_atoms.iter().map(|a| a.element.as_str()).collect();
        let multi_element = distinct_elements.len() > 1;

        for i in 0..base_count {
            let nbrs = &neighbors[i];
            if nbrs.len() < min_coord {
                continue;
            }
            if multi_element
                && matches!(
                    atoms[i].element.as_str(),
                    "O" | "F" | "Cl" | "Br" | "I" | "S" | "N"
                )
            {
                continue;
            }
            let pts: Vec<Vec3> = nbrs.iter().map(|&j| atoms[j].cart).collect();
            if let Some((triangles, edges)) = convex_hull_3d(&pts) {
                polyhedra.push(Polyhedron3D {
                    center_index: i,
                    center_element: atoms[i].element.clone(),
                    color: atoms[i].color.clone(),
                    vertices: pts,
                    triangles,
                    edges,
                });
            }
        }
    }

    // Lattice vectors (a, b, c)
    let va = [m[0][0], m[1][0], m[2][0]];
    let vb = [m[0][1], m[1][1], m[2][1]];
    let vc = [m[0][2], m[1][2], m[2][2]];

    // 5. Full supercell unit-cell wireframe covering all na x nb x nc cells (deduplicated grid edges)
    let grid_pt = |ia: usize, ib: usize, ic: usize| -> Vec3 {
        let f = [ia as f64, ib as f64, ic as f64];
        sub(mat3_mul_vec(&m, f), center_c)
    };
    let mut cell_edges: Vec<[Vec3; 2]> = Vec::new();
    // Edges along a-axis
    for ib in 0..=nb {
        for ic in 0..=nc {
            cell_edges.push([grid_pt(0, ib, ic), grid_pt(na, ib, ic)]);
        }
    }
    // Edges along b-axis
    for ia in 0..=na {
        for ic in 0..=nc {
            cell_edges.push([grid_pt(ia, 0, ic), grid_pt(ia, nb, ic)]);
        }
    }
    // Edges along c-axis
    for ia in 0..=na {
        for ib in 0..=nb {
            cell_edges.push([grid_pt(ia, ib, 0), grid_pt(ia, ib, nc)]);
        }
    }

    Ok(Scene3D {
        title: structure.title.clone(),
        space_group: sg_name,
        space_group_number: sg_num,
        cell: structure.cell.clone(),
        volume: structure.cell.volume(),
        formula,
        lattice_vectors: [va, vb, vc],
        cell_edges,
        atoms,
        bonds,
        polyhedra,
        supercell: [na, nb, nc],
    })
}

/// Exact 3D convex hull for small point sets (coordination polyhedra, typically 4..16 vertices).
/// Returns outward-oriented triangles and unique non-coplanar wireframe edges.
pub fn convex_hull_3d(pts: &[Vec3]) -> Option<(Vec<[usize; 3]>, Vec<[usize; 2]>)> {
    let n = pts.len();
    if n < 4 {
        return None;
    }

    // Compute centroid
    let mut centroid = [0.0; 3];
    for p in pts {
        centroid = add(centroid, *p);
    }
    centroid = scale(centroid, 1.0 / n as f64);

    let eps = 1e-5;
    let mut faces: Vec<([usize; 3], Vec3)> = Vec::new();
    let mut seen_planes: Vec<(Vec3, f64)> = Vec::new();

    for i in 0..n {
        for j in (i + 1)..n {
            for k in (j + 1)..n {
                let ab = sub(pts[j], pts[i]);
                let ac = sub(pts[k], pts[i]);
                let mut normal = cross(ab, ac);
                let area2 = norm(normal);
                if area2 < eps {
                    continue;
                }
                normal = scale(normal, 1.0 / area2);
                // Orient outward from centroid
                let mut tri = [i, j, k];
                if dot(normal, sub(pts[i], centroid)) < 0.0 {
                    normal = scale(normal, -1.0);
                    tri = [i, k, j];
                }
                let d_plane = dot(normal, pts[i]);

                // Check all points lie on or behind this plane
                let mut all_behind = true;
                for p in pts {
                    if dot(normal, *p) - d_plane > eps {
                        all_behind = false;
                        break;
                    }
                }
                if !all_behind {
                    continue;
                }

                // Skip duplicate coplanar plane if already triangulated
                if seen_planes
                    .iter()
                    .any(|(pn, pd)| dot(*pn, normal) > 1.0 - 1e-4 && (pd - d_plane).abs() < 1e-3)
                {
                    continue;
                }
                seen_planes.push((normal, d_plane));

                // Collect all coplanar vertices on this face and sort them CCW around normal
                let mut coplanar: Vec<usize> = (0..n)
                    .filter(|&idx| (dot(normal, pts[idx]) - d_plane).abs() < 1e-3)
                    .collect();
                if coplanar.len() < 3 {
                    continue;
                }

                let mut f_center = [0.0; 3];
                for &idx in &coplanar {
                    f_center = add(f_center, pts[idx]);
                }
                f_center = scale(f_center, 1.0 / coplanar.len() as f64);

                let u = normalize(sub(pts[coplanar[0]], f_center));
                let v = cross(normal, u);
                coplanar.sort_by(|&a, &b| {
                    let da = sub(pts[a], f_center);
                    let db = sub(pts[b], f_center);
                    let ang_a = dot(da, v).atan2(dot(da, u));
                    let ang_b = dot(db, v).atan2(dot(db, u));
                    ang_a
                        .partial_cmp(&ang_b)
                        .unwrap_or(std::cmp::Ordering::Equal)
                });

                // Fan-triangulate the convex polygon face
                for m in 1..(coplanar.len() - 1) {
                    let t = [coplanar[0], coplanar[m], coplanar[m + 1]];
                    let _ = tri; // suppress unused warning
                    faces.push((t, normal));
                }
            }
        }
    }

    if faces.is_empty() {
        return None;
    }

    // Collect wireframe edges: keep edges shared by two non-coplanar faces (or boundary edges)
    let mut edge_normals: BTreeMap<(usize, usize), Vec<Vec3>> = BTreeMap::new();
    let mut triangles = Vec::with_capacity(faces.len());
    for (tri, normal) in faces {
        triangles.push(tri);
        for &(a, b) in &[(tri[0], tri[1]), (tri[1], tri[2]), (tri[2], tri[0])] {
            let key = if a < b { (a, b) } else { (b, a) };
            edge_normals.entry(key).or_default().push(normal);
        }
    }

    let mut edges = Vec::new();
    for ((a, b), norms) in edge_normals {
        if norms.len() == 1 || (norms.len() >= 2 && dot(norms[0], norms[1]) < 0.999) {
            edges.push([a, b]);
        }
    }

    Some((triangles, edges))
}
