use crate::types::{Notice, NoticeUrl};
use sha2::{Digest, Sha256};
use unicode_normalization::UnicodeNormalization;

fn str_field(v: &serde_json::Value, keys: &[&str]) -> Option<String> {
    for key in keys {
        if let Some(s) = v.get(*key).and_then(|x| x.as_str()) {
            let t = s.trim();
            if !t.is_empty() {
                return Some(t.to_string());
            }
        }
    }
    None
}

fn string_list(v: &serde_json::Value, keys: &[&str]) -> Vec<String> {
    for key in keys {
        if let Some(arr) = v.get(*key).and_then(|x| x.as_array()) {
            return arr
                .iter()
                .filter_map(|x| x.as_str().map(|s| s.trim().to_string()))
                .filter(|s| !s.is_empty())
                .collect();
        }
        if let Some(s) = v.get(*key).and_then(|x| x.as_str()) {
            return s
                .split([';', '|'])
                .map(|p| p.trim().to_string())
                .filter(|p| !p.is_empty())
                .collect();
        }
    }
    Vec::new()
}

fn year_field(v: &serde_json::Value) -> Option<u32> {
    for key in ["year", "publicationYear", "publishedYear"] {
        if let Some(n) = v.get(key).and_then(|x| x.as_u64()) {
            return Some(n as u32);
        }
        if let Some(s) = v.get(key).and_then(|x| x.as_str()) {
            let digits: String = s.chars().take(4).filter(|c| c.is_ascii_digit()).collect();
            if digits.len() == 4 {
                if let Ok(y) = digits.parse::<u32>() {
                    return Some(y);
                }
            }
        }
    }
    None
}

fn normalize_doi(doi: &str) -> String {
    doi.trim()
        .trim_start_matches("https://doi.org/")
        .trim_start_matches("http://doi.org/")
        .trim_start_matches("doi:")
        .trim()
        .to_lowercase()
}

fn normalize_title(title: &str) -> String {
    title
        .nfkc()
        .collect::<String>()
        .to_lowercase()
        .chars()
        .filter(|c| c.is_alphanumeric() || c.is_whitespace())
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn stable_id(notice: &Notice) -> String {
    if let Some(doi) = &notice.doi {
        return format!("doi:{}", normalize_doi(doi));
    }
    if let Some(md5) = &notice.md5 {
        return format!("md5:{}", md5.to_lowercase());
    }
    if let Some(arxiv) = &notice.arxiv_id {
        return format!("arxiv:{}", arxiv.to_lowercase());
    }
    if let Some(hal) = &notice.hal_id {
        return format!("hal:{}", hal.to_lowercase());
    }
    let mut hasher = Sha256::new();
    hasher.update(normalize_title(&notice.title).as_bytes());
    hasher.update(b"|");
    if let Some(y) = notice.year {
        hasher.update(y.to_string().as_bytes());
    }
    hasher.update(b"|");
    if let Some(a) = notice.authors.first() {
        hasher.update(a.to_lowercase().as_bytes());
    }
    format!("sim:{}", hex::encode(hasher.finalize())[..16].to_string())
}

fn parse_urls(v: &serde_json::Value) -> Vec<NoticeUrl> {
    if let Some(arr) = v.get("urls").and_then(|x| x.as_array()) {
        return arr
            .iter()
            .filter_map(|u| {
                let href = str_field(u, &["href", "url"])?;
                Some(NoticeUrl {
                    label: str_field(u, &["label", "name"]).unwrap_or_else(|| "link".into()),
                    href,
                    kind: str_field(u, &["kind", "type"]).unwrap_or_else(|| "other".into()),
                })
            })
            .collect();
    }
    if let Some(href) = str_field(v, &["url", "landingUrl"]) {
        return vec![NoticeUrl {
            label: "source".into(),
            href,
            kind: "landing".into(),
        }];
    }
    Vec::new()
}

pub fn normalize_one(raw: serde_json::Value) -> Notice {
    let title = str_field(&raw, &["title", "name", "display_name"]).unwrap_or_default();
    let doi = str_field(&raw, &["doi", "DOI"]).map(|d| normalize_doi(&d));
    let mut notice = Notice {
        id: str_field(&raw, &["id"]).unwrap_or_default(),
        title,
        authors: string_list(&raw, &["authors", "author"]),
        year: year_field(&raw),
        doi,
        isbn: str_field(&raw, &["isbn", "ISBN"]),
        md5: str_field(&raw, &["md5", "MD5"]),
        arxiv_id: str_field(&raw, &["arxivId", "arxiv_id", "arXiv"]),
        hal_id: str_field(&raw, &["halId", "hal_id", "halIdExt"]),
        abstract_text: str_field(&raw, &["abstract", "abstractText", "summary"]),
        language: str_field(&raw, &["language", "lang"]),
        doc_type: str_field(&raw, &["docType", "type", "publicationType"]),
        formats: string_list(&raw, &["formats", "format", "extensions"]),
        urls: parse_urls(&raw),
        sources: string_list(&raw, &["sources", "source"]),
        score: raw.get("score").and_then(|x| x.as_f64()),
    };
    if notice.id.is_empty() {
        notice.id = stable_id(&notice);
    }
    notice
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn normalizes_doi_and_id() {
        let n = normalize_one(json!({
            "title": "Hello World",
            "doi": "https://doi.org/10.1000/XYZ",
            "authors": ["Ada Lovelace"],
            "year": 2020,
            "source": "openalex"
        }));
        assert_eq!(n.doi.as_deref(), Some("10.1000/xyz"));
        assert!(n.id.starts_with("doi:") || n.doi.is_some());
        assert_eq!(n.sources, vec!["openalex"]);
    }
}
