use once_cell::sync::Lazy;
use serde::Deserialize;
use std::collections::HashMap;

#[derive(Debug, Clone, Deserialize)]
pub struct ElementData {
    pub z: u8,
    pub symbol: String,
    pub weight: f64,
    pub covalent_r: f64,
    pub vdw_r: f64,
    pub color: String,
    pub cm_a: [f64; 4],
    pub cm_b: [f64; 4],
    pub cm_c: f64,
}

static ELEMENTS_RAW: &str = include_str!("../data/elements.json");

static ELEMENTS_BY_SYMBOL: Lazy<HashMap<String, ElementData>> = Lazy::new(|| {
    let list: Vec<ElementData> =
        serde_json::from_str(ELEMENTS_RAW).expect("embedded elements.json must be valid");
    let mut map = HashMap::with_capacity(list.len());
    for el in list {
        map.insert(el.symbol.to_ascii_lowercase(), el);
    }
    map
});

/// Normalize a raw CIF/CMTX atom type or label (e.g., "Fe3+", "O2-", "Si1") to an element symbol ("Fe", "O", "Si").
pub fn normalize_element_symbol(raw: &str) -> String {
    let cleaned: String = raw
        .trim()
        .chars()
        .take_while(|c| c.is_ascii_alphabetic())
        .collect();
    if cleaned.is_empty() {
        return "X".to_string();
    }
    // Try 2-letter symbol first, then 1-letter symbol
    if cleaned.len() >= 2 {
        let two = &cleaned[..2];
        if let Some(el) = ELEMENTS_BY_SYMBOL.get(&two.to_ascii_lowercase()) {
            return el.symbol.clone();
        }
    }
    let one = &cleaned[..1];
    if let Some(el) = ELEMENTS_BY_SYMBOL.get(&one.to_ascii_lowercase()) {
        return el.symbol.clone();
    }
    let mut chars = cleaned.chars();
    match chars.next() {
        Some(first) => {
            let rest: String = chars.as_str().to_ascii_lowercase();
            format!("{}{}", first.to_ascii_uppercase(), rest)
        }
        None => "X".to_string(),
    }
}

pub fn get_element(symbol: &str) -> Option<&'static ElementData> {
    let norm = normalize_element_symbol(symbol);
    ELEMENTS_BY_SYMBOL.get(&norm.to_ascii_lowercase())
}

pub fn element_color(symbol: &str) -> String {
    get_element(symbol)
        .map(|e| e.color.clone())
        .unwrap_or_else(|| "#FF1493".to_string())
}

pub fn element_covalent_radius(symbol: &str) -> f64 {
    get_element(symbol).map(|e| e.covalent_r).unwrap_or(1.4)
}

pub fn element_display_radius(symbol: &str) -> f64 {
    // Ball-and-stick friendly radius scaled from covalent radius
    let r = element_covalent_radius(symbol);
    (r * 0.42).clamp(0.22, 0.72)
}

/// Evaluate Cromer-Mann atomic X-ray scattering factor f(s) where s = sin(theta) / lambda in A^-1.
pub fn atomic_scattering_factor(symbol: &str, s: f64) -> f64 {
    if let Some(el) = get_element(symbol) {
        let s2 = s * s;
        let mut f = el.cm_c;
        for i in 0..4 {
            f += el.cm_a[i] * (-el.cm_b[i] * s2).exp();
        }
        f.max(0.0)
    } else {
        1.0
    }
}
