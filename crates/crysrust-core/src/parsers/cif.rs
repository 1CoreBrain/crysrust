use crate::crystallography::{cell_matrix, mat3_inverse, mat3_mul_vec};
use crate::elements::normalize_element_symbol;
use crate::types::{AtomSite, CrysError, CrysResult, CrystalStructure, UnitCell};
use std::collections::HashMap;
use std::f64::consts::PI;

/// Strip crystallographic uncertainty in parentheses, e.g. "5.4307(2)" -> 5.4307.
fn parse_cif_float(s: &str) -> Option<f64> {
    let trimmed = s.trim();
    if trimmed == "." || trimmed == "?" || trimmed.is_empty() {
        return None;
    }
    let clean = match trimmed.find('(') {
        Some(idx) => &trimmed[..idx],
        None => trimmed,
    };
    clean.parse::<f64>().ok()
}

/// Tokenize an IUCr CIF 1.1/2.0 text stream (handles comments `#`, single/double quotes, and `;` multiline text blocks).
fn tokenize_cif(input: &str) -> Vec<String> {
    let mut tokens = Vec::new();
    let lines: Vec<&str> = input.lines().collect();
    let mut line_idx = 0;

    while line_idx < lines.len() {
        let line = lines[line_idx];
        // Semicolon multiline text block at column 0
        if line.starts_with(';') {
            let mut block = String::new();
            block.push_str(&line[1..]);
            line_idx += 1;
            while line_idx < lines.len() && !lines[line_idx].starts_with(';') {
                if !block.is_empty() {
                    block.push('\n');
                }
                block.push_str(lines[line_idx]);
                line_idx += 1;
            }
            tokens.push(block.trim().to_string());
            line_idx += 1;
            continue;
        }

        let chars: Vec<char> = line.chars().collect();
        let mut i = 0;
        while i < chars.len() {
            while i < chars.len() && chars[i].is_whitespace() {
                i += 1;
            }
            if i >= chars.len() || chars[i] == '#' {
                break;
            }
            if chars[i] == '\'' || chars[i] == '"' {
                let quote = chars[i];
                i += 1;
                let mut tok = String::new();
                while i < chars.len() {
                    if chars[i] == quote
                        && (i + 1 >= chars.len() || chars[i + 1].is_whitespace())
                    {
                        i += 1;
                        break;
                    }
                    tok.push(chars[i]);
                    i += 1;
                }
                tokens.push(tok);
            } else {
                let mut tok = String::new();
                while i < chars.len() && !chars[i].is_whitespace() {
                    tok.push(chars[i]);
                    i += 1;
                }
                tokens.push(tok);
            }
        }

        line_idx += 1;
    }

    tokens
}

pub fn parse_cif(input: &str) -> CrysResult<CrystalStructure> {
    let tokens = tokenize_cif(input);
    let mut scalars: HashMap<String, String> = HashMap::new();
    let mut loops: Vec<(Vec<String>, Vec<Vec<String>>)> = Vec::new();
    let mut data_block_name = String::new();

    let mut i = 0;
    while i < tokens.len() {
        let tok = &tokens[i];
        let low = tok.to_ascii_lowercase();

        if low.starts_with("data_") {
            if data_block_name.is_empty() {
                data_block_name = tok[5..].to_string();
            }
            i += 1;
            continue;
        }

        if low == "loop_" {
            i += 1;
            let mut headers = Vec::new();
            while i < tokens.len() && tokens[i].starts_with('_') {
                headers.push(tokens[i].to_ascii_lowercase());
                i += 1;
            }
            let ncols = headers.len();
            if ncols == 0 {
                continue;
            }
            let mut rows = Vec::new();
            let mut current_row = Vec::with_capacity(ncols);
            while i < tokens.len() {
                let t = &tokens[i];
                let tl = t.to_ascii_lowercase();
                if t.starts_with('_') || tl == "loop_" || tl.starts_with("data_") {
                    break;
                }
                current_row.push(t.clone());
                if current_row.len() == ncols {
                    rows.push(current_row);
                    current_row = Vec::with_capacity(ncols);
                }
                i += 1;
            }
            loops.push((headers, rows));
            continue;
        }

        if tok.starts_with('_') {
            if i + 1 < tokens.len() {
                scalars.insert(low, tokens[i + 1].clone());
                i += 2;
            } else {
                i += 1;
            }
            continue;
        }

        i += 1;
    }

    // Unit cell parameters (support Angstrom, pm, nm variants)
    let get_len = |base: &str| -> Option<f64> {
        if let Some(v) = scalars.get(base).and_then(|s| parse_cif_float(s)) {
            return Some(v);
        }
        if let Some(v) = scalars
            .get(&format!("{}_pm", base))
            .and_then(|s| parse_cif_float(s))
        {
            return Some(v * 0.01);
        }
        if let Some(v) = scalars
            .get(&format!("{}_nm", base))
            .and_then(|s| parse_cif_float(s))
        {
            return Some(v * 10.0);
        }
        None
    };

    let a = get_len("_cell_length_a")
        .ok_or_else(|| CrysError::Parse("Missing _cell_length_a in CIF".to_string()))?;
    let b = get_len("_cell_length_b").unwrap_or(a);
    let c = get_len("_cell_length_c").unwrap_or(a);
    let alpha = scalars
        .get("_cell_angle_alpha")
        .and_then(|s| parse_cif_float(s))
        .unwrap_or(90.0);
    let beta = scalars
        .get("_cell_angle_beta")
        .and_then(|s| parse_cif_float(s))
        .unwrap_or(90.0);
    let gamma = scalars
        .get("_cell_angle_gamma")
        .and_then(|s| parse_cif_float(s))
        .unwrap_or(90.0);

    let cell = UnitCell {
        a,
        b,
        c,
        alpha,
        beta,
        gamma,
    };

    // Space group identification
    let space_group = scalars
        .get("_space_group_name_h-m_alt")
        .or_else(|| scalars.get("_symmetry_space_group_name_h-m"))
        .or_else(|| scalars.get("_space_group_name_hall"))
        .or_else(|| scalars.get("_symmetry_space_group_name_hall"))
        .cloned()
        .unwrap_or_default();

    let space_group_number = scalars
        .get("_space_group_it_number")
        .or_else(|| scalars.get("_symmetry_int_tables_number"))
        .and_then(|s| s.trim().parse::<u16>().ok());

    // Explicit symmetry operations from loop
    let mut sym_ops = Vec::new();
    for (headers, rows) in &loops {
        if let Some(col) = headers.iter().position(|h| {
            h == "_space_group_symop_operation_xyz" || h == "_symmetry_equiv_pos_as_xyz"
        }) {
            for row in rows {
                if let Some(op) = row.get(col) {
                    let cleaned = op.trim();
                    if !cleaned.is_empty() {
                        sym_ops.push(cleaned.to_string());
                    }
                }
            }
        }
    }

    // Anisotropic displacement parameters map (label -> [u11, u22, u33, u12, u13, u23])
    let mut aniso_map: HashMap<String, [f64; 6]> = HashMap::new();
    for (headers, rows) in &loops {
        let lbl_col = headers.iter().position(|h| h == "_atom_site_aniso_label");
        let u11 = headers.iter().position(|h| h == "_atom_site_aniso_u_11");
        let u22 = headers.iter().position(|h| h == "_atom_site_aniso_u_22");
        let u33 = headers.iter().position(|h| h == "_atom_site_aniso_u_33");
        let u12 = headers.iter().position(|h| h == "_atom_site_aniso_u_12");
        let u13 = headers.iter().position(|h| h == "_atom_site_aniso_u_13");
        let u23 = headers.iter().position(|h| h == "_atom_site_aniso_u_23");
        if let (Some(lc), Some(c11), Some(c22), Some(c33)) = (lbl_col, u11, u22, u33) {
            for row in rows {
                let vals = [
                    parse_cif_float(&row[c11]).unwrap_or(0.0),
                    parse_cif_float(&row[c22]).unwrap_or(0.0),
                    parse_cif_float(&row[c33]).unwrap_or(0.0),
                    u12.and_then(|c| parse_cif_float(&row[c])).unwrap_or(0.0),
                    u13.and_then(|c| parse_cif_float(&row[c])).unwrap_or(0.0),
                    u23.and_then(|c| parse_cif_float(&row[c])).unwrap_or(0.0),
                ];
                aniso_map.insert(row[lc].clone(), vals);
            }
        }
    }

    // Atom sites (fractional or Cartesian)
    let m_inv = cell_matrix(&cell).and_then(|m| mat3_inverse(&m)).ok();
    let mut sites = Vec::new();
    for (headers, rows) in &loops {
        let fx = headers.iter().position(|h| h == "_atom_site_fract_x");
        let fy = headers.iter().position(|h| h == "_atom_site_fract_y");
        let fz = headers.iter().position(|h| h == "_atom_site_fract_z");
        let cx = headers.iter().position(|h| h == "_atom_site_cartn_x");
        let cy = headers.iter().position(|h| h == "_atom_site_cartn_y");
        let cz = headers.iter().position(|h| h == "_atom_site_cartn_z");

        let has_fract = fx.is_some() && fy.is_some() && fz.is_some();
        let has_cart = cx.is_some() && cy.is_some() && cz.is_some();
        if !has_fract && !has_cart {
            continue;
        }

        let lbl_col = headers.iter().position(|h| h == "_atom_site_label");
        let sym_col = headers.iter().position(|h| h == "_atom_site_type_symbol");
        let occ_col = headers.iter().position(|h| h == "_atom_site_occupancy");
        let u_col = headers.iter().position(|h| h == "_atom_site_u_iso_or_equiv");
        let b_col = headers.iter().position(|h| h == "_atom_site_b_iso_or_equiv");

        for (r_idx, row) in rows.iter().enumerate() {
            let fract = if has_fract {
                let x = parse_cif_float(&row[fx.unwrap()]);
                let y = parse_cif_float(&row[fy.unwrap()]);
                let z = parse_cif_float(&row[fz.unwrap()]);
                match (x, y, z) {
                    (Some(x), Some(y), Some(z)) => [x, y, z],
                    _ => continue,
                }
            } else if let Some(inv) = &m_inv {
                let x = parse_cif_float(&row[cx.unwrap()]);
                let y = parse_cif_float(&row[cy.unwrap()]);
                let z = parse_cif_float(&row[cz.unwrap()]);
                match (x, y, z) {
                    (Some(x), Some(y), Some(z)) => mat3_mul_vec(inv, [x, y, z]),
                    _ => continue,
                }
            } else {
                continue;
            };

            let label = lbl_col
                .and_then(|c| row.get(c))
                .cloned()
                .unwrap_or_else(|| format!("A{}", r_idx + 1));
            let raw_sym = sym_col
                .and_then(|c| row.get(c))
                .filter(|s| *s != "." && *s != "?")
                .cloned()
                .unwrap_or_else(|| label.clone());
            let element = normalize_element_symbol(&raw_sym);
            let occupancy = occ_col
                .and_then(|c| parse_cif_float(&row[c]))
                .unwrap_or(1.0);
            let u_iso = u_col
                .and_then(|c| parse_cif_float(&row[c]))
                .or_else(|| {
                    b_col
                        .and_then(|c| parse_cif_float(&row[c]))
                        .map(|b| b / (8.0 * PI * PI))
                })
                .unwrap_or(0.005);

            let u_ani = aniso_map.get(&label).copied();
            sites.push(AtomSite {
                label,
                element,
                fract,
                occupancy,
                u_iso,
                u_ani,
                oxidation: None,
            });
        }
    }

    if sites.is_empty() {
        return Err(CrysError::Parse("No atomic sites found in CIF".to_string()));
    }

    let title = scalars
        .get("_chemical_name_mineral")
        .or_else(|| scalars.get("_chemical_name_common"))
        .or_else(|| scalars.get("_chemical_name_systematic"))
        .or_else(|| scalars.get("_chemical_formula_sum"))
        .cloned()
        .filter(|s| !s.is_empty() && s != "?")
        .unwrap_or_else(|| {
            if !data_block_name.is_empty() {
                data_block_name
            } else {
                "CIF Structure".to_string()
            }
        });

    Ok(CrystalStructure {
        title,
        notes: Vec::new(),
        cell,
        space_group,
        space_group_number,
        sym_ops,
        origin_shift: [0.0, 0.0, 0.0],
        sites,
        bond_specs: Vec::new(),
        source_format: "cif".to_string(),
    })
}

pub fn export_cif(structure: &CrystalStructure) -> String {
    let safe_block: String = structure
        .title
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '_' })
        .collect();
    let mut out = String::new();
    out.push_str(&format!("data_{}\n", if safe_block.is_empty() { "crysrust" } else { &safe_block }));
    out.push_str(&format!("_chemical_name_common '{}'\n", structure.title.replace('\'', "")));
    out.push_str(&format!("_cell_length_a    {:.6}\n", structure.cell.a));
    out.push_str(&format!("_cell_length_b    {:.6}\n", structure.cell.b));
    out.push_str(&format!("_cell_length_c    {:.6}\n", structure.cell.c));
    out.push_str(&format!("_cell_angle_alpha {:.4}\n", structure.cell.alpha));
    out.push_str(&format!("_cell_angle_beta  {:.4}\n", structure.cell.beta));
    out.push_str(&format!("_cell_angle_gamma {:.4}\n", structure.cell.gamma));

    if !structure.space_group.is_empty() {
        out.push_str(&format!(
            "_space_group_name_H-M_alt '{}'\n",
            structure.space_group
        ));
    }
    if let Some(num) = structure.space_group_number {
        out.push_str(&format!("_space_group_IT_number {}\n", num));
    }

    if !structure.sym_ops.is_empty() {
        out.push_str("\nloop_\n_space_group_symop_operation_xyz\n");
        for op in &structure.sym_ops {
            out.push_str(&format!("'{}'\n", op));
        }
    }

    out.push_str("\nloop_\n");
    out.push_str("_atom_site_label\n");
    out.push_str("_atom_site_type_symbol\n");
    out.push_str("_atom_site_fract_x\n");
    out.push_str("_atom_site_fract_y\n");
    out.push_str("_atom_site_fract_z\n");
    out.push_str("_atom_site_occupancy\n");
    out.push_str("_atom_site_U_iso_or_equiv\n");

    for site in &structure.sites {
        out.push_str(&format!(
            "{:<8} {:<4} {:10.6} {:10.6} {:10.6} {:7.4} {:8.5}\n",
            site.label,
            site.element,
            site.fract[0] + structure.origin_shift[0],
            site.fract[1] + structure.origin_shift[1],
            site.fract[2] + structure.origin_shift[2],
            site.occupancy,
            site.u_iso
        ));
    }

    out
}
