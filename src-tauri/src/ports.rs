use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::process::Command;
use sysinfo::{Pid, ProcessesToUpdate, System};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Serialize)]
pub struct PortEntry {
    pub port: u16,
    pub pid: u32,
    pub process_name: String,
    pub memory_mb: f64,
    pub local_addr: String,
    pub is_dev_port: bool,
    pub is_protected: bool,
}

pub fn is_dev_port(port: u16) -> bool {
    matches!(
        port,
        1420..=1430
            | 3000..=3099
            | 4000..=4999
            | 5000..=5999
            | 8000..=8999
            | 9000..=9999
    )
}

pub fn is_protected_process(pid: u32, name: &str) -> bool {
    if pid < 100 {
        return true;
    }
    let lower = name.trim().to_lowercase();
    const PROTECTED: &[&str] = &[
        "system",
        "csrss.exe",
        "wininit.exe",
        "services.exe",
        "lsass.exe",
        "svchost.exe",
        "explorer.exe",
        "dwm.exe",
        "pulse-dock.exe",
        "pulsedock.exe",
    ];
    PROTECTED.iter().any(|p| lower == *p)
}

fn parse_port_from_addr(addr: &str) -> Option<u16> {
    let colon = addr.rfind(':')?;
    addr[colon + 1..].parse::<u16>().ok()
}

pub fn parse_netstat_listening(output: &str) -> Vec<(String, u16, u32)> {
    let mut seen: HashSet<(u16, u32)> = HashSet::new();
    let mut entries = Vec::new();
    for line in output.lines() {
        let parts: Vec<&str> = line.split_whitespace().collect();
        if parts.len() < 5 {
            continue;
        }
        if !parts[0].eq_ignore_ascii_case("TCP") {
            continue;
        }
        if !parts[3].eq_ignore_ascii_case("LISTENING") {
            continue;
        }
        let local_addr = parts[1].to_string();
        let Some(port) = parse_port_from_addr(&local_addr) else {
            continue;
        };
        let Ok(pid) = parts[4].parse::<u32>() else {
            continue;
        };
        if seen.insert((port, pid)) {
            entries.push((local_addr, port, pid));
        }
    }
    entries
}

pub fn list_listening_ports() -> Vec<PortEntry> {
    let mut cmd = Command::new("netstat");
    cmd.args(["-ano", "-p", "tcp"]);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let output = match cmd.output() {
        Ok(out) => String::from_utf8_lossy(&out.stdout).to_string(),
        Err(_) => return Vec::new(),
    };

    let raw = parse_netstat_listening(&output);
    let mut sys = System::new();
    sys.refresh_processes(ProcessesToUpdate::All, true);

    let mut proc_info: HashMap<u32, (String, f64)> = HashMap::new();
    for (pid, proc_) in sys.processes() {
        let name = proc_.name().to_string_lossy().to_string();
        let mem_mb = (proc_.memory() as f64) / (1024.0 * 1024.0);
        proc_info.insert(pid.as_u32(), (name, (mem_mb * 10.0).round() / 10.0));
    }

    let mut result: Vec<PortEntry> = raw
        .into_iter()
        .map(|(local_addr, port, pid)| {
            let (process_name, memory_mb) = proc_info
                .get(&pid)
                .cloned()
                .unwrap_or_else(|| ("unknown".to_string(), 0.0));
            let is_protected = is_protected_process(pid, &process_name);
            PortEntry {
                port,
                pid,
                process_name,
                memory_mb,
                local_addr,
                is_dev_port: is_dev_port(port),
                is_protected,
            }
        })
        .collect();

    result.sort_by(|a, b| b.is_dev_port.cmp(&a.is_dev_port).then(a.port.cmp(&b.port)));
    result
}

pub fn kill_port_process(pid: u32) -> Result<(), String> {
    let mut sys = System::new();
    sys.refresh_processes(ProcessesToUpdate::All, true);
    let target_pid = Pid::from_u32(pid);
    let proc_ = sys
        .process(target_pid)
        .ok_or_else(|| format!("Process PID {pid} not found"))?;
    let name = proc_.name().to_string_lossy().to_string();
    if is_protected_process(pid, &name) {
        return Err(format!("Blocked: '{name}' (PID {pid}) is a protected process"));
    }
    if proc_.kill() {
        Ok(())
    } else {
        Err(format!("Failed to terminate '{name}' (PID {pid})"))
    }
}

pub fn open_port_url(port: u16) -> Result<(), String> {
    let url = format!("http://localhost:{port}");
    #[cfg(target_os = "windows")]
    {
        Command::new("cmd")
            .args(["/C", "start", "", &url])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Failed to open browser: {e}"))?;
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = url;
        Err("Only supported on Windows".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_netstat_and_protects_system_processes() {
        let sample = "\
Active Connections
  Proto  Local Address          Foreign Address        State           PID
  TCP    0.0.0.0:1420           0.0.0.0:0              LISTENING       12345
  TCP    [::]:1420              [::]:0                 LISTENING       12345
  TCP    127.0.0.1:5173         0.0.0.0:0              LISTENING       22222
  TCP    127.0.0.1:5173         127.0.0.1:55555        ESTABLISHED     22222
";
        let parsed = parse_netstat_listening(sample);
        assert_eq!(parsed.len(), 2);
        assert_eq!(parsed[0].1, 1420);
        assert_eq!(parsed[1].1, 5173);

        assert!(is_dev_port(1420));
        assert!(is_dev_port(5173));
        assert!(!is_dev_port(445));

        assert!(is_protected_process(4, "System"));
        assert!(is_protected_process(1200, "explorer.exe"));
        assert!(is_protected_process(1500, "pulse-dock.exe"));
        assert!(!is_protected_process(12345, "node.exe"));
    }
}
