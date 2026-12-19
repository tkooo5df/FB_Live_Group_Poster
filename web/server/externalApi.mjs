import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  ALGERIAN_WILAYAS,
  DATA_DIR,
  UPLOADS_DIR,
  defaultIgCommentsState,
  defaultIgOutreachState,
  defaultLinkedInState,
  defaultMarketplaceState,
  defaultMessagingState,
  ensureWorkspaceDirs,
  getActiveWorkspaceId,
  getScheduledPosts,
  getWorkspaceUploadsDir,
  loadState,
  loadWorkspacesIndex,
  normalizeCommentSettings,
  normalizeIgCommentSettings,
  normalizeIgOutreachSettings,
  normalizeLinkedInSettings,
  normalizeMessagingSettings,
  normalizeSocialSettings,
  saveState,
  setActiveWorkspaceId
} from './store.mjs';

const INTEGRATIONS_FILE = path.join(DATA_DIR, 'external-integrations.json');

function loadIntegrationsStore() {
  if (!fs.existsSync(INTEGRATIONS_FILE)) {
    return { keys: [], auditLogs: [] };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(INTEGRATIONS_FILE, 'utf8'));
    return {
      keys: Array.isArray(parsed?.keys) ? parsed.keys : [],
      auditLogs: Array.isArray(parsed?.auditLogs) ? parsed.auditLogs.slice(0, 100) : []
    };
  } catch {
    return { keys: [], auditLogs: [] };
  }
}

function saveIntegrationsStore(data) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(
    INTEGRATIONS_FILE,
    JSON.stringify(
      {
        keys: Array.isArray(data?.keys) ? data.keys : [],
        auditLogs: Array.isArray(data?.auditLogs) ? data.auditLogs.slice(0, 100) : []
      },
      null,
      2
    ),
    'utf8'
  );
}

function appendAuditLog(entry) {
  const store = loadIntegrationsStore();
  store.auditLogs.unshift({
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    ...entry
  });
  store.auditLogs = store.auditLogs.slice(0, 100);
  saveIntegrationsStore(store);
}

export function listIntegrations() {
  const store = loadIntegrationsStore();
  const wsIndex = loadWorkspacesIndex();
  return {
    workspaces: wsIndex.workspaces || [],
    activeWorkspaceId: wsIndex.activeWorkspaceId || 'default',
    keys: store.keys,
    auditLogs: store.auditLogs
  };
}

export function upsertIntegrationKey({
  id,
  workspaceId = 'default',
  label = 'External Agent',
  webhookUrl = '',
  strictWorkspaceLock = false
} = {}) {
  const store = loadIntegrationsStore();
  const wsId = String(workspaceId || 'default').trim() || 'default';
  const cleanLabel = String(label || 'External Agent').trim() || 'External Agent';
  const cleanWebhook = String(webhookUrl || '').trim();
  const lockFlag = Boolean(strictWorkspaceLock);
  const newSecret = `fbp_${crypto.randomBytes(20).toString('hex')}`;

  if (id) {
    const existing = store.keys.find((k) => k.id === id);
    if (existing) {
      existing.workspaceId = wsId;
      existing.label = cleanLabel;
      existing.webhookUrl = cleanWebhook;
      existing.strictWorkspaceLock = lockFlag;
      existing.apiKey = newSecret;
      existing.updatedAt = new Date().toISOString();
      saveIntegrationsStore(store);
      return existing;
    }
  }

  const record = {
    id: crypto.randomUUID(),
    workspaceId: wsId,
    label: cleanLabel,
    webhookUrl: cleanWebhook,
    strictWorkspaceLock: lockFlag,
    apiKey: newSecret,
    enabled: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    lastUsedAt: null
  };
  store.keys.unshift(record);
  saveIntegrationsStore(store);
  return record;
}

export function deleteIntegrationKey(id) {
  const store = loadIntegrationsStore();
  store.keys = store.keys.filter((k) => k.id !== id);
  saveIntegrationsStore(store);
  return { ok: true };
}

function extractBearerOrHeaderKey(req) {
  const auth = String(req.headers?.authorization || '').trim();
  if (/^bearer\s+/i.test(auth)) return auth.replace(/^bearer\s+/i, '').trim();
  const headerKey = String(req.headers?.['x-api-key'] || '').trim();
  if (headerKey) return headerKey;
  return String(req.query?.apiKey || '').trim();
}

async function saveExternalMediaItems({ workspaceId, mediaUrls = [], mediaBase64 = [] }) {
  ensureWorkspaceDirs(workspaceId);
  const uploadsDir = getWorkspaceUploadsDir(workspaceId);
  const added = [];

  for (const rawUrl of Array.isArray(mediaUrls) ? mediaUrls : []) {
    const urlStr = String(rawUrl || '').trim();
    if (!/^https?:\/\//i.test(urlStr)) continue;
    const res = await fetch(urlStr, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) continue;
    const buf = Buffer.from(await res.arrayBuffer());
    const ct = res.headers.get('content-type') || 'image/jpeg';
    const ext = ct.includes('video') || ct.includes('mp4') ? '.mp4' : ct.includes('png') ? '.png' : '.jpg';
    const filename = `ext-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`;
    const fullPath = path.join(uploadsDir, filename);
    fs.writeFileSync(fullPath, buf);
    added.push({
      id: crypto.randomUUID(),
      filename,
      originalName: path.basename(urlStr.split('?')[0]) || filename,
      mimeType: ct,
      size: buf.length,
      url: `/uploads/${encodeURIComponent(filename)}`,
      path: fullPath
    });
  }

  for (const item of Array.isArray(mediaBase64) ? mediaBase64 : []) {
    const b64 = String(item?.data || item?.base64 || '').replace(/^data:[^;]+;base64,/, '');
    if (!b64) continue;
    const buf = Buffer.from(b64, 'base64');
    const orig = String(item?.filename || 'upload.jpg').replace(/[^a-zA-Z0-9._-]/g, '_');
    const filename = `ext-${Date.now()}-${crypto.randomBytes(4).toString('hex')}-${orig}`;
    const fullPath = path.join(uploadsDir, filename);
    fs.writeFileSync(fullPath, buf);
    added.push({
      id: crypto.randomUUID(),
      filename,
      originalName: orig,
      mimeType: String(item?.mimeType || 'image/jpeg'),
      size: buf.length,
      url: `/uploads/${encodeURIComponent(filename)}`,
      path: fullPath
    });
  }

  return added;
}

export function registerExternalApiRoutes(app, engine) {
  // Management endpoints for the Web Studio UI
  app.get('/api/integrations', (_req, res) => {
    res.json(listIntegrations());
  });

  app.post('/api/integrations/key', (req, res) => {
    try {
      const record = upsertIntegrationKey(req.body || {});
      res.json({ ok: true, key: record, ...listIntegrations() });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete('/api/integrations/key/:id', (req, res) => {
    deleteIntegrationKey(req.params.id);
    res.json({ ok: true, ...listIntegrations() });
  });

  // External Agent Gateway Auth (NO global workspace mutation on read-only GET requests)
  const requireExternalAuth = async (req, res, next) => {
    try {
      const token = extractBearerOrHeaderKey(req);
      if (!token) {
        return res.status(401).json({ error: 'Missing API key. Pass Authorization: Bearer <key> or x-api-key header.' });
      }
      const store = loadIntegrationsStore();
      const keyEntry = store.keys.find((k) => k.enabled !== false && k.apiKey === token);
      if (!keyEntry) {
        return res.status(403).json({ error: 'Invalid or disabled API key.' });
      }

      const wsIndex = loadWorkspacesIndex();
      const wsList = wsIndex.workspaces || [];
      const findWs = (val) => {
        const clean = String(val || '').trim();
        if (!clean) return null;
        return (
          wsList.find((w) => w.id === clean) ||
          wsList.find((w) => String(w.name || '').trim().toLowerCase() === clean.toLowerCase()) ||
          null
        );
      };

      const requestedHeaderLock = String(
        req.headers?.['x-locked-workspace'] || req.body?.lockedWorkspaceId || ''
      ).trim();
      const explicitWsParam = String(req.body?.workspaceId || req.query?.workspaceId || '').trim();
      const rawWs = explicitWsParam || requestedHeaderLock || String(keyEntry.workspaceId || 'default').trim();
      const matchedRequested = findWs(rawWs);

      if (keyEntry.strictWorkspaceLock === true) {
        const lockedKeyWs = findWs(keyEntry.workspaceId) || { id: keyEntry.workspaceId || 'default' };
        if (explicitWsParam && (!matchedRequested || matchedRequested.id !== lockedKeyWs.id)) {
          return res.status(403).json({
            error: `Workspace lock violation: API key is strictly bound to project "${lockedKeyWs.id}" only.`
          });
        }
      }

      if (requestedHeaderLock) {
        const lockedHeaderWs = findWs(requestedHeaderLock);
        const lockedId = lockedHeaderWs ? lockedHeaderWs.id : requestedHeaderLock;
        if (explicitWsParam && (!matchedRequested || matchedRequested.id !== lockedId)) {
          return res.status(403).json({
            error: `Workspace lock violation: agent is strictly bound to project "${lockedId}" only.`
          });
        }
      }

      const targetWs = matchedRequested
        ? matchedRequested.id
        : requestedHeaderLock || keyEntry.workspaceId || 'default';

      keyEntry.lastUsedAt = new Date().toISOString();
      saveIntegrationsStore(store);

      req.externalAuth = {
        keyId: keyEntry.id,
        label: keyEntry.label,
        workspaceId: targetWs,
        strictWorkspaceLock: Boolean(keyEntry.strictWorkspaceLock || requestedHeaderLock)
      };
      return next();
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  };

  async function ensureActiveWorkspaceForAction(targetWs) {
    const activeNow = engine.currentWorkspaceId || getActiveWorkspaceId();
    if (activeNow === targetWs && getActiveWorkspaceId() === targetWs) {
      return { ok: true };
    }
    if (engine.isBusyOperation?.()) {
      return {
        ok: false,
        status: 409,
        error: `Cannot switch to workspace "${targetWs}" while another automation is running.`
      };
    }
    if (typeof engine.switchWorkspace === 'function') {
      await engine.switchWorkspace(targetWs);
    } else {
      setActiveWorkspaceId(targetWs);
      if (engine.currentWorkspaceId !== undefined) {
        engine.currentWorkspaceId = targetWs;
      }
    }
    return { ok: true };
  }

  app.get('/api/external/v1/workspaces', requireExternalAuth, (req, res) => {
    const wsIndex = loadWorkspacesIndex();
    const allWs = wsIndex.workspaces || [];
    const targetWs = req.externalAuth.workspaceId;
    const isLocked = Boolean(req.externalAuth.strictWorkspaceLock);
    const scopedWorkspaces = isLocked ? allWs.filter((w) => w.id === targetWs) : allWs;
    appendAuditLog({
      label: req.externalAuth.label,
      workspaceId: targetWs,
      endpoint: 'GET /workspaces',
      status: 'ok'
    });
    res.json({
      ok: true,
      activeWorkspaceId: isLocked ? targetWs : engine.currentWorkspaceId || wsIndex.activeWorkspaceId,
      workspaces: scopedWorkspaces,
      locked: isLocked
    });
  });

  app.get('/api/external/v1/status', requireExternalAuth, (req, res) => {
    const targetWs = req.externalAuth.workspaceId;
    const isCurrentlyActive = (engine.currentWorkspaceId || getActiveWorkspaceId()) === targetWs;
    const wsState = loadState(targetWs);
    const snap = isCurrentlyActive ? engine.getSnapshot() : null;
    const targets = wsState?.targets || [];
    const selectedGroupsCount = targets.filter((t) => t.selected).length;
    const groupCategories = {};
    for (const t of targets) {
      const cat = String(t.category || 'عام').trim() || 'عام';
      groupCategories[cat] = (groupCategories[cat] || 0) + 1;
    }
    const socialMediaList = wsState?.social?.media || [];
    const socialHistory = (wsState?.social?.history || []).slice(0, 8).map((h) => ({
      id: h.id || null,
      platform: h.platform,
      status: h.status,
      postUrl: h.postUrl || null,
      captionSnippet: h.captionSnippet || '',
      note: h.note || '',
      timestamp: h.publishedAt || h.timestamp || h.createdAt || null
    }));
    const analyticsRecent = (wsState?.analyticsPosts || []).slice(0, 10).map((p) => ({
      targetId: p.targetId || null,
      groupName: p.groupName || '',
      groupUrl: p.groupUrl || '',
      postUrl: p.postUrl || p.groupUrl || '',
      status: p.status || 'posted',
      message: p.messageSnippet || '',
      publishedAt: p.publishedAt || null
    }));
    const targetRecent = targets
      .filter((t) => t.lastRunAt)
      .sort((a, b) => String(b.lastRunAt).localeCompare(String(a.lastRunAt)))
      .slice(0, 10)
      .map((t) => ({
        targetId: t.id,
        groupName: t.name || t.value || '',
        groupUrl: t.value || '',
        postUrl: t.lastPostUrl || t.value || '',
        status: t.lastStatus || 'unknown',
        message: t.lastMessage || '',
        publishedAt: t.lastRunAt || null
      }));
    const seenPostKeys = new Set();
    const recentGroupPosts = [...analyticsRecent, ...targetRecent]
      .filter((item) => {
        const key = `${item.targetId || item.groupUrl}:${item.publishedAt || ''}`;
        if (seenPostKeys.has(key)) return false;
        seenPostKeys.add(key);
        return true;
      })
      .sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')))
      .slice(0, 10);
    const recentLogs =
      snap && Array.isArray(snap.runtime?.logs)
        ? snap.runtime.logs.slice(0, 20).map((l) => ({
            timestamp: l.timestamp || null,
            level: l.level || 'info',
            message: l.message || ''
          }))
        : [];
    res.json({
      ok: true,
      workspaceId: targetWs,
      isActiveWorkspace: isCurrentlyActive,
      isBusy: isCurrentlyActive ? Boolean(engine.isBusyOperation?.()) : false,
      runtime: snap
        ? snap.runtime
        : {
            status: 'idle',
            phase: 'idle',
            browserOpen: false,
            loggedIn: false,
            socialAuth: { tiktokLoggedIn: null, instagramLoggedIn: null, checkedAt: null },
            summary: { posted: 0, pendingApproval: 0, skipped: 0, remaining: selectedGroupsCount }
          },
      counts: {
        groups: targets.length,
        selectedGroups: selectedGroupsCount,
        socialMedia: socialMediaList.length,
        commentTemplates: wsState?.comments?.settings?.templates?.length || 0
      },
      groupCategories,
      queuedSocialMedia: socialMediaList.map((m) => m.originalName || m.filename).filter(Boolean),
      recentSocialHistory: socialHistory,
      recentGroupPosts,
      recentLogs
    });
  });

  // 0.5) Facebook Groups Listing, Filtering, Selection & Import
  app.get('/api/external/v1/groups', requireExternalAuth, (req, res) => {
    const targetWs = req.externalAuth.workspaceId;
    const wsState = loadState(targetWs);
    const allTargets = Array.isArray(wsState?.targets) ? wsState.targets : [];

    const searchQ = String(req.query?.search || '').trim().toLowerCase();
    const categoryFilter = String(req.query?.category || '').trim().toLowerCase();
    const selectedParam = String(req.query?.selected || '').trim().toLowerCase();
    const statusFilter = String(req.query?.status || '').trim().toLowerCase();
    const limit = Math.min(400, Math.max(1, Number(req.query?.limit) || 100));
    const offset = Math.max(0, Number(req.query?.offset) || 0);

    const categoriesSummary = {};
    let totalSelected = 0;
    for (const t of allTargets) {
      const cat = String(t.category || 'عام').trim() || 'عام';
      if (!categoriesSummary[cat]) categoriesSummary[cat] = { total: 0, selected: 0 };
      categoriesSummary[cat].total += 1;
      if (t.selected) {
        totalSelected += 1;
        categoriesSummary[cat].selected += 1;
      }
    }

    const filtered = allTargets.filter((t) => {
      if (categoryFilter && String(t.category || 'عام').trim().toLowerCase() !== categoryFilter) {
        return false;
      }
      if (selectedParam === 'true' && !t.selected) return false;
      if (selectedParam === 'false' && t.selected) return false;
      if (statusFilter && String(t.lastStatus || '').toLowerCase() !== statusFilter) return false;
      if (searchQ) {
        const hay = `${t.name || ''} ${t.value || ''} ${t.category || ''} ${t.id || ''}`.toLowerCase();
        if (!hay.includes(searchQ)) return false;
      }
      return true;
    });

    const pageItems = filtered.slice(offset, offset + limit).map((t) => ({
      id: t.id,
      name: t.name || t.value || '',
      url: t.value || '',
      category: String(t.category || 'عام').trim() || 'عام',
      selected: Boolean(t.selected),
      memberCount: t.memberCount ?? null,
      memberCountText: t.memberCountText || null,
      lastStatus: t.lastStatus || null,
      lastMessage: t.lastMessage || null,
      lastPostUrl: t.lastPostUrl || null,
      lastRunAt: t.lastRunAt || null
    }));

    return res.json({
      ok: true,
      workspaceId: targetWs,
      total: allTargets.length,
      selectedCount: totalSelected,
      matchedCount: filtered.length,
      returned: pageItems.length,
      offset,
      categoriesSummary,
      groups: pageItems
    });
  });

  app.post('/api/external/v1/groups/select', requireExternalAuth, (req, res) => {
    const targetWs = req.externalAuth.workspaceId;
    const state = loadState(targetWs);
    const mode = String(req.body?.mode || 'replace').trim().toLowerCase();
    const targetIds = Array.isArray(req.body?.targetIds) ? req.body.targetIds.map(String) : [];
    const idSet = new Set(targetIds);
    const categoryFilter = String(req.body?.category || '').trim().toLowerCase();
    const searchQ = String(req.body?.search || '').trim().toLowerCase();

    const matchesTarget = (t) => {
      if (idSet.size > 0) return idSet.has(String(t.id));
      let matched = false;
      if (categoryFilter) {
        matched = String(t.category || 'عام').trim().toLowerCase() === categoryFilter;
        if (!matched) return false;
      }
      if (searchQ) {
        const hay = `${t.name || ''} ${t.value || ''} ${t.category || ''}`.toLowerCase();
        matched = hay.includes(searchQ);
        if (!matched) return false;
      }
      return Boolean(categoryFilter || searchQ);
    };

    state.targets = (state.targets || []).map((t) => {
      if (mode === 'all') return { ...t, selected: true };
      if (mode === 'none') return { ...t, selected: false };
      const isMatch = matchesTarget(t);
      if (mode === 'add') return isMatch ? { ...t, selected: true } : t;
      if (mode === 'remove') return isMatch ? { ...t, selected: false } : t;
      // default 'replace'
      return { ...t, selected: isMatch };
    });

    saveState(state, targetWs);
    if ((engine.currentWorkspaceId || getActiveWorkspaceId()) === targetWs) {
      engine.emit?.();
    }

    const selectedTargets = state.targets.filter((t) => t.selected);
    appendAuditLog({
      label: req.externalAuth.label,
      workspaceId: targetWs,
      endpoint: 'POST /groups/select',
      status: 'ok',
      detail: `mode=${mode} selected=${selectedTargets.length}/${state.targets.length}`
    });

    return res.json({
      ok: true,
      workspaceId: targetWs,
      total: state.targets.length,
      selectedCount: selectedTargets.length,
      selectedSample: selectedTargets.slice(0, 15).map((t) => ({
        id: t.id,
        name: t.name || t.value,
        url: t.value,
        category: t.category || 'عام'
      }))
    });
  });

  app.post('/api/external/v1/groups/add', requireExternalAuth, (req, res) => {
    const targetWs = req.externalAuth.workspaceId;
    const rawUrl = String(req.body?.url || '').trim();
    if (!/^https?:\/\/.*facebook\.com\/groups\//i.test(rawUrl)) {
      return res.status(400).json({ error: 'Valid Facebook Group URL is required.' });
    }
    const name = String(req.body?.name || rawUrl).trim();
    const category = String(req.body?.category || 'عام').trim() || 'عام';
    const selected = req.body?.selected !== false;

    const state = loadState(targetWs);
    state.targets = Array.isArray(state.targets) ? state.targets : [];
    const existing = state.targets.find((t) => String(t.value || '').replace(/\/+$/, '') === rawUrl.replace(/\/+$/, ''));
    if (existing) {
      if (name && name !== rawUrl) existing.name = name;
      existing.category = category;
      existing.selected = selected;
      saveState(state, targetWs);
      return res.json({ ok: true, workspaceId: targetWs, created: false, group: existing });
    }

    const created = {
      id: crypto.randomUUID(),
      type: 'url',
      value: rawUrl,
      name,
      category,
      selected
    };
    state.targets.push(created);
    saveState(state, targetWs);
    if ((engine.currentWorkspaceId || getActiveWorkspaceId()) === targetWs) {
      engine.emit?.();
    }
    return res.json({ ok: true, workspaceId: targetWs, created: true, group: created });
  });

  const acknowledgedExternalJobs = new Set();

  async function captureLiveScreenshotBase64(targetWs) {
    try {
      if ((engine.currentWorkspaceId || getActiveWorkspaceId()) !== targetWs) return null;
      const pages = (engine.context?.pages?.() || []).filter((p) => !p.isClosed());
      const targetPage =
        engine.page && !engine.page.isClosed() ? engine.page : pages[pages.length - 1] || null;
      if (!targetPage) return null;
      const buf = await targetPage.screenshot({ type: 'jpeg', quality: 75 });
      return buf.toString('base64');
    } catch {
      return null;
    }
  }

  function runWithCompletionCallback({
    jobId,
    targetWs,
    jobType,
    startedAt,
    completionWebhook,
    promise
  }) {
    if (!completionWebhook?.url) {
      promise.catch((err) => engine.log?.('error', `[External API] ${err.message}`));
      return;
    }
    const startedMs = Date.parse(startedAt) || Date.now() - 2000;
    const handleFinish = async (runError) => {
      try {
        if (runError) {
          engine.log?.('error', `[External API ${jobType}] ${runError.message || runError}`);
        }
        const screenshotBase64 = await captureLiveScreenshotBase64(targetWs);
        await new Promise((r) => setTimeout(r, 600));
        if (acknowledgedExternalJobs.has(jobId)) {
          acknowledgedExternalJobs.delete(jobId);
          return;
        }
        const wsState = loadState(targetWs);
        const snap =
          (engine.currentWorkspaceId || getActiveWorkspaceId()) === targetWs
            ? engine.getSnapshot()
            : null;
        const isAfterStart = (iso) => {
          if (!iso) return false;
          const ms = Date.parse(iso);
          return Number.isFinite(ms) && ms >= startedMs;
        };
        const newSocialPosts = (wsState?.social?.history || [])
          .filter((h) => isAfterStart(h.publishedAt || h.timestamp || h.createdAt))
          .slice(0, 10)
          .map((h) => ({
            platform: h.platform,
            status: h.status,
            postUrl: h.postUrl || null,
            note: h.note || '',
            timestamp: h.publishedAt || h.timestamp || h.createdAt || null
          }));
        const analyticsNew = (wsState?.analyticsPosts || [])
          .filter((p) => isAfterStart(p.publishedAt))
          .slice(0, 20)
          .map((p) => ({
            targetId: p.targetId || null,
            groupName: p.groupName || '',
            groupUrl: p.groupUrl || '',
            postUrl: p.postUrl || p.groupUrl || '',
            status: p.status || 'posted',
            message: p.messageSnippet || '',
            publishedAt: p.publishedAt || null
          }));
        const targetsNew = (wsState?.targets || [])
          .filter((t) => isAfterStart(t.lastRunAt))
          .slice(0, 20)
          .map((t) => ({
            targetId: t.id,
            groupName: t.name || t.value || '',
            groupUrl: t.value || '',
            postUrl: t.lastPostUrl || t.value || '',
            status: t.lastStatus || 'unknown',
            message: t.lastMessage || '',
            publishedAt: t.lastRunAt || null
          }));
        const seen = new Set();
        const newGroupPosts = [...analyticsNew, ...targetsNew].filter((item) => {
          const k = `${item.targetId || item.groupUrl}:${item.publishedAt || ''}`;
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
        const proofUrls = [];
        for (const s of newSocialPosts) {
          if (s.postUrl && /^https?:\/\//i.test(s.postUrl) && !proofUrls.includes(s.postUrl)) {
            proofUrls.push(s.postUrl);
          }
        }
        for (const g of newGroupPosts) {
          const u = g.postUrl || g.groupUrl;
          if (u && /^https?:\/\//i.test(u) && !proofUrls.includes(u)) {
            proofUrls.push(u);
          }
        }
        const failureReasons = [];
        if (runError) failureReasons.push(runError.message || String(runError));
        for (const s of newSocialPosts) {
          if (s.status === 'failed' || s.status === 'error') {
            failureReasons.push(`${s.platform || 'social'}: ${s.note || 'failed'}`);
          }
        }
        for (const g of newGroupPosts) {
          if (g.status === 'failed' || g.status === 'error') {
            failureReasons.push(`${g.groupName || 'group'}: ${g.message || g.status}`);
          }
        }

        const payload = {
          jobId,
          workspaceId: targetWs,
          jobType,
          chatId: completionWebhook.chatId,
          botKey: completionWebhook.botKey || 'default',
          locale: completionWebhook.locale || 'ar',
          startedAt,
          finishedAt: new Date().toISOString(),
          runtimeStatus: runError ? 'error' : snap?.runtime?.status || 'completed',
          summary: snap?.runtime?.summary || {},
          counts: {
            groups: (wsState?.targets || []).length,
            selectedGroups: (wsState?.targets || []).filter((t) => t.selected).length
          },
          newSocialPosts,
          newGroupPosts,
          proofUrls: proofUrls.slice(0, 12),
          failureReasons,
          screenshotBase64
        };
        await fetch(String(completionWebhook.url), {
          method: 'POST',
          signal: AbortSignal.timeout(25000),
          headers: {
            'Content-Type': 'application/json',
            ...(completionWebhook.secret
              ? { 'x-publisher-callback-secret': String(completionWebhook.secret) }
              : {})
          },
          body: JSON.stringify(payload)
        });
      } catch (cbErr) {
        engine.log?.('warn', `[External API Callback] ${cbErr.message}`);
      }
    };

    Promise.resolve(promise).then(
      () => handleFinish(null),
      (err) => handleFinish(err)
    );
  }

  app.post('/api/external/v1/jobs/:jobId/ack', requireExternalAuth, (req, res) => {
    const jobId = String(req.params.jobId || '').trim();
    if (jobId) acknowledgedExternalJobs.add(jobId);
    if (acknowledgedExternalJobs.size > 500) {
      const oldest = acknowledgedExternalJobs.values().next().value;
      if (oldest) acknowledgedExternalJobs.delete(oldest);
    }
    res.json({ ok: true, jobId });
  });

  app.post('/api/external/v1/groups/import', requireExternalAuth, async (req, res) => {
    try {
      const targetWs = req.externalAuth.workspaceId;
      const switched = await ensureActiveWorkspaceForAction(targetWs);
      if (!switched.ok) {
        return res.status(switched.status).json({ error: switched.error });
      }
      if (engine.isBusyOperation?.()) {
        return res.status(409).json({ error: 'Another automation operation is already running.' });
      }
      const jobId = String(req.body?.jobId || crypto.randomUUID());
      const startedAt = new Date(Date.now() - 1000).toISOString();
      runWithCompletionCallback({
        jobId,
        targetWs,
        jobType: 'import',
        startedAt,
        completionWebhook: req.body?.completionWebhook,
        promise: engine.importGroups()
      });
      appendAuditLog({
        label: req.externalAuth.label,
        workspaceId: targetWs,
        endpoint: 'POST /groups/import',
        status: 'started'
      });
      return res.json({ ok: true, jobId, workspaceId: targetWs, importing: true });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  // 1) Group Posting Trigger
  app.post('/api/external/v1/groups/post', requireExternalAuth, async (req, res) => {
    try {
      const targetWs = req.externalAuth.workspaceId;
      const switched = await ensureActiveWorkspaceForAction(targetWs);
      if (!switched.ok) {
        return res.status(switched.status).json({ error: switched.error });
      }
      if (engine.isBusyOperation?.()) {
        return res.status(409).json({ error: 'Another automation operation is already running.' });
      }
      const {
        text,
        category,
        targetIds,
        mediaUrls,
        mediaBase64,
        appendMedia = false,
        clearMedia = false,
        dryRun = false,
        jobId: reqJobId,
        completionWebhook
      } = req.body || {};
      const state = loadState(targetWs);
      state.mode = dryRun ? 'dry_run' : 'auto_post';

      if (typeof text === 'string' && text.trim()) {
        state.message = text.trim();
        state.post = { ...(state.post || {}), text: text.trim() };
      }

      if (Array.isArray(targetIds) && targetIds.length > 0) {
        const idSet = new Set(targetIds.map(String));
        state.targets = (state.targets || []).map((t) => ({ ...t, selected: idSet.has(String(t.id)) }));
      } else if (typeof category === 'string' && category.trim()) {
        const catLower = category.trim().toLowerCase();
        state.targets = (state.targets || []).map((t) => ({
          ...t,
          selected: String(t.category || 'عام').toLowerCase() === catLower
        }));
      }

      const selectedCount = (state.targets || []).filter((t) => t.selected).length;
      if (selectedCount === 0) {
        return res.status(400).json({ error: 'No groups selected (matching category or targetIds).' });
      }

      const uploaded = await saveExternalMediaItems({
        workspaceId: targetWs,
        mediaUrls,
        mediaBase64
      });
      if (uploaded.length > 0) {
        const nextMedia = appendMedia ? [...(state.media || []), ...uploaded] : uploaded;
        state.media = nextMedia;
        state.post = { ...(state.post || {}), media: nextMedia };
      } else if (clearMedia) {
        state.media = [];
        state.post = { ...(state.post || {}), media: [] };
      }

      saveState(state, targetWs);
      engine.emit?.();
      const jobId = String(reqJobId || crypto.randomUUID());
      const startedAt = new Date(Date.now() - 1000).toISOString();
      runWithCompletionCallback({
        jobId,
        targetWs,
        jobType: 'groups',
        startedAt,
        completionWebhook,
        promise: engine.startCampaign({ fresh: true })
      });

      appendAuditLog({
        label: req.externalAuth.label,
        workspaceId: targetWs,
        endpoint: 'POST /groups/post',
        status: 'started',
        detail: `${selectedCount} groups`
      });

      return res.json({
        ok: true,
        jobId,
        workspaceId: targetWs,
        selectedGroups: selectedCount,
        attachedMedia: uploaded.length,
        dryRun: Boolean(dryRun)
      });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  // 2) Social Media Publish Trigger (TikTok / Instagram / Facebook / Omni)
  app.post('/api/external/v1/social/publish', requireExternalAuth, async (req, res) => {
    try {
      const targetWs = req.externalAuth.workspaceId;
      const switched = await ensureActiveWorkspaceForAction(targetWs);
      if (!switched.ok) {
        return res.status(switched.status).json({ error: switched.error });
      }
      if (engine.isBusyOperation?.()) {
        return res.status(409).json({ error: 'Another automation operation is already running.' });
      }
      const {
        caption,
        title,
        hashtags,
        platform = 'both',
        destinations = null,
        instagramPostType,
        instagramShareToFacebook,
        mediaUrls,
        mediaBase64,
        appendMedia = false,
        dryRun = false,
        jobId: reqJobId,
        completionWebhook
      } = req.body || {};

      const state = loadState(targetWs);
      state.social = state.social || { settings: {}, media: [], history: [] };
      state.social.settings = normalizeSocialSettings(
        {
          ...(typeof caption === 'string' && caption.trim()
            ? {
                caption: caption.trim(),
                omniCaption: caption.trim(),
                tiktokCaption: caption.trim(),
                instagramCaption: caption.trim(),
                facebookCaption: caption.trim(),
                omniCustomCaptionsEnabled: false
              }
            : {}),
          ...(typeof title === 'string' && title.trim() ? { title: title.trim() } : {}),
          ...(typeof hashtags === 'string' && hashtags.trim()
            ? {
                hashtags: hashtags.trim(),
                omniHashtags: hashtags.trim(),
                tiktokHashtags: hashtags.trim(),
                instagramHashtags: hashtags.trim()
              }
            : {}),
          ...(instagramPostType ? { instagramPostType } : {}),
          ...(instagramShareToFacebook !== undefined
            ? { instagramShareToFacebook: Boolean(instagramShareToFacebook) }
            : {})
        },
        state.social.settings || {}
      );

      const uploaded = await saveExternalMediaItems({
        workspaceId: targetWs,
        mediaUrls,
        mediaBase64
      });
      if (uploaded.length > 0) {
        state.social.media = appendMedia
          ? [...(state.social.media || []), ...uploaded]
          : uploaded;
      }

      if (!state.social.media?.length) {
        return res.status(400).json({ error: 'No media available in social.media and no mediaUrls/mediaBase64 provided.' });
      }

      saveState(state, targetWs);
      engine.emit?.();

      const validPlatform = ['tiktok', 'instagram', 'facebook', 'both', 'omni', 'insta_fb', 'linkedin'].includes(platform)
        ? platform
        : 'both';
      const validDestinations = Array.isArray(destinations)
        ? destinations.filter((d) => ['tiktok', 'instagram', 'facebook', 'insta_fb', 'linkedin'].includes(d))
        : null;

      const jobId = String(reqJobId || crypto.randomUUID());
      const startedAt = new Date(Date.now() - 1000).toISOString();
      runWithCompletionCallback({
        jobId,
        targetWs,
        jobType: 'social',
        startedAt,
        completionWebhook,
        promise: engine.startSocialPublish({
          dryRun: Boolean(dryRun),
          triggeredBy: 'external_api',
          platform: validPlatform,
          destinations: validDestinations
        })
      });

      appendAuditLog({
        label: req.externalAuth.label,
        workspaceId: targetWs,
        endpoint: 'POST /social/publish',
        status: 'started',
        detail: validDestinations?.join('+') || validPlatform
      });

      return res.json({
        ok: true,
        jobId,
        workspaceId: targetWs,
        platform: validPlatform,
        destinations: validDestinations,
        attachedMedia: uploaded.length
      });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  // 3) Auto Comments Trigger
  app.post('/api/external/v1/comments/start', requireExternalAuth, async (req, res) => {
    try {
      const targetWs = req.externalAuth.workspaceId;
      const switched = await ensureActiveWorkspaceForAction(targetWs);
      if (!switched.ok) {
        return res.status(switched.status).json({ error: switched.error });
      }
      if (engine.isCommentsActive?.()) {
        return res.status(409).json({ error: 'Auto Comments is already running.' });
      }
      const {
        templates,
        targetUrls,
        targetMode,
        postLimit,
        scheduleMode,
        scheduleTime,
        scheduleIntervalHours,
        scheduleDurationDays,
        n8nEnabled,
        n8nNodes,
        jobId: reqJobId,
        completionWebhook
      } = req.body || {};
      const state = loadState(targetWs);
      const currentSettings = normalizeCommentSettings(
        {
          ...(targetMode ? { targetMode } : {}),
          ...(scheduleMode ? { scheduleMode } : {}),
          ...(scheduleTime ? { scheduleTime } : {}),
          ...(scheduleIntervalHours !== undefined ? { scheduleIntervalHours } : {}),
          ...(scheduleDurationDays !== undefined ? { scheduleDurationDays } : {}),
          ...(n8nEnabled !== undefined ? { n8nEnabled: Boolean(n8nEnabled) } : {}),
          ...(Array.isArray(n8nNodes) ? { n8nNodes } : {})
        },
        state.comments?.settings
      );

      if (Array.isArray(templates) && templates.length > 0) {
        currentSettings.templates = templates.map((t) => String(t || '').trim()).filter(Boolean);
      }
      if (Array.isArray(targetUrls) && targetUrls.length > 0) {
        currentSettings.manualUrlsText = targetUrls.map((u) => String(u || '').trim()).filter(Boolean).join('\n');
        currentSettings.targetSource = 'manual';
      }
      if (postLimit !== undefined) {
        currentSettings.maxCommentsPerRun = Math.max(1, Number(postLimit) || 10);
      }

      state.comments = { ...(state.comments || {}), settings: currentSettings };
      saveState(state, targetWs);

      const finalTemplates = (currentSettings.templates || []).filter(Boolean);
      if (finalTemplates.length === 0) {
        return res.status(400).json({ error: 'No comment templates configured.' });
      }
      const targets = engine.buildCommentTargets(state, currentSettings);
      if (targets.length === 0) {
        return res.status(400).json({ error: 'No target URLs configured for Auto Comments.' });
      }

      const jobId = String(reqJobId || crypto.randomUUID());
      const startedAt = new Date(Date.now() - 1000).toISOString();
      runWithCompletionCallback({
        jobId,
        targetWs,
        jobType: 'comments',
        startedAt,
        completionWebhook,
        promise: engine.startAutoComments({ triggeredBy: 'external_api' })
      });

      appendAuditLog({
        label: req.externalAuth.label,
        workspaceId: targetWs,
        endpoint: 'POST /comments/start',
        status: 'started',
        detail: `${targets.length} targets`
      });

      return res.json({
        ok: true,
        jobId,
        workspaceId: targetWs,
        targetsCount: targets.length
      });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  // 4) Stop Running Tasks
  app.post('/api/external/v1/stop', requireExternalAuth, async (req, res) => {
    const targetWs = req.externalAuth.workspaceId;
    if ((engine.currentWorkspaceId || getActiveWorkspaceId()) === targetWs) {
      try { engine.stopCampaign?.(); } catch {}
      try { engine.stopAutoComments?.(); } catch {}
      try { engine.stopAutoMessaging?.(); } catch {}
      try { engine.stopIgComments?.(); } catch {}
      try { engine.stopIgOutreach?.(); } catch {}
      try { engine.stopLinkedInOutreach?.(); } catch {}
      try { engine.stopMarketplacePublish?.(); } catch {}
    }
    appendAuditLog({
      label: req.externalAuth.label,
      workspaceId: targetWs,
      endpoint: 'POST /stop',
      status: 'stopped'
    });
    res.json({ ok: true, workspaceId: targetWs });
  });

  // 4b) Facebook Messaging + Add Friend Trigger
  app.post('/api/external/v1/messaging/start', requireExternalAuth, async (req, res) => {
    try {
      const targetWs = req.externalAuth.workspaceId;
      const switched = await ensureActiveWorkspaceForAction(targetWs);
      if (!switched.ok) {
        return res.status(switched.status).json({ error: switched.error });
      }
      if (engine.isMessagingActive?.()) {
        return res.status(409).json({ error: 'Facebook Messaging is already running.' });
      }
      const {
        templates,
        manualUrls,
        targetMode,
        actionMode,
        selectedGroupIds,
        postLimit,
        delayMinSeconds,
        delayMaxSeconds,
        scheduleMode,
        scheduleTime,
        scheduleIntervalHours,
        scheduleDurationDays,
        jobId: reqJobId,
        completionWebhook
      } = req.body || {};
      const state = loadState(targetWs);
      const cur = state.messaging || defaultMessagingState();
      const settings = normalizeMessagingSettings(
        {
          ...(Array.isArray(templates) && templates.length > 0
            ? { templates: templates.map((t) => String(t || '').trim()).filter(Boolean) }
            : {}),
          ...(Array.isArray(manualUrls) && manualUrls.length > 0
            ? { manualUrlsText: manualUrls.map((u) => String(u || '').trim()).filter(Boolean).join('\n') }
            : {}),
          ...(targetMode ? { targetMode } : {}),
          ...(actionMode ? { actionMode } : {}),
          ...(Array.isArray(selectedGroupIds) ? { selectedGroupIds } : {}),
          ...(postLimit !== undefined ? { maxActionsPerRun: Math.max(1, Number(postLimit) || 10) } : {}),
          ...(delayMinSeconds !== undefined ? { delayMinSeconds } : {}),
          ...(delayMaxSeconds !== undefined ? { delayMaxSeconds } : {}),
          ...(scheduleMode ? { scheduleMode } : {}),
          ...(scheduleTime ? { scheduleTime } : {}),
          ...(scheduleIntervalHours !== undefined ? { scheduleIntervalHours } : {}),
          ...(scheduleDurationDays !== undefined ? { scheduleDurationDays } : {})
        },
        cur.settings
      );
      state.messaging = { ...cur, settings };
      saveState(state, targetWs);
      engine.emit?.();

      if (settings.actionMode !== 'add_only' && !(settings.templates || []).filter(Boolean).length) {
        return res.status(400).json({ error: 'No message templates configured.' });
      }
      const targets = engine.buildMessagingTargets(state, settings);
      if (!targets.length) {
        return res.status(400).json({ error: 'No targets configured for Facebook Messaging.' });
      }

      const jobId = String(reqJobId || crypto.randomUUID());
      const startedAt = new Date(Date.now() - 1000).toISOString();
      runWithCompletionCallback({
        jobId,
        targetWs,
        jobType: 'messaging',
        startedAt,
        completionWebhook,
        promise: engine.startAutoMessaging({ triggeredBy: 'external_api' })
      });

      appendAuditLog({
        label: req.externalAuth.label,
        workspaceId: targetWs,
        endpoint: 'POST /messaging/start',
        status: 'started',
        detail: `${settings.actionMode} / ${settings.targetMode} (${targets.length} targets)`
      });

      return res.json({
        ok: true,
        jobId,
        workspaceId: targetWs,
        actionMode: settings.actionMode,
        targetMode: settings.targetMode,
        targetsCount: targets.length
      });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  // 4c) Instagram Story Shortcut (with optional Facebook cross-post)
  app.post('/api/external/v1/instagram/story', requireExternalAuth, async (req, res) => {
    try {
      const targetWs = req.externalAuth.workspaceId;
      const switched = await ensureActiveWorkspaceForAction(targetWs);
      if (!switched.ok) {
        return res.status(switched.status).json({ error: switched.error });
      }
      if (engine.isBusyOperation?.()) {
        return res.status(409).json({ error: 'Another automation operation is already running.' });
      }
      const {
        shareToFacebook = true,
        mediaUrls,
        mediaBase64,
        appendMedia = false,
        dryRun = false,
        jobId: reqJobId,
        completionWebhook
      } = req.body || {};

      const state = loadState(targetWs);
      state.social = state.social || { settings: {}, media: [], history: [] };
      state.social.settings = normalizeSocialSettings(
        {
          instagramPostType: 'story',
          instagramShareToFacebook: Boolean(shareToFacebook)
        },
        state.social.settings || {}
      );

      const uploaded = await saveExternalMediaItems({
        workspaceId: targetWs,
        mediaUrls,
        mediaBase64
      });
      if (uploaded.length > 0) {
        state.social.media = appendMedia ? [...(state.social.media || []), ...uploaded] : uploaded;
      }
      if (!state.social.media?.length) {
        return res.status(400).json({ error: 'No media available in social.media and no mediaUrls/mediaBase64 provided.' });
      }
      saveState(state, targetWs);
      engine.emit?.();

      const jobId = String(reqJobId || crypto.randomUUID());
      const startedAt = new Date(Date.now() - 1000).toISOString();
      runWithCompletionCallback({
        jobId,
        targetWs,
        jobType: 'instagram_story',
        startedAt,
        completionWebhook,
        promise: engine.startSocialPublish({
          dryRun: Boolean(dryRun),
          triggeredBy: 'external_api',
          platform: 'instagram'
        })
      });

      appendAuditLog({
        label: req.externalAuth.label,
        workspaceId: targetWs,
        endpoint: 'POST /instagram/story',
        status: 'started',
        detail: shareToFacebook ? 'story+fb' : 'story_only'
      });

      return res.json({
        ok: true,
        jobId,
        workspaceId: targetWs,
        instagramPostType: 'story',
        instagramShareToFacebook: Boolean(shareToFacebook),
        attachedMedia: uploaded.length
      });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  // 4d) Instagram Auto Comments
  app.post('/api/external/v1/instagram/comments/start', requireExternalAuth, async (req, res) => {
    try {
      const targetWs = req.externalAuth.workspaceId;
      const switched = await ensureActiveWorkspaceForAction(targetWs);
      if (!switched.ok) {
        return res.status(switched.status).json({ error: switched.error });
      }
      if (engine.isIgCommentsActive?.()) {
        return res.status(409).json({ error: 'Instagram Comments is already running.' });
      }
      const {
        templates,
        manualUrls,
        targetMode,
        postLimit,
        scheduleMode,
        scheduleTime,
        scheduleIntervalHours,
        scheduleDurationDays,
        n8nEnabled,
        n8nNodes,
        jobId: reqJobId,
        completionWebhook
      } = req.body || {};
      const state = loadState(targetWs);
      const cur = state.instagramComments || defaultIgCommentsState();
      const settings = normalizeIgCommentSettings(
        {
          ...(Array.isArray(templates) && templates.length > 0
            ? { templates: templates.map((t) => String(t || '').trim()).filter(Boolean) }
            : {}),
          ...(Array.isArray(manualUrls) && manualUrls.length > 0
            ? { manualUrlsText: manualUrls.map((u) => String(u || '').trim()).filter(Boolean).join('\n') }
            : {}),
          ...(targetMode ? { targetMode } : {}),
          ...(postLimit !== undefined ? { maxCommentsPerRun: Math.max(1, Number(postLimit) || 10) } : {}),
          ...(scheduleMode ? { scheduleMode } : {}),
          ...(scheduleTime ? { scheduleTime } : {}),
          ...(scheduleIntervalHours !== undefined ? { scheduleIntervalHours } : {}),
          ...(scheduleDurationDays !== undefined ? { scheduleDurationDays } : {}),
          ...(n8nEnabled !== undefined ? { n8nEnabled: Boolean(n8nEnabled) } : {}),
          ...(Array.isArray(n8nNodes) ? { n8nNodes } : {})
        },
        cur.settings
      );
      state.instagramComments = { ...cur, settings };
      saveState(state, targetWs);
      engine.emit?.();

      const jobId = String(reqJobId || crypto.randomUUID());
      const startedAt = new Date(Date.now() - 1000).toISOString();
      runWithCompletionCallback({
        jobId,
        targetWs,
        jobType: 'instagram_comments',
        startedAt,
        completionWebhook,
        promise: engine.startIgComments({ triggeredBy: 'external_api' })
      });

      appendAuditLog({
        label: req.externalAuth.label,
        workspaceId: targetWs,
        endpoint: 'POST /instagram/comments/start',
        status: 'started'
      });

      return res.json({ ok: true, jobId, workspaceId: targetWs });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  // 4e) Instagram Follow / DM Outreach
  app.post('/api/external/v1/instagram/outreach/start', requireExternalAuth, async (req, res) => {
    try {
      const targetWs = req.externalAuth.workspaceId;
      const switched = await ensureActiveWorkspaceForAction(targetWs);
      if (!switched.ok) {
        return res.status(switched.status).json({ error: switched.error });
      }
      if (engine.isIgOutreachActive?.()) {
        return res.status(409).json({ error: 'Instagram Outreach is already running.' });
      }
      const {
        templates,
        manualUrls,
        targetMode,
        actionMode,
        postLimit,
        scheduleMode,
        scheduleTime,
        scheduleIntervalHours,
        scheduleDurationDays,
        jobId: reqJobId,
        completionWebhook
      } = req.body || {};
      const state = loadState(targetWs);
      const cur = state.instagramOutreach || defaultIgOutreachState();
      const settings = normalizeIgOutreachSettings(
        {
          ...(Array.isArray(templates) && templates.length > 0
            ? { templates: templates.map((t) => String(t || '').trim()).filter(Boolean) }
            : {}),
          ...(Array.isArray(manualUrls) && manualUrls.length > 0
            ? { manualUrlsText: manualUrls.map((u) => String(u || '').trim()).filter(Boolean).join('\n') }
            : {}),
          ...(targetMode ? { targetMode } : {}),
          ...(actionMode ? { actionMode } : {}),
          ...(postLimit !== undefined ? { maxActionsPerRun: Math.max(1, Number(postLimit) || 10) } : {}),
          ...(scheduleMode ? { scheduleMode } : {}),
          ...(scheduleTime ? { scheduleTime } : {}),
          ...(scheduleIntervalHours !== undefined ? { scheduleIntervalHours } : {}),
          ...(scheduleDurationDays !== undefined ? { scheduleDurationDays } : {})
        },
        cur.settings
      );
      state.instagramOutreach = { ...cur, settings };
      saveState(state, targetWs);
      engine.emit?.();

      const jobId = String(reqJobId || crypto.randomUUID());
      const startedAt = new Date(Date.now() - 1000).toISOString();
      runWithCompletionCallback({
        jobId,
        targetWs,
        jobType: 'instagram_outreach',
        startedAt,
        completionWebhook,
        promise: engine.startIgOutreach({ triggeredBy: 'external_api' })
      });

      appendAuditLog({
        label: req.externalAuth.label,
        workspaceId: targetWs,
        endpoint: 'POST /instagram/outreach/start',
        status: 'started',
        detail: `${settings.actionMode} / ${settings.targetMode}`
      });

      return res.json({
        ok: true,
        jobId,
        workspaceId: targetWs,
        actionMode: settings.actionMode,
        targetMode: settings.targetMode
      });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  // 4f) LinkedIn Outreach / Connect (incl. mynetwork_grow)
  app.post('/api/external/v1/linkedin/outreach/start', requireExternalAuth, async (req, res) => {
    try {
      const targetWs = req.externalAuth.workspaceId;
      const switched = await ensureActiveWorkspaceForAction(targetWs);
      if (!switched.ok) {
        return res.status(switched.status).json({ error: switched.error });
      }
      if (engine.isLinkedInActive?.()) {
        return res.status(409).json({ error: 'LinkedIn automation is already running.' });
      }
      const {
        actionMode,
        targetMode,
        manualUrls,
        searchQuery,
        templates,
        noteTemplates,
        postLimit,
        delayMinSeconds,
        delayMaxSeconds,
        jobId: reqJobId,
        completionWebhook
      } = req.body || {};
      const state = loadState(targetWs);
      const cur = state.linkedin || defaultLinkedInState();
      const settings = normalizeLinkedInSettings(
        {
          ...(actionMode ? { actionMode } : {}),
          ...(targetMode ? { targetMode } : {}),
          ...(Array.isArray(manualUrls) && manualUrls.length > 0
            ? { manualUrlsText: manualUrls.map((u) => String(u || '').trim()).filter(Boolean).join('\n') }
            : {}),
          ...(typeof searchQuery === 'string' ? { searchQuery } : {}),
          ...(Array.isArray(templates) && templates.length > 0
            ? { templates: templates.map((t) => String(t || '').trim()).filter(Boolean) }
            : {}),
          ...(Array.isArray(noteTemplates) && noteTemplates.length > 0
            ? { noteTemplates: noteTemplates.map((t) => String(t || '').trim()).filter(Boolean) }
            : {}),
          ...(postLimit !== undefined ? { maxActionsPerRun: Math.max(1, Number(postLimit) || 15) } : {}),
          ...(delayMinSeconds !== undefined ? { delayMinSeconds } : {}),
          ...(delayMaxSeconds !== undefined ? { delayMaxSeconds } : {})
        },
        cur.settings
      );
      state.linkedin = { ...cur, settings };
      saveState(state, targetWs);
      engine.emit?.();

      const jobId = String(reqJobId || crypto.randomUUID());
      const startedAt = new Date(Date.now() - 1000).toISOString();
      runWithCompletionCallback({
        jobId,
        targetWs,
        jobType: 'linkedin_outreach',
        startedAt,
        completionWebhook,
        promise: engine.startLinkedInOutreach({ triggeredBy: 'external_api' })
      });

      appendAuditLog({
        label: req.externalAuth.label,
        workspaceId: targetWs,
        endpoint: 'POST /linkedin/outreach/start',
        status: 'started',
        detail: `${settings.actionMode} / ${settings.targetMode}`
      });

      return res.json({
        ok: true,
        jobId,
        workspaceId: targetWs,
        actionMode: settings.actionMode,
        targetMode: settings.targetMode
      });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  // 4g) LinkedIn Publish Post (Photo / Video / Caption / First Comment)
  app.post('/api/external/v1/linkedin/publish', requireExternalAuth, async (req, res) => {
    try {
      const targetWs = req.externalAuth.workspaceId;
      const switched = await ensureActiveWorkspaceForAction(targetWs);
      if (!switched.ok) {
        return res.status(switched.status).json({ error: switched.error });
      }
      if (engine.isLinkedInActive?.()) {
        return res.status(409).json({ error: 'LinkedIn automation is already running.' });
      }
      const {
        caption,
        firstComment,
        mediaUrls,
        mediaBase64,
        appendMedia = false,
        dryRun = false,
        jobId: reqJobId,
        completionWebhook
      } = req.body || {};
      const state = loadState(targetWs);
      const cur = state.linkedin || defaultLinkedInState();
      const settings = normalizeLinkedInSettings(
        {
          ...(typeof caption === 'string' ? { publishCaption: caption.trim() } : {}),
          ...(typeof firstComment === 'string' ? { publishFirstComment: firstComment.trim() } : {})
        },
        cur.settings
      );
      const uploaded = await saveExternalMediaItems({
        workspaceId: targetWs,
        mediaUrls,
        mediaBase64
      });
      const nextMedia =
        uploaded.length > 0 ? (appendMedia ? [...(cur.media || []), ...uploaded] : uploaded) : cur.media || [];
      state.linkedin = { ...cur, settings, media: nextMedia };
      saveState(state, targetWs);
      engine.emit?.();

      const jobId = String(reqJobId || crypto.randomUUID());
      const startedAt = new Date(Date.now() - 1000).toISOString();
      runWithCompletionCallback({
        jobId,
        targetWs,
        jobType: 'linkedin_publish',
        startedAt,
        completionWebhook,
        promise: engine.publishToLinkedIn({ dryRun: Boolean(dryRun) })
      });

      appendAuditLog({
        label: req.externalAuth.label,
        workspaceId: targetWs,
        endpoint: 'POST /linkedin/publish',
        status: 'started'
      });

      return res.json({
        ok: true,
        jobId,
        workspaceId: targetWs,
        attachedMedia: uploaded.length
      });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  // 4h) LinkedIn Cookie Import
  app.post('/api/external/v1/linkedin/cookies', requireExternalAuth, async (req, res) => {
    try {
      const targetWs = req.externalAuth.workspaceId;
      const switched = await ensureActiveWorkspaceForAction(targetWs);
      if (!switched.ok) {
        return res.status(switched.status).json({ error: switched.error });
      }
      const cookies = Array.isArray(req.body) ? req.body : req.body?.cookies;
      const result = await engine.importLinkedInCookies(cookies);
      appendAuditLog({
        label: req.externalAuth.label,
        workspaceId: targetWs,
        endpoint: 'POST /linkedin/cookies',
        status: 'ok'
      });
      return res.json({ ok: true, workspaceId: targetWs, ...result });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  // =========================================================================
  // 5) Autonomous Browser Control API (Tabs, Navigate, Inspect, Screenshot, Act)
  // =========================================================================

  const pageDiagnosticsMap = new WeakMap();

  function ensurePageDiagnostics(page) {
    if (!page || pageDiagnosticsMap.has(page)) return pageDiagnosticsMap.get(page);
    const state = {
      consoleErrors: [],
      pageErrors: [],
      failedRequests: [],
      dialogs: [],
      dialogMode: 'dismiss',
      dialogPromptText: ''
    };
    const pushCapped = (arr, item, max = 30) => {
      arr.unshift({ ...item, timestamp: new Date().toISOString() });
      if (arr.length > max) arr.length = max;
    };
    try {
      page.on('console', (msg) => {
        const type = msg.type();
        if (type === 'error' || type === 'warning') {
          pushCapped(state.consoleErrors, { type, text: String(msg.text() || '').slice(0, 400) }, 35);
        }
      });
      page.on('pageerror', (err) => {
        pushCapped(state.pageErrors, { message: String(err?.message || err).slice(0, 400) }, 25);
      });
      page.on('requestfailed', (reqObj) => {
        pushCapped(
          state.failedRequests,
          {
            url: String(reqObj.url() || '').slice(0, 240),
            method: reqObj.method(),
            reason: reqObj.failure()?.errorText || 'failed'
          },
          25
        );
      });
      page.on('dialog', async (dialog) => {
        pushCapped(
          state.dialogs,
          {
            type: dialog.type(),
            message: String(dialog.message() || '').slice(0, 300),
            handledAs: state.dialogMode
          },
          15
        );
        if (state.dialogMode === 'accept') {
          await dialog.accept(state.dialogPromptText || undefined).catch(() => {});
        } else {
          await dialog.dismiss().catch(() => {});
        }
      });
    } catch {}
    pageDiagnosticsMap.set(page, state);
    return state;
  }

  function resolveExecutionTarget(page, frameSelector) {
    const fsel = String(frameSelector || '').trim();
    if (!fsel) return page;
    const byUrlOrName = page
      .frames()
      .find((f) => f !== page.mainFrame() && (f.url().includes(fsel) || f.name() === fsel));
    if (byUrlOrName) return byUrlOrName;
    return page.frameLocator(fsel);
  }

  const INTERACTIVE_EVAL_SCRIPT = ({ maxElements = 220, maxTextLength = 8000, query = '', scanFullPage = false } = {}) => {
    const isVisible = (el) => {
      if (!el || el.nodeType !== 1) return false;
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 2 && rect.height > 2;
    };

    const escapeAttr = (val) => String(val || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const buildHint = (el) => {
      if (el.id) return `#${CSS.escape(el.id)}`;
      const testId = el.getAttribute('data-testid');
      if (testId) return `[data-testid="${escapeAttr(testId)}"]`;
      const aria = el.getAttribute('aria-label');
      if (aria) return `${el.tagName.toLowerCase()}[aria-label="${escapeAttr(aria)}"]`;
      const name = el.getAttribute('name');
      if (name) return `${el.tagName.toLowerCase()}[name="${escapeAttr(name)}"]`;
      const placeholder = el.getAttribute('placeholder');
      if (placeholder) return `${el.tagName.toLowerCase()}[placeholder="${escapeAttr(placeholder)}"]`;
      const iconName = el.getAttribute('data-icon') || el.querySelector?.('[data-icon]')?.getAttribute('data-icon');
      if (iconName) return `:has([data-icon="${escapeAttr(iconName)}"])`;
      const href = el.tagName === 'A' ? el.getAttribute('href') : '';
      if (href && href.length <= 120 && !href.startsWith('javascript:')) {
        return `a[href="${escapeAttr(href)}"]`;
      }
      return el.tagName.toLowerCase();
    };

    const interactiveTags = new Set(['A', 'BUTTON', 'INPUT', 'TEXTAREA', 'SELECT', 'OPTION', 'SUMMARY']);
    const interactiveRoles = new Set([
      'button',
      'link',
      'textbox',
      'tab',
      'menuitem',
      'checkbox',
      'radio',
      'switch',
      'option',
      'combobox',
      'listbox',
      'treeitem'
    ]);

    const isCandidate = (el) => {
      if (!el || el.nodeType !== 1) return false;
      const tag = el.tagName;
      if (interactiveTags.has(tag)) return true;
      if (tag === 'LABEL' && (el.getAttribute('for') || el.querySelector('input,select,textarea'))) return true;
      const role = (el.getAttribute('role') || '').toLowerCase();
      if (interactiveRoles.has(role)) return true;
      if (
        el.hasAttribute('onclick') ||
        el.hasAttribute('aria-haspopup') ||
        el.hasAttribute('jsaction') ||
        el.hasAttribute('data-testid') ||
        el.isContentEditable
      ) {
        return true;
      }
      const tabIdx = el.getAttribute('tabindex');
      if (tabIdx !== null && tabIdx !== '-1') return true;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 680 && rect.height <= 260) {
        const style = window.getComputedStyle(el);
        if (style.cursor === 'pointer') {
          const childInteractive = el.querySelector('a[href],button,input,textarea,select,[role="button"]');
          if (!childInteractive) return true;
        }
      }
      return false;
    };

    const seen = new Set();
    const rawNodes = [];
    const walk = (root) => {
      if (!root) return;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      let node = walker.nextNode();
      while (node) {
        if (!seen.has(node) && isCandidate(node)) {
          seen.add(node);
          rawNodes.push(node);
        }
        if (node.shadowRoot) {
          walk(node.shadowRoot);
        }
        node = walker.nextNode();
      }
    };
    walk(document.body || document.documentElement);

    const q = String(query || '').trim().toLowerCase();
    const scanAll = Boolean(scanFullPage || q);
    const elements = [];
    for (const el of rawNodes) {
      if (!isVisible(el)) continue;
      const rect = el.getBoundingClientRect();
      if (!scanAll && (rect.bottom < -400 || rect.top > window.innerHeight + 2500)) continue;

      const text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 140);
      const ariaLabel = (el.getAttribute('aria-label') || '').trim();
      const placeholder = (el.getAttribute('placeholder') || '').trim();
      const titleAttr = (el.getAttribute('title') || '').trim();
      const iconAttr = (el.getAttribute('data-icon') || el.querySelector?.('[data-icon]')?.getAttribute('data-icon') || '').trim();
      const href = el.tagName === 'A' ? (el.getAttribute('href') || '').slice(0, 200) : undefined;
      const value =
        el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT'
          ? String(el.value || '').slice(0, 120)
          : undefined;
      const hint = buildHint(el);

      if (q) {
        const haystack = [text, ariaLabel, placeholder, titleAttr, iconAttr, value, href, hint].filter(Boolean).join(' ').toLowerCase();
        if (!haystack.includes(q)) continue;
      }

      elements.push({
        index: elements.length,
        tag: el.tagName.toLowerCase(),
        role: el.getAttribute('role') || undefined,
        type: el.getAttribute('type') || undefined,
        text: text || undefined,
        ariaLabel: ariaLabel || undefined,
        placeholder: placeholder || undefined,
        title: titleAttr || undefined,
        icon: iconAttr || undefined,
        value,
        href,
        disabled: Boolean(el.disabled || el.getAttribute('aria-disabled') === 'true'),
        selector: hint,
        box: {
          x: Math.round(rect.left),
          y: Math.round(rect.top),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          centerX: Math.round(rect.left + rect.width / 2),
          centerY: Math.round(rect.top + rect.height / 2)
        }
      });

      if (elements.length >= maxElements) break;
    }

    const bodyText = (document.body?.innerText || '').replace(/\n{3,}/g, '\n\n').trim().slice(0, maxTextLength);
    return {
      url: window.location.href,
      title: document.title,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      scroll: {
        x: Math.round(window.scrollX),
        y: Math.round(window.scrollY),
        width: document.documentElement?.scrollWidth || 0,
        height: document.documentElement?.scrollHeight || 0
      },
      text: bodyText,
      elements
    };
  };

  async function resolveBrowserPage(targetWs, tabIndex = null) {
    const switched = await ensureActiveWorkspaceForAction(targetWs);
    if (!switched.ok) {
      throw new Error(switched.error);
    }
    const activePage = await engine.ensureBrowser();
    const pages = (engine.context?.pages?.() || []).filter((p) => !p.isClosed());
    for (const p of pages) ensurePageDiagnostics(p);
    if (tabIndex !== null && tabIndex !== undefined && tabIndex !== '') {
      const idx = Number(tabIndex);
      if (Number.isInteger(idx) && idx >= 0 && idx < pages.length) {
        await pages[idx].bringToFront().catch(() => {});
        engine.page = pages[idx];
        return { page: pages[idx], tabIndex: idx, totalTabs: pages.length };
      }
    }
    const idx = Math.max(0, pages.indexOf(activePage));
    return { page: activePage, tabIndex: idx, totalTabs: pages.length };
  }

  async function collectPageInspection(page, { maxElements = 220, maxTextLength = 8000, includeScreenshot = false, fullPage = false, query = '', scanFullPage = false } = {}) {
    const diag = ensurePageDiagnostics(page);
    const evalArgs = {
      fnStr: INTERACTIVE_EVAL_SCRIPT.toString(),
      opts: { maxElements, maxTextLength, query, scanFullPage }
    };
    const dom = await page.evaluate(
      ({ fnStr, opts }) => {
        // eslint-disable-next-line no-new-func
        const fn = new Function(`return (${fnStr})`)();
        return fn(opts);
      },
      evalArgs
    );

    const childFrames = (page.frames?.() || []).filter(
      (f) => f !== page.mainFrame() && f.url() && !/^about:blank/i.test(f.url())
    );
    const frames = childFrames.slice(0, 12).map((f) => ({ name: f.name() || undefined, url: f.url() }));

    // Scan embedded iframes so buttons/forms inside iframes are visible to the agent automatically
    const frameElements = [];
    for (const cf of childFrames.slice(0, 4)) {
      const frameDom = await cf
        .evaluate(
          ({ fnStr, opts }) => {
            // eslint-disable-next-line no-new-func
            const fn = new Function(`return (${fnStr})`)();
            return fn(opts);
          },
          { fnStr: INTERACTIVE_EVAL_SCRIPT.toString(), opts: { maxElements: 60, maxTextLength: 1500, query, scanFullPage: true } }
        )
        .catch(() => null);
      if (frameDom && Array.isArray(frameDom.elements) && frameDom.elements.length > 0) {
        const frameKey = cf.name() || cf.url().slice(0, 100);
        frameElements.push({
          frameSelector: frameKey,
          frameUrl: cf.url(),
          text: frameDom.text,
          elements: frameDom.elements
        });
      }
    }

    let screenshot = undefined;
    if (includeScreenshot) {
      const buf = await page.screenshot({ type: 'jpeg', quality: 75, fullPage: Boolean(fullPage) });
      screenshot = {
        mimeType: 'image/jpeg',
        base64: buf.toString('base64')
      };
    }
    return {
      ...dom,
      frames,
      ...(frameElements.length > 0 ? { frameElements } : {}),
      diagnostics: {
        consoleErrors: (diag?.consoleErrors || []).slice(0, 10),
        pageErrors: (diag?.pageErrors || []).slice(0, 8),
        failedRequests: (diag?.failedRequests || []).slice(0, 10),
        dialogs: (diag?.dialogs || []).slice(0, 5)
      },
      ...(screenshot ? { screenshot } : {})
    };
  }

  function buildLocatorInScope(scope, params = {}) {
    const { selector, text, placeholder, label, testId, role, name, exact } = params;
    if (testId && typeof scope.getByTestId === 'function') {
      return scope.getByTestId(String(testId)).first();
    }
    if (role && typeof scope.getByRole === 'function') {
      return scope.getByRole(String(role), name ? { name: String(name), exact: Boolean(exact) } : undefined).first();
    }
    if (label && typeof scope.getByLabel === 'function') {
      return scope.getByLabel(String(label), { exact: Boolean(exact) }).first();
    }
    if (placeholder && typeof scope.getByPlaceholder === 'function') {
      return scope.getByPlaceholder(String(placeholder), { exact: Boolean(exact) }).first();
    }
    if (selector) {
      return scope.locator(String(selector)).first();
    }
    if (text && typeof scope.getByText === 'function') {
      return scope.getByText(String(text), { exact: Boolean(exact) }).first();
    }
    return null;
  }

  async function resolveLocatorFromParams(page, params = {}) {
    const { elementIndex, frameSelector } = params;
    const scope = resolveExecutionTarget(page, frameSelector);

    if (elementIndex !== undefined && elementIndex !== null && Number.isInteger(Number(elementIndex)) && !frameSelector) {
      const idx = Number(elementIndex);
      const box = await page.evaluate(
        ({ fnStr, targetIdx }) => {
          // eslint-disable-next-line no-new-func
          const fn = new Function(`return (${fnStr})`)();
          const data = fn({ maxElements: Math.max(400, targetIdx + 10), maxTextLength: 50, scanFullPage: true });
          const item = (data?.elements || [])[targetIdx];
          if (!item?.box) return null;
          window.scrollBy(0, item.box.centerY - window.innerHeight / 2);
          const refreshed = fn({ maxElements: Math.max(400, targetIdx + 10), maxTextLength: 50, scanFullPage: true });
          const item2 = (refreshed?.elements || [])[targetIdx] || item;
          return { x: item2.box.centerX, y: item2.box.centerY };
        },
        { fnStr: INTERACTIVE_EVAL_SCRIPT.toString(), targetIdx: idx }
      );
      if (!box) throw new Error(`Interactive element #${idx} not found on current page.`);
      return { coords: box, locator: null, scope };
    }

    const primaryLoc = buildLocatorInScope(scope, params);
    if (!primaryLoc) return { locator: null, coords: null, scope };

    // Auto-search child frames if caller omitted frameSelector and main frame has no visible match
    if (!frameSelector && typeof primaryLoc.count === 'function') {
      const mainCount = await primaryLoc.count().catch(() => 0);
      if (mainCount === 0) {
        for (const frame of page.frames?.() || []) {
          if (frame === page.mainFrame()) continue;
          const childLoc = buildLocatorInScope(frame, params);
          if (childLoc && (await childLoc.count().catch(() => 0)) > 0) {
            return { locator: childLoc, coords: null, scope: frame };
          }
        }
      }
    }

    return { locator: primaryLoc, coords: null, scope };
  }

  async function performBrowserAction(page, step = {}, targetWs = 'default') {
    const action = String(step.action || '').trim().toLowerCase();
    if (!action) throw new Error('Missing "action" field.');

    if (action === 'back') {
      await page.goBack({ waitUntil: 'domcontentloaded', timeout: Number(step.timeout) || 20000 }).catch(() => null);
      return { action, url: page.url() };
    }
    if (action === 'forward') {
      await page.goForward({ waitUntil: 'domcontentloaded', timeout: Number(step.timeout) || 20000 }).catch(() => null);
      return { action, url: page.url() };
    }
    if (action === 'reload') {
      await page.reload({ waitUntil: 'domcontentloaded', timeout: Number(step.timeout) || 30000 });
      return { action, url: page.url() };
    }
    if (action === 'bring_to_front') {
      await page.bringToFront().catch(() => {});
      return { action, url: page.url() };
    }
    if (action === 'viewport') {
      const width = Math.min(2560, Math.max(320, Number(step.width) || 1280));
      const height = Math.min(1800, Math.max(320, Number(step.height) || 840));
      await page.setViewportSize({ width, height });
      return { action, width, height };
    }

    if (action === 'click' || action === 'right_click' || action === 'dblclick' || action === 'hover' || action === 'focus' || action === 'scroll_to') {
      const mouseButton = action === 'right_click' ? 'right' : ['left', 'right', 'middle'].includes(String(step.button || '')) ? String(step.button) : 'left';
      if (action !== 'focus' && action !== 'scroll_to' && step.x !== undefined && step.y !== undefined) {
        const x = Number(step.x);
        const y = Number(step.y);
        if (action === 'hover') await page.mouse.move(x, y);
        else if (action === 'dblclick') await page.mouse.dblclick(x, y);
        else await page.mouse.click(x, y, { button: mouseButton });
        return { action, x, y, button: mouseButton };
      }
      const { locator, coords } = await resolveLocatorFromParams(page, step);
      if (coords) {
        if (action === 'scroll_to') return { action, elementIndex: step.elementIndex, x: Math.round(coords.x), y: Math.round(coords.y) };
        if (action === 'hover') await page.mouse.move(coords.x, coords.y);
        else if (action === 'dblclick') await page.mouse.dblclick(coords.x, coords.y);
        else await page.mouse.click(coords.x, coords.y, { button: mouseButton });
        return { action, elementIndex: step.elementIndex, x: Math.round(coords.x), y: Math.round(coords.y), button: mouseButton };
      }
      if (!locator) throw new Error(`"${action}" requires elementIndex, selector, text, label, placeholder, testId, role, or x/y coordinates.`);
      await locator.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});
      if (action === 'scroll_to') {
        const box = await locator.boundingBox().catch(() => null);
        return { action, box };
      }
      const clickOpts = { timeout: 8000, ...(step.force ? { force: true } : {}), ...(mouseButton !== 'left' ? { button: mouseButton } : {}) };
      if (action === 'hover') await locator.hover({ timeout: 8000, ...(step.force ? { force: true } : {}) });
      else if (action === 'dblclick') await locator.dblclick({ timeout: 8000, ...(step.force ? { force: true } : {}) });
      else if (action === 'focus') await locator.focus({ timeout: 8000 });
      else {
        try {
          await locator.click(clickOpts);
        } catch (clickErr) {
          // Resilient retry: if an overlay intercepts pointer events or element is custom-wrapped, retry with force / center coords
          const box = await locator.boundingBox().catch(() => null);
          if (box && box.width > 1 && box.height > 1) {
            await locator.click({ force: true, timeout: 4000, ...(mouseButton !== 'left' ? { button: mouseButton } : {}) }).catch(async () => {
              await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: mouseButton });
            });
          } else {
            throw clickErr;
          }
        }
      }
      return { action, button: mouseButton, target: step.selector || step.text || step.label || step.role || step.placeholder || step.testId };
    }

    if (action === 'find_elements') {
      const inspected = await collectPageInspection(page, {
        query: String(step.query || step.text || ''),
        scanFullPage: true,
        maxElements: Number(step.maxElements) || 120,
        maxTextLength: 1000
      });
      return {
        action,
        query: step.query || step.text || '',
        count: (inspected.elements || []).length,
        elements: inspected.elements,
        ...(inspected.frameElements ? { frameElements: inspected.frameElements } : {})
      };
    }

    if (action === 'check' || action === 'uncheck') {
      const { locator } = await resolveLocatorFromParams(page, step);
      if (!locator) throw new Error(`"${action}" requires selector, label, role, or testId.`);
      await locator.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});
      if (action === 'check') await locator.check({ timeout: 8000 });
      else await locator.uncheck({ timeout: 8000 });
      return { action, selector: step.selector || step.label };
    }

    if (action === 'clear') {
      const { locator, coords } = await resolveLocatorFromParams(page, step);
      if (coords) await page.mouse.click(coords.x, coords.y);
      else if (locator) {
        await locator.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});
        await locator.click({ timeout: 8000 });
      }
      await page.keyboard.press('Control+A').catch(() => {});
      await page.keyboard.press('Backspace').catch(() => {});
      return { action };
    }

    if (action === 'type' || action === 'fill' || action === 'keyboard_type') {
      const textValue = String(step.text ?? step.value ?? '');
      const clear = step.clear !== false;
      const { locator, coords } = await resolveLocatorFromParams(page, step);
      if (coords) {
        await page.mouse.click(coords.x, coords.y);
      } else if (locator) {
        await locator.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});
        await locator.click({ timeout: 8000 });
      }
      if (clear) {
        await page.keyboard.press('Control+A').catch(() => {});
        await page.keyboard.press('Backspace').catch(() => {});
      }
      if (textValue) {
        if (action === 'keyboard_type') {
          await page.keyboard.type(textValue, { delay: Math.min(150, Math.max(5, Number(step.delayMs) || 20)) });
        } else {
          await page.keyboard.insertText(textValue);
        }
      }
      if (step.pressEnter) {
        await page.keyboard.press('Enter');
      }
      return { action, length: textValue.length, pressEnter: Boolean(step.pressEnter) };
    }

    if (action === 'press' || action === 'shortcut' || action === 'keydown' || action === 'keyup') {
      const key = String(step.key || '').trim();
      if (!key) throw new Error(`"${action}" requires a "key" (e.g., "Enter", "Escape", "Control+V").`);
      if (action === 'keydown') await page.keyboard.down(key);
      else if (action === 'keyup') await page.keyboard.up(key);
      else await page.keyboard.press(key);
      return { action, key };
    }

    if (action === 'mouse_move' || action === 'mouse_down' || action === 'mouse_up') {
      const x = Number(step.x ?? 0);
      const y = Number(step.y ?? 0);
      if (action === 'mouse_move') await page.mouse.move(x, y);
      else if (action === 'mouse_down') await page.mouse.down();
      else await page.mouse.up();
      return { action, x, y };
    }

    if (action === 'mouse_wheel') {
      const dx = Number(step.deltaX ?? 0);
      const dy = Number(step.deltaY ?? step.amount ?? 500);
      await page.mouse.wheel(dx, dy);
      return { action, deltaX: dx, deltaY: dy };
    }

    if (action === 'drag_and_drop') {
      if (step.sourceSelector && step.targetSelector) {
        const scope = resolveExecutionTarget(page, step.frameSelector);
        await scope.dragAndDrop(String(step.sourceSelector), String(step.targetSelector), { timeout: 10000 });
        return { action, sourceSelector: step.sourceSelector, targetSelector: step.targetSelector };
      }
      const sx = Number(step.x ?? 0);
      const sy = Number(step.y ?? 0);
      const tx = Number(step.targetX ?? 0);
      const ty = Number(step.targetY ?? 0);
      await page.mouse.move(sx, sy);
      await page.mouse.down();
      await page.mouse.move(tx, ty, { steps: 10 });
      await page.mouse.up();
      return { action, from: { x: sx, y: sy }, to: { x: tx, y: ty } };
    }

    if (action === 'select') {
      const { locator } = await resolveLocatorFromParams(page, step);
      if (!locator) throw new Error('"select" requires selector, label, or testId.');
      const val = step.value !== undefined ? String(step.value) : { label: String(step.label || '') };
      const selected = await locator.selectOption(val, { timeout: 8000 });
      return { action, selected };
    }

    if (action === 'scroll') {
      const dir = String(step.direction || 'down').toLowerCase();
      const amount = Number(step.amount) || 600;
      await page.evaluate(
        ({ d, amt, sx, sy }) => {
          if (sx !== undefined && sy !== undefined) {
            window.scrollTo(Number(sx), Number(sy));
            return;
          }
          if (d === 'top') window.scrollTo(0, 0);
          else if (d === 'bottom') window.scrollTo(0, document.body.scrollHeight);
          else if (d === 'up') window.scrollBy(0, -amt);
          else window.scrollBy(0, amt);
        },
        { d: dir, amt: amount, sx: step.x, sy: step.y }
      );
      return { action, direction: dir, amount };
    }

    if (action === 'upload_file') {
      const urls = Array.isArray(step.mediaUrls)
        ? step.mediaUrls
        : step.url
          ? [step.url]
          : [];
      const localPaths = [];
      if (urls.length > 0) {
        const downloaded = await saveExternalMediaItems({ workspaceId: targetWs, mediaUrls: urls });
        for (const item of downloaded) {
          if (item.path && fs.existsSync(item.path)) localPaths.push(item.path);
        }
      }
      if (step.filePath) {
        const wsUploads = path.resolve(getWorkspaceUploadsDir(targetWs));
        const candidate = path.resolve(wsUploads, path.basename(String(step.filePath)));
        if (fs.existsSync(candidate)) localPaths.push(candidate);
      }
      if (localPaths.length === 0) {
        throw new Error('"upload_file" requires valid mediaUrls/url or workspace upload filePath.');
      }
      const { locator, coords } = await resolveLocatorFromParams(page, step);
      const targetSelector = step.selector || 'input[type="file"]';
      const scope = resolveExecutionTarget(page, step.frameSelector);
      const directInput = locator || scope.locator(String(targetSelector)).first();
      const tagName = await directInput.evaluate((el) => el?.tagName?.toLowerCase() || '').catch(() => '');
      if (tagName === 'input') {
        await directInput.setInputFiles(localPaths, { timeout: 10000 });
        return { action, count: localPaths.length, mode: 'setInputFiles' };
      }
      const [fileChooser] = await Promise.all([
        page.waitForEvent('filechooser', { timeout: 8000 }),
        coords
          ? page.mouse.click(coords.x, coords.y)
          : locator
            ? locator.click({ timeout: 8000 })
            : directInput.click({ timeout: 8000 })
      ]);
      await fileChooser.setFiles(localPaths);
      return { action, count: localPaths.length, mode: 'filechooser' };
    }

    if (action === 'wait') {
      const scope = resolveExecutionTarget(page, step.frameSelector);
      if (step.selector) {
        await scope.locator(String(step.selector)).first().waitFor({ state: 'visible', timeout: Number(step.timeout) || 10000 });
        return { action, selector: step.selector };
      }
      const ms = Math.min(15000, Math.max(100, Number(step.ms) || 1500));
      await page.waitForTimeout(ms);
      return { action, ms };
    }
    if (action === 'wait_for_hidden') {
      if (!step.selector) throw new Error('"wait_for_hidden" requires "selector".');
      const scope = resolveExecutionTarget(page, step.frameSelector);
      await scope.locator(String(step.selector)).first().waitFor({ state: 'hidden', timeout: Number(step.timeout) || 12000 });
      return { action, selector: step.selector };
    }
    if (action === 'wait_for_text') {
      const targetText = String(step.text || '');
      if (!targetText) throw new Error('"wait_for_text" requires "text".');
      const scope = resolveExecutionTarget(page, step.frameSelector);
      await scope.getByText(targetText, { exact: Boolean(step.exact) }).first().waitFor({ state: 'visible', timeout: Number(step.timeout) || 12000 });
      return { action, text: targetText };
    }
    if (action === 'wait_for_url') {
      const pattern = String(step.url || step.text || '');
      if (!pattern) throw new Error('"wait_for_url" requires "url" substring.');
      await page.waitForURL((u) => u.href.includes(pattern), { timeout: Number(step.timeout) || 15000 });
      return { action, url: page.url() };
    }
    if (action === 'wait_for_load') {
      const state = ['load', 'domcontentloaded', 'networkidle'].includes(String(step.value || ''))
        ? String(step.value)
        : 'domcontentloaded';
      await page.waitForLoadState(state, { timeout: Number(step.timeout) || 20000 });
      return { action, state, url: page.url() };
    }

    if (action === 'get_text' || action === 'get_html' || action === 'get_attribute') {
      const { locator, scope } = await resolveLocatorFromParams(page, step);
      const targetLoc = locator || scope.locator('body').first();
      if (action === 'get_attribute') {
        const attr = String(step.attribute || 'href');
        const value = await targetLoc.getAttribute(attr, { timeout: 8000 });
        return { action, attribute: attr, value };
      }
      if (action === 'get_html') {
        const html = await targetLoc.innerHTML({ timeout: 8000 });
        return { action, html: String(html || '').slice(0, 12000) };
      }
      const txt = await targetLoc.innerText({ timeout: 8000 });
      return { action, text: String(txt || '').slice(0, 12000) };
    }

    if (action === 'get_cookies') {
      const cookies = await page.context().cookies(page.url());
      return {
        action,
        count: cookies.length,
        cookies: cookies.slice(0, 40).map((c) => ({
          name: c.name,
          domain: c.domain,
          path: c.path,
          httpOnly: c.httpOnly,
          secure: c.secure,
          expires: c.expires
        }))
      };
    }

    if (action === 'get_storage') {
      const storage = await page.evaluate(() => {
        const items = {};
        for (let i = 0; i < Math.min(50, localStorage.length); i++) {
          const k = localStorage.key(i);
          if (k) items[k] = String(localStorage.getItem(k) || '').slice(0, 300);
        }
        return items;
      });
      return { action, localStorage: storage };
    }

    if (action === 'set_dialog_mode') {
      const diag = ensurePageDiagnostics(page);
      const nextMode = String(step.value || step.text || 'accept').toLowerCase() === 'accept' ? 'accept' : 'dismiss';
      if (diag) {
        diag.dialogMode = nextMode;
        diag.dialogPromptText = typeof step.text === 'string' && step.value ? step.text : '';
      }
      return { action, dialogMode: nextMode };
    }

    if (action === 'eval') {
      const script = String(step.script || '').trim();
      if (!script) throw new Error('"eval" requires "script".');
      const scope = resolveExecutionTarget(page, step.frameSelector);
      const evalHost = typeof scope.evaluate === 'function' ? scope : page;
      const result = await evalHost.evaluate((code) => {
        // eslint-disable-next-line no-new-func
        return new Function(code)();
      }, script);
      return { action, result };
    }

    throw new Error(`Unsupported browser action "${action}".`);
  }

  app.get('/api/external/v1/browser/tabs', requireExternalAuth, async (req, res) => {
    try {
      const targetWs = req.externalAuth.workspaceId;
      const openIfClosed = req.query.open === 'true';
      const isActive = (engine.currentWorkspaceId || getActiveWorkspaceId()) === targetWs;
      if ((!engine.context || !isActive) && !openIfClosed) {
        return res.json({ ok: true, workspaceId: targetWs, browserOpen: false, tabs: [] });
      }
      const switched = await ensureActiveWorkspaceForAction(targetWs);
      if (!switched.ok) {
        return res.status(switched.status).json({ error: switched.error });
      }
      await engine.ensureBrowser();
      const pages = (engine.context?.pages?.() || []).filter((p) => !p.isClosed());
      const tabs = await Promise.all(
        pages.map(async (p, idx) => ({
          index: idx,
          url: p.url(),
          title: await p.title().catch(() => ''),
          isActive: p === engine.page
        }))
      );
      return res.json({ ok: true, workspaceId: targetWs, browserOpen: true, tabs });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/external/v1/browser/check', requireExternalAuth, async (req, res) => {
    try {
      const targetWs = req.externalAuth.workspaceId;
      const switched = await ensureActiveWorkspaceForAction(targetWs);
      if (!switched.ok) {
        return res.status(switched.status).json({ error: switched.error });
      }
      await engine.ensureBrowser({ navigateToHome: true });
      await engine.refreshBrowserStatus();
      if (req.body?.checkSocial) {
        if (engine.isBusyOperation?.()) {
          return res.status(409).json({ error: 'Another automation operation is running; cannot check social logins right now.' });
        }
        await engine.checkSocialLogins(req.body.socialTarget || 'both');
      }
      const snap = engine.getSnapshot();
      const pageUrl = engine.page && !engine.page.isClosed() ? engine.page.url() : '';
      return res.json({
        ok: true,
        workspaceId: targetWs,
        browserOpen: Boolean(snap?.runtime?.browserOpen),
        loggedIn: Boolean(snap?.runtime?.loggedIn),
        socialAuth: snap?.runtime?.socialAuth || null,
        url: pageUrl
      });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/external/v1/browser/close', requireExternalAuth, async (req, res) => {
    try {
      const targetWs = req.externalAuth.workspaceId;
      const isActive = (engine.currentWorkspaceId || getActiveWorkspaceId()) === targetWs;
      if (isActive) {
        if (engine.isBusyOperation?.()) {
          try { engine.stopCampaign?.(); } catch {}
          try { engine.stopAutoComments?.(); } catch {}
          try { engine.stopMarketplacePublish?.(); } catch {}
        }
        await engine.closeBrowser();
      }
      return res.json({ ok: true, workspaceId: targetWs, browserOpen: false });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/external/v1/browser/unlock', requireExternalAuth, async (req, res) => {
    try {
      const targetWs = req.externalAuth.workspaceId;
      const isActive = (engine.currentWorkspaceId || getActiveWorkspaceId()) === targetWs;
      if (!isActive && engine.isBusyOperation?.()) {
        return res.status(409).json({
          error: `Cannot unlock workspace "${targetWs}" while another automation is running.`
        });
      }
      const switched = await ensureActiveWorkspaceForAction(targetWs);
      if (!switched.ok) {
        return res.status(switched.status).json({ error: switched.error });
      }
      const unlock = await engine.unlockBrowserProfile({ forceAll: false });
      return res.json({ ok: true, workspaceId: targetWs, browserOpen: false, unlocked: true, unlock });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  app.get('/api/external/v1/browser/diagnostics', requireExternalAuth, async (req, res) => {
    try {
      const targetWs = req.externalAuth.workspaceId;
      const { page, tabIndex, totalTabs } = await resolveBrowserPage(targetWs, req.query.tabIndex);
      const diag = ensurePageDiagnostics(page);
      const frames = (page.frames?.() || [])
        .filter((f) => f !== page.mainFrame())
        .slice(0, 15)
        .map((f) => ({ name: f.name() || undefined, url: f.url() }));
      return res.json({
        ok: true,
        workspaceId: targetWs,
        tabIndex,
        totalTabs,
        url: page.url(),
        title: await page.title().catch(() => ''),
        frames,
        diagnostics: diag
      });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/external/v1/browser/tab', requireExternalAuth, async (req, res) => {
    try {
      const targetWs = req.externalAuth.workspaceId;
      const switched = await ensureActiveWorkspaceForAction(targetWs);
      if (!switched.ok) {
        return res.status(switched.status).json({ error: switched.error });
      }
      const { action = 'select', tabIndex, url, matchUrl, matchTitle } = req.body || {};
      await engine.ensureBrowser();
      let pages = (engine.context?.pages?.() || []).filter((p) => !p.isClosed());
      for (const p of pages) ensurePageDiagnostics(p);

      if (action === 'new') {
        const newPage = await engine.context.newPage();
        ensurePageDiagnostics(newPage);
        if (url) {
          await newPage.goto(String(url), { waitUntil: 'domcontentloaded', timeout: 30000 });
        }
        await newPage.bringToFront().catch(() => {});
        engine.page = newPage;
        pages = (engine.context?.pages?.() || []).filter((p) => !p.isClosed());
        return res.json({
          ok: true,
          workspaceId: targetWs,
          action: 'new',
          tabIndex: pages.indexOf(newPage),
          url: newPage.url(),
          title: await newPage.title().catch(() => '')
        });
      }

      let idx = tabIndex !== undefined && tabIndex !== null && tabIndex !== '' ? Number(tabIndex) : -1;
      if (idx < 0 && matchUrl) {
        idx = pages.findIndex((p) => p.url().toLowerCase().includes(String(matchUrl).toLowerCase()));
      }
      if (idx < 0 && matchTitle) {
        for (let i = 0; i < pages.length; i++) {
          const t = await pages[i].title().catch(() => '');
          if (t.toLowerCase().includes(String(matchTitle).toLowerCase())) {
            idx = i;
            break;
          }
        }
      }
      if (idx < 0 && ['reload', 'back', 'forward', 'duplicate', 'close_others'].includes(action)) {
        idx = Math.max(0, pages.indexOf(engine.page));
      }

      if (!Number.isInteger(idx) || idx < 0 || idx >= pages.length) {
        return res.status(400).json({ error: `Invalid tabIndex (${tabIndex}). Open tabs: ${pages.length}` });
      }

      const targetPage = pages[idx];

      if (action === 'close') {
        await targetPage.close().catch(() => {});
        const remaining = (engine.context?.pages?.() || []).filter((p) => !p.isClosed());
        engine.page = remaining[0] || null;
        return res.json({ ok: true, workspaceId: targetWs, action: 'close', remainingTabs: remaining.length });
      }

      if (action === 'close_others') {
        for (let i = 0; i < pages.length; i++) {
          if (i !== idx) await pages[i].close().catch(() => {});
        }
        await targetPage.bringToFront().catch(() => {});
        engine.page = targetPage;
        return res.json({
          ok: true,
          workspaceId: targetWs,
          action: 'close_others',
          tabIndex: 0,
          remainingTabs: 1,
          url: targetPage.url(),
          title: await targetPage.title().catch(() => '')
        });
      }

      if (action === 'duplicate') {
        const dup = await engine.context.newPage();
        ensurePageDiagnostics(dup);
        const targetUrl = targetPage.url();
        if (targetUrl && /^https?:\/\//i.test(targetUrl)) {
          await dup.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
        }
        await dup.bringToFront().catch(() => {});
        engine.page = dup;
        pages = (engine.context?.pages?.() || []).filter((p) => !p.isClosed());
        return res.json({
          ok: true,
          workspaceId: targetWs,
          action: 'duplicate',
          tabIndex: pages.indexOf(dup),
          url: dup.url(),
          title: await dup.title().catch(() => '')
        });
      }

      if (action === 'reload') {
        await targetPage.bringToFront().catch(() => {});
        await targetPage.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
        engine.page = targetPage;
        return res.json({
          ok: true,
          workspaceId: targetWs,
          action: 'reload',
          tabIndex: idx,
          url: targetPage.url(),
          title: await targetPage.title().catch(() => '')
        });
      }

      if (action === 'back' || action === 'forward') {
        await targetPage.bringToFront().catch(() => {});
        if (action === 'back') await targetPage.goBack({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null);
        else await targetPage.goForward({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null);
        engine.page = targetPage;
        return res.json({
          ok: true,
          workspaceId: targetWs,
          action,
          tabIndex: idx,
          url: targetPage.url(),
          title: await targetPage.title().catch(() => '')
        });
      }

      await targetPage.bringToFront().catch(() => {});
      engine.page = targetPage;
      return res.json({
        ok: true,
        workspaceId: targetWs,
        action: 'select',
        tabIndex: idx,
        url: targetPage.url(),
        title: await targetPage.title().catch(() => '')
      });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/external/v1/browser/navigate', requireExternalAuth, async (req, res) => {
    try {
      const { url, newTab = false, tabIndex = null, waitUntil = 'domcontentloaded', timeout = 30000 } = req.body || {};
      const targetUrl = String(url || '').trim();
      if (!/^https?:\/\//i.test(targetUrl)) {
        return res.status(400).json({ error: 'Valid http(s) "url" is required.' });
      }

      const targetWs = req.externalAuth.workspaceId;
      const switched = await ensureActiveWorkspaceForAction(targetWs);
      if (!switched.ok) {
        return res.status(switched.status).json({ error: switched.error });
      }
      await engine.ensureBrowser();
      let page;
      if (newTab) {
        page = await engine.context.newPage();
        engine.page = page;
      } else {
        ({ page } = await resolveBrowserPage(targetWs, tabIndex));
      }

      await page.goto(targetUrl, {
        waitUntil: ['load', 'domcontentloaded', 'networkidle'].includes(waitUntil) ? waitUntil : 'domcontentloaded',
        timeout: Math.min(60000, Math.max(5000, Number(timeout) || 30000))
      });
      await page.bringToFront().catch(() => {});

      const pages = (engine.context?.pages?.() || []).filter((p) => !p.isClosed());
      appendAuditLog({
        label: req.externalAuth.label,
        workspaceId: req.externalAuth.workspaceId,
        endpoint: 'POST /browser/navigate',
        status: 'ok',
        detail: targetUrl
      });

      return res.json({
        ok: true,
        workspaceId: targetWs,
        tabIndex: Math.max(0, pages.indexOf(page)),
        url: page.url(),
        title: await page.title().catch(() => '')
      });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  const handleBrowserInspect = async (req, res) => {
    try {
      const targetWs = req.externalAuth.workspaceId;
      const params = req.method === 'GET' ? req.query : req.body || {};
      const { page, tabIndex, totalTabs } = await resolveBrowserPage(targetWs, params.tabIndex);
      const includeScreenshot = params.includeScreenshot === true || params.includeScreenshot === 'true';
      const fullPage = params.fullPage === true || params.fullPage === 'true';
      const scanFullPage = params.scanFullPage === true || params.scanFullPage === 'true';
      const query = String(params.query || '');
      const maxElements = Math.min(400, Math.max(10, Number(params.maxElements) || 220));
      const maxTextLength = Math.min(24000, Math.max(500, Number(params.maxTextLength) || 8000));

      const data = await collectPageInspection(page, {
        maxElements,
        maxTextLength,
        includeScreenshot,
        fullPage,
        query,
        scanFullPage
      });
      return res.json({ ok: true, workspaceId: targetWs, tabIndex, totalTabs, ...data });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  };
  app.get('/api/external/v1/browser/inspect', requireExternalAuth, handleBrowserInspect);
  app.post('/api/external/v1/browser/inspect', requireExternalAuth, handleBrowserInspect);

  const handleBrowserScreenshot = async (req, res) => {
    try {
      const targetWs = req.externalAuth.workspaceId;
      const params = req.method === 'GET' ? req.query : req.body || {};
      const { page, tabIndex } = await resolveBrowserPage(targetWs, params.tabIndex);
      const fullPage = params.fullPage === true || params.fullPage === 'true';
      const imgType = params.type === 'png' ? 'png' : 'jpeg';
      const quality = imgType === 'jpeg' ? Math.min(100, Math.max(20, Number(params.quality) || 80)) : undefined;

      const buf = await page.screenshot({
        type: imgType,
        ...(quality !== undefined ? { quality } : {}),
        fullPage
      });

      if (params.format === 'raw') {
        res.setHeader('Content-Type', `image/${imgType}`);
        return res.send(buf);
      }

      const base64 = buf.toString('base64');
      return res.json({
        ok: true,
        workspaceId: targetWs,
        tabIndex,
        url: page.url(),
        title: await page.title().catch(() => ''),
        mimeType: `image/${imgType}`,
        size: buf.length,
        base64,
        dataUrl: `data:image/${imgType};base64,${base64}`
      });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  };
  app.get('/api/external/v1/browser/screenshot', requireExternalAuth, handleBrowserScreenshot);
  app.post('/api/external/v1/browser/screenshot', requireExternalAuth, handleBrowserScreenshot);

  app.post('/api/external/v1/browser/act', requireExternalAuth, async (req, res) => {
    try {
      const targetWs = req.externalAuth.workspaceId;
      const body = req.body || {};
      const { page, tabIndex } = await resolveBrowserPage(targetWs, body.tabIndex);
      const steps = Array.isArray(body.actions) ? body.actions : [body];
      const results = [];

      for (const step of steps) {
        const result = await performBrowserAction(page, step, targetWs);
        results.push(result);
        if (step.waitAfterMs) {
          await page.waitForTimeout(Math.min(10000, Math.max(0, Number(step.waitAfterMs))));
        }
      }

      const response = {
        ok: true,
        workspaceId: targetWs,
        tabIndex,
        url: page.url(),
        title: await page.title().catch(() => ''),
        results
      };

      if (body.returnInspect || body.returnScreenshot) {
        const inspected = await collectPageInspection(page, {
          includeScreenshot: Boolean(body.returnScreenshot),
          maxElements: Number(body.maxElements) || 220,
          maxTextLength: Number(body.maxTextLength) || 8000,
          query: String(body.query || ''),
          scanFullPage: Boolean(body.scanFullPage)
        });
        if (body.returnInspect) response.inspect = inspected;
        else if (inspected.screenshot) response.screenshot = inspected.screenshot;
      }

      appendAuditLog({
        label: req.externalAuth.label,
        workspaceId: req.externalAuth.workspaceId,
        endpoint: 'POST /browser/act',
        status: 'ok',
        detail: results.map((r) => r.action).join(', ')
      });

      return res.json(response);
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  // =========================================================================
  // 6) Full Unrestricted FBLIVE State, Media Attach & Internal API Gateway
  // =========================================================================

  app.get('/api/external/v1/state', requireExternalAuth, async (req, res) => {
    try {
      const targetWs = req.externalAuth.workspaceId;
      const isCurrentlyActive = (engine.currentWorkspaceId || getActiveWorkspaceId()) === targetWs;
      const wsState = loadState(targetWs);
      const snap = isCurrentlyActive ? engine.getSnapshot() : null;
      const targets = Array.isArray(wsState?.targets) ? wsState.targets : [];
      const includeTargets = req.query?.includeTargets === 'true';

      const categoriesSummary = {};
      for (const t of targets) {
        const cat = String(t.category || 'عام').trim() || 'عام';
        if (!categoriesSummary[cat]) categoriesSummary[cat] = { total: 0, selected: 0 };
        categoriesSummary[cat].total += 1;
        if (t.selected) categoriesSummary[cat].selected += 1;
      }

      const localPort = req.socket?.localPort || Number(process.env.PORT) || 3737;
      const whatsappState = await fetch(`http://127.0.0.1:${localPort}/api/whatsapp/state`, {
        signal: AbortSignal.timeout(4000)
      })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);

      const allWorkspaces = loadWorkspacesIndex().workspaces || [];
      return res.json({
        ok: true,
        workspaceId: targetWs,
        isActiveWorkspace: isCurrentlyActive,
        isBusy: isCurrentlyActive ? Boolean(engine.isBusyOperation?.()) : false,
        workspaces: req.externalAuth.strictWorkspaceLock
          ? allWorkspaces.filter((w) => w.id === targetWs)
          : allWorkspaces,
        runtime: snap?.runtime || null,
        campaign: {
          message: wsState?.message || '',
          link: wsState?.link || '',
          mode: wsState?.mode || 'auto_post',
          delaySeconds: wsState?.delaySeconds ?? 45,
          maxGroupsPerRun: wsState?.maxGroupsPerRun ?? 0,
          firstCommentEnabled: Boolean(wsState?.firstCommentEnabled),
          firstCommentText: wsState?.firstCommentText || '',
          spintaxEnabled: Boolean(wsState?.spintaxEnabled),
          humanWarmupEnabled: Boolean(wsState?.humanWarmupEnabled),
          media: wsState?.media || [],
          categories: wsState?.categories || [],
          categoriesSummary,
          targetsTotal: targets.length,
          targetsSelected: targets.filter((t) => t.selected).length,
          ...(includeTargets ? { targets } : {}),
          analyticsPosts: (wsState?.analyticsPosts || []).slice(0, 15)
        },
        friends: {
          settings: wsState?.friends?.settings || {},
          historyCount: (wsState?.friends?.history || []).length,
          recentHistory: (wsState?.friends?.history || []).slice(0, 10)
        },
        comments: {
          settings: wsState?.comments?.settings || {},
          historyCount: (wsState?.comments?.history || []).length,
          recentHistory: (wsState?.comments?.history || []).slice(0, 10)
        },
        social: {
          settings: wsState?.social?.settings || {},
          media: wsState?.social?.media || [],
          historyCount: (wsState?.social?.history || []).length,
          recentHistory: (wsState?.social?.history || []).slice(0, 10)
        },
        marketplace: {
          settings: wsState?.marketplace?.settings || {},
          listing: wsState?.marketplace?.listing || {},
          media: wsState?.marketplace?.media || [],
          recentHistory: (wsState?.marketplace?.history || []).slice(0, 10),
          wilayasCount: ALGERIAN_WILAYAS.length
        },
        schedule: {
          queue: typeof getScheduledPosts === 'function' ? getScheduledPosts(targetWs) : wsState?.social?.scheduleQueue || [],
          scheduleEnabled: wsState?.social?.settings?.scheduleEnabled !== false
        },
        flow: snap?.flow || wsState?.flow || null,
        whatsapp: whatsappState
      });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/external/v1/media/attach', requireExternalAuth, async (req, res) => {
    try {
      const targetWs = req.externalAuth.workspaceId;
      const target = String(req.body?.target || 'campaign').trim().toLowerCase();
      const append = req.body?.append !== false;
      const clear = Boolean(req.body?.clear);
      const mediaUrls = Array.isArray(req.body?.mediaUrls) ? req.body.mediaUrls : [];
      const mediaBase64 = Array.isArray(req.body?.mediaBase64) ? req.body.mediaBase64 : [];

      if (target === 'whatsapp') {
        const localPort = req.socket?.localPort || Number(process.env.PORT) || 3737;
        const form = new FormData();
        let attached = 0;
        for (const rawUrl of mediaUrls) {
          const u = String(rawUrl || '').trim();
          if (!/^https?:\/\//i.test(u)) continue;
          const r = await fetch(u, { signal: AbortSignal.timeout(20000) });
          if (!r.ok) continue;
          const ct = r.headers.get('content-type') || 'image/jpeg';
          const ext = ct.includes('video') || ct.includes('mp4') ? '.mp4' : ct.includes('png') ? '.png' : '.jpg';
          const buf = Buffer.from(await r.arrayBuffer());
          form.append('files', new Blob([buf], { type: ct }), `wa-${Date.now()}-${attached}${ext}`);
          attached += 1;
        }
        for (const item of mediaBase64) {
          const b64 = String(item?.data || item?.base64 || '').replace(/^data:[^;]+;base64,/, '');
          if (!b64) continue;
          const ct = String(item?.mimeType || 'image/jpeg');
          const name = String(item?.filename || `wa-${Date.now()}-${attached}.jpg`);
          form.append('files', new Blob([Buffer.from(b64, 'base64')], { type: ct }), name);
          attached += 1;
        }
        if (attached === 0) {
          return res.status(400).json({ error: 'No valid mediaUrls or mediaBase64 provided for WhatsApp.' });
        }
        const upRes = await fetch(`http://127.0.0.1:${localPort}/api/whatsapp/media`, {
          method: 'POST',
          body: form
        });
        const upJson = await upRes.json().catch(() => ({}));
        return res.status(upRes.status).json({ ok: upRes.ok, workspaceId: targetWs, target, attached, whatsapp: upJson });
      }

      const uploaded = await saveExternalMediaItems({
        workspaceId: targetWs,
        mediaUrls,
        mediaBase64
      });
      if (!clear && uploaded.length === 0) {
        return res.status(400).json({ error: 'No valid mediaUrls or mediaBase64 downloaded.' });
      }

      const state = loadState(targetWs);
      if (target === 'social') {
        state.social = state.social || { settings: {}, media: [], history: [] };
        state.social.media = clear ? uploaded : append ? [...(state.social.media || []), ...uploaded] : uploaded;
      } else if (target === 'marketplace') {
        state.marketplace = state.marketplace || defaultMarketplaceState();
        state.marketplace.media = clear
          ? uploaded
          : append
            ? [...(state.marketplace.media || []), ...uploaded]
            : uploaded;
      } else {
        const nextMedia = clear ? uploaded : append ? [...(state.media || []), ...uploaded] : uploaded;
        state.media = nextMedia;
        state.post = { ...(state.post || {}), media: nextMedia };
      }

      saveState(state, targetWs);
      if ((engine.currentWorkspaceId || getActiveWorkspaceId()) === targetWs) {
        engine.emit?.();
      }
      return res.json({
        ok: true,
        workspaceId: targetWs,
        target,
        attached: uploaded.length,
        items: uploaded.map((u) => ({ id: u.id, filename: u.filename, mimeType: u.mimeType, url: u.url }))
      });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/external/v1/fblive/call', requireExternalAuth, async (req, res) => {
    try {
      const targetWs = req.externalAuth.workspaceId;
      const method = String(req.body?.method || 'GET').trim().toUpperCase();
      if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
        return res.status(400).json({ error: `Unsupported HTTP method "${method}".` });
      }
      const rawEndpoint = String(req.body?.endpoint || '').trim();
      if (!rawEndpoint.startsWith('/api/') || rawEndpoint.startsWith('/api/external/v1/fblive/call')) {
        return res.status(400).json({ error: 'Endpoint must start with /api/ and cannot self-recurse.' });
      }
      if (req.externalAuth.strictWorkspaceLock) {
        const isWorkspaceMutation =
          /^\/api\/workspaces(\/switch|\/create|$)/i.test(rawEndpoint) && method !== 'GET';
        const otherWorkspaceRoute = /^\/api\/workspaces\/([^/?]+)/i.exec(rawEndpoint);
        if (isWorkspaceMutation || (otherWorkspaceRoute && decodeURIComponent(otherWorkspaceRoute[1]) !== targetWs)) {
          return res.status(403).json({
            error: `Workspace lock violation: endpoint "${rawEndpoint}" is blocked because this agent is strictly bound to project "${targetWs}".`
          });
        }
      }

      const isStatelessOrDeviceRoute =
        /^\/api\/(workspaces$|marketplace\/wilayas|android\/|ios\/|whatsapp\/state|system\/)/i.test(rawEndpoint);
      const shouldSwitchWorkspace =
        req.body?.switchWorkspace !== undefined ? Boolean(req.body.switchWorkspace) : !isStatelessOrDeviceRoute;

      if (shouldSwitchWorkspace) {
        const switched = await ensureActiveWorkspaceForAction(targetWs);
        if (!switched.ok) {
          return res.status(switched.status).json({ error: switched.error });
        }
      }

      const localPort = req.socket?.localPort || Number(process.env.PORT) || 3737;
      const urlObj = new URL(`http://127.0.0.1:${localPort}${rawEndpoint}`);
      const query = req.body?.query;
      if (query && typeof query === 'object') {
        for (const [k, v] of Object.entries(query)) {
          if (v !== undefined && v !== null) urlObj.searchParams.set(k, String(v));
        }
      }

      const isAsyncTrigger =
        method === 'POST' &&
        /\/api\/(marketplace\/publish|friends\/start|campaign\/start|targets\/auto-discover-join|targets\/sync-members|flow\/montage\/run-agent|whatsapp\/send|android\/snapchat\/cleanup\/start|android\/recorder\/replay\/start)/i.test(
          rawEndpoint
        );

      const jobId = String(req.body?.jobId || crypto.randomUUID());
      const startedAt = new Date(Date.now() - 1000).toISOString();
      const completionWebhook = req.body?.completionWebhook;

      const forwardBody =
        method === 'GET' || method === 'DELETE'
          ? undefined
          : req.body?.body !== undefined
            ? JSON.stringify(req.body.body)
            : undefined;

      const innerRes = await fetch(urlObj.toString(), {
        method,
        signal: AbortSignal.timeout(Number(req.body?.timeoutMs) || 45000),
        headers: {
          ...(forwardBody !== undefined ? { 'Content-Type': 'application/json' } : {})
        },
        ...(forwardBody !== undefined ? { body: forwardBody } : {})
      });

      const contentType = innerRes.headers.get('content-type') || '';

      if (isAsyncTrigger && innerRes.ok && completionWebhook?.url) {
        const watchJobPromise = (async () => {
          await new Promise((r) => setTimeout(r, 1500));
          const maxWait = 25 * 60 * 1000;
          const deadline = Date.now() + maxWait;
          while (Date.now() < deadline) {
            if (!engine.isBusyOperation?.()) break;
            await new Promise((r) => setTimeout(r, 3000));
          }
        })();
        runWithCompletionCallback({
          jobId,
          targetWs,
          jobType: String(req.body?.jobType || rawEndpoint.split('/')[2] || 'fblive'),
          startedAt,
          completionWebhook,
          promise: watchJobPromise
        });
      }

      appendAuditLog({
        label: req.externalAuth.label,
        workspaceId: targetWs,
        endpoint: `FBLIVE ${method} ${rawEndpoint}`,
        status: innerRes.ok ? 'ok' : `http_${innerRes.status}`
      });

      if (contentType.startsWith('image/')) {
        const buf = Buffer.from(await innerRes.arrayBuffer());
        return res.status(innerRes.status).json({
          ok: innerRes.ok,
          status: innerRes.status,
          workspaceId: targetWs,
          endpoint: rawEndpoint,
          isImage: true,
          mimeType: contentType.split(';')[0],
          size: buf.length,
          base64: buf.toString('base64')
        });
      }

      if (contentType.includes('application/json')) {
        const json = await innerRes.json().catch(() => ({}));
        return res.status(innerRes.status).json({
          ok: innerRes.ok,
          status: innerRes.status,
          workspaceId: targetWs,
          endpoint: rawEndpoint,
          ...(isAsyncTrigger ? { jobId } : {}),
          result: json
        });
      }

      const text = await innerRes.text().catch(() => '');
      return res.status(innerRes.status).json({
        ok: innerRes.ok,
        status: innerRes.status,
        workspaceId: targetWs,
        endpoint: rawEndpoint,
        contentType,
        text: text.slice(0, 20000)
      });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  });
}
