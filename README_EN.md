<p align="center">
  <img src="./docs/assets/icon.png" width="104" height="104" alt="PulseHID Logo" />
</p>

<h1 align="center">PulseHID</h1>

<p align="center">
  <strong>Open-source, telemetry-free, macOS-first peripheral hub for 100+ gaming mice and Hall-Effect magnetic keyboards.</strong><br />
  Native Verified Drivers + Multi-Brand OpenMouse Protocol Bridge · Signed & Notarized Universal macOS App · Zero-Install WebHID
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
    <img src="https://img.shields.io/badge/License-AGPL--3.0--or--later-blue?style=flat-square" alt="AGPL-3.0-or-later" />
  </a>
  <img src="https://img.shields.io/badge/Privacy-100%25%20Offline%20%C2%B7%20Zero%20Telemetry-10B981?style=flat-square" alt="Zero Telemetry" />
</p>

<p align="center">
  <a href="https://github.com/GRERAT666708/pulsehid/releases/latest"><strong>⬇️ Download Notarized macOS Universal DMG</strong></a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="https://grerat666708.github.io/pulsehid/"><strong>🌐 Launch WebHID Web App (No Install)</strong></a>
</p>

---

> **Disclaimer & Legal Notice**: PulseHID is an independent community open-source project licensed under **GNU AGPL-3.0-or-later** (multi-brand protocol bridge powered by [`@openmouse/protocol`](https://github.com/OpenMouse-Project/mouse-protocol) and [`@openmouse/keyboard-protocol`](https://github.com/OpenMouse-Project/keyboard-protocol)), with no affiliation, endorsement, or sponsorship from MCHOSE or any hardware vendor (see [DISCLAIMER.md](./DISCLAIMER.md) and [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)). For hardware safety, PulseHID **permanently omits firmware flashing (OTA/DFU/Bootloader) and unguarded factory magnetic calibration writes**.

---

## ✨ Visual Tour (Native macOS Light & Dark Themes)

Designed around **Apple macOS Neutral HIG** aesthetics—automatically following macOS Light/Dark appearance with synced native window chrome, auto-pairing the **Anodized Silver** keycap theme in Light Mode and **Oblivion Graphite** in Dark Mode.

<table>
  <tr>
    <td width="50%">
      <img src="./docs/screenshots/keyboard-dark.png" alt="PulseHID Dark Mode Hall-Effect Trigger" />
      <p align="center"><sub><b>Dark Mode · Hall-Effect Trigger, Continuous RT & Switch Cutaway</b><br />6 parametric layouts, live 0xA0 analog travel tracking & draggable actuation ruler</sub></p>
    </td>
    <td width="50%">
      <img src="./docs/screenshots/keyboard-light.png" alt="PulseHID Light Mode Anodized Silver Board" />
      <p align="center"><sub><b>Light Mode · Auto-Paired Anodized Silver Theme</b><br />Crisp Apple fog-white surfaces & light anodized aluminum switch cutaway</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="./docs/screenshots/keyboard-advanced-dark.png" alt="PulseHID Hardware SOCD, DKS & Mod-Tap" />
      <p align="center"><sub><b>Dark Mode · Hardware Advanced Keys (SOCD / RS / LT / Mod-Tap / Toggle / DKS)</b><br />32-slot automatic allocator persisted directly to onboard keyboard flash</sub></p>
    </td>
    <td width="50%">
      <img src="./docs/screenshots/keyboard-perkey-rgb-dark.png" alt="PulseHID Per-Key RGB Painter & Side Light-Box" />
      <p align="center"><sub><b>Dark Mode · Per-Key RGB Painter & Side Light-Box</b><br />Zero-wear 0xDD live RAM preview, esports zone presets & independent side lighting</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="./docs/screenshots/mouse-dpi-dark.png" alt="PulseHID Dark Mode Mouse DPI & Performance" />
      <p align="center"><sub><b>Dark Mode · Multi-Stage Mouse DPI & 8KHz Polling</b><br />3-tier verification badge, independent X/Y axes, LOD, debounce & sensor tuning</sub></p>
    </td>
    <td width="50%">
      <img src="./docs/screenshots/macos-autoscene-light.png" alt="PulseHID Light Mode macOS Auto-Scene & Pointer Acceleration" />
      <p align="center"><sub><b>Light Mode · macOS App Auto-Scene & Pointer Acceleration Control</b><br />Zero-permission NSWorkspace watcher with per-app linear pointer override</sub></p>
    </td>
  </tr>
</table>

---

## 🏆 Why macOS Users Choose PulseHID

| Feature | Typical Vendor Software / Generic Tools | **PulseHID** |
| :--- | :--- | :--- |
| **Signing & Notarization** | Windows-only or ad-hoc unsigned macOS builds | **Apple Developer ID signed, notarized (`notarytool`), stapled Universal binary (Apple Silicon + Intel)** |
| **Multi-Brand Coverage** | One bloated app per brand | **Tier-1 native MCHOSE drivers + `@openmouse/*` bridge for 100+ gaming mice & 16 keyboard brands** |
| **macOS Auto-Scene Switching** | Heavy daemons or Accessibility prompts | **Native `NSWorkspace` foreground app watcher (zero TCC prompts)** with 300ms debounce, default fallback scene & read-only guard |
| **Safety & Crowdsourcing** | Blind writes on unverified models | **3-Tier Verification Badges**, safe read-only default + auto JSON snapshot before unlocking, plus one-click sanitized **Report My Device** |
| **Privacy & Telemetry** | Cloud accounts & analytics | **100% offline & local** — zero accounts, zero telemetry |
| **Live Analog Hall-Effect UI** | Web-only or jumpy binary animations | **Hardware `0xA0` real-time analog travel** with `0.35mm / 30ms` anti-vibration gate, taut linear damping & 650ms peak-hold marker |

---

## 🔌 Compatibility Tiers

| Tier | Covered Devices / Brands | Transport | Safety Policy |
| :--- | :--- | :--- | :--- |
| 🟢 **Tier 1 · Hardware Verified** | **MCHOSE A7 V2 Pro** (`0x3837:0x100A`, fw `5.42.2.4`)<br />**MCHOSE Ace 68 Air-III** (`0x41E4:0x2132`, fw `0x0116`) | Priority-1 native PulseHID drivers (IOKit + WebHID) | Writable out of the box with range guards & 1.50mm Safe Typing rescue |
| 🟡 **Tier 2 · Community Verified** | Verified protocol families in `@openmouse/protocol` & `@openmouse/keyboard-protocol` | Built-in USB HID 1.11 Descriptor Parser + WebHID↔IOKit Shim | Defaults to Safe Read-Only; auto JSON snapshot before unlocking writes |
| 🔵 **Tier 3 · Experimental** | 100+ mice (Logitech G, Razer, ATK/VXE, Pulsar, Lamzu, Keychron, Endgame Gear, Finalmouse, WLMouse, Rapoo, etc.) & 16 keyboard brands (Wooting, ATK, Keychron HE, AULA, Attack Shark, Wuque, VIA, etc.) | Built-in USB HID 1.11 Descriptor Parser + WebHID↔IOKit Shim | Defaults to Safe Read-Only; use **Report My Device** to submit sanitized descriptors |

---

## ✨ What's New in `v0.3.0`

- **30 Native MCHOSE `glw` Hall-Effect Keyboards + 6 Parametric Layouts**: Covers Ace 60 / Ace 60 Pro (ANSI & ISO) / Ace 60X / God 60 / Ace 68 series / Ace 75 / Jet 75 / Mix 87 / G75 V2 / G87 V2 / GT 75 / K87S / K99 V3 / ZERO 75X with automatic `cmd 0x07` factory matrix reconciliation (Tier 1 verified on Ace 68 Air-III; Tier 2 safe read-only default on remaining 29 models; explicit notice & report prompt for undocumented `qhw` models G98 V3 / K87 V3).
- **True Hardware Advanced Keys & 16-Slot Onboard Macros**: Native `glw` codecs and UI editors for **SOCD (Snap Tap `0x94`)**, **Rapid Strike (`0x93`)**, **LT Counter-Strafe (`0x95`)**, **Mod-Tap (`0x92`)**, **Toggle (`0x91`)**, **4-Point DKS (`0x90`)**, Continuous Rapid Trigger (`mode=2`), and **16 shared onboard macros (`0x0C/0x0D`)** with live key recording.
- **Per-Key RGB (`0x0A/0x0B`) + Zero-Wear `0xDD` Live RAM Preview + Side Light-Box**: Click/drag keycap painting, esports zone presets, live RAM preview while brushing, and independent side light-box (`bytes 24–31`) tuning.
- **Native macOS Pointer & Scroll Ergonomics**: Zero-permission `IOKit` mouse acceleration disable (1:1 linear without touching Trackpad) + on-demand Accessibility `CGEventTap` discrete mouse wheel reversal (keeping Trackpad natural scrolling intact, 1×–5× line multiplier) + per-App Auto-Scene pointer acceleration overrides.

---

## 🗺️ Roadmap (`v0.4.0`)

- Expand flagship Hall-Effect workbench capabilities (live travel & advanced key editors) to additional bridged keyboard families.
- Community capture & protocol support for MCHOSE `qhw` wireless boards (`G98 V3` / `K87 V3`).

---

## 📦 Installation

### macOS Desktop App (Recommended)
1. Download the notarized Universal `.dmg` from [GitHub Releases](https://github.com/GRERAT666708/pulsehid/releases/latest) (macOS 12+, Apple Silicon & Intel).
2. Drag **PulseHID.app** into Applications and launch directly—no Gatekeeper warnings.

### Homebrew Cask
```bash
brew install --cask ./Casks/pulsehid.rb
```

### Zero-Install WebHID Web App
Open **[https://grerat666708.github.io/pulsehid/](https://grerat666708.github.io/pulsehid/)** in Chrome, Edge, or Arc (includes a built-in Virtual Demo mode).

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

- **License**: [GNU Affero General Public License v3.0 or later (AGPL-3.0-or-later)](./LICENSE)
- **Disclaimer**: [DISCLAIMER.md](./DISCLAIMER.md)
- **Contributing**: [CONTRIBUTING.md](./CONTRIBUTING.md)
- **Third-Party Protocol Attributions**: [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)
