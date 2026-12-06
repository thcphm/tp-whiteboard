import { useEffect, useState } from 'react';
import { Check, Copy, RefreshCw, ShieldAlert, Smartphone, X } from 'lucide-react';
import type { ConnectionInfo } from '../../shared/types';

interface ConnectPhoneModalProps {
  open: boolean;
  onClose: () => void;
  onTokenRotated?: (newToken: string) => void;
}

export function ConnectPhoneModal({ open, onClose, onTokenRotated }: ConnectPhoneModalProps) {
  const [info, setInfo] = useState<ConnectionInfo | null>(null);
  const [selectedUrl, setSelectedUrl] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [customUrlInput, setCustomUrlInput] = useState('');
  const [copied, setCopied] = useState(false);
  const [showFirewallHelp, setShowFirewallHelp] = useState(false);

  const loadInfo = async () => {
    const bridge = window.bangTrangDesktop;
    if (!bridge) return;
    const data = await bridge.getConnectionInfo();
    setInfo(data);
    setSelectedUrl(data.activeUrl);
    setQrDataUrl(data.qrDataUrl);
    setCustomUrlInput(data.customHttpsUrl);
  };

  useEffect(() => {
    if (!open) return;
    void loadInfo();
  }, [open]);

  if (!open) return null;

  const updateDisplayedUrl = async (nextUrl: string) => {
    setSelectedUrl(nextUrl);
    const bridge = window.bangTrangDesktop;
    if (bridge) {
      const qr = await bridge.getQrForUrl(nextUrl);
      setQrDataUrl(qr);
    }
  };

  const handleCopy = async () => {
    if (!selectedUrl) return;
    try {
      await navigator.clipboard.writeText(selectedUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored
    }
  };

  const handleRotateToken = async () => {
    const bridge = window.bangTrangDesktop;
    if (!bridge) return;
    const updated = await bridge.regenerateToken();
    setInfo(updated);
    setSelectedUrl(updated.activeUrl);
    setQrDataUrl(updated.qrDataUrl);
    onTokenRotated?.(updated.pairToken);
  };

  const handleToggleTray = async (nextValue: boolean) => {
    const bridge = window.bangTrangDesktop;
    if (!bridge) return;
    const updated = await bridge.updateSettings({ closeToTray: nextValue });
    setInfo(updated);
  };

  const handleSaveCustomHttps = async () => {
    const bridge = window.bangTrangDesktop;
    if (!bridge) return;
    const updated = await bridge.updateSettings({ customHttpsUrl: customUrlInput.trim() });
    setInfo(updated);
    setSelectedUrl(updated.activeUrl);
    setQrDataUrl(updated.qrDataUrl);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Smartphone size={19} color="#1D5FD6" />
            <h3 className="modal-title">Kết nối điện thoại</h3>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Đóng">
            <X size={18} />
          </button>
        </div>

        {info ? (
          <>
            <div className="qr-panel">
              {qrDataUrl && <img src={qrDataUrl} alt="Mã QR kết nối TP Whiteboard" className="qr-img" />}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="sync-pill" style={{ alignSelf: 'flex-start' }}>
                  <span className={`sync-dot ${info.connectedDevices > 0 ? 'synced' : 'offline'}`} />
                  <span>
                    {info.connectedDevices > 0
                      ? `Đang có ${info.connectedDevices} điện thoại kết nối`
                      : 'Chưa có điện thoại nào kết nối'}
                  </span>
                </div>

                <ol className="qr-steps">
                  <li>Đảm bảo điện thoại và máy tính dùng chung mạng Wi-Fi.</li>
                  <li>Dùng camera điện thoại quét mã QR bên cạnh để mở bảng.</li>
                  <li>
                    Chọn <strong>Thêm vào màn hình chính</strong> (trên Safari iPhone hoặc Chrome Android) để dùng như app riêng.
                  </li>
                </ol>
              </div>
            </div>

            {info.lanAddresses.length > 0 && (
              <div className="field-group">
                <label className="field-label" htmlFor="lan-select">
                  Chọn địa chỉ mạng Wi-Fi / LAN
                </label>
                <select
                  id="lan-select"
                  className="select-input"
                  value={selectedUrl}
                  onChange={(e) => void updateDisplayedUrl(e.target.value)}
                >
                  {info.customHttpsUrl.trim() && (
                    <option value={info.activeUrl}>
                      Địa chỉ HTTPS cố định ({info.customHttpsUrl.trim()})
                    </option>
                  )}
                  {info.lanAddresses.map((iface) => {
                    const url = `http://${iface.address}:${info.port}/?token=${info.pairToken}`;
                    return (
                      <option key={iface.address} value={url}>
                        {iface.label}
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            <div className="field-group">
              <label className="field-label">Đường dẫn kết nối trực tiếp</label>
              <div className="url-copy-row">
                <input type="text" className="text-input" readOnly value={selectedUrl} />
                <button type="button" className="btn-ghost-sm" style={{ height: 36, padding: '0 12px' }} onClick={() => void handleCopy()}>
                  {copied ? <Check size={15} color="#1E7E55" /> : <Copy size={15} />}
                </button>
              </div>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="https-url-input">
                Địa chỉ HTTPS tùy chọn (Tailscale Serve để dùng offline &amp; đồng bộ qua 4G)
              </label>
              <div className="url-copy-row">
                <input
                  id="https-url-input"
                  type="text"
                  className="text-input"
                  value={customUrlInput}
                  onChange={(e) => setCustomUrlInput(e.target.value)}
                  placeholder="Ví dụ: https://ten-may.tailnet.ts.net"
                />
                <button
                  type="button"
                  className="btn-primary-sm"
                  style={{ height: 36, padding: '0 12px', whiteSpace: 'nowrap' }}
                  onClick={() => void handleSaveCustomHttps()}
                >
                  Áp dụng
                </button>
              </div>
            </div>

            <label className="switch-row" style={{ cursor: 'pointer' }}>
              <span>Thu gọn xuống khay hệ thống khi đóng cửa sổ (giữ đồng bộ nền)</span>
              <input
                type="checkbox"
                checked={info.closeToTray}
                onChange={(e) => void handleToggleTray(e.target.checked)}
              />
            </label>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <button
                type="button"
                className="btn-ghost-sm"
                style={{ height: 32, display: 'inline-flex', alignItems: 'center', gap: 6 }}
                onClick={() => setShowFirewallHelp((v) => !v)}
              >
                <ShieldAlert size={14} />
                <span>Không quét vào được?</span>
              </button>

              <button
                type="button"
                className="btn-ghost-sm"
                style={{ height: 32, display: 'inline-flex', alignItems: 'center', gap: 6 }}
                onClick={() => void handleRotateToken()}
                title="Tạo mã ghép đôi mới và ngắt kết nối các thiết bị cũ"
              >
                <RefreshCw size={13} />
                <span>Đổi mã kết nối mới</span>
              </button>
            </div>

            {showFirewallHelp && (
              <div className="firewall-note">
                Khi mở lần đầu, Windows Defender Firewall có thể hỏi cấp quyền mạng. Hãy tích chọn{' '}
                <strong>Private networks (Mạng riêng tư)</strong> và bấm <strong>Allow access</strong>. Nếu vẫn chưa được,
                hãy thử chọn đúng card mạng Wi-Fi trong danh sách phía trên.
              </div>
            )}
          </>
        ) : (
          <div style={{ padding: 24, textAlign: 'center', color: '#596370' }}>Đang tạo mã QR...</div>
        )}
      </div>
    </div>
  );
}
