# Third-Party Notices & Attributions

PulseHID is an independent clean-room open-source project licensed under **GNU GPL v3.0**.

## Protocol Reference Attributions

- **RealTek `0x3837` / `0x5253` Mouse HID Feature Report Specification (`PROTOCOL.md`)**
  - Reference: [`alexfrih/mchose-linux`](https://github.com/alexfrih/mchose-linux)
  - License: MIT License
  - Usage: Factual HID framing & register layout reference (Report IDs `0x11`/`0x12`, bitwise inversion, command opcodes, and hardware timing quirks), independently implemented in TypeScript & Rust and verified empirically on physical `MCHOSE A7 V2 Pro` hardware (`0x3837:0x100A`, firmware `5.42.2.4`).

- **MCHOSE `0x41E4` Hall-Effect Keyboard 64-Byte USB HID Specification (`docs/PROTOCOL.md`)**
  - Reference: [`yukentsii/jet75-configurator`](https://github.com/yukentsii/jet75-configurator)
  - License: MIT License
  - Usage: Factual 64-byte `0x55`/`0xAA` Interrupt OUT/IN packet framing, 56-byte chunk transfer layout, settings block, profile table, and 8-byte per-key Hall-Effect trigger record format (`0.01mm` precision). Firmware updates, bootloaders, factory resets, and raw magnetic calibration writes are intentionally omitted.
