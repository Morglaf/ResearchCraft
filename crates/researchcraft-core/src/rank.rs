use crate::types::{Notice, RankOptions};
use std::cmp::Ordering;
use unicode_normalization::UnicodeNormalization;

fn norm(s: &str) -> String {
    s.nfkc().collect::<String>().to_lowercase()
}

fn relevance(notice: &Notice, query: &str) -> f64 {
    if query.trim().is_empty() {
        return notice.score.unwrap_or(0.0);
    }
    let q = norm(query);
    let title = norm(&notice.title);
    let mut score = 0.0;
    if title == q {
        score += 100.0;
    } else if title.contains(&q) {
        score += 50.0;
    }
    for token in q.split_whitespace() {
        if title.contains(token) {
            score += 8.0;
        }
        if notice.authors.iter().any(|a| norm(a).contains(token)) {
            score += 4.0;
        }
        if notice
            .abstract_text
            .as_ref()
            .map(|a| norm(a).contains(token))
            .unwrap_or(false)
        {
            score += 1.0;
        }
    }
    if let Some(s) = notice.score {
        score += s;
    }
    score
}

pub fn filter_and_rank(mut notices: Vec<Notice>, opts: &RankOptions) -> Vec<Notice> {
    notices.retain(|n| {
        if let Some(min) = opts.year_min {
            if n.year.map(|y| y < min).unwrap_or(true) {
                return false;
            }
        }
        if let Some(max) = opts.year_max {
            if n.year.map(|y| y > max).unwrap_or(true) {
                return false;
            }
        }
        if !opts.doc_types.is_empty() {
            let dt = n.doc_type.as_deref().unwrap_or("");
            if !opts.doc_types.iter().any(|t| t.eq_ignore_ascii_case(dt)) {
                return false;
            }
        }
        if !opts.formats.is_empty() {
            if !n
                .formats
                .iter()
                .any(|f| opts.formats.iter().any(|want| want.eq_ignore_ascii_case(f)))
            {
                return false;
            }
        }
        if !opts.languages.is_empty() {
            let lang = n.language.as_deref().unwrap_or("");
            if !opts.languages.iter().any(|l| l.eq_ignore_ascii_case(lang)) {
                return false;
            }
        }
        if !opts.sources.is_empty() {
            if !n
                .sources
                .iter()
                .any(|s| opts.sources.iter().any(|want| want.eq_ignore_ascii_case(s)))
            {
                return false;
            }
        }
        true
    });

    for n in &mut notices {
        n.score = Some(relevance(n, &opts.query));
    }

    match opts.sort_by.as_str() {
        "year" | "year-desc" => notices.sort_by(|a, b| b.year.cmp(&a.year)),
        "year-asc" => notices.sort_by(|a, b| a.year.cmp(&b.year)),
        "title" => notices.sort_by(|a, b| a.title.to_lowercase().cmp(&b.title.to_lowercase())),
        _ => notices.sort_by(|a, b| b.score.partial_cmp(&a.score).unwrap_or(Ordering::Equal)),
    }
    notices
}
