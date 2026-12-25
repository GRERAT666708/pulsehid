<p align="center">
  <img src="./docs/assets/icon.png" width="104" height="104" alt="PulseHID Logo" />
</p>

<h1 align="center">PulseHID</h1>

<p align="center">
  <strong>Open-source, telemetry-free, native-grade macOS & WebHID configurator for gaming mice and Hall-Effect magnetic keyboards.</strong><br />
  Shared TypeScript Protocol Core · Lightweight Tauri v2 Universal macOS App · Zero-Install WebHID Web App
</p>

<p align="center">
  <a href="./README.md">简体中文</a> · <b>English</b>
</p>

<p align="center">
  <a href="https://github.com/GRERAT666708/pulsehid/releases/latest">
    <img src="https://img.shields.io/badge/macOS-12%2B%20Universal%20(Apple%20Silicon%20%2B%20Intel)-000000?style=flat-square&logo=apple&logoColor=white" alt="macOS Universal" />
  </a>
  <a href="https://github.com/GRERAT666708/pulsehid/releases/latest">
    <img src="https://img.shields.io/badge/Apple%20Notarized-Developer%20ID-30D158?style=flat-square&logo=apple&logoColor=white" alt="Apple Notarized" />
  </a>
  <a href="https://grerat666708.github.io/pulsehid/">
    <img src="https://img.shields.io/badge/WebHID-Live%20Web%20App-0A84FF?style=flat-square&logo=googlechrome&logoColor=white" alt="WebHID Live" />
  </a>
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/License-GPL--3.0--only-blue?style=flat-square" alt="GPL-3.0" />
  </a>
  <img src="https://img.shields.io/badge/Privacy-100%25%20Offline%20%C2%B7%20Zero%20Telemetry-10B981?style=flat-square" alt="Zero Telemetry" />
</p>

<p align="center">
  <a href="https://github.com/GRERAT666708/pulsehid/releases/latest"><strong>⬇️ Download Notarized macOS Universal DMG</strong></a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="https://grerat666708.github.io/pulsehid/"><strong>🌐 Launch WebHID Web App (No Install)</strong></a>
</p>

---

> **Disclaimer & Legal Notice**: PulseHID is an independent community open-source project licensed under **GNU GPL v3.0**, with no affiliation, endorsement, or sponsorship from MCHOSE or any hardware vendor (see [DISCLAIMER.md](./DISCLAIMER.md)). For hardware safety and clean-room compliance, PulseHID **permanently omits firmware flashing (OTA/DFU/Bootloader) and raw factory magnetic calibration writes**.

---

## ✨ Visual Tour (Native macOS Light & Dark Themes)

Designed around **Apple macOS Neutral HIG** aesthetics—automatically following macOS Light/Dark appearance with synced native window chrome, auto-pairing the **Anodized Silver** keycap theme in Light Mode and **Oblivion Graphite** in Dark Mode.

<table>
  <tr>
    <td width="50%">
      <img src="./docs/screenshots/keyboard-dark.png" alt="PulseHID Dark Mode Hall-Effect Trigger" />
      <p align="center"><sub><b>Dark Mode · 68-Key Hall-Effect Board & Precision Switch Cutaway</b><br />Drag-marquee multi-select, live 0xA0 analog travel tracking & draggable actuation ruler</sub></p>
    </td>
    <td width="50%">
      <img src="./docs/screenshots/keyboard-light.png" alt="PulseHID Light Mode Anodized Silver Board" />
      <p align="center"><sub><b>Light Mode · Auto-Paired Anodized Silver Theme</b><br />Crisp Apple fog-white surfaces & light anodized aluminum switch cutaway</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="./docs/screenshots/mouse-dpi-dark.png" alt="PulseHID Dark Mode Mouse DPI & Performance" />
      <p align="center"><sub><b>Dark Mode · Multi-Stage Mouse DPI & 8KHz Polling</b><br />1–6 stages, independent X/Y axes, LOD, debounce & sensor tuning</sub></p>
    </td>
    <td width="50%">
      <img src="./docs/screenshots/mouse-buttons-light.png" alt="PulseHID Light Mode Interactive 6-Button Mouse SVG" />
      <p align="center"><sub><b>Light Mode · Interactive 6-Button Mouse Visualizer</b><br />One-click macOS side-button remapping with left-click anti-lockout guard</sub></p>
    </td>
  </tr>
</table>

---

## 🏆 Why PulseHID?

| Feature | Typical Vendor Software | **PulseHID** |
| :--- | :--- | :--- |
| **Native macOS Support** | Windows-only or heavy browser wrapper | **Native Tauri v2 Universal binary** (Apple Silicon + Intel, ~9 MB DMG) |
| **Signing & Notarization** | Unsigned warnings or Gatekeeper bypasses | **Apple Developer ID signed, notarized (`notarytool`), and stapled** |
| **macOS Permissions** | Often demands Accessibility / Input Monitoring | **Zero high-risk permissions** — talks directly to vendor HID config interfaces |
| **Privacy & Telemetry** | Cloud accounts, analytics, remote web scripts | **100% offline & local** — zero accounts, zero telemetry |
| **Menu Bar Integration** | No native macOS wireless mouse battery readout | **Adaptive monochrome template tray icon + live battery**, sleep-frame caching, 20%/10% low-battery alerts & Launch-at-Login |
| **Live Analog Hall-Effect UI** | Web-only or jumpy binary animations | **Hardware `0xA0` real-time analog travel** with `0.35mm / 30ms` anti-vibration gate, taut linear damping & 650ms peak-hold marker |
| **Clean-Room Safety** | Closed source | **100% clean-room GPL-3.0**, strict range guards, 1.50mm Safe Typing Rescue, zero OTA/DFU or calibration writes |

---

## 🔌 Verified Hardware Compatibility

| Category | Model | VID:PID | Config Interface | Verified Firmware | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 2.4G / Wired Mouse | **MCHOSE A7 V2 Pro** (RealTek) | `0x3837:0x100A` (2.4G)<br />`0x3837:0x4018` (Wired) | Interface 2<br />`UsagePage 0xFF01 / Usage 0x0001` | `5.42.2.4` | ✅ Verified full R/W + Menu Bar battery |
| 68-Key Magnetic Keyboard | **MCHOSE Ace 68 Air-III** | `0x41E4:0x2132` | Interface 1<br />`UsagePage 0x0001 / Usage 0x0000` | `0x0116` (`GL8KH-PRO`) | ✅ Verified full R/W + `0xA0` live travel |

---

## 📦 Installation

### macOS Desktop App (Recommended)
1. Download **`PulseHID_0.1.0_universal.dmg`** from [GitHub Releases](https://github.com/GRERAT666708/pulsehid/releases/latest) (macOS 12+, Apple Silicon & Intel).
2. Drag **PulseHID.app** into Applications and launch directly—no Gatekeeper warnings.

### Homebrew Cask
```bash
brew install --cask ./Casks/pulsehid.rb
```

### Zero-Install WebHID Web App
Open **[https://grerat666708.github.io/pulsehid/](https://grerat666708.github.io/pulsehid/)** in Chrome, Edge, or Arc (includes a built-in Virtual Demo mode to explore without hardware).

---

## 🧑‍💻 Development & Local Notarized Release

Requires **Node.js 22+**, **pnpm 10+**, **Rust (stable)**, and **Xcode Command Line Tools**.

```bash
pnpm install
pnpm typecheck && pnpm test
pnpm dev:web       # WebHID dev server
pnpm dev:desktop   # Tauri v2 macOS dev app
pnpm release:macos # Universal DMG + Developer ID sign + notarytool + stapler + Gatekeeper check
```

---

## 📄 License & Attributions

- **License**: [GNU General Public License v3.0 (GPL-3.0-only)](./LICENSE)
- **Disclaimer**: [DISCLAIMER.md](./DISCLAIMER.md)
- **Contributing**: [CONTRIBUTING.md](./CONTRIBUTING.md)
- **Third-Party Protocol Attributions**: [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)
