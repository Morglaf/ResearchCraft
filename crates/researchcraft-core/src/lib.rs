mod dedupe;
mod normalize;
mod rank;
mod types;

use wasm_bindgen::prelude::*;

pub use types::{Notice, NoticeUrl, RankOptions};

/// Normalize a batch of partial notices into the common Notice model.
#[wasm_bindgen]
pub fn normalize_notices(raw: JsValue) -> Result<JsValue, JsValue> {
    let input: Vec<serde_json::Value> =
        serde_wasm_bindgen::from_value(raw).map_err(|e| JsValue::from_str(&e.to_string()))?;
    let notices: Vec<Notice> = input.into_iter().map(normalize::normalize_one).collect();
    serde_wasm_bindgen::to_value(&notices).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Merge and deduplicate notices (strong IDs first, then title+year+author similarity).
#[wasm_bindgen]
pub fn merge_dedupe(raw: JsValue) -> Result<JsValue, JsValue> {
    let notices: Vec<Notice> =
        serde_wasm_bindgen::from_value(raw).map_err(|e| JsValue::from_str(&e.to_string()))?;
    let merged = dedupe::merge_dedupe(notices);
    serde_wasm_bindgen::to_value(&merged).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Filter and sort notices according to options.
#[wasm_bindgen]
pub fn filter_and_rank(raw: JsValue, opts: JsValue) -> Result<JsValue, JsValue> {
    let notices: Vec<Notice> =
        serde_wasm_bindgen::from_value(raw).map_err(|e| JsValue::from_str(&e.to_string()))?;
    let options: RankOptions =
        serde_wasm_bindgen::from_value(opts).map_err(|e| JsValue::from_str(&e.to_string()))?;
    let ranked = rank::filter_and_rank(notices, &options);
    serde_wasm_bindgen::to_value(&ranked).map_err(|e| JsValue::from_str(&e.to_string()))
}
