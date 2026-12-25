use hidapi::{HidApi, HidDevice};

const VID_41E4: u16 = 0x41E4;

fn format_hex(bytes: &[u8]) -> String {
    bytes
        .iter()
        .map(|b| format!("{b:02X}"))
        .collect::<Vec<_>>()
        .join(" ")
}

fn build_64b_packet(cmd: u8, len: u8, offset: u16, data: &[u8]) -> [u8; 64] {
    let mut pkt = [0u8; 64];
    pkt[0] = 0x55;
    pkt[1] = cmd;
    pkt[2] = 0x00;
    pkt[4] = len;
    pkt[5] = (offset & 0xFF) as u8;
    pkt[6] = ((offset >> 8) & 0xFF) as u8;
    pkt[7] = 0x00;
    for (i, &b) in data.iter().enumerate().take(56) {
        pkt[8 + i] = b;
    }
    let checksum: u8 = pkt[4..64].iter().fold(0u8, |acc, &b| acc.wrapping_add(b));
    pkt[3] = checksum;
    pkt
}

fn read_chunk(dev: &HidDevice, cmd: u8, offset: u16, len: u8) -> Result<Vec<u8>, String> {
    let pkt = build_64b_packet(cmd, len, offset, &[]);
    let mut wire = [0u8; 65];
    wire[0] = 0x00; // Report ID 0 for hidapi
    wire[1..65].copy_from_slice(&pkt);

    dev.write(&wire)
        .map_err(|e| format!("write(cmd=0x{cmd:02X}) failed: {e}"))?;

    for _ in 0..5 {
        let mut rx = [0u8; 65];
        let n = dev
            .read_timeout(&mut rx, 500)
            .map_err(|e| format!("read_timeout failed: {e}"))?;
        if n == 0 {
            return Err(format!("timeout waiting for reply to cmd 0x{cmd:02X}"));
        }
        let slice = if n == 65 && rx[0] == 0x00 {
            &rx[1..65]
        } else {
            &rx[..n]
        };
        if slice.len() >= 8 && slice[0] == 0xAA && slice[1] == cmd {
            let reply_len = (slice[4] as usize).min(slice.len().saturating_sub(8));
            return Ok(slice[8..8 + reply_len].to_vec());
        }
    }
    Err(format!("no matching 0xAA reply for cmd 0x{cmd:02X}"))
}

fn main() {
    let api = HidApi::new().expect("Failed to initialize HidApi");
    let mut candidates = Vec::new();
    for dev in api.device_list() {
        if dev.vendor_id() == VID_41E4 {
            println!(
                "FOUND 0x41E4: VID=0x{:04X} PID=0x{:04X} Rel=0x{:04X} Page=0x{:04X} Usage=0x{:04X} Iface={} Product={:?}",
                dev.vendor_id(),
                dev.product_id(),
                dev.release_number(),
                dev.usage_page(),
                dev.usage(),
                dev.interface_number(),
                dev.product_string().unwrap_or("")
            );
            candidates.push(dev);
        }
    }

    let Some(target) = candidates
        .into_iter()
        .find(|d| d.interface_number() == 1 || (d.usage_page() == 0x0001 && d.usage() == 0x0000))
    else {
        println!("NOTE: Ace 68 Air-III (0x41E4) not currently connected via USB.");
        return;
    };

    let dev = match target.open_device(&api) {
        Ok(d) => d,
        Err(e) => {
            eprintln!("ERROR opening Interface 1: {e}");
            std::process::exit(1);
        }
    };
    println!("SUCCESS: Opened Ace 68 Air-III Interface 1 without extra permissions!");

    // 1. Device info (0x03)
    match read_chunk(&dev, 0x03, 0, 56) {
        Ok(d) => {
            let fw = u16::from_le_bytes([*d.first().unwrap_or(&0), *d.get(1).unwrap_or(&0)]);
            let date = String::from_utf8_lossy(&d[2..])
                .trim_end_matches('\0')
                .to_string();
            println!("\n[0x03 Device Info] fw=0x{fw:04X} buildDate={date:?}");
            println!("  raw: {}", format_hex(&d[..d.len().min(24)]));
        }
        Err(e) => println!("\n[0x03 Device Info] ERR: {e}"),
    }

    // 2. Profile table (0x04)
    match read_chunk(&dev, 0x04, 0, 56) {
        Ok(d) => {
            println!(
                "\n[0x04 Profile Table] activePos={} count={} order={:?}",
                d.first().copied().unwrap_or(0),
                d.get(1).copied().unwrap_or(0),
                &d[2..d.len().min(6)]
            );
        }
        Err(e) => println!("\n[0x04 Profile Table] ERR: {e}"),
    }

    // 3. Settings block for Profile 0 (0x05)
    match read_chunk(&dev, 0x05, 0, 56) {
        Ok(d) => {
            let mac_mode = (*d.get(1).unwrap_or(&0) & 0x02) != 0;
            let rate_code = *d.get(4).unwrap_or(&0) & 0x0F;
            let rate_hz = match rate_code {
                1 => 8000,
                2 => 4000,
                3 => 2000,
                4 => 1000,
                _ => 0,
            };
            let dead_zone = *d.get(5).unwrap_or(&0);
            println!(
                "\n[0x05 Settings P0] macMode={mac_mode} rate={rate_hz}Hz (code={rate_code}) deadZone={dead_zone} effect={} brightness={}",
                d.get(8).copied().unwrap_or(0),
                d.get(9).copied().unwrap_or(0)
            );
            println!("  raw[0..18]: {}", format_hex(&d[..d.len().min(18)]));
        }
        Err(e) => println!("\n[0x05 Settings P0] ERR: {e}"),
    }

    // 4. Full 384-byte factory keymap (128 matrix slots, 3 bytes each)
    let mut full_map = Vec::with_capacity(384);
    let mut off = 0u16;
    while (off as usize) < 384 {
        let len = (384 - off as usize).min(56) as u8;
        match read_chunk(&dev, 0x07, off, len) {
            Ok(chunk) => full_map.extend_from_slice(&chunk),
            Err(e) => {
                println!("\n[0x07 Factory Keymap @ {off}] ERR: {e}");
                break;
            }
        }
        off += len as u16;
    }
    let mut populated = Vec::new();
    for slot in 0..(full_map.len() / 3) {
        let t = full_map[slot * 3];
        let m = full_map[slot * 3 + 1];
        let u = full_map[slot * 3 + 2];
        if t != 0 || m != 0 || u != 0 {
            populated.push((slot, t, m, u));
        }
    }
    println!("\n[0x07 Full Factory Keymap] populated_slots={} (out of {}):", populated.len(), full_map.len() / 3);
    for (slot, t, m, u) in &populated {
        println!("  slot={slot:3} : {t:02X} {m:02X} {u:02X}");
    }

    match read_chunk(&dev, 0xA0, 0, 56) {
        Ok(d) => {
            println!("\n[0xA0 Per-Key Trigger 0..7]");
            for k in 0..(d.len() / 8) {
                let rec = &d[k * 8..(k + 1) * 8];
                let mode = rec[1];
                let act = ((rec[2] as u16) | (((rec[3] & 0x01) as u16) << 8)) + 1;
                let rt_p = ((rec[4] as u16) | (((rec[5] & 0x01) as u16) << 8)) + 1;
                let rt_r = ((rec[6] as u16) | (((rec[7] & 0x01) as u16) << 8)) + 1;
                println!(
                    "  key[{k}]: switch=0x{:02X} mode={mode} act={:.2}mm rtPress={:.2}mm rtRel={:.2}mm",
                    rec[0],
                    act as f32 / 100.0,
                    rt_p as f32 / 100.0,
                    rt_r as f32 / 100.0
                );
            }
        }
        Err(e) => println!("\n[0xA0 Per-Key Trigger] ERR: {e}"),
    }
}
