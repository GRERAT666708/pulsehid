<p align="center">
  <img src="./docs/assets/icon.png" width="104" height="104" alt="PulseHID Logo" />
</p>

<h1 align="center">PulseHID</h1>

<p align="center">
  <strong>Open-source, telemetry-free, macOS-first peripheral hub for 100+ gaming mice and Hall-Effect magnetic keyboards.</strong><br />
  Native Verified Drivers (MCHOSE V2 / V3 8K &amp; 30 glw HE Boards) + OpenMouse Multi-Brand Bridge · Signed &amp; Notarized Universal macOS App · Zero-Install WebHID · Full EN / 中文 i18n
</p>

<p align="center">
  <b>English</b> · <a href="./README_ZH.md">简体中文</a>
</p>

<p align="center">
  <a href="https://github.com/GRERAT666708/pulsehid/releases/latest">
    <img src="https://img.shields.io/badge/macOS-12%2B%20Universal%20(Apple%20Silicon%20%2B%20Intel)-000000?style=flat-square&logo=apple&logoColor=white" alt="macOS Universal" />
  </a>
  <a href="https://github.com/GRERAT666708/pulsehid/releases/latest">
    <img src="https://img.shields.io/badge/Apple%20Notarized-Developer%20ID-30D158?style=flat-square&logo=apple&logoColor=white" alt="Apple Notarized" />
  </a>
  <a href="https://grerat666708.github.io/pulsehid/?lang=en">
    <img src="https://img.shields.io/badge/WebHID-Live%20Web%20App-0A84FF?style=flat-square&logo=googlechrome&logoColor=white" alt="WebHID Live" />
  </a>
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/License-AGPL--3.0--or--later-blue?style=flat-square" alt="AGPL-3.0-or-later" />
  </a>
  <img src="https://img.shields.io/badge/Privacy-100%25%20Offline%20%C2%B7%20Zero%20Telemetry-10B981?style=flat-square" alt="Zero Telemetry" />
</p>

<p align="center">
  <a href="https://github.com/GRERAT666708/pulsehid/releases/latest"><strong>⬇️ Download Notarized macOS Universal DMG</strong></a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="https://grerat666708.github.io/pulsehid/?lang=en"><strong>🌐 Launch WebHID Web App (No Install)</strong></a>
</p>

---

> **Disclaimer & Safety Policy**: PulseHID is an independent community open-source project licensed under **GNU AGPL-3.0-or-later** (multi-brand bridge powered by [`@openmouse/protocol`](https://github.com/OpenMouse-Project/mouse-protocol) and [`@openmouse/keyboard-protocol`](https://github.com/OpenMouse-Project/keyboard-protocol)), with no affiliation, endorsement, or sponsorship from MCHOSE or any hardware vendor (see [DISCLAIMER.md](./DISCLAIMER.md) and [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)). For hardware safety, PulseHID **permanently omits firmware flashing (OTA/DFU/Bootloader), factory resets, and unguarded raw magnetic calibration writes**.

---

## ✨ Visual Tour (Native macOS Light & Dark Themes)

Designed around **Apple macOS Neutral HIG** aesthetics—automatically following macOS Light/Dark appearance and system language (**English & Simplified Chinese** across the app, interactive SVGs, menu bar, and notifications), auto-pairing **Anodized Silver** keycaps in Light Mode and **Oblivion Graphite** in Dark Mode.

<table>
  <tr>
    <td width="50%">
      <img src="./docs/screenshots/en/keyboard-dark.png" alt="PulseHID Dark Mode Hall-Effect Actuation & RT" />
      <p align="center"><sub><b>Dark Mode · Hall-Effect Actuation, Continuous RT &amp; Switch Cutaway</b><br />6 parametric layouts, hardware 0xA0 live analog travel &amp; draggable actuation ruler</sub></p>
    </td>
    <td width="50%">
      <img src="./docs/screenshots/en/keyboard-light.png" alt="PulseHID Light Mode Anodized Silver Theme" />
      <p align="center"><sub><b>Light Mode · Auto-Paired Anodized Silver Theme</b><br />Native macOS fog-white surfaces &amp; light anodized switch cutaway</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="./docs/screenshots/en/keyboard-advanced-dark.png" alt="PulseHID Hardware SOCD, DKS & Mod-Tap" />
      <p align="center"><sub><b>Dark Mode · Hardware Advanced Keys (SOCD / RS / LT / Mod-Tap / Toggle / DKS)</b><br />32-slot automatic allocator persisted directly to onboard keyboard Flash</sub></p>
    </td>
    <td width="50%">
      <img src="./docs/screenshots/en/keyboard-perkey-rgb-dark.png" alt="PulseHID Per-Key RGB Painter & Side Light-Box" />
      <p align="center"><sub><b>Dark Mode · Per-Key RGB Painter &amp; Side Light-Box</b><br />Zero-wear 0xDD live RAM preview, esports zone presets &amp; independent side lighting</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="./docs/screenshots/en/mouse-dpi-dark.png" alt="PulseHID Dark Mode Mouse DPI & 8KHz Performance" />
      <p align="center"><sub><b>Dark Mode · Multi-Stage DPI, 8KHz Polling &amp; Custom Shortcuts</b><br />Up to 42K/50K DPI, Glass Mode, Angle Tuning, 6-button map &amp; custom shortcut recorder</sub></p>
    </td>
    <td width="50%">
      <img src="./docs/screenshots/en/macos-autoscene-light.png" alt="PulseHID Light Mode macOS Auto-Scene & Pointer Control" />
      <p align="center"><sub><b>Light Mode · macOS App Auto-Scenes &amp; Pointer Ergonomics</b><br />Zero-permission NSWorkspace watcher for CrossOver / Whisky / Steam / VS Code</sub></p>
    </td>
  </tr>
</table>

---

## 🏆 Why macOS Users Choose PulseHID

| Feature | Typical Vendor Software / Generic Tools | **PulseHID** |
| :--- | :--- | :--- |
| **Apple Signing & Notarization** | Windows-only or unsigned ad-hoc macOS builds | **Apple Developer ID signed, notarized (`notarytool`), stapled Universal binary (Apple Silicon + Intel)** |
| **Native + Multi-Brand Coverage** | One heavy Electron app per vendor | **Priority-1 native MCHOSE V2/V3 &amp; 30 glw HE drivers + `@openmouse/*` bridge for 100+ mice &amp; 16 keyboard brands** |
| **Zero-Permission macOS Pointer Fix** | Requires paid apps or invasive Accessibility prompts | **Instant 1:1 linear mouse curve via IOKit (zero permissions, Trackpad untouched)** + optional discrete mouse wheel reversal |
| **App Auto-Scene Switching** | Heavy background daemons | **Native `NSWorkspace` watcher (zero permissions, 300ms Cmd+Tab debounce)** — switches mouse DPI, keyboard profile &amp; pointer acceleration per app |
| **Dynamic macOS Menu Bar** | Static icon or missing battery | **Live battery + link status**, custom joint scenes, real DPI stage values with checkmarks, and quick pointer/wheel toggles |
| **Hot-Plug & Multi-Mouse** | Manual restarts when swapping dongles/cables | **Zero-write 2.5s IOKit topology watcher** (never wakes sleeping mice) + automatic switcher when 2+ mice are connected |
| **Safety & Privacy** | Cloud accounts, telemetry &amp; risky OTA buttons | **100% offline, AGPL-3.0 open-source**, 3-tier verification badges, Safe Read-Only default on unverified models &amp; **zero OTA/DFU flashing** |

---

## 🛠️ Core Capabilities

### 🖱️ Gaming Mice (MCHOSE V2 / V3 8K Native + 100+ Bridged Models)
- **Native Priority-1 MCHOSE V3 Generation (14 models + 3 receivers)**: Physically verified on **MCHOSE A7 V3 Pro** (`0x3837:0x1018` 8K dongle &amp; `0x4031` wired, fw `V17`) with full support for **200–42,000 / 50,000 DPI** (including independent X/Y axes), **0.7 / 1 / 2 mm LOD**, **Power Modes** (Standard / eSports / Ultra OC), **Glass Mousepad Mode**, **±30° Sensor Angle Tuning**, **3 onboard profiles**, and **zero-loss RMW** preserving all unknown firmware bytes.
- **Native Priority-1 MCHOSE V2 Generation**: Physically verified on **MCHOSE A7 V2 Pro** (`0x3837:0x100A`, fw `5.42.2.4`) with 1–6 DPI stages, 8000 Hz polling, LOD, debounce, Motion Sync, Angle Snapping, Ripple Control, sleep timer, and menu-bar battery tracking.
- **6-Button Visual Remapper + Custom Shortcut Recorder**: Interactive 6-button top-down SVG with grouped macOS presets (`⌃↑` Mission Control, `⌃↓` App Exposé, `⌃←/→` Spaces, `⌘C/V/W`, `⌘⇧4`) plus a live **Custom Shortcut Recorder** (captures arbitrary modifier + key combos safely for both V2 `0x05` and V3 `0x13` mice) and left-click anti-lockout protection.
- **100+ Multi-Brand Mice via `@openmouse/protocol`**: Logitech G, Razer, ATK / VXE / VGN, Pulsar, Lamzu / Scyrox, Keychron, Endgame Gear, Finalmouse, WLMouse, Rapoo, AJAZZ, SteelSeries, Corsair, Glorious, ASUS ROG, Ninjutso, Zaopin, Incott, and 50+ brands.

### ⌨️ Hall-Effect Magnetic Keyboards (30 Native MCHOSE `glw` Models + 16 Brands)
- **30 Native MCHOSE `glw` Keyboards &amp; 6 Parametric Layouts**: Ace 60 / Ace 68 / Ace 75 / Jet 75 / Mix 87 / G75 / G87 / GT 75 / K87S / K99 V3 / ZERO 75X (`60% ANSI/ISO`, `68%`, `75%`, `87% TKL`, `99%`), reconciled automatically via `cmd 0x07` factory keymap.
- **Live Hardware Analog Travel Cutaway (`0xA0`)**: True 1:1 finger depth tracking with `0.35mm / 30ms` anti-vibration gate, taut linear spring animation, 650ms peak-hold ghost line, draggable actuation ruler, and automatic resume when reopening the window from the menu bar.
- **True Onboard Hardware Advanced Keys**: **SOCD (Snap Tap `0x94`)**, **Rapid Strike (`0x93`)**, **LT Counter-Strafe (`0x95`)**, **Mod-Tap (`0x92`)**, **Toggle (`0x91`)**, **4-Point DKS (`0x90`)**, **Continuous Rapid Trigger (`mode=2`)**, and **16 shared onboard macros (`0x0C/0x0D`)**.
- **Per-Key RGB Painter + Zero-Wear `0xDD` Live RAM Preview + Side Light-Box**: Brush-paint individual keys with esports zone presets, preview live in volatile RAM without Flash wear, and control independent side light-boxes (`bytes 24–31`).

### 🍎 Native macOS Ergonomics, Auto-Scenes &amp; Dynamic Menu Bar
- **Zero-Permission Linear Pointer Curve**: Eliminates macOS mouse acceleration via `IOKit` (`HIDMouseAcceleration` + `com.apple.mouse.linear`) without ever touching the MacBook Trackpad.
- **Independent Physical Mouse Wheel Reversal**: Optional on-demand Accessibility `CGEventTap` checking `kCGScrollWheelEventIsContinuous == 0`—reverses discrete mouse wheels (with 1×–5× multiplier) while preserving Trackpad Natural Scrolling.
- **Foreground App Auto-Scenes**: Native `NSWorkspace` watcher with built-in presets for **CrossOver, Whisky, Steam, GeForce NOW, Xcode, VS Code, and Figma**—auto-switching mouse DPI, keyboard profile, and linear aim per app.
- **Dynamic Menu Bar Companion**: Real-time battery &amp; link status, custom joint scenes, live DPI stage values with checkmarks, quick pointer/wheel toggles, low-battery alerts (20% / 10%), and full bidirectional sync with the main window.

---

## 🔌 Compatibility &amp; Verification Tiers

| Tier | Covered Hardware | Transport | Safety Policy |
| :--- | :--- | :--- | :--- |
| 🟢 **Tier 1 · Verified Hardware** | **MCHOSE A7 V3 Pro** (`0x3837:0x1018` / `0x4031`, fw `V17`)<br />**MCHOSE A7 V2 Pro** (`0x3837:0x100A`, fw `5.42.2.4`)<br />**MCHOSE Ace 68 Air-III** (`0x41E4:0x2132`, fw `0x0116`) | Priority-1 native drivers (IOKit + WebHID) | Writable out of the box with range guards, unknown-byte RMW preservation &amp; 1.50mm Safe Reset |
| 🟡 **Tier 2 · Protocol Family** | 13 additional MCHOSE V3 mice, 29 additional MCHOSE `glw` HE keyboards, and verified `@openmouse/*` protocol families | Native family drivers / USB HID 1.11 Descriptor Parser + WebHID↔IOKit Shim | Defaults to Safe Read-Only; optional auto JSON backup snapshot before unlocking |
| 🔵 **Tier 3 · Experimental** | 100+ gaming mice &amp; 16 keyboard brands (Wooting, ATK, Keychron HE, AULA, QMK/VIA, etc.) | USB HID 1.11 Descriptor Parser + WebHID↔IOKit Shim | Defaults to Safe Read-Only; use **Report My Device** to submit sanitized descriptors |

---

## 📦 Installation

### macOS Desktop App (Recommended)
1. Download the notarized Universal `.dmg` from [GitHub Releases](https://github.com/GRERAT666708/pulsehid/releases/latest) (macOS 12+, Apple Silicon &amp; Intel).
2. Drag **PulseHID.app** into Applications and launch directly—zero Gatekeeper warnings.

### Homebrew Cask
```bash
brew install --cask ./Casks/pulsehid.rb
```

### Zero-Install WebHID Web App
Open **[https://grerat666708.github.io/pulsehid/](https://grerat666708.github.io/pulsehid/)** in Chrome, Edge, or Arc (includes a built-in **Virtual Demo** mode so you can explore every panel without hardware connected).

---

## 🧑‍💻 Development &amp; Local Notarized Release

Requires **Node.js 22+**, **pnpm 10+**, **Rust (stable)**, and **Xcode Command Line Tools**.

```bash
pnpm install
pnpm typecheck && pnpm test
pnpm dev:web       # WebHID dev server (http://localhost:5173)
pnpm dev:desktop   # Tauri v2 macOS dev app
pnpm release:macos # Universal DMG + Developer ID sign + notarytool + stapler + Gatekeeper check
```

---

## 📄 License &amp; Attributions

- **License**: [GNU Affero General Public License v3.0 or later (AGPL-3.0-or-later)](./LICENSE)
- **Disclaimer**: [DISCLAIMER.md](./DISCLAIMER.md)
- **Contributing**: [CONTRIBUTING.md](./CONTRIBUTING.md)
- **Third-Party Protocol Attributions**: [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)
