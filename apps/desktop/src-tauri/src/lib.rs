use tauri::{Url, WebviewWindowBuilder};

fn is_allowed_navigation_for_mode(url: &Url, is_debug: bool) -> bool {
    let scheme = url.scheme();
    if scheme == "about" {
        return url.as_str() == "about:blank";
    }
    let host = url.host_str().unwrap_or("");
    if scheme == "tauri" && host == "localhost" {
        return true;
    }
    if (scheme == "http" || scheme == "https") && host == "tauri.localhost" {
        return true;
    }
    if is_debug && scheme == "http" && (host == "localhost" || host == "127.0.0.1") {
        return true;
    }
    false
}

pub fn is_allowed_navigation(url: &Url) -> bool {
    is_allowed_navigation_for_mode(url, cfg!(debug_assertions))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            if let Some(window_cfg) = app.config().app.windows.first() {
                WebviewWindowBuilder::from_config(app, window_cfg)?
                    .on_navigation(|url| is_allowed_navigation(url))
                    .build()?;
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Cozy Compute");
}

#[cfg(test)]
mod tests {
    use super::is_allowed_navigation_for_mode;
    use tauri::Url;

    #[test]
    fn allows_internal_tauri_origins() {
        for allowed in [
            "tauri://localhost/index.html",
            "http://tauri.localhost/",
            "https://tauri.localhost/admin/security",
            "about:blank",
        ] {
            let url = Url::parse(allowed).expect("valid url");
            assert!(is_allowed_navigation_for_mode(&url, false), "should allow {allowed}");
        }
    }

    #[test]
    fn blocks_external_and_dangerous_schemes() {
        for blocked in [
            "https://evil.example/phish",
            "http://play.devtizo.vip/",
            "https://play.devtizo.vip/",
            "file:///C:/Windows/System32/cmd.exe",
            "javascript:alert(1)",
            "data:text/html,<script>alert(1)</script>",
            "http://localhost:5173/",
            "http://127.0.0.1:5173/",
        ] {
            let url = Url::parse(blocked).expect("valid url");
            assert!(!is_allowed_navigation_for_mode(&url, false), "should block {blocked} in release");
        }
    }

    #[test]
    fn allows_local_dev_server_only_in_debug() {
        let dev = Url::parse("http://localhost:5173/").expect("valid url");
        assert!(is_allowed_navigation_for_mode(&dev, true));
        assert!(!is_allowed_navigation_for_mode(&dev, false));
    }
}
