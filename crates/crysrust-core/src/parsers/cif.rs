use crate::crystallography::{cell_matrix, equivalent_u, mat3_inverse, mat3_mul_vec};
use crate::elements::{get_element, normalize_element_symbol};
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
    clean.parse::<f64>().ok().filter(|v| v.is_finite())
}

// Only bare tokens can introduce a block, loop or data name.
struct Token {
    text: String,
    bare: bool,
}

impl Token {
    fn is_tag(&self) -> bool {
        self.bare && self.text.starts_with('_')
    }

    fn keyword(&self, word: &str) -> bool {
        self.bare && self.text.eq_ignore_ascii_case(word)
    }

    fn block_name(&self) -> Option<&str> {
        (self.bare && self.text.get(..5)?.eq_ignore_ascii_case("data_")).then(|| &self.text[5..])
    }
}

fn tokenize_cif(input: &str) -> Vec<Token> {
    let mut tokens = Vec::new();
    let lines: Vec<&str> = input.lines().collect();
    let mut line_idx = 0;

    while line_idx < lines.len() {
        let mut line = lines[line_idx];
        // Semicolon multiline text block at column 0
        if let Some(first_line) = line.strip_prefix(';') {
            let mut block = first_line.to_owned();
            line_idx += 1;
            while line_idx < lines.len() && !lines[line_idx].starts_with(';') {
                if !block.is_empty() {
                    block.push('\n');
                }
                block.push_str(lines[line_idx]);
                line_idx += 1;
            }
            tokens.push(Token {
                text: block.trim().to_string(),
                bare: false,
            });
            // A closing delimiter can be followed by the rest of a loop row.
            let Some(end) = lines.get(line_idx) else {
                break;
            };
            line = &end[1..];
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
                    if chars[i] == quote && (i + 1 >= chars.len() || chars[i + 1].is_whitespace()) {
                        i += 1;
                        break;
                    }
                    tok.push(chars[i]);
                    i += 1;
                }
                tokens.push(Token {
                    text: tok,
                    bare: false,
                });
            } else {
                let mut tok = String::new();
                while i < chars.len() && !chars[i].is_whitespace() {
                    tok.push(chars[i]);
                    i += 1;
                }
                tokens.push(Token {
                    text: tok,
                    bare: true,
                });
            }
        }

        line_idx += 1;
    }

    tokens
}

pub fn parse_cif(input: &str) -> CrysResult<CrystalStructure> {
    let mut structures = parse_cif_blocks(input)?;
    if structures.len() != 1 {
        return Err(CrysError::Parse(
            "Multiple structures in CIF. Use parse_cif_blocks to select one.".into(),
        ));
    }
    Ok(structures.remove(0))
}

/// Keep every block's scalars, symmetry, sites and displacement data independent.
/// Publication-only blocks have no atom coordinates and are skipped.
pub fn parse_cif_blocks(input: &str) -> CrysResult<Vec<CrystalStructure>> {
    let input = input.trim_start_matches('\u{feff}');
    if input.trim_start().starts_with("<?xml") {
        return Err(CrysError::Parse(
            "XML file. Export the structure as CIF or CMTX first.".into(),
        ));
    }
    let tokens = tokenize_cif(input);
    let mut structures = Vec::new();
    let mut start = 0;
    for end in (0..tokens.len())
        .filter(|&i| tokens[i].block_name().is_some())
        .chain(std::iter::once(tokens.len()))
    {
        let block = &tokens[start..end];
        start = end;
        if !block.iter().any(|t| {
            t.is_tag()
                && matches!(
                    t.text.to_ascii_lowercase().as_str(),
                    "_atom_site_fract_x"
                        | "_atom_site_fract_y"
                        | "_atom_site_fract_z"
                        | "_atom_site_cartn_x"
                        | "_atom_site_cartn_y"
                        | "_atom_site_cartn_z"
                )
        }) {
            continue;
        }
        let name = block[0].block_name().unwrap_or_default();
        let structure = parse_block(block, name.to_owned()).map_err(|e| {
            if name.is_empty() {
                e
            } else {
                CrysError::Parse(format!("data_{name}: {e}"))
            }
        })?;
        if let Some(structure) = structure {
            structures.push(structure);
        }
    }
    if structures.is_empty() {
        if tokens
            .iter()
            .any(|t| t.is_tag() && t.text.to_ascii_lowercase().starts_with("_pd_"))
        {
            return Err(CrysError::Parse(
                "Powder data without atom coordinates. Open the structure CIF.".into(),
            ));
        }
        return Err(CrysError::Parse("No atomic sites found in CIF".into()));
    }
    Ok(structures)
}

// Some databases use a single quoted weighted type instead of separate site rows.
// Require explicit fractions and known elements. Do not guess or normalize ratios.
fn weighted_types(raw: &str) -> CrysResult<Vec<(String, f64)>> {
    let invalid = || CrysError::Parse(format!("Invalid mixed atom type {raw}"));
    let mut parts = Vec::new();
    for term in raw.split('+').map(str::trim) {
        let i = term
            .find(|c: char| c.is_ascii_alphabetic())
            .ok_or_else(invalid)?;
        let fraction = term[..i].trim().parse::<f64>().map_err(|_| invalid())?;
        let symbol = &term[i..];
        let element = get_element(symbol).ok_or_else(invalid)?;
        if !element.symbol.eq_ignore_ascii_case(symbol) || !(fraction > 0.0 && fraction <= 1.0) {
            return Err(invalid());
        }
        parts.push((element.symbol.clone(), fraction));
    }
    if (parts.iter().map(|p| p.1).sum::<f64>() - 1.0).abs() > 1e-6 {
        return Err(invalid());
    }
    Ok(parts)
}

fn parse_block(tokens: &[Token], data_block_name: String) -> CrysResult<Option<CrystalStructure>> {
    let mut scalars: HashMap<String, String> = HashMap::new();
    let mut loops: Vec<(Vec<String>, Vec<Vec<String>>)> = Vec::new();
    let mut i = 0;
    while i < tokens.len() {
        let tok = &tokens[i];
        if tok.keyword("loop_") {
            i += 1;
            let mut headers = Vec::new();
            while i < tokens.len() && tokens[i].is_tag() {
                headers.push(tokens[i].text.to_ascii_lowercase());
                i += 1;
            }
            if headers.is_empty() {
                return Err(CrysError::Parse("CIF loop has no columns".into()));
            }
            let start = i;
            while i < tokens.len()
                && !tokens[i].is_tag()
                && !tokens[i].keyword("loop_")
                && !tokens[i].keyword("stop_")
            {
                i += 1;
            }
            let rows = tokens[start..i].chunks_exact(headers.len());
            if !rows.remainder().is_empty() {
                return Err(CrysError::Parse(format!(
                    "Incomplete CIF loop near {}",
                    headers[0]
                )));
            }
            loops.push((
                headers,
                rows.map(|row| row.iter().map(|t| t.text.clone()).collect())
                    .collect(),
            ));
        } else if tok.is_tag() {
            let value = tokens
                .get(i + 1)
                .filter(|v| !v.is_tag() && !v.keyword("loop_"))
                .ok_or_else(|| CrysError::Parse(format!("Missing value for {}", tok.text)))?;
            scalars.insert(tok.text.to_ascii_lowercase(), value.text.clone());
            i += 2;
        } else {
            i += 1;
        }
    }

    // Superspace operations cannot be handled as ordinary 3D symmetry.
    if scalars
        .get("_cell_modulation_dimension")
        .and_then(|s| parse_cif_float(s))
        .is_some_and(|d| d > 0.0)
        || scalars
            .get("_space_group_ssg_name")
            .is_some_and(|s| !matches!(s.as_str(), "" | "?" | "."))
        || loops.iter().any(|(headers, _)| {
            headers
                .iter()
                .any(|h| h == "_space_group_symop_ssg_operation_algebraic")
        })
    {
        return Err(CrysError::Parse("Modulated structures require superspace symmetry. Supply a separate 3D average structure.".into()));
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
        let Some(label) = headers.iter().position(|h| h == "_atom_site_aniso_label") else {
            continue;
        };
        for (kind, scale) in [("u", 1.0), ("b", 1.0 / (8.0 * PI * PI))] {
            let cols = ["11", "22", "33", "12", "13", "23"].map(|ij| {
                let tag = format!("_atom_site_aniso_{kind}_{ij}");
                headers.iter().position(|h| *h == tag)
            });
            if cols.iter().all(Option::is_none) {
                continue;
            }
            for row in rows {
                let values = cols.map(|col| col.and_then(|c| parse_cif_float(&row[c])));
                if values.iter().all(Option::is_none)
                    && cols
                        .iter()
                        .flatten()
                        .all(|&i| matches!(row[i].as_str(), "." | "?"))
                {
                    continue;
                }
                if values[..3].iter().any(Option::is_none)
                    || cols
                        .iter()
                        .zip(values)
                        .any(|(c, v)| c.is_some() && !v.is_some_and(f64::is_finite))
                {
                    return Err(CrysError::Parse(format!(
                        "Incomplete displacement tensor for {}",
                        row[label]
                    )));
                }
                let u = values.map(|v| v.unwrap_or(0.0) * scale);
                if aniso_map.insert(row[label].clone(), u).is_some() {
                    return Err(CrysError::Parse(format!(
                        "Duplicate displacement tensor for {}",
                        row[label]
                    )));
                }
            }
        }
    }

    // Database CIFs may store isotropic values in a separate, differently
    // ordered table. Match only by the label within this data block.
    let mut separate_iso = HashMap::new();
    for (headers, rows) in &loops {
        let Some(label) = headers.iter().position(|h| h == "_atom_site_label_1") else {
            continue;
        };
        for (tag, factor) in [
            ("_atom_site_u_iso_or_equiv", 1.0),
            ("_atom_site_b_iso_or_equiv", 1.0 / (8.0 * PI * PI)),
        ] {
            if let Some(column) = headers.iter().position(|h| h == tag) {
                for row in rows {
                    if let Some(value) = parse_cif_float(&row[column]) {
                        separate_iso
                            .entry(row[label].as_str())
                            .or_insert(value * factor);
                    }
                }
            }
        }
    }

    // Atom sites (fractional or Cartesian)
    let m_inv = mat3_inverse(&cell_matrix(&cell)?)?;
    let mut labels = std::collections::HashSet::new();
    let mut sites = Vec::new();
    let mut placeholder = false;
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
        let u_col = headers
            .iter()
            .position(|h| h == "_atom_site_u_iso_or_equiv");
        let b_col = headers
            .iter()
            .position(|h| h == "_atom_site_b_iso_or_equiv");

        for (r_idx, row) in rows.iter().enumerate() {
            // Some database exports include an empty alternative setting.
            // A partially specified atom must still produce a parse error.
            if row.iter().all(|s| matches!(s.as_str(), "." | "?")) {
                placeholder = true;
                continue;
            }
            let indices = if has_fract {
                [fx, fy, fz]
            } else {
                [cx, cy, cz]
            };
            let [Some(x), Some(y), Some(z)] =
                indices.map(|col| col.and_then(|c| parse_cif_float(&row[c])))
            else {
                return Err(CrysError::Parse(format!(
                    "Invalid atomic coordinates in row {}",
                    r_idx + 1
                )));
            };
            let fract = if has_fract {
                [x, y, z]
            } else {
                mat3_mul_vec(&m_inv, [x, y, z])
            };

            let label = lbl_col
                .and_then(|c| row.get(c))
                .cloned()
                .filter(|s| s != "." && s != "?")
                .unwrap_or_else(|| format!("A{}", sites.len() + 1));
            if !labels.insert(label.clone()) {
                return Err(CrysError::Parse(format!("Duplicate atom label {label}")));
            }
            let raw_sym = sym_col
                .and_then(|c| row.get(c))
                .filter(|s| *s != "." && *s != "?")
                .cloned()
                .unwrap_or_else(|| label.clone());
            let occupancy = occ_col
                .and_then(|c| parse_cif_float(&row[c]))
                .unwrap_or(1.0);
            let u_iso = u_col.and_then(|c| parse_cif_float(&row[c])).or_else(|| {
                b_col
                    .and_then(|c| parse_cif_float(&row[c]))
                    .map(|b| b / (8.0 * PI * PI))
            });
            let u_iso = u_iso.or_else(|| separate_iso.get(label.as_str()).copied());
            let u_ani = aniso_map.remove(&label);
            let u_iso = match (u_iso, u_ani) {
                (Some(value), _) => value,
                (None, Some(u)) => equivalent_u(&cell, u)?,
                _ => 0.005,
            };
            let site = AtomSite {
                label,
                element: normalize_element_symbol(&raw_sym),
                fract,
                occupancy,
                u_iso,
                u_ani,
                oxidation: None,
            };
            if raw_sym.contains('+')
                && raw_sym.starts_with(|c: char| c.is_ascii_digit() || c == '.')
            {
                for (element, fraction) in weighted_types(&raw_sym)? {
                    let label = format!("{}_{}", site.label, element);
                    if !labels.insert(label.clone()) {
                        return Err(CrysError::Parse(format!("Duplicate atom label {label}")));
                    }
                    sites.push(AtomSite {
                        label,
                        element,
                        occupancy: occupancy * fraction,
                        ..site.clone()
                    });
                }
            } else {
                sites.push(site);
            }
        }
    }

    if let Some(label) = aniso_map.keys().next() {
        return Err(CrysError::Parse(format!(
            "Unmatched displacement tensor for {label}"
        )));
    }
    if sites.is_empty() && placeholder {
        return Ok(None);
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

    Ok(Some(CrystalStructure {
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
    }))
}

pub fn export_cif(structure: &CrystalStructure) -> String {
    let safe_block: String = structure
        .title
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '_' })
        .collect();
    let mut out = String::new();
    out.push_str(&format!(
        "data_{}\n",
        if safe_block.is_empty() {
            "crysrust"
        } else {
            &safe_block
        }
    ));
    out.push_str(&format!(
        "_chemical_name_common '{}'\n",
        structure.title.replace('\'', "")
    ));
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
            "'{}' {:<4} {:10.6} {:10.6} {:10.6} {} {}\n",
            site.label,
            site.element,
            site.fract[0] + structure.origin_shift[0],
            site.fract[1] + structure.origin_shift[1],
            site.fract[2] + structure.origin_shift[2],
            site.occupancy,
            site.u_iso
        ));
    }

    if structure.sites.iter().any(|s| s.u_ani.is_some()) {
        out.push_str("\nloop_\n_atom_site_aniso_label\n");
        for ij in ["11", "22", "33", "12", "13", "23"] {
            out.push_str(&format!("_atom_site_aniso_U_{ij}\n"));
        }
        for site in &structure.sites {
            if let Some([a, b, c, d, e, f]) = site.u_ani {
                out.push_str(&format!("'{}' {a} {b} {c} {d} {e} {f}\n", site.label));
            }
        }
    }
    out
}
