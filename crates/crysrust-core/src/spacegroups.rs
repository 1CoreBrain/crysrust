use crate::types::{CrysError, CrysResult};
use once_cell::sync::Lazy;
use serde::Deserialize;

#[derive(Debug, Clone, Deserialize)]
pub struct SpaceGroupEntry {
    pub number: u16,
    pub hm: String,
    pub ext: String,
    pub xhm: String,
    pub hall: String,
    pub short_name: String,
    pub centring: String,
    pub sym_ops: Vec<String>,
    pub cen_ops: Vec<[f64; 3]>,
}

#[derive(Debug, Clone, Copy)]
pub struct SymOp {
    pub rot: [[f64; 3]; 3],
    pub trans: [f64; 3],
}

impl SymOp {
    pub fn apply(&self, fract: [f64; 3]) -> [f64; 3] {
        [
            self.rot[0][0] * fract[0]
                + self.rot[0][1] * fract[1]
                + self.rot[0][2] * fract[2]
                + self.trans[0],
            self.rot[1][0] * fract[0]
                + self.rot[1][1] * fract[1]
                + self.rot[1][2] * fract[2]
                + self.trans[1],
            self.rot[2][0] * fract[0]
                + self.rot[2][1] * fract[1]
                + self.rot[2][2] * fract[2]
                + self.trans[2],
        ]
    }
}

static SPACEGROUPS_RAW: &str = include_str!("../data/spacegroups.json");

static SPACEGROUPS: Lazy<Vec<SpaceGroupEntry>> = Lazy::new(|| {
    serde_json::from_str(SPACEGROUPS_RAW).expect("embedded spacegroups.json must be valid")
});

fn compact_key(s: &str) -> String {
    s.chars()
        .filter(|c| !c.is_whitespace() && *c != '_' && *c != '\'' && *c != '"')
        .collect::<String>()
        .to_ascii_lowercase()
}

/// Look up a space group by H-M symbol, extended H-M (e.g. "F d -3 m :2"), Hall symbol, or IT number.
pub fn find_space_group(name: &str, number: Option<u16>) -> CrysResult<&'static SpaceGroupEntry> {
    let trimmed = name.trim();
    if !trimmed.is_empty() {
        // Direct IT number passed as string
        if let Ok(num) = trimmed.parse::<u16>() {
            if let Some(sg) = find_by_number(num) {
                return Ok(sg);
            }
        }

        let target = compact_key(trimmed);

        // 1. Exact xhm match (handles origin choices like "F d -3 m :2" or "Fd-3m:2")
        if let Some(sg) = SPACEGROUPS.iter().find(|sg| compact_key(&sg.xhm) == target) {
            return Ok(sg);
        }

        // 2. Exact Hall symbol match (case-sensitive first, then insensitive)
        if let Some(sg) = SPACEGROUPS.iter().find(|sg| sg.hall.trim() == trimmed) {
            return Ok(sg);
        }

        // 3. Exact H-M or short_name match (preferring origin choice 2 or standard setting when ambiguous,
        //    Wait: for centrosymmetric groups like Fd-3m without explicit :1/:2, gemmi's first entry is :1
        //    unless :2 is requested. Match hm/short_name in table order!)
        if let Some(sg) = SPACEGROUPS
            .iter()
            .find(|sg| compact_key(&sg.hm) == target || compact_key(&sg.short_name) == target)
        {
            return Ok(sg);
        }

        // 4. Try stripping ":1" / ":2" / ":H" / ":R" if user wrote e.g. "P 1 :1"
        if let Some((base, ext)) = trimmed.split_once(':') {
            let base_k = compact_key(base);
            let ext_k = ext.trim().to_ascii_lowercase();
            if let Some(sg) = SPACEGROUPS.iter().find(|sg| {
                (compact_key(&sg.hm) == base_k || compact_key(&sg.short_name) == base_k)
                    && sg.ext.to_ascii_lowercase() == ext_k
            }) {
                return Ok(sg);
            }
        }
    }

    if let Some(num) = number {
        if let Some(sg) = find_by_number(num) {
            return Ok(sg);
        }
    }

    Err(CrysError::UnknownSpaceGroup(format!(
        "{} (IT #{:?})",
        name, number
    )))
}

pub fn find_by_number(number: u16) -> Option<&'static SpaceGroupEntry> {
    SPACEGROUPS.iter().find(|sg| sg.number == number)
}

pub fn total_space_groups() -> usize {
    SPACEGROUPS.len()
}

/// Parse an affine symmetry triplet like "-y+1/4, x-y, z+2/3" into a 3x3 rotation + translation vector.
pub fn parse_sym_op(triplet: &str) -> CrysResult<SymOp> {
    let parts: Vec<&str> = triplet.split(',').collect();
    if parts.len() != 3 {
        return Err(CrysError::Parse(format!(
            "Invalid symmetry operation triplet: '{}'",
            triplet
        )));
    }

    let mut rot = [[0.0; 3]; 3];
    let mut trans = [0.0; 3];

    for (row, expr) in parts.iter().enumerate() {
        let s: String = expr
            .chars()
            .filter(|c| !c.is_whitespace())
            .collect::<String>()
            .to_ascii_lowercase();
        let bytes = s.as_bytes();
        let mut i = 0;
        while i < bytes.len() {
            let mut sign = 1.0;
            if bytes[i] == b'+' {
                i += 1;
            } else if bytes[i] == b'-' {
                sign = -1.0;
                i += 1;
            }
            let start = i;
            while i < bytes.len() && bytes[i] != b'+' && bytes[i] != b'-' {
                i += 1;
            }
            let token = &s[start..i];
            if token.is_empty() {
                continue;
            }

            if let Some(axis_idx) = axis_index_at_end(token) {
                let coeff_str = &token[..token.len() - 1];
                let coeff = if coeff_str.is_empty() {
                    1.0
                } else {
                    parse_number_or_fraction(coeff_str.trim_end_matches('*'))?
                };
                rot[row][axis_idx] += sign * coeff;
            } else {
                let val = parse_number_or_fraction(token)?;
                trans[row] += sign * val;
            }
        }
    }

    Ok(SymOp { rot, trans })
}

fn axis_index_at_end(token: &str) -> Option<usize> {
    match token.as_bytes().last().copied() {
        Some(b'x') => Some(0),
        Some(b'y') => Some(1),
        Some(b'z') => Some(2),
        _ => None,
    }
}

fn parse_number_or_fraction(s: &str) -> CrysResult<f64> {
    if let Some((num, den)) = s.split_once('/') {
        let n: f64 = num
            .parse()
            .map_err(|_| CrysError::Parse(format!("Invalid numerator in '{}'", s)))?;
        let d: f64 = den
            .parse()
            .map_err(|_| CrysError::Parse(format!("Invalid denominator in '{}'", s)))?;
        if d.abs() < 1e-12 {
            return Err(CrysError::Parse(format!("Zero denominator in '{}'", s)));
        }
        Ok(n / d)
    } else {
        s.parse::<f64>()
            .map_err(|_| CrysError::Parse(format!("Invalid number '{}'", s)))
    }
}

/// Expand all symmetry operations for a space group (combining primitive sym_ops with centering translations).
pub fn expand_space_group_ops(sg: &SpaceGroupEntry) -> CrysResult<Vec<SymOp>> {
    let mut base_ops = Vec::with_capacity(sg.sym_ops.len());
    for s in &sg.sym_ops {
        base_ops.push(parse_sym_op(s)?);
    }

    let mut all_ops = Vec::with_capacity(base_ops.len() * sg.cen_ops.len().max(1));
    if sg.cen_ops.is_empty() {
        return Ok(base_ops);
    }

    for cen in &sg.cen_ops {
        for op in &base_ops {
            all_ops.push(SymOp {
                rot: op.rot,
                trans: [
                    op.trans[0] + cen[0],
                    op.trans[1] + cen[1],
                    op.trans[2] + cen[2],
                ],
            });
        }
    }
    Ok(all_ops)
}
