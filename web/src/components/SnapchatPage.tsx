import { type PointerEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  CircleDot,
  Copy,
  CornerDownLeft,
  Delete,
  ExternalLink,
  Ghost,
  Home,
  Layers,
  ListChecks,
  Monitor,
  Pause,
  Play,
  Power,
  RefreshCw,
  Save,
  Send,
  Smartphone,
  Square,
  Store,
  Trash2,
  Undo2,
  UserMinus
} from 'lucide-react';
import { api } from '../api';
import type {
  AndroidLayoutElement,
  AndroidStatusResponse,
  IosStatusResponse,
  PhonePlatform,
  SnapchatCleanupSettings,
  SnapchatCleanupStateResponse,
  TouchRecorderStateResponse
} from '../types';

type ViewMode = 'device_hub' | 'adb_interactive';

export function SnapchatPage() {
  const [platform, setPlatform] = useState<PhonePlatform>('android');
  const [autoPickedPlatform, setAutoPickedPlatform] = useState(false);
  const [status, setStatus] = useState<AndroidStatusResponse | null>(null);
  const [iosStatus, setIosStatus] = useState<IosStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>('device_hub');
  const [autoSelectedMode, setAutoSelectedMode] = useState(false);

  const [liveFeed, setLiveFeed] = useState(true);
  const [frameSrc, setFrameSrc] = useState('');
  const [iframeKey, setIframeKey] = useState(0);

  const [busyAction, setBusyAction] = useState(false);
  const [actionMessage, setActionMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const [remoteText, setRemoteText] = useState('');
  const [adbWifiAddr, setAdbWifiAddr] = useState('');
  const [adbPairCode, setAdbPairCode] = useState('');
  const [wifiDevices, setWifiDevices] = useState<
    Array<{ name: string; service: string; type: 'connect' | 'pairing'; address: string }>
  >([]);
  const [scanningWifi, setScanningWifi] = useState(false);
  const [layoutElements, setLayoutElements] = useState<AndroidLayoutElement[]>([]);
  const [activeWindow, setActiveWindow] = useState('');
  const [loadingLayout, setLoadingLayout] = useState(false);

  const [cleanupState, setCleanupState] = useState<SnapchatCleanupStateResponse | null>(null);
  const [busyCleanup, setBusyCleanup] = useState(false);
  const [copiedHistory, setCopiedHistory] = useState(false);
  const [logFilter, setLogFilter] = useState<'all' | 'success' | 'warn' | 'error'>('all');

  const [recorderState, setRecorderState] = useState<TouchRecorderStateResponse | null>(null);
  const [workflowName, setWorkflowName] = useState('');
  const [repeatCount, setRepeatCount] = useState(1);
  const [busyRecorder, setBusyRecorder] = useState(false);

  const dragStartRef = useRef<{ x: number; y: number } | null>(null);

  const refreshRecorderState = useCallback(async () => {
    try {
      const next = await api.getRecorderState();
      setRecorderState(next);
    } catch {
      // Ignore transient poll errors
    }
  }, []);

  useEffect(() => {
    void refreshRecorderState();
  }, [refreshRecorderState]);

  const recorderActive =
    Boolean(recorderState?.recording) || recorderState?.replay.status === 'running';

  useEffect(() => {
    const intervalMs = recorderActive ? 850 : 5000;
    const id = window.setInterval(() => {
      void refreshRecorderState();
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [recorderActive, refreshRecorderState]);

  const refreshCleanupState = useCallback(async () => {
    try {
      const next = await api.getSnapchatCleanupState();
      setCleanupState(next);
    } catch {
      // Ignore transient poll errors
    }
  }, []);

  useEffect(() => {
    void refreshCleanupState();
  }, [refreshCleanupState]);

  const cleanupRunning =
    cleanupState?.runtime.status === 'running' ||
    cleanupState?.runtime.status === 'paused' ||
    cleanupState?.runtime.status === 'stopping';

  useEffect(() => {
    const intervalMs = cleanupRunning ? 1200 : 5000;
    const id = window.setInterval(() => {
      void refreshCleanupState();
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [cleanupRunning, refreshCleanupState]);

  useEffect(() => {
    if (!cleanupRunning) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        void api.stopSnapchatCleanup().then(setCleanupState).catch(() => { });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cleanupRunning]);

  const handleCleanupSettingChange = async (patch: Partial<SnapchatCleanupSettings>) => {
    setCleanupState((prev) =>
      prev ? { ...prev, settings: { ...prev.settings, ...patch } } : prev
    );
    try {
      const updated = await api.updateSnapchatCleanupSettings(patch);
      setCleanupState(updated);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to save cleanup settings');
    }
  };

  const isIos = platform === 'ios';
  const activeOnline = isIos ? Boolean(iosStatus?.online) : Boolean(status?.online);
  const activeSerial = isIos ? iosStatus?.udid || undefined : status?.serial || undefined;
  const activeW = isIos ? iosStatus?.width || 428 : status?.width || 720;
  const activeH = isIos ? iosStatus?.height || 926 : status?.height || 1600;
  const activeCanInteract = isIos ? Boolean(iosStatus?.wdaRunning) : Boolean(status?.online);

  const handleStartCleanup = async () => {
    setBusyCleanup(true);
    setErrorMessage('');
    try {
      const updated = await api.startSnapchatCleanup({
        platform,
        serial: activeSerial,
        settings: cleanupState?.settings
      });
      setCleanupState(updated);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to start Snapchat cleanup');
    } finally {
      setBusyCleanup(false);
    }
  };

  const handleCopyRemovedHistory = async () => {
    const items = cleanupState?.removedHistory || [];
    if (!items.length) return;
    const lines = items.map(
      (item, idx) =>
        `${idx + 1}. ${item.name}${item.username ? ` | ${item.username}` : ''} | ${new Date(item.removedAt).toLocaleString()}`
    );
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedHistory(true);
      window.setTimeout(() => setCopiedHistory(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const refreshStatus = useCallback(async () => {
    try {
      const [nextAndroid, nextIos] = await Promise.all([
        api.getAndroidStatus(),
        api.getIosStatus().catch(() => null)
      ]);
      setStatus(nextAndroid);
      if (nextIos) setIosStatus(nextIos);
      setErrorMessage('');
      if (!autoPickedPlatform) {
        if (!nextAndroid.online && nextIos?.online) {
          setPlatform('ios');
          setViewMode('adb_interactive');
          setAutoSelectedMode(true);
        }
        setAutoPickedPlatform(true);
      }
      if (!autoSelectedMode) {
        setViewMode(nextAndroid.deviceHubOnline && !(!nextAndroid.online && nextIos?.online) ? 'device_hub' : 'adb_interactive');
        setAutoSelectedMode(true);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to query device status');
    } finally {
      setLoadingStatus(false);
    }
  }, [autoPickedPlatform, autoSelectedMode]);

  useEffect(() => {
    void refreshStatus();
    const id = window.setInterval(() => {
      void refreshStatus();
    }, 5000);
    return () => window.clearInterval(id);
  }, [refreshStatus]);

  const fetchNextFrame = useCallback(() => {
    if (isIos) {
      if (!iosStatus?.online || !iosStatus.udid) return;
      if (iosStatus.wdaRunning && liveFeed) {
        setFrameSrc(`/api/ios/mjpeg?udid=${encodeURIComponent(iosStatus.udid)}`);
        return;
      }
      const url = `/api/ios/screen?udid=${encodeURIComponent(iosStatus.udid)}&t=${Date.now()}`;
      const img = new Image();
      img.onload = () => {
        if (img.naturalWidth > 0) setFrameSrc(url);
      };
      img.src = url;
      return;
    }

    if (!status?.online || !status.serial) return;
    const url = `/api/android/screen?serial=${encodeURIComponent(status.serial)}&t=${Date.now()}`;
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth > 0) {
        setFrameSrc(url);
      }
    };
    img.src = url;
  }, [isIos, iosStatus?.online, iosStatus?.udid, iosStatus?.wdaRunning, liveFeed, status?.online, status?.serial]);

  useEffect(() => {
    if (!activeOnline) {
      setFrameSrc('');
      return;
    }
    if (!isIos && viewMode !== 'adb_interactive') return;
    fetchNextFrame();
    if (!liveFeed || (isIos && iosStatus?.wdaRunning)) return;
    const id = window.setInterval(fetchNextFrame, 1200);
    return () => window.clearInterval(id);
  }, [activeOnline, isIos, iosStatus?.wdaRunning, viewMode, liveFeed, fetchNextFrame]);

  const runPhoneAction = async (label: string, fn: () => Promise<unknown>) => {
    setBusyAction(true);
    setErrorMessage('');
    setActionMessage('');
    try {
      await fn();
      setActionMessage(label);
      window.setTimeout(() => {
        if (isIos || viewMode === 'adb_interactive') fetchNextFrame();
        void refreshStatus();
      }, 450);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Device action failed');
    } finally {
      setBusyAction(false);
    }
  };

  const toDeviceCoords = (event: PointerEvent<HTMLImageElement>) => {
    const img = event.currentTarget;
    const rect = img.getBoundingClientRect();
    const devW = activeW || img.naturalWidth || 720;
    const devH = activeH || img.naturalHeight || 1600;
    const x = Math.max(0, Math.min(devW - 1, Math.round(((event.clientX - rect.left) / rect.width) * devW)));
    const y = Math.max(0, Math.min(devH - 1, Math.round(((event.clientY - rect.top) / rect.height) * devH)));
    return { x, y };
  };

  const handleScreenPointerDown = (event: PointerEvent<HTMLImageElement>) => {
    if (!activeCanInteract) return;
    dragStartRef.current = toDeviceCoords(event);
  };

  const handleScreenPointerUp = async (event: PointerEvent<HTMLImageElement>) => {
    if (!activeCanInteract || !dragStartRef.current) return;
    const start = dragStartRef.current;
    dragStartRef.current = null;
    const end = toDeviceCoords(event);
    const dist = Math.hypot(end.x - start.x, end.y - start.y);

    if (dist < 18) {
      await runPhoneAction(`Tap (${end.x}, ${end.y})`, () =>
        isIos
          ? api.iosTap({ udid: activeSerial, x: end.x, y: end.y })
          : api.androidTap({ serial: activeSerial, x: end.x, y: end.y })
      );
    } else {
      await runPhoneAction(`Swipe (${start.x},${start.y}) → (${end.x},${end.y})`, () =>
        isIos
          ? api.iosSwipe({
            udid: activeSerial,
            x1: start.x,
            y1: start.y,
            x2: end.x,
            y2: end.y,
            durationMs: 260
          })
          : api.androidSwipe({
            serial: activeSerial,
            x1: start.x,
            y1: start.y,
            x2: end.x,
            y2: end.y,
            durationMs: 280
          })
      );
    }
  };

  const handleQuickSwipe = async (direction: 'up' | 'down' | 'left' | 'right') => {
    if (!activeCanInteract) return;
    const w = activeW;
    const h = activeH;
    const cx = Math.round(w / 2);
    const cy = Math.round(h / 2);
    const coords =
      direction === 'up'
        ? { x1: cx, y1: Math.round(h * 0.72), x2: cx, y2: Math.round(h * 0.28) }
        : direction === 'down'
          ? { x1: cx, y1: Math.round(h * 0.28), x2: cx, y2: Math.round(h * 0.72) }
          : direction === 'left'
            ? { x1: Math.round(w * 0.82), y1: cy, x2: Math.round(w * 0.18), y2: cy }
            : { x1: Math.round(w * 0.18), y1: cy, x2: Math.round(w * 0.82), y2: cy };

    await runPhoneAction(`Swipe ${direction}`, () =>
      isIos
        ? api.iosSwipe({ udid: activeSerial, ...coords, durationMs: 240 })
        : api.androidSwipe({ serial: activeSerial, ...coords, durationMs: 260 })
    );
  };

  const handleSendText = async (submit = false) => {
    if (!activeCanInteract || !remoteText.trim()) return;
    const textToSend = remoteText;
    await runPhoneAction('Text sent to phone', () =>
      isIos
        ? api.iosText({ udid: activeSerial, text: textToSend, submit })
        : api.androidText({ serial: activeSerial, text: textToSend, submit })
    );
    setRemoteText('');
  };

  const handleInspectLayout = async () => {
    if (!activeCanInteract) return;
    setLoadingLayout(true);
    setErrorMessage('');
    try {
      const res = isIos
        ? await api.getIosLayout(activeSerial)
        : await api.getAndroidLayout(activeSerial);
      setActiveWindow(res.activeWindow || '');
      setLayoutElements(res.elements || []);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to read phone UI layout');
    } finally {
      setLoadingLayout(false);
    }
  };

  const deviceHubUrl = status?.deviceHubUrl || 'http://127.0.0.1:8765';

  return (
    <div className="tab-page snap-hacker-shell" dir="ltr">
      <div className="snap-cmd-banner">
        <div className="snap-cmd-prompt">
          <span>root@snap-ops:~/modules/snapchat#</span>
          <span style={{ color: '#eafff0' }}>./snap_autopilot --target={platform} --live</span>
          <span className="snap-cmd-cursor" />
        </div>
        <div className="snap-cmd-badges">
          <span className={`snap-cmd-chip ${activeCanInteract ? '' : 'is-red'}`}>
            SYS: {activeCanInteract ? 'ONLINE' : 'OFFLINE'}
          </span>
          <span className="snap-cmd-chip is-amber">
            TARGET: {isIos ? 'IOS_WDA' : 'ANDROID_ADB'}
          </span>
          <span className="snap-cmd-chip is-red">
            PURGED: {cleanupState?.totalRemovedCount ?? cleanupState?.removedHistory.length ?? 0}
          </span>
        </div>
      </div>

      <section className="card">
        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div className="toolbar-group">
              <button
                type="button"
                className={`btn btn-sm ${platform === 'android' ? 'btn-primary' : ''}`}
                onClick={() => {
                  setPlatform('android');
                  setLayoutElements([]);
                  setActiveWindow('');
                }}
              >
                <Smartphone size={13} />
                <span>Android ({status?.online ? 'ONLINE' : 'OFFLINE'})</span>
              </button>
              <button
                type="button"
                className={`btn btn-sm ${platform === 'ios' ? 'btn-primary' : ''}`}
                onClick={() => {
                  setPlatform('ios');
                  setViewMode('adb_interactive');
                  setLayoutElements([]);
                  setActiveWindow('');
                }}
              >
                <Smartphone size={13} />
                <span>iPhone iOS ({iosStatus?.online ? 'ONLINE' : 'OFFLINE'})</span>
              </button>
            </div>
            {isIos && iosStatus?.online && !iosStatus.wdaRunning && (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={busyAction}
                  onClick={() =>
                    void runPhoneAction('WDA daemon started on iPhone', () =>
                      api.startIosWda(iosStatus.udid || undefined)
                    )
                  }
                >
                  <Power size={13} />
                  <span>{busyAction ? 'STARTING_WDA…' : 'START_WDA_DAEMON'}</span>
                </button>
              )}
              {isIos && iosStatus?.online && iosStatus.wdaRunning && (
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  disabled={busyAction}
                  onClick={() =>
                    void runPhoneAction('WDA daemon stopped', () =>
                      api.stopIosWda(iosStatus.udid || undefined)
                    )
                  }
                >
                  <Power size={13} />
                  <span>{busyAction ? 'STOPPING_WDA…' : 'STOP_WDA'}</span>
              </button>
            )}
          </div>

          {!isIos && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={scanningWifi}
                  onClick={() => {
                    setScanningWifi(true);
                    setErrorMessage('');
                    void api
                      .discoverAndroidWifi()
                      .then((res) => setWifiDevices(res.devices || []))
                      .catch((err) => setErrorMessage(err instanceof Error ? err.message : 'Wi-Fi scan failed'))
                      .finally(() => setScanningWifi(false));
                  }}
                >
                  <RefreshCw size={13} />
                  <span>{scanningWifi ? 'SCANNING_MDNS…' : 'SCAN_WIRELESS_ADB'}</span>
                </button>
                <input
                  type="text"
                  className="input"
                  style={{ flex: 1, minWidth: 190 }}
                  placeholder="ADB_WIFI IP:PORT (e.g. 192.168.1.4:38473)"
                  value={adbWifiAddr}
                  onChange={(e) => setAdbWifiAddr(e.target.value)}
                />
                <input
                  type="text"
                  className="input"
                  style={{ width: 140 }}
                  placeholder="PAIR_CODE (opt)"
                  value={adbPairCode}
                  onChange={(e) => setAdbPairCode(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={busyAction || !adbWifiAddr.trim()}
                  onClick={() =>
                    void runPhoneAction(
                      adbPairCode.trim() ? `ADB Paired ${adbWifiAddr}` : `ADB Connected ${adbWifiAddr}`,
                      async () => {
                        const res = await api.connectAndroidWifi(adbWifiAddr.trim(), adbPairCode.trim() || undefined);
                        if (res.paired) setAdbPairCode('');
                      }
                    )
                  }
                >
                  <span>{adbPairCode.trim() ? 'ADB_PAIR' : 'ADB_CONNECT'}</span>
                </button>
              </div>

              {wifiDevices.length > 0 && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <span className="field-hint" style={{ fontSize: 11 }}>
                    DISCOVERED_WIRELESS_ADB:
                  </span>
                  {wifiDevices.map((dev) => (
                    <div
                      key={`${dev.type}:${dev.address}`}
                      className="snap-cmd-chip"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '4px 8px'
                      }}
                    >
                      <span>
                        {dev.type === 'pairing' ? '[PAIR]' : '[TLS]'} {dev.address}
                      </span>
                      <button
                        type="button"
                        className={`btn btn-sm ${dev.type === 'connect' ? 'btn-primary' : ''}`}
                        style={{ padding: '2px 8px', fontSize: 11 }}
                        disabled={busyAction}
                        onClick={() => {
                          setAdbWifiAddr(dev.address);
                          if (dev.type === 'connect') {
                            void runPhoneAction(`ADB Connected ${dev.address}`, () =>
                              api.connectAndroidWifi(dev.address)
                            );
                          } else if (adbPairCode.trim()) {
                            void runPhoneAction(`ADB Paired ${dev.address}`, async () => {
                              const res = await api.connectAndroidWifi(dev.address, adbPairCode.trim());
                              if (res.paired) setAdbPairCode('');
                            });
                          }
                        }}
                      >
                        {dev.type === 'connect' ? 'CONNECT' : adbPairCode.trim() ? 'PAIR_NOW' : 'SELECT_PAIR'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="stats-row comments-stats-row">
            <div className="stat-box">
              <div className="stat-label">{isIos ? 'iPhone Device' : 'Android Phone'}</div>
              <div className="stat-value" style={{ fontSize: 18 }}>
                {loadingStatus ? 'Checking…' : activeOnline ? 'Online' : 'Offline'}
              </div>
              <div className="field-hint">
                {isIos
                  ? iosStatus?.udid
                    ? `${iosStatus.name || iosStatus.model} · iOS ${iosStatus.iosVersion || '18'}`
                    : 'No iPhone connected'
                  : status?.serial
                    ? `${status.serial} · Android ${status.androidVersion || '36'}`
                    : 'No device connected'}
              </div>
            </div>

            <div className="stat-box">
              <div className="stat-label">Snapchat App</div>
              <div className="stat-value" style={{ fontSize: 18 }}>
                {(isIos ? iosStatus?.snapchatInstalled : status?.snapchatInstalled) ? 'Installed' : 'Not Installed'}
              </div>
              <div className="field-hint">
                {isIos
                  ? iosStatus?.activeApp || 'com.toyopagroup.picaboo'
                  : status?.currentFocus
                    ? status.currentFocus.split('/')[0]
                    : 'com.snapchat.android'}
              </div>
            </div>

            <div className="stat-box">
              <div className="stat-label">{isIos ? 'WDA Control & Stream' : 'Live Video Mirror'}</div>
              <div className="stat-value" style={{ fontSize: 18 }}>
                {isIos
                  ? iosStatus?.wdaRunning
                    ? 'WDA Ready'
                    : iosStatus?.tunneldOnline
                      ? 'Tunnel Ready'
                      : 'Offline'
                  : status?.deviceHubOnline
                    ? 'Device Hub Ready'
                    : 'Offline'}
              </div>
              <div className="field-hint">
                {isIos ? iosStatus?.wdaUrl || 'Port 8100 / MJPEG 9100' : deviceHubUrl}
              </div>
            </div>

            <div className="stat-box">
              <div className="stat-label">Display</div>
              <div className="stat-value" style={{ fontSize: 18 }}>
                {`${activeW}×${activeH}`}
              </div>
              <div className="field-hint">
                {isIos ? `Scale @${iosStatus?.scale || 3}x · USB Tunnel` : 'WHPX + Host GPU accelerated'}
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="workspace">
        {/* Main Column: Live Embedded Android Phone */}
        <div className="col-main">
          <section className="card">
            <div className="card-header">
              <div className="card-title-group">
                <span
                  className="step-badge"
                  style={{ background: '#eab308', color: '#111827' }}
                >
                  <Ghost size={14} />
                </span>
                <div>
                  <h2 className="card-title">
                    {isIos ? '[01] LIVE_VIEWPORT // IOS_WDA' : '[01] LIVE_VIEWPORT // ANDROID_ADB'}
                  </h2>
                  <p className="card-desc">
                    {isIos
                      ? 'Real-time iPhone mirror stream & WDA touch injection.'
                      : 'Live Android viewport & interactive ADB touch proxy.'}
                  </p>
                </div>
              </div>

              {!isIos && (
                <div className="toolbar-group">
                  <button
                    type="button"
                    className={`btn btn-sm ${viewMode === 'device_hub' ? 'btn-primary' : ''}`}
                    onClick={() => setViewMode('device_hub')}
                  >
                    <Monitor size={13} />
                    <span>VIDEO_STREAM (HUB)</span>
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${viewMode === 'adb_interactive' ? 'btn-primary' : ''}`}
                    onClick={() => setViewMode('adb_interactive')}
                  >
                    <Smartphone size={13} />
                    <span>ADB_INTERACTIVE</span>
                  </button>
                </div>
              )}
            </div>

            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {(errorMessage || actionMessage) && (
                <div
                  className={`banner ${errorMessage ? 'banner-warn' : 'banner-info'}`}
                  style={{ padding: '8px 12px', fontSize: 12.5 }}
                >
                  {errorMessage || actionMessage}
                </div>
              )}

              {!isIos && viewMode === 'device_hub' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div className="browser-toolbar">
                    <div className="browser-url-pill">
                      <Monitor size={13} style={{ flexShrink: 0 }} />
                      <span>{deviceHubUrl} — Click Mirror next to target device to start stream</span>
                    </div>
                    <div className="toolbar-group" style={{ flexShrink: 0 }}>
                      {!status?.deviceHubOnline && (
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          disabled={busyAction}
                          onClick={() =>
                            void runPhoneAction('Starting Device Hub…', async () => {
                              await api.startDeviceHub();
                              window.setTimeout(() => setIframeKey((k) => k + 1), 2000);
                            })
                          }
                        >
                          <Power size={13} />
                          <span>START_HUB</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setIframeKey((k) => k + 1)}
                        title="Reload embedded Device Hub"
                      >
                        <RefreshCw size={13} />
                        <span>RELOAD</span>
                      </button>
                      <a
                        href={deviceHubUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-sm"
                        style={{ textDecoration: 'none' }}
                      >
                        <ExternalLink size={13} />
                        <span>DETACH</span>
                      </a>
                    </div>
                  </div>

                  {status?.deviceHubOnline ? (
                    <div
                      style={{
                        borderRadius: 'var(--radius-md)',
                        border: '1px solid var(--border-subtle)',
                        overflow: 'hidden',
                        background: '#0b0f19',
                        height: 680
                      }}
                    >
                      <iframe
                        key={iframeKey}
                        src={deviceHubUrl}
                        title="Android Device Hub Live Mirror"
                        style={{ width: '100%', height: '100%', border: 'none' }}
                        allow="clipboard-read; clipboard-write"
                      />
                    </div>
                  ) : (
                    <div className="empty-state" style={{ padding: '42px 20px' }}>
                      <Monitor size={28} />
                      <div style={{ fontSize: 14, fontWeight: 700 }}>DEVICE_HUB_OFFLINE</div>
                      <span style={{ fontSize: 12.5 }}>
                        Click &quot;START_HUB&quot; or switch to &quot;ADB_INTERACTIVE&quot;.
                      </span>
                      <div className="toolbar-group" style={{ marginTop: 8 }}>
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          disabled={busyAction}
                          onClick={() =>
                            void runPhoneAction('Starting Device Hub…', async () => {
                              await api.startDeviceHub();
                              window.setTimeout(() => setIframeKey((k) => k + 1), 2200);
                            })
                          }
                        >
                          <Power size={13} />
                          <span>START_HUB</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setViewMode('adb_interactive')}
                        >
                          <span>SWITCH_TO_ADB</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div className="browser-toolbar">
                    <div className="browser-url-pill">
                      <Smartphone size={13} style={{ flexShrink: 0 }} />
                      <span>
                        {activeOnline
                          ? `${activeSerial} — Click or swipe viewport to inject touch`
                          : isIos
                            ? 'IPHONE_OFFLINE'
                            : 'ANDROID_OFFLINE'}
                      </span>
                    </div>
                    {activeOnline && (
                      <div className="toolbar-group" style={{ flexShrink: 0 }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setLiveFeed((v) => !v)}
                        >
                          {liveFeed ? <Pause size={13} /> : <Play size={13} />}
                          <span>{liveFeed ? 'PAUSE_FEED' : 'LIVE_FEED'}</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={fetchNextFrame}
                          title="Refresh screen now"
                        >
                          <RefreshCw size={13} />
                        </button>
                      </div>
                    )}
                  </div>

                  <div
                    className="browser-viewport-box"
                    style={{
                      display: 'flex',
                      justifyContent: 'center',
                      alignItems: 'center',
                      padding: 14,
                      background: '#0b0f19',
                      minHeight: 540
                    }}
                  >
                    {!activeOnline ? (
                      <div className="empty-state" style={{ color: '#e5e7eb' }}>
                        <Smartphone size={28} />
                        <div style={{ fontSize: 14, fontWeight: 700 }}>
                          {isIos ? 'NO_IPHONE_USB_LINK' : 'NO_ANDROID_TARGET_LINKED'}
                        </div>
                        {!isIos && (
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            disabled={busyAction}
                            onClick={() =>
                              void runPhoneAction('Starting Android Emulator…', () =>
                                api.startAndroidEmulator('medium_phone')
                              )
                            }
                          >
                            <Power size={13} />
                            <span>BOOT_EMULATOR</span>
                          </button>
                        )}
                      </div>
                    ) : frameSrc ? (
                      <img
                        src={frameSrc}
                        alt="Live Phone Viewport"
                        draggable={false}
                        onPointerDown={handleScreenPointerDown}
                        onPointerUp={(e) => void handleScreenPointerUp(e)}
                        style={{
                          maxHeight: 620,
                          width: 'auto',
                          maxWidth: '100%',
                          borderRadius: 20,
                          border: '3px solid #334155',
                          cursor: 'pointer',
                          userSelect: 'none',
                          touchAction: 'none'
                        }}
                      />
                    ) : (
                      <div className="empty-state" style={{ color: '#e5e7eb' }}>
                        <RefreshCw size={22} />
                        <span>CAPTURING_FRAMEBUFFER…</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Hardware Keys & Quick Swipes */}
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 6,
                  paddingTop: 4,
                  borderTop: '1px solid var(--border-subtle)'
                }}
              >
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={!activeCanInteract || busyAction}
                  onClick={() =>
                    void runPhoneAction('Back', () =>
                      isIos
                        ? api.iosKey({ udid: activeSerial, keycode: 'KEYCODE_BACK' })
                        : api.androidKey({ serial: activeSerial, keycode: 'KEYCODE_BACK' })
                    )
                  }
                >
                  <Undo2 size={13} />
                  <span>BACK</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={!activeCanInteract || busyAction}
                  onClick={() =>
                    void runPhoneAction('Home', () =>
                      isIos
                        ? api.iosKey({ udid: activeSerial, keycode: 'KEYCODE_HOME' })
                        : api.androidKey({ serial: activeSerial, keycode: 'KEYCODE_HOME' })
                    )
                  }
                >
                  <Home size={13} />
                  <span>HOME</span>
                </button>
                {!isIos && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={!activeCanInteract || busyAction}
                    onClick={() =>
                      void runPhoneAction('Recents', () =>
                        api.androidKey({ serial: activeSerial, keycode: 'KEYCODE_APP_SWITCH' })
                      )
                    }
                  >
                    <Layers size={13} />
                    <span>RECENTS</span>
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={!activeCanInteract || busyAction}
                  onClick={() => void handleQuickSwipe('up')}
                >
                  <ArrowUp size={13} />
                  <span>SWIPE_UP</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={!activeCanInteract || busyAction}
                  onClick={() => void handleQuickSwipe('down')}
                >
                  <ArrowDown size={13} />
                  <span>SWIPE_DOWN</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={!activeCanInteract || busyAction}
                  onClick={() => void handleQuickSwipe('left')}
                >
                  <ArrowLeft size={13} />
                  <span>LEFT</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={!activeCanInteract || busyAction}
                  onClick={() => void handleQuickSwipe('right')}
                >
                  <ArrowRight size={13} />
                  <span>RIGHT</span>
                </button>
              </div>

              {/* Remote Text Input Bar */}
              <div className="browser-remote-bar">
                <input
                  type="text"
                  className="input"
                  placeholder="Inject text payload into focused device field..."
                  value={remoteText}
                  onChange={(e) => setRemoteText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleSendText(true);
                  }}
                />
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={!activeCanInteract || busyAction || !remoteText.trim()}
                  onClick={() => void handleSendText(false)}
                >
                  <Send size={13} />
                  <span>INJECT</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={!activeCanInteract || busyAction}
                  onClick={() =>
                    void runPhoneAction('Enter', () =>
                      isIos
                        ? api.iosKey({ udid: activeSerial, keycode: 'KEYCODE_ENTER' })
                        : api.androidKey({ serial: activeSerial, keycode: 'KEYCODE_ENTER' })
                    )
                  }
                >
                  <CornerDownLeft size={13} />
                  <span>ENTER</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={!activeCanInteract || busyAction}
                  onClick={() =>
                    void runPhoneAction('Backspace', () =>
                      isIos
                        ? api.iosKey({ udid: activeSerial, keycode: 'KEYCODE_DEL' })
                        : api.androidKey({ serial: activeSerial, keycode: 'KEYCODE_DEL' })
                    )
                  }
                >
                  <Delete size={13} />
                  <span>DEL</span>
                </button>
              </div>
            </div>
          </section>
        </div>

        {/* Side Column: Snapchat Actions & Live Screen Elements */}
        <div className="col-side">
          {/* Unresponsive Friend Cleanup Automation Card */}
          <section className="card">
            <div className="card-header">
              <div className="card-title-group">
                <span className="step-badge" style={{ background: '#dc2626', color: '#fff' }}>
                  <UserMinus size={14} />
                </span>
                <div>
                  <h3 className="card-title">[02] AUTO_PURGE // RECENTLY_ADDED</h3>
                  <p className="card-desc">
                    Scans profiles, detects SNAP/ADDED state, opens menu (⋮) → ADDED → YES, and auto-recovers.
                  </p>
                </div>
              </div>
              <span
                className={`badge ${cleanupState?.runtime.status === 'running'
                    ? 'badge-posted'
                    : cleanupState?.runtime.status === 'error'
                      ? 'badge-skipped'
                      : ''
                  }`}
              >
                {String(cleanupState?.runtime.status || 'idle').toUpperCase()}
              </span>
            </div>

            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="stats-row" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
                <div className="stat-box" style={{ padding: '8px 10px' }}>
                  <div className="stat-label">PURGED (SESSION)</div>
                  <div className="stat-value" style={{ fontSize: 20, color: '#ff2a4b' }}>
                    {cleanupState?.runtime.removedCount ?? 0}
                  </div>
                  <div className="field-hint">
                    TOTAL_LOG: {cleanupState?.totalRemovedCount ?? cleanupState?.removedHistory.length ?? 0}
                  </div>
                </div>
                <div className="stat-box" style={{ padding: '8px 10px' }}>
                  <div className="stat-label">SCANNED</div>
                  <div className="stat-value" style={{ fontSize: 20, color: '#00ff66' }}>
                    {cleanupState?.runtime.inspectedCount ?? 0}
                  </div>
                  <div className="field-hint">CURRENT_RUN</div>
                </div>
                <div className="stat-box" style={{ padding: '8px 10px' }}>
                  <div className="stat-label">SKIPPED</div>
                  <div className="stat-value" style={{ fontSize: 20, color: '#ffb000' }}>
                    {cleanupState?.runtime.skippedCount ?? 0}
                  </div>
                  <div className="field-hint">MUTUAL_FRIENDS</div>
                </div>
              </div>

              {cleanupState?.runtime.currentTarget && (
                <div className="banner banner-info" style={{ padding: '6px 10px', fontSize: 12 }}>
                  ACTIVE_TARGET: <strong>{cleanupState.runtime.currentTarget}</strong>
                </div>
              )}

              {cleanupState?.runtime.lastError && (
                <div className="banner banner-danger" style={{ padding: '6px 10px', fontSize: 12 }}>
                  ERR: {cleanupState.runtime.lastError}
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                <div className="field-group">
                  <label className="field-label" style={{ fontSize: 11.5 }}>
                    MAX_REMOVE (0 = UNLIMITED)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    className="input"
                    disabled={cleanupRunning}
                    value={cleanupState?.settings.maxRemovePerRun ?? 0}
                    onChange={(e) =>
                      void handleCleanupSettingChange({
                        maxRemovePerRun: Math.max(0, Number(e.target.value) || 0)
                      })
                    }
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" style={{ fontSize: 11.5 }}>
                    DELAY_SEC
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    className="input"
                    disabled={cleanupRunning}
                    value={cleanupState?.settings.delaySeconds ?? 1}
                    onChange={(e) =>
                      void handleCleanupSettingChange({
                        delaySeconds: Math.max(0, Number(e.target.value) || 0)
                      })
                    }
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" style={{ fontSize: 11.5 }}>
                    MAX_SCROLLS
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    className="input"
                    disabled={cleanupRunning}
                    value={cleanupState?.settings.maxScrolls ?? 15}
                    onChange={(e) =>
                      void handleCleanupSettingChange({
                        maxScrolls: Math.max(1, Number(e.target.value) || 15)
                      })
                    }
                  />
                </div>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  disabled={cleanupRunning}
                  checked={Boolean(cleanupState?.settings.dryRun)}
                  onChange={(e) => void handleCleanupSettingChange({ dryRun: e.target.checked })}
                />
                <span>DRY_RUN_MODE (Capture usernames without removing)</span>
              </label>

              <div className="toolbar-group" style={{ flexWrap: 'wrap' }}>
                {!cleanupRunning ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ flex: 1, justifyContent: 'center' }}
                    disabled={!activeCanInteract || busyCleanup}
                    onClick={() => void handleStartCleanup()}
                  >
                    <Play size={14} />
                    <span>{busyCleanup ? 'EXEC_STARTING…' : 'EXEC ./START_PURGE'}</span>
                  </button>
                ) : (
                  <>
                    {cleanupState?.runtime.status === 'paused' ? (
                      <button
                        type="button"
                        className="btn btn-primary"
                        style={{ flex: 1, justifyContent: 'center' }}
                        onClick={() =>
                          void api.resumeSnapchatCleanup().then(setCleanupState)
                        }
                      >
                        <Play size={14} />
                        <span>RESUME</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn"
                        style={{ flex: 1, justifyContent: 'center' }}
                        onClick={() =>
                          void api.pauseSnapchatCleanup().then(setCleanupState)
                        }
                      >
                        <Pause size={14} />
                        <span>PAUSE</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-danger"
                      style={{ flex: 1, justifyContent: 'center' }}
                      onClick={() =>
                        void api.stopSnapchatCleanup().then(setCleanupState)
                      }
                    >
                      <Square size={14} />
                      <span>ABORT [ESC]</span>
                    </button>
                  </>
                )}
              </div>
              <div className="field-hint">
                Open <strong>RECENTLY ADDED</strong> in Snapchat or start from Chat/Add Friends for auto-navigation.
              </div>
            </div>
          </section>

          {/* Touch Capturing & Learn Workflow Card */}
          <section className="card">
            <div className="card-header">
              <div className="card-title-group">
                <span className="step-badge" style={{ background: '#7c3aed', color: '#fff' }}>
                  <CircleDot size={14} />
                </span>
                <div>
                  <h3 className="card-title">[03] MACRO_RECORDER // COORD_LEARNER</h3>
                  <p className="card-desc">
                    Capture live touch coordinates, bind UI targets, or replay saved automation macros.
                  </p>
                </div>
              </div>
              {recorderState?.recording && (
                <span className="badge badge-skipped">
                  <span className="status-dot pulse" />
                  <span>REC ●</span>
                </span>
              )}
            </div>

            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="toolbar-group">
                {!recorderState?.recording ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ flex: 1, justifyContent: 'center' }}
                    disabled={!activeCanInteract || busyRecorder}
                    onClick={() => {
                      setBusyRecorder(true);
                      void api
                        .startRecorder(activeSerial, platform)
                        .then(setRecorderState)
                        .catch((err) => setErrorMessage(err?.message || 'Unable to start recorder'))
                        .finally(() => setBusyRecorder(false));
                    }}
                  >
                    <CircleDot size={14} />
                    <span>START_CAPTURE</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-danger"
                    style={{ flex: 1, justifyContent: 'center' }}
                    onClick={() => {
                      void api.stopRecorder().then(setRecorderState);
                    }}
                  >
                    <Square size={14} />
                    <span>STOP_REC ({recorderState.steps.length})</span>
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  disabled={!recorderState?.steps.length || recorderState?.recording}
                  onClick={() => void api.clearRecorderSteps().then(setRecorderState)}
                  title="Clear captured steps"
                >
                  <Trash2 size={13} />
                </button>
              </div>

              {recorderState?.recording && (
                <div className="banner banner-info" style={{ padding: '6px 10px', fontSize: 12 }}>
                  SENSOR_ARMED ({recorderState.touchDeviceName || 'Web UI'}): Tap on phone or viewport to capture coordinates.
                </div>
              )}

              {/* Learned Snapchat Points Summary */}
              {cleanupState?.learnedPoints &&
                (cleanupState.learnedPoints.avatarTapX !== null ||
                  cleanupState.learnedPoints.threeDots ||
                  cleanupState.learnedPoints.addedBtn ||
                  cleanupState.learnedPoints.yesBtn) && (
                  <div
                    style={{
                      padding: '8px 10px',
                      borderRadius: 8,
                      border: '1px solid var(--border-subtle)',
                      background: 'var(--bg-surface-subtle)',
                      fontSize: 11.5,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong>LEARNED_ANCHOR_COORDS:</strong>
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        onClick={() => void api.clearSnapchatLearnedPoints().then(setCleanupState)}
                      >
                        CLEAR
                      </button>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {cleanupState.learnedPoints.avatarTapX !== null && (
                        <span className="badge">AVATAR_X: {cleanupState.learnedPoints.avatarTapX}</span>
                      )}
                      {cleanupState.learnedPoints.threeDots && (
                        <span className="badge">
                          ⋮: ({cleanupState.learnedPoints.threeDots.x}, {cleanupState.learnedPoints.threeDots.y})
                        </span>
                      )}
                      {cleanupState.learnedPoints.addedBtn && (
                        <span className="badge">
                          ADDED: ({cleanupState.learnedPoints.addedBtn.x}, {cleanupState.learnedPoints.addedBtn.y})
                        </span>
                      )}
                      {cleanupState.learnedPoints.yesBtn && (
                        <span className="badge">
                          YES: ({cleanupState.learnedPoints.yesBtn.x}, {cleanupState.learnedPoints.yesBtn.y})
                        </span>
                      )}
                    </div>
                  </div>
                )}

              {/* Captured Steps List */}
              {recorderState && recorderState.steps.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 240, overflowY: 'auto' }}>
                  {recorderState.steps.map((step, idx) => (
                    <div
                      key={step.id}
                      style={{
                        padding: '6px 8px',
                        borderRadius: 8,
                        border: '1px solid var(--border-subtle)',
                        background: 'var(--bg-surface-subtle)',
                        fontSize: 11.5,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                        <span style={{ fontWeight: 600 }}>
                          #{idx + 1} · {step.label}
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <span className="badge" style={{ fontSize: 10 }}>
                            {step.source === 'phone_touch' ? 'HW_TOUCH' : 'WEB_UI'}
                          </span>
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost"
                            onClick={() => void api.removeRecorderStep(step.id).then(setRecorderState)}
                            style={{ padding: '2px 5px' }}
                          >
                            ×
                          </button>
                        </div>
                      </div>
                      {step.type === 'tap' && step.x !== undefined && step.y !== undefined && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                          <span style={{ color: 'var(--text-secondary)', fontSize: 10.5 }}>BIND_TARGET:</span>
                          {(
                            [
                              ['avatarTapX', 'AVATAR'],
                              ['threeDots', '⋮'],
                              ['addedBtn', 'ADDED'],
                              ['yesBtn', 'YES']
                            ] as const
                          ).map(([role, title]) => (
                            <button
                              key={role}
                              type="button"
                              className="btn btn-sm"
                              style={{ fontSize: 10, padding: '2px 6px' }}
                              onClick={() =>
                                void api
                                  .teachSnapchatPoint({ role, x: step.x!, y: step.y! })
                                  .then((st) => {
                                    setCleanupState(st);
                                    setActionMessage(`Learned anchor: ${title}`);
                                  })
                              }
                            >
                              {title}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Save Workflow Bar */}
              {recorderState && recorderState.steps.length > 0 && (
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    type="text"
                    className="input"
                    placeholder="MACRO_NAME (e.g. purge_loop)..."
                    value={workflowName}
                    onChange={(e) => setWorkflowName(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => {
                      void api
                        .saveRecorderWorkflow(workflowName)
                        .then((st) => {
                          setRecorderState(st);
                          setWorkflowName('');
                          setActionMessage('Macro saved');
                        })
                        .catch((err) => setErrorMessage(err?.message || 'Unable to save workflow'));
                    }}
                  >
                    <Save size={13} />
                    <span>SAVE</span>
                  </button>
                </div>
              )}

              {/* Saved Workflows List */}
              {recorderState && recorderState.workflows.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, borderTop: '1px solid var(--border-subtle)', paddingTop: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: 12 }}>SAVED_MACROS ({recorderState.workflows.length})</strong>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11.5 }}>
                      <span>LOOPS:</span>
                      <input
                        type="number"
                        min={1}
                        max={200}
                        className="input"
                        style={{ width: 58, padding: '2px 6px', fontSize: 12 }}
                        value={repeatCount}
                        onChange={(e) => setRepeatCount(Math.max(1, Number(e.target.value) || 1))}
                      />
                    </div>
                  </div>
                  {recorderState.workflows.map((wf) => {
                    const isThisReplaying =
                      recorderState.replay.status === 'running' && recorderState.replay.workflowId === wf.id;
                    return (
                      <div
                        key={wf.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          padding: '6px 8px',
                          borderRadius: 8,
                          border: '1px solid var(--border-subtle)',
                          background: 'var(--bg-surface-subtle)',
                          fontSize: 12
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600 }}>{wf.name}</div>
                          <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                            {wf.steps.length} steps
                            {isThisReplaying
                              ? ` · LOOP ${recorderState.replay.currentLoop}/${recorderState.replay.totalLoops}`
                              : ''}
                          </div>
                        </div>
                        <div className="toolbar-group" style={{ flexShrink: 0 }}>
                          {isThisReplaying ? (
                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              onClick={() => void api.stopRecorderReplay().then(setRecorderState)}
                            >
                              <Square size={12} />
                              <span>STOP</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              disabled={!activeCanInteract || recorderState.replay.status === 'running'}
                              onClick={() =>
                                void api
                                  .startRecorderReplay({
                                    workflowId: wf.id,
                                    serial: activeSerial,
                                    platform,
                                    repeatCount
                                  })
                                  .then(setRecorderState)
                              }
                            >
                              <Play size={12} />
                              <span>EXEC</span>
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost"
                            disabled={isThisReplaying}
                            onClick={() => void api.deleteRecorderWorkflow(wf.id).then(setRecorderState)}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">[04] DEVICE_EXEC // QUICK_CMDS</h3>
                <p className="card-desc">Launch Snapchat &amp; hardware key injections</p>
              </div>
            </div>
            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button
                type="button"
                className="btn btn-primary"
                style={{ justifyContent: 'center', background: '#eab308', borderColor: '#ca8a04', color: '#111827', fontWeight: 700 }}
                disabled={!activeOnline || busyAction}
                onClick={() =>
                  void runPhoneAction('Opening Snapchat…', () =>
                    isIos ? api.launchIosSnapchat(activeSerial) : api.launchSnapchat(activeSerial)
                  )
                }
              >
                <Ghost size={16} />
                <span>LAUNCH_SNAPCHAT ({isIos ? 'iOS' : 'ANDROID'})</span>
              </button>

              {!isIos && (
                <button
                  type="button"
                  className="btn"
                  style={{ justifyContent: 'center' }}
                  disabled={!status?.online || busyAction}
                  onClick={() =>
                    void runPhoneAction('Opening Snapchat in Play Store…', () =>
                      api.openSnapchatPlayStore(activeSerial)
                    )
                  }
                >
                  <Store size={15} />
                  <span>OPEN_PLAY_STORE</span>
                </button>
              )}

              {!isIos && !status?.online && (
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ justifyContent: 'center' }}
                  disabled={busyAction}
                  onClick={() =>
                    void runPhoneAction('Starting Android Emulator…', () =>
                      api.startAndroidEmulator('medium_phone')
                    )
                  }
                >
                  <Power size={15} />
                  <span>BOOT_EMULATOR</span>
                </button>
              )}

              {!isIos && !status?.deviceHubOnline && (
                <button
                  type="button"
                  className="btn"
                  style={{ justifyContent: 'center' }}
                  disabled={busyAction}
                  onClick={() =>
                    void runPhoneAction('Starting Device Hub…', () => api.startDeviceHub())
                  }
                >
                  <Monitor size={15} />
                  <span>START_DEVICE_HUB</span>
                </button>
              )}

              {isIos && iosStatus?.online && !iosStatus.wdaRunning && (
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ justifyContent: 'center' }}
                  disabled={busyAction}
                  onClick={() =>
                    void runPhoneAction('WDA daemon started on iPhone', () => api.startIosWda(activeSerial))
                  }
                >
                  <Power size={15} />
                  <span>{busyAction ? 'STARTING_WDA…' : 'START_WDA_DAEMON'}</span>
                </button>
              )}
              {isIos && iosStatus?.online && iosStatus.wdaRunning && (
                <button
                  type="button"
                  className="btn btn-danger"
                  style={{ justifyContent: 'center' }}
                  disabled={busyAction}
                  onClick={() =>
                    void runPhoneAction('WDA daemon stopped', () =>
                      api.stopIosWda(activeSerial)
                    )
                  }
                >
                  <Power size={15} />
                  <span>{busyAction ? 'STOPPING_WDA…' : 'STOP_WDA_DAEMON'}</span>
                </button>
              )}

              <button
                type="button"
                className="btn btn-ghost"
                style={{ justifyContent: 'center' }}
                onClick={() => void refreshStatus()}
              >
                <RefreshCw size={14} />
                <span>REFRESH_STATUS</span>
              </button>
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">[05] UI_DOM // VISION_TREE</h3>
                <p className="card-desc">
                  {activeWindow ? `ACTIVE_WINDOW: ${activeWindow}` : 'Dump live accessibility hierarchy & tap nodes'}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                disabled={!activeCanInteract || loadingLayout}
                onClick={() => void handleInspectLayout()}
              >
                <RefreshCw size={13} />
                <span>{loadingLayout ? 'SCANNING…' : 'SCAN_DOM'}</span>
              </button>
            </div>

            <div className="card-body">
              {layoutElements.length === 0 ? (
                <div className="empty-state" style={{ padding: '20px 12px' }}>
                  <Smartphone size={20} />
                  <span style={{ fontSize: 12.5 }}>
                    Click &quot;SCAN_DOM&quot; to dump visible accessibility nodes &amp; tap targets.
                  </span>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 420, overflowY: 'auto' }}>
                  {layoutElements.map((el, idx) => {
                    const label = el.text || el.contentDesc || el.resourceId.split('/').pop() || `Element #${idx + 1}`;
                    const clickable = el.interactions.includes('CLICKABLE');
                    return (
                      <div
                        key={`${el.bounds}-${idx}`}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          padding: '6px 10px',
                          borderRadius: 8,
                          border: '1px solid var(--border-subtle)',
                          background: 'var(--bg-surface-subtle)',
                          fontSize: 12
                        }}
                      >
                        <div style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{label}</div>
                          <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                            ({el.x}, {el.y}) {el.interactions.join(', ')}
                          </div>
                        </div>
                        <button
                          type="button"
                          className={`btn btn-sm ${clickable ? 'btn-primary' : ''}`}
                          style={{ flexShrink: 0 }}
                          disabled={busyAction}
                          onClick={() =>
                            void runPhoneAction(`Tap "${label}"`, () =>
                              isIos
                                ? api.iosTap({ udid: activeSerial, x: el.x, y: el.y })
                                : api.androidTap({ serial: activeSerial, x: el.x, y: el.y })
                            )
                          }
                        >
                          TAP
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Removed Accounts History & Live Logs */}
      <div
        style={{
          maxWidth: 1380,
          width: '100%',
          margin: '0 auto',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
          gap: 20
        }}
      >
        <section className="card">
          <div className="card-header">
            <div className="card-title-group">
              <span className="step-badge">
                <ListChecks size={14} />
              </span>
              <div>
                <h3 className="card-title">
                  [06] PURGED_DB // REMOVED_ACCOUNTS ({cleanupState?.totalRemovedCount ?? cleanupState?.removedHistory.length ?? 0})
                </h3>
                <p className="card-desc">Captured display names &amp; handles of purged unrequited adds</p>
              </div>
            </div>
            <div className="toolbar-group">
              <button
                type="button"
                className="btn btn-sm"
                disabled={!cleanupState?.removedHistory.length}
                onClick={() => void handleCopyRemovedHistory()}
              >
                {copiedHistory ? <CheckCircle2 size={13} /> : <Copy size={13} />}
                <span>{copiedHistory ? 'COPIED' : 'COPY_LIST'}</span>
              </button>
              <button
                type="button"
                className="btn btn-sm btn-danger"
                disabled={!cleanupState?.removedHistory.length || cleanupRunning}
                onClick={() =>
                  void api.clearSnapchatCleanupHistory().then(setCleanupState)
                }
              >
                <Trash2 size={13} />
                <span>CLEAR</span>
              </button>
            </div>
          </div>
          <div className="card-body">
            {!cleanupState?.removedHistory.length ? (
              <div className="empty-state" style={{ padding: '26px 12px' }}>
                <UserMinus size={22} />
                <span style={{ fontSize: 12.5 }}>
                  NO_PURGED_RECORDS — Purged handles will stream here in real time.
                </span>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 360, overflowY: 'auto' }}>
                {cleanupState.removedHistory.map((item) => (
                  <div
                    key={item.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '8px 10px',
                      borderRadius: 8,
                      border: '1px solid var(--border-subtle)',
                      background: 'var(--bg-surface-subtle)',
                      fontSize: 12.5
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                        {item.name}
                        {item.dryRun && (
                          <span className="badge" style={{ marginInlineStart: 6, fontSize: 10 }}>
                            DRY_RUN
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                        {item.username ? `@${item.username}` : 'NO_HANDLE'} · {item.serial}
                      </div>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-secondary)', flexShrink: 0 }}>
                      {new Date(item.removedAt).toLocaleTimeString()}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">[07] STDOUT // PENTEST_EXECUTION_CONSOLE</h3>
              <p className="card-desc">ttyS0 · 115200bps · LIVE_TELEMETRY_STREAM</p>
            </div>
            <div className="toolbar-group">
              {(['all', 'success', 'warn', 'error'] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  className={`btn btn-sm ${logFilter === lvl ? 'btn-primary' : ''}`}
                  style={{ padding: '2px 8px', fontSize: 10.5 }}
                  onClick={() => setLogFilter(lvl)}
                >
                  {lvl === 'all' ? 'ALL' : lvl === 'success' ? 'OK' : lvl === 'warn' ? 'WARN' : 'CRIT'}
                </button>
              ))}
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: '2px 8px', fontSize: 10.5 }}
                disabled={!cleanupState?.runtime.logs.length}
                onClick={() => {
                  const text = (cleanupState?.runtime.logs || [])
                    .map((l) => `[${new Date(l.timestamp).toISOString()}] [${l.level.toUpperCase()}] ${l.message}`)
                    .join('\n');
                  void navigator.clipboard.writeText(text);
                  setActionMessage('STDOUT copied to clipboard');
                }}
              >
                <Copy size={11} />
                <span>COPY</span>
              </button>
              <span className="badge">{cleanupState?.runtime.logs.length ?? 0}</span>
            </div>
          </div>
          <div className="card-body">
            {!cleanupState?.runtime.logs.length ? (
              <div
                style={{
                  padding: '22px 14px',
                  borderRadius: 6,
                  background: '#020503',
                  border: '1px solid rgba(0, 255, 102, 0.25)',
                  color: '#00ff66',
                  fontSize: 12
                }}
              >
                <div>root@snap-ops:~# tail -f /var/log/snap_autopilot.log</div>
                <div style={{ color: '#65a37a', marginTop: 6 }}>
                  [IDLE] Waiting for execution stream. Run &quot;EXEC ./START_PURGE&quot;...
                  <span className="snap-cmd-cursor" style={{ marginLeft: 6 }} />
                </div>
              </div>
            ) : (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                  maxHeight: 380,
                  overflowY: 'auto',
                  padding: '10px 12px',
                  borderRadius: 6,
                  background: '#020503',
                  border: '1px solid rgba(0, 255, 102, 0.28)',
                  boxShadow: 'inset 0 0 24px rgba(0, 0, 0, 0.85)',
                  fontSize: 11.5,
                  lineHeight: 1.45
                }}
              >
                {(cleanupState.runtime.logs || [])
                  .filter((l) => logFilter === 'all' || l.level === logFilter)
                  .map((log) => {
                    const tag =
                      log.level === 'error'
                        ? 'CRIT '
                        : log.level === 'success'
                          ? 'OK   '
                          : log.level === 'warn'
                            ? 'WARN '
                            : 'INFO ';
                    const tagColor =
                      log.level === 'error'
                        ? '#ff2a4b'
                        : log.level === 'success'
                          ? '#00ff66'
                          : log.level === 'warn'
                            ? '#ffb000'
                            : '#00e5ff';
                    const ts = new Date(log.timestamp).toLocaleTimeString('en-GB', { hour12: false });
                    return (
                      <div
                        key={log.id}
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 8,
                          padding: '3px 6px',
                          borderRadius: 4,
                          background:
                            log.level === 'error'
                              ? 'rgba(255, 42, 75, 0.08)'
                              : log.level === 'warn'
                                ? 'rgba(255, 176, 0, 0.05)'
                                : 'transparent'
                        }}
                      >
                        <span style={{ color: '#4d7c5c', flexShrink: 0 }}>[{ts}]</span>
                        <span style={{ color: tagColor, fontWeight: 800, flexShrink: 0 }}>[{tag}]</span>
                        <span style={{ color: '#d5fbe0', wordBreak: 'break-word', flex: 1 }}>{log.message}</span>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

