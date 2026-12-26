<p align="center">
  <img src="./docs/assets/icon.png" width="104" height="104" alt="PulseHID Logo" />
</p>

<h1 align="center">PulseHID</h1>

<p align="center">
  <strong>专为 macOS 与现代浏览器打造的开源、零遥测、原生级多品牌游戏外设与磁轴键盘控制中心</strong><br />
  迈从原生真机驱动 + 100+ 多品牌电竞鼠键桥接 · 签名公证 Tauri v2 macOS Universal 客户端 · 零安装 WebHID 网页版
</p>

<p align="center">
  <b>简体中文</b> · <a href="./README_EN.md">English</a>
</p>

<p align="center">
  <a href="https://github.com/GRERAT666708/pulsehid/releases/latest">
    <img src="https://img.shields.io/badge/macOS-12%2B%20Universal%20(M%20%2B%20Intel)-000000?style=flat-square&logo=apple&logoColor=white" alt="macOS Universal" />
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
  <a href="https://github.com/GRERAT666708/pulsehid/releases/latest"><strong>⬇️ 下载 macOS Universal DMG（已通过苹果官方公证）</strong></a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="https://grerat666708.github.io/pulsehid/"><strong>🌐 直接打开 WebHID 网页版（免安装）</strong></a>
</p>

---

> **合规与免责声明**：PulseHID 是由社区独立维护的 **GNU AGPL-3.0-or-later** 开源项目（多品牌协议桥接由 [`@openmouse/protocol`](https://github.com/OpenMouse-Project/mouse-protocol) 与 [`@openmouse/keyboard-protocol`](https://github.com/OpenMouse-Project/keyboard-protocol) 驱动），与迈从（MCHOSE）及兼容列表中的任何硬件厂商无官方隶属、合作或背书关系（详见 [DISCLAIMER.md](./DISCLAIMER.md) 与 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)）。出于硬件安全与版权合规原则，本项目**永久不提供固件刷写（OTA / DFU / Bootloader）与未经保护的底层出厂磁力校准写入功能**。

---

## ✨ 界面实景预览（原生 macOS 深浅双主题）

完整遵循 **Apple macOS Neutral HIG** 视觉语言，自动跟随系统浅色 / 深色外观并同步原生窗口顶栏；浅色模式自动搭配 **阳极银白铝** 键帽主题，深色模式自动搭配 **石墨灰（Oblivion）** 键帽主题（支持一键手动切换）。

<table>
  <tr>
    <td width="50%">
      <img src="./docs/screenshots/keyboard-dark.png" alt="PulseHID Dark Mode Hall-Effect Trigger" />
      <p align="center"><sub><b>深色模式 · 磁轴行程、Continuous RT & 精密磁轴剖面</b><br />支持 6 套参数化配列、硬件 0xA0 实时行程追踪与可拖动标尺</sub></p>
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
      <p align="center"><sub><b>深色模式 · 单键自定义 RGB 涂色画板 & 侧边灯箱控制</b><br />支持 0xDD 零磨损 RAM 实时预览、FPS/MOBA 分区预设与侧灯盒</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="./docs/screenshots/mouse-dpi-dark.png" alt="PulseHID Dark Mode Mouse DPI & Performance" />
      <p align="center"><sub><b>深色模式 · 鼠标多档位 DPI 与 8KHz 性能调校</b><br />三级认证徽章 + X/Y 独立轴、LOD、防抖与休眠策略</sub></p>
    </td>
    <td width="50%">
      <img src="./docs/screenshots/macos-autoscene-light.png" alt="PulseHID Light Mode macOS Auto-Scene & Pointer Acceleration" />
      <p align="center"><sub><b>浅色模式 · macOS App 自动场景联动 & 指针加速度接管</b><br />零权限 NSWorkspace 监控，切入游戏自动切档并切换线性无加速手感</sub></p>
    </td>
  </tr>
</table>

---

## 🏆 为什么 macOS 玩家选择 PulseHID？

| 对比维度 | 传统厂商驱动 / 通用跨平台工具 | **PulseHID** |
| :--- | :--- | :--- |
| **macOS 原生签名与公证** | 普遍仅 Windows，或 macOS 版未公证触发 Gatekeeper 拦截 | **Apple Developer ID 签名 + 官方 `notarytool` 公证 + Universal（M 芯片 + Intel）** |
| **多品牌设备覆盖** | 每换一个牌子就要装一个驱动 | **Tier 1 迈从原生驱动 + `@openmouse/*` 双端桥接，一键覆盖 100+ 鼠标与 16 品牌键盘** |
| **前台 App 自动场景联动** | 依赖重型后台进程或申请「辅助功能」权限 | **原生 `NSWorkspace` 零权限监控**：切入游戏/开发/设计 App 带 300ms 防抖静默切档，切回自动恢复 |
| **系统权限与隐私** | 强制注册账号、统计遥测、监听全局输入 | **100% 本地离线零遥测**：零高危权限，WebHID 与桌面端均不采集任何个人数据 |
| **三级安全防误写体系** | 跨型号盲写风险高 | **真机认证 / 社区协议 / 实验性三级徽章**；未实测设备默认只读保护 + 解锁前自动保存 JSON 快照 |
| **磁轴实时跟手工作台** | 网页壳动画生硬或缺乏磁轴界面 | **真机硬件级 `0xA0` 模拟行程追踪** + 抗震门限 + 线性阻尼 + 650ms 峰值残影 + 1.50mm 急救档 |
| **社区众测共创** | 无硬件就无法适配 | 内置 **「上报我的设备 (Report My Device)」**：自动剥离序列号与路径，一键预填 GitHub Issue |

---

## 🛠️ 核心功能全览

### ⌨️ 迈从 30 款 `glw` 磁轴旗舰全家桶 & 真硬件高级玩法（`v0.3.0` 新增）
- **原生覆盖 30 款迈从 `glw` 磁轴键盘**（参考 [`open-he-mchose/driver`](https://github.com/open-he-mchose/driver) MIT 与 [`open-he-mchose/docs`](https://github.com/open-he-mchose/docs)）：覆盖 `Ace 60 / Ace 60 Pro / Ace 60X / God 60 / Ace 68 全系 / Ace 75 / Jet 75 / Mix 87 / G75 V2 / G87 V2 / GT 75 / K87S / K99 V3 / ZERO 75X`，内置 **60% ANSI / 60% ISO / 68% / 75% / 87% TKL / 99%** 六套参数化配列并自动通过 `cmd 0x07` 对齐真实 PCB 矩阵槽位。`G98 V3` / `K87 V3` 等未逆向的 `qhw` 机型提供明确提示与一键上报入口。
- **真硬件 6 大高级磁轴玩法（`0xA2–0xA7`）**：完整实现硬件级 **SOCD (Snap Tap, `0x94`)**、**Rapid Strike (RS, `0x93`)**、**LT 单键反拉急停 (`0x95`)**、**Mod-Tap (`0x92`)**、**Toggle (`0x91`)** 与 **DKS 四段动态键程 (`0x90`)**，内置 32 共享槽位自动分配器与防冲突清理，同时补齐 **连续快速触发（Continuous RT）** 与触发记录 `priority` 字段保留。
- **16 槽位全 Profile 共享板载宏（`0x0C / 0x0D`）**：支持实时按键录制、手动步骤与毫秒延时编排、单次/按住循环/开关循环三种播放模式与一键绑定到物理键位（自动适配 4096B / 8192B 机型内存上限）。
- **单键自定义 RGB + `0xDD` 零损耗 RAM 实时预览 + 侧边灯箱**：支持画笔单击/拖拽涂色、FPS/MOBA/macOS 开发者分区预设，涂色过程通过 `0xDD` 易失性 RAM 帧实时点亮实体键盘（零 Flash 磨损），确认后再落盘 `0x0B` 并切入自定义光效；同步补齐 `FuncConfig` Bytes `24–31` 侧边灯箱独立控制。

### 🖱️ macOS 原生鼠标手感接管（`v0.3.0` 新增）
- **免权限即时禁用指针加速度**：通过原生 `IOKit`（`HIDMouseAcceleration`）与 `com.apple.mouse.linear` 实时切换外接鼠标 1:1 线性手感，**无需辅助功能权限、绝不影响 MacBook 触控板**，并自动快照原始曲线随时一键恢复。
- **按需授权独立反转物理鼠标滚轮**：在独立监听线程通过 Quartz `CGEventTap` 过滤离散滚轮（`kCGScrollWheelEventIsContinuous == 0`），让物理鼠标滚轮保持 Windows 式滚动同时保留触控板自然滚动，支持 1×–5× 滚轮行数倍率；默认关闭、启动零弹窗，仅在用户主动开启时引导授权。
- **前台 App 场景联动指针加速度**：在「App 自动场景联动」中可按应用独立配置进入时自动禁用指针加速度、切回桌面自动恢复。

### 🌐 多品牌协议双端桥接（`v0.2.0` 新增）
- **WebHID ↔ macOS IOKit 透明桥接**：内置纯 TypeScript **USB HID 1.11 Report Descriptor 解析器**与 `HidDeviceWebHidShim`，将 macOS 原生 `hidapi` 句柄无缝映射为标准 WebHID 接口，桌面端与网页版共享同一套多品牌协议引擎。
- **100+ 电竞鼠标覆盖（`@openmouse/protocol`）**：涵盖 **MCHOSE（Tier 1 原生真机认证）**、Logitech G、Razer、ATK / VXE / VGN、Pulsar、Lamzu / Scyrox、Keychron、Endgame Gear、Finalmouse、WLMouse、Attack Shark、Darmoshark、Rapoo、AJAZZ、SteelSeries、Corsair、Glorious、ASUS ROG、Ninjutso、HyperX、Redragon、Zaopin、Incott 等 50+ 品牌。
- **16 品牌磁轴与客制化键盘（`@openmouse/keyboard-protocol`）**：涵盖 **MCHOSE Ace 68 Air-III（Tier 1 原生旗舰工作台）**、Wooting、ATK / MADLIONS、Keychron HE、AULA、Attack Shark、Wuque Studio、Arbiter Studio、Redragon HE、QMK / VIA 通用键盘、Razer、Logitech、SteelSeries、Glorious、AJAZZ、Kochi。

### 🎯 macOS 原生前台 App 自动场景联动（`v0.2.0` 新增）
- 直接调用 AppKit `NSWorkspace`，**无需辅助功能或屏幕录制权限**。
- 可直接从本机正在运行的 Mac 应用列表或预设（CrossOver / Whisky / Steam / GeForce NOW / Xcode / VS Code / Figma）一键绑定键鼠联合场景；支持设置离开后的**默认回退场景**与 300ms 防抖（`⌘Tab` 闪切绝不误触发）。
- **防误写守卫**：自动场景引擎严格跳过处于只读锁定的未认证设备，窗口隐藏至菜单栏时同样在 Rust 后台静默生效。

### 🛡️ 三级认证安全保护 & Report My Device（`v0.2.0` 新增）
- 🟢 **Tier 1 · 真机实测认证**：在 macOS 物理真机完整回归（如 `MCHOSE A7 V2 Pro`、`MCHOSE Ace 68 Air-III`）。
- 🟡 **Tier 2 · 社区协议兼容** / 🔵 **Tier 3 · 实验性支持**：连接后**默认锁定安全只读模式**；点击解锁时弹出风险提示并默认自动保存一份 JSON 快照备份。
- **一键脱敏上报**：点击「上报我的设备」即可扫描本机外设并导出已剥离序列号与 USB 拓扑路径的 HID 描述符 JSON，一键跳转预填 GitHub Issue。

### 🖱️ 鼠标与 ⌨️ 磁轴深度调校
- **鼠标**：1–6 档 X/Y 独立轴 DPI、最高 8000 Hz 回报率、LOD、防抖、Motion Sync / 直线修正 / 波纹控制、6 键矢量改键（含左键防锁死保护）、菜单栏实时电量与 20%/10% 低电提醒。
- **磁轴键盘**：68 键响应式零溢出键盘图、硬件 `0xA0` 实时行程弹簧剖面动画、0.01 mm 触发与 Rapid Trigger、顶部/底部死区、1.50 mm 安全打字急救档、Profile 1–4、基础/Fn 层改键与 24 种 RGB 灯效。

---

## 🔌 设备兼容与认证等级

| 认证等级 | 代表设备 / 品牌 | 连接通道 | 保护策略 |
| :--- | :--- | :--- | :--- |
| 🟢 **Tier 1 真机实测认证** | **MCHOSE A7 V2 Pro** (`0x3837:0x100A`, fw `5.42.2.4`)<br />**MCHOSE Ace 68 Air-III** (`0x41E4:0x2132`, fw `0x0116`) | 原生驱动最高优先级直连<br />含 2.4G 菜单栏电量 & `0xA0` 实时行程 | 默认可读写，内置参数边界与 1.50mm 急救保护 |
| 🟡 **Tier 2 社区协议兼容** | `@openmouse/protocol` 与 `@openmouse/keyboard-protocol` 中经社区实测验证的型号 | WebHID ↔ macOS IOKit 桥接 | 默认只读锁定；解锁前自动保存 JSON 快照 |
| 🔵 **Tier 3 实验性支持** | 其余已纳入协议目录的 100+ 鼠标与 16 品牌键盘 | WebHID ↔ macOS IOKit 桥接 | 默认只读锁定；欢迎通过「上报我的设备」协助认证 |

---

## 🏗️ 架构设计

```mermaid
flowchart TB
    UI["@pulsehid/web-ui<br/>React 19 · Apple HIG 浅/深主题 · 能力驱动工作台 · Report My Device"]
    PROTO["@pulsehid/protocols<br/>Priority-1 原生驱动 (RealTek 0x3837 / MCHOSE 0x41E4)<br/>Priority-2 OpenMouse 多品牌桥接 (@openmouse/protocol + keyboard-protocol)"]
    CORE["@pulsehid/hid-core<br/>USB HID 1.11 描述符解析器 · WebHidShim · 脱敏诊断 · 参数安全边界"]
    WEB["@pulsehid/web<br/>浏览器 WebHID 零安装静态版（按需懒加载协议 Chunk）"]
    TAURI["@pulsehid/desktop (Tauri v2 + Rust)<br/>hidapi 描述符与通用输入流 · NSWorkspace 前台 App 监控 · 菜单栏电量"]

    UI --> PROTO --> CORE
    CORE --> WEB
    CORE --> TAURI
```

---

## 🗺️ 后续路线图（`v0.4.0` 规划）

- **更多磁轴品牌原生深度协议**：将 Wooting / ATK / Keychron HE 的高级行程可视化与宏/灯光能力逐步升级至旗舰级工作台体验。
- **迈从 `qhw` 无线磁轴协议适配**：欢迎拥有 `G98 V3` / `K87 V3` 的社区用户在「上报我的设备」提交抓包信息共同完成适配。

---

## 📦 安装与快速上手

### 方式一：下载已公证 macOS Universal DMG（推荐）
1. 前往 [Releases 页面](https://github.com/GRERAT666708/pulsehid/releases/latest) 下载最新 Universal `.dmg`（原生支持 Apple Silicon M1–M4 与 Intel Mac，macOS 12+）。
2. 双击打开 DMG，将 **PulseHID** 拖入「应用程序」直接启动即可（已通过 Apple Developer ID 签名与公证，无 Gatekeeper 拦截）。

### 方式二：Homebrew Cask
仓库内置标准 Cask 定义 [Casks/pulsehid.rb](./Casks/pulsehid.rb)，可直接本地安装：
```bash
brew install --cask ./Casks/pulsehid.rb
```

### 方式三：WebHID 在线免安装网页版
直接使用 Chrome / Edge / Arc 访问 **[https://grerat666708.github.io/pulsehid/](https://grerat666708.github.io/pulsehid/)**，点击连接即可零安装调参（也内置「虚拟演示」模式）。

---

## 🧑‍💻 本地开发与签名公证构建

环境要求：**Node.js 22+**、**pnpm 10+**、**Rust（稳定版）** 与 **Xcode Command Line Tools**。

```bash
# 1. 安装依赖
pnpm install

# 2. 运行全量 TypeScript 类型检查 + Vitest + Rust 单元测试
pnpm typecheck && pnpm test

# 3. 启动 WebHID 网页版开发服务器 (http://localhost:5173)
pnpm dev:web

# 4. 启动 Tauri v2 macOS 客户端开发模式
pnpm dev:desktop

# 5. 一键本地构建 Universal DMG + Developer ID 签名 + Apple notarytool 公证 + Gatekeeper 验收
pnpm release:macos
```

---

## 📄 开源许可与致谢

- **开源协议**：[GNU Affero General Public License v3.0 or later (AGPL-3.0-or-later)](./LICENSE)
- **免责声明**：[DISCLAIMER.md](./DISCLAIMER.md)
- **贡献规范**：[CONTRIBUTING.md](./CONTRIBUTING.md)
- **第三方开源协议与致谢**：[THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)
