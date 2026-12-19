import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  getAndroidStatus,
  getCurrentFocusFast,
  resolveActiveSerial,
  sendAndroidActionSequence,
  sendAndroidKey,
  sendAndroidSwipe,
  sendAndroidTap
} from './androidManager.mjs';
import {
  acceptIosAlert,
  fetchRawIosSourceNodes,
  getIosActiveAppFast,
  getIosStatus,
  launchIosSnapchat,
  recoverIosWdaSession,
  resolveActiveIosUdid,
  sendIosActionSequence,
  sendIosKey,
  sendIosSwipe,
  sendIosTap
} from './iosManager.mjs';
import { getActiveWorkspaceId, getWorkspaceDir } from './store.mjs';

const execFileAsync = promisify(execFile);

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

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function parseBounds(boundsStr) {
  if (typeof boundsStr !== 'string') return null;
  const m = boundsStr.match(/\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/);
  if (!m) return null;
  const x1 = Number(m[1]);
  const y1 = Number(m[2]);
  const x2 = Number(m[3]);
  const y2 = Number(m[4]);
  return {
    x1,
    y1,
    x2,
    y2,
    w: Math.max(0, x2 - x1),
    h: Math.max(0, y2 - y1),
    cx: Math.round((x1 + x2) / 2),
    cy: Math.round((y1 + y2) / 2)
  };
}

export function flattenApplicationNodes(layoutJson) {
  const out = [];
  const windows = Array.isArray(layoutJson) ? layoutJson : [];

  function walk(nodes, depth, windowTitle) {
    if (!Array.isArray(nodes)) return;
    for (const node of nodes) {
      if (!node || typeof node !== 'object') continue;
      const rect = parseBounds(node.bounds);
      const item = {
        className: String(node.class || ''),
        resourceId: String(node['resource-id'] || ''),
        text: typeof node.text === 'string' ? node.text.trim() : '',
        contentDesc: typeof node['content-desc'] === 'string' ? node['content-desc'].trim() : '',
        interactions: Array.isArray(node.interactions) ? node.interactions : [],
        rect,
        depth,
        windowTitle: windowTitle || '',
        raw: node
      };
      out.push(item);
      if (Array.isArray(node.children)) {
        walk(node.children, depth + 1, windowTitle);
      }
    }
  }

  for (const win of windows) {
    if (!win || win.type === 'SYSTEM') continue;
    walk(win.content, 0, win['window-title'] || '');
  }
  return out;
}

const IGNORED_TEXT_RE =
  /^(avatar_container|snap|chat|call|video|audio|add|added|accept|ignore|dismiss|share|more|more options|view more|see more|show more|close|cancel|yes|no|search|recently added|quick add|added me|my friends|find friends|camera|stories|spotlight|map|\d+)$/i;

function isLikelyResourceNumber(str) {
  return /^\d{6,}$/.test(str);
}

function collectRowTexts(node, acc = []) {
  if (!node || typeof node !== 'object') return acc;
  for (const field of [node.text, node['content-desc']]) {
    if (typeof field === 'string') {
      const t = field.trim();
      if (t && !IGNORED_TEXT_RE.test(t) && !isLikelyResourceNumber(t)) {
        acc.push(t);
      }
    }
  }
  if (Array.isArray(node.children)) {
    for (const ch of node.children) {
      collectRowTexts(ch, acc);
    }
  }
  return acc;
}

function findAvatarTapPointInRow(rowNode, rowRect, screenW) {
  let best = null;
  function walk(node) {
    if (!node || typeof node !== 'object') return;
    const rect = parseBounds(node.bounds);
    const rid = String(node['resource-id'] || '');
    const desc = String(node['content-desc'] || '');
    const text = String(node.text || '');
    if (
      rect &&
      rect.w >= 36 &&
      rect.w <= 220 &&
      rect.h >= 36 &&
      rect.h <= 220 &&
      rect.cx <= screenW * 0.28 &&
      rect.y1 >= rowRect.y1 - 8 &&
      rect.y2 <= rowRect.y2 + 8
    ) {
      const score =
        (/avatar|bitmoji|profile|story/i.test(`${rid} ${desc} ${text}`) ? 10 : 0) +
        (node.interactions?.includes?.('CLICKABLE') ? 4 : 0) +
        (/ImageView|FrameLayout|View$/i.test(String(node.class || '')) ? 2 : 0);
      if (!best || score > best.score) {
        best = { score, x: rect.cx, y: rect.cy };
      }
    }
    if (Array.isArray(node.children)) {
      for (const ch of node.children) walk(ch);
    }
  }
  walk(rowNode);
  if (best) return { x: best.x, y: best.y };
  return { x: Math.round(screenW * 0.1), y: rowRect.cy };
}

export function findRecentlyAddedCandidates(layoutJson, screenW = 1080, screenH = 2400, visitedKeys = new Set()) {
  const flat = flattenApplicationNodes(layoutJson);

  let minY = Math.round(screenH * 0.11);
  let maxY = Math.round(screenH * 0.88);

  const recentlyHeader = flat.find(
    (n) => n.rect && /recently\s*added/i.test(`${n.text} ${n.contentDesc}`)
  );
  if (recentlyHeader?.rect) {
    minY = Math.max(minY, recentlyHeader.rect.y2 + 4);
  }

  const nextSectionHeader = flat.find(
    (n) =>
      n.rect &&
      n.rect.y1 > minY + 40 &&
      /^(quick\s*add|find\s*friends|added\s*me|my\s*friends|contacts|all\s*friends)$/i.test(
        (n.text || n.contentDesc).trim()
      )
  );
  if (nextSectionHeader?.rect) {
    maxY = Math.min(maxY, nextSectionHeader.rect.y1 - 4);
  }

  // Collect candidate row containers first so emoji-only ("??") rows can be keyed by neighbors
  const rawRows = [];
  const seenCenters = [];

  for (const n of flat) {
    if (!n.rect) continue;
    if (n.rect.y1 < minY || n.rect.y2 > maxY) continue;
    if (n.rect.w < screenW * 0.65) continue;
    if (n.rect.h < 75 || n.rect.h > 300) continue;

    // Prefer deeper containers or ones directly wrapping a friend row
    const texts = Array.from(new Set(collectRowTexts(n.raw)));
    if (texts.length === 0) continue;

    // Avoid outer list wrappers containing many rows
    const childRowLike = (n.raw.children || []).filter((ch) => {
      const r = parseBounds(ch?.bounds);
      return r && r.w >= screenW * 0.65 && r.h >= 75 && r.h <= 280;
    });
    if (childRowLike.length >= 2) continue;

    const alreadyBand = seenCenters.some((cy) => Math.abs(cy - n.rect.cy) < 60);
    if (alreadyBand) continue;
    seenCenters.push(n.rect.cy);

    const displayName = texts[0] || '';
    const subtext = texts[1] || '';
    const tapPoint = findAvatarTapPointInRow(n.raw, n.rect, screenW);
    rawRows.push({
      displayName,
      subtext,
      tapX: tapPoint.x,
      tapY: tapPoint.y,
      y: n.rect.cy
    });
  }

  rawRows.sort((a, b) => a.y - b.y);

  const rows = [];
  for (let i = 0; i < rawRows.length; i++) {
    const r = rawRows[i];
    const isOpaque = /^[?.\s_-]+$/.test(r.displayName) && !r.subtext;
    const prevName = i > 0 ? rawRows[i - 1].displayName : 'TOP';
    const nextName = i < rawRows.length - 1 ? rawRows[i + 1].displayName : 'END';
    const key = isOpaque
      ? `emoji:${prevName}>${r.displayName}<${nextName}`.toLowerCase()
      : `${r.displayName}|${r.subtext}`.toLowerCase().trim();
    if (!key || visitedKeys.has(key)) continue;
    rows.push({ ...r, key });
  }

  return {
    candidates: rows,
    hasRecentlyHeader: Boolean(recentlyHeader),
    reachedNextSection: Boolean(nextSectionHeader)
  };
}

export function inspectProfilePage(layoutJson, screenW = 1080, screenH = 2400) {
  const flat = flattenApplicationNodes(layoutJson);

  // 1. Detect "SNAP" button (real Snapchat uses snap-button / AddFriendButton.onRenderUpsells.Snap or text "SNAP")
  const snapNode = flat.find((n) => {
    const label = (n.text || n.contentDesc || '').trim();
    const isSnapId = n.resourceId === 'snap-button' || /onRenderUpsells\.Snap/i.test(n.contentDesc);
    const isSnapText = /^snap$/i.test(label) && n.rect && n.rect.cy > screenH * 0.2;
    return isSnapId || isSnapText;
  });

  // 2. Detect top-right 3-dots menu button (upp-menu-button in Unified Profile Page, or top-right icon)
  const threeDotsById = flat.find((n) => n.resourceId === 'upp-menu-button' && n.rect);
  const closeProfileBtn = flat.find((n) => n.resourceId === 'upp-close-button' && n.rect);
  const topRightInteractive = flat
    .filter(
      (n) =>
        n.rect &&
        n.rect.cy >= screenH * 0.03 &&
        n.rect.cy <= screenH * 0.16 &&
        n.rect.cx >= screenW * 0.7 &&
        n.rect.w <= 220 &&
        n.rect.h <= 220 &&
        (n.interactions.includes('CLICKABLE') || n.interactions.includes('FOCUSABLE'))
    )
    .sort((a, b) => {
      const aScore = /more|menu|options|overflow|dots/i.test(`${a.contentDesc} ${a.resourceId}`) ? 1000 : 0;
      const bScore = /more|menu|options|overflow|dots/i.test(`${b.contentDesc} ${b.resourceId}`) ? 1000 : 0;
      if (aScore !== bScore) return bScore - aScore;
      return b.rect.cx - a.rect.cx;
    });

  const threeDotsNode = threeDotsById || topRightInteractive[0] || null;

  // 3. Extract Display Name and Username/Handle
  let name = '';
  let username = '';

  const byNameId = flat.find(
    (n) =>
      n.text &&
      (n.resourceId === 'upp-display-name' ||
        /display_name|profile_name|header_title|friend_name/i.test(n.resourceId))
  );
  const byUserId = flat.find(
    (n) =>
      n.text &&
      (n.resourceId === 'upp-username' || /username|subtext|handle|user_id/i.test(n.resourceId))
  );

  if (byNameId) name = byNameId.text;
  if (byUserId) username = byUserId.text;

  if (!name || !username) {
    const profileTexts = flat
      .filter((n) => {
        if (!n.text || !n.rect) return false;
        if (n.rect.cy < screenH * 0.12 || n.rect.cy > screenH * 0.62) return false;
        if (IGNORED_TEXT_RE.test(n.text)) return false;
        if (isLikelyResourceNumber(n.text)) return false;
        if (/^[\d,.\s]+$/.test(n.text)) return false; // pure snapscore numbers
        if (/^(snap|chat|call|video|audio|share|added|add friend|new friend)$/i.test(n.text)) return false;
        return true;
      })
      .sort((a, b) => a.rect.cy - b.rect.cy);

    if (!name && profileTexts[0]) {
      name = profileTexts[0].text;
    }
    if (!username) {
      const handleCandidate = profileTexts.find(
        (n, idx) =>
          (idx > 0 || n.text !== name) &&
          /^@?[a-z0-9._-]{3,32}$/i.test(n.text.replace(/\s+/g, ''))
      );
      if (handleCandidate) {
        username = handleCandidate.text;
      } else if (profileTexts[1] && profileTexts[1].text !== name) {
        username = profileTexts[1].text;
      }
    }
  }

  // Clean username if separated by bullet (e.g. "john_doe â€¢ 14,200")
  if (username.includes('â€¢')) {
    username = username.split('â€¢')[0].trim();
  }
  if (username.includes('Â·')) {
    username = username.split('Â·')[0].trim();
  }

  return {
    name: name || 'Unknown',
    username: username || '',
    hasSnapButton: Boolean(snapNode),
    snapTap: snapNode?.rect ? { x: snapNode.rect.cx, y: snapNode.rect.cy } : null,
    threeDotsTap: threeDotsNode?.rect ? { x: threeDotsNode.rect.cx, y: threeDotsNode.rect.cy } : null,
    closeProfileTap: closeProfileBtn?.rect ? { x: closeProfileBtn.rect.cx, y: closeProfileBtn.rect.cy } : null,
    isUppProfile: Boolean(threeDotsById || closeProfileBtn)
  };
}

export function findAddedMenuButton(layoutJson, screenH = 2400) {
  const flat = flattenApplicationNodes(layoutJson);
  const exactAdded = flat
    .filter((n) => {
      if (!n.rect) return false;
      const label = (n.text || n.contentDesc || '').trim();
      return /^added$/i.test(label) && n.rect.cy >= screenH * 0.3;
    })
    .sort((a, b) => (b.interactions.includes('CLICKABLE') ? 1 : 0) - (a.interactions.includes('CLICKABLE') ? 1 : 0));

  if (exactAdded[0]?.rect) {
    const hit = exactAdded[0];
    return { x: hit.rect.cx, y: hit.rect.cy, label: hit.text || hit.contentDesc, isSwitchRow: false };
  }

  // Unified Profile Page (upp) 3-dots menu uses resource-id "subscribe_with_switch" with an ON blue switch on the right
  const switchRow = flat.find((n) => n.resourceId === 'subscribe_with_switch' && n.rect && n.rect.cy >= screenH * 0.3);
  if (switchRow?.rect) {
    return {
      x: Math.round(switchRow.rect.x2 - 80),
      y: switchRow.rect.cy,
      label: 'subscribe_with_switch',
      isSwitchRow: true
    };
  }

  return null;
}

export function findConfirmYesButton(layoutJson) {
  const flat = flattenApplicationNodes(layoutJson);
  const candidates = flat
    .filter((n) => {
      if (!n.rect) return false;
      const label = (n.text || n.contentDesc || '').trim();
      return /^(yes|remove|unfollow|unsubscribe|confirm)$/i.test(label);
    })
    .sort((a, b) => {
      const aExact = /^(yes)$/i.test((a.text || a.contentDesc || '').trim()) ? 10 : 0;
      const bExact = /^(yes)$/i.test((b.text || b.contentDesc || '').trim()) ? 10 : 0;
      if (aExact !== bExact) return bExact - aExact;
      return (b.interactions.includes('CLICKABLE') ? 1 : 0) - (a.interactions.includes('CLICKABLE') ? 1 : 0);
    });

  const hit = candidates[0];
  return hit?.rect ? { x: hit.rect.cx, y: hit.rect.cy, label: hit.text || hit.contentDesc } : null;
}

export function findMenuDoneOrProfileClose(layoutJson) {
  const flat = flattenApplicationNodes(layoutJson);
  const doneBtn = flat.find((n) => n.resourceId === 'done' && n.rect);
  const closeProfileBtn = flat.find((n) => n.resourceId === 'upp-close-button' && n.rect);
  const hasRecentlyHeader = flat.some((n) => n.rect && /recently\s*added/i.test(`${n.text} ${n.contentDesc}`));
  return {
    doneTap: doneBtn?.rect ? { x: doneBtn.rect.cx, y: doneBtn.rect.cy } : null,
    closeProfileTap: closeProfileBtn?.rect ? { x: closeProfileBtn.rect.cx, y: closeProfileBtn.rect.cy } : null,
    hasRecentlyHeader
  };
}

/**
 * Builds batched adb steps for UPP removal (3-dots -> switch -> Yes -> optional return to list).
 */
export function buildUppRemovalActionSteps({
  threeDotsTap,
  addedBtn,
  yesCoords,
  closeProfileTap = null,
  doneBtn = null,
  postYesMode = null
}) {
  const steps = [
    { type: 'tap', x: threeDotsTap.x, y: threeDotsTap.y },
    { type: 'sleepMs', ms: 430 },
    { type: 'tap', x: addedBtn.x, y: addedBtn.y },
    { type: 'sleepMs', ms: 900 },
    { type: 'tap', x: yesCoords.x, y: yesCoords.y }
  ];

  if (postYesMode === 'menu' && doneBtn && closeProfileTap) {
    steps.push(
      { type: 'sleepMs', ms: 380 },
      { type: 'tap', x: doneBtn.x, y: doneBtn.y },
      { type: 'sleepMs', ms: 280 },
      { type: 'tap', x: closeProfileTap.x, y: closeProfileTap.y },
      { type: 'sleepMs', ms: 380 }
    );
  } else if (postYesMode === 'profile' && closeProfileTap) {
    steps.push(
      { type: 'sleepMs', ms: 380 },
      { type: 'tap', x: closeProfileTap.x, y: closeProfileTap.y },
      { type: 'sleepMs', ms: 380 }
    );
  } else {
    steps.push({ type: 'sleepMs', ms: 380 });
  }

  return steps;
}

/**
 * Classifies the current Android Snapchat screen from Accessibility layout JSON
 * so the automation can recognize where it is and navigate back to RECENTLY ADDED.
 */
export function classifyAndroidSnapchatScreen(layoutJson, screenW = 1080, screenH = 2400) {
  const flat = flattenApplicationNodes(layoutJson);
  const vis = flat.filter((n) => n && n.rect && n.rect.w > 0 && n.rect.h > 0);
  const labelOf = (n) => `${n.text || ''} ${n.contentDesc || ''}`.trim();

  // 1. Confirmation modal / alert (Remove Friend / Block / Report / Cancel)
  const cancelBtn = vis.find(
    (n) => n.rect.cy > screenH * 0.35 && /^(cancel|no|إلغاء|لا)$/i.test(labelOf(n))
  );
  const hasDangerConfirm = vis.some(
    (n) =>
      n.rect.cy > screenH * 0.25 &&
      /^(remove|remove friend|unfriend|yes|block|report|إزالة|حذف|نعم|حظر)$/i.test(labelOf(n))
  );
  if (cancelBtn && hasDangerConfirm) {
    return {
      screen: 'confirm_modal',
      tapTarget: { x: cancelBtn.rect.cx, y: cancelBtn.rect.cy },
      reason: 'نافذة تأكيد/إجراء مفتوحة'
    };
  }

  // 2. Friends I've recently added popup menu
  const recentMenuBtn = vis.find(
    (n) =>
      n.rect.cy > screenH * 0.2 &&
      /friends\s*(?:i['’]ve\s*)?recently\s*added|recently\s*added|recent\s*friends|المضافون\s*مؤخراً/i.test(labelOf(n))
  );
  const hasChatHeader = vis.some(
    (n) => n.rect.cy < screenH * 0.15 && /^(chat|chats|الدردشة)$/i.test(labelOf(n))
  );
  const isAddFriendsHeader =
    !hasChatHeader &&
    vis.some(
      (n) =>
        n.rect.cy < screenH * 0.16 &&
        ((/add_friends/i.test(n.resourceId) && !/button/i.test(n.resourceId)) ||
          /^(add\s*friends|find\s*friends|إضافة\s*أصدقاء)$/i.test(labelOf(n)))
    );
  const hasRecentlyHeader = vis.some(
    (n) =>
      n.rect.cy < screenH * 0.35 &&
      (/recently_added|recent_friends/i.test(n.resourceId) ||
        /^(recently\s*added|recent\s*friends|friends\s*i['’]ve\s*recently\s*added|الأصدقاء\s*المضافون\s*مؤخراً)$/i.test(
          labelOf(n)
        ))
  );

  if (hasRecentlyHeader && !isAddFriendsHeader) {
    return { screen: 'recent_friends', tapTarget: null, reason: 'قائمة Recently Added' };
  }

  if (recentMenuBtn && recentMenuBtn.rect.cy > screenH * 0.25) {
    return {
      screen: 'recent_menu_popup',
      tapTarget: { x: recentMenuBtn.rect.cx, y: recentMenuBtn.rect.cy },
      reason: 'قائمة خيارات Recently Added'
    };
  }

  // 3. UPP Manage Friendship / Done sheet
  const doneBtn = vis.find((n) => n.resourceId === 'done' || /^done$/i.test(labelOf(n)));
  if (doneBtn) {
    return {
      screen: 'action_menu',
      tapTarget: { x: doneBtn.rect.cx, y: doneBtn.rect.cy },
      reason: 'قائمة إدارة الصداقة'
    };
  }

  // 4. Profile screen
  const profile = inspectProfilePage(layoutJson, screenW, screenH);
  if (profile.isProfilePage || profile.isUppProfile) {
    return {
      screen: 'profile',
      tapTarget: profile.closeProfileTap || null,
      reason: 'صفحة بروفايل'
    };
  }

  // 5. Add Friends screen -> tap top-right 3-dots / recent button
  if (isAddFriendsHeader) {
    const topRightBtn = vis
      .filter(
        (n) =>
          n.rect.cy >= screenH * 0.02 &&
          n.rect.cy <= screenH * 0.15 &&
          n.rect.cx >= screenW * 0.78 &&
          n.rect.w <= Math.round(screenW * 0.18) &&
          n.rect.h <= Math.round(screenH * 0.1)
      )
      .sort((a, b) => {
        const aScore = /more|menu|dots|overflow|recent/i.test(`${a.resourceId} ${labelOf(a)}`) ? 1000 : 0;
        const bScore = /more|menu|dots|overflow|recent/i.test(`${b.resourceId} ${labelOf(b)}`) ? 1000 : 0;
        return bScore - aScore || b.rect.cx - a.rect.cx;
      })[0];
    return {
      screen: 'add_friends',
      tapTarget: topRightBtn
        ? { x: topRightBtn.rect.cx, y: topRightBtn.rect.cy }
        : { x: Math.round(screenW * 0.91), y: Math.round(screenH * 0.07) },
      reason: 'شاشة إضافة الأصدقاء'
    };
  }

  // 6. Chat list / main tabs -> tap top-right Add Friends button or Chat tab
  const addFriendsHeaderBtn = vis.find(
    (n) =>
      n.rect.cy < screenH * 0.15 &&
      n.rect.cx > screenW * 0.65 &&
      (/add_friend|addfriends|ngs_add_friend/i.test(n.resourceId) || /add\s*friends|إضافة\s*أصدقاء/i.test(labelOf(n)))
  );
  if (addFriendsHeaderBtn && hasChatHeader) {
    return {
      screen: 'chat_list',
      tapTarget: { x: addFriendsHeaderBtn.rect.cx, y: addFriendsHeaderBtn.rect.cy },
      reason: 'شاشة المحادثات'
    };
  }

  // 7. Other bottom-bar tab (Camera, Stories, Spotlight, Map)
  const chatTabBtn = vis.find(
    (n) =>
      n.rect.cy > screenH * 0.85 &&
      (/chat_tab|ngs_chat/i.test(n.resourceId) || /^(chat|chats|الدردشة)$/i.test(labelOf(n)))
  );
  if (chatTabBtn) {
    return {
      screen: 'other_tab',
      tapTarget: { x: chatTabBtn.rect.cx, y: chatTabBtn.rect.cy },
      reason: 'تبويب آخر (غير Recently Added)'
    };
  }

  // 8. Chat conversation (message input box at bottom)
  const hasChatInput = vis.some(
    (n) =>
      n.rect.cy > screenH * 0.7 &&
      (/chat_input|input_bar/i.test(n.resourceId) || /send\s*a\s*chat|chat|أرسل\s*دردشة/i.test(labelOf(n)))
  );
  if (hasChatInput) {
    return { screen: 'chat_conversation', tapTarget: null, reason: 'محادثة مفتوحة' };
  }

  return { screen: 'unknown', tapTarget: null, reason: 'شاشة غير معروفة' };
}

const IOS_VALDI_NOISE_RE =
  /^(\/var\/|avatar$|sc_network_image_view$|story_avatar_view$|scu-friend-cell$|scroll-view$|snapchatter_avatar_thumbnail$|snapchat$|friend-action-button|more-button|dismiss-button|upp-|sigheader|hovanavigationbar)/i;

/**
 * Finds candidate profile rows inside an iOS WebDriverAgent `/source` node list.
 */
export function isIosRecentFriendsScreen(nodes = []) {
  const visibleNodes = (Array.isArray(nodes) ? nodes : []).filter((n) => n && n.visible !== false);
  return visibleNodes.some(
    (n) =>
      n.name === 'quitRecentActionPage' ||
      n.name === 'scu-friend-cell' ||
      (n.type === 'StaticText' &&
        n.rect &&
        n.rect.cy < 110 &&
        /^(recent\s*(friends|added)|recently\s*added)$/i.test(`${n.label || n.name || n.value}`.trim()))
  );
}

export function findIosRecentlyAddedCandidates(nodes = [], screenW = 428, screenH = 926, visitedKeys = new Set()) {
  const visibleNodes = (Array.isArray(nodes) ? nodes : []).filter((n) => n && n.visible !== false && n.rect);
  let minY = Math.round(screenH * 0.09);
  let maxY = Math.round(screenH * 0.94);

  const recentlyHeader = visibleNodes.find((n) =>
    /recent\s*(friends|added)|recently\s*added/i.test(`${n.label} ${n.name} ${n.value}`)
  );
  if (recentlyHeader?.rect) {
    minY = Math.max(minY, recentlyHeader.rect.y2 + 2);
  }

  const nextSectionHeader = visibleNodes.find(
    (n) =>
      n.type === 'StaticText' &&
      n.rect.y1 > minY + 40 &&
      /^(quick\s*add|find\s*friends|added\s*me|my\s*friends|contacts|all\s*friends|suggestions)$/i.test(
        `${n.label || n.name || n.value}`.trim()
      )
  );
  if (nextSectionHeader?.rect) {
    maxY = Math.min(maxY, nextSectionHeader.rect.y1 - 2);
  }

  const rawRows = [];
  const seenCenters = [];
  const hasScuCells = visibleNodes.some((n) => n.name === 'scu-friend-cell');

  for (const n of visibleNodes) {
    if (hasScuCells) {
      if (n.name !== 'scu-friend-cell') continue;
      if (n.rect.y1 < minY - 4 || n.rect.cy > maxY) continue;
    } else {
      if (n.rect.cy < minY || n.rect.cy > maxY) continue;
      if (n.rect.w < screenW * 0.65 || n.rect.h < 34 || n.rect.h > 130) continue;
      if (n.type !== 'Cell' && n.type !== 'Other') continue;
    }

    // Prefer StaticText descendants first so Valdi internal tags don't pollute names
    const rowTexts = [];
    const descendants = visibleNodes
      .filter(
        (child) =>
          child !== n &&
          child.type !== 'Image' &&
          child.rect.cx >= n.rect.x1 &&
          child.rect.cx <= n.rect.x2 &&
          child.rect.cy >= n.rect.y1 &&
          child.rect.cy <= n.rect.y2
      )
      .sort((a, b) => (a.type === 'StaticText' ? 0 : 1) - (b.type === 'StaticText' ? 0 : 1));

    for (const child of descendants) {
      const txt = String(child.label || child.value || child.name || '').trim();
      if (
        txt &&
        !IGNORED_TEXT_RE.test(txt) &&
        !isLikelyResourceNumber(txt) &&
        !IOS_VALDI_NOISE_RE.test(txt) &&
        !rowTexts.includes(txt)
      ) {
        rowTexts.push(txt);
      }
    }
    const selfText = String(n.label || n.value || n.name || '').trim();
    if (
      selfText &&
      !IGNORED_TEXT_RE.test(selfText) &&
      !isLikelyResourceNumber(selfText) &&
      !IOS_VALDI_NOISE_RE.test(selfText) &&
      !rowTexts.includes(selfText)
    ) {
      rowTexts.push(selfText);
    }
    if (rowTexts.length === 0) continue;

    if (seenCenters.some((cy) => Math.abs(cy - n.rect.cy) < 28)) continue;
    seenCenters.push(n.rect.cy);

    rawRows.push({
      displayName: rowTexts[0] || '',
      subtext: rowTexts[1] || '',
      tapX: Math.round(n.rect.x1 + Math.min(40, n.rect.w * 0.14)),
      tapY: n.rect.cy,
      y: n.rect.cy
    });
  }

  // Fallback for Valdi flat StaticText lists without outer Cell/Other row wrappers
  if (rawRows.length === 0) {
    const textClusters = [];
    const labelNodes = visibleNodes
      .filter((n) => {
        if (n.type !== 'StaticText') return false;
        if (n.rect.y1 < minY || n.rect.y2 > maxY || n.rect.cx > screenW * 0.72) return false;
        const txt = String(n.label || n.value || '').trim();
        return Boolean(txt && !IGNORED_TEXT_RE.test(txt) && !isLikelyResourceNumber(txt));
      })
      .sort((a, b) => a.rect.cy - b.rect.cy);

    for (const ln of labelNodes) {
      const txt = String(ln.label || ln.value || '').trim();
      const prev = textClusters[textClusters.length - 1];
      if (prev && Math.abs(ln.rect.cy - prev.lastY) <= 24) {
        if (!prev.texts.includes(txt)) prev.texts.push(txt);
        prev.lastY = ln.rect.cy;
      } else {
        textClusters.push({
          texts: [txt],
          tapX: Math.round(screenW * 0.14),
          tapY: ln.rect.cy,
          y: ln.rect.cy,
          lastY: ln.rect.cy
        });
      }
    }
    for (const c of textClusters) {
      rawRows.push({
        displayName: c.texts[0] || '',
        subtext: c.texts[1] || '',
        tapX: c.tapX,
        tapY: c.tapY,
        y: c.y
      });
    }
  }

  rawRows.sort((a, b) => a.y - b.y);
  const candidates = [];
  for (let i = 0; i < rawRows.length; i++) {
    const r = rawRows[i];
    const isOpaque = /^[?.\s_-]+$/.test(r.displayName) && !r.subtext;
    const key = isOpaque
      ? `ios:${i > 0 ? rawRows[i - 1].displayName : 'TOP'}>${r.displayName}<${i < rawRows.length - 1 ? rawRows[i + 1].displayName : 'END'}`.toLowerCase()
      : `${r.displayName}|${r.subtext}`.toLowerCase().trim();
    if (!key || visitedKeys.has(key)) continue;
    candidates.push({ ...r, key });
  }

  return {
    candidates,
    hasRecentlyHeader: Boolean(recentlyHeader),
    reachedNextSection: Boolean(nextSectionHeader)
  };
}

/**
 * Finds a "View More" / "See More" button inside the iOS RECENT FRIENDS list.
 */
export function findIosViewMoreButton(nodes = [], screenW = 428, screenH = 926) {
  const visibleNodes = (Array.isArray(nodes) ? nodes : []).filter((n) => n && n.visible !== false && n.rect);
  let minY = Math.round(screenH * 0.10);
  let maxY = Math.round(screenH * 0.98);

  const nextSectionHeader = visibleNodes.find(
    (n) =>
      n.type === 'StaticText' &&
      n.rect.y1 > minY + 40 &&
      /^(quick\s*add|find\s*friends|added\s*me|my\s*friends|contacts|all\s*friends|suggestions)$/i.test(
        `${n.label || n.name || n.value}`.trim()
      )
  );
  if (nextSectionHeader?.rect) {
    maxY = Math.min(maxY, nextSectionHeader.rect.y1);
  }

  const hits = visibleNodes
    .filter((n) => {
      if (n.rect.cy < minY || n.rect.cy > maxY) return false;
      if (n.rect.cx < screenW * 0.1 || n.rect.cx > screenW * 0.9) return false;
      const txt = `${n.label || n.value || n.name || ''}`.trim();
      return (
        n.name === 'expand-button' ||
        /^(view\s*more|see\s*more|show\s*more|load\s*more|عرض المزيد)$/i.test(txt)
      );
    })
    .sort((a, b) => {
      const aBtn = a.type === 'Button' || a.type === 'StaticText' ? 1 : 0;
      const bBtn = b.type === 'Button' || b.type === 'StaticText' ? 1 : 0;
      return bBtn - aBtn || b.rect.cy - a.rect.cy;
    });

  const hit = hits[0];
  return hit ? { x: hit.rect.cx, y: hit.rect.cy, label: hit.label || hit.value || hit.name || 'View More' } : null;
}

/**
 * Inspects an iOS Snapchat profile screen parsed from WebDriverAgent XML nodes.
 * Supports both direct profile `ADDED` checkmark button (RECENT FRIENDS) and `SNAP` + 3-dots fallback.
 */
export function inspectIosProfilePage(nodes = [], screenW = 428, screenH = 926) {
  const visibleNodes = (Array.isArray(nodes) ? nodes : []).filter((n) => n && n.visible !== false && n.rect);

  // 1. Check primary action button (`subscribe-button` / `unsubscribe-button` / `added-button` / `friend-action-button`, or direct "Added" label)
  const subBtn = visibleNodes.find((n) =>
    /(?:un)?subscribe-button|added-button|friend-action-button/i.test(`${n.name} ${n.label}`)
  );
  let addedProfileTap = null;
  let subscribeBtnState = '';

  if (subBtn) {
    const insideLabels = visibleNodes
      .filter(
        (n) =>
          n !== subBtn &&
          n.rect.cx >= subBtn.rect.x1 &&
          n.rect.cx <= subBtn.rect.x2 &&
          n.rect.cy >= subBtn.rect.y1 &&
          n.rect.cy <= subBtn.rect.y2 &&
          (n.label || n.value || n.name)
      )
      .map((n) => String(n.label || n.value || n.name).trim());
    const ownText = [subBtn.label, subBtn.value].filter(Boolean).map((s) => String(s).trim());
    subscribeBtnState = [...ownText, ...insideLabels].join(' ').trim();
    if (
      (/\b(added|pending|requested|unsubscribe)\b|icon_added_friend/i.test(subscribeBtnState) &&
        !/\badd\b$/i.test(subscribeBtnState)) ||
      (/unsubscribe-button|added-button/i.test(`${subBtn.name}`) && !/\badd\b/i.test(subscribeBtnState))
    ) {
      addedProfileTap = { x: subBtn.rect.cx, y: subBtn.rect.cy };
    }
  }
  if (!addedProfileTap) {
    const directAdded = visibleNodes.find((n) => {
      if (n.rect.cy < screenH * 0.14 || n.rect.cy > screenH * 0.65) return false;
      const txt = String(n.label || n.value || n.name || '').trim();
      return /^(?:✓\s*)?(added|pending|requested)(?:\s*✓)?$|icon_added_friend/i.test(txt);
    });
    if (directAdded) {
      addedProfileTap = { x: directAdded.rect.cx, y: directAdded.rect.cy };
      subscribeBtnState = subscribeBtnState || String(directAdded.label || directAdded.value || 'Added').trim();
    }
  }

  const snapNode = visibleNodes.find((n) => {
    const txt = `${n.label} ${n.name}`.trim();
    return (
      (/^snap$/i.test(txt) && n.rect.cy > screenH * 0.16 && n.rect.cy < screenH * 0.65) ||
      /snap.?button|addfriendbutton.*snap/i.test(txt)
    );
  });

  const threeDotsById = visibleNodes.find((n) => /upp-menu-button/i.test(`${n.name} ${n.label}`));
  const threeDotsNode =
    threeDotsById ||
    visibleNodes
      .filter(
        (n) =>
          n.rect.cy >= screenH * 0.03 &&
          n.rect.cy <= screenH * 0.16 &&
          n.rect.cx >= screenW * 0.72 &&
          n.rect.w <= 90 &&
          n.rect.h <= 90
      )
      .sort((a, b) => {
        const aScore = /more|menu|options|dots|overflow|upp/i.test(`${a.label} ${a.name}`) ? 1000 : 0;
        const bScore = /more|menu|options|dots|overflow|upp/i.test(`${b.label} ${b.name}`) ? 1000 : 0;
        if (aScore !== bScore) return bScore - aScore;
        return b.rect.cx - a.rect.cx;
      })[0];

  const closeById = visibleNodes.find((n) => /upp-close-button/i.test(`${n.name} ${n.label}`));
  const closeProfileNode =
    closeById ||
    visibleNodes
      .filter(
        (n) =>
          n.name !== 'quitRecentActionPage' &&
          n.rect.cy >= screenH * 0.03 &&
          n.rect.cy <= screenH * 0.16 &&
          n.rect.cx <= screenW * 0.25 &&
          n.rect.w <= 90 &&
          n.rect.h <= 90
      )
      .sort((a, b) => {
        const aScore = /close|dismiss|back|chevron|down/i.test(`${a.label} ${a.name}`) ? 1000 : 0;
        const bScore = /close|dismiss|back|chevron|down/i.test(`${b.label} ${b.name}`) ? 1000 : 0;
        if (aScore !== bScore) return bScore - aScore;
        return a.rect.cx - b.rect.cx;
      })[0];

  const nameById = visibleNodes.find((n) => /upp-display-name/i.test(`${n.name} ${n.label}`) && (n.label || n.value));
  const userById = visibleNodes.find((n) => /upp-username/i.test(`${n.name} ${n.label}`) && (n.label || n.value));

  let name = nameById ? String(nameById.label || nameById.value).trim() : '';
  let username = userById ? String(userById.label || userById.value).trim() : '';

  if (!name || !username) {
    const textNodes = visibleNodes
      .filter((n) => {
        const txt = (n.label || n.value || '').trim();
        if (!txt || n.rect.cy < screenH * 0.12 || n.rect.cy > screenH * 0.45) return false;
        if (IGNORED_TEXT_RE.test(txt) || isLikelyResourceNumber(txt) || /^[\d,.\s]+$/.test(txt)) return false;
        if (/^(find\s*friends|add|added|subscribe)$/i.test(txt)) return false;
        return true;
      })
      .sort((a, b) => a.rect.cy - b.rect.cy);

    if (!name) name = textNodes[0]?.label || textNodes[0]?.value || 'Unknown';
    if (!username) {
      username =
        textNodes.find((n, idx) => (idx > 0 || (n.label || n.value) !== name) && /^@?[a-z0-9._-]{3,32}$/i.test((n.label || n.value || '').replace(/\s+/g, '')))
          ?.label ||
        textNodes[1]?.label ||
        '';
    }
  }
  if (username.includes('â€¢')) username = username.split('â€¢')[0].trim();

  const isUppProfile = visibleNodes.some((n) =>
    /impala-unified-public-profile|upp-header-bar|upp-close-button/i.test(`${n.name} ${n.label}`)
  );
  const isErrorProfile = visibleNodes.some((n) =>
    /^(try\s*again|retry|something\s*went\s*wrong|couldn'?t\s*load|user\s*not\s*found)$/i.test(
      `${n.label} ${n.name} ${n.value}`.trim()
    )
  );

  return {
    name: name || 'Unknown',
    username,
    hasAddedButton: Boolean(addedProfileTap),
    addedProfileTap,
    subscribeBtnState,
    hasSnapButton: Boolean(snapNode),
    isUppProfile,
    isErrorProfile,
    threeDotsTap: threeDotsNode ? { x: threeDotsNode.rect.cx, y: threeDotsNode.rect.cy } : null,
    closeProfileTap: closeProfileNode ? { x: closeProfileNode.rect.cx, y: closeProfileNode.rect.cy } : null
  };
}

/**
 * Finds the "Added" / "Remove Friend" / "Unsubscribe" action inside an iOS Snapchat menu.
 */
export function findIosAddedMenuButton(nodes = [], screenH = 926) {
  const visibleNodes = (Array.isArray(nodes) ? nodes : []).filter((n) => n && n.visible !== false && n.rect);
  const direct = visibleNodes.find((n) => {
    const label = `${n.label} ${n.name}`.trim();
    return /^(added|remove friend|unfriend|unsubscribe)$/i.test(label) && n.rect.cy >= screenH * 0.25;
  });
  if (direct) {
    return {
      x: direct.rect.cx,
      y: direct.rect.cy,
      label: direct.label || direct.name,
      isSwitchRow: direct.type === 'Switch' || /switch/i.test(direct.name)
    };
  }
  const activeSwitch = visibleNodes.find(
    (n) => n.type === 'Switch' && n.rect.cy >= screenH * 0.25 && (n.value === '1' || n.value === 'true')
  );
  if (activeSwitch) {
    return { x: activeSwitch.rect.cx, y: activeSwitch.rect.cy, label: activeSwitch.label || 'Switch', isSwitchRow: true };
  }
  return null;
}

/**
 * Finds confirmation "Yes" / "Remove" button inside an iOS alert or action sheet.
 */
export function findIosConfirmYesButton(nodes = []) {
  const visibleNodes = (Array.isArray(nodes) ? nodes : []).filter((n) => n && n.visible !== false && n.rect);
  const scoreNode = (n) => {
    const label = `${n.label || n.name}`.trim();
    if (/^yes$/i.test(label)) return n.type === 'Button' || n.type === 'Other' ? 100 : 80;
    if (/^(remove|unfriend|unsubscribe|confirm)$/i.test(label)) {
      return n.type === 'Button' || n.type === 'Other' ? 30 : 10;
    }
    return 0;
  };
  const hit = visibleNodes
    .filter((n) => scoreNode(n) > 0)
    .sort((a, b) => scoreNode(b) - scoreNode(a))[0];
  return hit ? { x: hit.rect.cx, y: hit.rect.cy, label: hit.label || hit.name } : null;
}

export function findIosMenuDoneOrProfileClose(nodes = []) {
  const visibleNodes = (Array.isArray(nodes) ? nodes : []).filter((n) => n && n.visible !== false && n.rect);
  const doneBtn = visibleNodes.find((n) => /^(done|dismiss)$/i.test(`${n.label} ${n.name}`.trim()));
  const closeBtn = visibleNodes.find((n) => /upp-close|close|chevron/i.test(`${n.label} ${n.name}`));
  const hasRecentlyHeader = visibleNodes.some((n) =>
    /recent\s*(friends|added)|recently\s*added/i.test(`${n.label} ${n.name} ${n.value}`)
  );
  const isProfilePage = visibleNodes.some((n) =>
    /impala-unified-public-profile|upp-menu-button|upp-display-name|subscribe-button/i.test(`${n.name} ${n.label}`)
  );
  const hasConfirmAlert = visibleNodes.some(
    (n) => n.type === 'Alert' || /^(yes|cancel)$/i.test(`${n.label} ${n.name}`.trim())
  );
  return {
    doneTap: doneBtn ? { x: doneBtn.rect.cx, y: doneBtn.rect.cy } : null,
    closeProfileTap: closeBtn ? { x: closeBtn.rect.cx, y: closeBtn.rect.cy } : null,
    hasRecentlyHeader,
    isProfilePage,
    hasConfirmAlert
  };
}

// Persistent storage scoped to active workspace
function getCleanupStorePath() {
  const wsDir = getWorkspaceDir(getActiveWorkspaceId());
  fs.mkdirSync(wsDir, { recursive: true });
  return path.join(wsDir, 'snapchat-cleanup.json');
}

function defaultCleanupStore() {
  return {
    settings: {
      maxRemovePerRun: 0,
      delaySeconds: 1,
      maxScrolls: 15,
      dryRun: false
    },
    learnedPoints: {
      avatarTapX: null,
      threeDots: null,
      addedBtn: null,
      yesBtn: null
    },
    removedOffset: 0,
    removedHistory: []
  };
}

export function loadSnapchatCleanupStore() {
  const filePath = getCleanupStorePath();
  if (!fs.existsSync(filePath)) {
    return defaultCleanupStore();
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const def = defaultCleanupStore();
    return {
      settings: {
        maxRemovePerRun: Number.isFinite(Number(parsed?.settings?.maxRemovePerRun))
          ? Math.max(0, Math.min(10000, Number(parsed.settings.maxRemovePerRun)))
          : def.settings.maxRemovePerRun,
        delaySeconds: Number.isFinite(Number(parsed?.settings?.delaySeconds))
          ? Math.max(0, Math.min(30, Number(parsed.settings.delaySeconds)))
          : def.settings.delaySeconds,
        maxScrolls: Number.isFinite(Number(parsed?.settings?.maxScrolls))
          ? Math.max(0, Math.min(100000, Number(parsed.settings.maxScrolls)))
          : def.settings.maxScrolls,
        dryRun: Boolean(parsed?.settings?.dryRun)
      },
      learnedPoints: {
        avatarTapX: Number.isFinite(Number(parsed?.learnedPoints?.avatarTapX)) && parsed?.learnedPoints?.avatarTapX !== null
          ? Number(parsed.learnedPoints.avatarTapX)
          : null,
        threeDots: parsed?.learnedPoints?.threeDots || null,
        addedBtn: parsed?.learnedPoints?.addedBtn || null,
        yesBtn: parsed?.learnedPoints?.yesBtn || null
      },
      removedOffset: Number.isFinite(Number(parsed?.removedOffset))
        ? Math.max(0, Math.round(Number(parsed.removedOffset)))
        : 0,
      removedHistory: Array.isArray(parsed?.removedHistory) ? parsed.removedHistory : []
    };
  } catch {
    return defaultCleanupStore();
  }
}

export function saveSnapchatCleanupStore(data) {
  const filePath = getCleanupStorePath();
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
  return data;
}

class SnapchatCleanupRunner {
  constructor() {
    this.status = 'idle'; // idle | running | paused | stopping | completed | error
    this.inspectedCount = 0;
    this.removedCount = 0;
    this.skippedCount = 0;
    this.currentTarget = '';
    this.startedAt = null;
    this.finishedAt = null;
    this.lastError = '';
    this.logs = [];
    this.serial = null;
    this.platform = 'android';
    this._stopRequested = false;
    this._paused = false;
    this._runningPromise = null;
  }

  log(level, message) {
    const entry = {
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      level,
      message
    };
    this.logs = [entry, ...this.logs].slice(0, 150);
  }

  getState() {
    const store = loadSnapchatCleanupStore();
    return {
      runtime: {
        status: this.status,
        platform: this.platform,
        serial: this.serial,
        inspectedCount: this.inspectedCount,
        removedCount: this.removedCount,
        skippedCount: this.skippedCount,
        currentTarget: this.currentTarget,
        startedAt: this.startedAt,
        finishedAt: this.finishedAt,
        lastError: this.lastError,
        logs: this.logs
      },
      settings: store.settings,
      learnedPoints: store.learnedPoints,
      removedOffset: store.removedOffset || 0,
      totalRemovedCount: store.removedHistory.length + (store.removedOffset || 0),
      removedHistory: store.removedHistory
    };
  }

  teachPoint({ role, x, y }) {
    const allowed = new Set(['avatarTapX', 'threeDots', 'addedBtn', 'yesBtn']);
    if (!allowed.has(role)) {
      throw new Error(`Unsupported learned point role: ${role}`);
    }
    const nx = Math.round(Number(x));
    const ny = Math.round(Number(y));
    if (!Number.isFinite(nx) || !Number.isFinite(ny) || nx < 0 || ny < 0) {
      throw new Error('Invalid coordinates.');
    }
    const store = loadSnapchatCleanupStore();
    if (role === 'avatarTapX') {
      store.learnedPoints.avatarTapX = nx;
    } else {
      store.learnedPoints[role] = { x: nx, y: ny };
    }
    saveSnapchatCleanupStore(store);
    this.log('success', `ØªÙ… Ø­ÙØ¸ Ù…ÙˆØ¶Ø¹ "${role}" Ø¹Ù†Ø¯ (${nx}, ${ny}).`);
    return this.getState();
  }

  clearLearnedPoints() {
    const store = loadSnapchatCleanupStore();
    store.learnedPoints = defaultCleanupStore().learnedPoints;
    saveSnapchatCleanupStore(store);
    this.log('info', 'ØªÙ… Ù…Ø³Ø­ Ø§Ù„Ø¥Ø­Ø¯Ø§Ø«ÙŠØ§Øª Ø§Ù„Ù…ØªØ¹Ù„Ù‘Ù…Ø©.');
    return this.getState();
  }

  updateSettings(patch = {}) {
    const store = loadSnapchatCleanupStore();
    store.settings = {
      maxRemovePerRun:
        patch.maxRemovePerRun !== undefined
          ? Math.max(0, Math.min(10000, Number.isFinite(Number(patch.maxRemovePerRun)) ? Number(patch.maxRemovePerRun) : 0))
          : store.settings.maxRemovePerRun,
      delaySeconds:
        patch.delaySeconds !== undefined
          ? Math.max(0, Math.min(30, Number.isFinite(Number(patch.delaySeconds)) ? Number(patch.delaySeconds) : 1))
          : store.settings.delaySeconds,
      maxScrolls:
        patch.maxScrolls !== undefined
          ? Math.max(0, Math.min(100000, Number.isFinite(Number(patch.maxScrolls)) ? Number(patch.maxScrolls) : 0))
          : store.settings.maxScrolls,
      dryRun: patch.dryRun !== undefined ? Boolean(patch.dryRun) : store.settings.dryRun
    };
    saveSnapchatCleanupStore(store);
    return this.getState();
  }

  clearHistory() {
    const store = loadSnapchatCleanupStore();
    store.removedHistory = [];
    saveSnapchatCleanupStore(store);
    this.log('info', 'ØªÙ… Ù…Ø³Ø­ Ø³Ø¬Ù„ Ø§Ù„Ø­Ø³Ø§Ø¨Ø§Øª Ø§Ù„Ù…Ø²Ø§Ù„Ø©.');
    return this.getState();
  }

  pause() {
    if (this.status === 'running') {
      this._paused = true;
      this.status = 'paused';
      this.log('warn', 'ØªÙ… Ø¥ÙŠÙ‚Ø§Ù Ø§Ù„Ø£ØªÙ…ØªØ© Ù…Ø¤Ù‚ØªÙ‹Ø§.');
    }
    return this.getState();
  }

  resume() {
    if (this.status === 'paused') {
      this._paused = false;
      this.status = 'running';
      this.log('info', 'ØªÙ… Ø§Ø³ØªØ¦Ù†Ø§Ù Ø§Ù„Ø£ØªÙ…ØªØ©.');
    }
    return this.getState();
  }

  stop() {
    if (this.status === 'running' || this.status === 'paused') {
      this._stopRequested = true;
      this._paused = false;
      this.status = 'stopping';
      this.log('warn', 'Ø¬Ø§Ø±ÙŠ Ø¥ÙŠÙ‚Ø§Ù Ø§Ù„Ø£ØªÙ…ØªØ©...');
    }
    return this.getState();
  }

  async _waitIfPausedOrStopping() {
    while (this._paused && !this._stopRequested) {
      await sleep(350);
    }
    return this._stopRequested;
  }

  async _fetchRawLayout(serial, retries = 1) {
    const cli = resolveAndroidCliBin();
    let lastErr = null;
    for (let i = 0; i <= retries; i++) {
      try {
        const { stdout } = await execFileAsync(cli, ['--no-metrics', 'layout', '--no-idle', '--device', serial], {
          encoding: 'utf8',
          timeout: 35000,
          maxBuffer: 8 * 1024 * 1024,
          windowsHide: true
        });
        return JSON.parse(stdout || '[]');
      } catch (err) {
        lastErr = err;
        await sleep(250);
      }
    }
    throw lastErr || new Error('Failed to read Android layout');
  }

  async start(options = {}) {
    if (this._runningPromise) {
      throw new Error('Ø§Ù„Ø£ØªÙ…ØªØ© Ù‚ÙŠØ¯ Ø§Ù„ØªØ´ØºÙŠÙ„ Ø¨Ø§Ù„ÙØ¹Ù„.');
    }

    const platform = options.platform === 'ios' ? 'ios' : 'android';
    const serial = platform === 'ios'
      ? await resolveActiveIosUdid(options.serial)
      : await resolveActiveSerial(options.serial);
    if (!serial) {
      throw new Error(platform === 'ios' ? 'Ù„Ø§ ÙŠÙˆØ¬Ø¯ Ø¬Ù‡Ø§Ø² Ø¢ÙŠÙÙˆÙ† Ù…ØªØµÙ„ Ø­Ø§Ù„ÙŠÙ‹Ø§.' : 'Ù„Ø§ ÙŠÙˆØ¬Ø¯ Ù‡Ø§ØªÙ Ø£Ù†Ø¯Ø±ÙˆÙŠØ¯ Ù…ØªØµÙ„ Ø­Ø§Ù„ÙŠÙ‹Ø§.');
    }

    if (options.settings) {
      this.updateSettings(options.settings);
    }
    const { settings } = loadSnapchatCleanupStore();

    this.platform = platform;
    this.serial = serial;
    this.status = 'running';
    this.inspectedCount = 0;
    this.removedCount = 0;
    this.skippedCount = 0;
    this.currentTarget = '';
    this.startedAt = new Date().toISOString();
    this.finishedAt = null;
    this.lastError = '';
    this._stopRequested = false;
    this._paused = false;
    this.log(
      'info',
      `Ø¨Ø¯Ø¡ Ø£ØªÙ…ØªØ© ØªÙ†Ø¸ÙŠÙ RECENTLY ADDED Ø¹Ù„Ù‰ ${platform === 'ios' ? 'Ø¢ÙŠÙÙˆÙ†' : 'Ø£Ù†Ø¯Ø±ÙˆÙŠØ¯'} (${serial}) (Ø§Ù„Ø­Ø¯ Ø§Ù„Ø£Ù‚ØµÙ‰: ${settings.maxRemovePerRun}${settings.dryRun ? ' Â· ÙˆØ¶Ø¹ Ø§Ù„ÙØ­Øµ ÙÙ‚Ø·' : ''}).`
    );

    const runner = platform === 'ios'
      ? this._runIosLoop(serial, settings)
      : this._runLoop(serial, settings);

    this._runningPromise = runner.finally(() => {
      this._runningPromise = null;
    });

    return this.getState();
  }

  async _returnToIosRecentlyAdded(udid, hints = {}) {
    let triedDone = false;
    let triedCloseProfile = false;
    for (let step = 0; step < 5; step++) {
      const { nodes } = await fetchRawIosSourceNodes(udid);
      const nav = findIosMenuDoneOrProfileClose(nodes);
      if (nav.hasRecentlyHeader) return { ok: true, nodes };
      if (!nav.isProfilePage && !nav.doneTap && !nav.hasConfirmAlert) {
        return { ok: true, nodes };
      }
      if (nav.doneTap && !triedDone) {
        triedDone = true;
        await sendIosTap(udid, nav.doneTap.x, nav.doneTap.y);
        await sleep(420);
        continue;
      }
      const closeTap = nav.closeProfileTap || (!triedCloseProfile ? hints.knownCloseProfileTap : null);
      if (closeTap && !triedCloseProfile && !nav.doneTap) {
        triedCloseProfile = true;
        await sendIosTap(udid, closeTap.x, closeTap.y);
        await sleep(420);
        continue;
      }
      await sendIosKey(udid, 'KEYCODE_BACK');
      await sleep(450);
    }
    return { ok: false, nodes: null };
  }

  async _runIosLoop(udid, settings) {
    const visitedKeys = new Set();
    let scrollCount = 0;
    let consecutiveEmpty = 0;
    let removedInPass = 0;
    let lastEarlyScrollKey = '';
    let viewMoreTapCount = 0;
    let cachedNodes = null;
    let skipNextActiveCheck = false;
    const initialLearned = loadSnapchatCleanupStore().learnedPoints;
    let cachedYesBtn = initialLearned?.yesBtn || null;

    try {
      const devStatus = await getIosStatus(udid);
      if (!devStatus.wdaRunning) {
        throw new Error('WebDriverAgent غير مشغل على الآيفون. اضغط "تشغيل WebDriverAgent" ثم أعد البدء.');
      }
      const screenW = devStatus.width || 428;
      const screenH = devStatus.height || 926;

      if (devStatus.activeApp && devStatus.activeApp !== 'com.toyopagroup.picaboo') {
        this.log('warn', `[iPhone] التطبيق الحالي هو ${devStatus.activeApp} — جاري فتح Snapchat تلقائياً...`);
        await launchIosSnapchat(udid);
        await sleep(1500);
      }

      const fetchNodesSafe = async () => {
        for (let attempt = 1; attempt <= 2; attempt++) {
          try {
            return await fetchRawIosSourceNodes(udid, { timeoutMs: attempt === 1 ? 8000 : 12000 });
          } catch (err) {
            const isTransient =
              err?.name === 'AbortError' ||
              err?.name === 'TimeoutError' ||
              /aborted|timeout|ETIMEDOUT|ECONNRESET|ECONNREFUSED/i.test(err?.message || '');
            if (!isTransient || this._stopRequested) throw err;
            if (attempt === 2) {
              throw new Error(
                'تأخر استجابة WDA لقراءة الشاشة (/source) — أعد تشغيل WebDriverAgent على الآيفون إذا استمر التجمّد.'
              );
            }
            this.log('warn', '[iPhone] تأخر استجابة WDA — إعادة تنشيط جلسة WDA والمحاولة (1/1)...');
            await recoverIosWdaSession(udid).catch(() => null);
            await sleep(1000);
          }
        }
      };

      let consecutiveErrors = 0;

      while (!this._stopRequested && (settings.maxRemovePerRun <= 0 || this.removedCount < settings.maxRemovePerRun)) {
        if (await this._waitIfPausedOrStopping()) break;

        try {

        // ════ قراءة قائمة RECENT FRIENDS ════
        if (!cachedNodes) {
          if (skipNextActiveCheck) {
            skipNextActiveCheck = false;
          } else {
            const activeApp = await getIosActiveAppFast(udid);
            if (activeApp && activeApp !== 'com.toyopagroup.picaboo') {
              this.log('warn', `[iPhone] خرج من Snapchat إلى ${activeApp} — جاري إعادة فتح Snapchat تلقائياً...`);
              await launchIosSnapchat(udid);
              await sleep(1400);
            }
          }
          try {
            const fetched = await fetchNodesSafe();
            cachedNodes = fetched.nodes;
          } catch (srcErr) {
            if (!/تأخر استجابة WDA|timeout|aborted/i.test(srcErr?.message || '')) throw srcErr;
            this.log('warn', '[iPhone] الشاشة ثقيلة على WDA (المحادثات/الكاميرا) — الانتقال السريع إلى Add Friends...');
            await sendIosTap(udid, Math.round(screenW * 0.31), Math.round(screenH * 0.93));
            await sleep(500);
            await sendIosTap(udid, Math.round(screenW * 0.815), Math.round(screenH * 0.077));
            await sleep(900);
            const fetchedAfterNav = await fetchNodesSafe();
            cachedNodes = fetchedAfterNav.nodes;
          }
        } else {
          skipNextActiveCheck = false;
        }

        // ════ التحقق الصارم أننا داخل قائمة Recent Friends — وإذا خرج للمحادثات يعود تلقائياً ════
        if (!isIosRecentFriendsScreen(cachedNodes)) {
          const maybeProfile = inspectIosProfilePage(cachedNodes, screenW, screenH);
          if (maybeProfile.isUppProfile || maybeProfile.isErrorProfile) {
            const backTap = maybeProfile.closeProfileTap || {
              x: Math.round(screenW * 0.08),
              y: Math.round(screenH * 0.07)
            };
            this.log(
              'info',
              maybeProfile.isErrorProfile
                ? '[iPhone] حساب موقوف/غير متاح (Try Again) — جاري النقر على زر العودة...'
                : '[iPhone] ما زال داخل صفحة بروفايل — جاري الإغلاق للعودة للقائمة...'
            );
            await sendIosTap(udid, backTap.x, backTap.y);
            await sleep(450);
            cachedNodes = null;
            continue;
          }

          await sleep(500);
          let curNodes = (await fetchNodesSafe()).nodes;
          if (!isIosRecentFriendsScreen(curNodes)) {
            this.log('warn', '[iPhone] خرج من Recent Friends — جاري التعرف على الشاشة والعودة تلقائياً...');
            for (let navStep = 0; navStep < 8; navStep++) {
              if (await this._waitIfPausedOrStopping()) break;
              if (isIosRecentFriendsScreen(curNodes)) break;

              const vis = (curNodes || []).filter((n) => n && n.visible !== false && n.rect);

              // 0. هل توجد نافذة تأكيد / إجراء مفتوحة (Cancel + Remove/Block/Done)؟ أغلقها أولاً
              const cancelModalBtn = vis.find(
                (n) =>
                  n.rect.cy > screenH * 0.35 &&
                  /^(cancel|done|close|إلغاء|تم|إغلاق)$/i.test(`${n.label || n.name}`.trim())
              );
              const hasActionSheet = vis.some(
                (n) =>
                  n.rect.cy > screenH * 0.25 &&
                  /^(remove|remove friend|unfriend|block|report|manage friendship|yes)$/i.test(
                    `${n.label || n.name}`.trim()
                  )
              );
              if (cancelModalBtn && hasActionSheet) {
                this.log('info', `[iPhone] إغلاق نافذة منبثقة (${cancelModalBtn.label || cancelModalBtn.name})...`);
                await sendIosTap(udid, cancelModalBtn.rect.cx, cancelModalBtn.rect.cy);
                await sleep(550);
                curNodes = (await fetchNodesSafe()).nodes;
                continue;
              }

              // 1. هل ظهرت قائمة Friends I’ve recently added بالأسفل؟
              const recentMenuBtn = vis.find(
                (n) =>
                  n.rect.cy > screenH * 0.25 &&
                  /friends\s*(?:i['’]ve\s*)?recently\s*added|recently\s*added|recent\s*friends/i.test(
                    `${n.label} ${n.name} ${n.value}`
                  )
              );
              if (recentMenuBtn) {
                this.log('info', `[iPhone] النقر على "${recentMenuBtn.label || recentMenuBtn.name}"...`);
                await sendIosTap(udid, recentMenuBtn.rect.cx, recentMenuBtn.rect.cy);
                await sleep(650);
                curNodes = (await fetchNodesSafe()).nodes;
                continue;
              }

              // 2. هل نحن في شاشة Add Friends؟ انقر على enterRecentActionPage (الأعلى يمين)
              const enterRecentBtn = vis.find((n) => n.name === 'enterRecentActionPage');
              const isAddFriendsScreen =
                Boolean(enterRecentBtn) ||
                vis.some(
                  (n) =>
                    n.rect.cy < screenH * 0.14 &&
                    (/add_friends/i.test(n.name) || /add\s*friends|find\s*friends/i.test(`${n.label} ${n.name} ${n.value}`))
                );
              if (isAddFriendsScreen) {
                const topRightDots =
                  enterRecentBtn ||
                  vis
                    .filter(
                      (n) =>
                        n.rect.cy >= screenH * 0.03 &&
                        n.rect.cy <= screenH * 0.14 &&
                        n.rect.cx >= screenW * 0.80 &&
                        n.rect.w <= 90 &&
                        n.rect.h <= 90
                    )
                    .sort((a, b) => {
                      const aScore = /more|menu|dots|overflow|recent/i.test(`${a.label} ${a.name}`) ? 1000 : 0;
                      const bScore = /more|menu|dots|overflow|recent/i.test(`${b.label} ${b.name}`) ? 1000 : 0;
                      return bScore - aScore || b.rect.cx - a.rect.cx;
                    })[0];
                const dotsTap = topRightDots
                  ? { x: topRightDots.rect.cx, y: topRightDots.rect.cy }
                  : { x: Math.round(screenW * 0.91), y: Math.round(screenH * 0.07) };
                this.log('info', '[iPhone] النقر على زر القائمة أعلى Add Friends...');
                await sendIosTap(udid, dotsTap.x, dotsTap.y);
                await sleep(550);
                curNodes = (await fetchNodesSafe()).nodes;
                continue;
              }

              // 3. في شاشة المحادثات: انقر على hovaNavigationBar.add_friends_button أو أيقونة إضافة الأصدقاء (👤+) بالأعلى يمين
              const exactAddFriendsBtn = vis.find(
                (n) =>
                  n.name === 'hovaNavigationBar.add_friends_button' ||
                  (n.rect.cy < screenH * 0.15 &&
                    n.rect.cx > screenW * 0.65 &&
                    /add[\s_.-]*friend/i.test(`${n.name} ${n.label}`))
              );
              const isChatListScreen =
                vis.some(
                  (n) =>
                    n.rect.cy > 30 &&
                    n.rect.cy < screenH * 0.16 &&
                    [n.label, n.name, n.value].some((v) => /^(chat|chats|الدردشة)$/i.test(String(v || '').trim()))
                ) || vis.some((n) => n.name === 'feed_table_view');
              if (exactAddFriendsBtn || isChatListScreen) {
                const tapTarget = exactAddFriendsBtn
                  ? { x: exactAddFriendsBtn.rect.cx, y: exactAddFriendsBtn.rect.cy }
                  : { x: Math.round(screenW * 0.815), y: Math.round(screenH * 0.077) };
                this.log('info', `[iPhone] شاشة المحادثات — النقر على زر إضافة الأصدقاء (${tapTarget.x}, ${tapTarget.y})...`);
                await sendIosTap(udid, tapTarget.x, tapTarget.y);
                await sleep(650);
                curNodes = (await fetchNodesSafe()).nodes;
                continue;
              }

              // 4. إذا كان داخل بروفايل أو محادثة مفتوحة أو شاشة أخرى: تراجع للخلف أو ارجع لتبويب Chat
              const subProfile = inspectIosProfilePage(curNodes, screenW, screenH);
              if ((subProfile.isUppProfile || subProfile.isErrorProfile) && subProfile.closeProfileTap) {
                this.log('info', '[iPhone] إغلاق البروفايل أثناء الاسترداد...');
                await sendIosTap(udid, subProfile.closeProfileTap.x, subProfile.closeProfileTap.y);
                await sleep(500);
                curNodes = (await fetchNodesSafe()).nodes;
                continue;
              }

              const chatTab = vis.find(
                (n) =>
                  n.rect.cy > screenH * 0.88 &&
                  /^(chat|chats|ngs_chat)$/i.test(`${n.label} ${n.name}`.replace(/_tab$/i, '').trim())
              );
              if (chatTab) {
                this.log('info', '[iPhone] الانتقال إلى تبويب Chat...');
                await sendIosTap(udid, chatTab.rect.cx, chatTab.rect.cy);
                await sleep(550);
                curNodes = (await fetchNodesSafe()).nodes;
                continue;
              }

              const topLeftBackBtn = vis.find(
                (n) =>
                  n.rect.cx <= screenW * 0.22 &&
                  n.rect.cy >= screenH * 0.03 &&
                  n.rect.cy <= screenH * 0.14 &&
                  n.rect.w <= 90 &&
                  n.rect.h <= 90 &&
                  /back|close|dismiss|chevron|arrow|cancel/i.test(`${n.label} ${n.name}`)
              );
              if (topLeftBackBtn) {
                this.log('info', `[iPhone] النقر على زر الرجوع (${topLeftBackBtn.label || topLeftBackBtn.name})...`);
                await sendIosTap(udid, topLeftBackBtn.rect.cx, topLeftBackBtn.rect.cy);
                await sleep(550);
              } else {
                const curApp = await getIosActiveAppFast(udid);
                if (curApp && curApp !== 'com.toyopagroup.picaboo') {
                  this.log('warn', `[iPhone] خرج إلى ${curApp} — إعادة فتح Snapchat...`);
                  await launchIosSnapchat(udid);
                  await sleep(1400);
                } else {
                  const hasBottomBar = vis.some((n) => n.rect.cy > screenH * 0.88 && n.rect.h < 90);
                  const hint = vis
                    .filter((n) => n.rect.cy > 45)
                    .map((n) => (n.label || n.name || '').trim())
                    .filter(Boolean)
                    .slice(0, 4)
                    .join(' | ');
                  if (hasBottomBar) {
                    const chatX = Math.round(screenW * 0.31);
                    const chatY = Math.round(screenH * 0.93);
                    this.log('info', `[iPhone] شاشة تبويب رئيسي (${hint || '...'}) — النقر على تبويب Chat (${chatX}, ${chatY})...`);
                    await sendIosTap(udid, chatX, chatY);
                    await sleep(600);
                  } else {
                    this.log('info', `[iPhone] شاشة غير معروفة (${hint || '...'}) — التراجع للخلف للعودة...`);
                    await sendIosKey(udid, 'KEYCODE_BACK');
                    await sleep(550);
                  }
                }
              }
              curNodes = (await fetchNodesSafe()).nodes;
            }

            if (!isIosRecentFriendsScreen(curNodes)) {
              throw new Error('تعذر العودة التلقائية إلى قائمة Recent Friends من المحادثات — افتح Recent Friends وأعد التشغيل.');
            }

            // 4. بعد العودة لـ Recent Friends: اسحب للأسفل 17 مرة، وإذا ظهر View More انقر عليه وتوقف عن السحب
            this.log('info', '[iPhone] تمت العودة لـ Recent Friends — السحب للأسفل (17 سحبة) والبحث عن View More...');
            for (let s = 1; s <= 17; s++) {
              if (await this._waitIfPausedOrStopping()) break;
              await sendIosSwipe(
                udid,
                Math.round(screenW * 0.21),
                Math.round(screenH * 0.76),
                Math.round(screenW * 0.21),
                Math.round(screenH * 0.26),
                210
              );
              await sleep(280);
              if (s % 4 === 0 || s === 17) {
                const checkNodes = (await fetchNodesSafe()).nodes;
                const vm = findIosViewMoreButton(checkNodes, screenW, screenH);
                if (vm) {
                  this.log('info', `[iPhone] تم رصد "${vm.label}" عند السحبة ${s} — النقر عليه وإكمال الإزالة...`);
                  await sendIosTap(udid, vm.x, vm.y);
                  await sleep(750);
                  break;
                }
              }
            }
            cachedNodes = null;
            continue;
          }
          cachedNodes = curNodes;
        }

        const { candidates, hasRecentlyHeader, reachedNextSection } = findIosRecentlyAddedCandidates(
          cachedNodes,
          screenW,
          screenH,
          visitedKeys
        );
        const viewMoreBtn = findIosViewMoreButton(cachedNodes, screenW, screenH);

        // ════ لا يوجد مرشحون → انقر View More إن وجد، أو scroll للأسفل/الأعلى ════
        if (candidates.length === 0) {
          cachedNodes = null;
          if (viewMoreBtn) {
            viewMoreTapCount += 1;
            consecutiveEmpty = 0;
            lastEarlyScrollKey = '';
            this.log('info', `[iPhone] تم رصد زر "${viewMoreBtn.label}" بالأسفل — جاري النقر لعرض المزيد (${viewMoreTapCount})...`);
            await sendIosTap(udid, viewMoreBtn.x, viewMoreBtn.y);
            await sleep(750);
            continue;
          }
          if ((reachedNextSection && scrollCount > 0) || consecutiveEmpty >= 2) {
            if (removedInPass > 0 && scrollCount > 0) {
              this.log('info', `[iPhone] اكتمل النزول — الصعود بلطف لأعلى القائمة لإكمال الإزالة (أُزيل ${removedInPass} في هذه الجولة)...`);
              for (let s = 0; s < 4; s++) {
                await sendIosSwipe(
                  udid,
                  Math.round(screenW * 0.21),
                  Math.round(screenH * 0.48),
                  Math.round(screenW * 0.21),
                  Math.round(screenH * 0.70),
                  320
                );
                await sleep(420);
                const check = await fetchRawIosSourceNodes(udid).catch(() => null);
                if (check?.nodes) {
                  const res = findIosRecentlyAddedCandidates(check.nodes, screenW, screenH, visitedKeys);
                  if (res.candidates.length > 0) {
                    cachedNodes = check.nodes;
                    break;
                  }
                }
              }
              removedInPass = 0;
              consecutiveEmpty = 0;
              continue;
            }
            this.log('info', reachedNextSection ? 'تم الوصول إلى نهاية قائمة RECENT FRIENDS.' : 'لا توجد ملفات جديدة أخرى في القائمة.');
            break;
          }
          if (settings.maxScrolls > 0 && scrollCount >= settings.maxScrolls) {
            this.log('info', `تم الوصول إلى الحد الأقصى للتمرير (${settings.maxScrolls}).`);
            break;
          }
          consecutiveEmpty += 1;
          scrollCount += 1;
          this.log('info', `تمرير قائمة الآيفون للأسفل (${scrollCount}/${settings.maxScrolls})...`);
          // من الـ capture: swipe X=~91 من y=708 إلى y=541
          await sendIosSwipe(
            udid,
            Math.round(screenW * 0.21),
            Math.round(screenH * 0.76),
            Math.round(screenW * 0.21),
            Math.round(screenH * 0.58),
            260
          );
          await sleep(500);
          continue;
        }

        consecutiveEmpty = 0;

        // ════ الخطوة 1: نقر Avatar لفتح صفحة البروفايل ════
        const target = candidates[0];

        // إذا وصل مستوى النقر للأسفل (≥ 70% من الشاشة)، انقر View More إن وجد أو اسحب للأعلى قليلاً ثم أكمل من الأعلى
        if (
          target.tapY >= Math.round(screenH * 0.70) &&
          (settings.maxScrolls <= 0 || scrollCount < settings.maxScrolls) &&
          lastEarlyScrollKey !== target.key
        ) {
          if (viewMoreBtn) {
            lastEarlyScrollKey = '';
            viewMoreTapCount += 1;
            consecutiveEmpty = 0;
            cachedNodes = null;
            this.log('info', `[iPhone] وصل النقر للأسفل مع وجود زر "${viewMoreBtn.label}" — جاري النقر عليه (${viewMoreTapCount})...`);
            await sendIosTap(udid, viewMoreBtn.x, viewMoreBtn.y);
            await sleep(750);
            continue;
          }
          if (!reachedNextSection) {
            lastEarlyScrollKey = target.key;
            scrollCount += 1;
            cachedNodes = null;
            this.log('info', `[iPhone] وصل النقر لأسفل الشاشة (y=${target.tapY}) — سحب للأعلى قليلاً للإكمال (${scrollCount}/${settings.maxScrolls})...`);
            await sendIosSwipe(
              udid,
              Math.round(screenW * 0.21),
              Math.round(screenH * 0.74),
              Math.round(screenW * 0.21),
              Math.round(screenH * 0.46),
              260
            );
            await sleep(450);
            continue;
          }
        }

        visitedKeys.add(target.key);
        this.inspectedCount += 1;
        this.currentTarget = target.displayName || target.subtext || 'Profile';

        const learned = loadSnapchatCleanupStore().learnedPoints;
        const tapX = learned?.avatarTapX ?? target.tapX;

        this.log('info', `[iPhone] فتح ملف: ${target.displayName}${target.subtext ? ` (${target.subtext})` : ''}`);
        await sendIosTap(udid, tapX, target.tapY);
        await sleep(400);

        if (await this._waitIfPausedOrStopping()) break;

        // ════ قراءة صفحة البروفايل ════
        const { nodes: profileNodes } = await fetchNodesSafe();
        const profile = inspectIosProfilePage(profileNodes, screenW, screenH);
        const finalName = profile.name && profile.name !== 'Unknown' ? profile.name : target.displayName;
        const finalUsername = profile.username || target.subtext || '';
        this.currentTarget = finalUsername ? `${finalName} (${finalUsername})` : finalName;

        // دالة BACK ذكية: تتحقق أن زر العودة غير مغطى بنافذة/تأثير قبل النقر وتنتظر ثم تعيد الفحص للتأكد من العودة
        const goBack = async () => {
          cachedNodes = null;
          for (let attempt = 0; attempt < 3; attempt++) {
            if (this._stopRequested) return;
            let cur = null;
            try {
              cur = (await fetchNodesSafe()).nodes;
            } catch {
              cur = null;
            }

            if (cur && isIosRecentFriendsScreen(cur)) {
              cachedNodes = cur;
              return;
            }

            // هل توجد نافذة منبثقة/تنبيه تغطي زر العودة؟ أزلها أولاً وانتظر قبل النقر على العودة
            const overlayBtn = (cur || []).find(
              (n) =>
                n &&
                n.visible !== false &&
                n.rect &&
                n.rect.cy > screenH * 0.35 &&
                /^(cancel|done|close|ok|dismiss|إلغاء|تم|إغلاق|موافق)$/i.test(`${n.label || n.name}`.trim())
            );
            if (overlayBtn) {
              this.log('info', `[iPhone] زر العودة مغطى بنافذة (${overlayBtn.label || overlayBtn.name}) — إغلاقها والانتظار...`);
              await sendIosTap(udid, overlayBtn.rect.cx, overlayBtn.rect.cy);
              await sleep(500);
              continue;
            }

            const refreshedProfile = cur ? inspectIosProfilePage(cur, screenW, screenH) : null;
            const closeTap = refreshedProfile?.closeProfileTap || (attempt > 0 ? profile.closeProfileTap : null);
            if (!closeTap) {
              this.log('info', '[iPhone] زر العودة غير ظاهر/مغطى حالياً — انتظار ثم إعادة الفحص...');
              await sleep(550);
              continue;
            }

            await sendIosTap(udid, closeTap.x, closeTap.y);
            await sleep(450);
          }
        };

        let removeTriggerBtn = profile.addedProfileTap || null;

        // لم يظهر ADDED ولا SNAP → تخطي
        if (!removeTriggerBtn && !profile.hasSnapButton) {
          this.skippedCount += 1;
          this.log('info', `تخطي ${this.currentTarget} — لم يظهر زر ADDED (${profile.subscribeBtnState || 'صديق/غير مضاف'}).`);
          await goBack();
          continue;
        }

        // SNAP بدون ADDED مباشر → 3-dots menu
        if (!removeTriggerBtn && profile.hasSnapButton) {
          const threeDotsTap = profile.threeDotsTap || learned?.threeDots || null;
          if (!threeDotsTap) {
            this.skippedCount += 1;
            this.log('warn', `تعذر العثور على زر ADDED أو الثلاث نقاط لـ ${this.currentTarget} — يمكنك تعليمه عبر التسجيل.`);
            await goBack();
            continue;
          }
          await sendIosTap(udid, threeDotsTap.x, threeDotsTap.y);
          await sleep(400);
          if (await this._waitIfPausedOrStopping()) break;
          const { nodes: menuNodes } = await fetchRawIosSourceNodes(udid);
          removeTriggerBtn = findIosAddedMenuButton(menuNodes, screenH) || learned?.addedBtn || null;
        }

        if (!removeTriggerBtn) {
          this.skippedCount += 1;
          this.log('warn', `لم يظهر زر ADDED لـ ${this.currentTarget} — تم التخطي.`);
          await goBack();
          continue;
        }

        // وضع الفحص فقط
        if (settings.dryRun) {
          this.removedCount += 1;
          this.log('success', `[فحص فقط · iPhone] تم رصد ADDED لـ: ${this.currentTarget}`);
          const store = loadSnapchatCleanupStore();
          store.removedHistory.unshift({
            id: crypto.randomUUID(),
            name: finalName,
            username: finalUsername,
            serial: udid,
            removedAt: new Date().toISOString(),
            dryRun: true
          });
          saveSnapchatCleanupStore(store);
          await goBack();
          continue;
        }

        this.log('info', `[iPhone] تم رصد ADDED عند ${this.currentTarget} — جاري النقر للإزالة...`);

        // ════ الخطوة 2: نقر ADDED وحده (نقرة سريعة) ════
        await sendIosTap(udid, removeTriggerBtn.x, removeTriggerBtn.y);
        await sleep(350);
        if (await this._waitIfPausedOrStopping()) break;

        // ════ الخطوة 3: قبول نافذة REMOVE / YES عبر WDA Alert السريع أو النقر الذكي ════
        let alertHandled = false;
        try {
          const alertRes = await acceptIosAlert(udid);
          if (alertRes.ok && alertRes.hasAlert) {
            alertHandled = true;
          }
        } catch {
          // Continue to fallback tap
        }

        if (!alertHandled) {
          if (cachedYesBtn) {
            await sendIosTap(udid, cachedYesBtn.x, cachedYesBtn.y);
            await sleep(300);
          } else {
            const { nodes: confirmNodes } = await fetchNodesSafe();
            const yesBtn = findIosConfirmYesButton(confirmNodes);
            if (!yesBtn) {
              this.skippedCount += 1;
              this.log('warn', `لم تظهر نافذة REMOVE / YES لـ ${this.currentTarget} — تم التراجع.`);
              await goBack();
              continue;
            }
            cachedYesBtn = { x: yesBtn.x, y: yesBtn.y };
            try {
              const curStore = loadSnapchatCleanupStore();
              curStore.learnedPoints = { ...(curStore.learnedPoints || {}), yesBtn: cachedYesBtn };
              saveSnapchatCleanupStore(curStore);
            } catch {
              // ignore
            }
            await sendIosTap(udid, yesBtn.x, yesBtn.y);
            await sleep(300);
          }
        }
        if (await this._waitIfPausedOrStopping()) break;

        // ════ الخطوة 4: BACK واحد فقط للعودة للقائمة ════
        await goBack();

        this.removedCount += 1;
        removedInPass += 1;
        const store = loadSnapchatCleanupStore();
        store.removedHistory.unshift({
          id: crypto.randomUUID(),
          name: finalName,
          username: finalUsername,
          serial: udid,
          removedAt: new Date().toISOString(),
          dryRun: false
        });
        saveSnapchatCleanupStore(store);
        this.log('success', `[iPhone] تمت إزالة الطلب المعلّق: ${this.currentTarget} (الإجمالي: ${this.removedCount})`);

        consecutiveErrors = 0;
        skipNextActiveCheck = true;
        const settleMs = settings.delaySeconds > 0 ? Math.max(150, settings.delaySeconds * 1000) : 120;
        await sleep(settleMs);
        } catch (iterErr) {
          if (this._stopRequested) break;
          const msg = iterErr?.message || String(iterErr);
          const isFatal =
            /خرج الآيفون من Snapchat|Not authorized/i.test(msg);
          const isWdaIssue =
            /WebDriverAgent|WDA|timeout|aborted|ECONNREFUSED|ECONNRESET/i.test(msg);
          consecutiveErrors += 1;
          if (isFatal || consecutiveErrors >= 5) {
            throw iterErr;
          }
          if (isWdaIssue || consecutiveErrors >= 2) {
            const restartProcess = consecutiveErrors >= 3;
            this.log(
              'warn',
              `[iPhone] تعثر في WDA (${msg}) — إعادة تنشيط الجلسة${restartProcess ? ' وتشغيل WDA' : ''} تلقائياً (${consecutiveErrors}/4)...`
            );
            await recoverIosWdaSession(udid, { restartProcess }).catch(() => null);
          } else {
            this.log('warn', `[iPhone] فشل أو تعثر في الخطوة (${msg}) — قراءة الشاشة الحالية ومحاولة العودة (${consecutiveErrors}/4)...`);
          }
          cachedNodes = null;
          skipNextActiveCheck = false;
          await sleep(1000);
        }
      }

      this.status = this._stopRequested ? 'idle' : 'completed';
      this.finishedAt = new Date().toISOString();
      this.currentTarget = '';
      this.log(
        this._stopRequested ? 'warn' : 'success',
        this._stopRequested
          ? `تم إيقاف الأتمتة يدويًا. أُزيل ${this.removedCount} حساب.`
          : `اكتملت الأتمتة! فُحص ${this.inspectedCount} وأُزيل ${this.removedCount} (تم تخطي ${this.skippedCount}).`
      );
    } catch (err) {
      this.status = 'error';
      this.lastError = err?.message || 'Unknown error';
      this.finishedAt = new Date().toISOString();
      this.currentTarget = '';
      this.log('error', `توقف خطأ (iPhone): ${this.lastError}`);
    }
  }

  async _returnToRecentlyAdded(serial, hints = {}) {
    let triedDone = false;
    let triedCloseProfile = false;
    let landingScreen = 'unknown';
    const screenW = hints.screenW || 1080;
    const screenH = hints.screenH || 2400;

    for (let step = 0; step < 8; step++) {
      if (this._stopRequested) break;
      const focus = await getCurrentFocusFast(serial);
      if (focus && !focus.startsWith('com.snapchat.android')) {
        this.log('warn', `[SmartNav] خارج سناب شات (${focus}) — الرجوع للتطبيق...`);
        await sendAndroidKey(serial, 'KEYCODE_BACK');
        await sleep(550);
        continue;
      }

      const layout = await this._fetchRawLayout(serial);
      const nav = findMenuDoneOrProfileClose(layout);
      const classified = classifyAndroidSnapchatScreen(layout, screenW, screenH);

      if (step === 0) {
        if (classified.screen === 'recent_friends' || nav.hasRecentlyHeader) landingScreen = 'list';
        else if (nav.doneTap) landingScreen = 'menu';
        else if (nav.closeProfileTap || classified.screen === 'profile') landingScreen = 'profile';
        else landingScreen = classified.screen;
      }

      if (classified.screen === 'recent_friends' || nav.hasRecentlyHeader) {
        return { ok: true, layout, landingScreen };
      }

      if (nav.doneTap && !triedDone) {
        triedDone = true;
        const closeTap = nav.closeProfileTap || hints.knownCloseProfileTap || null;
        if (closeTap && !triedCloseProfile) {
          triedCloseProfile = true;
          await sendAndroidActionSequence(serial, [
            { type: 'tap', x: nav.doneTap.x, y: nav.doneTap.y },
            { type: 'sleepMs', ms: 300 },
            { type: 'tap', x: closeTap.x, y: closeTap.y }
          ]);
          await sleep(400);
        } else {
          await sendAndroidTap(serial, nav.doneTap.x, nav.doneTap.y);
          await sleep(380);
        }
        continue;
      }

      if (nav.closeProfileTap && !triedCloseProfile && !nav.doneTap) {
        triedCloseProfile = true;
        await sendAndroidTap(serial, nav.closeProfileTap.x, nav.closeProfileTap.y);
        await sleep(400);
        continue;
      }

      this.log('info', `[SmartNav] الشاشة الحالية: ${classified.reason} (${classified.screen}) — جاري العودة...`);
      if (classified.tapTarget) {
        await sendAndroidTap(serial, classified.tapTarget.x, classified.tapTarget.y);
        await sleep(550);
      } else {
        await sendAndroidKey(serial, 'KEYCODE_BACK');
        await sleep(480);
      }
    }
    return { ok: false, layout: null, landingScreen };
  }

  async _runLoop(serial, settings) {
    const visitedKeys = new Set();
    let scrollCount = 0;
    let consecutiveEmpty = 0;
    let cachedListLayout = null;
    let skipNextFocusCheck = false;
    let sessionUppAddedBtn = null;
    let sessionUppDoneBtn = null;
    let sessionPostYesMode = null;

    try {
      const devStatus = await getAndroidStatus(serial);
      const screenW = devStatus.width || 1080;
      const screenH = devStatus.height || 2400;

      const initialFocus = devStatus.currentFocus || '';
      if (!initialFocus.startsWith('com.snapchat.android')) {
        throw new Error(
          `Ø§Ù„Ø´Ø§Ø´Ø© Ø§Ù„Ø­Ø§Ù„ÙŠØ© Ù„ÙŠØ³Øª Ø¯Ø§Ø®Ù„ Snapchat (${initialFocus || 'ØºÙŠØ± Ù…Ø¹Ø±ÙˆÙ'}). Ø§ÙØªØ­ Ù‚Ø§Ø¦Ù…Ø© RECENTLY ADDED Ø¯Ø§Ø®Ù„ ØªØ·Ø¨ÙŠÙ‚ Ø³Ù†Ø§Ø¨ Ø´Ø§Øª Ø«Ù… Ø£Ø¹Ø¯ Ø§Ù„ØªØ´ØºÙŠÙ„.`
        );
      }

      const fetchNodesSafe = async () => {
        for (let attempt = 1; attempt <= 2; attempt++) {
          try {
            return await fetchRawIosSourceNodes(udid, { timeoutMs: attempt === 1 ? 8000 : 12000 });
          } catch (err) {
            const isTransient =
              err?.name === 'AbortError' ||
              err?.name === 'TimeoutError' ||
              /aborted|timeout|ETIMEDOUT|ECONNRESET|ECONNREFUSED/i.test(err?.message || '');
            if (!isTransient || this._stopRequested) throw err;
            if (attempt === 2) {
              throw new Error(
                'تأخر استجابة WDA لقراءة الشاشة (/source) — أعد تشغيل WebDriverAgent على الآيفون إذا استمر التجمّد.'
              );
            }
            this.log('warn', '[iPhone] تأخر استجابة WDA — إعادة تنشيط جلسة WDA والمحاولة (1/1)...');
            await recoverIosWdaSession(udid).catch(() => null);
            await sleep(1000);
          }
        }
      };

      while (!this._stopRequested && (settings.maxRemovePerRun <= 0 || this.removedCount < settings.maxRemovePerRun)) {
        if (await this._waitIfPausedOrStopping()) break;

        if (!cachedListLayout) {
          if (skipNextFocusCheck) {
            skipNextFocusCheck = false;
          } else {
            const focus = await getCurrentFocusFast(serial);
            if (focus && !focus.startsWith('com.snapchat.android')) {
              this.log('warn', `ØªÙ… Ø§Ù„Ø®Ø±ÙˆØ¬ Ù…Ù† Ø³Ù†Ø§Ø¨ Ø´Ø§Øª Ø¥Ù„Ù‰ (${focus}) â€” Ø¬Ø§Ø±ÙŠ Ø§Ù„Ø±Ø¬ÙˆØ¹ ØªÙ„Ù‚Ø§Ø¦ÙŠÙ‹Ø§...`);
              await sendAndroidKey(serial, 'KEYCODE_BACK');
              await sleep(500);
              const recheck = await getCurrentFocusFast(serial);
              if (recheck && !recheck.startsWith('com.snapchat.android')) {
                throw new Error(`ØªÙˆÙ‚Ù Ù„Ù„Ø­Ù…Ø§ÙŠØ©: Ø§Ù„Ù‡Ø§ØªÙ Ø®Ø±Ø¬ Ù…Ù† Snapchat Ø¥Ù„Ù‰ ${recheck}.`);
              }
            }
          }
          cachedListLayout = await this._fetchRawLayout(serial);
        } else {
          skipNextFocusCheck = false;
        }

        let listLayout = cachedListLayout;
        const listScreen = classifyAndroidSnapchatScreen(listLayout, screenW, screenH);
        if (listScreen.screen !== 'recent_friends') {
          this.log('warn', `[SmartNav] الشاشة ليست Recently Added (${listScreen.reason}) — جاري العودة التلقائية...`);
          const rec = await this._returnToRecentlyAdded(serial, { screenW, screenH });
          if (!rec.ok || !rec.layout) {
            throw new Error(`تعذر العودة التلقائية إلى قائمة Recently Added (آخر شاشة: ${listScreen.reason}).`);
          }
          listLayout = rec.layout;
          cachedListLayout = rec.layout;
        }

        const { candidates, reachedNextSection } = findRecentlyAddedCandidates(
          listLayout,
          screenW,
          screenH,
          visitedKeys
        );

        if (candidates.length === 0) {
          cachedListLayout = null;
          if (reachedNextSection && scrollCount > 0) {
            this.log('info', 'ØªÙ… Ø§Ù„ÙˆØµÙˆÙ„ Ø¥Ù„Ù‰ Ù†Ù‡Ø§ÙŠØ© Ù‚Ø³Ù… RECENTLY ADDED.');
            break;
          }
          if (scrollCount >= settings.maxScrolls) {
            this.log('info', `ØªÙ… Ø§Ù„ÙˆØµÙˆÙ„ Ø¥Ù„Ù‰ Ø§Ù„Ø­Ø¯ Ø§Ù„Ø£Ù‚ØµÙ‰ Ù„Ù„ØªÙ…Ø±ÙŠØ± (${settings.maxScrolls}).`);
            break;
          }
          consecutiveEmpty += 1;
          if (consecutiveEmpty >= 3) {
            this.log('info', 'Ù„Ø§ ØªÙˆØ¬Ø¯ Ù…Ù„ÙØ§Øª Ø¬Ø¯ÙŠØ¯Ø© Ø£Ø®Ø±Ù‰ ÙÙŠ Ø§Ù„Ù‚Ø§Ø¦Ù…Ø©.');
            break;
          }

          scrollCount += 1;
          this.log('info', `ØªÙ…Ø±ÙŠØ± Ø§Ù„Ù‚Ø§Ø¦Ù…Ø© Ù„Ù„Ø£Ø³ÙÙ„ Ù„Ù„Ø¨Ø­Ø« Ø¹Ù† Ù…Ù„ÙØ§Øª Ø£Ø®Ø±Ù‰ (${scrollCount}/${settings.maxScrolls})...`);
          await sendAndroidSwipe(
            serial,
            Math.round(screenW * 0.5),
            Math.round(screenH * 0.68),
            Math.round(screenW * 0.5),
            Math.round(screenH * 0.33),
            240
          );
          await sleep(480);
          continue;
        }

        consecutiveEmpty = 0;
        const target = candidates[0];
        visitedKeys.add(target.key);
        this.inspectedCount += 1;
        this.currentTarget = target.displayName || target.subtext || 'Profile';

        const learned = loadSnapchatCleanupStore().learnedPoints;
        const tapX = learned?.avatarTapX ?? target.tapX;

        this.log('info', `ÙØªØ­ Ù…Ù„Ù: ${target.displayName}${target.subtext ? ` (${target.subtext})` : ''}`);
        await sendAndroidTap(serial, tapX, target.tapY);
        await sleep(450);

        if (await this._waitIfPausedOrStopping()) break;

        const afterFocus = await getCurrentFocusFast(serial);
        if (afterFocus && !afterFocus.startsWith('com.snapchat.android')) {
          this.skippedCount += 1;
          this.log('warn', `Ø§Ù„Ù†Ù‚Ø± ÙØªØ­ ØªØ·Ø¨ÙŠÙ‚Ù‹Ø§ Ø®Ø§Ø±Ø¬ÙŠÙ‹Ø§ (${afterFocus}) â€” ØªÙ… Ø§Ù„Ø±Ø¬ÙˆØ¹ Ù„Ø³Ù†Ø§Ø¨ Ø´Ø§Øª ÙˆØªØ®Ø·ÙŠ Ø§Ù„Ø¹Ù†ØµØ±.`);
          await sendAndroidKey(serial, 'KEYCODE_BACK');
          await sleep(550);
          continue;
        }

        const profileLayout = await this._fetchRawLayout(serial);
        const profile = inspectProfilePage(profileLayout, screenW, screenH);
        if (!profile.isProfilePage && !profile.isUppProfile) {
          this.skippedCount += 1;
          const wrongScreen = classifyAndroidSnapchatScreen(profileLayout, screenW, screenH);
          this.log('warn', `[SmartNav] النقرة لم تفتح البروفايل (${wrongScreen.reason}) — جاري العودة للقائمة...`);
          const rec = await this._returnToRecentlyAdded(serial, { screenW, screenH });
          if (rec.ok && rec.layout) {
            cachedListLayout = rec.layout;
            skipNextFocusCheck = true;
          } else {
            cachedListLayout = null;
          }
          continue;
        }
        const finalName = profile.name && profile.name !== 'Unknown' ? profile.name : target.displayName;
        const finalUsername = profile.username || target.subtext || '';
        this.currentTarget = finalUsername ? `${finalName} (${finalUsername})` : finalName;

        if (!profile.hasSnapButton) {
          this.skippedCount += 1;
          this.log('info', `ØªØ®Ø·ÙŠ ${this.currentTarget} â€” Ù„Ù… ÙŠØ¸Ù‡Ø± Ø²Ø± SNAP (ØºØ§Ù„Ø¨Ù‹Ø§ ØµØ¯ÙŠÙ‚ Ù…Ù‚Ø¨ÙˆÙ„).`);
          if (profile.closeProfileTap) {
            await sendAndroidTap(serial, profile.closeProfileTap.x, profile.closeProfileTap.y);
          } else {
            await sendAndroidKey(serial, 'KEYCODE_BACK');
          }
          await sleep(320);
          continue;
        }

        this.log('info', `ØªÙ… Ø±ØµØ¯ Ø²Ø± SNAP Ø¹Ù†Ø¯ ${this.currentTarget} â€” Ù„Ù… ÙŠØ³ØªØ¬Ø¨ Ù„Ù„Ø·Ù„Ø¨. Ø¬Ø§Ø±ÙŠ Ø§Ù„ØªÙ†ÙÙŠØ°...`);

        const threeDotsTap = profile.threeDotsTap || learned?.threeDots || null;
        if (!threeDotsTap) {
          this.skippedCount += 1;
          this.log('warn', `ØªØ¹Ø°Ø± Ø§Ù„Ø¹Ø«ÙˆØ± Ø¹Ù„Ù‰ Ø²Ø± Ø§Ù„Ø«Ù„Ø§Ø« Ù†Ù‚Ø§Ø· (â‹®) Ù„Ù€ ${this.currentTarget} â€” ÙŠÙ…ÙƒÙ†Ùƒ ØªØ¹Ù„ÙŠÙ…Ù‡ Ø¹Ø¨Ø± Ø§Ù„ØªØ³Ø¬ÙŠÙ„.`);
          if (profile.closeProfileTap) {
            await sendAndroidTap(serial, profile.closeProfileTap.x, profile.closeProfileTap.y);
          } else {
            await sendAndroidKey(serial, 'KEYCODE_BACK');
          }
          await sleep(320);
          continue;
        }

        const applyReturnNav = (navRes) => {
          if (navRes?.ok && navRes.layout) {
            cachedListLayout = navRes.layout;
            skipNextFocusCheck = true;
          } else {
            cachedListLayout = null;
          }
        };

        // Ø¯Ø§Ø¦Ù…Ø§Ù‹ Ù†Ù‚Ø± 3-dotsØŒ Ø«Ù… Ù‚Ø±Ø§Ø¡Ø© Ø§Ù„Ø´Ø§Ø´Ø©ØŒ Ø«Ù… ADDEDØŒ Ø«Ù… Ù‚Ø±Ø§Ø¡Ø© YES ÙØ¹Ù„ÙŠØ§Ù‹
        // (Ø§Ù„Ù€ fast path Ø§Ù„Ù‚Ø¯ÙŠÙ… ÙƒØ§Ù† ÙŠØ¬Ù…Ø¹ ÙƒÙ„ Ø´ÙŠØ¡ Ø¨Ø¯ÙˆÙ† ØªØ­Ù‚Ù‚ ÙÙŠØ³Ø¨Ø¨ Ù†Ù‚Ø± Ø®Ø§Ø·Ø¦ ÙˆØ¹ÙˆØ¯Ø© Ù„Ù„Ø®Ù„Ù)
        const fastAddedBtn = learned?.addedBtn || (profile.isUppProfile ? sessionUppAddedBtn : null);

        await sendAndroidTap(serial, threeDotsTap.x, threeDotsTap.y);
        await sleep(500);

        if (await this._waitIfPausedOrStopping()) break;

        const menuLayout = await this._fetchRawLayout(serial);
        const addedBtn = fastAddedBtn || findAddedMenuButton(menuLayout, screenH) || null;
        const menuNav = findMenuDoneOrProfileClose(menuLayout);

        if (profile.isUppProfile && addedBtn?.isSwitchRow) {
          sessionUppAddedBtn = addedBtn;
          if (menuNav.doneTap) sessionUppDoneBtn = menuNav.doneTap;
        }

        if (!addedBtn) {
          this.skippedCount += 1;
          this.log('warn', `Ù„Ù… ÙŠØ¸Ù‡Ø± Ø²Ø± ADDED/Ø¥Ù„ØºØ§Ø¡ Ø§Ù„Ø¥Ø¶Ø§ÙØ© ÙÙŠ Ø§Ù„Ù‚Ø§Ø¦Ù…Ø© Ù„Ù€ ${this.currentTarget} â€” ØªÙ… Ø§Ù„ØªØ®Ø·ÙŠ.`);
          applyReturnNav(
            await this._returnToRecentlyAdded(serial, { knownCloseProfileTap: profile.closeProfileTap })
          );
          continue;
        }

        if (settings.dryRun) {
          this.removedCount += 1;
          this.log('success', `[ÙØ­Øµ ÙÙ‚Ø·] Ø¬Ø§Ù‡Ø² Ù„Ø¥Ù„ØºØ§Ø¡ Ø§Ù„Ø·Ù„Ø¨ Ù„Ù€: ${this.currentTarget}`);
          const store = loadSnapchatCleanupStore();
          store.removedHistory.unshift({
            id: crypto.randomUUID(),
            name: finalName,
            username: finalUsername,
            serial,
            removedAt: new Date().toISOString(),
            dryRun: true
          });
          saveSnapchatCleanupStore(store);
          applyReturnNav(
            await this._returnToRecentlyAdded(serial, { knownCloseProfileTap: profile.closeProfileTap })
          );
          continue;
        }

        // Ù†Ù‚Ø± ADDED ÙˆØ­Ø¯Ù‡ Ø«Ù… Ù‚Ø±Ø§Ø¡Ø© Ø§Ù„Ø´Ø§Ø´Ø© Ù„Ù„ØªØ£ÙƒØ¯ Ù…Ù† Ø¸Ù‡ÙˆØ± Ù†Ø§ÙØ°Ø© YES/REMOVE
        await sendAndroidTap(serial, addedBtn.x, addedBtn.y);
        await sleep(950);
        if (await this._waitIfPausedOrStopping()) break;

        const confirmLayout = await this._fetchRawLayout(serial);
        const yesBtn = findConfirmYesButton(confirmLayout);
        if (!yesBtn) {
          this.skippedCount += 1;
          this.log('warn', `Ù„Ù… ØªØ¸Ù‡Ø± Ù†Ø§ÙØ°Ø© Ø§Ù„ØªØ£ÙƒÙŠØ¯ (YES) Ù„Ù€ ${this.currentTarget} â€” ØªÙ… Ø§Ù„ØªØ±Ø§Ø¬Ø¹.`);
          applyReturnNav(
            await this._returnToRecentlyAdded(serial, { knownCloseProfileTap: profile.closeProfileTap })
          );
          continue;
        }
        await sendAndroidTap(serial, yesBtn.x, yesBtn.y);
        await sleep(450);

        if (await this._waitIfPausedOrStopping()) break;

        this.removedCount += 1;
        const store = loadSnapchatCleanupStore();
        store.removedHistory.unshift({
          id: crypto.randomUUID(),
          name: finalName,
          username: finalUsername,
          serial,
          removedAt: new Date().toISOString(),
          dryRun: false
        });
        saveSnapchatCleanupStore(store);
        this.log('success', `ØªÙ…Øª Ø¥Ø²Ø§Ù„Ø© Ø§Ù„Ø·Ù„Ø¨ Ø§Ù„Ù…Ø¹Ù„Ù‘Ù‚: ${this.currentTarget} (Ø§Ù„Ø¥Ø¬Ù…Ø§Ù„ÙŠ: ${this.removedCount})`);

        const navRes = await this._returnToRecentlyAdded(serial, {
          knownCloseProfileTap: profile.closeProfileTap
        });
        if (!sessionPostYesMode && profile.isUppProfile && navRes.landingScreen !== 'unknown') {
          sessionPostYesMode = navRes.landingScreen;
        }
        applyReturnNav(navRes);

        const settleMs = settings.delaySeconds > 0 ? Math.max(150, settings.delaySeconds * 1000) : 120;
        await sleep(settleMs);
      }

      this.status = this._stopRequested ? 'idle' : 'completed';
      this.finishedAt = new Date().toISOString();
      this.currentTarget = '';
      this.log(
        this._stopRequested ? 'warn' : 'success',
        this._stopRequested
          ? `ØªÙ… Ø¥ÙŠÙ‚Ø§Ù Ø§Ù„Ø£ØªÙ…ØªØ© ÙŠØ¯ÙˆÙŠÙ‹Ø§. Ø£ÙØ²ÙŠÙ„ ${this.removedCount} Ø­Ø³Ø§Ø¨.`
          : `Ø§ÙƒØªÙ…Ù„Øª Ø§Ù„Ø£ØªÙ…ØªØ©! ÙÙØ­Øµ ${this.inspectedCount} ÙˆØ£ÙØ²ÙŠÙ„ ${this.removedCount} (ØªÙ… ØªØ®Ø·ÙŠ ${this.skippedCount}).`
      );
    } catch (err) {
      this.status = 'error';
      this.finishedAt = new Date().toISOString();
      this.lastError = err?.message || 'Unknown Snapchat automation error';
      this.log('error', `Ø®Ø·Ø£ ÙÙŠ Ø§Ù„Ø£ØªÙ…ØªØ©: ${this.lastError}`);
    }
  }
}

export const snapchatCleanup = new SnapchatCleanupRunner();
