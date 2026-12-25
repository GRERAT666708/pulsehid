# 贡献指南与干净室开发规范（Contributing & Clean-Room Policy）

感谢你为 **PulseHID** 贡献代码或新设备适配！为了确保项目长期合法合规、对硬件安全且易于维护，所有 Pull Request 都必须严格遵守以下准则。

## 1. 干净室合规红线（必须遵守）

- **严禁拷贝官方源码**：禁止将任何厂商闭源驱动（桌面客户端或网页端）反编译、反混淆或改写后的代码提交到本仓库。
- **严禁提交官方素材**：禁止提交厂商官网产品图、品牌 Logo、商业字体或官方固件文件。所有鼠标/键盘视图必须使用原创 SVG 或参数化 JSON 布局渲染。
- **严禁添加固件刷写代码**：不接受任何与 DFU、Bootloader 擦写或拉取厂商私有固件 API 相关的 PR。
- **协议来源透明**：新设备协议字段必须来自：
  1. 贡献者本人对自有物理设备的黑盒 USB 抓包观测（如 macOS Wireshark `XHC20` 或虚拟机 `USBPcap`）；或
  2. 采用与 GPL-3.0 兼容许可证的开源社区协议文档，并在 `THIRD_PARTY_NOTICES.md` 中清晰标注原作者与出处。

## 2. 硬件安全与边界校验

所有写入设备的 HID 指令必须：
- 在发送前进行严格的参数范围校验（如 DPI 范围、回报率白名单、磁轴行程上下限）；
- 具备完整的单元测试（使用 `packages/hid-core` 中的 `MockHidTransport`）；
- 在真机验证前，先用只读指令（电量、版本、配置读取）核对报文解析无误。

## 3. 如何适配一款新设备

新增兼容设备无需修改 Rust 原生层代码，只需在 `packages/protocols` 中操作：
1. 在 `packages/protocols/src/<protocol-family>/devices.ts` 注册设备的 `vendorId`、`productId`、`usagePage`、`usage` 以及 `capabilities` 能力声明。
2. 如为全新主控方案，新建协议目录并实现 `DeviceProtocol` 接口（位于 `packages/hid-core`）。
3. 在 `packages/protocols/src/registry.ts` 中注册该协议，并补充 `vitest` 单元测试。
4. 运行 `pnpm test && pnpm typecheck` 确保全部通过。

## 4. 开源许可确认

向本仓库提交 PR 即表示你确认所提交代码为你的原创作品（或符合 GPL-3.0 兼容许可），并同意在 **GPL-3.0-only** 许可证下发布。
