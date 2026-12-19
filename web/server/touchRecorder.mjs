import crypto from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  getAndroidStatus,
  resolveActiveSerial,
  sendAndroidKey,
  sendAndroidSwipe,
  sendAndroidTap,
  sendAndroidText
} from './androidManager.mjs';
import {
  getIosStatus,
  resolveActiveIosUdid,
  sendIosKey,
  sendIosSwipe,
  sendIosTap,
  sendIosText
} from './iosManager.mjs';
import { getActiveWorkspaceId, getWorkspaceDir } from './store.mjs';

const execFileAsync = promisify(execFile);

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

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getMacrosStorePath() {
  const wsDir = getWorkspaceDir(getActiveWorkspaceId());
  fs.mkdirSync(wsDir, { recursive: true });
  return path.join(wsDir, 'snapchat-macros.json');
}

export function loadMacrosStore() {
  const filePath = getMacrosStorePath();
  if (!fs.existsSync(filePath)) {
    return { workflows: [] };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return {
      workflows: Array.isArray(parsed?.workflows) ? parsed.workflows : []
    };
  } catch {
    return { workflows: [] };
  }
}

export function saveMacrosStore(data) {
  const filePath = getMacrosStorePath();
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
  return data;
}

export function parseGeteventTouchDevices(output) {
  const blocks = String(output || '').split(/add device \d+:\s*/);
  const candidates = [];

  for (const block of blocks) {
    const lines = block.split(/\r?\n/);
    const devicePath = (lines[0] || '').trim();
    if (!devicePath.startsWith('/dev/input/')) continue;

    const nameMatch = block.match(/name:\s*"([^"]+)"/);
    const xMatch = block.match(/ABS_MT_POSITION_X\s*:[^\n]*min\s+(-?\d+),\s*max\s+(\d+)/);
    const yMatch = block.match(/ABS_MT_POSITION_Y\s*:[^\n]*min\s+(-?\d+),\s*max\s+(\d+)/);
    if (xMatch && yMatch) {
      candidates.push({
        path: devicePath,
        name: nameMatch ? nameMatch[1] : devicePath,
        minX: Number(xMatch[1]),
        maxX: Number(xMatch[2]),
        minY: Number(yMatch[1]),
        maxY: Number(yMatch[2])
      });
    }
  }
  return candidates;
}

export function scaleTouchCoord(raw, min, max, screenSize) {
  if (max <= min) return Math.round(raw);
  const ratio = Math.max(0, Math.min(1, (raw - min) / (max - min)));
  return Math.round(ratio * Math.max(1, screenSize - 1));
}

class TouchRecorderService {
  constructor() {
    this.recording = false;
    this.platform = 'android';
    this.serial = null;
    this.touchDevice = null;
    this.screenWidth = 1080;
    this.screenHeight = 2400;
    this.steps = [];
    this.lastStepAt = null;
    this._proc = null;
    this._lineBuf = '';
    this.lastWebActionAt = 0;

    // Replay state
    this.replayStatus = 'idle'; // idle | running | stopping | completed | error
    this.replayWorkflowId = null;
    this.replayLoop = 0;
    this.replayTotalLoops = 1;
    this.replayStepIndex = 0;
    this.replayError = '';
    this.replayLogs = [];
    this._replayStop = false;
    this._replayPromise = null;
  }

  _logReplay(level, message) {
    this.replayLogs = [
      {
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        level,
        message
      },
      ...this.replayLogs
    ].slice(0, 100);
  }

  getState() {
    const store = loadMacrosStore();
    return {
      recording: this.recording,
      platform: this.platform,
      serial: this.serial,
      touchDevice: this.touchDevice?.path || null,
      touchDeviceName: this.touchDevice?.name || null,
      steps: this.steps,
      workflows: store.workflows,
      replay: {
        status: this.replayStatus,
        workflowId: this.replayWorkflowId,
        currentLoop: this.replayLoop,
        totalLoops: this.replayTotalLoops,
        currentStepIndex: this.replayStepIndex,
        error: this.replayError,
        logs: this.replayLogs
      }
    };
  }

  async startRecording(requestedSerial, requestedPlatform = 'android') {
    if (this.recording) {
      return this.getState();
    }
    const platform = requestedPlatform === 'ios' ? 'ios' : 'android';
    this.platform = platform;

    if (platform === 'ios') {
      const udid = await resolveActiveIosUdid(requestedSerial);
      if (!udid) {
        throw new Error('لا يوجد جهاز آيفون متصل حاليًا.');
      }
      const devStatus = await getIosStatus(udid);
      this.screenWidth = devStatus.width || 428;
      this.screenHeight = devStatus.height || 926;
      this.serial = udid;
      this.steps = [];
      this.lastStepAt = Date.now();
      this._lineBuf = '';
      this.touchDevice = { path: 'wda-web-ui', name: 'iPhone Web UI' };
      this.recording = true;
      return this.getState();
    }

    const serial = await resolveActiveSerial(requestedSerial);
    if (!serial) {
      throw new Error('لا يوجد هاتف أندرويد متصل حاليًا.');
    }

    const devStatus = await getAndroidStatus(serial);
    this.screenWidth = devStatus.width || 1080;
    this.screenHeight = devStatus.height || 2400;
    this.serial = serial;
    this.steps = [];
    this.lastStepAt = Date.now();
    this._lineBuf = '';

    // Detect touchscreen hardware device for direct finger touch capturing
    let touchDev = null;
    try {
      const adb = resolveAdbBin();
      const { stdout } = await execFileAsync(adb, ['-s', serial, 'shell', 'getevent', '-lp'], {
        encoding: 'utf8',
        timeout: 8000,
        windowsHide: true
      });
      const devices = parseGeteventTouchDevices(stdout);
      touchDev = devices[0] || null;
    } catch {
      touchDev = null;
    }

    this.touchDevice = touchDev;
    this.recording = true;

    if (touchDev) {
      this._spawnGeteventListener(serial, touchDev);
    }

    return this.getState();
  }

  _spawnGeteventListener(serial, touchDev) {
    const adb = resolveAdbBin();
    const proc = spawn(adb, ['-s', serial, 'shell', 'getevent', '-lt', touchDev.path], {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    });
    this._proc = proc;

    let active = false;
    let startX = null;
    let startY = null;
    let curX = null;
    let curY = null;
    let downAt = 0;

    const finalizeGesture = () => {
      if (!active || startX === null || startY === null) {
        active = false;
        startX = null;
        startY = null;
        return;
      }
      const endX = curX !== null ? curX : startX;
      const endY = curY !== null ? curY : startY;
      const sx = scaleTouchCoord(startX, touchDev.minX, touchDev.maxX, this.screenWidth);
      const sy = scaleTouchCoord(startY, touchDev.minY, touchDev.maxY, this.screenHeight);
      const ex = scaleTouchCoord(endX, touchDev.minX, touchDev.maxX, this.screenWidth);
      const ey = scaleTouchCoord(endY, touchDev.minY, touchDev.maxY, this.screenHeight);
      const now = Date.now();
      const dur = Math.max(80, Math.min(2000, now - downAt));
      const dist = Math.hypot(ex - sx, ey - sy);

      // Ignore if a web UI action just occurred in the last 180ms
      if (now - this.lastWebActionAt > 180 && this.recording) {
        const delayBeforeMs = this.lastStepAt ? Math.min(15000, Math.max(250, now - this.lastStepAt)) : 600;
        this.lastStepAt = now;

        if (dist < 26) {
          this.steps.push({
            id: crypto.randomUUID(),
            type: 'tap',
            x: sx,
            y: sy,
            delayBeforeMs,
            source: 'phone_touch',
            label: `نقر (${sx}, ${sy})`,
            createdAt: new Date().toISOString()
          });
        } else {
          this.steps.push({
            id: crypto.randomUUID(),
            type: 'swipe',
            x1: sx,
            y1: sy,
            x2: ex,
            y2: ey,
            durationMs: dur,
            delayBeforeMs,
            source: 'phone_touch',
            label: `سحب (${sx},${sy}) → (${ex},${ey})`,
            createdAt: new Date().toISOString()
          });
        }
      }

      active = false;
      startX = null;
      startY = null;
      curX = null;
      curY = null;
    };

    proc.stdout.on('data', (chunk) => {
      this._lineBuf += chunk.toString('utf8');
      const lines = this._lineBuf.split(/\r?\n/);
      this._lineBuf = lines.pop() || '';

      for (const line of lines) {
        if (!this.recording) break;
        const xMatch = line.match(/ABS_MT_POSITION_X\s+([0-9a-fA-F]+)/);
        if (xMatch) {
          const val = parseInt(xMatch[1], 16);
          if (Number.isFinite(val)) {
            if (startX === null) startX = val;
            curX = val;
          }
          continue;
        }
        const yMatch = line.match(/ABS_MT_POSITION_Y\s+([0-9a-fA-F]+)/);
        if (yMatch) {
          const val = parseInt(yMatch[1], 16);
          if (Number.isFinite(val)) {
            if (startY === null) startY = val;
            curY = val;
          }
          continue;
        }
        if (/BTN_TOUCH\s+DOWN/.test(line)) {
          active = true;
          downAt = Date.now();
          continue;
        }
        if (/BTN_TOUCH\s+UP/.test(line)) {
          finalizeGesture();
          continue;
        }
        const trackMatch = line.match(/ABS_MT_TRACKING_ID\s+([0-9a-fA-F]+)/);
        if (trackMatch) {
          const tid = trackMatch[1].toLowerCase();
          if (tid === 'ffffffff') {
            finalizeGesture();
          } else if (!active) {
            active = true;
            downAt = Date.now();
          }
        }
      }
    });

    proc.on('close', () => {
      if (this._proc === proc) {
        this._proc = null;
      }
    });
  }

  recordWebAction(step) {
    if (!this.recording) return;
    const now = Date.now();
    this.lastWebActionAt = now;
    const delayBeforeMs = this.lastStepAt ? Math.min(15000, Math.max(250, now - this.lastStepAt)) : 600;
    this.lastStepAt = now;

    this.steps.push({
      id: crypto.randomUUID(),
      ...step,
      delayBeforeMs,
      source: 'web_ui',
      createdAt: new Date().toISOString()
    });
  }

  stopRecording() {
    this.recording = false;
    if (this._proc) {
      try {
        this._proc.kill();
      } catch {
        // Ignore
      }
      this._proc = null;
    }
    return this.getState();
  }

  clearRecordedSteps() {
    this.steps = [];
    return this.getState();
  }

  removeRecordedStep(stepId) {
    this.steps = this.steps.filter((s) => s.id !== stepId);
    return this.getState();
  }

  saveWorkflow(name) {
    const cleanName = String(name || '').trim() || `عمل سناب شات ${new Date().toLocaleTimeString()}`;
    if (this.steps.length === 0) {
      throw new Error('لا توجد خطوات مسجلة لحفظها.');
    }
    const store = loadMacrosStore();
    const workflow = {
      id: crypto.randomUUID(),
      name: cleanName,
      platform: this.platform || 'android',
      serial: this.serial,
      screenWidth: this.screenWidth,
      screenHeight: this.screenHeight,
      steps: [...this.steps],
      createdAt: new Date().toISOString()
    };
    store.workflows = [workflow, ...store.workflows].slice(0, 50);
    saveMacrosStore(store);
    return { workflow, ...this.getState() };
  }

  deleteWorkflow(id) {
    const store = loadMacrosStore();
    store.workflows = store.workflows.filter((w) => w.id !== id);
    saveMacrosStore(store);
    return this.getState();
  }

  stopReplay() {
    if (this.replayStatus === 'running') {
      this._replayStop = true;
      this.replayStatus = 'stopping';
      this._logReplay('warn', 'جاري إيقاف تشغيل العمل المحفوظ...');
    }
    return this.getState();
  }

  async startReplay({ workflowId, serial: requestedSerial, platform: requestedPlatform, repeatCount = 1 }) {
    if (this._replayPromise) {
      throw new Error('يوجد عمل محفوظ قيد التشغيل حاليًا.');
    }
    const store = loadMacrosStore();
    const workflow = store.workflows.find((w) => w.id === workflowId);
    if (!workflow || !Array.isArray(workflow.steps) || workflow.steps.length === 0) {
      throw new Error('لم يتم العثور على العمل المحفوظ.');
    }

    const platform = (requestedPlatform || workflow.platform) === 'ios' ? 'ios' : 'android';
    const serial = platform === 'ios'
      ? await resolveActiveIosUdid(requestedSerial || workflow.serial)
      : await resolveActiveSerial(requestedSerial || workflow.serial);
    if (!serial) {
      throw new Error(platform === 'ios' ? 'لا يوجد جهاز آيفون متصل حاليًا.' : 'لا يوجد هاتف أندرويد متصل حاليًا.');
    }

    const loops = Math.max(1, Math.min(200, Number(repeatCount) || 1));
    this.replayStatus = 'running';
    this.replayWorkflowId = workflow.id;
    this.replayLoop = 0;
    this.replayTotalLoops = loops;
    this.replayStepIndex = 0;
    this.replayError = '';
    this._replayStop = false;
    this._logReplay('info', `بدء تشغيل "${workflow.name}" (${platform === 'ios' ? 'آيفون' : 'أندرويد'} · ${loops} تكرار · ${workflow.steps.length} خطوة).`);

    const tapFn = platform === 'ios' ? sendIosTap : sendAndroidTap;
    const swipeFn = platform === 'ios' ? sendIosSwipe : sendAndroidSwipe;
    const keyFn = platform === 'ios' ? sendIosKey : sendAndroidKey;
    const textFn = platform === 'ios' ? sendIosText : sendAndroidText;

    this._replayPromise = (async () => {
      try {
        for (let loop = 1; loop <= loops; loop++) {
          if (this._replayStop) break;
          this.replayLoop = loop;
          for (let i = 0; i < workflow.steps.length; i++) {
            if (this._replayStop) break;
            this.replayStepIndex = i + 1;
            const step = workflow.steps[i];
            const waitMs = Math.max(250, Math.min(10000, Number(step.delayBeforeMs) || 600));
            await sleep(waitMs);
            if (this._replayStop) break;

            if (step.type === 'tap') {
              await tapFn(serial, step.x, step.y);
              this._logReplay('info', `[${loop}/${loops}] نقر (${step.x}, ${step.y})`);
            } else if (step.type === 'swipe') {
              await swipeFn(serial, step.x1, step.y1, step.x2, step.y2, step.durationMs || 280);
              this._logReplay('info', `[${loop}/${loops}] سحب (${step.x1},${step.y1}) → (${step.x2},${step.y2})`);
            } else if (step.type === 'key' && step.keycode) {
              await keyFn(serial, step.keycode);
              this._logReplay('info', `[${loop}/${loops}] زر ${step.keycode}`);
            } else if (step.type === 'text' && step.text) {
              await textFn(serial, step.text, Boolean(step.submit));
              this._logReplay('info', `[${loop}/${loops}] كتابة نص`);
            }
          }
        }
        this.replayStatus = this._replayStop ? 'idle' : 'completed';
        this._logReplay(
          this._replayStop ? 'warn' : 'success',
          this._replayStop ? 'تم إيقاف التشغيل.' : `اكتمل تشغيل "${workflow.name}" بنجاح.`
        );
      } catch (err) {
        this.replayStatus = 'error';
        this.replayError = err?.message || 'Replay failed';
        this._logReplay('error', `خطأ أثناء التشغيل: ${this.replayError}`);
      } finally {
        this._replayPromise = null;
      }
    })();

    return this.getState();
  }
}

export const touchRecorder = new TouchRecorderService();

