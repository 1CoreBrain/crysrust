use crate::elements::normalize_element_symbol;
use crate::types::{AtomSite, BondSpec, CrysError, CrysResult, CrystalStructure, UnitCell};
use std::f64::consts::PI;

fn parse_float_token(s: &str) -> Option<f64> {
    let clean = match s.find('(') {
        Some(idx) => &s[..idx],
        None => s,
    };
    clean.parse::<f64>().ok()
}

/// Parse a CrystalMaker Text (`.cmtx`) file.
/// Supports cards: `TITL`, `NOTE`, `CELL`, `SPGR`, `SYMM`, `OSHF`, `ATOM`, `OCCU`, `UISO`, `UANI`, `BANI`, `BOND`, `BRNG`.
pub fn parse_cmtx(input: &str) -> CrysResult<CrystalStructure> {
    let mut title = "CMTX Structure".to_string();
    let mut notes = Vec::new();
    let mut cell: Option<UnitCell> = None;
    let mut space_group = "P 1".to_string();
    let mut sym_ops = Vec::new();
    let mut origin_shift = [0.0; 3];
    let mut sites: Vec<AtomSite> = Vec::new();
    let mut bond_specs: Vec<BondSpec> = Vec::new();

    let mut in_atom_block = false;
    let mut explicit_iso = std::collections::HashSet::new();

    for raw_line in input.lines() {
        let line = raw_line.trim();
        if line.is_empty() || line.starts_with('!') || line.starts_with('#') {
            continue;
        }

        let tokens: Vec<&str> = line.split_whitespace().collect();
        if tokens.is_empty() {
            continue;
        }
        let card = tokens[0].to_ascii_uppercase();

        match card.as_str() {
            "TITL" => {
                in_atom_block = false;
                let rest = line[4..].trim();
                if !rest.is_empty() {
                    title = rest.to_string();
                }
            }
            "NOTE" => {
                in_atom_block = false;
                let rest = line[4..].trim();
                if !rest.is_empty() {
                    notes.push(rest.to_string());
                }
            }
            "CELL" => {
                in_atom_block = false;
                let nums: Vec<f64> = tokens[1..]
                    .iter()
                    .filter_map(|t| parse_float_token(t))
                    .collect();
                if nums.len() >= 6 {
                    cell = Some(UnitCell {
                        a: nums[0],
                        b: nums[1],
                        c: nums[2],
                        alpha: nums[3],
                        beta: nums[4],
                        gamma: nums[5],
                    });
                } else if nums.len() == 3 {
                    cell = Some(UnitCell {
                        a: nums[0],
                        b: nums[1],
                        c: nums[2],
                        alpha: 90.0,
                        beta: 90.0,
                        gamma: 90.0,
                    });
                } else if nums.len() == 1 {
                    cell = Some(UnitCell {
                        a: nums[0],
                        b: nums[0],
                        c: nums[0],
                        alpha: 90.0,
                        beta: 90.0,
                        gamma: 90.0,
                    });
                }
            }
            "SPGR" => {
                in_atom_block = false;
                let rest = line[4..].trim();
                if !rest.is_empty() {
                    space_group = rest.to_string();
                }
            }
            "SYMM" => {
                in_atom_block = false;
                let rest = line[4..].trim();
                if !rest.is_empty() {
                    sym_ops.push(rest.to_string());
                }
            }
            "OSHF" => {
                in_atom_block = false;
                let nums: Vec<f64> = tokens[1..]
                    .iter()
                    .filter_map(|t| parse_float_token(t))
                    .collect();
                if nums.len() >= 3 {
                    origin_shift = [nums[0], nums[1], nums[2]];
                }
            }
            "ATOM" => {
                in_atom_block = true;
                // Inline ATOM card: ATOM <elem> <label> <x> <y> <z> [occ]
                if tokens.len() >= 5 {
                    parse_atom_tokens(&tokens[1..], &mut sites);
                }
            }
            "OCCU" => {
                in_atom_block = false;
                if tokens.len() >= 3 {
                    let target_lbl = tokens[1];
                    if let Some(occ) = parse_float_token(tokens[2]) {
                        if let Some(site) = sites.iter_mut().find(|s| s.label == target_lbl) {
                            site.occupancy = occ;
                        }
                    }
                }
            }
            "UISO" => {
                in_atom_block = false;
                if tokens.len() >= 3 {
                    let target_lbl = tokens[1];
                    if let Some(u) = parse_float_token(tokens[2]) {
                        if let Some(site) = sites.iter_mut().find(|s| s.label == target_lbl) {
                            site.u_iso = u;
                            explicit_iso.insert(target_lbl);
                        }
                    }
                }
            }
            "UANI" | "BANI" => {
                in_atom_block = false;
                let invalid = || CrysError::Parse(format!("Invalid {card} card: {line}"));
                let values = tokens.get(2..8).ok_or_else(invalid)?;
                let scale = if card == "BANI" {
                    1.0 / (8.0 * PI * PI)
                } else {
                    1.0
                };
                let mut u = [0.0; 6];
                for (v, text) in u.iter_mut().zip(values) {
                    *v = scale
                        * parse_float_token(text)
                            .filter(|n| n.is_finite())
                            .ok_or_else(invalid)?;
                }
                let site = sites
                    .iter_mut()
                    .find(|s| s.label == tokens[1])
                    .ok_or_else(invalid)?;
                if site.u_ani.replace(u).is_some() {
                    return Err(invalid());
                }
            }
            "BOND" | "BRNG" => {
                in_atom_block = false;
                // BOND <el1> <el2> <min> <max>  OR  BOND <el1> <el2> <max>
                if tokens.len() >= 4 {
                    let el1 = if tokens[1] == "*" {
                        "*".to_string()
                    } else {
                        normalize_element_symbol(tokens[1])
                    };
                    let el2 = if tokens[2] == "*" {
                        "*".to_string()
                    } else {
                        normalize_element_symbol(tokens[2])
                    };
                    let nums: Vec<f64> = tokens[3..]
                        .iter()
                        .filter_map(|t| parse_float_token(t))
                        .collect();
                    if nums.len() >= 2 {
                        bond_specs.push(BondSpec {
                            elem1: el1,
                            elem2: el2,
                            min_dist: nums[0],
                            max_dist: nums[1],
                        });
                    } else if nums.len() == 1 {
                        bond_specs.push(BondSpec {
                            elem1: el1,
                            elem2: el2,
                            min_dist: 0.4,
                            max_dist: nums[0],
                        });
                    }
                }
            }
            // Known non-structural CMTX display/scene cards: safely end ATOM block and skip
            "TYPE" | "MODL" | "BRAD" | "BNCL" | "BKCL" | "VIEW" | "RANG" | "XYZR" | "SHCL"
            | "SCAL" | "PRSP" | "RMAT" | "OMAT" | "PLTC" | "DCUE" | "LTDN" | "LATC" | "ERRS"
            | "ERRC" | "AVEC" | "MOLE" => {
                in_atom_block = false;
            }
            _ => {
                if in_atom_block {
                    parse_atom_tokens(&tokens, &mut sites);
                }
            }
        }
    }

    let cell =
        cell.ok_or_else(|| CrysError::Parse("Missing CELL card in CMTX file".to_string()))?;
    if sites.is_empty() {
        return Err(CrysError::Parse(
            "No ATOM entries found in CMTX file".to_string(),
        ));
    }

    for site in &mut sites {
        if let Some(u) = site.u_ani {
            if !explicit_iso.contains(site.label.as_str()) {
                site.u_iso = crate::crystallography::equivalent_u(&cell, u)?;
            }
        }
    }

    Ok(CrystalStructure {
        title,
        notes,
        cell,
        space_group,
        space_group_number: None,
        sym_ops,
        origin_shift,
        sites,
        bond_specs,
        source_format: "cmtx".to_string(),
    })
}

fn parse_atom_tokens(tokens: &[&str], sites: &mut Vec<AtomSite>) {
    // Supported layouts:
    // 1. <elem> <label> <x> <y> <z> [occ]
    // 2. <elem> <x> <y> <z> [occ]
    if tokens.len() >= 5 {
        if let (Some(x), Some(y), Some(z)) = (
            parse_float_token(tokens[2]),
            parse_float_token(tokens[3]),
            parse_float_token(tokens[4]),
        ) {
            let element = normalize_element_symbol(tokens[0]);
            let label = tokens[1].to_string();
            let occ = tokens
                .get(5)
                .and_then(|t| parse_float_token(t))
                .unwrap_or(1.0);
            sites.push(AtomSite {
                label,
                element,
                fract: [x, y, z],
                occupancy: occ,
                u_iso: 0.005,
                u_ani: None,
                oxidation: None,
            });
            return;
        }
    }

    if tokens.len() >= 4 {
        if let (Some(x), Some(y), Some(z)) = (
            parse_float_token(tokens[1]),
            parse_float_token(tokens[2]),
            parse_float_token(tokens[3]),
        ) {
            let element = normalize_element_symbol(tokens[0]);
            let label = format!("{}{}", element, sites.len() + 1);
            let occ = tokens
                .get(4)
                .and_then(|t| parse_float_token(t))
                .unwrap_or(1.0);
            sites.push(AtomSite {
                label,
                element,
                fract: [x, y, z],
                occupancy: occ,
                u_iso: 0.005,
                u_ani: None,
                oxidation: None,
            });
        }
    }
}

pub fn export_cmtx(structure: &CrystalStructure) -> String {
    let mut out = String::new();
    out.push_str(&format!("TITL {}\n", structure.title));
    for note in &structure.notes {
        out.push_str(&format!("NOTE {}\n", note));
    }
    out.push_str(&format!(
        "CELL {:.6} {:.6} {:.6} {:.4} {:.4} {:.4}\n",
        structure.cell.a,
        structure.cell.b,
        structure.cell.c,
        structure.cell.alpha,
        structure.cell.beta,
        structure.cell.gamma
    ));
    if !structure.space_group.is_empty() {
        out.push_str(&format!("SPGR {}\n", structure.space_group));
    } else if let Some(number) = structure.space_group_number {
        out.push_str(&format!("SPGR {number}\n"));
    }
    for op in &structure.sym_ops {
        out.push_str(&format!("SYMM {}\n", op));
    }
    if structure.origin_shift.iter().any(|&v| v.abs() > 1e-9) {
        out.push_str(&format!(
            "OSHF {:.6} {:.6} {:.6}\n",
            structure.origin_shift[0], structure.origin_shift[1], structure.origin_shift[2]
        ));
    }

    out.push_str("ATOM\n");
    for site in &structure.sites {
        out.push_str(&format!(
            "{:<4} {:<8} {:10.6} {:10.6} {:10.6}\n",
            site.element, site.label, site.fract[0], site.fract[1], site.fract[2]
        ));
    }
    for site in &structure.sites {
        if site.occupancy != 1.0 {
            out.push_str(&format!("OCCU {} {}\n", site.label, site.occupancy));
        }
        if let Some([a, b, c, d, e, f]) = site.u_ani {
            out.push_str(&format!("UANI {} {a} {b} {c} {d} {e} {f}\n", site.label));
        }
        if site.u_ani.is_some() || site.u_iso != 0.005 {
            out.push_str(&format!("UISO {} {}\n", site.label, site.u_iso));
        }
    }
    for spec in &structure.bond_specs {
        out.push_str(&format!(
            "BOND {} {} {:.3} {:.3}\n",
            spec.elem1, spec.elem2, spec.min_dist, spec.max_dist
        ));
    }
    out
}
