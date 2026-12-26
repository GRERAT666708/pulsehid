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
  appVersion = '0.2.0',
  onClose,
  onToast,
}: DeviceReportModalProps) {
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
        // Exclude Apple internal system HID interfaces by default for clarity
        list = all.filter((d) => d.info.vendorId !== 0x05ac);
      } else {
        const picked = await transport.requestDevice([]);
        list = picked ? [picked] : await transport.listDevices();
      }
      setCandidates(list);
      if (list.length === 0) {
        onToast('warn', '未扫描到第三方 USB/无线外设接口');
        setReport(null);
      } else {
        const firstKey = `${list[0]!.info.vendorId}:${list[0]!.info.productId}`;
        setSelectedVidPid(firstKey);
        await generateReportForKey(list, firstKey);
      }
    } catch (err) {
      onToast('error', `扫描外设失败：${String(err)}`);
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
      onToast('success', '已复制脱敏诊断 JSON 到剪贴板');
    } catch {
      onToast('error', '复制失败，请使用下载 JSON');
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
    onToast('info', '已下载脱敏诊断报告 JSON');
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
              上报我的设备（Report My Device）
            </h3>
            <p className="muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
              自动剥离序列号、USB 总线路径与本机用户名，仅采集 VID / PID / HID Report Descriptor，用于社区快速适配或真机认证。
            </p>
          </div>
          <button className="icon-btn" onClick={onClose} title="关闭">
            ✕
          </button>
        </div>

        <div className="badge-row" style={{ marginBottom: 12 }}>
          <button className="btn primary" disabled={scanning} onClick={handleScanDevices}>
            {scanning ? '正在读取描述符...' : runtimeKind === 'tauri' ? '扫描已连接外设' : '选择要上报的 WebHID 设备'}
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
              {groupedKeys.length > 1 && <option value="ALL">全部第三方 HID 设备</option>}
            </select>
          )}
        </div>

        {report ? (
          <>
            <div className="notice" style={{ marginBottom: 10 }}>
              ✅ 已完成隐私脱敏审查：共包含 <strong>{report.interfaces.length}</strong> 个 HID 接口，确认不含任何硬件序列号或本地路径。
            </div>
            <pre className="log-box" style={{ maxHeight: 280, margin: 0 }}>
              {JSON.stringify(report, null, 2)}
            </pre>
            <div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 14, marginBottom: 0 }}>
              <button className="btn" onClick={handleCopyJson}>
                复制 JSON
              </button>
              <button className="btn" onClick={handleDownloadJson}>
                下载报告文件
              </button>
              <button className="btn primary" onClick={handleOpenGitHubIssue}>
                一键预填 GitHub Issue ↗
              </button>
            </div>
          </>
        ) : (
          <div className="notice">
            点击上方按钮扫描当前连接的鼠标/键盘后，这里将展示完整的脱敏 JSON 预览，你可以逐行检查后再决定是否提交。
          </div>
        )}
      </div>
    </div>
  );
}
