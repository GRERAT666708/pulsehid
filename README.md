<p align="center">
  <img src="./docs/assets/icon.png" width="104" height="104" alt="PulseHID Logo" />
</p>

<h1 align="center">PulseHID</h1>

<p align="center">
  <strong>专为 macOS 与现代浏览器打造的开源、零遥测、原生级游戏外设与磁轴键盘驱动</strong><br />
  一套 TypeScript 协议内核 · 轻量 Tauri v2 macOS Universal 原生客户端 · 零安装 WebHID 网页版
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
    <img src="https://img.shields.io/badge/License-GPL--3.0--only-blue?style=flat-square" alt="GPL-3.0" />
  </a>
  <img src="https://img.shields.io/badge/Privacy-100%25%20Offline%20%C2%B7%20Zero%20Telemetry-10B981?style=flat-square" alt="Zero Telemetry" />
</p>

<p align="center">
  <a href="https://github.com/GRERAT666708/pulsehid/releases/latest"><strong>⬇️ 下载 macOS Universal DMG（已通过苹果官方公证）</strong></a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="https://grerat666708.github.io/pulsehid/"><strong>🌐 直接打开 WebHID 网页版（免安装）</strong></a>
</p>

---

> **合规与免责声明**：PulseHID 是由社区独立维护的 **GPL-3.0 干净室开源项目**，与迈从（MCHOSE）及兼容列表中的任何硬件厂商无官方隶属、合作或背书关系（详见 [DISCLAIMER.md](./DISCLAIMER.md)）。出于硬件安全与版权合规原则，本项目**永久不提供固件刷写（OTA / DFU / Bootloader）与底层出厂磁力校准写入功能**。

---

## ✨ 界面实景预览（原生 macOS 深浅双主题）

完整遵循 **Apple macOS Neutral HIG** 视觉语言，自动跟随系统浅色 / 深色外观并同步原生窗口顶栏；浅色模式自动搭配 **阳极银白铝** 键帽主题，深色模式自动搭配 **石墨灰（Oblivion）** 键帽主题（支持一键手动切换）。

<table>
  <tr>
    <td width="50%">
      <img src="./docs/screenshots/keyboard-dark.png" alt="PulseHID Dark Mode Hall-Effect Trigger" />
      <p align="center"><sub><b>深色模式 · 68 键磁轴行程 & 精密磁轴剖面</b><br />支持拖拽拉框多选、硬件级 0xA0 实时行程跟手追踪与可拖动标尺</sub></p>
    </td>
    <td width="50%">
      <img src="./docs/screenshots/keyboard-light.png" alt="PulseHID Light Mode Anodized Silver Board" />
      <p align="center"><sub><b>浅色模式 · 自动联动阳极银白铝主题</b><br />原生苹果柔雾白层次 + 浅色阳极铝磁轴剖面材质</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="./docs/screenshots/mouse-dpi-dark.png" alt="PulseHID Dark Mode Mouse DPI & Performance" />
      <p align="center"><sub><b>深色模式 · 鼠标多档位 DPI 与 8KHz 性能调校</b><br />支持 1–6 档位 X/Y 独立轴、回报率、LOD、防抖与休眠策略</sub></p>
    </td>
    <td width="50%">
      <img src="./docs/screenshots/mouse-buttons-light.png" alt="PulseHID Light Mode Interactive 6-Button Mouse SVG" />
      <p align="center"><sub><b>浅色模式 · 交互式 6 键矢量改键视图</b><br />内置 macOS 常用侧键快捷键与左键防锁死保护</sub></p>
    </td>
  </tr>
</table>

---

## 🏆 为什么选择 PulseHID？

| 对比维度 | 传统厂商驱动 / 网页壳 | **PulseHID** |
| :--- | :--- | :--- |
| **macOS 原生支持** | 普遍仅提供 Windows 版，macOS 用户只能开虚拟机或网页壳 | **原生 Tauri v2 Universal（M 芯片 + Intel）**，包体仅 ~9 MB |
| **系统安全与公证** | 未签名报错或需要关闭 Gatekeeper | **Apple Developer ID 签名 + 官方 `notarytool` 公证 + 离线票据装订** |
| **系统权限要求** | 常要求授予「辅助功能」「输入监控」等高危全局权限 | **零高危权限**：通过 IOKit HID 配置通道直连，不监听系统键盘输入 |
| **隐私与联网** | 强制注册云账号、内置统计遥测、远程拉取网页脚本 | **100% 本地离线运行**：零账号、零遥测、零云端上传 |
| **日常驻留体验** | 关窗即断连，macOS 无法看 2.4G 无线鼠标真实电量 | **原生顶部菜单栏单色模板图标 + 实时电量**、防休眠清零、20%/10% 低电通知与开机静默自启 |
| **磁轴跟手调校** | 仅网页端可用或动画生硬 | **真机硬件级 `0xA0` 实时模拟行程追踪** + 抗震防误触 + 紧绷线性阻尼 + 650ms 峰值残影 |
| **开源与硬件安全** | 闭源黑盒 | **GPL-3.0 干净室完全开源**，参数边界校验 + 1.50mm 急救预设 + 永不刷固件不写校准 |

---

## 🛠️ 核心功能全览

### 🖱️ 鼠标调校（RealTek `0x3837` 方案）
- **多档位 DPI 精准调节**：支持 1–6 档启用数量、50–26000 DPI 滑块 / 精确数字输入 / 快捷预设，支持 **X / Y 独立轴** 与底栏悬浮批量写入。
- **性能与传感器控制**：125 / 500 / 1000 / 2000 / 4000 / 8000 Hz 回报率、1/2 mm LOD 静默高度、0–20 ms 防抖、Motion Sync / 直线修正 / 波纹控制与无线休眠定时。
- **交互式 6 键矢量改键**：点击任意实体按键即可重映射（内置 macOS 常用前进/后退/快捷键组合），内置**左键防锁死保护**与一键恢复出厂 6 键。
- **macOS 原生菜单栏电量引擎**：Rust 后台每 60 秒低频查询，无线休眠 `0%` 帧自动保持缓存电量不闪烁，支持 macOS 蓝牙标准电量只读兜底与 20% / 10% 去重系统通知。

### ⌨️ 68 键霍尔效应磁轴调校（MCHOSE `0x41E4` 方案）
- **响应式零溢出 68 键键盘图**：支持鼠标直接拖拽拉框批量选键、`⌘/Shift` 点选、WASD/字母区/全选快捷组，提供**自动 / 石墨灰 / 银白铝 / 黑曜石**四种客制化配色。
- **真机硬件级实时模拟行程（`0xA0` 遥测流）**：进入磁轴页自动开启、离开或关窗自动停用；内置 `0.35 mm / 30 ms` 抗震门限防止碰桌误触，配合紧绷线性弹簧阻尼、动态 Rapid Trigger 触发/重置线与 650ms 峰值残影标线。
- **0.01 mm 触发与 Rapid Trigger**：支持拖动右侧工程标尺直调 `0.10–4.00 mm` 触发点、RT 按下/抬起灵敏度、顶部/底部死区、低行程批量防误触二次确认，以及**鼠标一键 `1.50 mm` 安全打字急救预设**。
- **板载 Profile、改键与 24 种 RGB 灯效**：Profile 1–4 切换、macOS 键位模式、基础层（Layer 0）与 Fn 层（Layer 1）改键及单键还原、24 种内置灯效 + 亮度/速度/自定义色盘实时调节。

### ⚡ 键鼠联合场景与配置备份
- **一键联合场景切换**：在左侧栏或顶部菜单栏一键联动切换「办公打字档 / FPS 竞技档 / 自定义场景」（同时切换鼠标 DPI 档位与键盘板载 Profile）。
- **JSON 备份与恢复**：鼠标与 68 键磁轴配置均支持一键导出/导入带 Schema 与边界校验的 JSON 快照。

---

## 🔌 已真机实测兼容设备

| 设备类别 | 实测硬件型号 | VID:PID | HID 配置通道 | 实测固件 | 状态 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 2.4G / 有线鼠标 | **MCHOSE A7 V2 Pro**（RealTek） | `0x3837:0x100A`（2.4G）<br />`0x3837:0x4018`（有线） | Interface 2<br />`UsagePage 0xFF01 / Usage 0x0001` | `5.42.2.4` | ✅ 完整读写与菜单栏电量实测通过 |
| 68 键磁轴键盘 | **MCHOSE Ace 68 Air-III** | `0x41E4:0x2132` | Interface 1<br />`UsagePage 0x0001 / Usage 0x0000` | `0x0116` (`GL8KH-PRO`) | ✅ 完整读写 + `0xA0` 实时行程实测通过 |

> 协议层采用插件化 `DeviceProfileDefinition` 能力模型，新增其他同系列或跨品牌设备只需在 `packages/protocols` 提交 TypeScript 定义，无需改动 Rust 原生层。欢迎按 [CONTRIBUTING.md](./CONTRIBUTING.md) 提交 PR！

---

## 🏗️ 架构设计

```mermaid
flowchart TB
    UI["@pulsehid/web-ui<br/>React 19 · Apple HIG 浅/深主题 · 磁轴剖面与交互式 SVG"]
    PROTO["@pulsehid/protocols<br/>RealTek 0x3837 鼠标协议 · MCHOSE 0x41E4 磁轴 & 0xA0 实时行程"]
    CORE["@pulsehid/hid-core<br/>HidTransport 抽象 · 能力模型 · 参数安全边界 · Mock 测试桩"]
    WEB["@pulsehid/web<br/>浏览器 WebHID 零安装静态版"]
    TAURI["@pulsehid/desktop (Tauri v2 + Rust)<br/>hidapi 共享句柄 · 0xA0/0xAA 防抢占队列 · 菜单栏电量与自启"]

    UI --> PROTO --> CORE
    CORE --> WEB
    CORE --> TAURI
```

---

## 📦 安装与快速上手

### 方式一：下载已公证 macOS Universal DMG（推荐）
1. 前往 [Releases 页面](https://github.com/GRERAT666708/pulsehid/releases/latest) 下载 **`PulseHID_0.1.0_universal.dmg`**（原生支持 Apple Silicon M1–M4 与 Intel Mac，macOS 12+）。
2. 双击打开 DMG，将 **PulseHID** 拖入「应用程序」直接启动即可（已通过 Apple Developer ID 签名与公证，无 Gatekeeper 拦截）。

### 方式二：Homebrew Cask
仓库内置标准 Cask 定义 [Casks/pulsehid.rb](./Casks/pulsehid.rb)，可直接本地安装：
```bash
brew install --cask ./Casks/pulsehid.rb
```

### 方式三：WebHID 在线免安装网页版
直接使用 Chrome / Edge / Arc 访问 **[https://grerat666708.github.io/pulsehid/](https://grerat666708.github.io/pulsehid/)**，点击连接并授权 USB 设备即可零安装调参（也内置「虚拟演示」模式，无硬件亦可完整体验）。

---

## 🧑‍💻 本地开发与签名公证构建

环境要求：**Node.js 22+**、**pnpm 10+**、**Rust（稳定版）** 与 **Xcode Command Line Tools**。

```bash
# 1. 安装依赖
pnpm install

# 2. 运行全量 TypeScript 类型检查 + Vitest (15项) + Rust (11项) 单元测试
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

- **开源协议**：[GNU General Public License v3.0 (GPL-3.0-only)](./LICENSE)
- **免责声明**：[DISCLAIMER.md](./DISCLAIMER.md)
- **贡献规范**：[CONTRIBUTING.md](./CONTRIBUTING.md)
- **协议参考致谢**：[THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)
