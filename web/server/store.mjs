import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.resolve(__dirname, '..', 'data');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
export const PROFILE_DIR = path.join(DATA_DIR, 'fb-profile');
export const STORE_FILE = path.join(DATA_DIR, 'campaign.json');
export const WORKSPACES_DIR = path.join(DATA_DIR, 'workspaces');
export const WORKSPACES_INDEX_FILE = path.join(DATA_DIR, 'workspaces.json');

export const MIN_DELAY_SECONDS = 10;
export const DEFAULT_DELAY_SECONDS = 15;

export const DEFAULT_FRIEND_SETTINGS = {
  targetCountPerRun: 20,
  dailyLimit: 40,
  delayMinSeconds: 12,
  delayMaxSeconds: 24,
  breakAfterCount: 10,
  breakDurationSeconds: 120,
  scheduleEnabled: false,
  scheduleTime: '09:00',
  lastScheduledRunDate: null,
  sourceMode: 'suggestions',
  sourceGroupUrl: '',
  searchQuery: '',
  minMutualFriends: 0,
  skipNoPhoto: false,
  skipSentBefore: true,
  includeKeywords: '',
  excludeKeywords: '',
  maxScrolls: 15
};

export const DEFAULT_COMMENT_SETTINGS = {
  targetCountPerRun: 15,
  dailyLimit: 35,
  delayMinSeconds: 15,
  delayMaxSeconds: 30,
  breakAfterCount: 8,
  breakDurationSeconds: 120,
  scheduleEnabled: false,
  scheduleMode: 'daily',
  scheduleTime: '11:00',
  scheduleDate: '',
  scheduleIntervalHours: 6,
  scheduleDurationDays: 0,
  scheduleStartDate: null,
  lastScheduledRunDate: null,
  lastScheduledRunAt: null,
  sourceMode: 'groups',
  useSelectedGroups: true,
  friendsFeedMode: true,
  customUrls: '',
  postsPerTarget: 2,
  templates: [
    '{مرحباً|أهلاً|تحياتي}، شكراً على المشاركة المفيدة!',
    'موضوع رائع جداً، بالتوفيق!'
  ],
  commentLink: '',
  rotationMode: 'round_robin',
  likeBeforeComment: true,
  skipCommentedBefore: true,
  skipSponsored: true,
  includeKeywords: '',
  excludeKeywords: '',
  maxScrolls: 15
};

export const DEFAULT_SOCIAL_SETTINGS = {
  platforms: 'both',
  caption: '',
  hashtags: '#fyp #viral #reels #trending',
  tiktokCaption: '',
  tiktokHashtags: '#fyp #viral #tiktok',
  instagramCaption: '',
  instagramHashtags: '#reels #instagram #trending',
  tiktokPrivacy: 'PUBLIC_TO_EVERYONE',
  tiktokAllowComments: true,
  tiktokAllowDuet: true,
  tiktokAllowStitch: true,
  tiktokHighQualityUpload: true,
  instagramPostType: 'reel',
  instagramShareToFeed: true,
  instagramShareToFacebook: true,
  instagramHighQualityUpload: true,
  instagramLocation: '',
  instagramDisableComments: false,
  instagramHideLikeCounts: false,
  delayBetweenPlatformsSeconds: 12,
  scheduleEnabled: false,
  scheduleTime: '14:00',
  lastScheduledRunDate: null,
  tiktokScheduleEnabled: false,
  tiktokScheduleTime: '14:00',
  tiktokLastScheduledRunDate: null,
  instagramScheduleEnabled: false,
  instagramScheduleTime: '15:00',
  instagramLastScheduledRunDate: null,
  omniDestinations: {
    tiktok: true,
    instagram: true,
    facebook: false,
    insta_fb: false,
    linkedin: false
  },
  omniCaption: '',
  omniHashtags: '#viral #trending #reels #video',
  omniCustomCaptionsEnabled: false,
  omniTiktokCaption: '',
  omniInstagramCaption: '',
  omniFacebookCaption: '',
  firstCommentEnabled: false,
  firstCommentText: '',
  firstCommentCustomEnabled: false,
  tiktokFirstComment: '',
  instagramFirstComment: '',
  facebookFirstComment: '',
  firstCommentDelaySeconds: 4,
  telegramEnabled: true,
  telegramBotToken: '9077481936:AAEoTsv7ko42Dbad27RE4PZ8Jxh8v1HTh9I',
  telegramChatId: '-1004376102638',
  telegramAutoPublish: true
};

export const ALGERIAN_WILAYAS = [
  { code: '01', nameAr: 'أدرار', nameFr: 'Adrar', searchKey: 'Adrar, Algeria' },
  { code: '02', nameAr: 'الشلف', nameFr: 'Chlef', searchKey: 'Chlef, Algeria' },
  { code: '03', nameAr: 'الأغواط', nameFr: 'Laghouat', searchKey: 'Laghouat, Algeria' },
  { code: '04', nameAr: 'أم البواقي', nameFr: 'Oum El Bouaghi', searchKey: 'Oum el Bouaghi, Algeria' },
  { code: '05', nameAr: 'باتنة', nameFr: 'Batna', searchKey: 'Batna, Algeria' },
  { code: '06', nameAr: 'بجاية', nameFr: 'Béjaïa', searchKey: 'Bejaia, Algeria' },
  { code: '07', nameAr: 'بسكرة', nameFr: 'Biskra', searchKey: 'Biskra, Algeria' },
  { code: '08', nameAr: 'بشار', nameFr: 'Béchar', searchKey: 'Bechar, Algeria' },
  { code: '09', nameAr: 'البليدة', nameFr: 'Blida', searchKey: 'Blida, Algeria' },
  { code: '10', nameAr: 'البويرة', nameFr: 'Bouira', searchKey: 'Bouira, Algeria' },
  { code: '11', nameAr: 'تمنراست', nameFr: 'Tamanrasset', searchKey: 'Tamanrasset, Algeria' },
  { code: '12', nameAr: 'تبسة', nameFr: 'Tébessa', searchKey: 'Tebessa, Algeria' },
  { code: '13', nameAr: 'تلمسان', nameFr: 'Tlemcen', searchKey: 'Tlemcen, Algeria' },
  { code: '14', nameAr: 'تيارت', nameFr: 'Tiaret', searchKey: 'Tiaret, Algeria' },
  { code: '15', nameAr: 'تيزي وزو', nameFr: 'Tizi Ouzou', searchKey: 'Tizi Ouzou, Algeria' },
  { code: '16', nameAr: 'الجزائر', nameFr: 'Alger', searchKey: 'Algiers, Algeria' },
  { code: '17', nameAr: 'الجلفة', nameFr: 'Djelfa', searchKey: 'Djelfa, Algeria' },
  { code: '18', nameAr: 'جيجل', nameFr: 'Jijel', searchKey: 'Jijel, Algeria' },
  { code: '19', nameAr: 'سطيف', nameFr: 'Sétif', searchKey: 'Setif, Algeria' },
  { code: '20', nameAr: 'سعيدة', nameFr: 'Saïda', searchKey: 'Saida, Algeria' },
  { code: '21', nameAr: 'سكيكدة', nameFr: 'Skikda', searchKey: 'Skikda, Algeria' },
  { code: '22', nameAr: 'سيدي بلعباس', nameFr: 'Sidi Bel Abbès', searchKey: 'Sidi Bel Abbes, Algeria' },
  { code: '23', nameAr: 'عنابة', nameFr: 'Annaba', searchKey: 'Annaba, Algeria' },
  { code: '24', nameAr: 'قالمة', nameFr: 'Guelma', searchKey: 'Guelma, Algeria' },
  { code: '25', nameAr: 'قسنطينة', nameFr: 'Constantine', searchKey: 'Constantine, Algeria' },
  { code: '26', nameAr: 'المدية', nameFr: 'Médéa', searchKey: 'Medea, Algeria' },
  { code: '27', nameAr: 'مستغانم', nameFr: 'Mostaganem', searchKey: 'Mostaganem, Algeria' },
  { code: '28', nameAr: 'المسيلة', nameFr: 'M\'Sila', searchKey: 'M\'Sila, Algeria' },
  { code: '29', nameAr: 'معسكر', nameFr: 'Mascara', searchKey: 'Mascara, Algeria' },
  { code: '30', nameAr: 'ورقلة', nameFr: 'Ouargla', searchKey: 'Ouargla, Algeria' },
  { code: '31', nameAr: 'وهران', nameFr: 'Oran', searchKey: 'Oran, Algeria' },
  { code: '32', nameAr: 'البيض', nameFr: 'El Bayadh', searchKey: 'El Bayadh, Algeria' },
  { code: '33', nameAr: 'إليزي', nameFr: 'Illizi', searchKey: 'Illizi, Algeria' },
  { code: '34', nameAr: 'برج بوعريريج', nameFr: 'Bordj Bou Arréridj', searchKey: 'Bordj Bou Arreridj, Algeria' },
  { code: '35', nameAr: 'بومرداس', nameFr: 'Boumerdès', searchKey: 'Boumerdes, Algeria' },
  { code: '36', nameAr: 'الطارف', nameFr: 'El Tarf', searchKey: 'El Tarf, Algeria' },
  { code: '37', nameAr: 'تندوف', nameFr: 'Tindouf', searchKey: 'Tindouf, Algeria' },
  { code: '38', nameAr: 'تيسمسيلت', nameFr: 'Tissemsilt', searchKey: 'Tissemsilt, Algeria' },
  { code: '39', nameAr: 'الوادي', nameFr: 'El Oued', searchKey: 'El Oued, Algeria' },
  { code: '40', nameAr: 'خنشلة', nameFr: 'Khenchela', searchKey: 'Khenchela, Algeria' },
  { code: '41', nameAr: 'سوق أهراس', nameFr: 'Souk Ahras', searchKey: 'Souk Ahras, Algeria' },
  { code: '42', nameAr: 'تيبازة', nameFr: 'Tipaza', searchKey: 'Tipaza, Algeria' },
  { code: '43', nameAr: 'ميلة', nameFr: 'Mila', searchKey: 'Mila, Algeria' },
  { code: '44', nameAr: 'عين الدفلى', nameFr: 'Aïn Defla', searchKey: 'Ain Defla, Algeria' },
  { code: '45', nameAr: 'النعامة', nameFr: 'Naâma', searchKey: 'Naama, Algeria' },
  { code: '46', nameAr: 'عين تموشنت', nameFr: 'Aïn Témouchent', searchKey: 'Ain Temouchent, Algeria' },
  { code: '47', nameAr: 'غرداية', nameFr: 'Ghardaïa', searchKey: 'Ghardaia, Algeria' },
  { code: '48', nameAr: 'غليزان', nameFr: 'Relizane', searchKey: 'Relizane, Algeria' },
  { code: '49', nameAr: 'تيميمون', nameFr: 'Timimoun', searchKey: 'Timimoun, Algeria' },
  { code: '50', nameAr: 'برج باجي مختار', nameFr: 'Bordj Badji Mokhtar', searchKey: 'Bordj Mokhtar, Algeria' },
  { code: '51', nameAr: 'أولاد جلال', nameFr: 'Ouled Djellal', searchKey: 'Ouled Djellal, Algeria' },
  { code: '52', nameAr: 'بني عباس', nameFr: 'Béni Abbès', searchKey: 'Beni Abbes, Algeria' },
  { code: '53', nameAr: 'عين صالح', nameFr: 'In Salah', searchKey: 'In Salah, Algeria' },
  { code: '54', nameAr: 'عين قزام', nameFr: 'In Guezzam', searchKey: 'I-N-Guezzâm, Algeria' },
  { code: '55', nameAr: 'تقرت', nameFr: 'Touggourt', searchKey: 'Touggourt, Algeria' },
  { code: '56', nameAr: 'جانت', nameFr: 'Djanet', searchKey: 'Djanet, Algeria' },
  { code: '57', nameAr: 'المغير', nameFr: 'El M\'Ghair', searchKey: 'El M\'Ghair, Algeria' },
  { code: '58', nameAr: 'المنيعة', nameFr: 'El Menia', searchKey: 'El Menia, Algeria' }
];

export const DEFAULT_MARKETPLACE_SETTINGS = {
  maxConcurrentWindows: 20,
  delayBetweenWindowsSeconds: 10,
  autoRetryFailed: true,
  dryRun: false,
  antiDuplicateDescription: true,
  antiDuplicateImages: true,
  cropVariationPercent: 2.5
};

export const DEFAULT_MARKETPLACE_LISTING = {
  title: '',
  price: '',
  category: 'Electronics',
  condition: 'new',
  description: '',
  selectedWilayas: ['16', '09', '31', '25', '19', '35', '42']
};

export const DEFAULT_HASHTAG_PRESETS = [
  '#FacebookLive #LiveNow #WatchLive',
  '#LiveStream #Community #JoinUs',
  '#GoingLive #LiveEvent #TuneIn'
];

export const DEFAULT_CATEGORIES = [
  'عام',
  'عقارات',
  'تجارة وتسوق',
  'سيارات',
  'خدمات وتقنية'
];

const GROUP_URL_REGEX = /^https?:\/\/(?:www\.|m\.|mbasic\.)?facebook\.com\/groups\/([^\s/?#]+)\/?$/i;
const ANY_FB_URL_REGEX = /^https?:\/\/(?:www\.|m\.|mbasic\.|fb\.)?(?:facebook\.com|fb\.watch)\/\S+$/i;

export function ensureDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  fs.mkdirSync(PROFILE_DIR, { recursive: true });
  fs.mkdirSync(WORKSPACES_DIR, { recursive: true });
}

export function normalizeGroupUrl(raw) {
  const trimmed = String(raw || '').trim().split('?')[0].split('#')[0].replace(/\/+$/, '');
  const m = trimmed.match(/^https?:\/\/(?:www\.|m\.|mbasic\.)?facebook\.com\/groups\/([^\s/?#]+)$/i);
  if (!m) return null;
  const slug = m[1];
  if (['feed', 'discover', 'yours', 'joins', 'groups', 'create'].includes(slug.toLowerCase())) {
    return null;
  }
  return `https://m.facebook.com/groups/${slug}`;
}

export function parseGroupUrls(raw) {
  if (!raw) return [];
  const results = [];
  const seen = new Set();
  for (const line of String(raw).split(/\r?\n|,/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (GROUP_URL_REGEX.test(trimmed) || /^https?:\/\/(?:www\.|m\.|mbasic\.)?facebook\.com\/groups\/[^\s?#]+/i.test(trimmed)) {
      const normalized = normalizeGroupUrl(trimmed);
      if (normalized && !seen.has(normalized.toLowerCase())) {
        seen.add(normalized.toLowerCase());
        results.push(normalized);
      }
    }
  }
  return results;
}

export function isValidFacebookUrl(url) {
  const trimmed = String(url || '').trim();
  if (!trimmed) return true;
  return ANY_FB_URL_REGEX.test(trimmed);
}

export function enforceDelay(seconds) {
  const n = Number.parseInt(String(seconds ?? DEFAULT_DELAY_SECONDS), 10);
  if (!Number.isFinite(n) || n < MIN_DELAY_SECONDS) return MIN_DELAY_SECONDS;
  return Math.min(n, 300);
}

export function buildPostText(message, link) {
  const cleanMsg = String(message || '').trim();
  const cleanLink = String(link || '').trim();
  if (!cleanMsg) return cleanLink;
  return cleanLink ? `${cleanMsg}\n\n${cleanLink}` : cleanMsg;
}

export function parseSpintax(text) {
  if (!text || typeof text !== 'string') return '';
  let result = text;
  const regex = /\{([^{}]+)\}/;
  while (regex.test(result)) {
    result = result.replace(regex, (_, choices) => {
      const parts = choices.split('|');
      return parts[Math.floor(Math.random() * parts.length)];
    });
  }
  return result;
}

export function compactGroupLabel(target) {
  if (target.name && target.name.trim()) return target.name.trim();
  return String(target.value || '').replace(/^https?:\/\/(www\.|m\.|mbasic\.)?/i, '');
}

export function parseMemberCount(rawText) {
  const s = String(rawText || '')
    .replace(/\u200f|\u200e|\u00a0/g, ' ')
    .trim();
  if (!s) return null;

  // Arabic numerals normalization (٠-٩ -> 0-9)
  const normalized = s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  const m = normalized.match(/(\d+(?:[.,]\d+)?)\s*(?:(k|m|b)(?![a-z])|(ألف|الف|مليون))?/i);
  if (!m) return null;

  let numStr = m[1];
  const suffix = (m[2] || m[3] || '').toLowerCase();
  if (suffix) {
    numStr = numStr.replace(',', '.');
  } else {
    // Strip thousands separators like 1,240 or 12.400
    if (/^\d{1,3}(?:[.,]\d{3})+$/.test(numStr)) {
      numStr = numStr.replace(/[.,]/g, '');
    } else {
      numStr = numStr.replace(',', '.');
    }
  }

  let val = Number.parseFloat(numStr);
  if (!Number.isFinite(val)) return null;
  if (suffix === 'k' || suffix === 'ألف' || suffix === 'الف') val *= 1000;
  else if (suffix === 'm' || suffix === 'مليون') val *= 1000000;
  else if (suffix === 'b') val *= 1000000000;
  return Math.round(val);
}

function targetKey(type, value) {
  if (type === 'url') {
    const norm = normalizeGroupUrl(value);
    if (norm) return `url|${norm.toLowerCase()}`;
  }
  return `${type}|${String(value || '').trim().toLowerCase()}`;
}

export function mergeTargets(existingTargets, incomingItems) {
  const list = Array.isArray(existingTargets) ? existingTargets.map((t) => ({ ...t })) : [];
  const seen = new Set(list.map((t) => targetKey(t.type, t.value)));
  let added = 0;

  for (const item of incomingItems) {
    const type = item.type === 'name' ? 'name' : 'url';
    const rawValue = String(item.value || '').trim();
    if (!rawValue) continue;
    const value = type === 'url' ? (normalizeGroupUrl(rawValue) || rawValue) : rawValue;
    const key = targetKey(type, value);
    if (seen.has(key)) continue;

    seen.add(key);
    list.push({
      id: crypto.randomUUID(),
      type,
      value,
      name: item.name ? String(item.name).trim() : (type === 'name' ? value : ''),
      selected: Boolean(item.selected),
      category: item.category && String(item.category).trim() ? String(item.category).trim() : 'عام',
      memberCount: typeof item.memberCount === 'number' ? item.memberCount : null,
      memberCountText: item.memberCountText || '',
      membersUpdatedAt: item.membersUpdatedAt || null,
      lastPostUrl: item.lastPostUrl || '',
      lastStatus: 'idle',
      lastMessage: '',
      lastRunAt: null
    });
    added++;
  }

  return { targets: list, added };
}

export function localDateKey(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function clampInt(val, min, max, fallback) {
  const n = Number.parseInt(String(val ?? fallback), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function normalizeScheduleTime(raw) {
  const m = String(raw || '').trim().match(/^(\d{1,2}):(\d{1,2})$/);
  if (!m) return DEFAULT_FRIEND_SETTINGS.scheduleTime;
  const hh = Math.max(0, Math.min(23, Number.parseInt(m[1], 10)));
  const mm = Math.max(0, Math.min(59, Number.parseInt(m[2], 10)));
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function normalizeAutomationPacing(merged, defaults) {
  const delayMinSeconds = clampInt(merged.delayMinSeconds, 5, 120, defaults.delayMinSeconds);
  const delayMaxSeconds = clampInt(
    Math.max(delayMinSeconds, Number(merged.delayMaxSeconds) || delayMinSeconds),
    delayMinSeconds,
    180,
    Math.max(delayMinSeconds, defaults.delayMaxSeconds)
  );
  return {
    targetCountPerRun: clampInt(merged.targetCountPerRun, 1, 200, defaults.targetCountPerRun),
    dailyLimit: clampInt(merged.dailyLimit, 1, 500, defaults.dailyLimit),
    delayMinSeconds,
    delayMaxSeconds,
    breakAfterCount: clampInt(merged.breakAfterCount, 0, 100, defaults.breakAfterCount),
    breakDurationSeconds: clampInt(merged.breakDurationSeconds, 15, 1800, defaults.breakDurationSeconds),
    scheduleEnabled: Boolean(merged.scheduleEnabled),
    scheduleTime: normalizeScheduleTime(merged.scheduleTime),
    lastScheduledRunDate: merged.lastScheduledRunDate ? String(merged.lastScheduledRunDate) : null,
    includeKeywords: String(merged.includeKeywords || '').trim(),
    excludeKeywords: String(merged.excludeKeywords || '').trim(),
    maxScrolls: clampInt(merged.maxScrolls, 1, 100, defaults.maxScrolls)
  };
}

export function normalizeFriendSettings(raw = {}, prev = DEFAULT_FRIEND_SETTINGS) {
  const merged = { ...DEFAULT_FRIEND_SETTINGS, ...prev, ...(raw || {}) };
  const sourceMode = ['suggestions', 'group_members', 'search'].includes(merged.sourceMode)
    ? merged.sourceMode
    : 'suggestions';

  return {
    ...normalizeAutomationPacing(merged, DEFAULT_FRIEND_SETTINGS),
    sourceMode,
    sourceGroupUrl: String(merged.sourceGroupUrl || '').trim(),
    searchQuery: String(merged.searchQuery || '').trim(),
    minMutualFriends: clampInt(merged.minMutualFriends, 0, 100, 0),
    skipNoPhoto: Boolean(merged.skipNoPhoto),
    skipSentBefore: merged.skipSentBefore !== false
  };
}

export function normalizeCommentSettings(raw = {}, prev = DEFAULT_COMMENT_SETTINGS) {
  const merged = { ...DEFAULT_COMMENT_SETTINGS, ...prev, ...(raw || {}) };
  const sourceMode = ['feed', 'groups', 'pages', 'friends', 'post_urls'].includes(merged.sourceMode)
    ? merged.sourceMode
    : 'groups';
  const rotationMode = merged.rotationMode === 'random' ? 'random' : 'round_robin';
  const rawTemplates = Array.isArray(merged.templates)
    ? merged.templates.map((t) => String(t || '').trim()).filter(Boolean).slice(0, 30)
    : DEFAULT_COMMENT_SETTINGS.templates;
  const scheduleMode = ['daily', 'once', 'interval'].includes(merged.scheduleMode)
    ? merged.scheduleMode
    : 'daily';
  const scheduleDate = /^\d{4}-\d{2}-\d{2}$/.test(String(merged.scheduleDate || '').trim())
    ? String(merged.scheduleDate).trim()
    : '';
  const scheduleIntervalHours = clampInt(merged.scheduleIntervalHours, 1, 24, 6);
  const scheduleDurationDays = clampInt(merged.scheduleDurationDays, 0, 365, 0);
  const rawStartDate = merged.scheduleStartDate ? String(merged.scheduleStartDate).trim() : '';
  let scheduleStartDate = /^\d{4}-\d{2}-\d{2}$/.test(rawStartDate) ? rawStartDate : null;
  if (Boolean(merged.scheduleEnabled) && scheduleDurationDays > 0 && !scheduleStartDate) {
    scheduleStartDate = localDateKey(new Date());
  } else if (!Boolean(merged.scheduleEnabled) && scheduleDurationDays === 0) {
    scheduleStartDate = null;
  }

  const workflow =
    merged.workflow && typeof merged.workflow === 'object'
      ? {
          presetId: String(merged.workflow.presetId || 'custom').slice(0, 64),
          name: String(merged.workflow.name || 'Facebook Comments Flow').slice(0, 120),
          nodes: Array.isArray(merged.workflow.nodes) ? merged.workflow.nodes.slice(0, 12) : []
        }
      : null;

  return {
    ...normalizeAutomationPacing(merged, DEFAULT_COMMENT_SETTINGS),
    scheduleMode,
    scheduleDate,
    scheduleIntervalHours,
    scheduleDurationDays,
    scheduleStartDate,
    lastScheduledRunAt: merged.lastScheduledRunAt ? String(merged.lastScheduledRunAt) : null,
    workflow,
    sourceMode,
    useSelectedGroups: merged.useSelectedGroups !== false,
    friendsFeedMode: merged.friendsFeedMode !== false,
    customUrls: String(merged.customUrls || '').trim(),
    postsPerTarget: clampInt(merged.postsPerTarget, 1, 15, DEFAULT_COMMENT_SETTINGS.postsPerTarget),
    templates: rawTemplates.length > 0 ? rawTemplates : [...DEFAULT_COMMENT_SETTINGS.templates],
    commentLink: String(merged.commentLink || '').trim(),
    rotationMode,
    likeBeforeComment: merged.likeBeforeComment !== false,
    skipCommentedBefore: merged.skipCommentedBefore !== false,
    skipSponsored: merged.skipSponsored !== false
  };
}

export function resolveSpintax(template) {
  return String(template || '').replace(/\{([^{}]+)\}/g, (full, body) => {
    if (!body.includes('|')) return full;
    const parts = body.split('|').map((s) => s.trim()).filter(Boolean);
    if (parts.length === 0) return '';
    return parts[Math.floor(Math.random() * parts.length)];
  });
}

export function buildCommentText(settings, index = 0, targetLabel = '') {
  const list = Array.isArray(settings?.templates) && settings.templates.length > 0
    ? settings.templates
    : DEFAULT_COMMENT_SETTINGS.templates;
  const pickIdx =
    settings?.rotationMode === 'random'
      ? Math.floor(Math.random() * list.length)
      : index % list.length;
  let text = resolveSpintax(list[pickIdx] || list[0]);
  if (targetLabel) {
    text = text.replace(/\{(?:group|target)\}/gi, targetLabel);
  } else {
    text = text.replace(/\{(?:group|target)\}/gi, '');
  }
  text = text.replace(/\s{2,}/g, ' ').trim();
  const cleanLink = String(settings?.commentLink || '').trim();
  return cleanLink ? `${text}\n${cleanLink}` : text;
}

export function parseCommentSourceUrls(raw) {
  if (!raw) return [];
  const out = [];
  const seen = new Set();
  for (const line of String(raw).split(/\r?\n|,/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (!/^https?:\/\/(?:www\.|m\.|mbasic\.|fb\.)?(?:facebook\.com|fb\.watch)\/\S+$/i.test(trimmed)) {
      continue;
    }
    const clean = trimmed.replace(/^https?:\/\/(?:m|mbasic)\.facebook\.com/i, 'https://www.facebook.com');
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

export function defaultCommentsState() {
  return {
    settings: { ...DEFAULT_COMMENT_SETTINGS },
    history: [],
    dailyStats: []
  };
}

function normalizeCommentsState(raw) {
  const base = defaultCommentsState();
  const src = raw && typeof raw === 'object' ? raw : {};
  const stats = Array.isArray(src.dailyStats) ? [...src.dailyStats] : [];
  stats.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  return {
    settings: normalizeCommentSettings(src.settings),
    history: Array.isArray(src.history) ? src.history.slice(0, 1000) : [],
    dailyStats: stats.slice(-90)
  };
}

export function recordCommentEvent(commentsState, item) {
  if (!commentsState) return defaultCommentsState();
  const nowIso = item.commentedAt || new Date().toISOString();
  const dateKey = item.dateKey || localDateKey(nowIso);
  if (!Array.isArray(commentsState.dailyStats)) commentsState.dailyStats = [];

  let row = commentsState.dailyStats.find((r) => r.date === dateKey);
  if (!row) {
    row = {
      date: dateKey,
      commentsSent: 0,
      likesGiven: 0,
      skipped: 0,
      failed: 0
    };
    commentsState.dailyStats.push(row);
    commentsState.dailyStats.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    commentsState.dailyStats = commentsState.dailyStats.slice(-90);
  }

  if (item.status === 'sent') {
    row.commentsSent = (row.commentsSent || 0) + 1;
    if (item.liked) row.likesGiven = (row.likesGiven || 0) + 1;
    const entry = {
      id: item.id || crypto.randomUUID(),
      dedupeKey: String(item.dedupeKey || ''),
      postUrl: String(item.postUrl || ''),
      targetLabel: String(item.targetLabel || ''),
      sourceMode: String(item.sourceMode || 'groups'),
      postSnippet: String(item.postSnippet || '').slice(0, 140),
      commentText: String(item.commentText || '').slice(0, 280),
      liked: Boolean(item.liked),
      commentedAt: nowIso,
      dateKey,
      status: 'sent'
    };
    commentsState.history = [entry, ...(commentsState.history || [])].slice(0, 1000);
  } else if (item.status === 'skipped') {
    row.skipped = (row.skipped || 0) + 1;
  } else if (item.status === 'failed') {
    row.failed = (row.failed || 0) + 1;
  }

  return commentsState;
}

export const DEFAULT_MESSAGING_SETTINGS = {
  actionMode: 'add_and_message', // 'add_and_message' | 'message_only' | 'add_only'
  sourceMode: 'feed_posts', // 'feed_posts' | 'post_url' | 'page_posts' | 'group_members'
  targetRoles: {
    author: true,
    commenters: true,
    reactors: true
  },
  customUrls: '',
  useSelectedGroups: true,
  maxPostsToScan: 5,
  maxScrolls: 15,
  templates: [
    '{مرحباً|أهلاً|سلام} {firstName}، تشرفت بالتواصل معك!',
    'أهلاً {name}، أعجبني تفاعلك وأود التواصل معك بخصوص {source}.'
  ],
  messageLink: '',
  rotationMode: 'round_robin',
  skipContactedBefore: true,
  skipSponsored: true,
  includeKeywords: '',
  excludeKeywords: '',
  targetCountPerRun: 15,
  dailyLimit: 30,
  delayMinSeconds: 20,
  delayMaxSeconds: 45,
  breakAfterCount: 6,
  breakDurationSeconds: 180,
  scheduleEnabled: false,
  scheduleMode: 'daily',
  scheduleTime: '12:00',
  scheduleDate: '',
  scheduleIntervalHours: 6,
  scheduleDurationDays: 0,
  scheduleStartDate: null,
  lastScheduledRunDate: null,
  lastScheduledRunAt: null,
  postCaption: '',
  firstCommentEnabled: false,
  firstCommentText: ''
};

export function normalizeMessagingSettings(raw = {}, prev = DEFAULT_MESSAGING_SETTINGS) {
  const merged = { ...DEFAULT_MESSAGING_SETTINGS, ...prev, ...(raw || {}) };
  const actionMode = ['add_and_message', 'message_only', 'add_only'].includes(merged.actionMode)
    ? merged.actionMode
    : 'add_and_message';
  const sourceMode = ['feed_posts', 'post_url', 'page_posts', 'group_members'].includes(merged.sourceMode)
    ? merged.sourceMode
    : 'feed_posts';
  const rotationMode = merged.rotationMode === 'random' ? 'random' : 'round_robin';
  const rawTemplates = Array.isArray(merged.templates)
    ? merged.templates.map((t) => String(t || '').trim()).filter(Boolean).slice(0, 30)
    : DEFAULT_MESSAGING_SETTINGS.templates;
  const rolesRaw = merged.targetRoles && typeof merged.targetRoles === 'object' ? merged.targetRoles : {};
  const targetRoles = {
    author: rolesRaw.author !== false,
    commenters: rolesRaw.commenters !== false,
    reactors: rolesRaw.reactors !== false
  };
  if (!targetRoles.author && !targetRoles.commenters && !targetRoles.reactors) {
    targetRoles.author = true;
  }

  const scheduleMode = ['daily', 'once', 'interval'].includes(merged.scheduleMode)
    ? merged.scheduleMode
    : 'daily';
  const scheduleDate = /^\d{4}-\d{2}-\d{2}$/.test(String(merged.scheduleDate || '').trim())
    ? String(merged.scheduleDate).trim()
    : '';
  const scheduleIntervalHours = clampInt(merged.scheduleIntervalHours, 1, 24, 6);
  const scheduleDurationDays = clampInt(merged.scheduleDurationDays, 0, 365, 0);
  const rawStartDate = merged.scheduleStartDate ? String(merged.scheduleStartDate).trim() : '';
  let scheduleStartDate = /^\d{4}-\d{2}-\d{2}$/.test(rawStartDate) ? rawStartDate : null;
  if (Boolean(merged.scheduleEnabled) && scheduleDurationDays > 0 && !scheduleStartDate) {
    scheduleStartDate = localDateKey(new Date());
  } else if (!Boolean(merged.scheduleEnabled) && scheduleDurationDays === 0) {
    scheduleStartDate = null;
  }

  return {
    ...normalizeAutomationPacing(merged, DEFAULT_MESSAGING_SETTINGS),
    actionMode,
    sourceMode,
    targetRoles,
    customUrls: String(merged.customUrls || '').trim(),
    useSelectedGroups: merged.useSelectedGroups !== false,
    maxPostsToScan: clampInt(merged.maxPostsToScan, 1, 30, DEFAULT_MESSAGING_SETTINGS.maxPostsToScan),
    templates: rawTemplates.length > 0 ? rawTemplates : [...DEFAULT_MESSAGING_SETTINGS.templates],
    messageLink: String(merged.messageLink || '').trim(),
    rotationMode,
    skipContactedBefore: merged.skipContactedBefore !== false,
    skipSponsored: merged.skipSponsored !== false,
    scheduleMode,
    scheduleDate,
    scheduleIntervalHours,
    scheduleDurationDays,
    scheduleStartDate,
    lastScheduledRunAt: merged.lastScheduledRunAt ? String(merged.lastScheduledRunAt) : null,
    postCaption: String(merged.postCaption ?? ''),
    firstCommentEnabled: Boolean(merged.firstCommentEnabled),
    firstCommentText: String(merged.firstCommentText ?? '')
  };
}

export function buildOutreachMessageText(settings, index = 0, name = '', sourceLabel = '') {
  const list = Array.isArray(settings?.templates) && settings.templates.length > 0
    ? settings.templates
    : DEFAULT_MESSAGING_SETTINGS.templates;
  const pickIdx =
    settings?.rotationMode === 'random'
      ? Math.floor(Math.random() * list.length)
      : index % list.length;
  let text = resolveSpintax(list[pickIdx] || list[0]);
  const fullName = String(name || '').trim() || 'صديقي';
  const firstName = fullName.split(/\s+/)[0] || fullName;
  const source = String(sourceLabel || '').trim() || 'فيسبوك';
  text = text
    .replace(/\{name\}|\{الاسم\}/gi, fullName)
    .replace(/\{firstName\}|\{الاسم_الاول\}/gi, firstName)
    .replace(/\{source\}|\{المصدر\}/gi, source);
  text = text.replace(/\s{2,}/g, ' ').trim();
  const cleanLink = String(settings?.messageLink || '').trim();
  return cleanLink ? `${text}\n${cleanLink}` : text;
}

export function defaultMessagingState() {
  return {
    settings: { ...DEFAULT_MESSAGING_SETTINGS },
    history: [],
    dailyStats: []
  };
}

function normalizeMessagingState(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const stats = Array.isArray(src.dailyStats) ? [...src.dailyStats] : [];
  stats.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  return {
    settings: normalizeMessagingSettings(src.settings),
    history: Array.isArray(src.history) ? src.history.slice(0, 1500) : [],
    dailyStats: stats.slice(-90)
  };
}

export function recordMessagingEvent(messagingState, item) {
  if (!messagingState) return defaultMessagingState();
  const nowIso = item.contactedAt || new Date().toISOString();
  const dateKey = item.dateKey || localDateKey(nowIso);
  if (!Array.isArray(messagingState.dailyStats)) messagingState.dailyStats = [];

  let row = messagingState.dailyStats.find((r) => r.date === dateKey);
  if (!row) {
    row = {
      date: dateKey,
      messagesSent: 0,
      friendsAdded: 0,
      skipped: 0,
      failed: 0
    };
    messagingState.dailyStats.push(row);
    messagingState.dailyStats.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    messagingState.dailyStats = messagingState.dailyStats.slice(-90);
  }

  if (item.status === 'sent') {
    if (item.messaged) row.messagesSent = (row.messagesSent || 0) + 1;
    if (item.friendAdded) row.friendsAdded = (row.friendsAdded || 0) + 1;
    const entry = {
      id: item.id || crypto.randomUUID(),
      dedupeKey: String(item.dedupeKey || ''),
      profileUrl: String(item.profileUrl || ''),
      name: String(item.name || 'مستخدم فيسبوك'),
      role: String(item.role || 'member'), // author | commenter | reactor | member
      sourceMode: String(item.sourceMode || 'feed_posts'),
      sourceLabel: String(item.sourceLabel || ''),
      messageText: String(item.messageText || '').slice(0, 400),
      friendAdded: Boolean(item.friendAdded),
      messaged: Boolean(item.messaged),
      contactedAt: nowIso,
      dateKey,
      status: 'sent'
    };
    messagingState.history = [entry, ...(messagingState.history || [])].slice(0, 1500);
  } else if (item.status === 'skipped') {
    row.skipped = (row.skipped || 0) + 1;
  } else if (item.status === 'failed') {
    row.failed = (row.failed || 0) + 1;
  }

  return messagingState;
}

export const DEFAULT_IG_COMMENT_SETTINGS = {
  sourceMode: 'feed', // 'feed' | 'reels' | 'explore' | 'profiles' | 'post_urls'
  customUrls: '',
  hashtags: 'algeria, travel, tourism',
  postsPerTarget: 2,
  maxScrolls: 12,
  templates: [
    '{ما شاء الله|رائع جداً|محتوى مميز} 🔥',
    'تحياتي لك، محتوى جميل جداً 👏'
  ],
  rotationMode: 'round_robin',
  likeBeforeComment: true,
  skipCommentedBefore: true,
  targetCountPerRun: 12,
  dailyLimit: 30,
  delayMinSeconds: 18,
  delayMaxSeconds: 40,
  breakAfterCount: 6,
  breakDurationSeconds: 150,
  scheduleEnabled: false,
  scheduleMode: 'daily',
  scheduleTime: '13:00',
  scheduleDate: '',
  scheduleIntervalHours: 6,
  scheduleDurationDays: 0,
  scheduleStartDate: null,
  lastScheduledRunDate: null,
  lastScheduledRunAt: null,
  workflow: null
};

export function normalizeIgCommentSettings(raw = {}, prev = DEFAULT_IG_COMMENT_SETTINGS) {
  const merged = { ...DEFAULT_IG_COMMENT_SETTINGS, ...prev, ...(raw || {}) };
  const sourceMode = ['feed', 'reels', 'explore', 'profiles', 'post_urls'].includes(merged.sourceMode)
    ? merged.sourceMode
    : 'feed';
  const rotationMode = merged.rotationMode === 'random' ? 'random' : 'round_robin';
  const rawTemplates = Array.isArray(merged.templates)
    ? merged.templates.map((t) => String(t || '').trim()).filter(Boolean).slice(0, 30)
    : DEFAULT_IG_COMMENT_SETTINGS.templates;
  const scheduleMode = ['daily', 'once', 'interval'].includes(merged.scheduleMode)
    ? merged.scheduleMode
    : 'daily';
  const scheduleDate = /^\d{4}-\d{2}-\d{2}$/.test(String(merged.scheduleDate || '').trim())
    ? String(merged.scheduleDate).trim()
    : '';
  const scheduleIntervalHours = clampInt(merged.scheduleIntervalHours, 1, 24, 6);
  const scheduleDurationDays = clampInt(merged.scheduleDurationDays, 0, 365, 0);
  const rawStartDate = merged.scheduleStartDate ? String(merged.scheduleStartDate).trim() : '';
  let scheduleStartDate = /^\d{4}-\d{2}-\d{2}$/.test(rawStartDate) ? rawStartDate : null;
  if (Boolean(merged.scheduleEnabled) && scheduleDurationDays > 0 && !scheduleStartDate) {
    scheduleStartDate = localDateKey(new Date());
  } else if (!Boolean(merged.scheduleEnabled) && scheduleDurationDays === 0) {
    scheduleStartDate = null;
  }
  const workflow =
    merged.workflow && typeof merged.workflow === 'object'
      ? {
          presetId: String(merged.workflow.presetId || 'custom').slice(0, 64),
          name: String(merged.workflow.name || 'Instagram Comments Flow').slice(0, 120),
          nodes: Array.isArray(merged.workflow.nodes) ? merged.workflow.nodes.slice(0, 12) : []
        }
      : null;

  return {
    ...normalizeAutomationPacing(merged, DEFAULT_IG_COMMENT_SETTINGS),
    sourceMode,
    customUrls: String(merged.customUrls || '').trim(),
    hashtags: String(merged.hashtags || '').trim(),
    postsPerTarget: clampInt(merged.postsPerTarget, 1, 15, DEFAULT_IG_COMMENT_SETTINGS.postsPerTarget),
    templates: rawTemplates.length > 0 ? rawTemplates : [...DEFAULT_IG_COMMENT_SETTINGS.templates],
    rotationMode,
    likeBeforeComment: merged.likeBeforeComment !== false,
    skipCommentedBefore: merged.skipCommentedBefore !== false,
    scheduleMode,
    scheduleDate,
    scheduleIntervalHours,
    scheduleDurationDays,
    scheduleStartDate,
    lastScheduledRunAt: merged.lastScheduledRunAt ? String(merged.lastScheduledRunAt) : null,
    workflow
  };
}

export function defaultIgCommentsState() {
  return {
    settings: { ...DEFAULT_IG_COMMENT_SETTINGS },
    history: [],
    dailyStats: []
  };
}

function normalizeIgCommentsState(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const stats = Array.isArray(src.dailyStats) ? [...src.dailyStats] : [];
  stats.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  return {
    settings: normalizeIgCommentSettings(src.settings),
    history: Array.isArray(src.history) ? src.history.slice(0, 1000) : [],
    dailyStats: stats.slice(-90)
  };
}

export function recordIgCommentEvent(igCommentsState, item) {
  if (!igCommentsState) return defaultIgCommentsState();
  const nowIso = item.commentedAt || new Date().toISOString();
  const dateKey = item.dateKey || localDateKey(nowIso);
  if (!Array.isArray(igCommentsState.dailyStats)) igCommentsState.dailyStats = [];

  let row = igCommentsState.dailyStats.find((r) => r.date === dateKey);
  if (!row) {
    row = { date: dateKey, commentsSent: 0, likesGiven: 0, skipped: 0, failed: 0 };
    igCommentsState.dailyStats.push(row);
    igCommentsState.dailyStats.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    igCommentsState.dailyStats = igCommentsState.dailyStats.slice(-90);
  }

  if (item.status === 'sent') {
    row.commentsSent = (row.commentsSent || 0) + 1;
    if (item.liked) row.likesGiven = (row.likesGiven || 0) + 1;
    const entry = {
      id: item.id || crypto.randomUUID(),
      dedupeKey: String(item.dedupeKey || ''),
      postUrl: String(item.postUrl || ''),
      targetLabel: String(item.targetLabel || ''),
      sourceMode: String(item.sourceMode || 'feed'),
      commentText: String(item.commentText || '').slice(0, 280),
      liked: Boolean(item.liked),
      commentedAt: nowIso,
      dateKey,
      status: 'sent'
    };
    igCommentsState.history = [entry, ...(igCommentsState.history || [])].slice(0, 1000);
  } else if (item.status === 'skipped') {
    row.skipped = (row.skipped || 0) + 1;
  } else if (item.status === 'failed') {
    row.failed = (row.failed || 0) + 1;
  }
  return igCommentsState;
}

export const DEFAULT_IG_OUTREACH_SETTINGS = {
  actionMode: 'follow_and_dm', // 'follow_and_dm' | 'dm_only' | 'follow_only'
  sourceMode: 'feed_posts', // 'feed_posts' | 'post_url' | 'profile_posts' | 'profile_followers'
  targetRoles: {
    author: true,
    commenters: true,
    reactors: true
  },
  customUrls: '',
  maxPostsToScan: 5,
  maxScrolls: 10,
  templates: [
    '{مرحباً|أهلاً|سلام} @{username}، أعجبني محتواك وأود التواصل معك!',
    'أهلاً {name}، تشرفت بمتابعتك بخصوص {source}.'
  ],
  messageLink: '',
  rotationMode: 'round_robin',
  skipContactedBefore: true,
  targetCountPerRun: 12,
  dailyLimit: 25,
  delayMinSeconds: 22,
  delayMaxSeconds: 45,
  breakAfterCount: 5,
  breakDurationSeconds: 180,
  scheduleEnabled: false,
  scheduleMode: 'daily',
  scheduleTime: '15:00',
  scheduleDate: '',
  scheduleIntervalHours: 6,
  scheduleDurationDays: 0,
  scheduleStartDate: null,
  lastScheduledRunDate: null,
  lastScheduledRunAt: null,
  postCaption: '',
  firstCommentEnabled: false,
  firstCommentText: ''
};

export function normalizeIgOutreachSettings(raw = {}, prev = DEFAULT_IG_OUTREACH_SETTINGS) {
  const merged = { ...DEFAULT_IG_OUTREACH_SETTINGS, ...prev, ...(raw || {}) };
  const actionMode = ['follow_and_dm', 'dm_only', 'follow_only'].includes(merged.actionMode)
    ? merged.actionMode
    : 'follow_and_dm';
  const sourceMode = ['feed_posts', 'post_url', 'profile_posts', 'profile_followers'].includes(merged.sourceMode)
    ? merged.sourceMode
    : 'feed_posts';
  const rotationMode = merged.rotationMode === 'random' ? 'random' : 'round_robin';
  const rawTemplates = Array.isArray(merged.templates)
    ? merged.templates.map((t) => String(t || '').trim()).filter(Boolean).slice(0, 30)
    : DEFAULT_IG_OUTREACH_SETTINGS.templates;
  const rolesRaw = merged.targetRoles && typeof merged.targetRoles === 'object' ? merged.targetRoles : {};
  const targetRoles = {
    author: rolesRaw.author !== false,
    commenters: rolesRaw.commenters !== false,
    reactors: rolesRaw.reactors !== false
  };
  if (!targetRoles.author && !targetRoles.commenters && !targetRoles.reactors) {
    targetRoles.author = true;
  }

  const scheduleMode = ['daily', 'once', 'interval'].includes(merged.scheduleMode)
    ? merged.scheduleMode
    : 'daily';
  const scheduleDate = /^\d{4}-\d{2}-\d{2}$/.test(String(merged.scheduleDate || '').trim())
    ? String(merged.scheduleDate).trim()
    : '';
  const scheduleIntervalHours = clampInt(merged.scheduleIntervalHours, 1, 24, 6);
  const scheduleDurationDays = clampInt(merged.scheduleDurationDays, 0, 365, 0);
  const rawStartDate = merged.scheduleStartDate ? String(merged.scheduleStartDate).trim() : '';
  let scheduleStartDate = /^\d{4}-\d{2}-\d{2}$/.test(rawStartDate) ? rawStartDate : null;
  if (Boolean(merged.scheduleEnabled) && scheduleDurationDays > 0 && !scheduleStartDate) {
    scheduleStartDate = localDateKey(new Date());
  } else if (!Boolean(merged.scheduleEnabled) && scheduleDurationDays === 0) {
    scheduleStartDate = null;
  }

  return {
    ...normalizeAutomationPacing(merged, DEFAULT_IG_OUTREACH_SETTINGS),
    actionMode,
    sourceMode,
    targetRoles,
    customUrls: String(merged.customUrls || '').trim(),
    maxPostsToScan: clampInt(merged.maxPostsToScan, 1, 30, DEFAULT_IG_OUTREACH_SETTINGS.maxPostsToScan),
    templates: rawTemplates.length > 0 ? rawTemplates : [...DEFAULT_IG_OUTREACH_SETTINGS.templates],
    messageLink: String(merged.messageLink || '').trim(),
    rotationMode,
    skipContactedBefore: merged.skipContactedBefore !== false,
    scheduleMode,
    scheduleDate,
    scheduleIntervalHours,
    scheduleDurationDays,
    scheduleStartDate,
    lastScheduledRunAt: merged.lastScheduledRunAt ? String(merged.lastScheduledRunAt) : null,
    postCaption: String(merged.postCaption ?? ''),
    firstCommentEnabled: Boolean(merged.firstCommentEnabled),
    firstCommentText: String(merged.firstCommentText ?? '')
  };
}

export function buildIgDmText(settings, index = 0, username = '', sourceLabel = '') {
  const list = Array.isArray(settings?.templates) && settings.templates.length > 0
    ? settings.templates
    : DEFAULT_IG_OUTREACH_SETTINGS.templates;
  const pickIdx =
    settings?.rotationMode === 'random'
      ? Math.floor(Math.random() * list.length)
      : index % list.length;
  let text = resolveSpintax(list[pickIdx] || list[0]);
  const cleanUser = String(username || '').replace(/^@/, '').trim() || 'صديقي';
  const source = String(sourceLabel || '').trim() || 'إنستغرام';
  text = text
    .replace(/\{username\}|\{name\}|\{الاسم\}/gi, cleanUser)
    .replace(/\{source\}|\{المصدر\}/gi, source)
    .replace(/\s{2,}/g, ' ')
    .trim();
  const cleanLink = String(settings?.messageLink || '').trim();
  return cleanLink ? `${text}\n${cleanLink}` : text;
}

export function defaultIgOutreachState() {
  return {
    settings: { ...DEFAULT_IG_OUTREACH_SETTINGS },
    history: [],
    dailyStats: []
  };
}

function normalizeIgOutreachState(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const stats = Array.isArray(src.dailyStats) ? [...src.dailyStats] : [];
  stats.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  return {
    settings: normalizeIgOutreachSettings(src.settings),
    history: Array.isArray(src.history) ? src.history.slice(0, 1500) : [],
    dailyStats: stats.slice(-90)
  };
}

export function recordIgOutreachEvent(igOutreachState, item) {
  if (!igOutreachState) return defaultIgOutreachState();
  const nowIso = item.contactedAt || new Date().toISOString();
  const dateKey = item.dateKey || localDateKey(nowIso);
  if (!Array.isArray(igOutreachState.dailyStats)) igOutreachState.dailyStats = [];

  let row = igOutreachState.dailyStats.find((r) => r.date === dateKey);
  if (!row) {
    row = { date: dateKey, dmsSent: 0, followed: 0, skipped: 0, failed: 0 };
    igOutreachState.dailyStats.push(row);
    igOutreachState.dailyStats.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    igOutreachState.dailyStats = igOutreachState.dailyStats.slice(-90);
  }

  if (item.status === 'sent') {
    if (item.messaged) row.dmsSent = (row.dmsSent || 0) + 1;
    if (item.followed) row.followed = (row.followed || 0) + 1;
    const entry = {
      id: item.id || crypto.randomUUID(),
      dedupeKey: String(item.dedupeKey || ''),
      profileUrl: String(item.profileUrl || ''),
      username: String(item.username || ''),
      role: String(item.role || 'author'),
      sourceMode: String(item.sourceMode || 'feed_posts'),
      sourceLabel: String(item.sourceLabel || ''),
      messageText: String(item.messageText || '').slice(0, 400),
      followed: Boolean(item.followed),
      messaged: Boolean(item.messaged),
      contactedAt: nowIso,
      dateKey,
      status: 'sent'
    };
    igOutreachState.history = [entry, ...(igOutreachState.history || [])].slice(0, 1500);
  } else if (item.status === 'skipped') {
    row.skipped = (row.skipped || 0) + 1;
  } else if (item.status === 'failed') {
    row.failed = (row.failed || 0) + 1;
  }
  return igOutreachState;
}

export const DEFAULT_LINKEDIN_SETTINGS = {
  actionMode: 'connect_with_note', // 'connect_only' | 'connect_with_note' | 'connect_and_message' | 'message_only'
  sourceMode: 'feed_posts', // 'feed_posts' | 'post_url' | 'profile_posts' | 'people_search'
  targetRoles: {
    author: true,
    commenters: true,
    reactors: true
  },
  customUrls: '',
  maxPostsToScan: 5,
  maxScrolls: 10,
  templates: [
    'مرحباً {firstName}، أعجبني نشاطك على لينكدإن وأتشرف بالتواصل معك.',
    'أهلاً {name}، يسعدني إضافتك لشبكة علاقاتي المهنية بخصوص {source}.'
  ],
  messageLink: '',
  rotationMode: 'round_robin',
  skipContactedBefore: true,
  targetCountPerRun: 15,
  dailyLimit: 25,
  delayMinSeconds: 20,
  delayMaxSeconds: 45,
  breakAfterCount: 6,
  breakDurationSeconds: 180,
  scheduleEnabled: false,
  scheduleMode: 'daily',
  scheduleTime: '10:30',
  scheduleDate: '',
  scheduleIntervalHours: 6,
  scheduleDurationDays: 0,
  scheduleStartDate: null,
  lastScheduledRunDate: null,
  lastScheduledRunAt: null,
  postCaption: '',
  firstCommentEnabled: false,
  firstCommentText: ''
};

export function normalizeLinkedInSettings(raw = {}, prev = DEFAULT_LINKEDIN_SETTINGS) {
  const merged = { ...DEFAULT_LINKEDIN_SETTINGS, ...prev, ...(raw || {}) };
  const actionMode = ['connect_only', 'connect_with_note', 'connect_and_message', 'message_only'].includes(merged.actionMode)
    ? merged.actionMode
    : 'connect_with_note';
  const sourceMode = ['feed_posts', 'post_url', 'profile_posts', 'people_search', 'mynetwork_grow'].includes(merged.sourceMode)
    ? merged.sourceMode
    : 'feed_posts';
  const rotationMode = merged.rotationMode === 'random' ? 'random' : 'round_robin';
  const rawTemplates = Array.isArray(merged.templates)
    ? merged.templates.map((t) => String(t || '').trim()).filter(Boolean).slice(0, 30)
    : DEFAULT_LINKEDIN_SETTINGS.templates;
  const rolesRaw = merged.targetRoles && typeof merged.targetRoles === 'object' ? merged.targetRoles : {};
  const targetRoles = {
    author: rolesRaw.author !== false,
    commenters: rolesRaw.commenters !== false,
    reactors: rolesRaw.reactors !== false
  };
  if (!targetRoles.author && !targetRoles.commenters && !targetRoles.reactors) {
    targetRoles.author = true;
  }

  const scheduleMode = ['daily', 'once', 'interval'].includes(merged.scheduleMode)
    ? merged.scheduleMode
    : 'daily';
  const scheduleDate = /^\d{4}-\d{2}-\d{2}$/.test(String(merged.scheduleDate || '').trim())
    ? String(merged.scheduleDate).trim()
    : '';
  const scheduleIntervalHours = clampInt(merged.scheduleIntervalHours, 1, 24, 6);
  const scheduleDurationDays = clampInt(merged.scheduleDurationDays, 0, 365, 0);
  const rawStartDate = merged.scheduleStartDate ? String(merged.scheduleStartDate).trim() : '';
  let scheduleStartDate = /^\d{4}-\d{2}-\d{2}$/.test(rawStartDate) ? rawStartDate : null;
  if (Boolean(merged.scheduleEnabled) && scheduleDurationDays > 0 && !scheduleStartDate) {
    scheduleStartDate = localDateKey(new Date());
  } else if (!Boolean(merged.scheduleEnabled) && scheduleDurationDays === 0) {
    scheduleStartDate = null;
  }

  return {
    ...normalizeAutomationPacing(merged, DEFAULT_LINKEDIN_SETTINGS),
    actionMode,
    sourceMode,
    targetRoles,
    customUrls: String(merged.customUrls || '').trim(),
    maxPostsToScan: clampInt(merged.maxPostsToScan, 1, 30, DEFAULT_LINKEDIN_SETTINGS.maxPostsToScan),
    templates: rawTemplates.length > 0 ? rawTemplates : [...DEFAULT_LINKEDIN_SETTINGS.templates],
    messageLink: String(merged.messageLink || '').trim(),
    rotationMode,
    skipContactedBefore: merged.skipContactedBefore !== false,
    scheduleMode,
    scheduleDate,
    scheduleIntervalHours,
    scheduleDurationDays,
    scheduleStartDate,
    lastScheduledRunAt: merged.lastScheduledRunAt ? String(merged.lastScheduledRunAt) : null,
    postCaption: String(merged.postCaption ?? ''),
    firstCommentEnabled: Boolean(merged.firstCommentEnabled),
    firstCommentText: String(merged.firstCommentText ?? '')
  };
}

export function buildLinkedInText(settings, index = 0, name = '', sourceLabel = '') {
  const list = Array.isArray(settings?.templates) && settings.templates.length > 0
    ? settings.templates
    : DEFAULT_LINKEDIN_SETTINGS.templates;
  const pickIdx =
    settings?.rotationMode === 'random'
      ? Math.floor(Math.random() * list.length)
      : index % list.length;
  let text = resolveSpintax(list[pickIdx] || list[0]);
  const fullName = String(name || '').trim() || 'زميلي';
  const firstName = fullName.split(/\s+/)[0] || fullName;
  const source = String(sourceLabel || '').trim() || 'LinkedIn';
  text = text
    .replace(/\{name\}|\{الاسم\}/gi, fullName)
    .replace(/\{firstName\}|\{الاسم_الاول\}/gi, firstName)
    .replace(/\{source\}|\{المصدر\}/gi, source)
    .replace(/\s{2,}/g, ' ')
    .trim();
  const cleanLink = String(settings?.messageLink || '').trim();
  return cleanLink ? `${text}\n${cleanLink}` : text;
}

export function defaultLinkedInState() {
  return {
    settings: { ...DEFAULT_LINKEDIN_SETTINGS },
    media: [],
    history: [],
    dailyStats: []
  };
}

function normalizeLinkedInState(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const stats = Array.isArray(src.dailyStats) ? [...src.dailyStats] : [];
  stats.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  return {
    settings: normalizeLinkedInSettings(src.settings),
    media: Array.isArray(src.media) ? src.media.filter((m) => m && m.filename && fileExistsInUploads(m.filename)) : [],
    history: Array.isArray(src.history) ? src.history.slice(0, 1500) : [],
    dailyStats: stats.slice(-90)
  };
}

export function recordLinkedInEvent(linkedinState, item) {
  if (!linkedinState) return defaultLinkedInState();
  const nowIso = item.contactedAt || new Date().toISOString();
  const dateKey = item.dateKey || localDateKey(nowIso);
  if (!Array.isArray(linkedinState.dailyStats)) linkedinState.dailyStats = [];

  let row = linkedinState.dailyStats.find((r) => r.date === dateKey);
  if (!row) {
    row = { date: dateKey, connectsSent: 0, messagesSent: 0, skipped: 0, failed: 0 };
    linkedinState.dailyStats.push(row);
    linkedinState.dailyStats.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    linkedinState.dailyStats = linkedinState.dailyStats.slice(-90);
  }

  if (item.status === 'sent') {
    if (item.connected) row.connectsSent = (row.connectsSent || 0) + 1;
    if (item.messaged) row.messagesSent = (row.messagesSent || 0) + 1;
    const entry = {
      id: item.id || crypto.randomUUID(),
      dedupeKey: String(item.dedupeKey || ''),
      profileUrl: String(item.profileUrl || ''),
      name: String(item.name || 'LinkedIn Member'),
      role: String(item.role || 'author'),
      sourceMode: String(item.sourceMode || 'feed_posts'),
      sourceLabel: String(item.sourceLabel || ''),
      messageText: String(item.messageText || '').slice(0, 400),
      connected: Boolean(item.connected),
      messaged: Boolean(item.messaged),
      contactedAt: nowIso,
      dateKey,
      status: 'sent'
    };
    linkedinState.history = [entry, ...(linkedinState.history || [])].slice(0, 1500);
  } else if (item.status === 'skipped') {
    row.skipped = (row.skipped || 0) + 1;
  } else if (item.status === 'failed') {
    row.failed = (row.failed || 0) + 1;
  }
  return linkedinState;
}

export function computeCommentsAnalyticsSummary(commentsState, todayKey = localDateKey()) {
  const c = normalizeCommentsState(commentsState);
  const rows = c.dailyStats || [];
  const todayRow = rows.find((r) => r.date === todayKey);
  const totalSent = rows.reduce((acc, r) => acc + (r.commentsSent || 0), 0);
  const totalLikes = rows.reduce((acc, r) => acc + (r.likesGiven || 0), 0);
  const totalSkipped = rows.reduce((acc, r) => acc + (r.skipped || 0), 0);
  const sentToday = todayRow?.commentsSent || 0;
  const dailyLimit = c.settings.dailyLimit;
  const todayPctOfLimit = dailyLimit > 0 ? Math.min(100, Math.round((sentToday / dailyLimit) * 100)) : 0;

  return {
    totalSent,
    totalLikes,
    totalSkipped,
    sentToday,
    likesToday: todayRow?.likesGiven || 0,
    dailyLimit,
    todayPctOfLimit
  };
}

export function defaultFriendsState() {
  return {
    currentFriendsCount: null,
    currentFriendsUpdatedAt: null,
    baselineFriendsCount: null,
    settings: { ...DEFAULT_FRIEND_SETTINGS },
    sentHistory: [],
    dailyStats: [],
    countSnapshots: []
  };
}

export function recomputeFriendDailyStats(friendsState) {
  const f = friendsState || defaultFriendsState();
  const rows = Array.isArray(f.dailyStats) ? f.dailyStats.map((r) => ({ ...r })) : [];
  rows.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));

  let prevEnd = typeof f.baselineFriendsCount === 'number' ? f.baselineFriendsCount : null;
  for (const row of rows) {
    const startCount =
      typeof row.friendsCountStart === 'number'
        ? row.friendsCountStart
        : prevEnd;
    if (row.friendsCountStart === null && startCount !== null) {
      row.friendsCountStart = startCount;
    }
    const endCount = typeof row.friendsCountEnd === 'number' ? row.friendsCountEnd : null;
    const gained =
      typeof endCount === 'number' && typeof startCount === 'number'
        ? endCount - startCount
        : (typeof row.friendsGained === 'number' ? row.friendsGained : 0);

    row.friendsGained = gained;
    row.requestsSent = Number(row.requestsSent || 0);
    row.skipped = Number(row.skipped || 0);
    row.failed = Number(row.failed || 0);
    row.acceptanceRatePct =
      row.requestsSent > 0 && typeof startCount === 'number' && typeof endCount === 'number'
        ? Math.max(0, Math.round((gained / row.requestsSent) * 1000) / 10)
        : null;
    row.listGrowthPct =
      typeof startCount === 'number' && startCount > 0 && typeof endCount === 'number'
        ? Math.round((gained / startCount) * 1000) / 10
        : null;

    if (typeof endCount === 'number') {
      prevEnd = endCount;
    }
  }
  f.dailyStats = rows.slice(-90);
  return f;
}

export function ensureTodayFriendStat(friendsState, dateKey = localDateKey()) {
  if (!Array.isArray(friendsState.dailyStats)) friendsState.dailyStats = [];
  let row = friendsState.dailyStats.find((r) => r.date === dateKey);
  if (!row) {
    const prevSorted = [...friendsState.dailyStats]
      .sort((a, b) => String(a.date).localeCompare(String(b.date)))
      .pop();
    const initialStart =
      typeof friendsState.currentFriendsCount === 'number'
        ? friendsState.currentFriendsCount
        : (typeof prevSorted?.friendsCountEnd === 'number'
            ? prevSorted.friendsCountEnd
            : friendsState.baselineFriendsCount);

    row = {
      date: dateKey,
      requestsSent: 0,
      skipped: 0,
      failed: 0,
      friendsCountStart: initialStart ?? null,
      friendsCountEnd: typeof friendsState.currentFriendsCount === 'number' ? friendsState.currentFriendsCount : null,
      friendsGained: 0,
      acceptanceRatePct: null,
      listGrowthPct: null
    };
    friendsState.dailyStats.push(row);
  }
  return row;
}

export function recordFriendsCountSnapshot(friendsState, count, nowIso = new Date().toISOString()) {
  if (typeof count !== 'number' || !Number.isFinite(count) || count < 0) return friendsState;
  const cleanCount = Math.round(count);
  if (typeof friendsState.baselineFriendsCount !== 'number') {
    friendsState.baselineFriendsCount = cleanCount;
  }
  friendsState.currentFriendsCount = cleanCount;
  friendsState.currentFriendsUpdatedAt = nowIso;

  const dateKey = localDateKey(nowIso);
  const row = ensureTodayFriendStat(friendsState, dateKey);
  if (typeof row.friendsCountStart !== 'number') {
    row.friendsCountStart = cleanCount;
  }
  row.friendsCountEnd = cleanCount;

  const snapshots = Array.isArray(friendsState.countSnapshots) ? [...friendsState.countSnapshots] : [];
  const lastSnap = snapshots[snapshots.length - 1];
  const sameHour =
    lastSnap &&
    lastSnap.count === cleanCount &&
    Math.abs(new Date(nowIso).getTime() - new Date(lastSnap.checkedAt).getTime()) < 30 * 60 * 1000;
  if (!sameHour) {
    snapshots.push({ checkedAt: nowIso, count: cleanCount });
  }
  friendsState.countSnapshots = snapshots.slice(-180);
  return recomputeFriendDailyStats(friendsState);
}

export function recordFriendRequestEvent(friendsState, item) {
  const nowIso = item.sentAt || new Date().toISOString();
  const dateKey = item.dateKey || localDateKey(nowIso);
  const row = ensureTodayFriendStat(friendsState, dateKey);

  if (item.status === 'sent') {
    row.requestsSent = (row.requestsSent || 0) + 1;
    const entry = {
      id: item.id || crypto.randomUUID(),
      profileUrl: String(item.profileUrl || ''),
      name: String(item.name || 'Facebook User'),
      mutualCount: typeof item.mutualCount === 'number' ? item.mutualCount : null,
      sentAt: nowIso,
      dateKey,
      status: 'sent',
      source: String(item.source || 'suggestions')
    };
    friendsState.sentHistory = [entry, ...(friendsState.sentHistory || [])].slice(0, 1000);
  } else if (item.status === 'skipped') {
    row.skipped = (row.skipped || 0) + 1;
  } else if (item.status === 'failed') {
    row.failed = (row.failed || 0) + 1;
  }

  return recomputeFriendDailyStats(friendsState);
}

export function computeFriendsAnalyticsSummary(friendsState, todayKey = localDateKey()) {
  const normalized = recomputeFriendDailyStats({
    ...defaultFriendsState(),
    ...(friendsState || {}),
    settings: normalizeFriendSettings(friendsState?.settings)
  });
  const rows = normalized.dailyStats || [];
  const todayRow = rows.find((r) => r.date === todayKey);

  const totalSent = rows.reduce((acc, r) => acc + (r.requestsSent || 0), 0);
  const totalSkipped = rows.reduce((acc, r) => acc + (r.skipped || 0), 0);
  const current = normalized.currentFriendsCount;
  const baseline = normalized.baselineFriendsCount;

  const totalGained =
    typeof current === 'number' && typeof baseline === 'number'
      ? current - baseline
      : rows.reduce((acc, r) => acc + (r.friendsGained || 0), 0);

  const totalGrowthPct =
    typeof baseline === 'number' && baseline > 0 && typeof current === 'number'
      ? Math.round(((current - baseline) / baseline) * 1000) / 10
      : null;

  const overallAcceptancePct =
    totalSent > 0 && typeof current === 'number' && typeof baseline === 'number'
      ? Math.max(0, Math.round((totalGained / totalSent) * 1000) / 10)
      : null;

  const sentToday = todayRow?.requestsSent || 0;
  const dailyLimit = normalized.settings.dailyLimit;
  const todayPctOfLimit = dailyLimit > 0 ? Math.min(100, Math.round((sentToday / dailyLimit) * 100)) : 0;
  const gainedToday = todayRow?.friendsGained ?? 0;

  return {
    currentFriendsCount: current,
    baselineFriendsCount: baseline,
    totalGained,
    totalGrowthPct,
    totalSent,
    totalSkipped,
    overallAcceptancePct,
    sentToday,
    dailyLimit,
    todayPctOfLimit,
    gainedToday
  };
}

function normalizeFriendsState(raw) {
  const base = defaultFriendsState();
  const src = raw && typeof raw === 'object' ? raw : {};
  const merged = {
    ...base,
    ...src,
    currentFriendsCount:
      typeof src.currentFriendsCount === 'number' ? src.currentFriendsCount : null,
    currentFriendsUpdatedAt: src.currentFriendsUpdatedAt || null,
    baselineFriendsCount:
      typeof src.baselineFriendsCount === 'number' ? src.baselineFriendsCount : null,
    settings: normalizeFriendSettings(src.settings),
    sentHistory: Array.isArray(src.sentHistory) ? src.sentHistory : [],
    dailyStats: Array.isArray(src.dailyStats) ? src.dailyStats : [],
    countSnapshots: Array.isArray(src.countSnapshots) ? src.countSnapshots : []
  };
  return recomputeFriendDailyStats(merged);
}

function defaultState() {
  return {
    link: '',
    message: '',
    firstCommentEnabled: false,
    firstCommentText: '',
    spintaxEnabled: true,
    humanWarmupEnabled: true,
    randomDelayEnabled: true,
    randomDelayJitter: 15,
    delaySeconds: DEFAULT_DELAY_SECONDS,
    mode: 'auto_post',
    autoDefaultApplied: true,
    darkTheme: false,
    hashtagPresets: DEFAULT_HASHTAG_PRESETS,
    categories: [...DEFAULT_CATEGORIES],
    targets: [],
    media: [],
    activeSessionId: null,
    sessions: [],
    analyticsPosts: [],
    friends: defaultFriendsState(),
    comments: defaultCommentsState(),
    messaging: defaultMessagingState(),
    instagramComments: defaultIgCommentsState(),
    instagramOutreach: defaultIgOutreachState(),
    linkedin: defaultLinkedInState(),
    social: defaultSocialState(),
    marketplace: defaultMarketplaceState()
  };
}

export function normalizeSocialSettings(raw = {}, prev = DEFAULT_SOCIAL_SETTINGS) {
  const merged = { ...DEFAULT_SOCIAL_SETTINGS, ...prev, ...(raw || {}) };
  const platforms = ['both', 'tiktok', 'instagram', 'omni'].includes(merged.platforms)
    ? merged.platforms
    : 'both';
  const tiktokPrivacy = [
    'PUBLIC_TO_EVERYONE',
    'MUTUAL_FOLLOW_FRIENDS',
    'SELF_ONLY'
  ].includes(merged.tiktokPrivacy)
    ? merged.tiktokPrivacy
    : 'PUBLIC_TO_EVERYONE';
  const instagramPostType = ['reel', 'post', 'story'].includes(merged.instagramPostType)
    ? merged.instagramPostType
    : 'reel';

  const rawOmniDest = merged.omniDestinations || {};
  const omniDestinations = {
    tiktok: rawOmniDest.tiktok !== false,
    instagram: rawOmniDest.instagram !== false,
    facebook: Boolean(rawOmniDest.facebook),
    insta_fb: Boolean(rawOmniDest.insta_fb),
    linkedin: Boolean(rawOmniDest.linkedin)
  };

  return {
    platforms,
    caption: String(merged.caption || ''),
    hashtags: String(merged.hashtags || '').trim(),
    tiktokCaption: String(merged.tiktokCaption || ''),
    tiktokHashtags: String(merged.tiktokHashtags ?? DEFAULT_SOCIAL_SETTINGS.tiktokHashtags).trim(),
    instagramCaption: String(merged.instagramCaption || ''),
    instagramHashtags: String(merged.instagramHashtags ?? DEFAULT_SOCIAL_SETTINGS.instagramHashtags).trim(),
    tiktokPrivacy,
    tiktokAllowComments: merged.tiktokAllowComments !== false,
    tiktokAllowDuet: merged.tiktokAllowDuet !== false,
    tiktokAllowStitch: merged.tiktokAllowStitch !== false,
    tiktokHighQualityUpload: merged.tiktokHighQualityUpload !== false,
    instagramPostType,
    instagramShareToFeed: merged.instagramShareToFeed !== false,
    instagramShareToFacebook: merged.instagramShareToFacebook !== false,
    instagramHighQualityUpload: merged.instagramHighQualityUpload !== false,
    instagramLocation: String(merged.instagramLocation || '').trim(),
    instagramDisableComments: Boolean(merged.instagramDisableComments),
    instagramHideLikeCounts: Boolean(merged.instagramHideLikeCounts),
    delayBetweenPlatformsSeconds: clampInt(merged.delayBetweenPlatformsSeconds, 3, 180, 12),
    scheduleEnabled: Boolean(merged.scheduleEnabled),
    scheduleTime: normalizeScheduleTime(merged.scheduleTime || DEFAULT_SOCIAL_SETTINGS.scheduleTime),
    lastScheduledRunDate: merged.lastScheduledRunDate ? String(merged.lastScheduledRunDate) : null,
    tiktokScheduleEnabled: Boolean(merged.tiktokScheduleEnabled),
    tiktokScheduleTime: normalizeScheduleTime(
      merged.tiktokScheduleTime || DEFAULT_SOCIAL_SETTINGS.tiktokScheduleTime
    ),
    tiktokLastScheduledRunDate: merged.tiktokLastScheduledRunDate
      ? String(merged.tiktokLastScheduledRunDate)
      : null,
    instagramScheduleEnabled: Boolean(merged.instagramScheduleEnabled),
    instagramScheduleTime: normalizeScheduleTime(
      merged.instagramScheduleTime || DEFAULT_SOCIAL_SETTINGS.instagramScheduleTime
    ),
    instagramLastScheduledRunDate: merged.instagramLastScheduledRunDate
      ? String(merged.instagramLastScheduledRunDate)
      : null,
    omniDestinations,
    omniCaption: String(merged.omniCaption || ''),
    omniHashtags: String(merged.omniHashtags ?? DEFAULT_SOCIAL_SETTINGS.omniHashtags).trim(),
    omniCustomCaptionsEnabled: Boolean(merged.omniCustomCaptionsEnabled),
    omniTiktokCaption: String(merged.omniTiktokCaption || ''),
    omniInstagramCaption: String(merged.omniInstagramCaption || ''),
    omniFacebookCaption: String(merged.omniFacebookCaption || ''),
    firstCommentEnabled: Boolean(merged.firstCommentEnabled),
    firstCommentText: String(merged.firstCommentText || ''),
    firstCommentCustomEnabled: Boolean(merged.firstCommentCustomEnabled),
    tiktokFirstComment: String(merged.tiktokFirstComment || ''),
    instagramFirstComment: String(merged.instagramFirstComment || ''),
    facebookFirstComment: String(merged.facebookFirstComment || ''),
    firstCommentDelaySeconds: clampInt(merged.firstCommentDelaySeconds, 1, 60, 4),
    telegramEnabled: merged.telegramEnabled !== false,
    telegramBotToken: String(merged.telegramBotToken || DEFAULT_SOCIAL_SETTINGS.telegramBotToken).trim(),
    telegramChatId: String(merged.telegramChatId || DEFAULT_SOCIAL_SETTINGS.telegramChatId).trim(),
    telegramAutoPublish: merged.telegramAutoPublish !== false,
    useRawCaptionOnly: Boolean(merged.useRawCaptionOnly)
  };
}

export function defaultSocialState() {
  return {
    settings: { ...DEFAULT_SOCIAL_SETTINGS },
    media: [],
    history: [],
    scheduleQueue: [],
    lastInspection: null
  };
}

function fileExistsInUploads(filename) {
  if (!filename) return false;
  if (fs.existsSync(path.join(UPLOADS_DIR, filename))) return true;
  try {
    const wsId = getActiveWorkspaceId();
    if (fs.existsSync(path.join(getWorkspaceUploadsDir(wsId), filename))) return true;
  } catch {}
  return false;
}

function normalizeSocialState(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    settings: normalizeSocialSettings(src.settings),
    media: Array.isArray(src.media)
      ? src.media
          .filter((m) => m && m.filename && fileExistsInUploads(m.filename))
          .map((m) => ({
            ...m,
            platform: ['tiktok', 'instagram', 'shared'].includes(m.platform) ? m.platform : 'shared'
          }))
      : [],
    history: Array.isArray(src.history) ? src.history.slice(0, 500) : [],
    scheduleQueue: Array.isArray(src.scheduleQueue)
      ? src.scheduleQueue
          .filter((item) => item && item.id && item.scheduledAt)
          .map((item) => ({
            id: String(item.id),
            workspaceId: String(item.workspaceId || 'default'),
            caption: String(item.caption || ''),
            destinations: Array.isArray(item.destinations) && item.destinations.length > 0
              ? item.destinations
              : ['insta_fb'],
            mediaNames: Array.isArray(item.mediaNames) ? item.mediaNames : [],
            scheduledAt: String(item.scheduledAt),
            status: ['pending', 'publishing', 'completed', 'failed', 'cancelled'].includes(item.status)
              ? item.status
              : 'pending',
            createdAt: item.createdAt || new Date().toISOString(),
            executedAt: item.executedAt || null,
            postUrl: item.postUrl || null,
            error: item.error || null,
            note: item.note || null,
            source: item.source || 'web'
          }))
      : [],
    lastInspection: src.lastInspection && typeof src.lastInspection === 'object' ? src.lastInspection : null
  };
}

export function defaultMarketplaceState() {
  return {
    settings: { ...DEFAULT_MARKETPLACE_SETTINGS },
    listing: { ...DEFAULT_MARKETPLACE_LISTING },
    media: [],
    history: []
  };
}

export function normalizeMarketplaceSettings(raw = {}, prev = DEFAULT_MARKETPLACE_SETTINGS) {
  const merged = { ...DEFAULT_MARKETPLACE_SETTINGS, ...prev, ...(raw || {}) };
  return {
    maxConcurrentWindows: clampInt(merged.maxConcurrentWindows, 1, 50, 20),
    delayBetweenWindowsSeconds: clampInt(merged.delayBetweenWindowsSeconds, 1, 60, 10),
    autoRetryFailed: Boolean(merged.autoRetryFailed),
    dryRun: Boolean(merged.dryRun),
    antiDuplicateDescription: merged.antiDuplicateDescription !== undefined ? Boolean(merged.antiDuplicateDescription) : true,
    antiDuplicateImages: merged.antiDuplicateImages !== undefined ? Boolean(merged.antiDuplicateImages) : true,
    cropVariationPercent: typeof merged.cropVariationPercent === 'number' ? Math.max(1, Math.min(merged.cropVariationPercent, 10)) : 2.5
  };
}

export function normalizeMarketplaceState(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const settings = normalizeMarketplaceSettings(src.settings);
  const rawListing = src.listing && typeof src.listing === 'object' ? src.listing : {};
  const listing = {
    title: String(rawListing.title || ''),
    price: String(rawListing.price ?? ''),
    category: String(rawListing.category || 'Electronics'),
    condition: ['new', 'like_new', 'good', 'fair'].includes(rawListing.condition) ? rawListing.condition : 'new',
    description: String(rawListing.description || ''),
    selectedWilayas: Array.isArray(rawListing.selectedWilayas)
      ? rawListing.selectedWilayas.map((w) => String(w).padStart(2, '0')).filter((w) => ALGERIAN_WILAYAS.some((aw) => aw.code === w))
      : [...DEFAULT_MARKETPLACE_LISTING.selectedWilayas]
  };

  const media = Array.isArray(src.media)
    ? src.media.filter((m) => m && m.filename && fileExistsInUploads(m.filename))
    : [];

  const history = Array.isArray(src.history)
    ? src.history.slice(0, 500).map((h) => ({
        id: String(h.id || ''),
        wilayaCode: String(h.wilayaCode || ''),
        wilayaNameAr: String(h.wilayaNameAr || ''),
        wilayaNameFr: String(h.wilayaNameFr || ''),
        status: ['pending', 'in_progress', 'published', 'dry_run', 'failed', 'skipped'].includes(h.status) ? h.status : 'pending',
        startedAt: h.startedAt || null,
        completedAt: h.completedAt || null,
        postUrl: h.postUrl || null,
        error: h.error || null,
        retryCount: Number(h.retryCount || 0)
      }))
    : [];

  return {
    settings,
    listing,
    media,
    history
  };
}

export function addScheduledPost(target, postData) {
  const state = loadState(target);
  state.social = state.social || defaultSocialState();
  state.social.scheduleQueue = state.social.scheduleQueue || [];

  const wsId = typeof target === 'string' ? target : getActiveWorkspaceId();
  const id = postData.id || `sched_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const item = {
    id,
    workspaceId: postData.workspaceId || wsId,
    caption: String(postData.caption || '').trim(),
    destinations: Array.isArray(postData.destinations) && postData.destinations.length > 0
      ? postData.destinations
      : ['insta_fb'],
    mediaNames: Array.isArray(postData.mediaNames) ? postData.mediaNames : [],
    scheduledAt: String(postData.scheduledAt),
    status: 'pending',
    createdAt: new Date().toISOString(),
    executedAt: null,
    postUrl: null,
    error: null,
    note: null,
    source: postData.source || 'web'
  };

  state.social.scheduleQueue.unshift(item);
  state.social.scheduleQueue.sort(
    (a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime()
  );
  saveState(state, target);
  return item;
}

export function cancelScheduledPost(target, id) {
  const state = loadState(target);
  if (!state.social?.scheduleQueue) return false;
  const idx = state.social.scheduleQueue.findIndex((item) => item.id === id);
  if (idx === -1) return false;
  state.social.scheduleQueue[idx].status = 'cancelled';
  saveState(state, target);
  return true;
}

export function removeScheduledPost(target, id) {
  const state = loadState(target);
  if (!state.social?.scheduleQueue) return false;
  state.social.scheduleQueue = state.social.scheduleQueue.filter((item) => item.id !== id);
  saveState(state, target);
  return true;
}

export function updateScheduledPost(target, id, updates = {}) {
  const state = loadState(target);
  if (!state.social?.scheduleQueue) return null;
  const idx = state.social.scheduleQueue.findIndex((item) => item.id === id);
  if (idx === -1) return null;
  state.social.scheduleQueue[idx] = {
    ...state.social.scheduleQueue[idx],
    ...updates
  };
  saveState(state, target);
  return state.social.scheduleQueue[idx];
}

export function getScheduledPosts(target) {
  const state = loadState(target);
  return state.social?.scheduleQueue || [];
}

export function getAllPendingScheduledPosts() {
  const results = [];
  try {
    const wsIndex = loadWorkspacesIndex();
    const wsList = wsIndex?.workspaces?.length ? wsIndex.workspaces : [{ id: 'default' }];
    for (const ws of wsList) {
      const st = loadState(ws.id);
      const queue = st.social?.scheduleQueue || [];
      for (const item of queue) {
        if (item.status === 'pending') {
          results.push({ ...item, workspaceName: ws.name || ws.id });
        }
      }
    }
  } catch {
    const st = loadState();
    const queue = st.social?.scheduleQueue || [];
    for (const item of queue) {
      if (item.status === 'pending') results.push(item);
    }
  }
  results.sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());
  return results;
}

export function buildSocialCaption(settings, platform = null) {
  if (settings?.useRawCaptionOnly) {
    const raw =
      (platform === 'tiktok' && settings?.tiktokCaption) ||
      (platform === 'instagram' && settings?.instagramCaption) ||
      (platform === 'facebook' && settings?.facebookCaption) ||
      settings?.omniCaption ||
      settings?.caption ||
      '';
    return String(raw).trim();
  }

  const parts = [];
  let cap = '';
  let tags = '';

  if (settings?.omniCustomCaptionsEnabled) {
    if (platform === 'tiktok') {
      cap = settings?.omniTiktokCaption || settings?.tiktokCaption || settings?.omniCaption || settings?.caption;
      tags = settings?.tiktokHashtags || settings?.omniHashtags || settings?.hashtags;
    } else if (platform === 'instagram') {
      cap = settings?.omniInstagramCaption || settings?.instagramCaption || settings?.omniCaption || settings?.caption;
      tags = settings?.instagramHashtags || settings?.omniHashtags || settings?.hashtags;
    } else if (platform === 'facebook') {
      cap = settings?.omniFacebookCaption || settings?.omniCaption || settings?.caption;
      tags = settings?.omniHashtags || settings?.hashtags;
    } else {
      cap = settings?.omniCaption || settings?.caption;
      tags = settings?.omniHashtags || settings?.hashtags;
    }
  } else {
    if (platform === 'tiktok') {
      cap = settings?.omniCaption || settings?.tiktokCaption || settings?.caption;
      tags = settings?.tiktokHashtags || settings?.omniHashtags || settings?.hashtags;
    } else if (platform === 'instagram') {
      cap = settings?.omniCaption || settings?.instagramCaption || settings?.caption;
      tags = settings?.instagramHashtags || settings?.omniHashtags || settings?.hashtags;
    } else if (platform === 'facebook') {
      cap = settings?.omniCaption || settings?.caption;
      tags = settings?.omniHashtags || settings?.hashtags;
    } else {
      cap = settings?.omniCaption || settings?.caption;
      tags = settings?.omniHashtags || settings?.hashtags;
    }
  }

  if (cap && String(cap).trim()) {
    parts.push(String(cap).trim());
  }
  if (tags && String(tags).trim()) {
    parts.push(String(tags).trim());
  }
  return parts.join('\n\n').trim();
}

export function buildFirstCommentText(settings, platform = null) {
  if (!settings?.firstCommentEnabled) return '';
  if (settings.firstCommentCustomEnabled) {
    if (platform === 'tiktok') {
      return String(settings.tiktokFirstComment || settings.firstCommentText || '').trim();
    }
    if (platform === 'instagram') {
      return String(settings.instagramFirstComment || settings.firstCommentText || '').trim();
    }
    if (platform === 'facebook') {
      return String(settings.facebookFirstComment || settings.firstCommentText || '').trim();
    }
  }
  return String(settings?.firstCommentText || '').trim();
}

export function recordSocialPublishEvent(socialState, item) {
  if (!socialState) return defaultSocialState();
  const nowIso = item.publishedAt || new Date().toISOString();
  const validPlatform = ['tiktok', 'instagram', 'facebook', 'omni', 'insta_fb'].includes(item.platform)
    ? item.platform
    : 'instagram';
  const entry = {
    id: item.id || crypto.randomUUID(),
    platform: validPlatform,
    status: item.status || 'published',
    captionSnippet: String(item.captionSnippet || '').slice(0, 140),
    postUrl: String(item.postUrl || ''),
    mediaNames: Array.isArray(item.mediaNames) ? item.mediaNames.slice(0, 12) : [],
    note: String(item.note || ''),
    publishedAt: nowIso,
    dateKey: item.dateKey || localDateKey(nowIso)
  };
  socialState.history = [entry, ...(socialState.history || [])].slice(0, 500);
  return socialState;
}

export function getWorkspaceDir(id = 'default') {
  return path.join(WORKSPACES_DIR, String(id || 'default').trim());
}

export function getWorkspaceStoreFile(id = 'default') {
  return path.join(getWorkspaceDir(id), 'campaign.json');
}

export function getWorkspaceProfileDir(id = 'default') {
  const wsId = String(id || 'default').trim();
  const wsProfile = path.join(getWorkspaceDir(wsId), 'fb-profile');
  if (wsId === 'default' && !fs.existsSync(wsProfile)) {
    return PROFILE_DIR;
  }
  return wsProfile;
}

export function getWorkspaceUploadsDir(id = 'default') {
  return path.join(getWorkspaceDir(id), 'uploads');
}

export function ensureWorkspaceDirs(id = 'default') {
  const dir = getWorkspaceDir(id);
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(getWorkspaceProfileDir(id), { recursive: true });
  fs.mkdirSync(getWorkspaceUploadsDir(id), { recursive: true });
}

export function migrateLegacyWorkspaceData() {
  ensureDirs();
  const defaultDir = path.join(WORKSPACES_DIR, 'default');
  const defaultStore = path.join(defaultDir, 'campaign.json');
  const defaultProfile = path.join(defaultDir, 'fb-profile');

  if (!fs.existsSync(defaultDir)) {
    fs.mkdirSync(defaultDir, { recursive: true });
  }

  // Migrate campaign.json if not present in default workspace
  if (fs.existsSync(STORE_FILE) && !fs.existsSync(defaultStore)) {
    try {
      fs.copyFileSync(STORE_FILE, defaultStore);
      console.log('[Workspaces Migration] Migrated campaign.json to workspaces/default/campaign.json');
    } catch (err) {
      console.warn('[Workspaces Migration] Failed to copy campaign.json:', err.message);
    }
  }

  // Migrate fb-profile if not present in default workspace
  if (fs.existsSync(PROFILE_DIR) && !fs.existsSync(defaultProfile)) {
    try {
      fs.cpSync(PROFILE_DIR, defaultProfile, { recursive: true });
      console.log('[Workspaces Migration] Migrated fb-profile to workspaces/default/fb-profile');
    } catch (err) {
      console.warn('[Workspaces Migration] Failed to copy fb-profile:', err.message);
    }
  }
}

export function loadWorkspacesIndex() {
  ensureDirs();
  migrateLegacyWorkspaceData();
  try {
    if (fs.existsSync(WORKSPACES_INDEX_FILE)) {
      const data = JSON.parse(fs.readFileSync(WORKSPACES_INDEX_FILE, 'utf8'));
      if (Array.isArray(data.workspaces) && data.workspaces.length > 0) {
        if (!data.activeWorkspaceId) data.activeWorkspaceId = data.workspaces[0].id;
        return data;
      }
    }
  } catch (err) {
    console.warn('[Workspaces] Error loading index, recreating defaults:', err.message);
  }
  const defaultIndex = {
    activeWorkspaceId: 'default',
    workspaces: [
      {
        id: 'default',
        name: 'الحساب الرئيسي (Main Brand)',
        color: '#2563eb',
        description: 'مساحة العمل الافتراضية وحساب فيسبوك الأساسي',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }
    ]
  };
  saveWorkspacesIndex(defaultIndex);
  return defaultIndex;
}

export function saveWorkspacesIndex(indexData) {
  ensureDirs();
  fs.writeFileSync(WORKSPACES_INDEX_FILE, JSON.stringify(indexData, null, 2), 'utf8');
}

export function getActiveWorkspaceId() {
  const index = loadWorkspacesIndex();
  return index.activeWorkspaceId || 'default';
}

export function setActiveWorkspaceId(workspaceId) {
  const index = loadWorkspacesIndex();
  const target = index.workspaces.find((w) => w.id === workspaceId);
  if (!target) {
    throw new Error(`Workspace with ID "${workspaceId}" not found.`);
  }
  index.activeWorkspaceId = workspaceId;
  saveWorkspacesIndex(index);
  return index;
}

export function createWorkspace({ name, color, description }) {
  const trimmedName = String(name || '').trim();
  if (!trimmedName) {
    throw new Error('Workspace name is required.');
  }
  const index = loadWorkspacesIndex();
  const randSuffix = crypto.randomBytes(3).toString('hex');
  const workspaceId = `ws_${Date.now()}_${randSuffix}`;

  const newWorkspace = {
    id: workspaceId,
    name: trimmedName,
    color: color && String(color).trim() ? String(color).trim() : '#2563eb',
    description: String(description || '').trim(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  ensureWorkspaceDirs(workspaceId);
  const initial = defaultState();
  saveState(initial, getWorkspaceStoreFile(workspaceId));

  index.workspaces.push(newWorkspace);
  saveWorkspacesIndex(index);
  return newWorkspace;
}

export function updateWorkspace(id, { name, color, description }) {
  const index = loadWorkspacesIndex();
  const ws = index.workspaces.find((w) => w.id === id);
  if (!ws) throw new Error(`Workspace "${id}" not found.`);
  if (name && String(name).trim()) ws.name = String(name).trim();
  if (color && String(color).trim()) ws.color = String(color).trim();
  if (description !== undefined) ws.description = String(description || '').trim();
  ws.updatedAt = new Date().toISOString();
  saveWorkspacesIndex(index);
  return ws;
}

export function deleteWorkspace(id) {
  if (id === 'default') {
    throw new Error('Cannot delete the default workspace.');
  }
  const index = loadWorkspacesIndex();
  if (index.workspaces.length <= 1) {
    throw new Error('Cannot delete the last remaining workspace.');
  }
  const wsIndex = index.workspaces.findIndex((w) => w.id === id);
  if (wsIndex === -1) {
    throw new Error(`Workspace "${id}" not found.`);
  }

  if (index.activeWorkspaceId === id) {
    index.activeWorkspaceId = 'default';
  }
  index.workspaces.splice(wsIndex, 1);
  saveWorkspacesIndex(index);

  const wsDir = getWorkspaceDir(id);
  try {
    if (fs.existsSync(wsDir)) {
      fs.rmSync(wsDir, { recursive: true, force: true });
    }
  } catch (err) {
    console.warn(`[Workspaces] Could not remove directory ${wsDir}:`, err.message);
  }

  return index;
}

function resolveStorePath(target) {
  if (typeof target === 'string' && (target.endsWith('.json') || target.includes(path.sep) || target.includes('/'))) {
    return target;
  }
  const wsId = target || getActiveWorkspaceId();
  ensureWorkspaceDirs(wsId);
  return getWorkspaceStoreFile(wsId);
}

export function loadState(target = null) {
  ensureDirs();
  const storePath = resolveStorePath(target);
  if (!fs.existsSync(storePath)) {
    const initial = defaultState();
    saveState(initial, storePath);
    return initial;
  }
  try {
    const raw = fs.readFileSync(storePath, 'utf8');
    const parsed = JSON.parse(raw);
    const needsAutoMigration = !parsed.autoDefaultApplied;
    const merged = {
      ...defaultState(),
      ...parsed,
      mode: needsAutoMigration ? 'auto_post' : (parsed.mode || 'auto_post'),
      autoDefaultApplied: true,
      delaySeconds: enforceDelay(parsed.delaySeconds),
      firstCommentEnabled: Boolean(parsed.firstCommentEnabled),
      firstCommentText: String(parsed.firstCommentText || ''),
      spintaxEnabled: parsed.spintaxEnabled !== undefined ? Boolean(parsed.spintaxEnabled) : true,
      humanWarmupEnabled: parsed.humanWarmupEnabled !== undefined ? Boolean(parsed.humanWarmupEnabled) : true,
      randomDelayEnabled: parsed.randomDelayEnabled !== undefined ? Boolean(parsed.randomDelayEnabled) : true,
      randomDelayJitter: Number.isFinite(Number(parsed.randomDelayJitter)) ? Number(parsed.randomDelayJitter) : 15,
      categories:
        Array.isArray(parsed.categories) && parsed.categories.length > 0
          ? parsed.categories.map((c) => String(c || '').trim()).filter(Boolean)
          : [...DEFAULT_CATEGORIES],
      targets: Array.isArray(parsed.targets)
        ? parsed.targets.map((t) => ({
            ...t,
            category: t.category && String(t.category).trim() ? String(t.category).trim() : 'عام'
          }))
        : [],
      media: Array.isArray(parsed.media)
        ? parsed.media.filter((m) => m && m.filename && fileExistsInUploads(m.filename))
        : [],
      hashtagPresets: Array.isArray(parsed.hashtagPresets) && parsed.hashtagPresets.length > 0
        ? parsed.hashtagPresets
        : DEFAULT_HASHTAG_PRESETS,
      activeSessionId: parsed.activeSessionId || null,
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      analyticsPosts: Array.isArray(parsed.analyticsPosts) ? parsed.analyticsPosts : [],
      friends: normalizeFriendsState(parsed.friends),
      comments: normalizeCommentsState(parsed.comments),
      messaging: normalizeMessagingState(parsed.messaging),
      instagramComments: normalizeIgCommentsState(parsed.instagramComments),
      instagramOutreach: normalizeIgOutreachState(parsed.instagramOutreach),
      linkedin: normalizeLinkedInState(parsed.linkedin),
      social: normalizeSocialState(parsed.social),
      marketplace: normalizeMarketplaceState(parsed.marketplace)
    };
    if (needsAutoMigration) {
      saveState(merged, storePath);
    }
    return merged;
  } catch {
    return defaultState();
  }
}

export function saveState(state, target = null) {
  ensureDirs();
  const storePath = resolveStorePath(target);
  fs.writeFileSync(storePath, JSON.stringify(state, null, 2), 'utf8');
  return state;
}

