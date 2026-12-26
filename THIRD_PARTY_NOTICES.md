# Third-Party Notices & Attributions

PulseHID is an independent open-source project licensed under **GNU AGPL v3.0 or later (`AGPL-3.0-or-later`)**.

## Multi-Brand Protocol Packages (Direct Dependencies)

- **OpenMouse Gaming Mouse Protocol Library (`@openmouse/protocol`)**
  - Upstream: [`OpenMouse-Project/mouse-protocol`](https://github.com/OpenMouse-Project/mouse-protocol)
  - License: GNU Affero General Public License v3.0 or later (`AGPL-3.0-or-later`)
  - Usage: Imported unmodified as an npm dependency to power multi-brand gaming mouse protocol codecs and drivers (100+ mice across Logitech, Razer, ATK, VXE, Pulsar, Lamzu, MCHOSE, Keychron, Rapoo, Darmoshark, etc.) through PulseHID's WebHID↔IOKit shim layer and safety read-only guard.

- **OpenMouse Analog Keyboard Protocol Library (`@openmouse/keyboard-protocol`)**
  - Upstream: [`OpenMouse-Project/keyboard-protocol`](https://github.com/OpenMouse-Project/keyboard-protocol)
  - License: GNU Affero General Public License v3.0 or later (`AGPL-3.0-or-later`)
  - Usage: Imported unmodified as an npm dependency to power multi-brand gaming & Hall-Effect keyboard discovery and safe configuration (Wooting, ATK, Keychron, AULA, Attack Shark, Wuque Studio, Redragon, VIA, etc.).

## Native Clean-Room Protocol Reference Attributions

- **RealTek `0x3837` / `0x5253` Mouse HID Feature Report Specification (`PROTOCOL.md`)**
  - Reference: [`alexfrih/mchose-linux`](https://github.com/alexfrih/mchose-linux)
  - License: MIT License
  - Usage: Factual HID framing & register layout reference (Report IDs `0x11`/`0x12`, bitwise inversion, command opcodes, and hardware timing quirks), independently implemented in TypeScript & Rust and verified empirically on physical `MCHOSE A7 V2 Pro` hardware (`0x3837:0x100A`, firmware `5.42.2.4`).

- **MCHOSE `0x41E4` Hall-Effect Keyboard 64-Byte USB HID Specification (`docs/PROTOCOL.md`)**
  - Reference: [`yukentsii/jet75-configurator`](https://github.com/yukentsii/jet75-configurator)
  - License: MIT License
  - Usage: Factual 64-byte `0x55`/`0xAA` Interrupt OUT/IN packet framing, 56-byte chunk transfer layout, settings block, profile table, and 8-byte per-key Hall-Effect trigger record format (`0.01mm` precision). Firmware updates, bootloaders, factory resets, and raw magnetic calibration writes are intentionally omitted.

- **MCHOSE `glw` Extended Hall-Effect Protocol & Device Catalog (`open-he-mchose`)**
  - Reference: [`open-he-mchose/driver`](https://github.com/open-he-mchose/driver) (MIT License for `core/` / `hid/` / `cli/`) & [`open-he-mchose/docs`](https://github.com/open-he-mchose/docs) (CC BY-SA 4.0)
  - Usage: Factual reference for the 30-model MCHOSE `glw` Hall-Effect keyboard VID/PID catalog (`0x41E4` & `0x3837`), `FuncConfig` side light-box bytes (`24–31`), trigger record `priority`/`keyMode` bitfields, hardware advanced key tables (`DKS 0xA2/0xA3`, `MT/RS/SOCD/LT 0xA4/0xA5`, `Toggle 0xA6/0xA7`), 16-slot shared onboard macro memory (`0x0C/0x0D`), and persistent/volatile per-key RGB commands (`0x0A/0x0B` & `0xDD`). Independently implemented in clean-room TypeScript with strict safety guards (no OTA/DFU, no factory reset, no magnetic calibration writes).
