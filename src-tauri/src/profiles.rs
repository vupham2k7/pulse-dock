use crate::win_inspect::{self, CapturedWindow};
use std::process::Command;
use std::time::Duration;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub fn open_target(target: &str) -> Result<(), String> {
    let trimmed = target.trim();
    if trimmed.is_empty() {
        return Ok(());
    }
    #[cfg(target_os = "windows")]
    {
        Command::new("cmd")
            .args(["/C", "start", "", trimmed])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Failed to open '{trimmed}': {e}"))?;
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = trimmed;
        Err("Only supported on Windows".to_string())
    }
}

pub fn restore_captured_windows(windows: Vec<CapturedWindow>) {
    if windows.is_empty() {
        return;
    }
    std::thread::spawn(move || {
        for w in windows {
            let exe = w.exe_path.trim();
            if exe.is_empty() {
                continue;
            }
            if win_inspect::find_window_for_exe(exe, &w.title).is_none() {
                let mut cmd = Command::new(exe);
                #[cfg(target_os = "windows")]
                cmd.creation_flags(CREATE_NO_WINDOW);
                let _ = cmd.spawn();
            }

            // Poll briefly until window appears, then place it exactly where saved
            for _ in 0..14 {
                if win_inspect::reposition_window_for_exe(
                    exe,
                    &w.title,
                    w.x,
                    w.y,
                    w.width,
                    w.height,
                    w.maximized,
                ) {
                    break;
                }
                std::thread::sleep(Duration::from_millis(250));
            }
        }
    });
}
