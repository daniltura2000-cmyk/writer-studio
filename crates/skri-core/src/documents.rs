//! Metadata for plain-text chapters lives beside the index, never in the text.
use crate::{frontmatter, Result};
use std::{collections::BTreeMap, path::Path};
type Metadata = BTreeMap<String, BTreeMap<String, String>>;

pub fn read(root: &Path, rel: &str) -> Result<frontmatter::Parsed> {
    let raw = std::fs::read_to_string(root.join(rel))?;
    let mut parsed = if rel.to_lowercase().ends_with(".txt") {
        frontmatter::Parsed { body: raw, body_start: 0, meta: BTreeMap::new() }
    } else { frontmatter::parse(&raw) };
    if rel.to_lowercase().ends_with(".txt") {
        let path = root.join(".skri/documents.json");
        if path.exists() {
            let all: Metadata = serde_json::from_str(&std::fs::read_to_string(path)?)?;
            if let Some(meta) = all.get(rel) { parsed.meta.extend(meta.clone()); }
        }
    }
    Ok(parsed)
}

pub fn update(root: &Path, rel: &str, updates: &[(&str, String)]) -> Result<()> {
    let path = root.join(".skri/documents.json");
    let mut all: Metadata = if path.exists() {
        serde_json::from_str(&std::fs::read_to_string(&path)?)?
    } else { BTreeMap::new() };
    let meta = all.entry(rel.to_owned()).or_default();
    for (key, value) in updates { meta.insert(key.to_string(), value.clone()); }
    let temp = path.with_extension("json.saving");
    std::fs::write(&temp, serde_json::to_string_pretty(&all)?)?;
    std::fs::rename(temp, path)?;
    Ok(())
}
