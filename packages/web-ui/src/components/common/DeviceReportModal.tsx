import { useState } from 'react';
import {
  buildGitHubDeviceReportUrl,
  buildSanitizedDeviceReport,
  formatHex,
  resolveWebHidDevice,
  type DeviceDiagnosticReportV1,
  type DiagnosticInputEntry,
  type HidDeviceHandle,
  type HidTransport,
} from '@pulsehid/hid-core';
import { useI18n } from '../../i18n/index.js';

export interface DeviceReportModalProps {
  open: boolean;
  runtimeKind: 'tauri' | 'webhid';
  transport: HidTransport;
  appVersion?: string;
  onClose: () => void;
  onToast: (kind: 'success' | 'info' | 'warn' | 'error', msg: string) => void;
}

export function DeviceReportModal({
  open,
  runtimeKind,
  transport,
  appVersion = '0.4.0',
  onClose,
  onToast,
}: DeviceReportModalProps) {
  const { pick } = useI18n();
  const [scanning, setScanning] = useState(false);
  const [candidates, setCandidates] = useState<HidDeviceHandle[]>([]);
  const [selectedVidPid, setSelectedVidPid] = useState<string>('ALL');
  const [report, setReport] = useState<DeviceDiagnosticReportV1 | null>(null);

  if (!open) return null;

  const groupedKeys = Array.from(
    new Map(
      candidates.map((h) => [
        `${h.info.vendorId}:${h.info.productId}`,
        {
          key: `${h.info.vendorId}:${h.info.productId}`,
          label: `${h.info.productName || 'HID Device'} (${formatHex(h.info.vendorId)}:${formatHex(h.info.productId)})`,
        },
      ]),
    ).values(),
  );

  const handleScanDevices = async () => {
    setScanning(true);
    try {
      let list: HidDeviceHandle[] = [];
      if (runtimeKind === 'tauri') {
        const all = await transport.listDevices();
        list = all.filter((d) => d.info.vendorId !== 0x05ac);
      } else {
        const picked = await transport.requestDevice([]);
        list = picked ? [picked] : await transport.listDevices();
      }
      setCandidates(list);
      if (list.length === 0) {
        onToast(
          'warn',
          pick('未扫描到第三方 USB/无线外设接口', 'No third-party USB/wireless HID devices detected'),
        );
        setReport(null);
      } else {
        const firstKey = `${list[0]!.info.vendorId}:${list[0]!.info.productId}`;
        setSelectedVidPid(firstKey);
        await generateReportForKey(list, firstKey);
      }
    } catch (err) {
      onToast('error', `${pick('扫描外设失败：', 'Device scan failed: ')}${String(err)}`);
    } finally {
      setScanning(false);
    }
  };

  const generateReportForKey = async (source: HidDeviceHandle[], key: string) => {
    setScanning(true);
    try {
      const targetHandles =
        key === 'ALL'
          ? source
          : source.filter((h) => `${h.info.vendorId}:${h.info.productId}` === key);

      const entries: DiagnosticInputEntry[] = [];
      for (const h of targetHandles) {
        try {
          const resolved = await resolveWebHidDevice(h);
          entries.push({
            info: h.info,
            collections: resolved.collections,
            rawDescriptor: resolved.rawDescriptor,
          });
        } catch {
          entries.push({ info: h.info });
        }
      }

      const built = buildSanitizedDeviceReport(entries, {
        appVersion,
        runtime: runtimeKind === 'tauri' ? 'tauri-macos' : 'webhid',
      });
      setReport(built);
    } finally {
      setScanning(false);
    }
  };

  const handleCopyJson = async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
      onToast('success', pick('已复制脱敏诊断 JSON 到剪贴板', 'Copied sanitized report JSON'));
    } catch {
      onToast('error', pick('复制失败，请使用下载 JSON', 'Copy failed — please download JSON instead'));
    }
  };

  const handleDownloadJson = () => {
    if (!report) return;
    const primary = report.interfaces[0];
    const slug = primary ? `${primary.vendorIdHex}_${primary.productIdHex}` : 'hid-device';
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pulsehid-device-report-${slug}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onToast('info', pick('已下载脱敏诊断报告 JSON', 'Downloaded sanitized device report JSON'));
  };

  const handleOpenGitHubIssue = () => {
    if (!report) return;
    const url = buildGitHubDeviceReportUrl(report);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="report-modal-title">
      <div className="modal-card modal-wide fade-in">
        <div className="row" style={{ marginBottom: 8 }}>
          <div>
            <h3 id="report-modal-title" style={{ margin: 0 }}>
              {pick('上报我的设备（Report My Device）', 'Report My Device')}
            </h3>
            <p className="muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
              {pick(
                '自动剥离序列号、USB 总线路径与本机用户名，仅采集 VID / PID / HID Report Descriptor，用于社区快速适配或真机认证。',
                'Automatically strips serial numbers, USB bus paths, and usernames—collecting only VID / PID / HID Report Descriptors to help add support for your hardware.',
              )}
            </p>
          </div>
          <button className="icon-btn" onClick={onClose} title={pick('关闭', 'Close')}>
            ✕
          </button>
        </div>

        <div className="badge-row" style={{ marginBottom: 12 }}>
          <button className="btn primary" disabled={scanning} onClick={handleScanDevices}>
            {scanning
              ? pick('正在读取描述符...', 'Reading descriptors...')
              : runtimeKind === 'tauri'
                ? pick('扫描已连接外设', 'Scan Connected Peripherals')
                : pick('选择要上报的 WebHID 设备', 'Select WebHID Device to Report')}
          </button>

          {groupedKeys.length > 0 && (
            <select
              className="btn"
              value={selectedVidPid}
              disabled={scanning}
              onChange={(e) => {
                setSelectedVidPid(e.target.value);
                generateReportForKey(candidates, e.target.value);
              }}
            >
              {groupedKeys.map((g) => (
                <option key={g.key} value={g.key}>
                  {g.label}
                </option>
              ))}
              {groupedKeys.length > 1 && (
                <option value="ALL">
                  {pick('全部第三方 HID 设备', 'All Third-Party HID Devices')}
                </option>
              )}
            </select>
          )}
        </div>

        {report ? (
          <>
            <div className="notice" style={{ marginBottom: 10 }}>
              {pick(
                <>
                  ✅ 已完成隐私脱敏审查：共包含 <strong>{report.interfaces.length}</strong> 个 HID 接口，确认不含任何硬件序列号或本地路径。
                </>,
                <>
                  ✅ Privacy redaction complete: captured <strong>{report.interfaces.length}</strong>{' '}
                  HID interface(s) with zero serial numbers or local system paths.
                </>,
              )}
            </div>
            <pre className="log-box" style={{ maxHeight: 280, margin: 0 }}>
              {JSON.stringify(report, null, 2)}
            </pre>
            <div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 14, marginBottom: 0 }}>
              <button className="btn" onClick={handleCopyJson}>
                {pick('复制 JSON', 'Copy JSON')}
              </button>
              <button className="btn" onClick={handleDownloadJson}>
                {pick('下载报告文件', 'Download JSON')}
              </button>
              <button className="btn primary" onClick={handleOpenGitHubIssue}>
                {pick('一键预填 GitHub Issue ↗', 'Pre-fill GitHub Issue ↗')}
              </button>
            </div>
          </>
        ) : (
          <div className="notice">
            {pick(
              '点击上方按钮扫描当前连接的鼠标/键盘后，这里将展示完整的脱敏 JSON 预览，你可以逐行检查后再决定是否提交。',
              'Click the button above to scan connected mice/keyboards. A full privacy-redacted JSON preview will appear here so you can inspect every line before submitting.',
            )}
          </div>
        )}
      </div>
    </div>
  );
}
