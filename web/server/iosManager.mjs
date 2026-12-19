import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const TUNNELD_URL = process.env.PYMOBILEDEVICE3_TUNNELD_URL || 'http://127.0.0.1:49151';
const SNAPCHAT_IOS_BUNDLE_ID = 'com.toyopagroup.picaboo';
const IOS_WIFI_CONFIG_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'ios-wifi.json');

let cachedWdaHost = null;
let cachedLanIp = null;
let cachedUdid = null;
let cachedSessionId = null;
let configuredSessionIds = new Set();
const installedAppsCache = new Map(); // udid -> { expiresAt, value }
let cachedDevices = { expiresAt: 0, value: [] };

function loadSavedWifiConfig() {
  try {
    if (!fs.existsSync(IOS_WIFI_CONFIG_PATH)) return;
    const raw = JSON.parse(fs.readFileSync(IOS_WIFI_CONFIG_PATH, 'utf8'));
    if (raw?.wifiIp && !cachedLanIp) cachedLanIp = String(raw.wifiIp).trim();
    if (raw?.udid && !cachedUdid) cachedUdid = String(raw.udid).trim();
  } catch {
    // ignore
  }
}

function saveWifiConfig(wifiIp, udid) {
  try {
    fs.mkdirSync(path.dirname(IOS_WIFI_CONFIG_PATH), { recursive: true });
    fs.writeFileSync(
      IOS_WIFI_CONFIG_PATH,
      JSON.stringify({ wifiIp: wifiIp || cachedLanIp || null, udid: udid || cachedUdid || null }, null, 2),
      'utf8'
    );
  } catch {
    // ignore
  }
}

loadSavedWifiConfig();

function invalidateWdaCache() {
  cachedSessionId = null;
  configuredSessionIds.clear();
}

function resolvePythonBin() {
  return process.env.PYTHON_PATH || 'python';
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runPmd3(args, { timeout = 12000 } = {}) {
  return execFileAsync(resolvePythonBin(), ['-m', 'pymobiledevice3', ...args], {
    encoding: 'utf8',
    timeout,
    maxBuffer: 12 * 1024 * 1024,
    windowsHide: true
  });
}

async function fetchJson(url, { method = 'GET', body = undefined, timeoutMs = 4000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { ok: res.ok, status: res.status, json, text };
  } finally {
    clearTimeout(timer);
  }
}

export async function getTunneldMap() {
  try {
    const res = await fetchJson(TUNNELD_URL, { timeoutMs: 1800 });
    if (!res.ok || !res.json || typeof res.json !== 'object') return {};
    return res.json;
  } catch {
    return {};
  }
}

export async function listIosDevices() {
  if (cachedDevices.expiresAt > Date.now() && cachedDevices.value.length > 0) {
    return cachedDevices.value;
  }
  try {
    const { stdout } = await runPmd3(['usbmux', 'list'], { timeout: 10000 });
    const list = JSON.parse(stdout || '[]');
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const out = [];
    for (const d of list) {
      const udid = String(d?.Identifier || d?.UniqueDeviceID || '').trim();
      if (!udid || seen.has(udid)) continue;
      seen.add(udid);
      out.push({
        udid,
        serial: udid,
        name: String(d?.DeviceName || 'iPhone').trim(),
        model: String(d?.ProductType || 'iPhone'),
        iosVersion: String(d?.ProductVersion || ''),
        connectionType: String(d?.ConnectionType || 'USB')
      });
    }
    if (out.length > 0) {
      cachedDevices = { expiresAt: Date.now() + 60000, value: out };
    }
    return out;
  } catch {
    return cachedDevices.value || [];
  }
}

export async function resolveActiveIosUdid(requestedUdid) {
  if (requestedUdid) return requestedUdid;
  if (cachedUdid) return cachedUdid;
  const devices = await listIosDevices();
  if (devices.length > 0) {
    cachedUdid = devices[0].udid;
    return cachedUdid;
  }
  const tunnelMap = await getTunneldMap();
  const keys = Object.keys(tunnelMap);
  if (keys[0]) {
    cachedUdid = keys[0];
    return cachedUdid;
  }
  loadSavedWifiConfig();
  if (cachedLanIp) {
    const wifiWda = await probeWdaStatus(`http://${formatHostForUrl(cachedLanIp)}:8100`, 1000);
    if (wifiWda) {
      cachedWdaHost = cachedLanIp;
      return cachedUdid || `wifi-${cachedLanIp}`;
    }
  }
  return null;
}

function formatHostForUrl(host) {
  if (!host) return '';
  return host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
}

async function probeWdaStatus(baseUrl, timeoutMs = 1500) {
  try {
    const res = await fetchJson(`${baseUrl}/status`, { timeoutMs });
    if (!res.ok || !res.json?.value) return null;
    return res.json;
  } catch {
    return null;
  }
}

let usbForwardProc = null;
let usbMjpegForwardProc = null;
let usbForwardAttemptAt = 0;

async function ensureUsbUsbmuxForward(udid) {
  if (Date.now() - usbForwardAttemptAt < 5000 && usbForwardProc) return;
  usbForwardAttemptAt = Date.now();
  const alreadyUp = await probeWdaStatus('http://127.0.0.1:8100', 500);
  if (alreadyUp) return;

  const args8100 = ['usbmux', 'forward', '8100', '8100', ...(udid ? ['--serial', udid] : [])];
  if (!usbForwardProc || usbForwardProc.killed) {
    try {
      usbForwardProc = spawn('pymobiledevice3', args8100, { stdio: 'ignore', windowsHide: true });
      usbForwardProc.on('exit', () => {
        usbForwardProc = null;
      });
    } catch {
      usbForwardProc = null;
    }
  }
  const args9100 = ['usbmux', 'forward', '9100', '9100', ...(udid ? ['--serial', udid] : [])];
  if (!usbMjpegForwardProc || usbMjpegForwardProc.killed) {
    try {
      usbMjpegForwardProc = spawn('pymobiledevice3', args9100, { stdio: 'ignore', windowsHide: true });
      usbMjpegForwardProc.on('exit', () => {
        usbMjpegForwardProc = null;
      });
    } catch {
      usbMjpegForwardProc = null;
    }
  }
  await new Promise((r) => setTimeout(r, 450));
}

export async function resolveWdaEndpoint(requestedUdid, { preferCache = false } = {}) {
  if (preferCache && cachedWdaHost) {
    return {
      host: cachedWdaHost,
      baseUrl: `http://${formatHostForUrl(cachedWdaHost)}:8100`,
      statusJson: cachedSessionId ? { sessionId: cachedSessionId } : null
    };
  }

  // 1. Prioritize active tunneld address over USB (lowest latency, immune to Wi-Fi drops)
  const tunnelMap = await getTunneldMap();
  const udid = requestedUdid || cachedUdid || Object.keys(tunnelMap)[0];
  const entries = udid && Array.isArray(tunnelMap[udid]) ? tunnelMap[udid] : [];

  if (entries.length === 0) {
    await ensureUsbUsbmuxForward(udid && !String(udid).startsWith('wifi-') ? udid : null);
  }

  const candidates = [];
  for (const entry of entries) {
    const addr = entry?.['tunnel-address'];
    if (addr && !candidates.includes(addr)) candidates.push(addr);
    const ifaceIpMatch = String(entry?.interface || '').match(/(\d{1,3}(?:\.\d{1,3}){3})$/);
    if (ifaceIpMatch && !candidates.includes(ifaceIpMatch[1])) {
      candidates.push(ifaceIpMatch[1]);
    }
  }

  // 2. Prioritize localhost USB forward (127.0.0.1), then cached WDA / Wi-Fi LAN IP
  if (!candidates.includes('127.0.0.1')) candidates.push('127.0.0.1');
  if (cachedWdaHost && !candidates.includes(cachedWdaHost)) candidates.push(cachedWdaHost);
  if (cachedLanIp && !candidates.includes(cachedLanIp)) candidates.push(cachedLanIp);

  const uniqueCandidates = Array.from(new Set(candidates.filter(Boolean)));
  if (uniqueCandidates.length === 0) return null;

  try {
    const hit = await Promise.any(
      uniqueCandidates.map(async (host) => {
        const baseUrl = `http://${formatHostForUrl(host)}:8100`;
        const statusJson = await probeWdaStatus(baseUrl, 850);
        if (!statusJson) throw new Error('WDA unreachable');
        return { host, baseUrl, statusJson };
      })
    );
    cachedWdaHost = hit.host;
    if (hit.statusJson?.value?.ios?.ip) {
      cachedLanIp = hit.statusJson.value.ios.ip;
      saveWifiConfig(cachedLanIp, requestedUdid || cachedUdid);
    }
    if (hit.statusJson?.sessionId) cachedSessionId = hit.statusJson.sessionId;
    return hit;
  } catch {
    return null;
  }
}

async function ensureWdaSession(baseUrl, initialStatus = null) {
  let sid = initialStatus?.sessionId || cachedSessionId || null;
  if (!sid) {
    const st = await probeWdaStatus(baseUrl, 1500);
    sid = st?.sessionId || null;
  }
  if (!sid) {
    const created = await fetchJson(`${baseUrl}/session`, {
      method: 'POST',
      body: {
        capabilities: {
          alwaysMatch: {
            shouldWaitForQuiescence: false,
            waitForIdleTimeout: 0
          }
        }
      },
      timeoutMs: 8000
    });
    sid = created?.json?.sessionId || created?.json?.value?.sessionId || null;
  }
  if (!sid) {
    throw new Error('تعذر إنشاء جلسة WebDriverAgent على الآيفون.');
  }
  cachedSessionId = sid;

  if (!configuredSessionIds.has(sid)) {
    configuredSessionIds.add(sid);
    await fetchJson(`${baseUrl}/session/${encodeURIComponent(sid)}/appium/settings`, {
      method: 'POST',
      body: {
        settings: {
          waitForIdleTimeout: 0,
          animationCoolOffTimeout: 0,
          snapshotMaxDepth: 16
        }
      },
      timeoutMs: 3500
    }).catch(() => null);
  }

  return sid;
}

/**
 * Recovers a stalled or frozen WebDriverAgent session by recreating the WDA session
 * (and optionally restarting the WebDriverAgentRunner process on iOS if needed).
 */
export async function recoverIosWdaSession(requestedUdid, { restartProcess = false } = {}) {
  const udid = await resolveActiveIosUdid(requestedUdid);
  const oldSid = cachedSessionId;
  cachedSessionId = null;
  if (oldSid) configuredSessionIds.delete(oldSid);

  const wda = !restartProcess ? await resolveWdaEndpoint(udid, { preferCache: false }).catch(() => null) : null;
  if (wda?.baseUrl) {
    if (oldSid) {
      await fetchJson(`${wda.baseUrl}/session/${encodeURIComponent(oldSid)}`, {
        method: 'DELETE',
        timeoutMs: 2500
      }).catch(() => null);
    }
    try {
      const freshSid = await ensureWdaSession(wda.baseUrl, null);
      return { ok: true, mode: 'session_reset', sessionId: freshSid, baseUrl: wda.baseUrl };
    } catch {
      // Fall through to full WDA restart if session creation failed
    }
  }

  const started = await startWdaOnIos(udid);
  return { ok: true, mode: 'wda_restart', ...started };
}

export async function findInstalledIosWdaAndSnapchat(udid, forceRefresh = false) {
  const cacheKey = udid || '__default__';
  const cached = installedAppsCache.get(cacheKey);
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const fallback = {
    wdaBundleId: 'com.facebook.WebDriverAgentRunner.xctrunner.8CLH4W98CT',
    snapchatInstalled: true
  };

  const py = [
    'import asyncio, json',
    'from pymobiledevice3.lockdown import create_using_usbmux',
    'from pymobiledevice3.services.installation_proxy import InstallationProxyService',
    'async def main():',
    `    ld = await create_using_usbmux(serial=${JSON.stringify(udid || '')} or None)`,
    '    apps = await InstallationProxyService(ld).get_apps("User")',
    '    wda = next((k for k in sorted(apps.keys()) if "webdriveragentrunner" in k.lower()), None)',
    `    snap = ${JSON.stringify(SNAPCHAT_IOS_BUNDLE_ID)} in apps`,
    '    print(json.dumps({"wda": wda, "snapchat": snap}))',
    'asyncio.run(main())'
  ].join('\n');

  try {
    const { stdout } = await execFileAsync(resolvePythonBin(), ['-c', py], {
      encoding: 'utf8',
      timeout: 8000,
      windowsHide: true
    });
    const parsed = JSON.parse((stdout || '{}').trim());
    const value = {
      wdaBundleId: parsed?.wda || fallback.wdaBundleId,
      snapchatInstalled: typeof parsed?.snapchat === 'boolean' ? parsed.snapchat : true
    };
    installedAppsCache.set(cacheKey, { expiresAt: Date.now() + 3600000, value });
    return value;
  } catch {
    installedAppsCache.set(cacheKey, { expiresAt: Date.now() + 3600000, value: fallback });
    return fallback;
  }
}

let activeWdaChild = null;

export async function startWdaOnIos(requestedUdid) {
  const udid = await resolveActiveIosUdid(requestedUdid);
  if (!udid) {
    throw new Error('لا يوجد جهاز آيفون متصل عبر USB أو tunneld.');
  }

  const existing = await resolveWdaEndpoint(udid);
  if (existing) {
    return { ok: true, alreadyRunning: true, udid, baseUrl: existing.baseUrl };
  }

  const tunnelMap = await getTunneldMap();
  if (!tunnelMap[udid]?.length) {
    throw new Error('نفق iOS (tunneld) غير مشغل — شغّل: python -m pymobiledevice3 remote tunneld كمسؤول.');
  }

  const { wdaBundleId } = await findInstalledIosWdaAndSnapchat(udid);
  if (!wdaBundleId) {
    throw new Error('تطبيق WebDriverAgentRunner غير مثبّت على الآيفون.');
  }

  // Ensure DeveloperDiskImage is mounted before launching XCTest runner
  try {
    const { stdout } = await runPmd3(['mounter', 'list', '--tunnel', udid], { timeout: 8000 });
    const mounted = JSON.parse(stdout || '[]');
    if (!Array.isArray(mounted) || mounted.length === 0) {
      await runPmd3(['mounter', 'auto-mount', '--tunnel', udid], { timeout: 30000 });
    }
  } catch {
    // Proceed cleanly; auto-mount may throw if offline when already mounted
  }

  // Clean up any stale/orphaned xcuitest processes from previous runs before spawning a new one
  if (activeWdaChild && !activeWdaChild.killed) {
    try {
      activeWdaChild.kill();
    } catch {
      // ignore
    }
    activeWdaChild = null;
  }
  if (process.platform === 'win32') {
    await execFileAsync(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        "Get-CimInstance Win32_Process -Filter \"Name LIKE '%python%'\" | Where-Object { $_.CommandLine -match 'dvt\\s+xcuitest' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"
      ],
      { timeout: 5000, windowsHide: true }
    ).catch(() => {});
  }

  const child = spawn(
    resolvePythonBin(),
    ['-m', 'pymobiledevice3', 'developer', 'dvt', 'xcuitest', wdaBundleId, '--tunnel', udid],
    {
      detached: true,
      stdio: 'ignore',
      windowsHide: true
    }
  );
  activeWdaChild = child;
  child.unref();

  for (let i = 0; i < 16; i++) {
    await sleep(900);
    const live = await resolveWdaEndpoint(udid);
    if (live) {
      return { ok: true, started: true, udid, wdaBundleId, baseUrl: live.baseUrl };
    }
  }

  throw new Error('تم إطلاق WebDriverAgent لكنه لم يستجب على المنفذ 8100 بعد — تأكد أن شاشة الآيفون مفتوحة.');
}

/**
 * Stops WebDriverAgent (xcuitest runner) so the iOS "Automation Running" banner disappears
 * without uninstalling WebDriverAgentRunner from the iPhone.
 */
export async function stopWdaOnIos(requestedUdid) {
  const udid = await resolveActiveIosUdid(requestedUdid).catch(() => null);

  // 1. Ask WDA itself to close active session & shut down cleanly (dismisses iOS "Automation Running" banner)
  try {
    const wda = udid ? await resolveWdaEndpoint(udid, { preferCache: true }) : null;
    if (wda?.baseUrl) {
      if (wda.statusJson?.sessionId) {
        await fetchJson(`${wda.baseUrl}/session/${encodeURIComponent(wda.statusJson.sessionId)}`, {
          method: 'DELETE',
          timeoutMs: 2500
        }).catch(() => {});
      }
      await fetchJson(`${wda.baseUrl}/wda/shutdown`, {
        method: 'POST',
        body: {},
        timeoutMs: 2500
      }).catch(() => {});
    }
  } catch {
    // ignore
  }

  // 2. Kill WebDriverAgentRunner process on the iPhone via DVT if tunneld is up
  if (udid) {
    await runPmd3(['developer', 'dvt', 'pkill', 'WebDriverAgentRunner', '--tunnel', udid], {
      timeout: 5000
    }).catch(() => {});
  }

  // 3. Terminate the host pymobiledevice3 xcuitest runner process
  if (activeWdaChild && !activeWdaChild.killed) {
    try {
      activeWdaChild.kill();
    } catch {
      // ignore
    }
    activeWdaChild = null;
  }

  if (process.platform === 'win32') {
    await execFileAsync(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'pymobiledevice3.*xcuitest' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"
      ],
      { timeout: 5000, windowsHide: true }
    ).catch(() => {});
  } else {
    await execFileAsync('pkill', ['-f', 'pymobiledevice3.*xcuitest'], { timeout: 3000 }).catch(() => {});
  }

  invalidateWdaCache();
  return { ok: true, stopped: true, udid };
}

export async function getIosStatus(requestedUdid) {
  let devices = cachedDevices.value || [];
  let tunnelMap = {};
  if (!cachedWdaHost || cachedDevices.expiresAt <= Date.now()) {
    [devices, tunnelMap] = await Promise.all([listIosDevices(), getTunneldMap()]);
  } else {
    tunnelMap = await getTunneldMap();
  }
  const udid = requestedUdid || devices[0]?.udid || cachedUdid || Object.keys(tunnelMap)[0] || null;
  if (udid) cachedUdid = udid;
  const activeDevice = devices.find((d) => d.udid === udid) || null;
  const tunneldOnline = Boolean(udid && Array.isArray(tunnelMap[udid]) && tunnelMap[udid].length > 0);

  if (!udid) {
    loadSavedWifiConfig();
    const wifiWda = cachedLanIp ? await resolveWdaEndpoint(null) : null;
    if (wifiWda) {
      const wifiUdid = cachedUdid || `wifi-${wifiWda.host}`;
      let width = 428;
      let height = 926;
      let scale = 3;
      let activeApp = '';
      const [screenRes, appRes] = await Promise.all([
        fetchJson(`${wifiWda.baseUrl}/wda/screen`, { timeoutMs: 2500 }).catch(() => null),
        fetchJson(`${wifiWda.baseUrl}/wda/activeAppInfo`, { timeoutMs: 2500 }).catch(() => null)
      ]);
      if (screenRes?.json?.value?.screenSize) {
        width = Number(screenRes.json.value.screenSize.width) || width;
        height = Number(screenRes.json.value.screenSize.height) || height;
        scale = Number(screenRes.json.value.scale) || scale;
      }
      if (appRes?.json?.value?.bundleId) {
        activeApp = String(appRes.json.value.bundleId);
      }
      return {
        online: true,
        udid: wifiUdid,
        serial: wifiUdid,
        name: 'iPhone (Wi-Fi)',
        model: 'iPhone',
        iosVersion: wifiWda.statusJson?.value?.os?.version || null,
        tunneldOnline: false,
        wdaRunning: true,
        wdaUrl: wifiWda.baseUrl,
        wdaMjpegUrl: `http://${formatHostForUrl(wifiWda.host)}:9100`,
        wdaBundleId: wifiWda.statusJson?.value?.build?.productBundleIdentifier || null,
        wifiIp: cachedLanIp,
        width,
        height,
        scale,
        snapchatInstalled: activeApp === SNAPCHAT_IOS_BUNDLE_ID || true,
        activeApp,
        devices: []
      };
    }

    return {
      online: false,
      udid: null,
      serial: null,
      name: '',
      model: '',
      iosVersion: null,
      tunneldOnline: false,
      wdaRunning: false,
      wdaUrl: null,
      wdaMjpegUrl: null,
      wdaBundleId: null,
      wifiIp: cachedLanIp || null,
      width: 428,
      height: 926,
      scale: 3,
      snapchatInstalled: false,
      activeApp: '',
      devices: []
    };
  }

  const wda = await resolveWdaEndpoint(udid);
  const appsInfo = wda
    ? {
        wdaBundleId:
          wda.statusJson?.value?.build?.productBundleIdentifier ||
          'com.facebook.WebDriverAgentRunner.xctrunner.8CLH4W98CT',
        snapchatInstalled: true
      }
    : await findInstalledIosWdaAndSnapchat(udid);

  let width = 428;
  let height = 926;
  let scale = 3;
  let activeApp = '';

  if (wda) {
    const [screenRes, appRes] = await Promise.all([
      fetchJson(`${wda.baseUrl}/wda/screen`, { timeoutMs: 2500 }).catch(() => null),
      fetchJson(`${wda.baseUrl}/wda/activeAppInfo`, { timeoutMs: 2500 }).catch(() => null)
    ]);
    if (screenRes?.json?.value?.screenSize) {
      width = Number(screenRes.json.value.screenSize.width) || width;
      height = Number(screenRes.json.value.screenSize.height) || height;
      scale = Number(screenRes.json.value.scale) || scale;
    }
    if (appRes?.json?.value?.bundleId) {
      activeApp = String(appRes.json.value.bundleId);
    }
  }

  return {
    online: Boolean(activeDevice || tunneldOnline || wda),
    udid,
    serial: udid,
    name: activeDevice?.name || 'iPhone',
    model: activeDevice?.model || 'iPhone',
    iosVersion: activeDevice?.iosVersion || wda?.statusJson?.value?.os?.version || null,
    tunneldOnline,
    wdaRunning: Boolean(wda),
    wdaUrl: wda?.baseUrl || null,
    wdaMjpegUrl: wda ? `http://${formatHostForUrl(wda.host)}:9100` : null,
    wdaBundleId: appsInfo.wdaBundleId || wda?.statusJson?.value?.build?.productBundleIdentifier || null,
    wifiIp: cachedLanIp || null,
    width,
    height,
    scale,
    snapchatInstalled: Boolean(appsInfo.snapchatInstalled || activeApp === SNAPCHAT_IOS_BUNDLE_ID),
    activeApp,
    devices
  };
}

export async function connectIosWifi(rawIp) {
  const cleaned = String(rawIp || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/:\d+.*$/, '')
    .replace(/\/.*$/, '');
  if (!cleaned) {
    throw new Error('أدخل عنوان IP الخاص بالآيفون على شبكة Wi-Fi (مثال: 192.168.1.50).');
  }
  const baseUrl = `http://${formatHostForUrl(cleaned)}:8100`;
  const statusJson = await probeWdaStatus(baseUrl, 2500);
  if (!statusJson) {
    throw new Error(
      `تعذر الاتصال بـ WDA على ${cleaned}:8100 — تأكد أن الآيفون على نفس شبكة Wi-Fi وأن WebDriverAgent يعمل.`
    );
  }
  cachedLanIp = cleaned;
  cachedWdaHost = cleaned;
  if (statusJson?.sessionId) cachedSessionId = statusJson.sessionId;
  saveWifiConfig(cleaned, cachedUdid);
  return {
    ok: true,
    wifiIp: cleaned,
    baseUrl,
    iosVersion: statusJson?.value?.os?.version || null
  };
}

export async function getIosActiveAppFast(requestedUdid) {
  const wda = await resolveWdaEndpoint(requestedUdid, { preferCache: true });
  if (!wda) return '';
  try {
    const res = await fetchJson(`${wda.baseUrl}/wda/activeAppInfo`, { timeoutMs: 2000 });
    return String(res?.json?.value?.bundleId || '');
  } catch {
    return '';
  }
}

export async function captureIosScreen(requestedUdid) {
  const udid = await resolveActiveIosUdid(requestedUdid);
  if (!udid) throw new Error('لا يوجد جهاز آيفون متصل.');

  const wda = await resolveWdaEndpoint(udid, { preferCache: true });
  if (wda) {
    const res = await fetchJson(`${wda.baseUrl}/screenshot`, { timeoutMs: 6000 });
    const b64 = res?.json?.value;
    if (typeof b64 === 'string' && b64.length > 100) {
      return Buffer.from(b64, 'base64');
    }
  }

  const tunnelMap = await getTunneldMap();
  if (!tunnelMap[udid]?.length) {
    throw new Error('يرجى تشغيل tunneld أو WebDriverAgent لالتقاط شاشة الآيفون.');
  }

  const tmpPng = path.join(os.tmpdir(), `ios_screen_${Date.now()}.png`);
  try {
    await runPmd3(['developer', 'dvt', 'screenshot', tmpPng, '--tunnel', udid], { timeout: 10000 });
    return fs.readFileSync(tmpPng);
  } finally {
    try {
      fs.unlinkSync(tmpPng);
    } catch {
      // Ignore cleanup errors
    }
  }
}

export async function proxyIosMjpegStream(req, res, requestedUdid) {
  const wda = await resolveWdaEndpoint(requestedUdid);
  if (!wda) {
    res.status(503).json({ error: 'WebDriverAgent غير مشغل على الآيفون.' });
    return;
  }

  const upstream = http.get(
    {
      host: wda.host,
      port: 9100,
      path: '/',
      timeout: 8000
    },
    (upRes) => {
      res.writeHead(upRes.statusCode || 200, {
        'Content-Type': upRes.headers['content-type'] || 'multipart/x-mixed-replace; boundary=--BoundaryString',
        'Cache-Control': 'no-store, no-cache, must-revalidate'
      });
      upRes.on('error', () => {
        if (!res.writableEnded) res.end();
      });
      res.on('error', () => {
        upstream.destroy();
      });
      upRes.pipe(res);
    }
  );

  upstream.on('timeout', () => {
    upstream.destroy(new Error('MJPEG stream timeout'));
  });

  upstream.on('error', (err) => {
    if (!res.headersSent) {
      res.status(502).json({ error: err.message });
    } else {
      res.end();
    }
  });

  req.on('close', () => {
    upstream.destroy();
  });
}

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/**
 * Parses WebDriverAgent `/source` XML into flat UI nodes with point coordinates.
 */
export function parseWdaXmlSource(xmlText) {
  const nodes = [];
  const tagRe = /<(XCUIElementType\w+)\b([^>]*?)\s*(\/?)>/g;
  const attrRe = /(\w+)="([^"]*)"/g;
  const stack = [];
  let match;

  while ((match = tagRe.exec(String(xmlText || ''))) !== null) {
    const className = match[1];
    const attrsRaw = match[2] || '';
    const selfClosing = match[3] === '/';
    const depth = stack.length;

    const attrs = {};
    let am;
    attrRe.lastIndex = 0;
    while ((am = attrRe.exec(attrsRaw)) !== null) {
      attrs[am[1]] = decodeXmlEntities(am[2]);
    }

    const x = Number(attrs.x || 0);
    const y = Number(attrs.y || 0);
    const w = Number(attrs.width || 0);
    const h = Number(attrs.height || 0);
    const hasRect = Number.isFinite(x) && Number.isFinite(y) && w > 0 && h > 0;
    const x2 = x + w;
    const y2 = y + h;
    const enabled = attrs.enabled !== 'false';
    const visible = attrs.visible !== 'false';
    const typeShort = className.replace('XCUIElementType', '');

    const interactions = [];
    if (enabled && visible && /Button|Cell|Switch|TextField|SecureTextField|Link|SearchField/.test(typeShort)) {
      interactions.push('CLICKABLE');
    } else if (enabled && visible && attrs.accessible === 'true') {
      interactions.push('FOCUSABLE');
    }

    nodes.push({
      className,
      type: typeShort,
      name: String(attrs.name || '').trim(),
      label: String(attrs.label || '').trim(),
      value: String(attrs.value || '').trim(),
      enabled,
      visible,
      accessible: attrs.accessible === 'true',
      depth,
      rect: hasRect
        ? {
            x1: x,
            y1: y,
            x2,
            y2,
            w,
            h,
            cx: Math.round(x + w / 2),
            cy: Math.round(y + h / 2)
          }
        : null,
      bounds: hasRect ? `[${x},${y}][${x2},${y2}]` : '',
      interactions
    });

    if (!selfClosing) {
      stack.push(className);
    }
  }

  return nodes;
}

export async function fetchRawIosSourceNodes(requestedUdid, { timeoutMs = 8000 } = {}) {
  let wda = await resolveWdaEndpoint(requestedUdid, { preferCache: true });
  if (!wda) {
    wda = await resolveWdaEndpoint(requestedUdid);
  }
  if (!wda) {
    throw new Error('WebDriverAgent غير مشغل على الآيفون. اضغط "تشغيل WebDriverAgent" أولاً.');
  }
  const sid = await ensureWdaSession(wda.baseUrl, wda.statusJson);
  let res;
  try {
    res = await fetchJson(`${wda.baseUrl}/source`, { timeoutMs });
  } catch (err) {
    if (err?.name === 'AbortError' || err?.name === 'TimeoutError' || /timeout|aborted/i.test(err?.message || '')) {
      throw err;
    }
    res = null;
  }
  if (!res || !res.ok) {
    if (sid) {
      await fetchJson(`${wda.baseUrl}/session/${encodeURIComponent(sid)}`, { method: 'DELETE', timeoutMs: 2500 }).catch(() => null);
    }
    cachedSessionId = null;
    configuredSessionIds.clear();
    invalidateWdaCache();
    await sleep(300);
    wda = await resolveWdaEndpoint(requestedUdid);
    if (!wda) throw new Error('انقطع اتصال WebDriverAgent بالآيفون.');
    await ensureWdaSession(wda.baseUrl, wda.statusJson);
    res = await fetchJson(`${wda.baseUrl}/source`, { timeoutMs });
  }
  if (!res.ok) {
    throw new Error(`فشل جلب عناصر شاشة الآيفون (${res.status}).`);
  }
  const xmlText = res.json?.value || res.text || '';
  return {
    baseUrl: wda.baseUrl,
    nodes: parseWdaXmlSource(xmlText)
  };
}

export async function getIosLayout(requestedUdid) {
  const udid = await resolveActiveIosUdid(requestedUdid);
  if (!udid) throw new Error('لا يوجد جهاز آيفون متصل.');
  const { nodes } = await fetchRawIosSourceNodes(udid);
  const activeApp = await getIosActiveAppFast(udid);

  const elements = nodes
    .filter((n) => n.visible && n.rect && (n.label || n.name || n.value || n.interactions.length > 0))
    .map((n) => ({
      windowTitle: activeApp || n.type,
      text: n.label || n.value || n.name || '',
      contentDesc: n.name && n.name !== n.label ? n.name : '',
      resourceId: n.type,
      interactions: n.interactions,
      bounds: n.bounds,
      x: n.rect.cx,
      y: n.rect.cy
    }))
    .slice(0, 80);

  return {
    serial: udid,
    activeWindow: activeApp || 'iOS',
    elements
  };
}

/**
 * Builds a W3C touch pointer action array for single or batched iOS taps/delays.
 */
export function buildIosPointerActions(steps = []) {
  if (!Array.isArray(steps) || steps.length === 0) {
    throw new Error('iOS action steps must be non-empty.');
  }
  const pointerActions = [];
  let totalPauseMs = 0;

  for (const step of steps) {
    if (step?.type === 'tap') {
      const nx = Math.round(Number(step.x));
      const ny = Math.round(Number(step.y));
      if (!Number.isFinite(nx) || !Number.isFinite(ny) || nx < 0 || ny < 0) {
        throw new Error('إحداثيات النقر غير صالحة.');
      }
      pointerActions.push(
        { type: 'pointerMove', duration: 0, x: nx, y: ny },
        { type: 'pointerDown', button: 0 },
        { type: 'pause', duration: 25 },
        { type: 'pointerUp', button: 0 }
      );
      totalPauseMs += 25;
    } else if (step?.type === 'sleepMs') {
      const ms = Math.max(50, Math.min(8000, Math.round(Number(step.ms) || 200)));
      pointerActions.push({ type: 'pause', duration: ms });
      totalPauseMs += ms;
    } else {
      throw new Error(`Unsupported iOS action step: ${step?.type}`);
    }
  }

  return { pointerActions, totalPauseMs };
}

/**
 * Executes multiple iOS taps + pauses inside a single WDA W3C `/actions` HTTP call.
 */
export async function sendIosActionSequence(requestedUdid, steps = []) {
  const udid = await resolveActiveIosUdid(requestedUdid);
  if (!udid) throw new Error('لا يوجد جهاز آيفون متصل.');
  const { pointerActions, totalPauseMs } = buildIosPointerActions(steps);

  const runOnWda = async (preferCache) => {
    const wda = await resolveWdaEndpoint(udid, { preferCache });
    if (!wda) throw new Error('WebDriverAgent غير مشغل على الآيفون.');
    const sid = await ensureWdaSession(wda.baseUrl, wda.statusJson);
    const res = await fetchJson(`${wda.baseUrl}/session/${encodeURIComponent(sid)}/actions`, {
      method: 'POST',
      body: {
        actions: [
          {
            type: 'pointer',
            id: 'finger1',
            parameters: { pointerType: 'touch' },
            actions: pointerActions
          }
        ]
      },
      timeoutMs: Math.max(5000, totalPauseMs + 4000)
    });
    if (!res.ok) throw new Error(`WDA action failed (${res.status})`);
  };

  try {
    await runOnWda(true);
  } catch {
    invalidateWdaCache();
    await runOnWda(false);
  }

  return { ok: true, serial: udid, stepsCount: steps.length };
}

export async function sendIosTap(requestedUdid, x, y) {
  const nx = Math.round(Number(x));
  const ny = Math.round(Number(y));
  const res = await sendIosActionSequence(requestedUdid, [{ type: 'tap', x: nx, y: ny }]);
  return { ok: true, serial: res.serial, x: nx, y: ny };
}

export async function sendIosSwipe(requestedUdid, x1, y1, x2, y2, durationMs = 260) {
  const udid = await resolveActiveIosUdid(requestedUdid);
  if (!udid) throw new Error('لا يوجد جهاز آيفون متصل.');
  const coords = [x1, y1, x2, y2].map((v) => Math.round(Number(v)));
  if (coords.some((v) => !Number.isFinite(v) || v < 0)) {
    throw new Error('إحداثيات التمرير غير صالحة.');
  }
  const dur = Math.max(80, Math.min(2000, Math.round(Number(durationMs) || 260)));
  const wda = await resolveWdaEndpoint(udid, { preferCache: true });
  if (!wda) throw new Error('WebDriverAgent غير مشغل على الآيفون.');
  const sid = await ensureWdaSession(wda.baseUrl, wda.statusJson);

  await fetchJson(`${wda.baseUrl}/session/${encodeURIComponent(sid)}/actions`, {
    method: 'POST',
    body: {
      actions: [
        {
          type: 'pointer',
          id: 'finger1',
          parameters: { pointerType: 'touch' },
          actions: [
            { type: 'pointerMove', duration: 0, x: coords[0], y: coords[1] },
            { type: 'pointerDown', button: 0 },
            { type: 'pointerMove', duration: dur, x: coords[2], y: coords[3] },
            { type: 'pointerUp', button: 0 }
          ]
        }
      ]
    },
    timeoutMs: 7000
  });
  return { ok: true, serial: udid };
}

export async function sendIosText(requestedUdid, text, submit = false) {
  const udid = await resolveActiveIosUdid(requestedUdid);
  if (!udid) throw new Error('لا يوجد جهاز آيفون متصل.');
  const value = String(text ?? '');
  if (!value) throw new Error('النص لا يمكن أن يكون فارغًا.');
  const wda = await resolveWdaEndpoint(udid, { preferCache: true });
  if (!wda) throw new Error('WebDriverAgent غير مشغل على الآيفون.');
  const sid = await ensureWdaSession(wda.baseUrl, wda.statusJson);

  await fetchJson(`${wda.baseUrl}/session/${encodeURIComponent(sid)}/wda/keys`, {
    method: 'POST',
    body: {
      value: Array.from(submit ? `${value}\n` : value)
    },
    timeoutMs: 6000
  });
  return { ok: true, serial: udid };
}

export async function sendIosKey(requestedUdid, keycode) {
  const udid = await resolveActiveIosUdid(requestedUdid);
  if (!udid) throw new Error('لا يوجد جهاز آيفون متصل.');
  const wda = await resolveWdaEndpoint(udid, { preferCache: true });
  if (!wda) throw new Error('WebDriverAgent غير مشغل على الآيفون.');

  const code = String(keycode || '').trim().toUpperCase();
  if (code === 'KEYCODE_HOME') {
    await fetchJson(`${wda.baseUrl}/wda/homescreen`, { method: 'POST', body: {}, timeoutMs: 5000 });
  } else if (code === 'KEYCODE_BACK') {
    const screen = await fetchJson(`${wda.baseUrl}/wda/screen`, { timeoutMs: 2500 }).catch(() => null);
    const cy = Math.round((Number(screen?.json?.value?.screenSize?.height) || 926) * 0.5);
    await sendIosSwipe(udid, 4, cy, 260, cy, 220);
  } else if (code === 'KEYCODE_POWER') {
    await fetchJson(`${wda.baseUrl}/wda/lock`, { method: 'POST', body: {}, timeoutMs: 5000 });
  } else if (code === 'KEYCODE_UNLOCK') {
    await fetchJson(`${wda.baseUrl}/wda/unlock`, { method: 'POST', body: {}, timeoutMs: 5000 });
  } else if (code === 'KEYCODE_VOLUME_UP') {
    await fetchJson(`${wda.baseUrl}/wda/pressButton`, { method: 'POST', body: { name: 'volumeUp' }, timeoutMs: 4000 });
  } else if (code === 'KEYCODE_VOLUME_DOWN') {
    await fetchJson(`${wda.baseUrl}/wda/pressButton`, { method: 'POST', body: { name: 'volumeDown' }, timeoutMs: 4000 });
  } else if (code === 'KEYCODE_ENTER') {
    await sendIosText(udid, '\n', false);
  } else if (code === 'KEYCODE_DEL') {
    await sendIosText(udid, '\b', false);
  } else {
    throw new Error(`زر غير مدعوم على iOS: ${code}`);
  }
  return { ok: true, serial: udid, keycode: code };
}

export async function launchIosSnapchat(requestedUdid) {
  const udid = await resolveActiveIosUdid(requestedUdid);
  if (!udid) throw new Error('لا يوجد جهاز آيفون متصل.');
  const wda = await resolveWdaEndpoint(udid, { preferCache: true });
  if (wda) {
    const sid = await ensureWdaSession(wda.baseUrl, wda.statusJson);
    await fetchJson(`${wda.baseUrl}/session/${encodeURIComponent(sid)}/wda/apps/launch`, {
      method: 'POST',
      body: { bundleId: SNAPCHAT_IOS_BUNDLE_ID },
      timeoutMs: 8000
    });
    return { ok: true, serial: udid };
  }

  await runPmd3(['developer', 'dvt', 'launch', SNAPCHAT_IOS_BUNDLE_ID, '--tunnel', udid], { timeout: 10000 });
  return { ok: true, serial: udid };
}

/**
 * Accepts an active native iOS alert dialog (e.g. "Remove / Yes" friend removal prompt)
 * in < 50ms without needing an expensive full-hierarchy page source dump.
 */
export async function acceptIosAlert(requestedUdid) {
  const udid = await resolveActiveIosUdid(requestedUdid);
  if (!udid) return { ok: false, error: 'No device' };
  const wda = await resolveWdaEndpoint(udid, { preferCache: true });
  if (!wda) return { ok: false, error: 'WDA unreachable' };
  const sid = await ensureWdaSession(wda.baseUrl, wda.statusJson);
  const res = await fetchJson(`${wda.baseUrl}/session/${encodeURIComponent(sid)}/alert/accept`, {
    method: 'POST',
    body: {},
    timeoutMs: 2500
  });
  return {
    ok: res.ok,
    status: res.status,
    hasAlert: !res.json?.value?.error || res.json?.value?.error !== 'no such alert'
  };
}

/**
 * Dismisses an active native iOS alert dialog.
 */
export async function dismissIosAlert(requestedUdid) {
  const udid = await resolveActiveIosUdid(requestedUdid);
  if (!udid) return { ok: false, error: 'No device' };
  const wda = await resolveWdaEndpoint(udid, { preferCache: true });
  if (!wda) return { ok: false, error: 'WDA unreachable' };
  const sid = await ensureWdaSession(wda.baseUrl, wda.statusJson);
  const res = await fetchJson(`${wda.baseUrl}/session/${encodeURIComponent(sid)}/alert/dismiss`, {
    method: 'POST',
    body: {},
    timeoutMs: 2500
  });
  return {
    ok: res.ok,
    status: res.status,
    hasAlert: !res.json?.value?.error || res.json?.value?.error !== 'no such alert'
  };
}


