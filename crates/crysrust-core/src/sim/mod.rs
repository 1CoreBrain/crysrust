pub mod laue;
pub mod powder_xrd;

use crate::types::{CrysError, CrysResult, UnitCell};

/// Since h = a · g, |h| <= |a| / d_min, also for oblique cells.
/// Reject oversized searches explicitly instead of silently dropping reflections.
fn reflection_bounds(cell: &UnitCell, d_min: f64) -> CrysResult<[i32; 3]> {
    let bounds = [cell.a, cell.b, cell.c].map(|length| (length / d_min).ceil());
    let count = bounds.iter().map(|n| 2.0 * n + 1.0).product::<f64>();
    if !count.is_finite() || count > 3_000_000.0 {
        return Err(CrysError::InvalidParameter(
            "Too many reflections. Increase the minimum d-spacing or wavelength.".into(),
        ));
    }
    Ok(bounds.map(|n| n as i32))
}
