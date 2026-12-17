use serde::{Deserialize, Serialize};
use std::time::Duration;

const MAX_BODY_BYTES: usize = 8 * 1024 * 1024; // 8 MiB
const DEFAULT_TIMEOUT_MS: u64 = 15_000;
const MAX_TIMEOUT_MS: u64 = 60_000;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProxyFetchRequest {
    pub url: String,
    pub accept: Option<String>,
    pub timeout_ms: Option<u64>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProxyFetchResponse {
    pub ok: bool,
    pub status: u16,
    pub url: String,
    pub body_text: String,
    pub content_type: String,
    pub error: Option<String>,
}

#[tauri::command]
async fn proxy_fetch(req: ProxyFetchRequest) -> Result<ProxyFetchResponse, String> {
    let parsed = url::Url::parse(&req.url).map_err(|e| format!("invalid url: {e}"))?;
    if parsed.scheme() != "https" {
        return Ok(ProxyFetchResponse {
            ok: false,
            status: 0,
            url: req.url,
            body_text: String::new(),
            content_type: String::new(),
            error: Some("Only https targets are allowed".into()),
        });
    }

    let timeout_ms = req
        .timeout_ms
        .unwrap_or(DEFAULT_TIMEOUT_MS)
        .clamp(1_000, MAX_TIMEOUT_MS);

    let client = reqwest::Client::builder()
        .timeout(Duration::from_millis(timeout_ms))
        .redirect(reqwest::redirect::Policy::limited(5))
        .user_agent("ResearchCraft/0.1 (native shell; bibliographic metasearch)")
        .build()
        .map_err(|e| e.to_string())?;

    let accept = req
        .accept
        .unwrap_or_else(|| "*/*".to_string());

    let response = match client
        .get(parsed.clone())
        .header("Accept", &accept)
        .send()
        .await
    {
        Ok(r) => r,
        Err(e) => {
            return Ok(ProxyFetchResponse {
                ok: false,
                status: 0,
                url: req.url,
                body_text: String::new(),
                content_type: String::new(),
                error: Some(e.to_string()),
            });
        }
    };

    let status = response.status().as_u16();
    let content_type = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();

    let bytes = match response.bytes().await {
        Ok(b) => b,
        Err(e) => {
            return Ok(ProxyFetchResponse {
                ok: false,
                status,
                url: req.url,
                body_text: String::new(),
                content_type,
                error: Some(e.to_string()),
            });
        }
    };

    if bytes.len() > MAX_BODY_BYTES {
        return Ok(ProxyFetchResponse {
            ok: false,
            status,
            url: req.url,
            body_text: String::new(),
            content_type,
            error: Some(format!(
                "Response too large ({} bytes; max {MAX_BODY_BYTES})",
                bytes.len()
            )),
        });
    }

    let body_text = String::from_utf8_lossy(&bytes).into_owned();
    let ok = (200..300).contains(&status);

    Ok(ProxyFetchResponse {
        ok,
        status,
        url: req.url,
        body_text,
        content_type,
        error: if ok {
            None
        } else {
            Some(format!("HTTP {status}"))
        },
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![proxy_fetch])
        .run(tauri::generate_context!())
        .expect("error while running ResearchCraft");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn rejects_non_https() {
        let res = proxy_fetch(ProxyFetchRequest {
            url: "http://example.com/".into(),
            accept: None,
            timeout_ms: Some(5_000),
        })
        .await
        .unwrap();
        assert!(!res.ok);
        assert!(res.error.as_deref().unwrap_or("").contains("https"));
    }

    #[tokio::test]
    async fn fetches_example_dot_com() {
        let res = proxy_fetch(ProxyFetchRequest {
            url: "https://example.com/".into(),
            accept: Some("text/html".into()),
            timeout_ms: Some(15_000),
        })
        .await
        .unwrap();
        assert!(res.ok, "{:?}", res.error);
        assert_eq!(res.status, 200);
        assert!(res.body_text.to_lowercase().contains("example"));
    }
}
