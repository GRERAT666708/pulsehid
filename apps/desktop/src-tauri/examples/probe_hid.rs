use hidapi::HidApi;

fn main() {
    let api = HidApi::new().expect("Failed to initialize HidApi");
    let mut found_vendor_iface = false;

    for dev in api.device_list() {
        let vid = dev.vendor_id();
        let pid = dev.product_id();
        if vid == 0x3837 {
            println!(
                "FOUND MCHOSE/RealTek HID: VID=0x{:04X} PID=0x{:04X} Page=0x{:04X} Usage=0x{:04X} Iface={} Product={:?}",
                vid,
                pid,
                dev.usage_page(),
                dev.usage(),
                dev.interface_number(),
                dev.product_string().unwrap_or("")
            );
            if dev.usage_page() == 0xFF0B {
                found_vendor_iface = true;
                match dev.open_device(&api) {
                    Ok(_handle) => {
                        println!(
                            "SUCCESS: Opened vendor config channel (0xFF0B) in read-only shared mode without extra macOS permissions!"
                        );
                    }
                    Err(err) => {
                        eprintln!("ERROR opening vendor config channel: {err}");
                        std::process::exit(1);
                    }
                }
            }
        }
    }

    if !found_vendor_iface {
        println!("NOTE: No 0x3837 vendor config interface (0xFF0B) currently connected.");
    }
}
