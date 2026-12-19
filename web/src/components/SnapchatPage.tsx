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
          <span className="tk-614e1b">./snap_autopilot --target={platform} --live</span>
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
        <div className="card-body tk-20f7f5">
          <div className="tk-fffb6e">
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
            <div className="tk-6597c4">
              <div className="tk-96dc8f">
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
                  className="input tk-0967b9"
                  placeholder="ADB_WIFI IP:PORT (e.g. 192.168.1.4:38473)"
                  value={adbWifiAddr}
                  onChange={(e) => setAdbWifiAddr(e.target.value)}
                />
                <input
                  type="text"
                  className="input tk-b40e4a"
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
                <div className="tk-96dc8f">
                  <span className="field-hint tk-2c42ad">
                    DISCOVERED_WIRELESS_ADB:
                  </span>
                  {wifiDevices.map((dev) => (
                    <div
                      key={`${dev.type}:${dev.address}`}
                      className="snap-cmd-chip tk-bd8c91"
                    >
                      <span>
                        {dev.type === 'pairing' ? '[PAIR]' : '[TLS]'} {dev.address}
                      </span>
                      <button
                        type="button"
                        className={`tk-44d3d7 ${`btn btn-sm ${dev.type === 'connect' ? 'btn-primary' : ''}`}`}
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
              <div className="stat-value tk-9ad26a">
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
              <div className="stat-value tk-9ad26a">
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
              <div className="stat-value tk-9ad26a">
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
              <div className="stat-value tk-9ad26a">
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
                  className="step-badge tk-d4cc95"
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

            <div className="card-body tk-20f7f5">
              {(errorMessage || actionMessage) && (
                <div
                  className={`tk-c11c45 ${`banner ${errorMessage ? 'banner-warn' : 'banner-info'}`}`}
                >
                  {errorMessage || actionMessage}
                </div>
              )}

              {!isIos && viewMode === 'device_hub' ? (
                <div className="tk-b43398">
                  <div className="browser-toolbar">
                    <div className="browser-url-pill">
                      <Monitor size={13} className="tk-f8b697" />
                      <span>{deviceHubUrl} — Click Mirror next to target device to start stream</span>
                    </div>
                    <div className="toolbar-group tk-f8b697">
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
                        className="btn btn-sm tk-bcb6e4"
                      >
                        <ExternalLink size={13} />
                        <span>DETACH</span>
                      </a>
                    </div>
                  </div>

                  {status?.deviceHubOnline ? (
                    <div
                      className="tk-b5570a"
                    >
                      <iframe
                        key={iframeKey}
                        src={deviceHubUrl}
                        title="Android Device Hub Live Mirror"
                        className="tk-e13a49"
                        allow="clipboard-read; clipboard-write"
                      />
                    </div>
                  ) : (
                    <div className="empty-state tk-78127d">
                      <Monitor size={28} />
                      <div className="tk-584247">DEVICE_HUB_OFFLINE</div>
                      <span className="tk-24d4e8">
                        Click &quot;START_HUB&quot; or switch to &quot;ADB_INTERACTIVE&quot;.
                      </span>
                      <div className="toolbar-group tk-15d9cd">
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
                <div className="tk-b43398">
                  <div className="browser-toolbar">
                    <div className="browser-url-pill">
                      <Smartphone size={13} className="tk-f8b697" />
                      <span>
                        {activeOnline
                          ? `${activeSerial} — Click or swipe viewport to inject touch`
                          : isIos
                            ? 'IPHONE_OFFLINE'
                            : 'ANDROID_OFFLINE'}
                      </span>
                    </div>
                    {activeOnline && (
                      <div className="toolbar-group tk-f8b697">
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
                    className="browser-viewport-box tk-24eb1b"
                  >
                    {!activeOnline ? (
                      <div className="empty-state tk-75b4a0">
                        <Smartphone size={28} />
                        <div className="tk-584247">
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
                        className="tk-35532e"
                      />
                    ) : (
                      <div className="empty-state tk-75b4a0">
                        <RefreshCw size={22} />
                        <span>CAPTURING_FRAMEBUFFER…</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Hardware Keys & Quick Swipes */}
              <div
                className="tk-0033e1"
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
                <span className="step-badge tk-1968bb">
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

            <div className="card-body tk-20f7f5">
              <div className="stats-row tk-3d1ce9">
                <div className="stat-box tk-c0c45e">
                  <div className="stat-label">PURGED (SESSION)</div>
                  <div className="stat-value tk-d30b28">
                    {cleanupState?.runtime.removedCount ?? 0}
                  </div>
                  <div className="field-hint">
                    TOTAL_LOG: {cleanupState?.totalRemovedCount ?? cleanupState?.removedHistory.length ?? 0}
                  </div>
                </div>
                <div className="stat-box tk-c0c45e">
                  <div className="stat-label">SCANNED</div>
                  <div className="stat-value tk-37da21">
                    {cleanupState?.runtime.inspectedCount ?? 0}
                  </div>
                  <div className="field-hint">CURRENT_RUN</div>
                </div>
                <div className="stat-box tk-c0c45e">
                  <div className="stat-label">SKIPPED</div>
                  <div className="stat-value tk-33072b">
                    {cleanupState?.runtime.skippedCount ?? 0}
                  </div>
                  <div className="field-hint">MUTUAL_FRIENDS</div>
                </div>
              </div>

              {cleanupState?.runtime.currentTarget && (
                <div className="banner banner-info tk-1c68aa">
                  ACTIVE_TARGET: <strong>{cleanupState.runtime.currentTarget}</strong>
                </div>
              )}

              {cleanupState?.runtime.lastError && (
                <div className="banner banner-danger tk-1c68aa">
                  ERR: {cleanupState.runtime.lastError}
                </div>
              )}

              <div className="tk-3cd995">
                <div className="field-group">
                  <label className="field-label tk-792340">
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
                  <label className="field-label tk-792340">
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
                  <label className="field-label tk-792340">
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

              <label className="tk-386932">
                <input
                  type="checkbox"
                  disabled={cleanupRunning}
                  checked={Boolean(cleanupState?.settings.dryRun)}
                  onChange={(e) => void handleCleanupSettingChange({ dryRun: e.target.checked })}
                />
                <span>DRY_RUN_MODE (Capture usernames without removing)</span>
              </label>

              <div className="toolbar-group tk-44580d">
                {!cleanupRunning ? (
                  <button
                    type="button"
                    className="btn btn-primary tk-6f4e36"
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
                        className="btn btn-primary tk-6f4e36"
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
                        className="btn tk-6f4e36"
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
                      className="btn btn-danger tk-6f4e36"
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
                <span className="step-badge tk-07dced">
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

            <div className="card-body tk-b43398">
              <div className="toolbar-group">
                {!recorderState?.recording ? (
                  <button
                    type="button"
                    className="btn btn-primary tk-6f4e36"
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
                    className="btn btn-danger tk-6f4e36"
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
                <div className="banner banner-info tk-1c68aa">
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
                    className="tk-483d7f"
                  >
                    <div className="tk-1abcca">
                      <strong>LEARNED_ANCHOR_COORDS:</strong>
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        onClick={() => void api.clearSnapchatLearnedPoints().then(setCleanupState)}
                      >
                        CLEAR
                      </button>
                    </div>
                    <div className="tk-07988e">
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
                <div className="tk-3a1362">
                  {recorderState.steps.map((step, idx) => (
                    <div
                      key={step.id}
                      className="tk-fe4d03"
                    >
                      <div className="tk-c83cf1">
                        <span className="tk-e0cfe6">
                          #{idx + 1} · {step.label}
                        </span>
                        <div className="tk-c0cee8">
                          <span className="badge tk-4b122d">
                            {step.source === 'phone_touch' ? 'HW_TOUCH' : 'WEB_UI'}
                          </span>
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost tk-5338cc"
                            onClick={() => void api.removeRecorderStep(step.id).then(setRecorderState)}
                          >
                            ×
                          </button>
                        </div>
                      </div>
                      {step.type === 'tap' && step.x !== undefined && step.y !== undefined && (
                        <div className="tk-bcb78b">
                          <span className="tk-d0e259">BIND_TARGET:</span>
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
                              className="btn btn-sm tk-940203"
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
                <div className="tk-6209be">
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
                <div className="tk-0d67d8">
                  <div className="tk-1abcca">
                    <strong className="tk-030edf">SAVED_MACROS ({recorderState.workflows.length})</strong>
                    <div className="tk-23a922">
                      <span>LOOPS:</span>
                      <input
                        type="number"
                        min={1}
                        max={200}
                        className="input tk-ed6e52"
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
                        className="tk-fabbec"
                      >
                        <div className="tk-330f39">
                          <div className="tk-e0cfe6">{wf.name}</div>
                          <div className="tk-13a476">
                            {wf.steps.length} steps
                            {isThisReplaying
                              ? ` · LOOP ${recorderState.replay.currentLoop}/${recorderState.replay.totalLoops}`
                              : ''}
                          </div>
                        </div>
                        <div className="toolbar-group tk-f8b697">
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
            <div className="card-body tk-b43398">
              <button
                type="button"
                className="btn btn-primary tk-86cdb6"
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
                  className="btn tk-79811f"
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
                  className="btn btn-primary tk-79811f"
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
                  className="btn tk-79811f"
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
                  className="btn btn-primary tk-79811f"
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
                  className="btn btn-danger tk-79811f"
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
                className="btn btn-ghost tk-79811f"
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
                <div className="empty-state tk-28d513">
                  <Smartphone size={20} />
                  <span className="tk-24d4e8">
                    Click &quot;SCAN_DOM&quot; to dump visible accessibility nodes &amp; tap targets.
                  </span>
                </div>
              ) : (
                <div className="tk-69fa3e">
                  {layoutElements.map((el, idx) => {
                    const label = el.text || el.contentDesc || el.resourceId.split('/').pop() || `Element #${idx + 1}`;
                    const clickable = el.interactions.includes('CLICKABLE');
                    return (
                      <div
                        key={`${el.bounds}-${idx}`}
                        className="tk-a556ed"
                      >
                        <div className="tk-1df604">
                          <div className="tk-0e8de0">{label}</div>
                          <div className="tk-13a476">
                            ({el.x}, {el.y}) {el.interactions.join(', ')}
                          </div>
                        </div>
                        <button
                          type="button"
                          className={`tk-f8b697 ${`btn btn-sm ${clickable ? 'btn-primary' : ''}`}`}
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
        className="tk-aac868"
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
              <div className="empty-state tk-65f2ca">
                <UserMinus size={22} />
                <span className="tk-24d4e8">
                  NO_PURGED_RECORDS — Purged handles will stream here in real time.
                </span>
              </div>
            ) : (
              <div className="tk-64859e">
                {cleanupState.removedHistory.map((item) => (
                  <div
                    key={item.id}
                    className="tk-ef9934"
                  >
                    <div className="tk-330f39">
                      <div className="tk-020080">
                        {item.name}
                        {item.dryRun && (
                          <span className="badge tk-ecd9bc">
                            DRY_RUN
                          </span>
                        )}
                      </div>
                      <div className="tk-0882df">
                        {item.username ? `@${item.username}` : 'NO_HANDLE'} · {item.serial}
                      </div>
                    </div>
                    <div className="tk-08d204">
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
                  className={`tk-b6c33f ${`btn btn-sm ${logFilter === lvl ? 'btn-primary' : ''}`}`}
                  onClick={() => setLogFilter(lvl)}
                >
                  {lvl === 'all' ? 'ALL' : lvl === 'success' ? 'OK' : lvl === 'warn' ? 'WARN' : 'CRIT'}
                </button>
              ))}
              <button
                type="button"
                className="btn btn-sm tk-b6c33f"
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
                className="tk-6920b1"
              >
                <div>root@snap-ops:~# tail -f /var/log/snap_autopilot.log</div>
                <div className="tk-777b91">
                  [IDLE] Waiting for execution stream. Run &quot;EXEC ./START_PURGE&quot;...
                  <span className="snap-cmd-cursor tk-b4fac1" />
                </div>
              </div>
            ) : (
              <div
                className="tk-2e5234"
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
                        <span className="tk-e62c59">[{ts}]</span>
                        <span style={{ color: tagColor, fontWeight: 800, flexShrink: 0 }}>[{tag}]</span>
                        <span className="tk-82610d">{log.message}</span>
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

