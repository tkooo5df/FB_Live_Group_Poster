import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const DEVICE_HUB_PORT = Number(process.env.DEVICE_HUB_PORT || 8765);
const DEVICE_HUB_URL = `http://127.0.0.1:${DEVICE_HUB_PORT}`;

const ALLOWED_KEYCODES = new Set([
  'KEYCODE_HOME',
  'KEYCODE_BACK',
  'KEYCODE_APP_SWITCH',
  'KEYCODE_ENTER',
  'KEYCODE_DEL',
  'KEYCODE_POWER',
  'KEYCODE_VOLUME_UP',
  'KEYCODE_VOLUME_DOWN',
  'KEYCODE_CAMERA',
  'KEYCODE_DPAD_UP',
  'KEYCODE_DPAD_DOWN',
  'KEYCODE_DPAD_LEFT',
  'KEYCODE_DPAD_RIGHT'
]);

function resolveAdbBin() {
  if (process.env.ADB_PATH && fs.existsSync(process.env.ADB_PATH)) {
    return process.env.ADB_PATH;
  }
  const sdkAdb = path.join(
    process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'),
    'Android',
    'Sdk',
    'platform-tools',
    process.platform === 'win32' ? 'adb.exe' : 'adb'
  );
  if (fs.existsSync(sdkAdb)) return sdkAdb;
  return 'adb';
}

function resolveEmulatorBin() {
  const sdkEmu = path.join(
    process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'),
    'Android',
    'Sdk',
    'emulator',
    process.platform === 'win32' ? 'emulator.exe' : 'emulator'
  );
  if (fs.existsSync(sdkEmu)) return sdkEmu;
  return 'emulator';
}

function resolveAndroidCliBin() {
  const directBin = path.join(
    os.homedir(),
    '.android',
    'bin',
    process.platform === 'win32' ? 'android-cli.exe' : 'android-cli'
  );
  if (fs.existsSync(directBin)) return directBin;
  const cliBin =
    process.platform === 'win32'
      ? path.join(os.homedir(), 'AppData', 'AndroidCLI', 'android.exe')
      : path.join(os.homedir(), '.local', 'bin', 'android');
  if (fs.existsSync(cliBin)) return cliBin;
  return 'android';
}

async function runAdb(args, { encoding = 'utf8', timeout = 12000, maxBuffer = 16 * 1024 * 1024 } = {}) {
  const adb = resolveAdbBin();
  return execFileAsync(adb, args, {
    encoding,
    timeout,
    maxBuffer,
    windowsHide: true,
    env: {
      ...process.env,
      ADB_MDNS_OPENSCREEN: '1'
    }
  });
}

async function checkDeviceHubOnline() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);
  try {
    const res = await fetch(`${DEVICE_HUB_URL}/api/status`, { signal: controller.signal });
    if (!res.ok) return false;
    const data = await res.json().catch(() => null);
    return data?.status === 'ok';
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function listAdbDevices() {
  try {
    const { stdout } = await runAdb(['devices', '-l']);
    const lines = String(stdout || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('List of devices attached') && !l.startsWith('*'));

    return lines
      .map((line) => {
        const parts = line.split(/\s+/);
        const serial = parts[0];
        const state = parts[1] || 'unknown';
        const meta = {};
        for (const token of parts.slice(2)) {
          const idx = token.indexOf(':');
          if (idx > 0) {
            meta[token.slice(0, idx)] = token.slice(idx + 1);
          }
        }
        return {
          serial,
          state,
          online: state === 'device',
          model: meta.model || serial,
          device: meta.device || ''
        };
      })
      .filter((d) => Boolean(d.serial));
  } catch {
    return [];
  }
}

export async function resolveActiveSerial(requestedSerial) {
  const devices = await listAdbDevices();
  const online = devices.filter((d) => d.online);
  if (requestedSerial) {
    const match = online.find((d) => d.serial === requestedSerial);
    if (match) return match.serial;
  }
  const preferred = online.find((d) => !d.serial.startsWith('emulator-')) || online[0];
  return preferred ? preferred.serial : null;
}

export async function getCurrentFocusFast(requestedSerial) {
  const serial = await resolveActiveSerial(requestedSerial);
  if (!serial) return '';
  try {
    const { stdout } = await runAdb(['-s', serial, 'shell', 'dumpsys', 'window', 'displays'], {
      timeout: 4000
    });
    const m = String(stdout || '').match(/mCurrentFocus=Window\{[^\s]+\s+[^\s]+\s+([^}]+)\}/);
    return m ? m[1].trim() : '';
  } catch {
    return '';
  }
}

export async function getAndroidStatus(requestedSerial) {
  const [devices, deviceHubOnline] = await Promise.all([listAdbDevices(), checkDeviceHubOnline()]);
  const serial =
    (requestedSerial && devices.find((d) => d.serial === requestedSerial && d.online)?.serial) ||
    devices.find((d) => d.online && !d.serial.startsWith('emulator-'))?.serial ||
    devices.find((d) => d.online)?.serial ||
    null;

  let width = 720;
  let height = 1600;
  let androidVersion = null;
  let snapchatInstalled = false;
  let currentFocus = '';

  if (serial) {
    const [sizeRes, verRes, pkgRes, focusRes] = await Promise.allSettled([
      runAdb(['-s', serial, 'shell', 'wm', 'size']),
      runAdb(['-s', serial, 'shell', 'getprop', 'ro.build.version.release']),
      runAdb(['-s', serial, 'shell', 'pm', 'list', 'packages', 'com.snapchat.android']),
      runAdb(['-s', serial, 'shell', 'dumpsys', 'window', 'displays'])
    ]);

    if (sizeRes.status === 'fulfilled') {
      const m = String(sizeRes.value.stdout || '').match(/(\d+)x(\d+)/);
      if (m) {
        width = Number(m[1]) || width;
        height = Number(m[2]) || height;
      }
    }
    if (verRes.status === 'fulfilled') {
      androidVersion = String(verRes.value.stdout || '').trim() || null;
    }
    if (pkgRes.status === 'fulfilled') {
      snapchatInstalled = String(pkgRes.value.stdout || '').includes('package:com.snapchat.android');
    }
    if (focusRes.status === 'fulfilled') {
      const m = String(focusRes.value.stdout || '').match(/mCurrentFocus=Window\{[^\s]+\s+[^\s]+\s+([^}]+)\}/);
      if (m) currentFocus = m[1].trim();
    }
  }

  return {
    serial,
    online: Boolean(serial),
    devices,
    width,
    height,
    androidVersion,
    snapchatInstalled,
    currentFocus,
    deviceHubOnline,
    deviceHubUrl: DEVICE_HUB_URL
  };
}

export async function captureAndroidScreen(requestedSerial) {
  const serial = await resolveActiveSerial(requestedSerial);
  if (!serial) {
    throw new Error('No online Android device or emulator found.');
  }
  const { stdout } = await runAdb(['-s', serial, 'exec-out', 'screencap', '-p'], {
    encoding: 'buffer',
    timeout: 10000,
    maxBuffer: 25 * 1024 * 1024
  });
  return stdout;
}

function flattenLayoutNodes(nodes, windowTitle, acc = []) {
  if (!Array.isArray(nodes)) return acc;
  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue;
    const text = typeof node.text === 'string' ? node.text.trim() : '';
    const contentDesc = typeof node['content-desc'] === 'string' ? node['content-desc'].trim() : '';
    const resourceId = typeof node['resource-id'] === 'string' ? node['resource-id'].trim() : '';
    const interactions = Array.isArray(node.interactions) ? node.interactions : [];
    const centerMatch = typeof node.center === 'string' ? node.center.match(/\[(\d+),(\d+)\]/) : null;
    if ((text || contentDesc || interactions.includes('CLICKABLE')) && centerMatch) {
      acc.push({
        windowTitle: windowTitle || '',
        text,
        contentDesc,
        resourceId,
        interactions,
        bounds: node.bounds || '',
        x: Number(centerMatch[1]),
        y: Number(centerMatch[2])
      });
    }
    if (Array.isArray(node.children)) {
      flattenLayoutNodes(node.children, windowTitle, acc);
    }
  }
  return acc;
}

export async function getAndroidLayout(requestedSerial) {
  const serial = await resolveActiveSerial(requestedSerial);
  if (!serial) {
    throw new Error('No online Android device or emulator found.');
  }
  const cli = resolveAndroidCliBin();
  const { stdout } = await execFileAsync(cli, ['--no-metrics', 'layout', '--no-idle', '--device', serial], {
    encoding: 'utf8',
    timeout: 35000,
    maxBuffer: 8 * 1024 * 1024,
    windowsHide: true
  });
  const parsed = JSON.parse(stdout || '[]');
  const elements = [];
  for (const win of Array.isArray(parsed) ? parsed : []) {
    if (win?.type === 'SYSTEM') continue;
    flattenLayoutNodes(win?.content, win?.['window-title'] || '', elements);
  }
  return {
    serial,
    activeWindow: (Array.isArray(parsed) ? parsed.find((w) => w?.active) : null)?.['window-title'] || '',
    elements: elements.slice(0, 60)
  };
}

export async function sendAndroidTap(requestedSerial, x, y) {
  const serial = await resolveActiveSerial(requestedSerial);
  if (!serial) throw new Error('No online Android device or emulator found.');
  const nx = Math.round(Number(x));
  const ny = Math.round(Number(y));
  if (!Number.isFinite(nx) || !Number.isFinite(ny) || nx < 0 || ny < 0) {
    throw new Error('Invalid tap coordinates.');
  }
  await runAdb(['-s', serial, 'shell', 'input', 'tap', String(nx), String(ny)]);
  return { ok: true, serial, x: nx, y: ny };
}

/**
 * Builds a single sanitized adb shell command string for sequential UI actions.
 */
export function buildAndroidActionShellCommand(steps = []) {
  if (!Array.isArray(steps) || steps.length === 0) {
    throw new Error('Action steps must be a non-empty array.');
  }
  const parts = [];
  let totalSleepMs = 0;

  for (const step of steps) {
    if (!step || typeof step !== 'object') {
      throw new Error('Invalid action step.');
    }
    if (step.type === 'tap') {
      const nx = Math.round(Number(step.x));
      const ny = Math.round(Number(step.y));
      if (!Number.isFinite(nx) || !Number.isFinite(ny) || nx < 0 || ny < 0) {
        throw new Error('Invalid tap coordinates in action sequence.');
      }
      parts.push(`input tap ${nx} ${ny}`);
    } else if (step.type === 'key') {
      const code = String(step.keycode || '').trim().toUpperCase();
      if (!ALLOWED_KEYCODES.has(code)) {
        throw new Error(`Unsupported keycode in action sequence: ${code}`);
      }
      parts.push(`input keyevent ${code}`);
    } else if (step.type === 'sleepMs') {
      const ms = Math.max(50, Math.min(10000, Math.round(Number(step.ms) || 200)));
      totalSleepMs += ms;
      parts.push(`sleep ${(ms / 1000).toFixed(2)}`);
    } else {
      throw new Error(`Unsupported action step type: ${step.type}`);
    }
  }

  return {
    command: parts.join('; '),
    totalSleepMs
  };
}

/**
 * Executes a sequence of taps, key events, and delays in a single adb shell session.
 */
export async function sendAndroidActionSequence(requestedSerial, steps = []) {
  const serial = await resolveActiveSerial(requestedSerial);
  if (!serial) throw new Error('No online Android device or emulator found.');
  const { command, totalSleepMs } = buildAndroidActionShellCommand(steps);
  await runAdb(['-s', serial, 'shell', command], {
    timeout: Math.max(12000, totalSleepMs + 8000)
  });
  return { ok: true, serial, stepsCount: steps.length };
}

export async function sendAndroidSwipe(requestedSerial, x1, y1, x2, y2, durationMs = 280) {
  const serial = await resolveActiveSerial(requestedSerial);
  if (!serial) throw new Error('No online Android device or emulator found.');
  const coords = [x1, y1, x2, y2].map((v) => Math.round(Number(v)));
  if (coords.some((v) => !Number.isFinite(v) || v < 0)) {
    throw new Error('Invalid swipe coordinates.');
  }
  const dur = Math.max(80, Math.min(2000, Math.round(Number(durationMs) || 280)));
  await runAdb(['-s', serial, 'shell', 'input', 'swipe', ...coords.map(String), String(dur)]);
  return { ok: true, serial };
}

function escapeAdbInputText(raw) {
  // adb shell input text expects %s for spaces and escaped shell metacharacters
  return String(raw || '')
    .replace(/\\/g, '\\\\')
    .replace(/ /g, '%s')
    .replace(/([&|;<>()$`"'*?\[\]#~=%])/g, '\\$1');
}

export async function sendAndroidText(requestedSerial, text, submit = false) {
  const serial = await resolveActiveSerial(requestedSerial);
  if (!serial) throw new Error('No online Android device or emulator found.');
  const value = String(text ?? '');
  if (!value) throw new Error('Text cannot be empty.');
  const escaped = escapeAdbInputText(value);
  await runAdb(['-s', serial, 'shell', 'input', 'text', escaped]);
  if (submit) {
    await runAdb(['-s', serial, 'shell', 'input', 'keyevent', 'KEYCODE_ENTER']);
  }
  return { ok: true, serial };
}

export async function sendAndroidKey(requestedSerial, keycode) {
  const serial = await resolveActiveSerial(requestedSerial);
  if (!serial) throw new Error('No online Android device or emulator found.');
  const code = String(keycode || '').trim().toUpperCase();
  if (!ALLOWED_KEYCODES.has(code)) {
    throw new Error(`Unsupported keycode: ${code}`);
  }
  await runAdb(['-s', serial, 'shell', 'input', 'keyevent', code]);
  return { ok: true, serial, keycode: code };
}

export async function launchSnapchatApp(requestedSerial) {
  const serial = await resolveActiveSerial(requestedSerial);
  if (!serial) throw new Error('No online Android device or emulator found.');
  await runAdb(['-s', serial, 'shell', 'monkey', '-p', 'com.snapchat.android', '-c', 'android.intent.category.LAUNCHER', '1']);
  return { ok: true, serial };
}

export async function openSnapchatInPlayStore(requestedSerial) {
  const serial = await resolveActiveSerial(requestedSerial);
  if (!serial) throw new Error('No online Android device or emulator found.');
  await runAdb([
    '-s',
    serial,
    'shell',
    'am',
    'start',
    '-a',
    'android.intent.action.VIEW',
    '-d',
    'market://details?id=com.snapchat.android'
  ]);
  return { ok: true, serial };
}

export async function startAndroidEmulator(avd = 'medium_phone') {
  const devices = await listAdbDevices();
  const alreadyOnline = devices.find((d) => d.online && d.serial.startsWith('emulator-'));
  if (alreadyOnline) {
    return { ok: true, alreadyRunning: true, serial: alreadyOnline.serial };
  }
  const emuBin = resolveEmulatorBin();
  const child = spawn(emuBin, ['-avd', String(avd || 'medium_phone'), '-gpu', 'host', '-no-boot-anim'], {
    detached: true,
    stdio: 'ignore'
  });
  child.unref();
  return { ok: true, started: true, avd };
}

export async function startDeviceHubServer() {
  if (await checkDeviceHubOnline()) {
    return { ok: true, alreadyRunning: true, url: DEVICE_HUB_URL };
  }
  const cli = resolveAndroidCliBin();
  const child = spawn(cli, ['sidecar', 'run', 'device-hub'], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    env: {
      ...process.env,
      ANDROID_CLI_SIDECAR: '1',
      ANTIGRAVITY_SIDECAR_WEB_PORT: String(DEVICE_HUB_PORT)
    }
  });
  child.unref();
  return { ok: true, started: true, url: DEVICE_HUB_URL };
}

export async function connectAndroidWifi({ address, pairCode } = {}) {
  const target = String(address || '').trim();
  if (!/^[a-zA-Z0-9.\-_:\[\]]+:\d{2,5}$/.test(target)) {
    throw new Error('أدخل عنوان IP:PORT صحيح (مثال: 192.168.1.25:38451).');
  }
  const code = String(pairCode || '').trim();
  if (code) {
    const { stdout, stderr } = await runAdb(['pair', target, code], { timeout: 15000 });
    const msg = `${stdout || ''} ${stderr || ''}`.trim();
    if (/failed|error|invalid|cannot|unable/i.test(msg)) {
      throw new Error(msg || 'فشل إقران ADB اللاسلكي.');
    }
    return { ok: true, paired: true, target, message: msg || `Paired ${target}` };
  }

  const { stdout, stderr } = await runAdb(['connect', target], { timeout: 15000 });
  const msg = `${stdout || ''} ${stderr || ''}`.trim();
  if (/failed|unable to connect|cannot connect|refused/i.test(msg)) {
    throw new Error(msg || `تعذر الاتصال بـ ${target}`);
  }
  const status = await getAndroidStatus(target);
  return { ok: true, connected: true, target, message: msg || `Connected to ${target}`, status };
}

export function parseAdbMdnsServices(output = '') {
  const lines = String(output || '').split(/\r?\n/);
  const devices = [];
  const seen = new Set();
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || /^list of discovered/i.test(line) || /^error:/i.test(line)) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 3) continue;
    const address = parts[parts.length - 1];
    const service = parts[parts.length - 2];
    const name = parts.slice(0, parts.length - 2).join(' ');
    if (!/:\d{2,5}$/.test(address)) continue;
    const type = /pairing/i.test(service) ? 'pairing' : 'connect';
    const key = `${type}:${address}`;
    if (seen.has(key)) continue;
    seen.add(key);
    devices.push({ name, service, type, address });
  }
  return devices;
}

export async function discoverAndroidWifiDevices() {
  let stdout = '';
  try {
    const res = await runAdb(['mdns', 'services'], { timeout: 6000 });
    stdout = `${res.stdout || ''}\n${res.stderr || ''}`;
  } catch {
    stdout = '';
  }
  if (/mdns daemon unavailable/i.test(stdout) || !stdout.trim()) {
    await runAdb(['kill-server'], { timeout: 5000 }).catch(() => {});
    await runAdb(['start-server'], { timeout: 8000 }).catch(() => {});
    await new Promise((r) => setTimeout(r, 1500));
    const res2 = await runAdb(['mdns', 'services'], { timeout: 6000 }).catch(() => ({ stdout: '', stderr: '' }));
    stdout = `${res2.stdout || ''}\n${res2.stderr || ''}`;
  }
  return { ok: true, devices: parseAdbMdnsServices(stdout) };
}

