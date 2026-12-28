use serde::{Deserialize, Serialize};

#[derive(Debug, Clone)]
pub struct ActiveWindowInfo {
    pub hwnd: isize,
    #[allow(dead_code)]
    pub pid: u32,
    pub app_name: String,
    pub title: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CapturedWindow {
    pub app_name: String,
    pub exe_path: String,
    pub title: String,
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
    pub maximized: bool,
    #[serde(default)]
    pub screen_x: i32,
    #[serde(default)]
    pub screen_y: i32,
    #[serde(default)]
    pub screen_width: i32,
    #[serde(default)]
    pub screen_height: i32,
    #[serde(default)]
    pub z_order: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CaptureSession {
    pub virtual_x: i32,
    pub virtual_y: i32,
    pub virtual_width: i32,
    pub virtual_height: i32,
    pub windows: Vec<CapturedWindow>,
}

impl Default for CaptureSession {
    fn default() -> Self {
        Self {
            virtual_x: 0,
            virtual_y: 0,
            virtual_width: 1920,
            virtual_height: 1080,
            windows: Vec::new(),
        }
    }
}

#[cfg(target_os = "windows")]
mod imp {
    use super::{ActiveWindowInfo, CaptureSession, CapturedWindow};
    use std::path::Path;
    use tauri::AppHandle;
    use windows_sys::Win32::Foundation::{BOOL, CloseHandle, HWND, LPARAM, POINT, RECT};
    use windows_sys::Win32::Graphics::Dwm::{
        DwmGetWindowAttribute, DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS,
    };
    use windows_sys::Win32::System::SystemInformation::GetTickCount64;
    use windows_sys::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION,
    };
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
        GetLastInputInfo, RegisterHotKey, LASTINPUTINFO, MOD_ALT, MOD_CONTROL, MOD_NOREPEAT,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetForegroundWindow, GetMessageW, GetSystemMetrics, GetWindowLongPtrW,
        GetWindowPlacement, GetWindowRect, GetWindowTextLengthW, GetWindowTextW,
        GetWindowThreadProcessId, IsIconic, IsWindowVisible, SetWindowPos, ShowWindow, GWL_EXSTYLE,
        MSG, SM_CXVIRTUALSCREEN, SM_CYVIRTUALSCREEN, SM_XVIRTUALSCREEN, SM_YVIRTUALSCREEN,
        SWP_NOZORDER, SWP_SHOWWINDOW, SW_MINIMIZE, SW_RESTORE, SW_SHOWMAXIMIZED, WINDOWPLACEMENT,
        WM_HOTKEY, WS_EX_TOOLWINDOW,
    };

    const HOTKEY_ID_CAPTURE: i32 = 1;
    const VK_S: u32 = 0x53;

    pub fn get_foreground_window_info() -> Option<ActiveWindowInfo> {
        unsafe {
            let hwnd: HWND = GetForegroundWindow();
            if hwnd.is_null() {
                return None;
            }
            let title = read_window_title(hwnd);
            let mut pid: u32 = 0;
            GetWindowThreadProcessId(hwnd, &mut pid);
            if pid == 0 {
                return None;
            }
            let app_name = query_process_exe_path(pid)
                .and_then(|p| Path::new(&p).file_name().map(|n| n.to_string_lossy().to_string()))
                .unwrap_or_else(|| format!("pid-{pid}"));
            Some(ActiveWindowInfo {
                hwnd: hwnd as isize,
                pid,
                app_name,
                title,
            })
        }
    }

    unsafe fn read_window_title(hwnd: HWND) -> String {
        let len = GetWindowTextLengthW(hwnd);
        if len <= 0 {
            return String::new();
        }
        let mut buf = vec![0u16; (len + 1) as usize];
        let copied = GetWindowTextW(hwnd, buf.as_mut_ptr(), buf.len() as i32);
        String::from_utf16_lossy(&buf[..copied.max(0) as usize])
    }

    unsafe fn query_process_exe_path(pid: u32) -> Option<String> {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if handle.is_null() {
            return None;
        }
        let mut buf = vec![0u16; 1024];
        let mut size = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(handle, 0, buf.as_mut_ptr(), &mut size);
        CloseHandle(handle);
        if ok == 0 || size == 0 {
            return None;
        }
        Some(String::from_utf16_lossy(&buf[..size as usize]))
    }

    unsafe fn is_window_cloaked(hwnd: HWND) -> bool {
        let mut cloaked: u32 = 0;
        let hr = DwmGetWindowAttribute(
            hwnd,
            DWMWA_CLOAKED as u32,
            &mut cloaked as *mut u32 as *mut _,
            std::mem::size_of::<u32>() as u32,
        );
        hr == 0 && cloaked != 0
    }

    unsafe fn get_visible_bounds(hwnd: HWND) -> Option<RECT> {
        let mut rect = RECT {
            left: 0,
            top: 0,
            right: 0,
            bottom: 0,
        };
        let hr = DwmGetWindowAttribute(
            hwnd,
            DWMWA_EXTENDED_FRAME_BOUNDS as u32,
            &mut rect as *mut RECT as *mut _,
            std::mem::size_of::<RECT>() as u32,
        );
        if hr == 0 {
            return Some(rect);
        }
        if GetWindowRect(hwnd, &mut rect) != 0 {
            Some(rect)
        } else {
            None
        }
    }

    unsafe extern "system" fn enum_capture_cb(hwnd: HWND, lparam: LPARAM) -> BOOL {
        if IsWindowVisible(hwnd) == 0 || IsIconic(hwnd) != 0 {
            return 1;
        }
        let ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE) as u32;
        if (ex_style & WS_EX_TOOLWINDOW) != 0 {
            return 1;
        }
        if is_window_cloaked(hwnd) {
            return 1;
        }

        let title = read_window_title(hwnd);
        if title.trim().is_empty() {
            return 1;
        }

        let Some(vis_rect) = get_visible_bounds(hwnd) else {
            return 1;
        };
        let screen_width = vis_rect.right - vis_rect.left;
        let screen_height = vis_rect.bottom - vis_rect.top;
        if screen_width < 120 || screen_height < 80 {
            return 1;
        }

        let mut raw_rect = vis_rect;
        let _ = GetWindowRect(hwnd, &mut raw_rect);

        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, &mut pid);
        if pid == 0 {
            return 1;
        }

        let Some(exe_path) = query_process_exe_path(pid) else {
            return 1;
        };
        let app_name = Path::new(&exe_path)
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| exe_path.clone());

        let app_lower = app_name.to_lowercase();
        if app_lower.contains("pulse-dock")
            || app_lower.contains("pulsedock")
            || app_lower == "applicationframehost.exe"
            || app_lower == "textinputhost.exe"
        {
            return 1;
        }

        let mut placement = WINDOWPLACEMENT {
            length: std::mem::size_of::<WINDOWPLACEMENT>() as u32,
            flags: 0,
            showCmd: 0,
            ptMinPosition: POINT { x: 0, y: 0 },
            ptMaxPosition: POINT { x: 0, y: 0 },
            rcNormalPosition: raw_rect,
        };
        let maximized = if GetWindowPlacement(hwnd, &mut placement) != 0 {
            placement.showCmd == SW_SHOWMAXIMIZED as u32
        } else {
            false
        };

        let target_rect = if maximized {
            placement.rcNormalPosition
        } else {
            raw_rect
        };
        let w = (target_rect.right - target_rect.left).max(200);
        let h = (target_rect.bottom - target_rect.top).max(140);

        let list = &mut *(lparam as *mut Vec<CapturedWindow>);
        let z_order = list.len();
        list.push(CapturedWindow {
            app_name,
            exe_path,
            title,
            x: target_rect.left,
            y: target_rect.top,
            width: w,
            height: h,
            maximized,
            screen_x: vis_rect.left,
            screen_y: vis_rect.top,
            screen_width,
            screen_height,
            z_order,
        });
        1
    }

    pub fn enumerate_open_windows() -> Vec<CapturedWindow> {
        let mut out: Vec<CapturedWindow> = Vec::new();
        unsafe {
            EnumWindows(Some(enum_capture_cb), &mut out as *mut _ as LPARAM);
        }
        // Keep EnumWindows Z-order (0 = topmost)
        out
    }

    pub fn capture_desktop_session() -> CaptureSession {
        let (virtual_x, virtual_y, virtual_width, virtual_height) = unsafe {
            (
                GetSystemMetrics(SM_XVIRTUALSCREEN),
                GetSystemMetrics(SM_YVIRTUALSCREEN),
                GetSystemMetrics(SM_CXVIRTUALSCREEN).max(800),
                GetSystemMetrics(SM_CYVIRTUALSCREEN).max(600),
            )
        };
        let windows = enumerate_open_windows();
        CaptureSession {
            virtual_x,
            virtual_y,
            virtual_width,
            virtual_height,
            windows,
        }
    }

    struct MatchCtx {
        exe_lower: String,
        title_lower: String,
        exact_hwnd: Option<HWND>,
        fallback_hwnd: Option<HWND>,
    }

    unsafe extern "system" fn enum_find_cb(hwnd: HWND, lparam: LPARAM) -> BOOL {
        if IsWindowVisible(hwnd) == 0 {
            return 1;
        }
        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, &mut pid);
        if pid == 0 {
            return 1;
        }
        let Some(exe) = query_process_exe_path(pid) else {
            return 1;
        };
        let ctx = &mut *(lparam as *mut MatchCtx);
        if exe.to_lowercase() != ctx.exe_lower {
            return 1;
        }
        let title = read_window_title(hwnd).to_lowercase();
        if title.is_empty() {
            return 1;
        }
        if !ctx.title_lower.is_empty() && title.contains(&ctx.title_lower) {
            ctx.exact_hwnd = Some(hwnd);
            return 0;
        }
        if ctx.fallback_hwnd.is_none() {
            ctx.fallback_hwnd = Some(hwnd);
        }
        1
    }

    pub fn find_window_for_exe(exe_path: &str, title_hint: &str) -> Option<isize> {
        let mut ctx = MatchCtx {
            exe_lower: exe_path.trim().to_lowercase(),
            title_lower: title_hint.trim().to_lowercase(),
            exact_hwnd: None,
            fallback_hwnd: None,
        };
        unsafe {
            EnumWindows(Some(enum_find_cb), &mut ctx as *mut _ as LPARAM);
        }
        ctx.exact_hwnd.or(ctx.fallback_hwnd).map(|h| h as isize)
    }

    pub fn reposition_window_for_exe(
        exe_path: &str,
        title_hint: &str,
        x: i32,
        y: i32,
        width: i32,
        height: i32,
        maximized: bool,
    ) -> bool {
        let Some(raw) = find_window_for_exe(exe_path, title_hint) else {
            return false;
        };
        let hwnd = raw as HWND;
        unsafe {
            ShowWindow(hwnd, SW_RESTORE);
            SetWindowPos(
                hwnd,
                std::ptr::null_mut(),
                x,
                y,
                width.max(200),
                height.max(140),
                SWP_NOZORDER | SWP_SHOWWINDOW,
            );
            if maximized {
                ShowWindow(hwnd, SW_SHOWMAXIMIZED);
            }
        }
        true
    }

    pub fn get_idle_seconds() -> u64 {
        unsafe {
            let mut lii = LASTINPUTINFO {
                cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
                dwTime: 0,
            };
            if GetLastInputInfo(&mut lii) == 0 {
                return 0;
            }
            let now = GetTickCount64() as u32;
            let elapsed_ms = now.wrapping_sub(lii.dwTime);
            (elapsed_ms / 1000) as u64
        }
    }

    pub fn minimize_window(hwnd: isize) {
        if hwnd == 0 {
            return;
        }
        unsafe {
            ShowWindow(hwnd as HWND, SW_MINIMIZE);
        }
    }

    pub fn spawn_global_hotkey_listener(app: AppHandle) {
        std::thread::spawn(move || unsafe {
            let ok = RegisterHotKey(
                std::ptr::null_mut(),
                HOTKEY_ID_CAPTURE,
                MOD_CONTROL | MOD_ALT | MOD_NOREPEAT,
                VK_S,
            );
            if ok == 0 {
                return;
            }
            let mut msg: MSG = std::mem::zeroed();
            while GetMessageW(&mut msg, std::ptr::null_mut(), 0, 0) > 0 {
                if msg.message == WM_HOTKEY && msg.wParam as i32 == HOTKEY_ID_CAPTURE {
                    let _ = crate::open_capture_overlay(&app);
                }
            }
        });
    }
}

#[cfg(not(target_os = "windows"))]
mod imp {
    use super::{ActiveWindowInfo, CaptureSession, CapturedWindow};
    use tauri::AppHandle;

    pub fn get_foreground_window_info() -> Option<ActiveWindowInfo> {
        None
    }
    pub fn enumerate_open_windows() -> Vec<CapturedWindow> {
        Vec::new()
    }
    pub fn capture_desktop_session() -> CaptureSession {
        CaptureSession::default()
    }
    pub fn find_window_for_exe(_exe_path: &str, _title_hint: &str) -> Option<isize> {
        None
    }
    pub fn reposition_window_for_exe(
        _exe_path: &str,
        _title_hint: &str,
        _x: i32,
        _y: i32,
        _width: i32,
        _height: i32,
        _maximized: bool,
    ) -> bool {
        false
    }
    pub fn get_idle_seconds() -> u64 {
        0
    }
    pub fn minimize_window(_hwnd: isize) {}
    pub fn spawn_global_hotkey_listener(_app: AppHandle) {}
}

pub use imp::{
    capture_desktop_session, enumerate_open_windows, find_window_for_exe,
    get_foreground_window_info, get_idle_seconds, minimize_window, reposition_window_for_exe,
    spawn_global_hotkey_listener,
};
