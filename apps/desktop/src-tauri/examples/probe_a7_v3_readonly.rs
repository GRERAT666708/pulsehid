use hidapi::HidApi;
use std::fs;
use std::time::{Duration, Instant};

const VID_MCHOSE: u16 = 0x3837;
const REPORT_ID_V3: u8 = 0x4D;
const FRAME_LEN: usize = 64; // [0x4D, 63-byte body]

fn build_v3_wire(cmd: u16, data: &[u8]) -> [u8; FRAME_LEN] {
    let mut wire = [0u8; FRAME_LEN];
    wire[0] = REPORT_ID_V3;
    // body starts at wire[1..64]
    let body = &mut wire[1..];
    body[0] = 0x01; // protocol version
    body[1] = 0x01; // flag checksum
    body[2] = data.len() as u8;
    body[3] = (cmd & 0xFF) as u8;
    body[4] = ((cmd >> 8) & 0xFF) as u8;
    body[5] = 0x00; // bizCode
    body[6] = 0x00; // sequence
    for (i, &b) in data.iter().enumerate() {
        body[7 + i] = b;
    }
    let mut xor: u8 = 0;
    for b in &body[1..=(6 + data.len())] {
        xor ^= *b;
    }
    body[7 + data.len()] = xor;
    wire
}

fn parse_v3_reply(raw: &[u8], expected_cmd: u16) -> Option<(&'static str, Vec<u8>)> {
    let body = if raw.first().copied() == Some(REPORT_ID_V3) {
        &raw[1..]
    } else {
        raw
    };
    if body.len() < 8 {
        return None;
    }
    let cmd = (body[3] as u16) | ((body[4] as u16) << 8);
    let flags = body[1];
    let len = body[2] as usize;
    if cmd == 0x0000 && flags == 0 && len == 0 {
        return Some(("rejected", Vec::new()));
    }
    if cmd != expected_cmd || 7 + len > body.len() {
        return None;
    }
    if flags == 0x01 && 7 + len < body.len() {
        let mut xor: u8 = 0;
        for b in &body[1..=(6 + len)] {
            xor ^= *b;
        }
        if body[7 + len] != xor {
            return None;
        }
    }
    let payload = body[7..(7 + len)].to_vec();
    if payload.len() == 1 && payload[0] == 0xFF {
        return Some(("busy", payload));
    }
    Some(("ok", payload))
}

fn transact_readonly(
    dev: &hidapi::HidDevice,
    label: &str,
    cmd: u16,
    args: &[u8],
) -> Option<Vec<u8>> {
    let wire = build_v3_wire(cmd, args);
    for attempt in 1..=3 {
        let t0 = Instant::now();
        if let Err(e) = dev.write(&wire) {
            println!("  [{label}] write error (attempt {attempt}): {e}");
            return None;
        }
        let deadline = Instant::now() + Duration::from_millis(1500);
        let mut buf = [0u8; 65];
        while Instant::now() < deadline {
            match dev.read_timeout(&mut buf, 40) {
                Ok(n) if n > 0 => {
                    if let Some((kind, payload)) = parse_v3_reply(&buf[..n], cmd) {
                        let ms = t0.elapsed().as_millis();
                        match kind {
                            "ok" => {
                                let hex: Vec<String> =
                                    payload.iter().map(|b| format!("{b:02X}")).collect();
                                println!(
                                    "  [{label}] cmd=0x{cmd:04X} OK in {ms}ms ({}B): {}",
                                    payload.len(),
                                    hex.join(" ")
                                );
                                return Some(payload);
                            }
                            "rejected" => {
                                println!("  [{label}] cmd=0x{cmd:04X} REJECTED in {ms}ms");
                                return None;
                            }
                            "busy" => {
                                println!("  [{label}] cmd=0x{cmd:04X} BUSY in {ms}ms (retrying)");
                                std::thread::sleep(Duration::from_millis(30));
                                break;
                            }
                            _ => {}
                        }
                    }
                }
                Ok(_) => {}
                Err(e) => {
                    println!("  [{label}] read error: {e}");
                    return None;
                }
            }
        }
    }
    println!("  [{label}] cmd=0x{cmd:04X} TIMEOUT");
    None
}

fn main() {
    let api = HidApi::new().expect("HidApi::new failed");
    println!("=== Enumerating all VID 0x3837 HID interfaces (READ-ONLY) ===");
    let mut candidates = Vec::new();
    for dev in api.device_list() {
        if dev.vendor_id() != VID_MCHOSE {
            continue;
        }
        let path = dev.path().to_string_lossy().into_owned();
        let prod = dev.product_string().unwrap_or("");
        println!(
            "  PID=0x{:04X} | Page=0x{:04X} Usage=0x{:04X} | Iface={} | Product=\"{}\" | Path={}",
            dev.product_id(),
            dev.usage_page(),
            dev.usage(),
            dev.interface_number(),
            prod,
            path
        );
        if (dev.usage_page() == 0xFF01 || dev.usage_page() == 0xFF0B)
            && (dev.product_id() == 0x1018
                || dev.product_id() == 0x1014
                || dev.product_id() == 0x1016
                || (dev.product_id() >= 0x4026 && dev.product_id() <= 0x4038))
        {
            candidates.push((
                dev.product_id(),
                dev.usage_page(),
                dev.usage(),
                prod.to_string(),
                dev.path().to_owned(),
            ));
        }
    }

    if candidates.is_empty() {
        println!("No MCHOSE V3 mouse candidates found!");
        return;
    }

    // Prefer 0xFF01 over 0xFF0B if both enumerated
    candidates.sort_by_key(|c| if c.1 == 0xFF01 { 0 } else { 1 });

    for (pid, up, u, prod, cpath) in candidates {
        println!(
            "\n=== Probing \"{prod}\" (0x3837:0x{pid:04X}, Page=0x{up:04X}, Usage=0x{u:04X}) ==="
        );
        let dev = match api.open_path(cpath.as_c_str()) {
            Ok(d) => d,
            Err(e) => {
                println!("  open_path failed: {e}");
                continue;
            }
        };

        let mut desc = [0u8; 4096];
        if let Ok(n) = dev.get_report_descriptor(&mut desc) {
            let hex: Vec<String> = desc[..n].iter().map(|b| format!("{b:02X}")).collect();
            println!("  ReportDescriptor ({n}B): {}", hex.join(" "));
        }

        // Flush any stale queued reports (non-blocking)
        let mut drain = [0u8; 65];
        for _ in 0..8 {
            match dev.read_timeout(&mut drain, 5) {
                Ok(n) if n > 0 => continue,
                _ => break,
            }
        }

        let info = transact_readonly(&dev, "readDeviceInfo", 0x0900, &[]);
        let ver_mouse = transact_readonly(&dev, "readVersion(mouse=0)", 0x0901, &[0x00]);
        let ver_rx = transact_readonly(&dev, "readVersion(rx=1)", 0x0901, &[0x01]);
        let settings = transact_readonly(&dev, "readSettings", 0x0002, &[]);

        let profile_idx = settings.as_ref().and_then(|s| s.first().copied()).unwrap_or(0);
        let dpi_x = transact_readonly(&dev, "readDpi(X)", 0x0003, &[profile_idx, 0x00]);
        let dpi_y = if dpi_x.as_ref().and_then(|d| d.get(4).copied()) == Some(1) {
            transact_readonly(&dev, "readDpi(Y)", 0x0003, &[profile_idx, 0x01])
        } else {
            None
        };
        let buttons = transact_readonly(&dev, "readButtons", 0x0001, &[profile_idx, 0x00, 0x06]);
        let liftoff = transact_readonly(&dev, "readLiftOff", 0x0009, &[profile_idx]);

        if let Some(ref inf) = info {
            if inf.len() >= 14 {
                let vid = u16::from_le_bytes([inf[0], inf[1]]);
                let ipid = u16::from_le_bytes([inf[2], inf[3]]);
                println!(
                    "\n  [Decoded Info] vid=0x{vid:04X} innerPid=0x{ipid:04X} profiles={} connect={} charge={} battery={}% gameMode={}",
                    inf[4], inf[10], inf[11], inf[12], inf[13]
                );
            }
        }
        if let Some(ref s) = settings {
            if s.len() >= 9 {
                let sensor = s[5];
                println!(
                    "  [Decoded Settings] profile={} wired=0x{:02X} wireless=0x{:02X} sleep={}min sleepMode={} sensor=0x{:02X}(mode={} ripple={} snap={} ms={} lodIdx={} glass={}) angle={} debounceL={} debounceR={} extraLen={}",
                    s[0],
                    s[1],
                    s[2],
                    s[3],
                    s[4],
                    sensor,
                    sensor & 0x03,
                    (sensor & 0x04) != 0,
                    (sensor & 0x08) != 0,
                    (sensor & 0x10) != 0,
                    (sensor & 0x60) >> 5,
                    (sensor & 0x80) != 0,
                    s[6] as i8,
                    s[7],
                    s[8],
                    s.len().saturating_sub(9)
                );
            }
        }
        if let Some(ref d) = dpi_x {
            if d.len() >= 17 {
                let mut stages = Vec::new();
                for i in 0..6 {
                    stages.push(u16::from_le_bytes([d[5 + i * 2], d[6 + i * 2]]));
                }
                println!(
                    "  [Decoded DPI X] profile={} axis={} count={} active={} separateY={} stages={:?}",
                    d[0], d[1], d[2], d[3], d[4], stages
                );
            }
        }

        // Save snapshot JSON to scratch
        let snap = serde_json::json!({
            "product": prod,
            "vendor_id": format!("0x{VID_MCHOSE:04X}"),
            "product_id": format!("0x{pid:04X}"),
            "usage_page": format!("0x{up:04X}"),
            "usage": format!("0x{u:04X}"),
            "raw": {
                "device_info": info,
                "version_mouse": ver_mouse,
                "version_receiver": ver_rx,
                "settings": settings,
                "dpi_x": dpi_x,
                "dpi_y": dpi_y,
                "buttons": buttons,
                "liftoff": liftoff,
            }
        });
        let snap_path = "/Users/grerat/.gemini/antigravity/brain/d2b60e09-0440-41b1-beb6-99316f874a60/scratch/a7_v3_pro_original_snapshot.json";
        if let Ok(json_str) = serde_json::to_string_pretty(&snap) {
            let _ = fs::write(snap_path, json_str);
            println!("\n  Saved original snapshot to: {snap_path}");
        }
        break;
    }
}
