<p align="center">
  <img src="./docs/assets/icon.png" width="104" height="104" alt="PulseHID Logo" />
</p>

<h1 align="center">PulseHID</h1>

<p align="center">
  <strong>专为 macOS 与现代浏览器打造的开源、零遥测、原生级多品牌游戏外设与磁轴键盘控制中心</strong><br />
  迈从 V2/V3 8K 鼠标 &amp; 30 款磁轴原生驱动 + 100+ 多品牌桥接 · 苹果公证 Tauri v2 Universal 客户端 · 零安装 WebHID · 全栈中英双语
</p>

<p align="center">
  <a href="./README.md">English</a> · <b>简体中文</b>
</p>

<p align="center">
  <a href="https://github.com/GRERAT666708/pulsehid/releases/latest">
    <img src="https://img.shields.io/badge/macOS-12%2B%20Universal%20(M%20%2B%20Intel)-000000?style=flat-square&logo=apple&logoColor=white" alt="macOS Universal" />
  </a>
  <a href="https://github.com/GRERAT666708/pulsehid/releases/latest">
    <img src="https://img.shields.io/badge/Apple%20Notarized-Developer%20ID-30D158?style=flat-square&logo=apple&logoColor=white" alt="Apple Notarized" />
  </a>
  <a href="https://grerat666708.github.io/pulsehid/?lang=zh">
    <img src="https://img.shields.io/badge/WebHID-Live%20Web%20App-0A84FF?style=flat-square&logo=googlechrome&logoColor=white" alt="WebHID Live" />
  </a>
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/License-AGPL--3.0--or--later-blue?style=flat-square" alt="AGPL-3.0-or-later" />
  </a>
  <img src="https://img.shields.io/badge/Privacy-100%25%20Offline%20%C2%B7%20Zero%20Telemetry-10B981?style=flat-square" alt="Zero Telemetry" />
</p>

<p align="center">
  <a href="https://github.com/GRERAT666708/pulsehid/releases/latest"><strong>⬇️ 下载 macOS Universal DMG（已通过苹果官方公证）</strong></a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="https://grerat666708.github.io/pulsehid/?lang=zh"><strong>🌐 直接打开 WebHID 网页版（免安装）</strong></a>
</p>

---

> **合规与免责声明**：PulseHID 是由社区独立维护的 **GNU AGPL-3.0-or-later** 开源项目（多品牌协议桥接由 [`@openmouse/protocol`](https://github.com/OpenMouse-Project/mouse-protocol) 与 [`@openmouse/keyboard-protocol`](https://github.com/OpenMouse-Project/keyboard-protocol) 驱动），与迈从（MCHOSE）及兼容列表中的任何硬件厂商无官方隶属、合作或背书关系（详见 [DISCLAIMER.md](./DISCLAIMER.md) 与 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)）。出于硬件安全与版权合规原则，本项目**永久不提供固件刷写（OTA / DFU / Bootloader）、出厂重置与未经保护的底层出厂磁力校准写入功能**。

---

## ✨ 界面实景预览（原生 macOS 深浅双主题 · 全栈中英双语）

完整遵循 **Apple macOS Neutral HIG** 视觉语言，自动跟随系统浅色/深色外观与系统语言（支持一键 `跟随系统 / 中文 / EN` 实时切换，同步更新窗口与 macOS 顶部菜单栏）；浅色模式自动搭配 **阳极银白铝** 键帽主题，深色模式自动搭配 **石墨灰（Oblivion）** 键帽主题。

<table>
  <tr>
    <td width="50%">
      <img src="./docs/screenshots/keyboard-dark.png" alt="PulseHID Dark Mode Hall-Effect Trigger" />
      <p align="center"><sub><b>深色模式 · 磁轴行程、Continuous RT &amp; 精密磁轴剖面</b><br />支持 6 套参数化配列、硬件 0xA0 实时行程追踪与可拖动标尺</sub></p>
    </td>
    <td width="50%">
      <img src="./docs/screenshots/keyboard-light.png" alt="PulseHID Light Mode Anodized Silver Board" />
      <p align="center"><sub><b>浅色模式 · 自动联动阳极银白铝主题</b><br />原生苹果柔雾白层次 + 浅色阳极铝磁轴剖面材质</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="./docs/screenshots/keyboard-advanced-dark.png" alt="PulseHID Hardware SOCD, DKS & Mod-Tap" />
      <p align="center"><sub><b>深色模式 · 真硬件高级磁轴（SOCD / RS / LT / Mod-Tap / Toggle / DKS）</b><br />32 共享槽位自动分配，直接写入键盘板载 Flash 拔插生效</sub></p>
    </td>
    <td width="50%">
      <img src="./docs/screenshots/keyboard-perkey-rgb-dark.png" alt="PulseHID Per-Key RGB Painter & Side Light-Box" />
      <p align="center"><sub><b>深色模式 · 单键自定义 RGB 涂色画板 &amp; 侧边灯箱控制</b><br />支持 0xDD 零磨损 RAM 实时预览、FPS/MOBA 分区预设与侧灯盒</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="./docs/screenshots/mouse-dpi-dark.png" alt="PulseHID Dark Mode Mouse DPI & Performance" />
      <p align="center"><sub><b>深色模式 · 鼠标多档位 DPI、8KHz 回报率与自定义快捷键</b><br />支持 42K/50K DPI、玻璃垫模式、角度微调、6 键视图与组合键录制</sub></p>
    </td>
    <td width="50%">
      <img src="./docs/screenshots/macos-autoscene-light.png" alt="PulseHID Light Mode macOS Auto-Scene & Pointer Acceleration" />
      <p align="center"><sub><b>浅色模式 · macOS App 自动场景联动 &amp; 指针加速度接管</b><br />零权限 NSWorkspace 监控，切入游戏自动切档并切换线性无加速手感</sub></p>
    </td>
  </tr>
</table>

---

## 🛠️ 核心功能亮点

- **🖱️ 迈从 V3（含 A7 V3 Pro 实机认证）与 V2 原生鼠标驱动 + 100+ 多品牌桥接**：
  - 实机验证 **MCHOSE A7 V3 Pro**（`0x3837:0x1018` 8K 接收器 / `0x4031` 有线，固件 `V17`）与 **A7 V2 Pro**（`0x3837:0x100A`），覆盖 14 款 V3 鼠标（200–42000/50000 DPI、独立 X/Y 轴、0.7/1/2mm LOD、玻璃鼠标垫模式、标准/电竞/Ultra 超频档位、±30° 角度微调、Profile 1–3 与完整未知字节无损保留）；
  - 6 键交互视图 + macOS 高频预设 + **自定义组合键录制器**（V2 `0x05` &amp; V3 `0x13` 原生通吃，防左键锁死保护）；
  - 零写入 2.5s 热插拔拓扑监听（绝不唤醒休眠鼠标）+ 多只鼠标/键盘共存顶部快速切换条。
- **⌨️ 30 款迈从 `glw` 磁轴旗舰工作台 + 16 品牌桥接**：
  - 原生支持 60% / 60% ISO / 68% / 75% / 87% TKL / 99% 六套配列，自动通过 `cmd 0x07` 对齐真实 PCB 矩阵；
  - 硬件 `0xA0` 实时 1:1 跟手磁轴剖面动画（含窗口重显自动恢复、抗震门限、线性阻尼与 650ms 峰值残影）；
  - 真硬件 **SOCD / RS / LT / Mod-Tap / Toggle / DKS**、连续快速触发、**16 槽板载宏**、**单键自定义 RGB（`0xDD` 零损耗 RAM 预览）** 与侧边灯箱控制。
- **🍎 macOS 原生体验与动态菜单栏**：
  - 免权限 `IOKit` 禁用指针加速度（1:1 线性，不影响触控板）+ 按需授权独立鼠标滚轮反转（保触控板自然滚动，1×–5× 倍率）；
  - 零权限 `NSWorkspace` 前台 App 自动场景联动（CrossOver / Whisky / Steam / GeForce NOW / Xcode / VS Code / Figma）；
  - 动态同步菜单栏（实时电量与链路状态、自定义联合场景、真实 DPI 数值勾选、指针加速/滚轮反转快捷开关、严格遵守只读锁并反向刷新主窗口）；
  - 全栈中英双语（前端全部面板、交互 SVG、24 种灯效/键位预设、Rust 菜单栏与低电量系统通知无缝联动）。

---

## 📦 安装与快速上手

### 方式一：下载已公证 macOS Universal DMG（推荐）
1. 前往 [Releases 页面](https://github.com/GRERAT666708/pulsehid/releases/latest) 下载最新 Universal `.dmg`（支持 Apple Silicon M1–M4 与 Intel Mac，macOS 12+）。
2. 双击打开 DMG，将 **PulseHID** 拖入「应用程序」直接启动即可（已通过 Apple Developer ID 签名与公证，无 Gatekeeper 拦截）。

### 方式二：Homebrew Cask
```bash
brew install --cask ./Casks/pulsehid.rb
```

### 方式三：WebHID 在线免安装网页版
直接使用 Chrome / Edge / Arc 访问 **[https://grerat666708.github.io/pulsehid/?lang=zh](https://grerat666708.github.io/pulsehid/?lang=zh)**，内置「虚拟演示」模式可直接体验全部功能。

---

## 🧑‍💻 本地开发与签名公证构建

```bash
pnpm install
pnpm typecheck && pnpm test
pnpm dev:web       # WebHID 网页版开发服务器
pnpm dev:desktop   # Tauri v2 macOS 桌面客户端开发模式
pnpm release:macos # Universal DMG + Developer ID 签名 + notarytool 公证 + Gatekeeper 验收
```

---

## 📄 开源许可与致谢

- **开源协议**：[GNU Affero General Public License v3.0 or later (AGPL-3.0-or-later)](./LICENSE)
- **免责声明**：[DISCLAIMER.md](./DISCLAIMER.md)
- **贡献规范**：[CONTRIBUTING.md](./CONTRIBUTING.md)
- **第三方开源协议与致谢**：[THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)
