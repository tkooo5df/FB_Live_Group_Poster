import { type MouseEvent, useCallback, useEffect, useState } from 'react';
import { CornerDownLeft, Maximize2, Monitor, MousePointerClick, Pause, Play, RefreshCw, Send, X } from 'lucide-react';
import { api } from '../api';
import type { RuntimeState } from '../types';

interface BrowserPreviewCardProps {
  runtime: RuntimeState;
  busyBrowser: boolean;
  onLaunchBrowser: () => void;
  defaultControlMode?: boolean;
}

export function BrowserPreviewCard({
  runtime,
  busyBrowser,
  onLaunchBrowser,
  defaultControlMode = false
}: BrowserPreviewCardProps) {
  const [liveFeed, setLiveFeed] = useState(true);
  const [frameSrc, setFrameSrc] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [controlMode, setControlMode] = useState(defaultControlMode);
  const [remoteText, setRemoteText] = useState('');
  const [sendingAction, setSendingAction] = useState(false);

  const isBusyProcess =
    runtime.status === 'running' ||
    runtime.status === 'paused' ||
    runtime.status === 'waiting_manual' ||
    runtime.status === 'importing' ||
    runtime.status === 'syncing_members' ||
    runtime.status === 'refreshing_analytics' ||
    runtime.status === 'syncing_friends_count' ||
    runtime.status === 'adding_friends' ||
    runtime.status === 'friends_break' ||
    runtime.status === 'commenting' ||
    runtime.status === 'comments_break' ||
    runtime.status === 'social_checking' ||
    runtime.status === 'social_publishing';

  const fetchNextFrame = useCallback(() => {
    if (!runtime.browserOpen) return;
    const probeUrl = `/api/browser/preview?t=${Date.now()}`;
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth > 0) {
        setFrameSrc(probeUrl);
      }
    };
    img.src = probeUrl;
  }, [runtime.browserOpen]);

  useEffect(() => {
    if (!runtime.browserOpen) {
      setFrameSrc('');
      return;
    }
    fetchNextFrame();
    if (!liveFeed) return;

    const intervalMs = isBusyProcess ? 850 : 2200;
    const id = window.setInterval(fetchNextFrame, intervalMs);
    return () => window.clearInterval(id);
  }, [runtime.browserOpen, liveFeed, isBusyProcess, fetchNextFrame]);

  const handleViewportClick = async (event: MouseEvent<HTMLImageElement>, canExpandFallback: boolean) => {
    if (!controlMode) {
      if (canExpandFallback) setExpanded(true);
      return;
    }
    if (sendingAction || isBusyProcess) return;
    const img = event.currentTarget;
    const rect = img.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const natW = img.naturalWidth || 1280;
    const natH = img.naturalHeight || 840;
    const x = Math.round(((event.clientX - rect.left) / rect.width) * natW);
    const y = Math.round(((event.clientY - rect.top) / rect.height) * natH);
    setSendingAction(true);
    try {
      await api.browserInteract({ action: 'click', x, y });
      window.setTimeout(fetchNextFrame, 250);
    } finally {
      setSendingAction(false);
    }
  };

  const handleSendText = async () => {
    if (!remoteText.trim() || sendingAction || isBusyProcess) return;
    setSendingAction(true);
    try {
      await api.browserInteract({ action: 'type', text: remoteText });
      setRemoteText('');
      window.setTimeout(fetchNextFrame, 250);
    } finally {
      setSendingAction(false);
    }
  };

  const handleSendKey = async (key: string) => {
    if (sendingAction || isBusyProcess) return;
    setSendingAction(true);
    try {
      await api.browserInteract({ action: 'key', key });
      window.setTimeout(fetchNextFrame, 250);
    } finally {
      setSendingAction(false);
    }
  };

  return (
    <>
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Live Browser Preview</h2>
            <p className="card-desc">
              Watch navigation, login screens, caption typing, and publishing inside the single Chrome browser.
            </p>
          </div>
          <div className="toolbar-group">
            {runtime.browserOpen ? (
              <span className="badge badge-posted">
                <span className="status-dot is-live" />
                <span>{liveFeed ? 'Live' : 'Paused'}</span>
              </span>
            ) : (
              <span className="badge">Offline</span>
            )}
          </div>
        </div>

        <div className="card-body">
          <div className="browser-toolbar">
            <div className="browser-url-pill" title={runtime.currentUrl || 'Browser idle'}>
              <Monitor size={13} style={{ flexShrink: 0 }} />
              <span>{runtime.currentUrl || 'about:blank'}</span>
            </div>
            {runtime.browserOpen && (
              <div className="toolbar-group" style={{ flexShrink: 0 }}>
                <button
                  type="button"
                  className={`btn btn-sm ${controlMode ? 'btn-primary' : ''}`}
                  title={controlMode ? 'Switch click back to Zoom view' : 'Enable interactive clicking inside Chrome preview'}
                  onClick={() => setControlMode((v) => !v)}
                >
                  <MousePointerClick size={13} />
                  <span>{controlMode ? 'Control On' : 'Control'}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  title={liveFeed ? 'Pause preview stream' : 'Resume live preview'}
                  onClick={() => setLiveFeed((v) => !v)}
                >
                  {liveFeed ? <Pause size={13} /> : <Play size={13} />}
                  <span>{liveFeed ? 'Pause' : 'Live'}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  title="Capture frame now"
                  onClick={fetchNextFrame}
                >
                  <RefreshCw size={13} />
                </button>
                {frameSrc && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    title="Expand preview"
                    onClick={() => setExpanded(true)}
                  >
                    <Maximize2 size={13} />
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="browser-viewport-box">
            {!runtime.browserOpen ? (
              <div className="empty-state" style={{ padding: '26px 16px' }}>
                <Monitor size={24} />
                <div style={{ fontSize: 13, fontWeight: 600 }}>Automation browser is closed</div>
                <span style={{ fontSize: 12 }}>
                  Launch the single persistent Chrome window to watch or control Facebook, TikTok, and Instagram.
                </span>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={busyBrowser}
                  onClick={onLaunchBrowser}
                >
                  {busyBrowser ? 'Launching…' : 'Launch Browser'}
                </button>
              </div>
            ) : frameSrc ? (
              <img
                src={frameSrc}
                alt="Live automation browser viewport"
                className={`browser-viewport-img ${controlMode ? 'is-interactive' : ''}`}
                title={controlMode ? 'Click anywhere to click at that point inside Chrome' : 'Click to expand'}
                onClick={(e) => void handleViewportClick(e, true)}
              />
            ) : (
              <div className="empty-state" style={{ padding: '32px 16px' }}>
                <RefreshCw size={20} />
                <span style={{ fontSize: 12.5 }}>Waiting for first frame from Chrome…</span>
              </div>
            )}
          </div>

          {runtime.browserOpen && controlMode && (
            <div className="browser-remote-bar">
              <input
                type="text"
                className="input"
                placeholder="Type text or 2FA code into focused Chrome field..."
                value={remoteText}
                onChange={(e) => setRemoteText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleSendText();
                }}
              />
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={sendingAction || isBusyProcess || !remoteText.trim()}
                onClick={() => void handleSendText()}
              >
                <Send size={13} />
                <span>Send</span>
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={sendingAction || isBusyProcess}
                onClick={() => void handleSendKey('Enter')}
                title="Send Enter key"
              >
                <CornerDownLeft size={13} />
                <span>Enter</span>
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={sendingAction || isBusyProcess}
                onClick={() => void handleSendKey('Tab')}
              >
                <span>Tab</span>
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={sendingAction || isBusyProcess}
                onClick={() => void handleSendKey('Backspace')}
              >
                <span>Backspace</span>
              </button>
            </div>
          )}
        </div>
      </section>

      {expanded && frameSrc && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Expanded Live Browser Preview"
          onClick={() => setExpanded(false)}
        >
          <div className="modal-card modal-preview" onClick={(e) => e.stopPropagation()}>
            <div className="card-header">
              <div>
                <h3 className="card-title">Live Browser View</h3>
                <p className="card-desc">{runtime.currentUrl || 'Automation Browser'}</p>
              </div>
              <div className="toolbar-group">
                <button
                  type="button"
                  className={`btn btn-sm ${controlMode ? 'btn-primary' : ''}`}
                  onClick={() => setControlMode((v) => !v)}
                >
                  <MousePointerClick size={14} />
                  <span>{controlMode ? 'Control On' : 'Control Click'}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  aria-label="Close expanded preview"
                  onClick={() => setExpanded(false)}
                >
                  <X size={15} />
                </button>
              </div>
            </div>
            <div className="browser-modal-body">
              <img
                src={frameSrc}
                alt="Expanded browser preview"
                className={`browser-modal-img ${controlMode ? 'is-interactive' : ''}`}
                onClick={(e) => void handleViewportClick(e, false)}
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}

