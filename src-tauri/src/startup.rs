#[cfg(target_os = "windows")]
mod imp {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;

    const RUN_KEY_PATH: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
    const APP_VALUE_NAME: &str = "PulseDock";

    pub fn is_autostart_enabled() -> bool {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let Ok(key) = hkcu.open_subkey(RUN_KEY_PATH) else {
            return false;
        };
        key.get_value::<String, _>(APP_VALUE_NAME)
            .map(|v| !v.trim().is_empty())
            .unwrap_or(false)
    }

    pub fn set_autostart(enabled: bool) -> Result<bool, String> {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let (key, _) = hkcu
            .create_subkey(RUN_KEY_PATH)
            .map_err(|e| format!("Failed to open startup registry key: {e}"))?;

        if enabled {
            let exe = std::env::current_exe()
                .map_err(|e| format!("Failed to resolve executable path: {e}"))?;
            let cmd = format!("\"{}\" --minimized", exe.display());
            key.set_value(APP_VALUE_NAME, &cmd)
                .map_err(|e| format!("Failed to enable autostart: {e}"))?;
            Ok(true)
        } else {
            let _ = key.delete_value(APP_VALUE_NAME);
            Ok(false)
        }
    }
}

#[cfg(not(target_os = "windows"))]
mod imp {
    pub fn is_autostart_enabled() -> bool {
        false
    }

    pub fn set_autostart(_enabled: bool) -> Result<bool, String> {
        Err("Autostart is only supported on Windows".to_string())
    }
}

pub use imp::{is_autostart_enabled, set_autostart};
