use crate::types::Notice;
use std::collections::{HashMap, HashSet};
use unicode_normalization::UnicodeNormalization;

fn norm_key(s: &str) -> String {
    s.nfkc()
        .collect::<String>()
        .to_lowercase()
        .chars()
        .filter(|c| c.is_alphanumeric())
        .collect()
}

fn strong_keys(n: &Notice) -> Vec<String> {
    let mut keys = Vec::new();
    if let Some(doi) = &n.doi {
        keys.push(format!("doi:{}", norm_key(doi)));
    }
    if let Some(md5) = &n.md5 {
        keys.push(format!("md5:{}", norm_key(md5)));
    }
    if let Some(arxiv) = &n.arxiv_id {
        keys.push(format!("arxiv:{}", norm_key(arxiv)));
    }
    if let Some(hal) = &n.hal_id {
        keys.push(format!("hal:{}", norm_key(hal)));
    }
    keys
}

fn soft_key(n: &Notice) -> String {
    let title = norm_key(&n.title);
    let year = n.year.map(|y| y.to_string()).unwrap_or_default();
    let author = n
        .authors
        .first()
        .map(|a| norm_key(a))
        .unwrap_or_default();
    format!("{title}|{year}|{author}")
}

fn merge_into(base: &mut Notice, other: Notice) {
    for src in other.sources {
        if !base.sources.contains(&src) {
            base.sources.push(src);
        }
    }
    for url in other.urls {
        if !base.urls.iter().any(|u| u.href == url.href) {
            base.urls.push(url);
        }
    }
    for fmt in other.formats {
        if !base.formats.contains(&fmt) {
            base.formats.push(fmt);
        }
    }
    if base.abstract_text.as_ref().map(|s| s.len()).unwrap_or(0)
        < other.abstract_text.as_ref().map(|s| s.len()).unwrap_or(0)
    {
        base.abstract_text = other.abstract_text;
    }
    if base.doi.is_none() {
        base.doi = other.doi;
    }
    if base.isbn.is_none() {
        base.isbn = other.isbn;
    }
    if base.md5.is_none() {
        base.md5 = other.md5;
    }
    if base.arxiv_id.is_none() {
        base.arxiv_id = other.arxiv_id;
    }
    if base.hal_id.is_none() {
        base.hal_id = other.hal_id;
    }
    if base.year.is_none() {
        base.year = other.year;
    }
    if base.language.is_none() {
        base.language = other.language;
    }
    if base.doc_type.is_none() {
        base.doc_type = other.doc_type;
    }
    if base.authors.is_empty() {
        base.authors = other.authors;
    }
    if let (Some(a), Some(b)) = (base.score, other.score) {
        base.score = Some(a.max(b));
    } else if base.score.is_none() {
        base.score = other.score;
    }
}

pub fn merge_dedupe(notices: Vec<Notice>) -> Vec<Notice> {
    let mut by_strong: HashMap<String, usize> = HashMap::new();
    let mut by_soft: HashMap<String, usize> = HashMap::new();
    let mut out: Vec<Notice> = Vec::new();

    for notice in notices {
        let strongs = strong_keys(&notice);
        let mut matched: Option<usize> = None;
        for key in &strongs {
            if let Some(idx) = by_strong.get(key) {
                matched = Some(*idx);
                break;
            }
        }
        if matched.is_none() {
            let soft = soft_key(&notice);
            if soft.len() > 2 {
                if let Some(idx) = by_soft.get(&soft) {
                    matched = Some(*idx);
                }
            }
        }

        if let Some(idx) = matched {
            merge_into(&mut out[idx], notice);
            for key in strong_keys(&out[idx]) {
                by_strong.insert(key, idx);
            }
            by_soft.insert(soft_key(&out[idx]), idx);
        } else {
            let idx = out.len();
            for key in strongs {
                by_strong.insert(key, idx);
            }
            by_soft.insert(soft_key(&notice), idx);
            out.push(notice);
        }
    }

    // Deduplicate source lists just in case
    for n in &mut out {
        let mut seen = HashSet::new();
        n.sources.retain(|s| seen.insert(s.clone()));
    }
    out
}
