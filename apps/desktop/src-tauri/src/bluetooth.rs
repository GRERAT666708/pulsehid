use serde::Serialize;
use std::process::Command;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct BluetoothBatteryInfo {
    pub name: String,
    pub percent: u8,
    pub address: Option<String>,
}

/// Parses standard macOS `ioreg -r -c AppleDeviceManagementHIDEventService` output
/// to extract Bluetooth peripheral battery percentages without private APIs.
pub fn parse_ioreg_bluetooth_batteries(raw: &str) -> Vec<BluetoothBatteryInfo> {
    let mut results = Vec::new();
    let mut current_name: Option<String> = None;
    let mut current_percent: Option<u8> = None;
    let mut current_address: Option<String> = None;

    let flush = |name: &mut Option<String>,
                 percent: &mut Option<u8>,
                 addr: &mut Option<String>,
                 out: &mut Vec<BluetoothBatteryInfo>| {
        if let (Some(n), Some(p)) = (name.take(), percent.take()) {
            out.push(BluetoothBatteryInfo {
                name: n,
                percent: p,
                address: addr.take(),
            });
        } else {
            *name = None;
            *percent = None;
            *addr = None;
        }
    };

    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with("+-o ") {
            flush(&mut current_name, &mut current_percent, &mut current_address, &mut results);
            continue;
        }
        if let Some(val) = extract_quoted_value(trimmed, "\"Product\" = ") {
            current_name = Some(val);
        } else if let Some(val) = extract_quoted_value(trimmed, "\"DeviceAddress\" = ") {
            current_address = Some(val);
        } else if let Some(rest) = trimmed.strip_prefix("\"BatteryPercent\" = ") {
            if let Ok(p) = rest.trim().parse::<u8>() {
                current_percent = Some(p.min(100));
            }
        }
    }
    flush(&mut current_name, &mut current_percent, &mut current_address, &mut results);
    results
}

fn extract_quoted_value(line: &str, prefix: &str) -> Option<String> {
    let rest = line.strip_prefix(prefix)?.trim();
    let unquoted = rest.strip_prefix('"')?.strip_suffix('"')?;
    Some(unquoted.to_string())
}

pub fn bt_list_batteries_sync() -> Result<Vec<BluetoothBatteryInfo>, String> {
    #[cfg(target_os = "macos")]
    {
        let output = Command::new("/usr/sbin/ioreg")
            .args(["-r", "-c", "AppleDeviceManagementHIDEventService", "-l"])
            .output()
            .map_err(|e| format!("Failed to query ioreg: {e}"))?;
        let stdout = String::from_utf8_lossy(&output.stdout);
        Ok(parse_ioreg_bluetooth_batteries(&stdout))
    }
    #[cfg(not(target_os = "macos"))]
    {
        Ok(Vec::new())
    }
}

#[tauri::command]
pub async fn bt_list_batteries() -> Result<Vec<BluetoothBatteryInfo>, String> {
    tauri::async_runtime::spawn_blocking(bt_list_batteries_sync)
        .await
        .map_err(|e| format!("bt_list_batteries task join error: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_bluetooth_battery_entries_from_ioreg() {
        let sample = r#"
+-o AppleDeviceManagementHIDEventService  <class AppleDeviceManagementHIDEventService>
  {
    "Product" = "MCHOSE A7 V2 Pro BT"
    "DeviceAddress" = "aa-bb-cc-dd-ee-ff"
    "BatteryPercent" = 76
  }
+-o AppleDeviceManagementHIDEventService  <class AppleDeviceManagementHIDEventService>
  {
    "Product" = "No Battery Device"
  }
"#;
        let list = parse_ioreg_bluetooth_batteries(sample);
        assert_eq!(
            list,
            vec![BluetoothBatteryInfo {
                name: "MCHOSE A7 V2 Pro BT".to_string(),
                percent: 76,
                address: Some("aa-bb-cc-dd-ee-ff".to_string()),
            }]
        );
    }
}
