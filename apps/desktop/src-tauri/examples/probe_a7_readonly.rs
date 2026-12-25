use hidapi::HidApi;
use std::thread;
use std::time::Duration;

fn format_hex(bytes: &[u8]) -> String {
    bytes
        .iter()
        .map(|b| format!("{b:02X}"))
        .collect::<Vec<_>>()
        .join(" ")
}

fn invert_bytes(bytes: &[u8]) -> Vec<u8> {
    bytes.iter().map(|b| b ^ 0xFF).collect()
}

fn query_feature(
    dev: &hidapi::HidDevice,
    report_id: u8,
    payload_len: usize,
    cmd: u8,
    args: &[u8],
) -> Result<Vec<u8>, String> {
    let mut plain = vec![0u8; payload_len];
    plain[0] = cmd;
    for (i, &b) in args.iter().enumerate().take(payload_len - 1) {
        plain[i + 1] = b;
    }
    let mut wire = Vec::with_capacity(payload_len + 1);
    wire.push(report_id);
    wire.extend(invert_bytes(&plain));

    dev.send_feature_report(&wire)
        .map_err(|e| format!("send_feature_report(0x{report_id:02X}, cmd=0x{cmd:02X}) failed: {e}"))?;

    for attempt in 0..6 {
        thread::sleep(Duration::from_millis(20));
        let mut rx = vec![0u8; payload_len + 1];
        rx[0] = report_id;
        let n = dev
            .get_feature_report(&mut rx)
            .map_err(|e| format!("get_feature_report failed: {e}"))?;
        let slice = &rx[..n];
        let payload = if slice.first().copied() == Some(report_id) {
            &slice[1..]
        } else {
            slice
        };
        let decoded = invert_bytes(payload);
        if decoded.first().copied() == Some(cmd) {
            return Ok(decoded);
        }
        if attempt == 5 {
            return Err(format!(
                "echo mismatch after 6 retries: expected 0x{cmd:02X}, got {}",
                format_hex(&decoded[..decoded.len().min(8)])
            ));
        }
    }
    unreachable!()
}

fn main() {
    let api = HidApi::new().expect("Failed to initialize HidApi");
    let target = api
        .device_list()
        .find(|d| d.vendor_id() == 0x3837 && d.usage_page() == 0xFF01)
        .expect("No 0x3837 UsagePage 0xFF01 device found");

    println!(
        "Device: {:?} VID=0x{:04X} PID=0x{:04X} Rel=0x{:04X} Page=0x{:04X} Usage=0x{:04X}",
        target.product_string().unwrap_or(""),
        target.vendor_id(),
        target.product_id(),
        target.release_number(),
        target.usage_page(),
        target.usage()
    );

    let dev = target.open_device(&api).expect("Failed to open 0xFF01 interface");

    // 1. Cmd 0x03: bond/connect/game
    match query_feature(&dev, 0x11, 20, 0x03, &[]) {
        Ok(d) => {
            let vid = u16::from_le_bytes([d[2], d[3]]);
            let pid = u16::from_le_bytes([d[4], d[5]]);
            println!("\n[0x11 / 0x03 Status] raw={}", format_hex(&d));
            println!(
                "  bond={} innerVID=0x{:04X} innerPID=0x{:04X} ({}) connect={} gameMode={}",
                d[1], vid, pid, pid, d[6], d[7]
            );
        }
        Err(e) => println!("\n[0x11 / 0x03] ERR: {e}"),
    }

    // 2. Cmd 0x04: firmware version string
    match query_feature(&dev, 0x11, 20, 0x04, &[]) {
        Ok(d) => {
            let len = (d[1] as usize).min(d.len().saturating_sub(2));
            let ver = String::from_utf8_lossy(&d[2..2 + len]);
            println!("\n[0x11 / 0x04 Version] raw={}", format_hex(&d));
            println!("  versionLength={len} version={ver:?}");
        }
        Err(e) => println!("\n[0x11 / 0x04] ERR: {e}"),
    }

    // 3. Cmd 0x06: battery + charge + link mode
    match query_feature(&dev, 0x11, 20, 0x06, &[]) {
        Ok(d) => {
            let vid = u16::from_le_bytes([d[1], d[2]]);
            let pid = u16::from_le_bytes([d[3], d[4]]);
            let fw = u32::from_le_bytes([d[5], d[6], d[7], d[8]]);
            let flags = d[9];
            let connect_mode = flags & 0x07;
            let connect_status = (flags >> 3) & 0x01;
            let battery = d[10];
            let charging = d[11];
            println!("\n[0x11 / 0x06 Battery & Link] raw={}", format_hex(&d));
            println!(
                "  innerVID=0x{:04X} innerPID=0x{:04X} fw=0x{:08X} connectMode={} connectStatus={} battery={}% charging={}",
                vid, pid, fw, connect_mode, connect_status, battery, charging
            );
        }
        Err(e) => println!("\n[0x11 / 0x06] ERR: {e}"),
    }

    // 4. Cmd 0x67 on Report 0x12: full 64-byte config block
    match query_feature(&dev, 0x12, 64, 0x67, &[]) {
        Ok(d) => {
            println!("\n[0x12 / 0x67 Full Config] raw={}", format_hex(&d));
            let profile = d[1];
            let b2 = d[2];
            let b3 = d[3];
            let mut dpis_x = Vec::new();
            for i in 0..6 {
                let off = 5 + i * 2;
                dpis_x.push(u16::from_le_bytes([d[off], d[off + 1]]));
            }
            let dpi_sum = d[17];
            let sensor = d[18];
            let debounce = d[19];
            let sleep_min = d[20];
            let mut dpis_y = Vec::new();
            for i in 0..6 {
                let off = 52 + i * 2;
                if off + 1 < d.len() {
                    dpis_y.push(u16::from_le_bytes([d[off], d[off + 1]]));
                }
            }
            println!(
                "  profile={} byte2=0x{:02X} (hi={}, lo={}) byte3=0x{:02X} (hi={}, lo={})",
                profile, b2, b2 >> 4, b2 & 0x0F, b3, b3 >> 4, b3 & 0x0F
            );
            println!("  dpiX={:?} dpiSum={}", dpis_x, dpi_sum);
            println!(
                "  sensor=0x{:02X} (bits={:08b}) debounce={}ms sleep={}min",
                sensor, sensor, debounce, sleep_min
            );
            println!("  dpiY={:?}", dpis_y);
        }
        Err(e) => println!("\n[0x12 / 0x67] ERR: {e}"),
    }
}
