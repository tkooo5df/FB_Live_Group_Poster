import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import multer from 'multer';
import {
  UPLOADS_DIR,
  addScheduledPost,
  cancelScheduledPost,
  compactGroupLabel,
  createWorkspace,
  defaultCommentsState,
  defaultFriendsState,
  defaultIgCommentsState,
  defaultIgOutreachState,
  defaultLinkedInState,
  defaultMessagingState,
  defaultSocialState,
  deleteWorkspace,
  enforceDelay,
  ensureDirs,
  getActiveWorkspaceId,
  getScheduledPosts,
  isValidFacebookUrl,
  loadState,
  loadWorkspacesIndex,
  mergeTargets,
  normalizeCommentSettings,
  normalizeFriendSettings,
  normalizeIgCommentSettings,
  normalizeIgOutreachSettings,
  normalizeLinkedInSettings,
  normalizeMessagingSettings,
  normalizeSocialSettings,
  parseGroupUrls,
  recordFriendsCountSnapshot,
  recomputeFriendDailyStats,
  removeScheduledPost,
  saveState,
  setActiveWorkspaceId,
  updateScheduledPost,
  updateWorkspace,
  getWorkspaceUploadsDir,
  ALGERIAN_WILAYAS,
  DEFAULT_MARKETPLACE_SETTINGS,
  DEFAULT_MARKETPLACE_LISTING,
  defaultMarketplaceState,
  normalizeMarketplaceSettings,
  normalizeMarketplaceState
} from './store.mjs';
import { engine } from './engine.mjs';
import { TelegramPublisherBot } from './telegramBot.mjs';
import {
  captureAndroidScreen,
  connectAndroidWifi,
  discoverAndroidWifiDevices,
  getAndroidLayout,
  getAndroidStatus,
  launchSnapchatApp,
  openSnapchatInPlayStore,
  sendAndroidKey,
  sendAndroidSwipe,
  sendAndroidTap,
  sendAndroidText,
  startAndroidEmulator,
  startDeviceHubServer
} from './androidManager.mjs';
import {
  captureIosScreen,
  connectIosWifi,
  getIosLayout,
  getIosStatus,
  launchIosSnapchat,
  proxyIosMjpegStream,
  sendIosKey,
  sendIosSwipe,
  sendIosTap,
  sendIosText,
  startWdaOnIos,
  stopWdaOnIos
} from './iosManager.mjs';
import { snapchatCleanup } from './snapchatCleanup.mjs';
import { touchRecorder } from './touchRecorder.mjs';
import { whatsappManager } from './whatsappManager.mjs';
import { registerExternalApiRoutes } from './externalApi.mjs';

process.on('uncaughtException', (err) => {
  const msg = String(err?.message || '');
  if (
    msg.includes('Unexpected end of JSON input') ||
    msg.includes('Target page, context or browser has been closed') ||
    msg.includes('Browser has been closed')
  ) {
    console.warn('[Server Warning] Caught browser pipe disconnect:', msg);
    return;
  }
  console.error('[Server UncaughtException]', err);
});

process.on('unhandledRejection', (reason) => {
  console.warn('[Server UnhandledRejection]', reason);
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const PORT = Number(process.env.PORT || 3737);

ensureDirs();
whatsappManager.attachEngine(engine);
export const telegramBot = new TelegramPublisherBot(engine);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').slice(0, 12);
    cb(null, `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 500 * 1024 * 1024, files: 12 },
  fileFilter: (_req, file, cb) => {
    if (/^(image|video)\//i.test(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only image and video files are supported.'));
    }
  }
});

export function createApp() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use('/uploads', express.static(UPLOADS_DIR));

  app.get('/api/state', (_req, res) => {
    res.json(engine.getSnapshot());
  });

  app.get('/api/events', (req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive'
    });
    const unsubscribe = engine.subscribe(res);
    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
      }
    }, 20000);
    req.on('close', () => {
      clearInterval(keepAlive);
      unsubscribe();
    });
  });

  // Workspaces API
  app.get('/api/workspaces', (_req, res) => {
    res.json(loadWorkspacesIndex());
  });

  app.post('/api/workspaces', async (req, res) => {
    try {
      const { name, color, description, autoSwitch } = req.body || {};
      const newWs = createWorkspace({ name, color, description });
      engine.log('info', `Created new workspace "${newWs.name}" (${newWs.id}) with independent fresh groups and profile.`);
      if (autoSwitch !== false) {
        await engine.switchWorkspace(newWs.id);
      }
      res.json({
        workspace: newWs,
        index: loadWorkspacesIndex(),
        snapshot: engine.getSnapshot()
      });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.put('/api/workspaces/:id', (req, res) => {
    try {
      const { name, color, description } = req.body || {};
      const updated = updateWorkspace(req.params.id, { name, color, description });
      engine.emit();
      res.json({
        workspace: updated,
        index: loadWorkspacesIndex(),
        snapshot: engine.getSnapshot()
      });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/workspaces/switch', async (req, res) => {
    try {
      const { id } = req.body || {};
      if (!id) return res.status(400).json({ error: 'Workspace id is required.' });
      const snapshot = await engine.switchWorkspace(id);
      res.json(snapshot);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete('/api/workspaces/:id', async (req, res) => {
    try {
      const id = req.params.id;
      if (id === engine.currentWorkspaceId) {
        await engine.switchWorkspace('default');
      }
      const index = deleteWorkspace(id);
      engine.emit();
      res.json({
        index,
        snapshot: engine.getSnapshot()
      });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.put('/api/campaign', (req, res) => {
    const body = req.body || {};
    const state = loadState();

    if (typeof body.link === 'string') {
      const trimmed = body.link.trim();
      if (trimmed && !isValidFacebookUrl(trimmed)) {
        return res.status(400).json({ error: 'Enter a valid Facebook link or leave empty.' });
      }
      state.link = trimmed;
    }
    if (typeof body.message === 'string') {
      state.message = body.message;
    }
    if (body.delaySeconds !== undefined) {
      state.delaySeconds = enforceDelay(body.delaySeconds);
    }
    if (['manual_review', 'auto_post', 'dry_run'].includes(body.mode)) {
      state.mode = body.mode;
    }
    if (typeof body.darkTheme === 'boolean') {
      state.darkTheme = body.darkTheme;
    }
    if (typeof body.firstCommentEnabled === 'boolean') {
      state.firstCommentEnabled = body.firstCommentEnabled;
    }
    if (typeof body.firstCommentText === 'string') {
      state.firstCommentText = body.firstCommentText;
    }
    if (typeof body.spintaxEnabled === 'boolean') {
      state.spintaxEnabled = body.spintaxEnabled;
    }
    if (typeof body.humanWarmupEnabled === 'boolean') {
      state.humanWarmupEnabled = body.humanWarmupEnabled;
    }
    if (typeof body.randomDelayEnabled === 'boolean') {
      state.randomDelayEnabled = body.randomDelayEnabled;
    }
    if (body.randomDelayJitter !== undefined) {
      state.randomDelayJitter = Math.max(0, Math.min(60, Number(body.randomDelayJitter) || 15));
    }
    if (Array.isArray(body.hashtagPresets)) {
      state.hashtagPresets = body.hashtagPresets
        .map((s) => String(s || '').trim())
        .filter(Boolean)
        .slice(0, 12);
    }
    if (Array.isArray(body.categories)) {
      state.categories = body.categories
        .map((s) => String(s || '').trim())
        .filter(Boolean)
        .slice(0, 50);
    }

    saveState(state);
    engine.emit();
    res.json(engine.getSnapshot());
  });



  app.post('/api/categories', (req, res) => {
    const { name } = req.body || {};
    const catName = String(name || '').trim();
    if (!catName) {
      return res.status(400).json({ error: 'Category name is required.' });
    }
    const state = loadState();
    const existing = Array.isArray(state.categories) ? state.categories : [];
    if (!existing.some((c) => c.toLowerCase() === catName.toLowerCase())) {
      state.categories = [...existing, catName];
      saveState(state);
      engine.emit();
      engine.log('info', `Added group category "${catName}".`);
    }
    res.json(engine.getSnapshot());
  });

  app.delete('/api/categories/:name', (req, res) => {
    const catName = decodeURIComponent(req.params.name || '').trim();
    const state = loadState();
    const existing = Array.isArray(state.categories) ? state.categories : [];
    state.categories = existing.filter((c) => c.toLowerCase() !== catName.toLowerCase());
    // Fall back any groups in this category to 'عام'
    state.targets = (state.targets || []).map((t) =>
      t.category && t.category.toLowerCase() === catName.toLowerCase() ? { ...t, category: 'عام' } : t
    );
    saveState(state);
    engine.emit();
    engine.log('info', `Removed group category "${catName}".`);
    res.json(engine.getSnapshot());
  });

  app.post('/api/targets/manual', (req, res) => {
    const { rawUrls = '', names = [] } = req.body || {};
    const urls = parseGroupUrls(rawUrls);
    const incoming = [
      ...urls.map((url) => ({ type: 'url', value: url, selected: true })),
      ...(Array.isArray(names)
        ? names
            .map((n) => String(n || '').trim())
            .filter(Boolean)
            .map((name) => ({ type: 'name', value: name, name, selected: false }))
        : [])
    ];

    const state = loadState();
    const { targets, added } = mergeTargets(state.targets, incoming);
    state.targets = targets;
    saveState(state);
    engine.log('info', `Added ${added} new group target(s) (${targets.length} total).`);
    res.json({ added, ...engine.getSnapshot() });
  });

  app.put('/api/targets', (req, res) => {
    const body = req.body || {};
    const state = loadState();

    if (body.action === 'select_all') {
      const selected = Boolean(body.selected);
      state.targets = state.targets.map((t) => ({ ...t, selected }));
    } else if (body.action === 'toggle' && body.id) {
      state.targets = state.targets.map((t) =>
        t.id === body.id ? { ...t, selected: Boolean(body.selected) } : t
      );
    } else if (body.action === 'set_category' && body.id) {
      const category = String(body.category || 'عام').trim();
      state.targets = state.targets.map((t) =>
        t.id === body.id ? { ...t, category } : t
      );
    } else if (body.action === 'set_category_batch' && Array.isArray(body.ids)) {
      const category = String(body.category || 'عام').trim();
      const idSet = new Set(body.ids);
      state.targets = state.targets.map((t) =>
        idSet.has(t.id) ? { ...t, category } : t
      );
    } else if (body.action === 'select_by_categories' && Array.isArray(body.categories)) {
      const selectedCatSet = new Set(
        body.categories.map((c) => String(c).trim().toLowerCase())
      );
      state.targets = state.targets.map((t) => ({
        ...t,
        selected: selectedCatSet.has(String(t.category || 'عام').trim().toLowerCase())
      }));
    } else if (body.action === 'remove' && body.id) {
      state.targets = state.targets.filter((t) => t.id !== body.id);
    } else if (body.action === 'remove_batch' && Array.isArray(body.ids)) {
      const idSet = new Set(body.ids);
      state.targets = state.targets.filter((t) => !idSet.has(t.id));
      engine.log('info', `Removed ${body.ids.length} selected target(s).`);
    } else if (body.action === 'remove_category_groups' && body.category) {
      const cat = String(body.category).trim().toLowerCase();
      const beforeCount = state.targets.length;
      state.targets = state.targets.filter((t) => (t.category || 'عام').toLowerCase() !== cat);
      const removedCount = beforeCount - state.targets.length;
      engine.log('info', `Removed ${removedCount} group(s) in category "${body.category}".`);
    } else if (body.action === 'clear') {
      state.targets = [];
    } else if (body.action === 'sort') {
      const direction = body.direction === 'asc' ? 'asc' : 'desc';
      state.targets.sort((a, b) => {
        const countA = typeof a.memberCount === 'number' ? a.memberCount : -1;
        const countB = typeof b.memberCount === 'number' ? b.memberCount : -1;
        if (countA !== countB) {
          return direction === 'asc' ? countA - countB : countB - countA;
        }
        return (a.name || a.value || '').localeCompare(b.name || b.value || '');
      });
    } else {
      return res.status(400).json({ error: 'Unknown targets action.' });
    }

    saveState(state);
    engine.emit();
    res.json(engine.getSnapshot());
  });

  app.post('/api/categories', (req, res) => {
    const { name } = req.body || {};
    const catName = String(name || '').trim();
    if (!catName) {
      return res.status(400).json({ error: 'Category name is required.' });
    }
    const state = loadState();
    const existing = Array.isArray(state.categories) ? state.categories : [];
    if (!existing.some((c) => c.toLowerCase() === catName.toLowerCase())) {
      state.categories = [...existing, catName];
      saveState(state);
      engine.emit();
      engine.log('info', `Added group category "${catName}".`);
    }
    res.json(engine.getSnapshot());
  });

  app.put('/api/categories/:name', (req, res) => {
    const oldName = decodeURIComponent(req.params.name || '').trim();
    const newName = String(req.body?.name || '').trim();
    if (!oldName || !newName) {
      return res.status(400).json({ error: 'Both old and new category names are required.' });
    }
    const state = loadState();
    const existing = Array.isArray(state.categories) ? state.categories : [];
    state.categories = existing.map((c) =>
      c.toLowerCase() === oldName.toLowerCase() ? newName : c
    );
    // Update all targets with oldName to newName
    state.targets = (state.targets || []).map((t) =>
      t.category && t.category.toLowerCase() === oldName.toLowerCase()
        ? { ...t, category: newName }
        : t
    );
    saveState(state);
    engine.emit();
    engine.log('info', `Renamed category from "${oldName}" to "${newName}".`);
    res.json(engine.getSnapshot());
  });

  app.delete('/api/categories/:name', (req, res) => {
    const catName = decodeURIComponent(req.params.name || '').trim();
    const state = loadState();
    const existing = Array.isArray(state.categories) ? state.categories : [];
    state.categories = existing.filter((c) => c.toLowerCase() !== catName.toLowerCase());
    state.targets = (state.targets || []).map((t) =>
      t.category && t.category.toLowerCase() === catName.toLowerCase() ? { ...t, category: 'عام' } : t
    );
    saveState(state);
    engine.emit();
    engine.log('info', `Removed group category "${catName}".`);
    res.json(engine.getSnapshot());
  });

  app.post('/api/campaign/start-category', async (req, res) => {
    try {
      const category = String(req.body?.category || '').trim();
      if (!category) {
        return res.status(400).json({ error: 'Category name is required.' });
      }
      const state = loadState();
      const catLower = category.toLowerCase();
      let matchCount = 0;
      state.targets = state.targets.map((t) => {
        const matches = (t.category || 'عام').toLowerCase() === catLower;
        if (matches) matchCount++;
        return { ...t, selected: matches };
      });
      if (matchCount === 0) {
        return res.status(400).json({ error: `No groups found in category "${category}".` });
      }
      saveState(state);
      engine.emit();
      engine.startCampaign(false).catch((err) => {
        engine.log('error', err.message);
      });
      return res.json({ ok: true, count: matchCount, message: `Started campaign on ${matchCount} groups in "${category}".` });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/media', upload.array('files', 12), (req, res) => {
    const files = Array.isArray(req.files) ? req.files : [];
    const state = loadState();
    const added = files.map((f) => ({
      id: crypto.randomUUID(),
      originalName: f.originalname,
      filename: f.filename,
      mimeType: f.mimetype,
      size: f.size,
      url: `/uploads/${f.filename}`
    }));
    state.media = [...state.media, ...added];
    saveState(state);
    engine.log('info', `Attached ${added.length} media file(s).`);
    res.json(engine.getSnapshot());
  });

  app.delete('/api/media/:id', (req, res) => {
    const state = loadState();
    const target = state.media.find((m) => m.id === req.params.id);
    if (target) {
      const diskPath = path.join(UPLOADS_DIR, target.filename);
      if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath);
      state.media = state.media.filter((m) => m.id !== req.params.id);
      saveState(state);
      engine.emit();
    }
    res.json(engine.getSnapshot());
  });

  app.delete('/api/media', (_req, res) => {
    const state = loadState();
    for (const m of state.media) {
      const diskPath = path.join(UPLOADS_DIR, m.filename);
      if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath);
    }
    state.media = [];
    saveState(state);
    engine.log('info', 'Cleared attached media.');
    res.json(engine.getSnapshot());
  });

  app.post('/api/browser/launch', async (_req, res) => {
    try {
      await engine.ensureBrowser({ navigateToHome: true });
      res.json(engine.getSnapshot());
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/browser/check', async (_req, res) => {
    await engine.refreshBrowserStatus();
    res.json(engine.getSnapshot());
  });

  app.post('/api/browser/close', async (_req, res) => {
    await engine.closeBrowser();
    res.json(engine.getSnapshot());
  });

  app.post('/api/browser/unlock', async (req, res) => {
    try {
      const forceAll = Boolean(req.body?.forceAll);
      const result = await engine.unlockBrowserProfile({ forceAll });
      res.json({ ...engine.getSnapshot(), unlock: result });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/browser/launch-native-google', async (req, res) => {
    try {
      const url = req.body?.url || 'https://flow.google.com/';
      const result = await engine.launchNativeBrowserForGoogleLogin(url);
      res.json({ ...engine.getSnapshot(), result });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/flow/sync-settings', async (_req, res) => {
    try {
      const settings = await engine.syncGoogleFlowSettings();
      res.json({ ...engine.getSnapshot(), flowSettings: settings });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/flow/generate', async (req, res) => {
    try {
      const prompt = req.body?.prompt || '';
      const aspectRatio = req.body?.aspectRatio || '9:16';
      const durationSeconds = Number(req.body?.durationSeconds) || 8;
      const outputsCount = req.body?.outputsCount || 'x2';
      const autoDownload = Boolean(req.body?.autoDownload);
      const result = await engine.generateGoogleFlowVideo({
        prompt,
        aspectRatio,
        durationSeconds,
        outputsCount,
        autoDownload
      });
      res.json({ ...engine.getSnapshot(), flowResult: result });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/flow/send-to-omni', (req, res) => {
    try {
      const resultId = req.body?.resultId || '';
      const caption = req.body?.caption || '';
      const snapshot = engine.sendFlowResultToOmni({ resultId, caption });
      res.json(snapshot);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/flow/montage/create-script', async (req, res) => {
    try {
      const coreIdea = req.body?.coreIdea || '';
      const scenesCount = Number(req.body?.scenesCount) || 3;
      const durationPerScene = Number(req.body?.durationPerScene) || 8;
      const genre = req.body?.genre || 'commercial';
      const aspectRatio = req.body?.aspectRatio || '9:16';
      const chatGptMode = req.body?.chatGptMode || 'auto_browser';

      const snapshot = await engine.createStoryMontageScript({
        coreIdea,
        scenesCount,
        durationPerScene,
        genre,
        aspectRatio,
        chatGptMode
      });
      res.json(snapshot);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/flow/montage/run-agent', async (req, res) => {
    try {
      const projectId = req.body?.projectId || null;
      const autoGenerateAll = req.body?.autoGenerateAll !== false;
      const coreIdea = req.body?.coreIdea || '';
      const scenesCount = Number(req.body?.scenesCount) || 3;
      const durationPerScene = Number(req.body?.durationPerScene) || 8;
      const genre = req.body?.genre || 'commercial';
      const aspectRatio = req.body?.aspectRatio || '9:16';
      const snapshot = await engine.runStoryMontageAgent({
        projectId,
        autoGenerateAll,
        coreIdea,
        scenesCount,
        durationPerScene,
        genre,
        aspectRatio
      });
      res.json(snapshot);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/flow/montage/assemble', async (req, res) => {
    try {
      const projectId = req.body?.projectId || null;
      const snapshot = await engine.assembleAndDownloadStoryMontage();
      res.json(snapshot);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/flow/montage/send-to-omni', (req, res) => {
    try {
      const projectId = req.body?.projectId || null;
      const caption = req.body?.caption || '';
      const snapshot = engine.sendMontageToOmni({ projectId, caption });
      res.json(snapshot);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/api/browser/preview', async (_req, res) => {
    const buffer = await engine.capturePreviewJpeg();
    if (!buffer) {
      return res.status(204).end();
    }
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    return res.send(buffer);
  });

  app.post('/api/import/start', (_req, res) => {
    engine.importGroups().catch((err) => {
      engine.log('error', err.message);
    });
    res.json({ ok: true });
  });

  app.post('/api/targets/sync-members', (req, res) => {
    const onlyMissing = req.body?.onlyMissing !== false;
    engine.syncGroupMembers({ onlyMissing }).catch((err) => {
      engine.log('error', err.message);
    });
    res.json({ ok: true });
  });

  app.post('/api/targets/auto-discover-join', async (req, res) => {
    try {
      const mode = req.body?.mode === 'discover' ? 'discover' : 'keyword';
      const keyword = String(req.body?.keyword || '').trim();
      const autoJoin = req.body?.autoJoin !== false;
      const maxGroups = Number(req.body?.maxGroups) || 10;
      const autoSelect = req.body?.autoSelect !== false;
      const delaySeconds = Number(req.body?.delaySeconds) || 10;
      const category = req.body?.category ? String(req.body.category).trim() : 'عام';

      if (mode === 'keyword' && !keyword) {
        return res.status(400).json({ error: 'Please provide a search keyword (يرجى إدخال كلمة البحث).' });
      }

      engine.autoDiscoverAndJoinGroups({
        mode,
        keyword,
        autoJoin,
        maxGroups,
        autoSelect,
        delaySeconds,
        category
      }).catch((err) => {
        engine.log('error', err.message);
      });

      return res.json({ ok: true, message: 'Auto-discovery started.' });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/campaign/start', async (req, res) => {
    try {
      const state = loadState();
      const selectedCount = state.targets.filter((t) => t.selected).length;
      if (selectedCount === 0) {
        return res.status(400).json({ error: 'Select at least one group before starting.' });
      }
      if (!state.link.trim() && !state.message.trim() && state.media.length === 0) {
        return res.status(400).json({ error: 'Add a live link, post text, or media attachment first.' });
      }
      const fresh = Boolean(req.body?.fresh);
      engine.startCampaign({ fresh }).catch((err) => {
        engine.log('error', err.message);
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/campaign/reset-session', (_req, res) => {
    res.json(engine.resetSession());
  });

  app.post('/api/analytics/refresh', (_req, res) => {
    engine.refreshAnalytics({ manual: true }).catch((err) => {
      engine.log('error', err.message);
    });
    res.json({ ok: true });
  });

  app.delete('/api/analytics/:id', (req, res) => {
    const state = loadState();
    state.analyticsPosts = (state.analyticsPosts || []).filter((p) => p.id !== req.params.id);
    saveState(state);
    engine.emit();
    res.json(engine.getSnapshot());
  });

  app.post('/api/campaign/pause', (_req, res) => {
    engine.pauseCampaign();
    res.json(engine.getSnapshot());
  });

  app.post('/api/campaign/resume', (_req, res) => {
    engine.resumeCampaign();
    res.json(engine.getSnapshot());
  });

  app.post('/api/campaign/confirm-next', (_req, res) => {
    engine.confirmManualNext('posted');
    res.json({ ok: true });
  });

  app.post('/api/campaign/skip', (_req, res) => {
    engine.confirmManualNext('skip');
    res.json({ ok: true });
  });

  app.post('/api/campaign/stop', (_req, res) => {
    engine.stopCampaign();
    res.json(engine.getSnapshot());
  });

  app.put('/api/friends/settings', (req, res) => {
    const body = req.body || {};
    const state = loadState();
    const currentFriends = state.friends || defaultFriendsState();
    const nextSettings = normalizeFriendSettings(body, currentFriends.settings);
    currentFriends.settings = nextSettings;
    state.friends = recomputeFriendDailyStats(currentFriends);
    saveState(state);
    engine.emit();
    res.json(engine.getSnapshot());
  });

  app.put('/api/friends/count', (req, res) => {
    const rawCount = Number.parseInt(String(req.body?.count ?? ''), 10);
    if (!Number.isFinite(rawCount) || rawCount < 0 || rawCount > 10000000) {
      return res.status(400).json({ error: 'Enter a valid non-negative friends count.' });
    }
    const state = loadState();
    const currentFriends = state.friends || defaultFriendsState();
    if (req.body?.resetBaseline) {
      currentFriends.baselineFriendsCount = rawCount;
    }
    recordFriendsCountSnapshot(currentFriends, rawCount);
    state.friends = currentFriends;
    saveState(state);
    engine.log('info', `Updated current friends count manually to ${rawCount.toLocaleString()}.`);
    res.json(engine.getSnapshot());
  });

  app.post('/api/friends/sync-count', (_req, res) => {
    if (engine.isBusyOperation()) {
      return res.status(409).json({ error: 'Another automation operation is already running.' });
    }
    engine.syncFriendsCount().catch((err) => {
      engine.log('error', err.message);
    });
    return res.json({ ok: true });
  });

  app.post('/api/friends/start', (_req, res) => {
    if (engine.isFriendsActive()) {
      return res.status(409).json({ error: 'Add Friends automation is already active.' });
    }
    const state = loadState();
    const settings = normalizeFriendSettings(state.friends?.settings);
    if (settings.sourceMode === 'group_members' && !settings.sourceGroupUrl) {
      return res.status(400).json({ error: 'Select a group or enter a group URL first.' });
    }
    if (settings.sourceMode === 'search' && !settings.searchQuery) {
      return res.status(400).json({ error: 'Enter a search query before starting.' });
    }
    engine.startAddFriends({ triggeredBy: 'manual' }).catch((err) => {
      engine.log('error', err.message);
    });
    return res.json({ ok: true });
  });

  app.post('/api/friends/pause', (_req, res) => {
    engine.pauseAddFriends();
    res.json(engine.getSnapshot());
  });

  app.post('/api/friends/resume', (_req, res) => {
    engine.resumeAddFriends();
    res.json(engine.getSnapshot());
  });

  app.post('/api/friends/stop', (_req, res) => {
    engine.stopAddFriends();
    res.json(engine.getSnapshot());
  });

  app.post('/api/friends/clear-history', (req, res) => {
    const state = loadState();
    const currentFriends = state.friends || defaultFriendsState();
    currentFriends.sentHistory = [];
    if (req.body?.resetStats) {
      currentFriends.dailyStats = [];
      currentFriends.countSnapshots = [];
      currentFriends.baselineFriendsCount = currentFriends.currentFriendsCount;
    }
    state.friends = recomputeFriendDailyStats(currentFriends);
    saveState(state);
    engine.log(
      'info',
      req.body?.resetStats
        ? 'Cleared friend request history and daily stats.'
        : 'Cleared friend request deduplication history.'
    );
    res.json(engine.getSnapshot());
  });

  app.get('/api/friends/csv', (_req, res) => {
    const state = loadState();
    const f = state.friends || defaultFriendsState();
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [
      [
        'Date',
        'Requests Sent',
        'Skipped',
        'Friends Start',
        'Friends End',
        'Friends Gained',
        'Acceptance Rate (%)',
        'List Growth (%)'
      ]
        .map(esc)
        .join(',')
    ];
    for (const d of f.dailyStats || []) {
      rows.push(
        [
          d.date,
          d.requestsSent ?? 0,
          d.skipped ?? 0,
          d.friendsCountStart ?? '',
          d.friendsCountEnd ?? '',
          d.friendsGained ?? 0,
          d.acceptanceRatePct ?? '',
          d.listGrowthPct ?? ''
        ]
          .map(esc)
          .join(',')
      );
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="fb-friends-analytics.csv"');
    res.send(rows.join('\n'));
  });

  app.put('/api/comments/settings', (req, res) => {
    const state = loadState();
    const currentComments = state.comments || defaultCommentsState();
    currentComments.settings = normalizeCommentSettings(req.body || {}, currentComments.settings);
    state.comments = currentComments;
    saveState(state);
    engine.emit();
    res.json(engine.getSnapshot());
  });



  app.post('/api/categories', (req, res) => {
    const { name } = req.body || {};
    const catName = String(name || '').trim();
    if (!catName) {
      return res.status(400).json({ error: 'Category name is required.' });
    }
    const state = loadState();
    const existing = Array.isArray(state.categories) ? state.categories : [];
    if (!existing.some((c) => c.toLowerCase() === catName.toLowerCase())) {
      state.categories = [...existing, catName];
      saveState(state);
      engine.emit();
      engine.log('info', `Added group category "${catName}".`);
    }
    res.json(engine.getSnapshot());
  });

  app.delete('/api/categories/:name', (req, res) => {
    const catName = decodeURIComponent(req.params.name || '').trim();
    const state = loadState();
    const existing = Array.isArray(state.categories) ? state.categories : [];
    state.categories = existing.filter((c) => c.toLowerCase() !== catName.toLowerCase());
    // Fall back any groups in this category to 'عام'
    state.targets = (state.targets || []).map((t) =>
      t.category && t.category.toLowerCase() === catName.toLowerCase() ? { ...t, category: 'عام' } : t
    );
    saveState(state);
    engine.emit();
    engine.log('info', `Removed group category "${catName}".`);
    res.json(engine.getSnapshot());
  });

  app.post('/api/comments/start', (_req, res) => {
    if (engine.isCommentsActive()) {
      return res.status(409).json({ error: 'Auto Comments is already running.' });
    }
    const state = loadState();
    const settings = normalizeCommentSettings(state.comments?.settings);
    const templates = (settings.templates || []).map((item) => String(item || '').trim()).filter(Boolean);
    if (templates.length === 0) {
      return res.status(400).json({ error: 'Add at least one comment template before starting.' });
    }
    const targets = engine.buildCommentTargets(state, settings);
    if (targets.length === 0) {
      return res.status(400).json({ error: 'No target URLs or source configured for Auto Comments.' });
    }
    engine.startAutoComments({ triggeredBy: 'manual' }).catch((err) => {
      engine.log('error', err.message);
    });
    return res.json({ ok: true });
  });

  app.post('/api/comments/pause', (_req, res) => {
    engine.pauseAutoComments();
    res.json(engine.getSnapshot());
  });

  app.post('/api/comments/resume', (_req, res) => {
    engine.resumeAutoComments();
    res.json(engine.getSnapshot());
  });

  app.post('/api/comments/stop', (_req, res) => {
    engine.stopAutoComments();
    res.json(engine.getSnapshot());
  });

  app.post('/api/comments/clear-history', (req, res) => {
    const state = loadState();
    const currentComments = state.comments || defaultCommentsState();
    currentComments.history = [];
    if (req.body?.resetStats) {
      currentComments.dailyStats = [];
    }
    state.comments = currentComments;
    saveState(state);
    engine.log(
      'info',
      req.body?.resetStats
        ? 'Cleared auto-comment history and daily stats.'
        : 'Cleared auto-comment deduplication history.'
    );
    res.json(engine.getSnapshot());
  });

  app.get('/api/comments/csv', (_req, res) => {
    const state = loadState();
    const c = state.comments || defaultCommentsState();
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [['Date', 'Comments Sent', 'Likes Given', 'Skipped', 'Failed'].map(esc).join(',')];
    for (const d of c.dailyStats || []) {
      rows.push(
        [d.date, d.commentsSent ?? 0, d.likesGiven ?? 0, d.skipped ?? 0, d.failed ?? 0].map(esc).join(',')
      );
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="fb-comments-analytics.csv"');
    res.send(rows.join('\n'));
  });

  app.put('/api/messaging/settings', (req, res) => {
    const state = loadState();
    const currentMessaging = state.messaging || defaultMessagingState();
    currentMessaging.settings = normalizeMessagingSettings(req.body || {}, currentMessaging.settings);
    state.messaging = currentMessaging;
    saveState(state);
    engine.emit();
    res.json(engine.getSnapshot());
  });

  app.post('/api/messaging/start', (_req, res) => {
    if (engine.isMessagingActive()) {
      return res.status(409).json({ error: 'أتمتة المراسلة قيد التشغيل بالفعل.' });
    }
    const state = loadState();
    const settings = normalizeMessagingSettings(state.messaging?.settings);
    if (settings.actionMode !== 'add_only') {
      const templates = (settings.templates || []).map((item) => String(item || '').trim()).filter(Boolean);
      if (templates.length === 0) {
        return res.status(400).json({ error: 'أضف قالب رسالة واحد على الأقل قبل البدء.' });
      }
    }
    const targets = engine.buildMessagingTargets(state, settings);
    if (targets.length === 0) {
      return res.status(400).json({ error: 'أضف رابطاً أو اختر مجموعة واحدة على الأقل قبل البدء.' });
    }
    engine.startAutoMessaging({ triggeredBy: 'manual' }).catch((err) => {
      engine.log('error', err.message);
    });
    return res.json({ ok: true });
  });

  app.post('/api/messaging/pause', (_req, res) => {
    engine.pauseAutoMessaging();
    res.json(engine.getSnapshot());
  });

  app.post('/api/messaging/resume', (_req, res) => {
    engine.resumeAutoMessaging();
    res.json(engine.getSnapshot());
  });

  app.post('/api/messaging/stop', (_req, res) => {
    engine.stopAutoMessaging();
    res.json(engine.getSnapshot());
  });

  app.post('/api/messaging/clear-history', (req, res) => {
    const state = loadState();
    const currentMessaging = state.messaging || defaultMessagingState();
    currentMessaging.history = [];
    if (req.body?.resetStats) {
      currentMessaging.dailyStats = [];
    }
    state.messaging = currentMessaging;
    saveState(state);
    engine.log('info', req.body?.resetStats ? 'Cleared messaging history and daily stats.' : 'Cleared messaging deduplication history.');
    res.json(engine.getSnapshot());
  });

  app.get('/api/messaging/csv', (_req, res) => {
    const state = loadState();
    const m = state.messaging || defaultMessagingState();
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [['Date', 'Messages Sent', 'Friends Added', 'Skipped', 'Failed'].map(esc).join(',')];
    for (const d of m.dailyStats || []) {
      rows.push([d.date, d.messagesSent ?? 0, d.friendsAdded ?? 0, d.skipped ?? 0, d.failed ?? 0].map(esc).join(','));
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="fb-messaging-analytics.csv"');
    res.send(rows.join('\n'));
  });

  app.put('/api/instagram/comments/settings', (req, res) => {
    const state = loadState();
    const cur = state.instagramComments || defaultIgCommentsState();
    cur.settings = normalizeIgCommentSettings(req.body || {}, cur.settings);
    state.instagramComments = cur;
    saveState(state);
    engine.emit();
    res.json(engine.getSnapshot());
  });

  app.post('/api/instagram/comments/start', (_req, res) => {
    if (engine.isIgCommentsActive()) return res.status(409).json({ error: 'تعليقات إنستغرام قيد التشغيل بالفعل.' });
    engine.startIgComments({ triggeredBy: 'manual' }).catch((err) => engine.log('error', err.message));
    return res.json({ ok: true });
  });

  app.post('/api/instagram/comments/stop', (_req, res) => {
    engine.stopIgComments();
    res.json(engine.getSnapshot());
  });

  app.post('/api/instagram/comments/clear-history', (req, res) => {
    const state = loadState();
    const cur = state.instagramComments || defaultIgCommentsState();
    cur.history = [];
    if (req.body?.resetStats) cur.dailyStats = [];
    state.instagramComments = cur;
    saveState(state);
    res.json(engine.getSnapshot());
  });

  app.put('/api/instagram/outreach/settings', (req, res) => {
    const state = loadState();
    const cur = state.instagramOutreach || defaultIgOutreachState();
    cur.settings = normalizeIgOutreachSettings(req.body || {}, cur.settings);
    state.instagramOutreach = cur;
    saveState(state);
    engine.emit();
    res.json(engine.getSnapshot());
  });

  app.post('/api/instagram/outreach/start', (_req, res) => {
    if (engine.isIgOutreachActive()) return res.status(409).json({ error: 'مراسلة إنستغرام قيد التشغيل بالفعل.' });
    engine.startIgOutreach({ triggeredBy: 'manual' }).catch((err) => engine.log('error', err.message));
    return res.json({ ok: true });
  });

  app.post('/api/instagram/outreach/stop', (_req, res) => {
    engine.stopIgOutreach();
    res.json(engine.getSnapshot());
  });

  app.post('/api/instagram/outreach/clear-history', (req, res) => {
    const state = loadState();
    const cur = state.instagramOutreach || defaultIgOutreachState();
    cur.history = [];
    if (req.body?.resetStats) cur.dailyStats = [];
    state.instagramOutreach = cur;
    saveState(state);
    res.json(engine.getSnapshot());
  });

  app.put('/api/linkedin/settings', (req, res) => {
    const state = loadState();
    const cur = state.linkedin || defaultLinkedInState();
    cur.settings = normalizeLinkedInSettings(req.body || {}, cur.settings);
    state.linkedin = cur;
    saveState(state);
    engine.emit();
    res.json(engine.getSnapshot());
  });

  app.post('/api/linkedin/login', async (_req, res) => {
    try {
      const result = await engine.openLinkedInLogin();
      res.json({ ...result, ...engine.getSnapshot() });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/linkedin/cookies', async (req, res) => {
    try {
      const cookies = Array.isArray(req.body) ? req.body : req.body?.cookies;
      const result = await engine.importLinkedInCookies(cookies);
      res.json({ ...result, ...engine.getSnapshot() });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/linkedin/start', (_req, res) => {
    if (engine.isLinkedInActive()) return res.status(409).json({ error: 'أتمتة لينكدإن قيد التشغيل بالفعل.' });
    engine.startLinkedInOutreach({ triggeredBy: 'manual' }).catch((err) => engine.log('error', err.message));
    return res.json({ ok: true });
  });

  app.post('/api/linkedin/stop', (_req, res) => {
    engine.stopLinkedInOutreach();
    res.json(engine.getSnapshot());
  });

  app.post('/api/linkedin/clear-history', (req, res) => {
    const state = loadState();
    const cur = state.linkedin || defaultLinkedInState();
    cur.history = [];
    if (req.body?.resetStats) cur.dailyStats = [];
    state.linkedin = cur;
    saveState(state);
    res.json(engine.getSnapshot());
  });

  app.get('/api/linkedin/csv', (_req, res) => {
    const state = loadState();
    const l = state.linkedin || defaultLinkedInState();
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [['Date', 'Connects Sent', 'Messages Sent', 'Skipped', 'Failed'].map(esc).join(',')];
    for (const d of l.dailyStats || []) {
      rows.push([d.date, d.connectsSent ?? 0, d.messagesSent ?? 0, d.skipped ?? 0, d.failed ?? 0].map(esc).join(','));
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="linkedin-analytics.csv"');
    res.send(rows.join('\n'));
  });

  app.post('/api/linkedin/media', upload.array('files', 9), (req, res) => {
    const files = req.files || [];
    if (!files.length) return res.status(400).json({ error: 'لم يتم رفع أي ملف صورة أو فيديو.' });
    const state = loadState();
    const cur = state.linkedin || defaultLinkedInState();
    const newItems = files.map((file) => ({
      id: crypto.randomUUID(),
      originalName: file.originalname,
      filename: file.filename,
      mimeType: file.mimetype,
      size: file.size,
      url: `/uploads/${file.filename}`
    }));
    cur.media = [...(cur.media || []), ...newItems];
    state.linkedin = cur;
    saveState(state);
    engine.emit();
    res.json(engine.getSnapshot());
  });

  app.delete('/api/linkedin/media/:id', (req, res) => {
    const state = loadState();
    const cur = state.linkedin || defaultLinkedInState();
    cur.media = (cur.media || []).filter((m) => m.id !== req.params.id);
    state.linkedin = cur;
    saveState(state);
    engine.emit();
    res.json(engine.getSnapshot());
  });

  app.delete('/api/linkedin/media', (_req, res) => {
    const state = loadState();
    const cur = state.linkedin || defaultLinkedInState();
    cur.media = [];
    state.linkedin = cur;
    saveState(state);
    engine.emit();
    res.json(engine.getSnapshot());
  });

  app.post('/api/linkedin/publish', (req, res) => {
    if (engine.isLinkedInActive()) return res.status(409).json({ error: 'أتمتة لينكدإن قيد التشغيل بالفعل.' });
    const dryRun = Boolean(req.body?.dryRun);
    engine.publishToLinkedIn({ dryRun }).catch((err) => engine.log('error', err.message));
    return res.json({ ok: true });
  });

  app.put('/api/social/settings', (req, res) => {
    const state = loadState();
    const currentSocial = state.social || defaultSocialState();
    currentSocial.settings = normalizeSocialSettings(req.body || {}, currentSocial.settings);
    state.social = currentSocial;
    saveState(state);
    engine.emit();
    res.json(engine.getSnapshot());
  });



  app.post('/api/categories', (req, res) => {
    const { name } = req.body || {};
    const catName = String(name || '').trim();
    if (!catName) {
      return res.status(400).json({ error: 'Category name is required.' });
    }
    const state = loadState();
    const existing = Array.isArray(state.categories) ? state.categories : [];
    if (!existing.some((c) => c.toLowerCase() === catName.toLowerCase())) {
      state.categories = [...existing, catName];
      saveState(state);
      engine.emit();
      engine.log('info', `Added group category "${catName}".`);
    }
    res.json(engine.getSnapshot());
  });

  app.delete('/api/categories/:name', (req, res) => {
    const catName = decodeURIComponent(req.params.name || '').trim();
    const state = loadState();
    const existing = Array.isArray(state.categories) ? state.categories : [];
    state.categories = existing.filter((c) => c.toLowerCase() !== catName.toLowerCase());
    // Fall back any groups in this category to 'عام'
    state.targets = (state.targets || []).map((t) =>
      t.category && t.category.toLowerCase() === catName.toLowerCase() ? { ...t, category: 'عام' } : t
    );
    saveState(state);
    engine.emit();
    engine.log('info', `Removed group category "${catName}".`);
    res.json(engine.getSnapshot());
  });

  app.post('/api/social/media', upload.array('files', 12), (req, res) => {
    const files = req.files || [];
    if (!files.length) {
      return res.status(400).json({ error: 'No valid image or video files uploaded.' });
    }
    const rawPlat = req.query?.platform || req.body?.platform;
    const platform = ['tiktok', 'instagram', 'shared'].includes(rawPlat) ? rawPlat : 'shared';
    const state = loadState();
    const currentSocial = state.social || defaultSocialState();
    const newItems = files.map((file) => ({
      id: crypto.randomUUID(),
      originalName: file.originalname,
      filename: file.filename,
      mimeType: file.mimetype,
      size: file.size,
      url: `/uploads/${file.filename}`,
      platform
    }));
    currentSocial.media = [...(currentSocial.media || []), ...newItems];
    state.social = currentSocial;
    saveState(state);
    engine.log('success', `Uploaded ${newItems.length} ${platform === 'shared' ? 'social' : platform} media file(s).`);
    res.json(engine.getSnapshot());
  });

  app.delete('/api/social/media/:id', (req, res) => {
    const state = loadState();
    const currentSocial = state.social || defaultSocialState();
    const idx = (currentSocial.media || []).findIndex((m) => m.id === req.params.id);
    if (idx !== -1) {
      const [removed] = currentSocial.media.splice(idx, 1);
      const diskPath = path.join(UPLOADS_DIR, removed.filename);
      if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath);
      state.social = currentSocial;
      saveState(state);
      engine.emit();
    }
    res.json(engine.getSnapshot());
  });

  app.delete('/api/social/media', (req, res) => {
    const state = loadState();
    const currentSocial = state.social || defaultSocialState();
    const filterPlatform = ['tiktok', 'instagram'].includes(req.query?.platform)
      ? req.query.platform
      : null;
    const kept = [];
    for (const item of currentSocial.media || []) {
      const matchesTarget = !filterPlatform || item.platform === filterPlatform || item.platform === 'shared';
      if (matchesTarget) {
        const diskPath = path.join(UPLOADS_DIR, item.filename);
        if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath);
      } else {
        kept.push(item);
      }
    }
    currentSocial.media = kept;
    state.social = currentSocial;
    saveState(state);
    engine.emit();
    res.json(engine.getSnapshot());
  });



  app.post('/api/categories', (req, res) => {
    const { name } = req.body || {};
    const catName = String(name || '').trim();
    if (!catName) {
      return res.status(400).json({ error: 'Category name is required.' });
    }
    const state = loadState();
    const existing = Array.isArray(state.categories) ? state.categories : [];
    if (!existing.some((c) => c.toLowerCase() === catName.toLowerCase())) {
      state.categories = [...existing, catName];
      saveState(state);
      engine.emit();
      engine.log('info', `Added group category "${catName}".`);
    }
    res.json(engine.getSnapshot());
  });

  app.delete('/api/categories/:name', (req, res) => {
    const catName = decodeURIComponent(req.params.name || '').trim();
    const state = loadState();
    const existing = Array.isArray(state.categories) ? state.categories : [];
    state.categories = existing.filter((c) => c.toLowerCase() !== catName.toLowerCase());
    // Fall back any groups in this category to 'عام'
    state.targets = (state.targets || []).map((t) =>
      t.category && t.category.toLowerCase() === catName.toLowerCase() ? { ...t, category: 'عام' } : t
    );
    saveState(state);
    engine.emit();
    engine.log('info', `Removed group category "${catName}".`);
    res.json(engine.getSnapshot());
  });

  app.post('/api/social/open-login', async (req, res) => {
    try {
      const target = ['tiktok', 'instagram', 'both'].includes(req.body?.platform)
        ? req.body.platform
        : 'both';
      await engine.openSocialLoginPages(target);
      res.json(engine.getSnapshot());
    } catch (err) {
      res.status(409).json({ error: err.message });
    }
  });

  app.post('/api/social/check-login', async (req, res) => {
    try {
      const target = ['tiktok', 'instagram', 'both'].includes(req.body?.platform)
        ? req.body.platform
        : 'both';
      await engine.checkSocialLogins(target);
      res.json(engine.getSnapshot());
    } catch (err) {
      res.status(409).json({ error: err.message });
    }
  });

  app.post('/api/social/browser-login', async (req, res) => {
    const platform = ['tiktok', 'instagram'].includes(req.body?.platform) ? req.body.platform : null;
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');
    if (!platform) {
      return res.status(400).json({ error: 'Select either tiktok or instagram platform.' });
    }
    if (!username || !password) {
      return res.status(400).json({ error: 'Username/email and password are required.' });
    }
    try {
      const loginResult = await engine.submitSocialBrowserLogin({
        platform,
        username,
        password,
        submit: req.body?.submit !== false
      });
      res.json({ ...engine.getSnapshot(), loginResult });
    } catch (err) {
      res.status(409).json({ error: err.message });
    }
  });

  app.post('/api/browser/interact', async (req, res) => {
    try {
      const snap = await engine.browserInteract({
        action: req.body?.action,
        x: req.body?.x,
        y: req.body?.y,
        text: req.body?.text,
        key: req.body?.key,
        url: req.body?.url
      });
      res.json(snap);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/social/inspect', async (req, res) => {
    try {
      const target = ['tiktok', 'instagram', 'both'].includes(req.body?.platform)
        ? req.body.platform
        : 'both';
      const result = await engine.inspectSocialControls(target);
      res.json({ ...engine.getSnapshot(), inspection: result });
    } catch (err) {
      res.status(409).json({ error: err.message });
    }
  });

  app.post('/api/social/publish', (req, res) => {
    if (engine.isBusyOperation()) {
      return res.status(409).json({ error: 'Another automation operation is already running.' });
    }
    const rawPlat = req.body?.platform;
    const platform = ['tiktok', 'instagram', 'facebook', 'both', 'omni', 'insta_fb'].includes(rawPlat)
      ? rawPlat
      : 'both';
    const destinations = Array.isArray(req.body?.destinations)
      ? req.body.destinations.filter((d) => ['tiktok', 'instagram', 'facebook', 'insta_fb'].includes(d))
      : null;

    const state = loadState();
    const mediaList = state.social?.media || [];
    if (!mediaList.length) {
      return res.status(400).json({ error: 'Upload at least one video or media file before publishing.' });
    }
    engine
      .startSocialPublish({
        dryRun: Boolean(req.body?.dryRun),
        triggeredBy: 'manual',
        platform,
        destinations
      })
      .catch((err) => engine.log('error', err.message));
    return res.json({ ok: true });
  });

  app.post('/api/social/clear-history', (req, res) => {
    const state = loadState();
    const currentSocial = state.social || defaultSocialState();
    const targetPlatform = ['tiktok', 'instagram'].includes(req.body?.platform) ? req.body.platform : null;
    currentSocial.history = targetPlatform
      ? (currentSocial.history || []).filter((h) => h.platform !== targetPlatform)
      : [];
    state.social = currentSocial;
    saveState(state);
    engine.log('info', targetPlatform ? `Cleared ${targetPlatform} publish history.` : 'Cleared social publish history.');
    res.json(engine.getSnapshot());
  });

  // Facebook Marketplace Endpoints
  app.get('/api/marketplace/wilayas', (_req, res) => {
    res.json({ wilayas: ALGERIAN_WILAYAS });
  });

  app.put('/api/marketplace/settings', (req, res) => {
    const state = loadState();
    state.marketplace = state.marketplace || defaultMarketplaceState();

    if (req.body?.settings) {
      state.marketplace.settings = normalizeMarketplaceSettings(req.body.settings, state.marketplace.settings);
    }

    if (req.body?.listing) {
      const incoming = req.body.listing;
      state.marketplace.listing = {
        title: incoming.title !== undefined ? String(incoming.title) : state.marketplace.listing.title,
        price: incoming.price !== undefined ? String(incoming.price) : state.marketplace.listing.price,
        category: incoming.category !== undefined ? String(incoming.category) : state.marketplace.listing.category,
        condition: incoming.condition !== undefined ? incoming.condition : state.marketplace.listing.condition,
        description: incoming.description !== undefined ? String(incoming.description) : state.marketplace.listing.description,
        selectedWilayas: Array.isArray(incoming.selectedWilayas)
          ? incoming.selectedWilayas.map((w) => String(w).padStart(2, '0')).filter((w) => ALGERIAN_WILAYAS.some((aw) => aw.code === w))
          : state.marketplace.listing.selectedWilayas
      };
    }

    saveState(state);
    engine.emit();
    res.json({ ok: true, marketplace: state.marketplace });
  });

  app.post('/api/marketplace/media', upload.array('files', 12), (req, res) => {
    const files = req.files || [];
    if (!files.length) {
      return res.status(400).json({ error: 'No media files received.' });
    }

    const state = loadState();
    state.marketplace = state.marketplace || defaultMarketplaceState();
    state.marketplace.media = state.marketplace.media || [];

    const newAssets = files.map((file) => ({
      id: crypto.randomUUID(),
      originalName: file.originalname,
      filename: file.filename,
      mimeType: file.mimetype,
      size: file.size,
      url: `/uploads/${file.filename}`
    }));

    state.marketplace.media = [...state.marketplace.media, ...newAssets];
    saveState(state);
    engine.log('info', `Marketplace: Added ${newAssets.length} product photo(s).`);
    engine.emit();
    res.json({ ok: true, media: state.marketplace.media });
  });

  app.delete('/api/marketplace/media/:id', (req, res) => {
    const id = req.params.id;
    const state = loadState();
    state.marketplace = state.marketplace || defaultMarketplaceState();
    state.marketplace.media = (state.marketplace.media || []).filter((m) => m.id !== id);
    saveState(state);
    engine.emit();
    res.json({ ok: true, media: state.marketplace.media });
  });

  app.post('/api/marketplace/publish', async (req, res) => {
    const state = loadState();
    const listing = state.marketplace?.listing;
    if (!listing?.title || !String(listing.title).trim()) {
      return res.status(400).json({ error: 'يرجى إدخال عنوان المنتج أولاً.' });
    }
    if (listing?.price === undefined || listing?.price === null || String(listing.price).trim() === '') {
      return res.status(400).json({ error: 'يرجى إدخال سعر المنتج أولاً.' });
    }
    const selected = listing?.selectedWilayas || [];
    if (selected.length === 0) {
      return res.status(400).json({ error: 'يرجى تحديد ولاية واحدة على الأقل للنشر.' });
    }

    const dryRun = Boolean(req.body?.dryRun);
    engine
      .startMarketplacePublish({ dryRun })
      .catch((err) => engine.log('error', `Marketplace publish error: ${err.message}`));

    res.json({ ok: true });
  });

  app.post('/api/marketplace/stop', (_req, res) => {
    engine.stopMarketplacePublish();
    res.json({ ok: true });
  });

  app.post('/api/marketplace/clear-history', (_req, res) => {
    const state = loadState();
    state.marketplace = state.marketplace || defaultMarketplaceState();
    state.marketplace.history = [];
    saveState(state);
    engine.log('info', 'Marketplace: Cleared publishing history.');
    engine.emit();
    res.json({ ok: true });
  });

  // Schedule & Agenda endpoints
  app.get('/api/schedule', (_req, res) => {
    const wsId = getActiveWorkspaceId();
    const state = loadState(wsId);
    const queue = state.social?.scheduleQueue || [];
    const pending = queue.filter((j) => j.status === 'pending');
    res.json({
      workspaceId: wsId,
      queue,
      nextJob: pending[0] || null,
      scheduleEnabled: state.social?.settings?.scheduleEnabled !== false,
      count: queue.length,
      pendingCount: pending.length
    });
  });

  app.post('/api/schedule', (req, res) => {
    const wsId = req.body?.workspaceId || getActiveWorkspaceId();
    const scheduledAt = req.body?.scheduledAt;
    if (!scheduledAt) {
      return res.status(400).json({ error: 'Field "scheduledAt" (ISO date string) is required.' });
    }
    const item = addScheduledPost(wsId, {
      workspaceId: wsId,
      scheduledAt,
      caption: req.body?.caption || '',
      destinations: req.body?.destinations || ['insta_fb'],
      mediaNames: req.body?.mediaNames || [],
      source: 'web'
    });
    engine.log('success', `Added post to Smart Agenda for ${scheduledAt} [${item.destinations.join(' + ')}].`);
    engine.emit();
    res.json({ ok: true, item, snapshot: engine.getSnapshot() });
  });

  app.delete('/api/schedule/:id', (req, res) => {
    const wsId = getActiveWorkspaceId();
    removeScheduledPost(wsId, req.params.id);
    engine.log('info', `Removed scheduled post ${req.params.id}.`);
    engine.emit();
    res.json({ ok: true, snapshot: engine.getSnapshot() });
  });

  app.post('/api/schedule/:id/publish-now', async (req, res) => {
    try {
      const wsId = getActiveWorkspaceId();
      await engine.publishScheduledPostNow(req.params.id, wsId);
      res.json({ ok: true, snapshot: engine.getSnapshot() });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/schedule/toggle-auto', (req, res) => {
    const wsId = getActiveWorkspaceId();
    const state = loadState(wsId);
    state.social = state.social || defaultSocialState();
    state.social.settings = state.social.settings || {};
    const targetVal = typeof req.body?.enabled === 'boolean' ? req.body.enabled : !state.social.settings.scheduleEnabled;
    state.social.settings.scheduleEnabled = targetVal;
    saveState(state, wsId);
    engine.log('info', `Master Auto-Scheduler is now ${targetVal ? 'ACTIVATED (نشر تلقائي مفعّل)' : 'PAUSED (متوقف مؤقتاً)'}.`);
    engine.emit();
    res.json({ ok: true, scheduleEnabled: targetVal, snapshot: engine.getSnapshot() });
  });

  app.get('/api/report/csv', (_req, res) => {
    const state = loadState();
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [
      ['Group', 'Type', 'URL / Name', 'Selected', 'Last Status', 'Note', 'Last Run'].map(esc).join(',')
    ];
    for (const t of state.targets) {
      rows.push(
        [
          compactGroupLabel(t),
          t.type,
          t.value,
          t.selected ? 'Yes' : 'No',
          t.lastStatus || 'idle',
          t.lastMessage || '',
          t.lastRunAt || ''
        ]
          .map(esc)
          .join(',')
      );
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="fb-group-poster-report.csv"');
    res.send(rows.join('\n'));
  });

  app.get('/api/telegram/status', async (_req, res) => {
    const info = await telegramBot.getBotInfo();
    const state = loadState();
    res.json({
      enabled: state.social?.settings?.telegramEnabled !== false,
      polling: telegramBot.polling,
      tokenConfigured: Boolean(telegramBot.getToken()),
      botInfo: info,
      defaultChatId: telegramBot.getDefaultChatId(),
      activeDraftsCount: telegramBot.activeDrafts.size
    });
  });

  app.post('/api/telegram/test', async (req, res) => {
    const chatId = req.body?.chatId || telegramBot.getDefaultChatId();
    const result = await telegramBot.sendTestMessage(chatId);
    res.json(result);
  });

  app.post('/api/telegram/toggle', (req, res) => {
    const state = loadState();
    state.social = state.social || {};
    state.social.settings = state.social.settings || {};
    const shouldEnable = req.body?.enabled !== undefined ? Boolean(req.body.enabled) : !telegramBot.polling;
    state.social.settings.telegramEnabled = shouldEnable;
    saveState(state);
    if (shouldEnable) {
      telegramBot.start();
    } else {
      telegramBot.stop();
    }
    res.json({ enabled: shouldEnable, polling: telegramBot.polling });
  });

  // Android Phone & Snapchat Control Endpoints
  app.get('/api/android/status', async (req, res) => {
    try {
      const serial = typeof req.query?.serial === 'string' ? req.query.serial : undefined;
      const status = await getAndroidStatus(serial);
      res.json(status);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/android/screen', async (req, res) => {
    try {
      const serial = typeof req.query?.serial === 'string' ? req.query.serial : undefined;
      const pngBuffer = await captureAndroidScreen(serial);
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.send(pngBuffer);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/api/android/layout', async (req, res) => {
    try {
      const serial = typeof req.query?.serial === 'string' ? req.query.serial : undefined;
      const layout = await getAndroidLayout(serial);
      res.json(layout);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/android/tap', async (req, res) => {
    try {
      const result = await sendAndroidTap(req.body?.serial, req.body?.x, req.body?.y);
      touchRecorder.recordWebAction({
        type: 'tap',
        x: result.x,
        y: result.y,
        label: `نقر (${result.x}, ${result.y})`
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/android/swipe', async (req, res) => {
    try {
      const result = await sendAndroidSwipe(
        req.body?.serial,
        req.body?.x1,
        req.body?.y1,
        req.body?.x2,
        req.body?.y2,
        req.body?.durationMs
      );
      touchRecorder.recordWebAction({
        type: 'swipe',
        x1: Math.round(Number(req.body?.x1)),
        y1: Math.round(Number(req.body?.y1)),
        x2: Math.round(Number(req.body?.x2)),
        y2: Math.round(Number(req.body?.y2)),
        durationMs: Number(req.body?.durationMs) || 280,
        label: `سحب (${Math.round(Number(req.body?.x1))},${Math.round(Number(req.body?.y1))}) → (${Math.round(Number(req.body?.x2))},${Math.round(Number(req.body?.y2))})`
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/android/text', async (req, res) => {
    try {
      const result = await sendAndroidText(req.body?.serial, req.body?.text, Boolean(req.body?.submit));
      touchRecorder.recordWebAction({
        type: 'text',
        text: String(req.body?.text || ''),
        submit: Boolean(req.body?.submit),
        label: `كتابة: ${String(req.body?.text || '').slice(0, 24)}`
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/android/key', async (req, res) => {
    try {
      const result = await sendAndroidKey(req.body?.serial, req.body?.keycode);
      touchRecorder.recordWebAction({
        type: 'key',
        keycode: result.keycode,
        label: `زر: ${result.keycode}`
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/android/snapchat/launch', async (req, res) => {
    try {
      const result = await launchSnapchatApp(req.body?.serial);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/android/snapchat/playstore', async (req, res) => {
    try {
      const result = await openSnapchatInPlayStore(req.body?.serial);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/android/emulator/start', async (req, res) => {
    try {
      const result = await startAndroidEmulator(req.body?.avd);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/android/device-hub/start', async (_req, res) => {
    try {
      const result = await startDeviceHubServer();
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/api/android/wifi/discover', async (_req, res) => {
    try {
      res.json(await discoverAndroidWifiDevices());
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/android/wifi/connect', async (req, res) => {
    try {
      const result = await connectAndroidWifi(req.body || {});
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  // iOS (iPhone / WebDriverAgent) Control Endpoints
  app.get('/api/ios/status', async (req, res) => {
    try {
      const udid = typeof req.query?.udid === 'string' ? req.query.udid : undefined;
      res.json(await getIosStatus(udid));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/ios/screen', async (req, res) => {
    try {
      const udid = typeof req.query?.udid === 'string' ? req.query.udid : undefined;
      const pngBuffer = await captureIosScreen(udid);
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.send(pngBuffer);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/api/ios/mjpeg', async (req, res) => {
    const udid = typeof req.query?.udid === 'string' ? req.query.udid : undefined;
    await proxyIosMjpegStream(req, res, udid);
  });

  app.get('/api/ios/layout', async (req, res) => {
    try {
      const udid = typeof req.query?.udid === 'string' ? req.query.udid : undefined;
      res.json(await getIosLayout(udid));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/ios/tap', async (req, res) => {
    try {
      const result = await sendIosTap(req.body?.udid || req.body?.serial, req.body?.x, req.body?.y);
      touchRecorder.recordWebAction({
        type: 'tap',
        x: result.x,
        y: result.y,
        label: `نقر iOS (${result.x}, ${result.y})`
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/ios/swipe', async (req, res) => {
    try {
      const result = await sendIosSwipe(
        req.body?.udid || req.body?.serial,
        req.body?.x1,
        req.body?.y1,
        req.body?.x2,
        req.body?.y2,
        req.body?.durationMs
      );
      touchRecorder.recordWebAction({
        type: 'swipe',
        x1: Math.round(Number(req.body?.x1)),
        y1: Math.round(Number(req.body?.y1)),
        x2: Math.round(Number(req.body?.x2)),
        y2: Math.round(Number(req.body?.y2)),
        durationMs: Number(req.body?.durationMs) || 260,
        label: `سحب iOS (${Math.round(Number(req.body?.x1))},${Math.round(Number(req.body?.y1))}) → (${Math.round(Number(req.body?.x2))},${Math.round(Number(req.body?.y2))})`
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/ios/text', async (req, res) => {
    try {
      const result = await sendIosText(req.body?.udid || req.body?.serial, req.body?.text, Boolean(req.body?.submit));
      touchRecorder.recordWebAction({
        type: 'text',
        text: String(req.body?.text || ''),
        submit: Boolean(req.body?.submit),
        label: `كتابة iOS: ${String(req.body?.text || '').slice(0, 24)}`
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/ios/key', async (req, res) => {
    try {
      const result = await sendIosKey(req.body?.udid || req.body?.serial, req.body?.keycode);
      touchRecorder.recordWebAction({
        type: 'key',
        keycode: result.keycode,
        label: `زر iOS: ${result.keycode}`
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/ios/snapchat/launch', async (req, res) => {
    try {
      res.json(await launchIosSnapchat(req.body?.udid || req.body?.serial));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/ios/wda/start', async (req, res) => {
    try {
      res.json(await startWdaOnIos(req.body?.udid || req.body?.serial));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/ios/wda/stop', async (req, res) => {
    try {
      try { snapchatCleanup.stop(); } catch {}
      res.json(await stopWdaOnIos(req.body?.udid || req.body?.serial));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/ios/wifi/connect', async (req, res) => {
    try {
      res.json(await connectIosWifi(req.body?.wifiIp || req.body?.ip));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  // Snapchat Unresponsive Friend Cleanup Automation
  app.get('/api/android/snapchat/cleanup/state', (_req, res) => {
    res.json(snapchatCleanup.getState());
  });

  app.put('/api/android/snapchat/cleanup/settings', (req, res) => {
    try {
      const state = snapchatCleanup.updateSettings(req.body || {});
      res.json(state);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/android/snapchat/cleanup/start', async (req, res) => {
    try {
      const state = await snapchatCleanup.start(req.body || {});
      res.json(state);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/android/snapchat/cleanup/pause', (_req, res) => {
    res.json(snapchatCleanup.pause());
  });

  app.post('/api/android/snapchat/cleanup/resume', (_req, res) => {
    res.json(snapchatCleanup.resume());
  });

  app.post('/api/android/snapchat/cleanup/stop', (_req, res) => {
    res.json(snapchatCleanup.stop());
  });

  app.post('/api/android/snapchat/cleanup/clear-history', (_req, res) => {
    res.json(snapchatCleanup.clearHistory());
  });

  app.post('/api/android/snapchat/cleanup/teach', (req, res) => {
    try {
      const state = snapchatCleanup.teachPoint({
        role: req.body?.role,
        x: req.body?.x,
        y: req.body?.y
      });
      res.json(state);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/android/snapchat/cleanup/clear-learned', (_req, res) => {
    res.json(snapchatCleanup.clearLearnedPoints());
  });

  // Touch Capturing & Saved Macro Workflow Endpoints
  app.get('/api/android/recorder/state', (_req, res) => {
    res.json(touchRecorder.getState());
  });

  app.post('/api/android/recorder/start', async (req, res) => {
    try {
      const state = await touchRecorder.startRecording(req.body?.serial, req.body?.platform);
      res.json(state);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/android/recorder/stop', (_req, res) => {
    res.json(touchRecorder.stopRecording());
  });

  app.post('/api/android/recorder/clear', (_req, res) => {
    res.json(touchRecorder.clearRecordedSteps());
  });

  app.delete('/api/android/recorder/steps/:id', (req, res) => {
    res.json(touchRecorder.removeRecordedStep(req.params.id));
  });

  app.post('/api/android/recorder/save', (req, res) => {
    try {
      const result = touchRecorder.saveWorkflow(req.body?.name);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete('/api/android/recorder/workflows/:id', (req, res) => {
    res.json(touchRecorder.deleteWorkflow(req.params.id));
  });

  app.post('/api/android/recorder/replay/start', async (req, res) => {
    try {
      const state = await touchRecorder.startReplay({
        workflowId: req.body?.workflowId,
        serial: req.body?.serial,
        platform: req.body?.platform,
        repeatCount: req.body?.repeatCount
      });
      res.json(state);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/android/recorder/replay/stop', (_req, res) => {
    res.json(touchRecorder.stopReplay());
  });

  let systemPowerOn = true;

  app.get('/api/system/power', (_req, res) => {
    res.json({ powerOn: systemPowerOn });
  });

  app.post('/api/system/power', async (req, res) => {
    const nextPower = req.body?.powerOn !== undefined ? Boolean(req.body.powerOn) : !systemPowerOn;
    if (!nextPower) {
      try { snapchatCleanup.stop(); } catch {}
      try { whatsappManager.stop(); } catch {}
      try { touchRecorder.stopRecording?.(); } catch {}
      try { touchRecorder.stopReplay?.(); } catch {}
      try { engine.stopCampaign?.(); } catch {}
      try { engine.stopAddFriends?.(); } catch {}
      try { engine.stopAutoComments?.(); } catch {}
      try { engine.stopMarketplacePublish?.(); } catch {}
    }
    systemPowerOn = nextPower;
    res.json({ powerOn: systemPowerOn });
  });

  // WhatsApp Web Automation Routes
  app.get('/api/whatsapp/state', (_req, res) => {
    res.json(whatsappManager.getState());
  });

  app.put('/api/whatsapp/settings', (req, res) => {
    try {
      res.json(whatsappManager.updateSettings(req.body || {}));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/whatsapp/browser/launch', async (_req, res) => {
    try {
      await whatsappManager.ensureBrowser();
      res.json(whatsappManager.getState());
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/whatsapp/browser/check', async (_req, res) => {
    try {
      res.json(await whatsappManager.checkLogin());
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/whatsapp/browser/close', async (_req, res) => {
    try {
      res.json(await whatsappManager.closeBrowser());
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/whatsapp/media', upload.array('files', 12), (req, res) => {
    const files = Array.isArray(req.files) ? req.files : [];
    const added = files.map((f) => ({
      id: crypto.randomUUID(),
      filename: f.filename,
      originalName: f.originalname,
      mimeType: f.mimetype,
      size: f.size,
      url: `/uploads/${encodeURIComponent(f.filename)}`,
      path: path.join(UPLOADS_DIR, f.filename)
    }));
    res.json(whatsappManager.addMedia(added));
  });

  app.delete('/api/whatsapp/media/:id', (req, res) => {
    res.json(whatsappManager.removeMedia(req.params.id));
  });

  app.post('/api/whatsapp/send', async (req, res) => {
    try {
      res.json(await whatsappManager.startSendMessages(req.body || {}));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/whatsapp/group/create', async (req, res) => {
    try {
      res.json(await whatsappManager.startCreateGroup(req.body || {}));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/whatsapp/group/add-members', async (req, res) => {
    try {
      res.json(await whatsappManager.startAddToGroup(req.body || {}));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/whatsapp/stop', (_req, res) => {
    res.json(whatsappManager.stop());
  });

  app.get('/api/whatsapp/screenshot', async (_req, res) => {
    try {
      const page = await whatsappManager.ensureBrowser();
      const buf = await page.screenshot({ type: 'jpeg', quality: 80 });
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      return res.send(buf);
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  registerExternalApiRoutes(app, engine);

  const IPHONE_CONTROL_HTML = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
  <meta name="apple-mobile-web-app-title" content="Snap iPhone" />
  <title>تحكم الآيفون — Snapchat</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
    body {
      margin: 0;
      min-height: 100vh;
      background: #0b0f19;
      color: #f8fafc;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif;
      padding: calc(16px + env(safe-area-inset-top)) 16px calc(24px + env(safe-area-inset-bottom));
      display: flex;
      flex-direction: column;
      gap: 14px;
      max-width: 480px;
      margin-inline: auto;
    }
    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 4px 2px;
    }
    .title { font-size: 19px; font-weight: 800; display: flex; align-items: center; gap: 8px; }
    .pill {
      font-size: 12px; font-weight: 700; padding: 5px 10px; border-radius: 999px;
      background: #1e293b; color: #94a3b8; border: 1px solid #334155;
    }
    .pill.ok { background: rgba(16, 185, 129, 0.16); color: #34d399; border-color: rgba(16,185,129,0.4); }
    .pill.err { background: rgba(239, 68, 68, 0.16); color: #f87171; border-color: rgba(239,68,68,0.4); }
    .card {
      background: #111827;
      border: 1px solid #1f2937;
      border-radius: 18px;
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .stats { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .stat {
      background: #0f172a; border: 1px solid #1e293b; border-radius: 12px; padding: 10px 12px;
    }
    .stat-label { font-size: 11px; color: #94a3b8; margin-bottom: 4px; }
    .stat-val { font-size: 17px; font-weight: 800; }
    .btn {
      width: 100%;
      border: none;
      border-radius: 14px;
      padding: 15px 16px;
      font-size: 16px;
      font-weight: 800;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      transition: transform 0.1s ease, opacity 0.15s ease;
    }
    .btn:active { transform: scale(0.98); }
    .btn:disabled { opacity: 0.45; cursor: not-allowed; }
    .btn-red { background: linear-gradient(135deg, #ef4444, #dc2626); color: #fff; }
    .btn-green { background: linear-gradient(135deg, #10b981, #059669); color: #fff; }
    .btn-blue { background: linear-gradient(135deg, #3b82f6, #2563eb); color: #fff; }
    .btn-amber { background: linear-gradient(135deg, #f59e0b, #d97706); color: #fff; }
    .btn-gray { background: #1e293b; color: #e2e8f0; border: 1px solid #334155; }
    .row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .msg {
      font-size: 13px; padding: 10px 12px; border-radius: 12px;
      background: rgba(59, 130, 246, 0.14); color: #93c5fd; border: 1px solid rgba(59,130,246,0.3);
      display: none;
    }
    .msg.show { display: block; }
    .logs {
      display: flex; flex-direction: column; gap: 6px; max-height: 210px; overflow-y: auto;
      font-size: 12px; color: #cbd5e1;
    }
    .log-item {
      background: #0f172a; padding: 8px 10px; border-radius: 10px; border-right: 3px solid #475569;
      line-height: 1.4;
    }
    .log-item.success { border-right-color: #10b981; }
    .log-item.warn { border-right-color: #f59e0b; }
    .log-item.error { border-right-color: #ef4444; color: #fca5a5; }
  </style>
</head>
<body>
  <div class="header">
    <div class="title">📱 تحكم الآيفون</div>
    <span id="wdaPill" class="pill">جاري الفحص…</span>
  </div>

  <div id="banner" class="msg"></div>

  <!-- WDA Control Card -->
  <div class="card">
    <div style="font-size:13px;color:#94a3b8;font-weight:700;">شاشة التحكم والاتصال عبر Wi-Fi</div>
    <div style="display:flex;gap:8px;">
      <input id="wifiIpInput" type="text" placeholder="IP الآيفون (مثلاً 192.168.1.50)" style="flex:1;background:#0f172a;border:1px solid #334155;color:#fff;border-radius:12px;padding:10px 12px;font-size:14px;direction:ltr;" />
      <button class="btn btn-gray" style="width:auto;padding:10px 14px;font-size:14px;" onclick="connectWifi()">📶 اتصال</button>
    </div>
    <button id="btnStopWda" class="btn btn-red" onclick="stopWda()">
      ⏹ إيقاف WDA (إخفاء شاشة التحكم)
    </button>
    <button id="btnStartWda" class="btn btn-blue" onclick="startWda()">
      ▶ تشغيل WebDriverAgent
    </button>
  </div>

  <!-- Snapchat Cleanup Control Card -->
  <div class="card">
    <div class="stats">
      <div class="stat">
        <div class="stat-label">حالة التنظيف</div>
        <div id="runStatus" class="stat-val">—</div>
      </div>
      <div class="stat">
        <div class="stat-label">تمت إزالتهم</div>
        <div id="removedCount" class="stat-val">0</div>
      </div>
    </div>
    <div id="targetLine" style="font-size:12px;color:#94a3b8;min-height:16px;"></div>

    <button id="btnStartClean" class="btn btn-green" onclick="startCleanup()">
      🚀 بدء تنظيف Snapchat
    </button>
    <div id="runningControls" class="row" style="display:none;">
      <button id="btnPauseResume" class="btn btn-amber" onclick="togglePause()">⏸ إيقاف مؤقت</button>
      <button id="btnStopClean" class="btn btn-red" onclick="stopCleanup()">⏹ إيقاف</button>
    </div>
  </div>

  <!-- Live Logs -->
  <div class="card">
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <span style="font-size:13px;font-weight:700;color:#94a3b8;">آخر العمليات</span>
      <button class="btn-gray" style="padding:4px 10px;border-radius:8px;font-size:12px;width:auto;" onclick="refreshAll()">تحديث</button>
    </div>
    <div id="logs" class="logs"></div>
  </div>

  <script>
    let iosUdid = undefined;
    let currentRunStatus = 'idle';
    let busy = false;

    function showMsg(text) {
      const el = document.getElementById('banner');
      el.textContent = text;
      el.className = 'msg show';
      setTimeout(() => { el.className = 'msg'; }, 4000);
    }

    async function apiCall(url, method = 'GET', body) {
      const opts = { method, headers: {} };
      if (body !== undefined) {
        opts.headers['Content-Type'] = 'application/json';
        opts.body = JSON.stringify(body);
      }
      const res = await fetch(url, opts);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'خطأ في الطلب');
      return data;
    }

    async function refreshAll() {
      try {
        const [ios, clean] = await Promise.all([
          apiCall('/api/ios/status'),
          apiCall('/api/android/snapchat/cleanup/state')
        ]);
        iosUdid = ios.udid || undefined;
        const wifiInput = document.getElementById('wifiIpInput');
        if (ios.wifiIp && wifiInput && !wifiInput.value && document.activeElement !== wifiInput) {
          wifiInput.value = ios.wifiIp;
        }

        const pill = document.getElementById('wdaPill');
        if (!ios.online) {
          pill.textContent = 'الآيفون غير متصل';
          pill.className = 'pill err';
        } else if (ios.wdaRunning) {
          pill.textContent = 'WDA يعمل ●';
          pill.className = 'pill ok';
        } else {
          pill.textContent = 'WDA متوقف';
          pill.className = 'pill';
        }

        document.getElementById('btnStopWda').style.display = 'flex';
        document.getElementById('btnStartWda').style.display = ios.wdaRunning ? 'none' : 'flex';

        const rt = clean.runtime || {};
        currentRunStatus = rt.status || 'idle';
        const isRunning = ['running', 'paused', 'stopping'].includes(currentRunStatus);

        document.getElementById('runStatus').textContent =
          currentRunStatus === 'running' ? 'يعمل 🟢' :
          currentRunStatus === 'paused' ? 'مؤقت 🟡' :
          currentRunStatus === 'error' ? 'خطأ 🔴' :
          currentRunStatus === 'completed' ? 'مكتمل ✅' : 'متوقف';
        document.getElementById('removedCount').textContent = rt.removedCount ?? 0;
        document.getElementById('targetLine').textContent = rt.currentTarget ? ('الحالي: ' + rt.currentTarget) : (rt.lastError || '');

        document.getElementById('btnStartClean').style.display = isRunning ? 'none' : 'flex';
        document.getElementById('runningControls').style.display = isRunning ? 'grid' : 'none';
        document.getElementById('btnPauseResume').textContent = currentRunStatus === 'paused' ? '▶ استئناف' : '⏸ إيقاف مؤقت';

        const logsEl = document.getElementById('logs');
        const items = (rt.logs || []).slice(0, 8);
        logsEl.innerHTML = items.map(l =>
          '<div class="log-item ' + (l.level || '') + '">' + String(l.message || '').replace(/</g, '&lt;') + '</div>'
        ).join('');
      } catch (e) {
        // ignore transient refresh error
      }
    }

    async function runAction(fn, okMsg) {
      if (busy) return;
      busy = true;
      try {
        await fn();
        if (okMsg) showMsg(okMsg);
        await refreshAll();
      } catch (e) {
        showMsg('⚠️ ' + (e.message || e));
      } finally {
        busy = false;
      }
    }

    function connectWifi() {
      const ip = (document.getElementById('wifiIpInput')?.value || '').trim();
      runAction(() => apiCall('/api/ios/wifi/connect', 'POST', { wifiIp: ip }), 'تم الاتصال بالآيفون عبر Wi-Fi بنجاح');
    }
    function stopWda() { runAction(() => apiCall('/api/ios/wda/stop', 'POST', { udid: iosUdid }), 'تم إيقاف WDA وإخفاء شاشة التحكم'); }
    function startWda() { runAction(() => apiCall('/api/ios/wda/start', 'POST', { udid: iosUdid }), 'تم تشغيل WDA بنجاح'); }
    function startCleanup() { runAction(() => apiCall('/api/android/snapchat/cleanup/start', 'POST', { platform: 'ios', serial: iosUdid }), 'تم بدء التنظيف'); }
    function stopCleanup() { runAction(() => apiCall('/api/android/snapchat/cleanup/stop', 'POST'), 'تم إيقاف التنظيف'); }
    function togglePause() {
      const ep = currentRunStatus === 'paused' ? '/api/android/snapchat/cleanup/resume' : '/api/android/snapchat/cleanup/pause';
      runAction(() => apiCall(ep, 'POST'));
    }

    refreshAll();
    setInterval(refreshAll, 1800);
  </script>
</body>
</html>`;

  app.get(['/iphone', '/ios'], (_req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(IPHONE_CONTROL_HTML);
  });

  app.use((err, _req, res, _next) => {
    res.status(400).json({ error: err.message || 'Request failed' });
  });

  if (fs.existsSync(DIST_DIR)) {
    app.use(express.static(DIST_DIR));
    app.get('/{*path}', (_req, res) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  return app;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const logFatalError = (kind, err) => {
    const msg = `[${new Date().toISOString()}] [${kind}] ${err?.stack || err?.message || String(err)}\n`;
    console.error(msg);
    try {
      fs.appendFileSync(path.join(process.cwd(), 'data', 'server-crash.log'), msg, 'utf8');
    } catch {
      // ignore log write failure
    }
  };
  process.on('unhandledRejection', (reason) => logFatalError('unhandledRejection', reason));
  process.on('uncaughtException', (err) => {
    logFatalError('uncaughtException', err);
    if (err?.code === 'EADDRINUSE') process.exit(1);
  });

  const app = createApp();
  const state = loadState();
  if (state.social?.settings?.telegramEnabled !== false) {
    telegramBot.start();
  }
  app.listen(PORT, () => {
    console.log(`FB Live Group Poster Web Studio running at http://localhost:${PORT}`);
  });
}

