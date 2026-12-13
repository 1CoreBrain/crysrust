pub mod cif;
pub mod cmtx;

use crate::types::{CrysError, CrysResult, CrystalStructure};

/// Auto-detect format (`.cif` vs `.cmtx`) from filename or content and parse into a `CrystalStructure`.
pub fn parse_auto(content: &str, filename: Option<&str>) -> CrysResult<CrystalStructure> {
    let mut structures = parse_auto_all(content, filename)?;
    if structures.len() != 1 {
        return Err(CrysError::Parse(
            "Multiple structures in CIF. Use parse_auto_all to select one.".into(),
        ));
    }
    Ok(structures.remove(0))
}

pub fn parse_auto_all(content: &str, filename: Option<&str>) -> CrysResult<Vec<CrystalStructure>> {
    if let Some(name) = filename {
        let lower = name.to_ascii_lowercase();
        if lower.ends_with(".cmtx") {
            return cmtx::parse_cmtx(content).map(|st| vec![st]);
        }
        if lower.ends_with(".cif") || lower.ends_with(".mcif") {
            return cif::parse_cif_blocks(content);
        }
    }

    // Content-based heuristic
    let trimmed = content.trim();
    if trimmed.contains("_cell_length_a") || trimmed.contains("data_") {
        return cif::parse_cif_blocks(content);
    }
    for line in trimmed.lines() {
        let up = line.trim().to_ascii_uppercase();
        if up.starts_with("CELL ") || up.starts_with("TITL ") || up.starts_with("ATOM ") {
            return cmtx::parse_cmtx(content).map(|st| vec![st]);
        }
    }

    Err(CrysError::Parse(
        "Unable to detect CIF or CMTX format from input".to_string(),
    ))
}
