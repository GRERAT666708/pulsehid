use hidapi::{HidApi, HidDevice};
use std::time::{Duration, Instant};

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

fn transact_chunk(
    dev: &HidDevice,
    cmd: u8,
    offset: u16,
    len: u8,
    data: &[u8],
) -> Result<Vec<u8>, String> {
    let pkt = build_64b_packet(cmd, len, offset, data);
    let mut wire = [0u8; 65];
    wire[0] = 0x00;
    wire[1..65].copy_from_slice(&pkt);

    dev.write(&wire)
        .map_err(|e| format!("write(cmd=0x{cmd:02X}) failed: {e}"))?;

    for _ in 0..24 {
        let mut rx = [0u8; 65];
        let n = dev
            .read_timeout(&mut rx, 400)
            .map_err(|e| format!("read_timeout failed: {e}"))?;
        if n == 0 {
            return Err(format!("timeout waiting for cmd=0x{cmd:02X}"));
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
    Err(format!("no 0xAA reply for cmd=0x{cmd:02X}"))
}

fn write_64b_settings(dev: &HidDevice, profile_offset: u16, block: &[u8; 64]) -> Result<(), String> {
    let _ = transact_chunk(dev, 0x06, profile_offset, 56, &block[0..56])?;
    let _ = transact_chunk(dev, 0x06, profile_offset + 56, 8, &block[56..64])?;
    Ok(())
}

fn main() {
    let api = HidApi::new().expect("Failed to initialize HidApi");
    let target = api
        .device_list()
        .find(|d| {
            d.vendor_id() == VID_41E4
                && (d.interface_number() == 1 || (d.usage_page() == 0x0001 && d.usage() == 0x0000))
        })
        .expect("Ace 68 Air-III (0x41E4 Interface 1) not found");

    let dev = target.open_device(&api).expect("Failed to open Ace 68 Air-III");
    println!(
        "Opened {:?} (VID=0x{:04X} PID=0x{:04X})",
        target.product_string().unwrap_or(""),
        target.vendor_id(),
        target.product_id()
    );

    let prof = transact_chunk(&dev, 0x04, 0, 16, &[]).expect("read 0x04 failed");
    let active_profile = (*prof.first().unwrap_or(&0) as u16).min(3);
    let profile_off = active_profile * 64;

    let mut orig_settings = [0u8; 64];
    let p1 = transact_chunk(&dev, 0x05, profile_off, 56, &[]).expect("read 0x05 part 1 failed");
    let p2 = transact_chunk(&dev, 0x05, profile_off + 56, 8, &[]).expect("read 0x05 part 2 failed");
    orig_settings[..p1.len().min(56)].copy_from_slice(&p1[..p1.len().min(56)]);
    orig_settings[56..56 + p2.len().min(8)].copy_from_slice(&p2[..p2.len().min(8)]);
    println!(
        "Active profile = {active_profile}, original settings[7] = 0x{:02X}",
        orig_settings[7]
    );

    // Enable ONLY byte[7] bit 3 (live key-travel telemetry, never touches calibration)
    let mut live_settings = orig_settings;
    live_settings[7] |= 0x08;
    write_64b_settings(&dev, profile_off, &live_settings).expect("enable live travel failed");
    println!("LIVE_READY: Waiting up to 15s for your first keypress, then capturing 5s sweep...");

    let start = Instant::now();
    let mut first_packet_at: Option<Instant> = None;
    let mut total_any = 0usize;
    let mut total_a0 = 0usize;
    let mut min_u16_67 = u16::MAX;
    let mut max_u16_67 = 0u16;
    let mut min_u16_45 = u16::MAX;
    let mut max_u16_45 = 0u16;
    let mut min_u16_89 = u16::MAX;
    let mut max_u16_89 = 0u16;
    let mut last_printed = [0u8; 16];
    let mut printed_count = 0usize;

    loop {
        if let Some(t0) = first_packet_at {
            if t0.elapsed() >= Duration::from_secs(5) {
                break;
            }
        } else if start.elapsed() >= Duration::from_secs(15) {
            break;
        }
        let mut rx = [0u8; 65];
        match dev.read_timeout(&mut rx, 50) {
            Ok(n) if n > 0 => {
                total_any += 1;
                if first_packet_at.is_none() {
                    first_packet_at = Some(Instant::now());
                }
                let slice = if n == 65 && rx[0] == 0x00 {
                    &rx[1..65]
                } else {
                    &rx[..n]
                };
                let head_len = slice.len().min(16);
                let mut head = [0u8; 16];
                head[..head_len].copy_from_slice(&slice[..head_len]);

                if slice.len() >= 16 && slice[0] == 0xA0 {
                    total_a0 += 1;
                    let v45 = u16::from_le_bytes([slice[4], slice[5]]);
                    let v67 = u16::from_le_bytes([slice[6], slice[7]]);
                    let v89 = u16::from_le_bytes([slice[8], slice[9]]);
                    min_u16_45 = min_u16_45.min(v45);
                    max_u16_45 = max_u16_45.max(v45);
                    min_u16_67 = min_u16_67.min(v67);
                    max_u16_67 = max_u16_67.max(v67);
                    min_u16_89 = min_u16_89.min(v89);
                    max_u16_89 = max_u16_89.max(v89);

                    if head != last_printed && printed_count < 80 {
                        last_printed = head;
                        printed_count += 1;
                        println!(
                            "t={:4}ms | raw[0..16]={} | u16[4..5]={:5} u16[6..7]={:5} u16[8..9]={:5} b10=0x{:02X}",
                            start.elapsed().as_millis(),
                            format_hex(&head),
                            v45,
                            v67,
                            v89,
                            slice[10]
                        );
                    }
                } else if printed_count < 20 {
                    printed_count += 1;
                    println!(
                        "t={:4}ms | NON-A0 (n={n}) raw[0..16]={}",
                        start.elapsed().as_millis(),
                        format_hex(&head)
                    );
                }
            }
            _ => {}
        }
    }

    // ALWAYS restore original settings[7] (bit 3 = 0)
    let mut restored = orig_settings;
    restored[7] &= !0x08;
    let _ = write_64b_settings(&dev, profile_off, &restored);
    println!("\nRestored settings[7] = 0x{:02X}.", restored[7]);
    println!(
        "SUMMARY: total_any={total_any} total_0xA0={total_a0} | u16[4..5]={min_u16_45}..{max_u16_45} | u16[6..7]={min_u16_67}..{max_u16_67} | u16[8..9]={min_u16_89}..{max_u16_89}"
    );
}
