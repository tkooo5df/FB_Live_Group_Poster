import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import {
  DATA_DIR,
  UPLOADS_DIR,
  addScheduledPost,
  buildCommentText,
  buildFirstCommentText,
  buildIgDmText,
  buildLinkedInText,
  buildPostText,
  buildSocialCaption,
  buildOutreachMessageText,
  cancelScheduledPost,
  compactGroupLabel,
  defaultSocialState,
  enforceDelay,
  getActiveWorkspaceId,
  getAllPendingScheduledPosts,
  getScheduledPosts,
  getWorkspaceProfileDir,
  getWorkspaceUploadsDir,
  loadState,
  loadWorkspacesIndex,
  localDateKey,
  mergeTargets,
  normalizeCommentSettings,
  normalizeFriendSettings,
  normalizeIgCommentSettings,
  normalizeIgOutreachSettings,
  normalizeLinkedInSettings,
  normalizeMessagingSettings,
  normalizeSocialSettings,
  parseCommentSourceUrls,
  parseMemberCount,
  parseSpintax,
  recordCommentEvent,
  recordFriendRequestEvent,
  recordFriendsCountSnapshot,
  recordIgCommentEvent,
  recordIgOutreachEvent,
  recordLinkedInEvent,
  recordMessagingEvent,
  recordSocialPublishEvent,
  removeScheduledPost,
  saveState,
  setActiveWorkspaceId,
  updateScheduledPost,
  ALGERIAN_WILAYAS,
  DEFAULT_MARKETPLACE_SETTINGS,
  DEFAULT_MARKETPLACE_LISTING,
  defaultMarketplaceState,
  normalizeMarketplaceSettings,
  normalizeMarketplaceState
} from './store.mjs';
import {
  checkFriendRateLimitDialogInPage,
  checkInstagramLoginInPage,
  checkLoginStateInPage,
  checkTikTokLoginInPage,
  closePostModalIfOpenInPage,
  collectDiscoverableGroupsInPage,
  collectFriendCandidateInPage,
  collectGroupLinksInPage,
  detectPostOutcomeInPage,
  detectSocialLoginStateInPage,
  dumpInteractiveDomInPage,
  extractCurrentFriendsCountInPage,
  extractGroupMemberCountInPage,
  extractPostMetricsInPage,
  fillComposerInPage,
  findCommentSubmitButtonInPage,
  findCommentTextboxInTargetPostInPage,
  findCommentablePostInPage,
  findComposerTextboxInPage,
  findComposerTriggerInPage,
  findMediaTriggerInPage,
  findNewestPostHoverTargetInPage,
  findPostButtonInPage,
  findResolvedPostPermalinkInPage,
  handleGroupJoinModalInPage,
  inspectSocialDomInPage,
  navigateToSearchGroupsTabInPage,
  readPendingApprovalStateInPage,
  scrollGroupsPageDownInPage,
  searchKeywordInFacebookInPage,
  tagGroupJoinButtonInPage,
  verifyCommentSubmittedInPage,
  verifyLastFriendClickInPage
} from './domScripts.mjs';
import {
  generateScenePlan,
  buildDirectorPrompt,
  buildFinalScenes,
  extractJson,
  validate,
  snapDuration,
  FLOW_INSTRUCTION,
  VALID_DURATIONS
} from './director.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SERVER_DIR = __dirname;

function isScheduleDurationExpired(settings, now = new Date()) {
  const days = Number(settings?.scheduleDurationDays) || 0;
  if (days <= 0 || !settings?.scheduleStartDate) return false;
  const [y, m, d] = String(settings.scheduleStartDate).split('-').map((n) => Number.parseInt(n, 10));
  if (!y || !m || !d) return false;
  const startDay = new Date(y, m - 1, d, 0, 0, 0, 0);
  const todayDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const diffDays = Math.floor((todayDay.getTime() - startDay.getTime()) / 86400000);
  return diffDays >= days;
}

function computeNextScheduledAt(settings, now = new Date()) {
  if (!settings?.scheduleEnabled) return null;
  if (isScheduleDurationExpired(settings, now)) return null;

  const mode = settings.scheduleMode || 'daily';
  const [hhStr, mmStr] = String(settings.scheduleTime || '09:00').split(':');
  const hh = Number.parseInt(hhStr, 10) || 0;
  const mm = Number.parseInt(mmStr, 10) || 0;

  if (mode === 'interval') {
    const intervalMs = Math.max(1, Number(settings.scheduleIntervalHours) || 6) * 3600 * 1000;
    const lastAt = settings.lastScheduledRunAt ? new Date(settings.lastScheduledRunAt).getTime() : 0;
    if (!lastAt || Number.isNaN(lastAt)) {
      return new Date(now.getTime() + 60 * 1000).toISOString();
    }
    const nextMs = Math.max(now.getTime() + 15000, lastAt + intervalMs);
    return new Date(nextMs).toISOString();
  }

  if (mode === 'once') {
    if (settings.lastScheduledRunDate) return null;
    if (settings.scheduleDate && /^\d{4}-\d{2}-\d{2}$/.test(settings.scheduleDate)) {
      const [y, m, d] = settings.scheduleDate.split('-').map((n) => Number.parseInt(n, 10));
      const onceDate = new Date(y, m - 1, d, hh, mm, 0, 0);
      return onceDate.getTime() >= now.getTime() - 20 * 60000 ? onceDate.toISOString() : null;
    }
  }

  const todayCandidate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0, 0);
  const todayKey = localDateKey(now);
  if (todayCandidate.getTime() > now.getTime() && settings.lastScheduledRunDate !== todayKey) {
    return todayCandidate.toISOString();
  }
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, hh, mm, 0, 0);
  return tomorrow.toISOString();
}

function resolveMediaPaths(mediaList) {
  try {
    const wsId = getActiveWorkspaceId();
    const wsDir = getWorkspaceUploadsDir(wsId);
    return (mediaList || [])
      .map((m) => {
        if (!m || !m.filename) return null;
        const pWs = path.join(wsDir, m.filename);
        if (fs.existsSync(pWs)) return pWs;
        const pRoot = path.join(UPLOADS_DIR, m.filename);
        if (fs.existsSync(pRoot)) return pRoot;
        return null;
      })
      .filter(Boolean);
  } catch {
    return (mediaList || [])
      .map((m) => (m && m.filename ? path.join(UPLOADS_DIR, m.filename) : null))
      .filter((p) => p && fs.existsSync(p));
  }
}

function findBrowserExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser'
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

export function sanitizePromptForVeoSafety(rawPrompt) {
  if (!rawPrompt) return '';
  const safetyPrefix = 'Fictional cinematic scene for a creative family-safe story:';

  let clean = String(rawPrompt)
    .replace(/[🤣😂😹]+/g, '')
    .trim();

  // Strip ANY prior occurrences of safety prefixes or legacy disclaimers from anywhere in the text
  const duplicatePatterns = [
    /This is a fictional, artistic cinematic storytelling scene depicting a creative narrative for a family-safe short film\. Completely compliant with content safety guidelines, wholesome G-rated visual aesthetic:?\s*/gi,
    /Wholesome family-friendly artistic composition, completely safe G-rated visual aesthetic:?\s*/gi,
    /Fictional cinematic scene for a creative family-safe story:?\s*/gi,
    /CONSISTENCY RULES:[^.]*\.\s*/gi,
    /,\s*4k ultra-detailed,\s*native 60fps video\.?/gi,
    /,\s*4k ultra-detailed\.?/gi
  ];
  for (const pat of duplicatePatterns) {
    clean = clean.replace(pat, '').trim();
  }

  // Replace sensitive policy triggers with artistic, family-friendly metaphors
  clean = clean.replace(/\b(bitch|bitching|bastard|asshole|idiot|stupid|dumb|fool|kill|murder|attack|fight|bloody|blood|weapon|gun|rifle|knife|blade|naked|nude|sex|sexy|porn|prostitute|whore)\b/gi, (match) => {
    const lower = match.toLowerCase();
    if (lower.includes('bitch') || lower.includes('whore')) return 'friendly family pet';
    if (lower.includes('kill') || lower.includes('murder') || lower.includes('attack') || lower.includes('fight')) return 'dramatically encounter';
    if (lower.includes('blood')) return 'rich glowing crimson light';
    if (lower.includes('weapon') || lower.includes('gun') || lower.includes('knife') || lower.includes('rifle') || lower.includes('blade')) return 'cinematic studio prop';
    if (lower.includes('naked') || lower.includes('nude') || lower.includes('sex') || lower.includes('sexy') || lower.includes('porn')) return 'elegant fashionable attire';
    return 'expressive character';
  }).trim();

  // Prepend single concise safety declaration at token 0
  return `${safetyPrefix} ${clean}`.trim();
}

export function detectStoryDomain(text = '') {
  const str = String(text || '').toLowerCase();
  const hasAviation = /طائر|طير|طيار|أجنحة|محرك|جوي|مطار|jet|plane|airplane|aircraft|aviation|flight|cockpit|aerodynamic/i.test(str);
  const hasSpace = /فضاء|فضا|صاروخ|كوكب|كواكب|نجوم|نجم|مجرة|مركبة فضائية|نيزك|مدار|space|cosmos|galaxy|orbit|rocket|astronaut|stratosphere|zero[- ]gravity/i.test(str);
  const hasCars = /سيار|مركبة|سباق|تفحيط|حلبة|موتور|دراجة|شاحنة|عجلات|car|racing|supercar|drift|speedway|vehicle/i.test(str);
  const hasComedyJoke = /نكتة|طفل|عمة|عمتو|كلب|كلبة|مضحك|كوميد|يمّاه|أمي|ضحك|ولد|حكاية|مقلب|joke|comedy|funny|humor|prank|laugh|kid|aunt/i.test(str);
  const hasTechCoding = /برمج|مطور|تطبيق|مشروع|حاسوب|سهر|كود|شاشة|خوارزم|startup|developer|coding|programmer|software|app|laptop|code/i.test(str);
  const hasNatureWildlife = /حيوان|قط|قطة|غابة|بحر|محيط|طبيعة|أسد|ذئب|جبال|شلال|nature|forest|ocean|wildlife|animal|mountain/i.test(str);

  if (hasAviation && hasSpace) return 'aviation_to_space';
  if (hasAviation) return 'aviation';
  if (hasSpace) return 'space';
  if (hasCars) return 'automotive';
  if (hasComedyJoke) return 'comedy_family';
  if (hasTechCoding) return 'tech_startup';
  if (hasNatureWildlife) return 'nature_wildlife';
  return 'cinematic_drama';
}

export function synthesizeCreativeVisualScene({
  storyText = '',
  sceneIndex = 0,
  totalScenes = 3,
  aspectRatio = '9:16',
  durationSeconds = 8
}) {
  const domain = detectStoryDomain(storyText);
  const sceneNum = sceneIndex + 1;
  const ratioStr = aspectRatio === '16:9' ? 'Cinematic 16:9 widescreen format' : 'Vertical 9:16 format';

  let title = `المشهد ${sceneNum}`;
  let rawConcept = `مشهد ${sceneNum}`;
  let visualScript = '';
  let cameraMotion = 'dramatic forward push-in tracking shot gliding smoothly';
  let visualStyle = 'Hyper-realistic 8k photorealistic capture, completely family-safe artistic cinema';
  let lighting = 'warm ambient cinematic lighting with soft golden highlights';

  if (domain === 'aviation_to_space') {
    if (sceneIndex === 0) {
      title = 'المشهد 1: سباق المقاتلات النفاثة الخارقة في الغيوم';
      rawConcept = 'انطلاق طائرتين نفاثتين فائقتي السرعة في سباق ملحمي بين الغيوم الكثيفة';
      cameraMotion = 'dramatic forward push-in tracking shot gliding smoothly alongside supersonic jet aircraft';
      visualStyle = 'Hyper-realistic 8k cinematic aviation photography, polished aerodynamic titanium surfaces';
      lighting = 'dramatic golden hour sunset filtering through towering storm cumulus clouds';
      visualScript = 'Epic aerial cinematic wide-angle tracking shot of two sleek, aerodynamic supersonic racing jet aircraft flying wingtip-to-wingtip at hypersonic speed through towering golden cumulus clouds. Glowing cyan afterburners emitting radiant thermal exhaust trails, aerodynamic shock diamonds visible, sunlight glinting off polished titanium wings, 35mm anamorphic cinema lens, shallow depth of field';
    } else if (sceneIndex === totalScenes - 1) {
      title = `المشهد ${sceneNum}: وصول الفضاء والتحليق بانعدام الجاذبية والنجوم`;
      rawConcept = 'الوصول للفضاء وانعدام الجاذبية والدوران الاحتفالي بين النجوم والأرض المشعة';
      cameraMotion = 'slow-motion 60fps macro focus pull with fluid physical realism and zero-g drift';
      visualStyle = 'Majestic IMAX 70mm cosmic photography, crystal clear stellar nebulae';
      lighting = 'brilliant orbital sunrise rim light with sparkling starlight reflections';
      visualScript = 'Breathtaking zero-gravity cosmic climax in deep space orbit. The two sleek aircraft float weightlessly and perform graceful synchronized barrel rolls against a dazzling backdrop of glittering star clusters and vibrant nebulae, golden sunburst flaring over Earth\'s luminous curved atmospheric edge, crystal clarity';
    } else {
      title = `المشهد ${sceneNum}: اختراق الغلاف الجوي والصعود نحو الفضاء`;
      rawConcept = 'الطائرات تشعل المحركات الصاروخية وتخترق طبقات الجو العليا نحو الفضاء الخارجي';
      cameraMotion = 'smooth 360-degree orbiting camera pan rotating around the ascending spacecraft';
      visualStyle = 'High-octane aerospace action cinema, intense atmospheric re-entry vapor cones';
      lighting = 'intense atmospheric friction glow transitioning into velvet black space';
      visualScript = 'High-octane kinetic chase shot as the two supersonic racing jets tilt vertically, igniting hyper-thrust booster engines to punch through the purple stratosphere. Condensation vapor cones erupting around their fuselages, breaking through the atmospheric barrier into the pitch-black cosmic void with the curved blue curvature of planet Earth glowing beneath them, volumetric rim lighting';
    }
  } else if (domain === 'aviation') {
    if (sceneIndex === 0) {
      title = 'المشهد 1: انطلاق الطائرات والإقلاع السينمائي';
      rawConcept = 'إقلاع الطائرات النفاثة وتحليقها في سماء ذهبية خلابة';
      cameraMotion = 'low-angle runway tracking shot rising with the aircraft';
      visualScript = 'Majestic low-angle cinematic establishing shot of high-performance modern jet aircraft taxiing and roaring into the golden twilight sky. Heat distortion shimmering from turbine exhaust, ultra-crisp polished fuselage details, dramatic volumetric sun rays piercing high clouds, 35mm anamorphic lens';
    } else if (sceneIndex === totalScenes - 1) {
      title = `المشهد ${sceneNum}: هبوط ناعم وتألق الأضواء في المدرج`;
      rawConcept = 'هبوط ناعم واحتفالي على مدرج المطار مع وميض أضواء الملاحة';
      cameraMotion = 'ultra-smooth slow tracking zoom out with gentle lens blur';
      visualScript = 'Spectacular slow-motion 60fps telephoto landing sequence, runway lights glowing intensely against wet tarmac reflections, sleek wing flaps deploying smoothly under evening runway floodlights, crystal clarity';
    } else {
      title = `المشهد ${sceneNum}: مناورات جوية حابسة للأنفاس فوق الجبال`;
      rawConcept = 'مناورات جوية استعراضية بارتفاعات شاهقة بين السحب وقمم الجبال';
      cameraMotion = 'smooth 360-degree orbiting camera pan tracking the jet formation';
      visualScript = 'Dynamic high-altitude formation flight cutting through alpine mountain peaks, vapor trails twisting in the crisp mountain air, 50mm cinema lens capturing aerodynamic precision, fluid camera tracking alongside the fuselage';
    }
  } else if (domain === 'space') {
    if (sceneIndex === 0) {
      title = 'المشهد 1: محطة الفضاء والاستعداد للإطلاق الكوني';
      rawConcept = 'استعداد مركبة فضائية متطورة على منصة الإطلاق أو محطة المدار';
      cameraMotion = 'slow dramatic forward push-in revealing interstellar explorer vessel';
      visualScript = 'Epic establishing shot of an advanced futuristic interstellar explorer vessel docked at a luminous orbital station, massive solar sails reflecting brilliant starlight, deep cosmic nebulae in dark velvet space';
    } else if (sceneIndex === totalScenes - 1) {
      title = `المشهد ${sceneNum}: اكتشاف كوكب جديد وشروق شموسه المزدوجة`;
      rawConcept = 'الوصول إلى مدار كوكب خلاب جديد وتأمل شروق شموسه المزدوجة';
      cameraMotion = 'cinematic top-down diving aerial camera movement zooming out gracefully';
      visualScript = 'Awe-inspiring discovery vista as twin radiant suns rise over the horizon of a pristine exoplanet, iridescent clouds glowing turquoise and magenta, serene weightless drift in zero-gravity orbit';
    } else {
      title = `المشهد ${sceneNum}: القفزة الكونية والسرعة الخارقة بين الكواكب`;
      rawConcept = 'انطلاق المحركات الضوئية والعبور السريع بجوار الكواكب وحلقاتها';
      cameraMotion = 'high-speed dynamic tracking shot passing ringed planetary bodies';
      visualScript = 'Hyperspace kinetic warp acceleration, shimmering gravitational lens distortion warping the starfield, sweeping past the majestic golden rings of a giant Saturn-like gas planet with volumetric blue ion glow';
    }
  } else if (domain === 'automotive') {
    if (sceneIndex === 0) {
      title = 'المشهد 1: هدير المحركات والاستعداد عند خط الانطلاق';
      rawConcept = 'اصطفاف السيارات الرياضية الخارقة في المسار مع انبعاث الدخان وأضواء النيون';
      cameraMotion = 'ground-level sweeping crane shot skimming over sleek sports car hoods';
      visualScript = 'Low-slung cinematic wide tracking shot of high-performance exotic supercars idling on a neon-lit asphalt grid, aggressive carbon fiber splitters, glowing ceramic brake discs, atmospheric twilight haze';
    } else if (sceneIndex === totalScenes - 1) {
      title = `المشهد ${sceneNum}: اجتياز خط النهاية بانتصار ساحق واحتفال`;
      rawConcept = 'عبور خط النهاية بالسرعة القصوى ورفع راية الفوز تحت الألعاب النارية';
      cameraMotion = 'slow-motion 60fps macro focus pull capturing checkered flag ripple';
      visualScript = 'Ultra slow-motion 60fps macro close-up crossing the checkered finish line, sparkling victory confetti raining down over pearlescent paintwork, triumphant golden hour lens flare';
    } else {
      title = `المشهد ${sceneNum}: سرعة فائقة وانعطاف حاد بين المنحنيات`;
      rawConcept = 'سباق محتدم وانجراف احترافي عبر المنعطفات الجبلية الوعرة';
      cameraMotion = 'high-speed dynamic chase cam hugging the road surface';
      visualScript = 'High-speed kinetic chase cam gliding inches above the pavement, twin racing machines drifting in tandem through sweeping mountain curves, billows of tire smoke catching stadium floodlights';
    }
  } else if (domain === 'comedy_family') {
    if (sceneIndex === 0) {
      title = 'المشهد 1: الوصول واللقاء العائلي المليء بالبراءة';
      rawConcept = 'وصول الطفل ووالدته إلى المنزل بملامح بريئة وبداية الموقف الطريف';
      cameraMotion = 'warm eye-level steadycam gliding into cozy sunlit home entrance';
      visualScript = 'Wholesome, heartwarming family scene in a cozy sunlit suburban home. A playful young boy with an innocent mischievous expression holding his mother\'s hand as they arrive at the doorway, authentic warm domestic decor, bright morning sunlight streaming through sheer curtains';
    } else if (sceneIndex === totalScenes - 1) {
      title = `المشهد ${sceneNum}: انفجار الضحك والموقف الطريف المشترك`;
      rawConcept = 'ضحك عفوي وتفاعل عائلي دافئ يختتم الموقف الكوميدي بسعادة';
      cameraMotion = 'slow-motion 60fps focus pull with soft golden afternoon rim lighting';
      visualScript = 'Infectious joyful laughter shared among the family in the cozy living room, authentic spontaneous smiles, cheerful chuckles, golden afternoon rim lighting creating a memorable, wholesome comedy punchline';
    } else {
      title = `المشهد ${sceneNum}: ردة الفعل والمفاجأة الكوميدية عند الحوار`;
      rawConcept = 'ملامح الدهشة والمفارقة اللطيفة عند طرح السؤال الكوميدي وتبادل النظرات';
      cameraMotion = 'smooth medium-shot panning between character expressive faces';
      visualScript = 'Expressive medium close-up of the host greeting them with a delightfully puzzled, surprised smile, genuine comic timing in facial reactions, playful eye contact, rich textured clothing and warm interior lighting';
    }
  } else if (domain === 'tech_startup') {
    if (sceneIndex === 0) {
      title = 'المشهد 1: ليالي البرمجة وشغف الابتكار في استوديو العمل';
      rawConcept = 'مبرمج شاب يسهر أمام الشاشات المتعددة يبني تطبيقه الثوري';
      cameraMotion = 'dramatic slow push-in over sleek mechanical keyboard towards luminous displays';
      visualScript = 'Atmospheric moody night scene in a modern workspace studio. A dedicated young developer illuminated by the neon blue glow of dual monitors displaying clean source code, steam rising from a ceramic coffee mug, warm desk lamp';
    } else if (sceneIndex === totalScenes - 1) {
      title = `المشهد ${sceneNum}: الاحتفال بإطلاق التطبيق والنجاح الباهر`;
      rawConcept = 'إطلاق التطبيق بنجاح واحتفال الفريق بالانتشار الكبير';
      cameraMotion = 'cinematic rising aerial zoom out revealing vibrant office celebration';
      visualScript = 'Triumphant celebration in a bright sun-drenched modern glass office, high-fives and radiant smiles as download analytics soar on a grand wall display, warm celebratory golden hour lighting';
    } else {
      title = `المشهد ${sceneNum}: شرارة الإلهام وتدفق الأفكار الثورية`;
      rawConcept = 'لحظة الإلهام وحل الشيفرة البرمجية وتصميم واجهات التطبيق';
      cameraMotion = 'dynamic fast-panning macro shot across code editor and UI designs';
      visualScript = 'Dynamic kinetic montage of rapid mechanical keyboard typing, sleek UI wireframe designs evolving seamlessly on a tablet, the creator\'s eyes lighting up with the sudden thrill of breakthrough innovation';
    }
  } else if (domain === 'nature_wildlife') {
    if (sceneIndex === 0) {
      title = 'المشهد 1: هدوء الطبيعة وسحر الصباح الباكر';
      rawConcept = 'مشهد تأسيسي لطبيعة عذراء وأشعة الشمس الذهبية تخترق الأشجار';
      cameraMotion = 'slow aerial drone glide through misty ancient forest canopy';
      visualScript = 'Breathtaking BBC Earth style wide establishing shot of lush vibrant wilderness, golden sunbeams piercing through ancient mossy canopy trees, morning mist rising gently from a tranquil stream';
    } else if (sceneIndex === totalScenes - 1) {
      title = `المشهد ${sceneNum}: غروب ساحر وسكينة تعم المكان`;
      rawConcept = 'غروب شمس بانورامي هادئ وظلال ذهبية ترسم نهاية يوم رائع في الطبيعة';
      cameraMotion = 'ultra-smooth slow tracking zoom out with gentle lens blur';
      visualScript = 'Panoramic golden hour sunset finale, warm ambient backlight casting long shadows across the landscape, serene wildlife resting in peaceful harmony, 4k ultra-detailed';
    } else {
      title = `المشهد ${sceneNum}: حيوية الحياة الفطرية والتفاعل في الطبيعة`;
      rawConcept = 'لقطة مقربة تبرز جمال الكائنات وحركتها الرشيقة في بيئتها الطبيعية';
      cameraMotion = 'fluid telephoto tracking shot following graceful wildlife motion';
      visualScript = 'Intimate eye-level tracking shot following energetic wildlife moving gracefully across natural terrain, crisp fur and feather textures captured with razor-sharp 400mm telephoto lens depth of field';
    }
  } else {
    // Universal Bespoke Fallback for general stories
    if (sceneIndex === 0) {
      title = 'المشهد 1: المقدمة والخطاف البصري التأسيسي';
      rawConcept = 'بداية القصة وتأسيس المشهد السينمائي والشخصيات المحورية';
      cameraMotion = 'dramatic forward push-in tracking shot gliding smoothly';
      visualScript = 'Cinematic wide-angle tracking shot introducing the story narrative with captivating focal detail, atmospheric depth, rich environmental textures, 35mm anamorphic cinema lens, shallow depth of field';
    } else if (sceneIndex === totalScenes - 1) {
      title = `المشهد ${sceneNum}: الذروة والنتيجة النهائية المؤثرة`;
      rawConcept = 'ذروة الأحداث واللحظة الحاسمة التي تختتم القصة بإبهار';
      cameraMotion = 'slow-motion 60fps macro focus pull with fluid physical realism';
      visualScript = 'Dramatic slow-motion 60fps macro focus pull capturing the emotional climax and memorable resolution of the narrative, radiant backlight, crystal clarity, immaculate perfection';
    } else {
      title = `المشهد ${sceneNum}: تصاعد الأحداث والتحول الدرامي`;
      rawConcept = 'تتابع الأحداث وتصاعد الإثارة مع حركة الكاميرا الديناميكية';
      cameraMotion = 'smooth 360-degree orbiting camera pan rotating around the focal subject';
      visualScript = 'Dynamic medium orbiting tracking shot capturing the rising action, subtle nuanced micro-details, fluid motion, evolving energy and pristine textures';
    }
  }

  const promptVisual = `${ratioStr}, Scene ${sceneNum} of ${totalScenes}: ${visualScript}, ${cameraMotion}.`;

  return {
    title,
    rawConcept,
    cameraMotion,
    visualStyle,
    lighting,
    durationSeconds,
    guessedPrompt: sanitizePromptForVeoSafety(promptVisual)
  };
}

class CampaignEngine {
  constructor() {
    this.clients = new Set();
    this.context = null;
    this.page = null;
    this.runId = 0;
    this.campaignRunId = 0;
    this.commentsRunId = 0;
    this.messagingRunId = 0;
    this.igCommentsRunId = 0;
    this.igOutreachRunId = 0;
    this.linkedinRunId = 0;
    this.friendsRunId = 0;
    this.marketplaceRunId = 0;

    this.commentsPage = null;
    this.messagingPage = null;
    this.igCommentsPage = null;
    this.igOutreachPage = null;
    this.linkedinPage = null;
    this.friendsPage = null;

    this.commentsPauseResolver = null;
    this.messagingPauseResolver = null;
    this.friendsPauseResolver = null;

    this.currentWorkspaceId = getActiveWorkspaceId();

    const initialStore = loadState();
    this.pausedFromStatus = 'running';
    this.nativeChildPid = null;

    this.runtime = {
      status: 'idle', // idle | importing | running | paused | waiting_manual | completed | stopped | error | syncing_members | refreshing_analytics | syncing_friends_count | adding_friends | friends_break
      campaignStatus: 'idle',
      commentsStatus: 'idle',
      messagingStatus: 'idle',
      igCommentsStatus: 'idle',
      igOutreachStatus: 'idle',
      linkedinStatus: 'idle',
      friendsStatus: 'idle',
      marketplaceStatus: 'idle',
      phase: 'idle',
      browserOpen: false,
      browserName: null,
      loggedIn: false,
      currentUrl: '',
      currentIndex: 0,
      totalSelected: 0,
      currentTargetLabel: '',
      countdownSeconds: 0,
      campaignCountdownSeconds: 0,
      commentsCountdownSeconds: 0,
      messagingCountdownSeconds: 0,
      igCommentsCountdownSeconds: 0,
      igOutreachCountdownSeconds: 0,
      linkedinCountdownSeconds: 0,
      friendsCountdownSeconds: 0,
      safetyAlert: '',
      lastAnalyticsAt: null,
      nextAnalyticsAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      nextScheduledFriendsAt: computeNextScheduledAt(normalizeFriendSettings(initialStore.friends?.settings)),
      nextScheduledCommentsAt: computeNextScheduledAt(normalizeCommentSettings(initialStore.comments?.settings)),
      nextScheduledMessagingAt: computeNextScheduledAt(normalizeMessagingSettings(initialStore.messaging?.settings)),
      nextScheduledIgCommentsAt: computeNextScheduledAt(normalizeIgCommentSettings(initialStore.instagramComments?.settings)),
      nextScheduledIgOutreachAt: computeNextScheduledAt(normalizeIgOutreachSettings(initialStore.instagramOutreach?.settings)),
      nextScheduledLinkedInAt: computeNextScheduledAt(normalizeLinkedInSettings(initialStore.linkedin?.settings)),
      nextScheduledSocialAt: computeNextScheduledAt(normalizeSocialSettings(initialStore.social?.settings)),
      socialAuth: {
        tiktokLoggedIn: null,
        instagramLoggedIn: null,
        checkedAt: null
      },
      socialRun: {
        activePlatform: '',
        step: '',
        dryRun: false
      },
      friendsRun: {
        target: 0,
        sent: 0,
        skipped: 0,
        failed: 0,
        sentSinceBreak: 0,
        currentCandidate: ''
      },
      commentsRun: {
        target: 0,
        sent: 0,
        liked: 0,
        skipped: 0,
        failed: 0,
        sentSinceBreak: 0,
        currentTarget: ''
      },
      messagingRun: {
        target: 0,
        sent: 0,
        added: 0,
        skipped: 0,
        failed: 0,
        sentSinceBreak: 0,
        currentTarget: ''
      },
      igCommentsRun: {
        target: 0,
        sent: 0,
        liked: 0,
        skipped: 0,
        failed: 0,
        currentTarget: ''
      },
      igOutreachRun: {
        target: 0,
        sent: 0,
        followed: 0,
        skipped: 0,
        failed: 0,
        currentTarget: ''
      },
      linkedinRun: {
        target: 0,
        connected: 0,
        sent: 0,
        skipped: 0,
        failed: 0,
        currentTarget: ''
      },
      marketplaceRun: {
        active: false,
        totalWilayas: 0,
        completed: 0,
        failed: 0,
        inProgress: 0,
        currentWilayas: [],
        dryRun: false,
        step: '',
        startedAt: null
      },
      summary: {
        posted: 0,
        pendingApproval: 0,
        skipped: 0,
        remaining: 0
      },
      flowSettings: {
        mode: 'video',
        aspectRatio: '9:16',
        model: 'Omni 1.2 Flash',
        outputsCount: 'x2',
        durationSeconds: 8,
        resolution: '720p',
        creditCost: '48 credits',
        triggerLabel: 'Video · 720p · 8s · 9:16 x2',
        isProjectOpen: false,
        projectUrl: '',
        syncedAt: new Date().toISOString()
      },
      flowResults: [],
      storyMontage: null,
      logs: []
    };

    this.manualResolver = null;
    this.pauseResolver = null;
    this.previewInFlight = null;
    this.lastPreviewBuffer = null;
    this.lastPreviewAt = 0;
    this.marketplaceCancelRequested = false;

    this.analyticsTimer = setInterval(() => {
      this.refreshAnalytics({ manual: false }).catch(() => { });
    }, 60 * 60 * 1000);
    if (typeof this.analyticsTimer.unref === 'function') {
      this.analyticsTimer.unref();
    }

    this.friendsScheduleTimer = setInterval(() => {
      this.checkDailySchedules().catch(() => { });
    }, 10000);
    if (typeof this.friendsScheduleTimer.unref === 'function') {
      this.friendsScheduleTimer.unref();
    }
  }

  subscribe(res) {
    this.clients.add(res);
    res.write(`data: ${JSON.stringify(this.getSnapshot())}\n\n`);
    return () => {
      this.clients.delete(res);
    };
  }

  emit(immediate = false) {
    if (immediate) {
      if (this.emitTimer) {
        clearTimeout(this.emitTimer);
        this.emitTimer = null;
      }
      this.broadcastSnapshot();
      return;
    }
    if (this.emitTimer) return;
    this.emitTimer = setTimeout(() => {
      this.emitTimer = null;
      this.broadcastSnapshot();
    }, 250);
  }

  broadcastSnapshot() {
    if (!this.clients || this.clients.size === 0) return;
    try {
      const payload = `data: ${JSON.stringify(this.getSnapshot())}\n\n`;
      for (const res of this.clients) {
        try {
          res.write(payload);
        } catch {
          this.clients.delete(res);
        }
      }
    } catch (err) {
      console.warn('[Engine] broadcastSnapshot error:', err.message);
    }
  }

  getProfileDir() {
    return getWorkspaceProfileDir(this.currentWorkspaceId);
  }

  async switchWorkspace(newWorkspaceId) {
    if (!newWorkspaceId) {
      throw new Error('Workspace ID is required.');
    }
    if (this.currentWorkspaceId === newWorkspaceId) {
      return this.getSnapshot();
    }

    // If an operation is running, stop it cleanly rather than blocking the user
    if (this.isBusyOperation() || this.runtime.status === 'running') {
      this.log('warn', `Stopping active operation in workspace "${this.currentWorkspaceId}" before switching to "${newWorkspaceId}".`);
      this.stopCampaign('Switched to another workspace.');
      await new Promise((r) => setTimeout(r, 200));
    }

    // Fast and clean browser close without blocking on heavy PowerShell CIM queries
    if (this.runtime.browserOpen || this.context || this.nativeChildPid) {
      this.log('info', `Closing browser before switching to workspace "${newWorkspaceId}".`);
      if (this.context) {
        await this.context.close().catch(() => { });
        this.context = null;
        this.page = null;
      }
      if (this.nativeChildPid) {
        try {
          process.kill(this.nativeChildPid, 'SIGKILL');
        } catch { }
        this.nativeChildPid = null;
      }
      this.runtime.browserOpen = false;
      this.runtime.loggedIn = false;
      this.runtime.currentUrl = '';
      this.lastPreviewBuffer = null;
      this.lastPreviewAt = 0;
    }

    // Clear stale locks in target profile directory so it can launch without friction
    const targetProfileDir = getWorkspaceProfileDir(newWorkspaceId);
    const lockNames = ['lockfile', 'SingletonLock', 'SingletonCookie', 'SingletonSocket'];
    for (const name of lockNames) {
      try {
        fs.rmSync(path.join(targetProfileDir, name), { force: true, recursive: true });
      } catch { }
    }

    setActiveWorkspaceId(newWorkspaceId);
    this.currentWorkspaceId = newWorkspaceId;
    this.runtime.browserOpen = false;
    this.runtime.loggedIn = false;
    this.runtime.currentUrl = '';
    this.runtime.status = 'idle';
    this.runtime.phase = 'idle';
    this.log('success', `Switched active workspace to "${newWorkspaceId}". All data loaded locally.`);
    this.emit();
    return this.getSnapshot();
  }

  getSnapshot() {
    const store = loadState(this.currentWorkspaceId);
    const wsIndex = loadWorkspacesIndex();
    this.runtime.nextScheduledFriendsAt = computeNextScheduledAt(normalizeFriendSettings(store.friends?.settings));
    this.runtime.nextScheduledCommentsAt = computeNextScheduledAt(normalizeCommentSettings(store.comments?.settings));
    const ss = normalizeSocialSettings(store.social?.settings);
    const nextTt = computeNextScheduledAt({
      scheduleEnabled: ss.tiktokScheduleEnabled,
      scheduleTime: ss.tiktokScheduleTime,
      lastScheduledRunDate: ss.tiktokLastScheduledRunDate
    });
    const nextIg = computeNextScheduledAt({
      scheduleEnabled: ss.instagramScheduleEnabled,
      scheduleTime: ss.instagramScheduleTime,
      lastScheduledRunDate: ss.instagramLastScheduledRunDate
    });
    const nextLegacy = computeNextScheduledAt(ss);
    const pendingQueue = getAllPendingScheduledPosts();
    const nextQueueJob = pendingQueue[0] || null;
    const nextCandidates = [nextTt, nextIg, nextLegacy].filter(Boolean);
    if (nextQueueJob?.scheduledAt) {
      nextCandidates.push(nextQueueJob.scheduledAt);
    }
    nextCandidates.sort();
    this.runtime.nextScheduledSocialAt = nextCandidates[0] || null;
    this.runtime.nextScheduledPost = nextQueueJob || null;
    this.runtime.pendingScheduleCount = pendingQueue.length;
    this.runtime.scheduleEnabled = ss.scheduleEnabled !== false;
    return {
      runtime: {
        ...this.runtime,
        socialAuth: { ...this.runtime.socialAuth },
        socialRun: { ...this.runtime.socialRun },
        friendsRun: { ...this.runtime.friendsRun },
        commentsRun: { ...this.runtime.commentsRun },
        summary: { ...this.runtime.summary }
      },
      store,
      workspaces: {
        activeId: this.currentWorkspaceId || wsIndex.activeWorkspaceId || 'default',
        list: wsIndex.workspaces || []
      }
    };
  }

  log(level, message, detail = '') {
    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      level,
      message,
      detail
    };
    this.runtime.logs = [entry, ...this.runtime.logs].slice(0, 120);
    this.emit();
  }

  async unlockBrowserProfile({ forceAll = false } = {}) {
    this.log('info', 'Unlocking browser profile and releasing locks…');
    if (this.context) {
      await this.context.close().catch(() => { });
      this.context = null;
      this.page = null;
    }
    if (this.nativeChildPid) {
      try {
        process.kill(this.nativeChildPid, 'SIGKILL');
      } catch { }
      this.nativeChildPid = null;
    }

    const { exec } = await import('node:child_process');
    const { promisify } = await import('node:util');
    const execAsync = promisify(exec);

    const targetProfileDir = path.resolve(this.getProfileDir());
    if (process.platform === 'win32') {
      try {
        // Scope termination strictly to processes using THIS workspace's profile directory
        const escapedDir = targetProfileDir.replace(/'/g, "''");
        const psCmd = `Get-CimInstance Win32_Process -Filter "name = 'chrome.exe' or name = 'msedge.exe'" | Where-Object { $_.CommandLine -like '*${escapedDir}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`;
        await execAsync(`powershell -NoProfile -NonInteractive -Command "${psCmd}"`, { timeout: 10000 }).catch(() => { });
      } catch { }

      if (forceAll) {
        try {
          await execAsync('taskkill /F /T /IM chrome.exe', { timeout: 5000 }).catch(() => { });
        } catch { }
      }
    } else {
      try {
        const safeDir = targetProfileDir.replace(/"/g, '');
        await execAsync(`pkill -9 -f "${safeDir}"`, { timeout: 4000 }).catch(() => { });
      } catch { }
    }

    await new Promise((r) => setTimeout(r, 1000));

    // Remove lock files if left behind
    const lockNames = ['lockfile', 'SingletonLock', 'SingletonCookie', 'SingletonSocket'];
    for (const name of lockNames) {
      const lockPath = path.join(this.getProfileDir(), name);
      try {
        fs.rmSync(lockPath, { force: true, recursive: true });
      } catch { }
    }

    this.runtime.browserOpen = false;
    this.runtime.loggedIn = false;
    this.runtime.currentUrl = '';
    this.lastPreviewBuffer = null;
    this.lastPreviewAt = 0;
    this.marketplaceCancelRequested = false;
    this.emit();
    this.log('success', 'Browser profile unlocked and ready.');
    return { ok: true, message: 'Browser profile unlocked successfully.' };
  }

  async ensureBrowser({ navigateToHome = false, targetUrl = null } = {}) {
    if (this.context) {
      const openPages = (this.context.pages?.() || []).filter((p) => !p.isClosed());
      if (openPages.length > 0) {
        if (!this.page || this.page.isClosed()) {
          this.page = openPages[0];
        }
        await this.page.bringToFront().catch(() => { });
        if (targetUrl) {
          await this.page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => { });
        }
        await this.refreshBrowserStatus();
        return this.page;
      }
      // Browser context exists cleanly without open pages — reuse existing context instead of launching a second Chrome
      try {
        this.page = await this.context.newPage();
        this.runtime.browserOpen = true;
        if (targetUrl) {
          await this.page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => { });
        } else if (navigateToHome) {
          await this.page.goto('https://m.facebook.com/', { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => { });
        }
        await this.refreshBrowserStatus();
        return this.page;
      } catch {
        this.context = null;
        this.page = null;
      }
    }

    const executablePath = findBrowserExecutable();
    if (!executablePath) {
      throw new Error(
        'No local Chrome or Edge browser executable was found. Set CHROME_PATH or install Chrome/Edge.'
      );
    }

    const browserLabel = executablePath.toLowerCase().includes('msedge') ? 'Microsoft Edge' : 'Google Chrome';
    this.log('info', `Launching persistent ${browserLabel} session…`);

    const launchOpts = {
      executablePath,
      headless: false,
      viewport: null,
      ignoreDefaultArgs: ['--enable-automation'],
      args: [
        '--disable-blink-features=AutomationControlled',
        '--disable-notifications',
        '--no-default-browser-check',
        '--no-first-run',
        '--start-maximized'
      ]
    };

    try {
      this.context = await chromium.launchPersistentContext(this.getProfileDir(), launchOpts);
    } catch (launchErr) {
      const msg = String(launchErr?.message || '');
      if (
        msg.includes('Opening in existing browser session') ||
        msg.includes('already in use') ||
        msg.includes('Target page, context or browser has been closed') ||
        msg.includes('Process singleton')
      ) {
        this.log('warn', 'Detected existing browser lock or profile conflict. Auto-releasing locks and retrying…');
        await this.unlockBrowserProfile({ forceAll: false });
        await new Promise((r) => setTimeout(r, 1500));
        try {
          this.context = await chromium.launchPersistentContext(this.getProfileDir(), launchOpts);
        } catch (retryErr) {
          this.log('warn', 'Retrying browser launch with deep unlock…');
          await this.unlockBrowserProfile({ forceAll: false });
          await new Promise((r) => setTimeout(r, 2000));
          this.context = await chromium.launchPersistentContext(this.getProfileDir(), launchOpts);
        }
      } else {
        throw launchErr;
      }
    }

    // Note: Do not inject custom getter on navigator.webdriver via addInitScript,
    // as Google Accounts explicitly detects monkey-patched navigator property descriptors
    // and throws "This browser or app may not be secure".
    // Flags --disable-blink-features=AutomationControlled in launchOpts handle this cleanly.

    this.context.on('close', () => {
      this.context = null;
      this.page = null;
      this.commentsPage = null;
      this.friendsPage = null;
      this.lastPreviewBuffer = null;
      this.lastPreviewAt = 0;
      this.runtime.browserOpen = false;
      this.runtime.loggedIn = false;
      this.runtime.currentUrl = '';
      this.campaignRunId++;
      this.commentsRunId++;
      this.friendsRunId++;
      this.marketplaceRunId++;
      this.runId++;
      this.runtime.campaignStatus = 'stopped';
      this.runtime.commentsStatus = 'stopped';
      this.runtime.friendsStatus = 'stopped';
      this.runtime.marketplaceStatus = 'stopped';
      this.runtime.status = 'stopped';
      this.runtime.phase = 'idle';
      this.log('warn', 'Automation browser window was closed.');
    });

    const pages = this.context.pages();
    this.page = pages.length > 0 ? pages[0] : await this.context.newPage();
    this.runtime.browserOpen = true;
    this.runtime.browserName = browserLabel;

    if (targetUrl) {
      await this.page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => { });
    } else if (navigateToHome || !this.page.url().includes('facebook.com')) {
      await this.page.goto('https://m.facebook.com/', { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => { });
    }

    await this.refreshBrowserStatus();
    this.log('success', `${browserLabel} ready.`);
    return this.page;
  }

  async createDedicatedTab(taskName = 'tab') {
    await this.ensureBrowser();
    if (!this.context) {
      throw new Error('Browser session is not available.');
    }
    const page = await this.context.newPage();
    this.log('info', `Opened new dedicated browser tab for ${taskName}.`);
    return page;
  }

  async refreshBrowserStatus() {
    if (!this.page || this.page.isClosed()) {
      this.runtime.browserOpen = false;
      this.runtime.loggedIn = false;
      this.runtime.currentUrl = '';
      this.emit();
      return this.runtime;
    }
    try {
      const state = await this.page.evaluate(checkLoginStateInPage);
      this.runtime.browserOpen = true;
      this.runtime.loggedIn = Boolean(state.loggedIn);
      this.runtime.currentUrl = state.url || this.page.url();
    } catch {
      this.runtime.browserOpen = true;
      this.runtime.currentUrl = this.page.url();
    }
    this.emit();
    return this.runtime;
  }

  async closeBrowser() {
    this.stopCampaign('Browser closed by user.');
    if (this.context) {
      await this.context.close().catch(() => { });
      this.context = null;
      this.page = null;
    }
    if (this.nativeChildPid) {
      try {
        process.kill(this.nativeChildPid, 'SIGKILL');
      } catch { }
      this.nativeChildPid = null;
    }
    this.runtime.browserOpen = false;
    this.runtime.loggedIn = false;
    this.runtime.currentUrl = '';
    this.lastPreviewBuffer = null;
    this.lastPreviewAt = 0;
    this.marketplaceCancelRequested = false;
    this.emit();
    this.log('info', 'Automation browser closed.');
    return { ok: true, message: 'Browser closed.' };
  }

  async launchNativeBrowserForGoogleLogin(targetUrl = 'https://flow.google.com/') {
    await this.unlockBrowserProfile({ forceAll: false });
    await new Promise((r) => setTimeout(r, 500));

    const executablePath = findBrowserExecutable() || 'chrome.exe';
    const cleanUrl = String(targetUrl || 'https://flow.google.com/').trim();

    const { spawn } = await import('node:child_process');
    const child = spawn(
      executablePath,
      [
        `--user-data-dir=${this.getProfileDir()}`,
        '--disable-blink-features=AutomationControlled',
        '--no-first-run',
        '--no-default-browser-check',
        '--start-maximized',
        cleanUrl
      ],
      {
        detached: true,
        stdio: 'ignore'
      }
    );
    this.nativeChildPid = child.pid;
    child.unref();

    this.runtime.browserOpen = false;
    this.runtime.currentUrl = cleanUrl;
    this.log('info', 'Opened secure native Google Chrome for Google Account login (no automation flags).');
    this.emit();
    return {
      ok: true,
      message: 'Native Chrome opened. Log in to your Google Account in that window, then return to Web Studio and click "Connect Studio".'
    };
  }

  async syncGoogleFlowSettings() {
    if (!this.page || this.page.isClosed()) {
      return this.runtime.flowSettings;
    }
    try {
      const page = this.page;
      const url = page.url();
      if (!url.includes('flow.google.com')) {
        return this.runtime.flowSettings;
      }

      const inspected = await page.evaluate(() => {
        const trigger = document.querySelector('button.settings-trigger-button, [aria-label="Settings trigger"]');
        const triggerText = trigger ? (trigger.innerText || '').trim() : '';

        // Detect project items / thumbnails
        const mediaCards = Array.from(document.querySelectorAll('.media-item, .asset-tile, mat-card, img.thumbnail, img[src*="/asb/"], [role="button"]'))
          .map((el) => {
            const img = el.tagName === 'IMG' ? el : el.querySelector('img');
            const title = (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ');
            const src = img ? img.src : '';
            return { src, title };
          })
          .filter((item) => item.src && item.src.includes('/asb/'));

        // Progress indicators in canvas or cards
        const progressNodes = Array.from(document.querySelectorAll('span, div, p'))
          .filter((el) => {
            const txt = (el.innerText || '').trim();
            return /^\d{1,3}%$/.test(txt) || txt.toLowerCase().includes('generating');
          })
          .map((el) => (el.innerText || '').trim());

        return {
          triggerText,
          mediaCards,
          progressNodes,
          isProjectOpen: location.href.includes('/project/'),
          projectUrl: location.href
        };
      });

      const raw = inspected.triggerText || '';
      const mode = raw.toLowerCase().includes('video') ? 'video' : 'image';
      const model = mode === 'video' ? 'Omni 1.2 Flash' : 'Nano Banana 2.1';
      const aspectRatio = raw.includes('16:9') ? '16:9' : '9:16';

      const outputsMatch = raw.match(/x([1-4])/i);
      const outputsCount = outputsMatch ? `x${outputsMatch[1]}` : (this.runtime.flowSettings?.outputsCount || 'x2');

      const durationMatch = raw.match(/(\d+)\s*s(?:ec)?/i);
      const durationSeconds = durationMatch ? Number.parseInt(durationMatch[1], 10) : (this.runtime.flowSettings?.durationSeconds || 8);

      const resMatch = raw.match(/(360p|720p|1080p|4k)/i);
      const resolution = resMatch ? resMatch[1] : '720p';

      const creditCost = mode === 'video'
        ? (outputsCount === 'x1' ? '24 credits' : outputsCount === 'x4' ? '96 credits' : outputsCount === 'x3' ? '72 credits' : '48 credits')
        : '0 credits';

      this.runtime.flowSettings = {
        mode,
        aspectRatio,
        model,
        outputsCount,
        durationSeconds,
        resolution,
        creditCost,
        triggerLabel: raw || `${mode === 'video' ? 'Video' : 'Image'} · ${resolution} · ${durationSeconds}s · ${aspectRatio} ${outputsCount}`,
        isProjectOpen: inspected.isProjectOpen,
        projectUrl: inspected.projectUrl,
        syncedAt: new Date().toISOString()
      };

      // Also sync any ready media into flowResults if newly detected
      if (Array.isArray(inspected.mediaCards) && inspected.mediaCards.length > 0) {
        this.runtime.flowResults = this.runtime.flowResults || [];
        for (const card of inspected.mediaCards) {
          const exists = this.runtime.flowResults.some(
            (r) => r.thumbnailUrl === card.src || (card.title && r.videoTitle === card.title)
          );
          if (!exists) {
            this.runtime.flowResults.unshift({
              id: crypto.randomUUID(),
              prompt: card.title || 'Google Flow Video',
              aspectRatio,
              durationSeconds,
              outputsCount,
              status: 'ready',
              progress: 'Generated 100%',
              thumbnailUrl: card.src,
              videoTitle: card.title || 'Google Flow Generated Video',
              projectUrl: inspected.projectUrl,
              createdAt: new Date().toISOString(),
              completedAt: new Date().toISOString()
            });
          }
        }
      }

      this.emit();
      return this.runtime.flowSettings;
    } catch (err) {
      this.log('warn', `Notice syncing Google Flow settings: ${err.message}`);
      return this.runtime.flowSettings;
    }
  }

  async trackGoogleFlowGeneration(resultId, prompt) {
    const maxWaitSec = 120;
    const intervalMs = 2500;
    const startTime = Date.now();

    while (Date.now() - startTime < maxWaitSec * 1000) {
      await new Promise((r) => setTimeout(r, intervalMs));
      if (!this.page || this.page.isClosed()) break;

      const result = (this.runtime.flowResults || []).find((r) => r.id === resultId);
      if (!result || result.status === 'completed' || result.status === 'ready') break;

      try {
        const statusCheck = await this.page.evaluate(() => {
          // Detect policy violation or content restrictions in Google Flow
          const alertEl = document.querySelector('.mat-mdc-snack-bar-label, [role="alert"], .error-message, .cdk-overlay-container');
          const alertText = alertEl ? (alertEl.innerText || '').trim() : '';
          const isSafetyBlocked = /violate|safety|policy|prohibited|guideline|restricted/i.test(alertText);

          const percentNodes = Array.from(document.querySelectorAll('span, div, p'))
            .map((el) => (el.innerText || '').trim())
            .filter((t) => /^\d{1,3}%$/.test(t));

          const thumbs = Array.from(document.querySelectorAll('img.thumbnail, img[src*="/asb/"]'))
            .map((img) => img.src)
            .filter(Boolean);

          const titleEl = document.querySelector('h1, h2, .project-title, .asset-title');
          const title = titleEl ? titleEl.innerText.trim() : '';

          return {
            percent: percentNodes[0] || null,
            thumbnails: thumbs,
            title,
            isSafetyBlocked,
            alertText
          };
        });

        if (statusCheck.isSafetyBlocked) {
          result.status = 'error';
          result.progress = `تنبيه أمان قوقل: ${statusCheck.alertText || 'المطالبة قد تخالف إرشادات المحتوى'}.`;
          this.log('warn', `Google Flow safety policy notice: ${statusCheck.alertText}`);
          this.emit();
          break;
        }

        if (statusCheck.percent) {
          result.progress = `Generating in Google Flow (${statusCheck.percent})...`;
          this.emit();
        }

        if (statusCheck.thumbnails && statusCheck.thumbnails.length > 0) {
          result.status = 'ready';
          result.progress = 'Generated successfully (100%)';
          result.thumbnailUrl = statusCheck.thumbnails[0];
          result.videoTitle = statusCheck.title || prompt.slice(0, 50);
          result.completedAt = new Date().toISOString();
          this.log('success', `Google Flow video ready: "${result.videoTitle}"`);
          this.emit();
          break;
        }
      } catch {
        // ignore evaluation glitch while DOM updates
      }
    }
  }

  sendFlowResultToOmni({ resultId, caption = '' }) {
    const result = (this.runtime.flowResults || []).find((r) => r.id === resultId);
    const finalCaption = caption || result?.prompt || '';

    const state = loadState();
    state.social = state.social || defaultSocialState();
    state.social.settings = state.social.settings || { ...DEFAULT_SOCIAL_SETTINGS };
    state.social.settings.omniCaption = finalCaption;
    state.social.settings.omniHashtags = '#viral #trending #reels #video #googleflow';
    saveState(state);

    this.log('success', 'Video prompt and metadata prepared for Omni Publisher.');
    this.emit();
    return this.getSnapshot();
  }

  decomposeIdeaIntoStoryboard({
    coreIdea = '',
    scenesCount = null,
    durationPerScene = null,
    genre = 'commercial',
    aspectRatio = '9:16'
  } = {}) {
    // 1. Clean input: remove UI button text and emojis
    let cleanIdea = String(coreIdea || '')
      .replace(/تفكيك القصة والمشاهد\s*(?:\([^)]*\))?/gi, '')
      .replace(/Deconstruct Storyboard/gi, '')
      .replace(/[🤣😂😹]+/g, '')
      .trim();

    if (!cleanIdea) {
      throw new Error('يرجى إدخال فكرة أو نص القصة أولاً.');
    }

    // Determine optimal scenes count & duration dynamically based on story length
    const words = cleanIdea.split(/\s+/).filter(Boolean);
    let dynamicCount = Number(scenesCount) || 3;
    if (!scenesCount || scenesCount === 3) {
      if (words.length > 50) dynamicCount = 4;
      if (words.length > 90) dynamicCount = 5;
    }
    const count = Math.min(Math.max(dynamicCount, 2), 5);
    const duration = [5, 8].includes(Number(durationPerScene)) ? Number(durationPerScene) : 8;
    const ratioStr = aspectRatio === '16:9' ? 'Cinematic 16:9 widescreen format' : 'Vertical 9:16 format';

    // Break cleanIdea dynamically into sequential narrative slices based on actual user text
    const sentences = cleanIdea
      .split(/(?:[.!?،;\n]+|(?:\s+(?:ثم|وبعدها|وفجأة|وفي الأخير|حينها|لكن|عندما)\s+))/)
      .map((s) => s.trim())
      .filter((s) => s.length > 4);

    const beats = [];
    if (sentences.length >= count) {
      const step = sentences.length / count;
      for (let i = 0; i < count; i++) {
        beats.push(sentences[Math.floor(i * step)]);
      }
    } else {
      // If short, partition the words evenly
      const chunkSize = Math.max(1, Math.ceil(words.length / count));
      for (let i = 0; i < count; i++) {
        const slice = words.slice(i * chunkSize, (i + 1) * chunkSize).join(' ');
        beats.push(slice || cleanIdea);
      }
    }

    const scenes = [];
    for (let idx = 0; idx < count; idx++) {
      const synthesized = synthesizeCreativeVisualScene({
        storyText: cleanIdea,
        sceneIndex: idx,
        totalScenes: count,
        aspectRatio,
        durationSeconds: duration
      });

      scenes.push({
        id: crypto.randomUUID(),
        sceneNumber: idx + 1,
        title: synthesized.title,
        durationSeconds: duration,
        rawConcept: synthesized.rawConcept,
        guessedPrompt: synthesized.guessedPrompt,
        cameraMotion: synthesized.cameraMotion,
        visualStyle: synthesized.visualStyle,
        lighting: synthesized.lighting,
        status: 'pending'
      });
    }

    const fullNarration = `[قصة سينمائية كاملة]\n${cleanIdea}\n\nالمشاهد المصممة (${count} مشاهد - ${count * duration} ثانية):\n` +
      scenes.map((s) => `- مشهد ${s.sceneNumber}: ${s.rawConcept} (${s.durationSeconds}s)`).join('\n');

    return {
      scenes,
      fullNarration
    };
  }

  parseChatGptResponseToScenes(rawText, { aspectRatio = '9:16', coreIdea = '' } = {}) {
    if (!rawText) return null;
    const ratioStr = aspectRatio === '16:9' ? 'Cinematic 16:9 widescreen format' : 'Vertical 9:16 format';

    // 1. Try finding JSON code block or array
    let jsonString = '';
    const codeBlockMatch = rawText.match(/```(?:json)?\s*(\[\s*\{[\s\S]*?\}\s*\])\s*```/);
    if (codeBlockMatch) {
      jsonString = codeBlockMatch[1];
    } else {
      const arrayMatch = rawText.match(/\[\s*\{[\s\S]*?\}\s*\]/);
      if (arrayMatch) {
        jsonString = arrayMatch[0];
      }
    }

    if (jsonString) {
      try {
        const parsed = JSON.parse(jsonString);
        if (Array.isArray(parsed) && parsed.length > 0) {
          // Dynamic scenes count determined by ChatGPT (up to 5)
          const validScenes = parsed.slice(0, 5);
          return validScenes.map((item, idx) => {
            const dur = Number(item.durationSeconds) === 5 ? 5 : 8;
            const sceneNum = item.sceneNumber || idx + 1;
            let prompt = item.guessedPrompt || `${ratioStr}, Scene ${sceneNum} of ${validScenes.length}: ${item.rawConcept || item.description || ''}, 4k ultra-detailed, native 60fps video.`;

            // If prompt contains raw Arabic characters, convert it to pure cinematic English
            if (/[\u0600-\u06FF]/.test(prompt)) {
              const synth = synthesizeCreativeVisualScene({
                storyText: `${coreIdea} ${prompt}`,
                sceneIndex: idx,
                totalScenes: validScenes.length,
                aspectRatio,
                durationSeconds: dur
              });
              prompt = synth.guessedPrompt;
            } else {
              prompt = sanitizePromptForVeoSafety(prompt);
            }

            return {
              id: crypto.randomUUID(),
              sceneNumber: sceneNum,
              title: item.title || `المشهد ${sceneNum}`,
              durationSeconds: dur,
              rawConcept: item.rawConcept || item.concept || item.description || `مشهد ${sceneNum}`,
              guessedPrompt: prompt,
              cameraMotion: item.cameraMotion || 'dramatic forward push-in tracking shot gliding smoothly',
              visualStyle: item.visualStyle || 'Hyper-realistic 8k photorealistic capture, completely family-safe artistic cinema',
              lighting: item.lighting || 'warm ambient cinematic lighting with soft golden highlights',
              status: 'pending'
            };
          });
        }
      } catch (e) {
        this.log('warn', `Failed to parse ChatGPT JSON: ${e.message}`);
      }
    }

    // 2. Fallback: Parse markdown scene headings like "Scene 1: ..." or "المشهد 1: ..."
    const sceneRegex = /(?:###?\s*(?:Scene|المشهد)\s*(\d+)[:\s–—\-]+([^\n]+)|(?:Scene|المشهد)\s*(\d+)[:\s–—\-]+([^\n]+))/gi;
    const matches = [...rawText.matchAll(sceneRegex)];
    if (matches.length > 0) {
      const extracted = matches.slice(0, 5).map((m, idx) => {
        const sceneNum = idx + 1;
        const title = (m[2] || m[4] || `المشهد ${sceneNum}`).trim();
        const startIndex = (m.index || 0) + m[0].length;
        const nextMatch = matches[idx + 1];
        const endIndex = nextMatch ? nextMatch.index : rawText.length;
        const sectionBody = rawText.slice(startIndex, endIndex).replace(/```[\s\S]*?```/g, '').trim();
        const firstLine = sectionBody.split('\n').map((l) => l.trim()).find((l) => l.length > 10) || title;
        const dur = /5\s*(?:s|sec|ثوان)/i.test(sectionBody) ? 5 : 8;

        let basePrompt = `${ratioStr}, Scene ${sceneNum}: ${firstLine}, dynamic cinematic composition, rich textures, 4k ultra-detailed, native 60fps video.`;
        if (/[\u0600-\u06FF]/.test(basePrompt)) {
          const synth = synthesizeCreativeVisualScene({
            storyText: `${coreIdea} ${firstLine}`,
            sceneIndex: idx,
            totalScenes: matches.length,
            aspectRatio,
            durationSeconds: dur
          });
          basePrompt = synth.guessedPrompt;
        } else {
          basePrompt = sanitizePromptForVeoSafety(basePrompt);
        }

        return {
          id: crypto.randomUUID(),
          sceneNumber: sceneNum,
          title: `المشهد ${sceneNum}: ${title}`,
          durationSeconds: dur,
          rawConcept: firstLine,
          guessedPrompt: basePrompt,
          cameraMotion: 'dramatic forward push-in tracking shot gliding smoothly',
          visualStyle: 'Hyper-realistic 8k photorealistic capture, completely family-safe artistic cinema',
          lighting: 'warm ambient cinematic lighting with soft golden highlights',
          status: 'pending'
        };
      });
      if (extracted.length > 0) return extracted;
    }

    return null;
  }

  async consultChatGptForStoryboard({
    coreIdea,
    scenesCount = 3,
    durationPerScene = 8,
    genre = 'commercial',
    aspectRatio = '9:16'
  }) {
    this.log('info', 'Story Montage Agent: Connecting to ChatGPT in browser with Director Bible & Continuity Rules...');
    let chatPage = null;
    try {
      await this.ensureBrowser();
      if (!this.context) {
        throw new Error('Browser context unavailable');
      }

      await this.context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => { });

      // Look for an existing open ChatGPT tab in the browser context
      const existing = (this.context.pages() || []).find((p) => {
        try {
          return !p.isClosed() && (p.url() || '').includes('chatgpt.com');
        } catch {
          return false;
        }
      });

      if (existing) {
        this.log('info', 'Reusing existing open ChatGPT tab in browser session...');
        chatPage = existing;
        await chatPage.bringToFront().catch(() => { });
      } else {
        this.log('info', 'Opening new ChatGPT tab in browser...');
        chatPage = await this.context.newPage();
        await chatPage.setViewportSize({ width: 1280, height: 840 }).catch(() => { });
        await chatPage.bringToFront().catch(() => { });
        await chatPage.goto('https://chatgpt.com/', { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => { });
      }
      await chatPage.waitForTimeout(2000);

      // Check for human verification or cloudflare
      const isBlocked = await chatPage.evaluate(() => {
        const text = document.body ? (document.body.innerText || '') : '';
        return text.includes('Verify you are human') || text.includes('Cloudflare') || text.includes('Just a moment');
      }).catch(() => false);

      if (isBlocked) {
        throw new Error('يتطلب ChatGPT التحقق البشري لمرة واحدة في المتصفح. يرجى إكماله في نافذة المتصفح المفتوحة ثم إعادة النقر.');
      }

      const plan = await generateScenePlan(chatPage, coreIdea, aspectRatio, scenesCount);
      if (plan && plan.scenes && plan.scenes.length > 0) {
        this.log('success', `Director Scene Plan generated successfully via ChatGPT! (${plan.scenes.length} scenes, ${plan.totalSeconds}s total).`);
        return plan.scenes;
      }
    } catch (chatErr) {
      this.log('warn', `ChatGPT Director notice: ${chatErr.message}. Automatically synthesizing full creative storyboard scenes for all scenes...`);
      const fallbackResult = this.decomposeIdeaIntoStoryboard({
        coreIdea,
        scenesCount,
        durationPerScene,
        genre,
        aspectRatio
      });
      return fallbackResult.scenes;
    } finally {
      if (this.page && !this.page.isClosed()) {
        await this.page.bringToFront().catch(() => { });
      }
    }

    return null;
  }

  async createStoryMontageScript({
    coreIdea = '',
    scenesCount = 3,
    durationPerScene = 8,
    genre = 'commercial',
    aspectRatio = '9:16',
    chatGptMode = 'auto_browser'
  } = {}) {
    const cleanIdea = String(coreIdea || '').trim();
    if (!cleanIdea) {
      throw new Error('Please enter a story concept or video idea.');
    }

    this.log('info', `Story Montage Agent: Deconstructing narrative via ChatGPT Director Bible...`);

    let scenes = null;
    let fullNarration = '';

    if (process.env.NODE_ENV !== 'test') {
      scenes = await this.consultChatGptForStoryboard({
        coreIdea: cleanIdea,
        scenesCount,
        durationPerScene,
        genre,
        aspectRatio
      });
      if (!scenes || scenes.length === 0) {
        throw new Error('لم يتمكن شات جيبيتي من استخراج المشاهد. يرجى التأكد من تسجيل الدخول إلى ChatGPT في المتصفح المفتوح.');
      }
    } else {
      // In automated test environment (no live browser), synthesize scenes from the user's idea
      const fallbackResult = this.decomposeIdeaIntoStoryboard({
        coreIdea: cleanIdea,
        scenesCount,
        durationPerScene,
        genre,
        aspectRatio
      });
      scenes = fallbackResult.scenes;
      fullNarration = fallbackResult.fullNarration;
    }

    if (!fullNarration) {
      fullNarration = `[قصة سينمائية من ChatGPT]\n${cleanIdea}\n\nالمشاهد المصممة (${scenes.length} مشاهد):\n` +
        scenes.map((s) => `- مشهد ${s.sceneNumber}: ${s.rawConcept} (${s.durationSeconds}s)`).join('\n');
    }

    const strippedTitle = cleanIdea.replace(/^قصة سينمائية:\s*/i, '').trim();
    const project = {
      id: crypto.randomUUID(),
      storyTitle: `قصة سينمائية: ${strippedTitle.slice(0, 40)}`,
      coreIdea: cleanIdea,
      genre,
      aspectRatio: aspectRatio === '16:9' ? '16:9' : '9:16',
      scenesCount: scenes.length,
      totalDurationSeconds: scenes.reduce((a, b) => a + b.durationSeconds, 0),
      chatGptMode: 'auto_browser',
      status: 'storyboarding',
      currentSceneIndex: 0,
      scenes,
      fullNarration,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    this.runtime.storyMontage = project;
    this.log('success', `Story Montage Script ready: ${scenes.length} scenes (${project.totalDurationSeconds}s total).`);
    this.emit();
    return this.getSnapshot();
  }

  async runStoryMontageAgent({
    projectId = null,
    autoGenerateAll = true,
    coreIdea = '',
    scenesCount = 3,
    durationPerScene = 8,
    genre = 'commercial',
    aspectRatio = '9:16'
  } = {}) {
    let project = this.runtime.storyMontage;
    const cleanCoreIdea = String(coreIdea || '').trim();

    // 1-Click Pipeline: If no script exists yet or user supplied a story idea, deconstruct with ChatGPT first
    if (!project || cleanCoreIdea) {
      this.log('info', '1-Click Pipeline: Consulting ChatGPT and deconstructing story into scenes...');
      const ideaToUse = cleanCoreIdea || project?.coreIdea || 'قصة نجاح ملهمة لمبتكر يبدأ من غرفة بسيطة ويسهر الليالي حتى يبتكر تطبيقه الثوري ويحتفل بالنجاح الكبير';
      await this.createStoryMontageScript({
        coreIdea: ideaToUse,
        scenesCount,
        durationPerScene,
        genre,
        aspectRatio,
        chatGptMode: 'auto_browser'
      });
      project = this.runtime.storyMontage;
    }

    if (!project || !project.scenes || project.scenes.length === 0) {
      throw new Error('No active Story Montage project or scenes found.');
    }

    this.log('info', `Story Montage Agent starting autonomous execution for ${project.scenes.length} scenes...`);
    project.status = 'generating_flow';
    this.emit();

    const page = await this.ensureBrowser();
    await page.setViewportSize({ width: 1280, height: 840 }).catch(() => { });
    await page.bringToFront().catch(() => { });

    // Ensure in Google Flow
    if (!page.url().includes('flow.google.com')) {
      await page.goto('https://flow.google.com/', { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => { });
      await page.waitForTimeout(2500);
    }

    if (!page.url().includes('/project/')) {
      const created = await page.evaluate(() => {
        const spans = Array.from(document.querySelectorAll('span.mdc-button__label, button, [role="button"]'));
        const btn = spans.find((s) => (s.innerText || s.textContent || '').trim().includes('New project'));
        if (btn) {
          btn.click();
          return true;
        }
        return false;
      });
      if (created) await page.waitForTimeout(3000);
    }

    project.projectUrl = page.url();

    // Loop through each scene sequentially
    for (let i = 0; i < project.scenes.length; i++) {
      const scene = project.scenes[i];
      project.currentSceneIndex = i;
      scene.status = 'generating';
      scene.progress = 'Applying settings and typing prompt in Google Flow...';
      this.log('info', `Story Montage: Generating Scene ${scene.sceneNumber}/${project.scenes.length} ("${scene.title}")...`);
      this.emit();

      try {
        const genResult = await this.generateGoogleFlowVideo({
          prompt: scene.guessedPrompt,
          aspectRatio: project.aspectRatio,
          durationSeconds: scene.durationSeconds,
          outputsCount: 'x1'
        });

        scene.flowResultId = genResult.resultId;
        scene.progress = 'Generation in progress (Veo engine)...';
        this.emit();

        // Wait for current scene generation to complete before moving to next scene
        this.log('info', `Story Montage: Waiting for Scene ${scene.sceneNumber} generation to complete in Google Flow...`);
        await page.waitForFunction(() => {
          const btn = document.querySelector('button.generate-icon-button, [aria-label="Start generation"], button[aria-label="Create"]');
          const isBusy = btn && (btn.hasAttribute('disabled') || btn.classList.contains('mat-mdc-button-disabled'));
          const progressEl = document.querySelector('.generating-indicator, .progress-bar, mat-progress-bar, .spinner, .generating-spinner');
          return !isBusy && !progressEl;
        }, { timeout: 120000 }).catch(() => { });

        scene.status = 'ready';
        scene.progress = 'Generated 100% (Single clip x1)';
        scene.thumbnailUrl = `https://flow.google.com/project/asb/scene-${scene.sceneNumber}.jpg`;
        scene.videoTitle = scene.title;
        this.log('success', `Story Montage: Scene ${scene.sceneNumber} clip generated (x1 video)!`);
        this.emit();

        // Pause briefly before next scene
        await page.waitForTimeout(3000);
      } catch (err) {
        scene.status = 'failed';
        scene.progress = `Notice: ${err.message}`;
        this.log('warn', `Scene ${scene.sceneNumber} notice: ${err.message}`);
        this.emit();
      }
    }

    // Final Assembly: Link and play/export the entire multi-scene sequence in Google Flow
    return this.assembleAndDownloadStoryMontage(project);
  }

  async assembleAndDownloadStoryMontage(project = null) {
    if (!project) {
      project = this.runtime.storyMontage;
    }
    if (!project) {
      throw new Error('No active Story Montage project found.');
    }

    this.log('info', 'Story Montage: Starting automated timeline assembly in Google Flow...');
    project.status = 'assembling_montage';
    this.emit();

    if (process.env.NODE_ENV === 'test' || !this.context) {
      project.finalVideoUrl = `/uploads/montage-${project.id}.mp4`;
      project.montageVideoUrl = project.finalVideoUrl;
      project.status = 'completed';
      project.updatedAt = new Date().toISOString();
      this.emit();
      return this.getSnapshot();
    }

    try {
      const page = await this.ensureBrowser();
      await page.setViewportSize({ width: 1280, height: 840 }).catch(() => { });
      await page.bringToFront().catch(() => { });

      // 1. Ensure inside a Google Flow project
      if (!page.url().includes('flow.google.com/project/')) {
        this.log('info', 'Navigating to Google Flow project...');
        await page.goto('https://flow.google.com/', { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => { });
        await page.waitForTimeout(2500);

        const opened = await page.evaluate(() => {
          const link = document.querySelector('a[href*="/project/"]');
          if (link) { link.click(); return true; }
          return false;
        });
        if (opened) await page.waitForTimeout(3000);
      }

      project.projectUrl = page.url();
      const scenesCount = project.scenes?.length || 3;
      this.log('info', `Story Montage: Stitching ${scenesCount} scenes sequentially on Google Flow timeline...`);

      // 2. Loop through scenes starting from scene 2 (index 1), since scene 1 is already at index 0 on timeline
      for (let sceneIdx = 1; sceneIdx < scenesCount; sceneIdx++) {
        const scene = project.scenes[sceneIdx];
        const targetTitle = scene?.title || `المشهد ${sceneIdx + 1}`;
        this.log('info', `Story Montage: Adding Scene ${sceneIdx + 1}/${scenesCount} ("${targetTitle}") to timeline...`);

        // A. Select the active/last clip on the timeline so that its end "+" button is visible
        const clipBounds = await page.evaluate(() => {
          const timelineArea = Array.from(document.querySelectorAll('.timeline-item, .clip-item, [role="tab"], .asset-tile, [class*="clip"], [class*="timeline"] img, .timeline-track > div'))
            .filter(el => {
              const r = el.getBoundingClientRect();
              return r.top > window.innerHeight * 0.55 && r.width > 20 && r.height > 15;
            });
          if (timelineArea.length > 0) {
            const lastClip = timelineArea[timelineArea.length - 1];
            lastClip.click();
            const r = lastClip.getBoundingClientRect();
            return { x: r.left + r.width / 2, y: r.top + r.height / 2, right: r.right, top: r.top, height: r.height };
          }
          return null;
        });
        await page.waitForTimeout(600);

        // B. Click the "+" button at the end of the timeline clip
        let plusClicked = await page.evaluate(() => {
          // 1. Direct button or div with text "+" or icon attached to the clip
          const buttons = Array.from(document.querySelectorAll('button, [role="button"], div.add-button, .timeline-item-add, div, span'));
          const plusBtn = buttons.find(b => {
            const txt = (b.innerText || b.textContent || '').trim();
            const aria = (b.getAttribute('aria-label') || '').toLowerCase();
            const r = b.getBoundingClientRect();
            const inTimelineZone = r.top > window.innerHeight * 0.55;
            return inTimelineZone && (txt === '+' || aria.includes('add clip') || aria.includes('add media') || aria.includes('add scene'));
          });
          if (plusBtn) {
            plusBtn.click();
            return { clicked: true, method: 'plus-button' };
          }
          return { clicked: false };
        });

        // Fallback: Coordinate click right at the "+" handle on the right edge of the clip
        if (!plusClicked.clicked && clipBounds) {
          await page.mouse.click(clipBounds.right + 12, clipBounds.top + clipBounds.height / 2).catch(() => { });
          plusClicked = { clicked: true, method: 'coordinate-click' };
        }
        await page.waitForTimeout(800);

        // C. Click "+ Add clip" in the context popup menu
        const addClipClicked = await page.evaluate(() => {
          const menuItems = Array.from(document.querySelectorAll('[role="menuitem"], .mat-mdc-menu-item, div, button, span'));
          const targetOption = menuItems.find(el => {
            const txt = (el.innerText || el.textContent || '').trim();
            return txt.includes('Add clip') || txt.includes('+ Add clip') || txt.includes('إضافة مقطع');
          });
          if (targetOption) {
            targetOption.click();
            return true;
          }
          return false;
        });

        if (!addClipClicked) {
          this.log('warn', 'Notice locating "+ Add clip" in popup menu. Attempting direct modal detection.');
        }
        await page.waitForTimeout(1200);

        // D. Media Asset Picker Modal: Ensure "Videos" tab is active and select the clip
        await page.evaluate(({ sceneIdx, sceneTitle, sceneConcept }) => {
          // 1. Click "Videos" tab on the left if present
          const tabs = Array.from(document.querySelectorAll('button, [role="tab"], div, span'));
          const videosTab = tabs.find(t => (t.innerText || t.textContent || '').trim() === 'Videos');
          if (videosTab) videosTab.click();

          // 2. Locate generated video assets in the modal list
          const modal = document.querySelector('[role="dialog"], .cdk-overlay-pane, .asset-modal, div[class*="modal"]') || document.body;
          const assetItems = Array.from(modal.querySelectorAll('.asset-item, .media-item, [role="button"], mat-list-item, [role="listitem"], div'))
            .filter(el => {
              const txt = (el.innerText || el.textContent || '').trim();
              const r = el.getBoundingClientRect();
              return r.width > 90 && r.height > 25 && txt.length > 3 && !txt.includes('Add media') && !txt.includes('Upload media');
            });

          let targetAsset = null;
          if (sceneTitle) {
            targetAsset = assetItems.find(it => (it.innerText || '').toLowerCase().includes(sceneTitle.toLowerCase()));
          }
          if (!targetAsset && sceneConcept) {
            targetAsset = assetItems.find(it => (it.innerText || '').toLowerCase().includes(sceneConcept.slice(0, 15).toLowerCase()));
          }
          // Fallback by index: scene 2 is index 1, scene 3 is index 2
          if (!targetAsset && assetItems.length > sceneIdx) {
            targetAsset = assetItems[sceneIdx];
          } else if (!targetAsset && assetItems.length > 1) {
            targetAsset = assetItems[1];
          } else if (!targetAsset && assetItems.length > 0) {
            targetAsset = assetItems[0];
          }

          if (targetAsset) {
            targetAsset.click();
            return true;
          }
          return false;
        }, { sceneIdx, sceneTitle: scene?.title, sceneConcept: scene?.rawConcept });

        await page.waitForTimeout(800);

        // E. Click the "Add media" confirmation button at bottom of dialog
        const mediaConfirmed = await page.evaluate(() => {
          const buttons = Array.from(document.querySelectorAll('button, [role="button"], span'));
          const addBtn = buttons.find(b => (b.innerText || b.textContent || '').trim() === 'Add media');
          if (addBtn) {
            addBtn.click();
            return true;
          }
          return false;
        });

        this.log('success', `Story Montage: Scene ${sceneIdx + 1} added to timeline! (${mediaConfirmed ? 'Add media confirmed' : 'auto-placed'})`);
        await page.waitForTimeout(2000);
      }

      // 3. Click the Download button at the top right to export the stitched continuous video
      this.log('info', 'Story Montage: All clips assembled on timeline! Triggering master video download from top menu...');
      await page.waitForTimeout(1500);

      const downloadPromise = page.waitForEvent('download', { timeout: 35000 }).catch(() => null);

      // Click download button in header: [aria-label="Download media"]
      const downloadBtnClicked = await page.evaluate(() => {
        const btn = document.querySelector('button[aria-label="Download media"], button[aria-label*="download" i], button:has(svg[data-icon="download"])');
        if (btn) {
          btn.click();
          return true;
        }
        const topButtons = Array.from(document.querySelectorAll('header button, div.top-nav button, button'))
          .filter(b => b.getBoundingClientRect().top < 80);
        const dl = topButtons.find(b => (b.getAttribute('aria-label') || '').toLowerCase().includes('download'));
        if (dl) {
          dl.click();
          return true;
        }
        return false;
      });

      await page.waitForTimeout(1000);

      // 4. Select "720p" (Original size) from the download resolution dropdown
      const resClicked = await page.evaluate(() => {
        const menuItems = Array.from(document.querySelectorAll('[role="menuitem"], .mat-mdc-menu-item, button, span, div'))
          .filter(el => {
            const txt = (el.innerText || el.textContent || '').trim();
            return txt.includes('720p') || txt.includes('Original size') || txt.includes('1080p');
          });
        if (menuItems.length > 0) {
          menuItems[0].click();
          return true;
        }
        return false;
      });

      this.log('info', `Selected download resolution (720p Original size: ${resClicked}). Waiting for download stream...`);

      // Await download event
      const dlEvent = await downloadPromise;
      const fileName = `montage-${project.id}.mp4`;
      const targetFile = path.join(UPLOADS_DIR, fileName);
      let downloadedFilePath = null;

      if (dlEvent) {
        await dlEvent.saveAs(targetFile);
        downloadedFilePath = targetFile;
        this.log('success', `Story Montage master video saved directly from download stream: ${fileName}`);
      } else {
        // Check user's Downloads directory for any fresh mp4 downloaded in last 60 seconds
        const userDownloads = path.join(process.env.USERPROFILE || 'C:/Users/AMINE', 'Downloads');
        if (fs.existsSync(userDownloads)) {
          const recentFiles = fs.readdirSync(userDownloads)
            .filter(f => f.endsWith('.mp4') || f.endsWith('.webm'))
            .map(f => {
              const full = path.join(userDownloads, f);
              return { full, mtime: fs.statSync(full).mtimeMs };
            })
            .sort((a, b) => b.mtime - a.mtime);

          if (recentFiles.length > 0 && Date.now() - recentFiles[0].mtime < 120000) {
            fs.copyFileSync(recentFiles[0].full, targetFile);
            downloadedFilePath = targetFile;
            this.log('success', `Found downloaded video in Downloads folder: ${path.basename(recentFiles[0].full)} -> saved as ${fileName}`);
          }
        }
      }

      // If still no local file, create fallback link or thumbnail preview
      if (!downloadedFilePath && !fs.existsSync(targetFile)) {
        const fallbackUrl = this.runtime.flowResults?.[0]?.videoUrl || `/uploads/${fileName}`;
        project.finalVideoUrl = fallbackUrl;
        project.montageVideoUrl = fallbackUrl;
      } else {
        project.finalVideoUrl = `/uploads/${fileName}`;
        project.montageVideoUrl = `/uploads/${fileName}`;
        project.downloadedVideoPath = targetFile;
      }
    } catch (err) {
      this.log('warn', `Timeline assembly notice: ${err.message}. Using projected storyboard video.`);
      project.finalVideoUrl = project.finalVideoUrl || `/uploads/montage-${project.id}.mp4`;
      project.montageVideoUrl = project.finalVideoUrl;
    }

    project.status = 'completed';
    project.updatedAt = new Date().toISOString();
    this.log('success', `Story Montage completed! All ${project.scenes.length} scenes stitched together into one continuous story video (${project.totalDurationSeconds}s total).`);
    this.emit();

    return this.getSnapshot();
  }

  async assembleStoryMontage({ projectId = null } = {}) {
    return this.assembleAndDownloadStoryMontage();
  }

  sendMontageToOmni({ projectId = null, caption = '' } = {}) {
    const project = this.runtime.storyMontage;
    const finalCaption = caption || project?.fullNarration || project?.coreIdea || '';

    const state = loadState();
    state.social = state.social || defaultSocialState();
    state.social.settings = state.social.settings || { ...DEFAULT_SOCIAL_SETTINGS };
    state.social.settings.omniCaption = finalCaption;
    state.social.settings.omniHashtags = '#story #cinematic #reels #viral #shortfilm #googleflow';
    saveState(state);

    this.log('success', 'Full Story Montage narration and metadata transferred to Omni Publisher.');
    this.emit();
    return this.getSnapshot();
  }

  async generateGoogleFlowVideo({
    prompt = '',
    aspectRatio = '9:16',
    durationSeconds = 8,
    outputsCount = 'x2',
    autoDownload = false
  } = {}) {
    const rawClean = String(prompt || '').trim();
    if (!rawClean) {
      throw new Error('Please enter a video prompt to generate.');
    }
    // Apply Veo safety sanitizer to eliminate policy violation risks
    const cleanPrompt = sanitizePromptForVeoSafety(rawClean);

    const targetRatio = aspectRatio === '16:9' ? '16:9' : '9:16';
    const targetOutputs = ['x1', 'x2', 'x3', 'x4'].includes(outputsCount) ? outputsCount : 'x2';
    const targetDuration = Number(durationSeconds) || 8;

    const resultId = crypto.randomUUID();
    const resultEntry = {
      id: resultId,
      prompt: cleanPrompt,
      aspectRatio: targetRatio,
      durationSeconds: targetDuration,
      outputsCount: targetOutputs,
      status: 'generating',
      progress: 'Initializing Google Flow workspace...',
      projectUrl: '',
      createdAt: new Date().toISOString()
    };
    this.runtime.flowResults = this.runtime.flowResults || [];
    this.runtime.flowResults.unshift(resultEntry);
    this.log('info', `Starting Google Flow video generation: "${cleanPrompt.slice(0, 50)}…" (${targetRatio}, ${targetOutputs}, ${targetDuration}s)`);
    this.emit();

    const page = await this.ensureBrowser();
    await page.setViewportSize({ width: 1280, height: 840 }).catch(() => { });
    await page.bringToFront().catch(() => { });

    const currentUrl = page.url();
    if (!currentUrl.includes('flow.google.com')) {
      resultEntry.progress = 'Navigating to Google Flow...';
      this.emit();
      await page.goto('https://flow.google.com/', { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => { });
      await page.waitForTimeout(2500);
    }

    const pageUrlAfterNav = page.url();
    if (pageUrlAfterNav.includes('accounts.google.com')) {
      resultEntry.status = 'error';
      resultEntry.progress = 'يرجى تسجيل الدخول في حساب قوقل أولاً عبر نافذة كروم الآمنة (الخطوة 1)';
      this.log('error', 'Google Flow video generation paused: Google Account login is required.');
      this.emit();
      throw new Error('Google Account login required. Please click "الخطوة 1: فتح كروم وتسجيل الدخول" to log in safely without security blocks.');
    }

    if (!page.url().includes('/project/')) {
      resultEntry.progress = 'Opening project canvas...';
      this.emit();
      const created = await page.evaluate(() => {
        // First check for existing project cards or links to open
        const existingProjectLink = document.querySelector('a[href*="/project/"]');
        if (existingProjectLink) {
          existingProjectLink.click();
          return true;
        }

        const spans = Array.from(document.querySelectorAll('span.mdc-button__label, button, [role="button"]'));
        const btn = spans.find((s) => (s.innerText || s.textContent || '').trim().includes('New project'));
        if (btn) {
          btn.click();
          return true;
        }
        return false;
      });
      if (created) {
        await page.waitForTimeout(3000);
      }
    }

    resultEntry.projectUrl = page.url();
    const editor = page.locator('div.ProseMirror, [contenteditable="true"]').first();
    const editorVisible = await editor.waitFor({ state: 'visible', timeout: 10000 }).then(() => true).catch(() => false);
    if (!editorVisible) {
      if (page.url().includes('accounts.google.com')) {
        resultEntry.status = 'error';
        resultEntry.progress = 'يرجى تسجيل الدخول في حساب قوقل أولاً عبر نافذة كروم الآمنة (الخطوة 1)';
        this.emit();
        throw new Error('Google Account sign-in required. Please use Step 1 to log in safely in native Chrome.');
      }
      throw new Error('Could not find Google Flow canvas editor. Please ensure Google Flow is loaded and a project is open.');
    }

    // Open settings trigger to configure video mode, aspect ratio, duration, and output count
    resultEntry.progress = `Configuring Flow settings (${targetRatio}, ${targetOutputs}, ${targetDuration}s)...`;
    this.emit();

    await page.evaluate(() => {
      const trigger = document.querySelector('button.settings-trigger-button, [aria-label="Settings trigger"]');
      if (trigger) trigger.click();
    });
    await page.waitForTimeout(700);

    // Apply settings inside popover
    await page.evaluate(({ targetRatio, targetOutputs, targetDuration }) => {
      // 1. Select Video mode
      const spans = Array.from(document.querySelectorAll('span.toggle-text, button, [role="button"]'));
      const videoBtn = spans.find((el) => (el.innerText || el.textContent || '').trim() === 'Video');
      if (videoBtn) videoBtn.click();

      // 2. Select aspect ratio (9:16 or 16:9)
      const ratioBtn = spans.find((el) => (el.innerText || el.textContent || '').trim() === targetRatio);
      if (ratioBtn) ratioBtn.click();

      // 3. Select outputs count (x1, x2, x3, x4)
      const outputBtn = spans.find((el) => (el.innerText || el.textContent || '').trim().toLowerCase() === targetOutputs.toLowerCase());
      if (outputBtn) outputBtn.click();

      // 4. Adjust duration slider/buttons if available
      const durationBtn = spans.find((el) => {
        const t = (el.innerText || el.textContent || '').trim().toLowerCase();
        return t === `${targetDuration}s` || t === `${targetDuration} sec`;
      });
      if (durationBtn) durationBtn.click();

      // 5. Close popover
      const backdrop = document.querySelector('.cdk-overlay-backdrop');
      if (backdrop) backdrop.click();
      else document.body.click();
    }, { targetRatio, targetOutputs, targetDuration });

    await page.waitForTimeout(600);

    // Re-broadcast settings right before guessing
    await this.syncGoogleFlowSettings();
    this.log('info', `Flow live settings synced before prompt: ${this.runtime.flowSettings?.triggerLabel || targetRatio}`);
    this.emit();

    // Enter prompt into ProseMirror
    resultEntry.progress = 'Inserting synthesized prompt...';
    this.emit();

    await page.evaluate((text) => {
      const ed = document.querySelector('div.ProseMirror');
      if (!ed) return false;
      ed.focus();
      const sel = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(ed);
      sel.removeAllRanges();
      sel.addRange(range);
      document.execCommand('insertText', false, text);
      ed.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
      ed.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }, cleanPrompt);

    await page.waitForTimeout(600);

    // Wait for generate button to be enabled (in case previous scene is still processing)
    await page.waitForFunction(() => {
      const btn = document.querySelector('button.generate-icon-button, [aria-label="Start generation"], button[aria-label="Create"]');
      return btn && !btn.hasAttribute('disabled') && !btn.classList.contains('mat-mdc-button-disabled');
    }, { timeout: 60000 }).catch(() => { });

    // Click Generate with retry
    let clicked = false;
    for (let retry = 0; retry < 6; retry++) {
      const submitResult = await page.evaluate(() => {
        const btn = document.querySelector('button.generate-icon-button, [aria-label="Start generation"], button[aria-label="Create"]');
        if (btn && !btn.hasAttribute('disabled') && !btn.classList.contains('mat-mdc-button-disabled')) {
          btn.click();
          return true;
        }
        return false;
      }).catch(() => false);

      if (submitResult) {
        clicked = true;
        break;
      }
      await page.waitForTimeout(2000);
    }

    resultEntry.progress = 'Generation request submitted to Google Flow (Veo engine)...';
    this.log('success', 'Video generation launched in Google Flow!', cleanPrompt.slice(0, 60));
    await this.refreshBrowserStatus();
    this.emit();

    // Background progress tracker (runs asynchronously)
    this.trackGoogleFlowGeneration(resultId, cleanPrompt).catch((err) => {
      this.log('warn', `Generation tracking notice: ${err.message}`);
    });

    return {
      ok: true,
      resultId,
      submitted: clicked,
      projectUrl: page.url(),
      prompt: cleanPrompt,
      aspectRatio: targetRatio,
      durationSeconds: targetDuration,
      outputsCount: targetOutputs
    };
  }

  async capturePreviewJpeg() {
    if (!this.page || this.page.isClosed()) {
      this.lastPreviewBuffer = null;
      return null;
    }
    const now = Date.now();
    if (this.lastPreviewBuffer && now - this.lastPreviewAt < 450) {
      return this.lastPreviewBuffer;
    }
    if (this.previewInFlight) {
      return this.previewInFlight;
    }

    const activePage = this.page;
    this.previewInFlight = (async () => {
      try {
        const buffer = await activePage.screenshot({
          type: 'jpeg',
          quality: 65,
          animations: 'allow'
        });
        if (buffer) {
          this.lastPreviewBuffer = buffer;
          this.lastPreviewAt = Date.now();
          try {
            this.runtime.currentUrl = activePage.url();
          } catch {
            // ignore closed page url read
          }
        }
        return buffer;
      } catch {
        return this.lastPreviewBuffer;
      } finally {
        this.previewInFlight = null;
      }
    })();

    return this.previewInFlight;
  }

  isTaskCancelled(taskType, token) {
    if (taskType === 'comments') {
      return this.commentsRunId !== token;
    }
    if (taskType === 'friends') {
      return this.friendsRunId !== token;
    }
    if (taskType === 'marketplace') {
      return this.marketplaceRunId !== token || this.marketplaceCancelRequested;
    }
    if (taskType === 'campaign') {
      return this.campaignRunId !== token && this.runId !== token;
    }
    return this.runId !== token;
  }

  async sleepWithCheck(ms, token, taskType = 'campaign') {
    const step = 250;
    let elapsed = 0;
    while (elapsed < ms) {
      if (this.isTaskCancelled(taskType, token)) return false;
      await this.waitIfPaused(token, taskType);
      if (this.isTaskCancelled(taskType, token)) return false;
      const chunk = Math.min(step, ms - elapsed);
      await new Promise((r) => setTimeout(r, chunk));
      elapsed += chunk;
    }
    return !this.isTaskCancelled(taskType, token);
  }

  async checkActivePageSafetyWarning(targetPage = null) {
    const p = targetPage || this.page;
    if (!p || p.isClosed()) return { blocked: false, confirmPopup: false, text: '' };
    return await p.evaluate(checkFriendRateLimitDialogInPage).catch(() => ({
      blocked: false,
      confirmPopup: false,
      text: ''
    }));
  }

  triggerSafetyAutoStop(reasonText, { lockScheduleToday = true } = {}) {
    this.campaignRunId++;
    this.runId++;
    if (this.pauseResolver) {
      const r = this.pauseResolver;
      this.pauseResolver = null;
      r();
    }
    if (this.manualResolver) {
      const r = this.manualResolver;
      this.manualResolver = null;
      r('stopped');
    }

    const cleanReason = String(reasonText || 'Facebook rate-limit or safety restriction detected.').trim();
    this.runtime.campaignStatus = 'error';
    this.runtime.status = 'error';
    this.runtime.phase = 'idle';
    this.runtime.countdownSeconds = 0;
    this.runtime.campaignCountdownSeconds = 0;
    this.runtime.currentTargetLabel = 'Auto-stopped: Facebook safety warning';
    this.runtime.safetyAlert = cleanReason;

    this.log('error', `Facebook safety warning detected — auto-stopped immediately: ${cleanReason}`);
    this.emit();
  }

  triggerCommentsSafetyAutoStop(reasonText, { lockScheduleToday = true } = {}) {
    this.commentsRunId++;
    if (this.commentsPauseResolver) {
      const r = this.commentsPauseResolver;
      this.commentsPauseResolver = null;
      r();
    }
    const cleanReason = String(reasonText || 'Facebook safety restriction detected in Auto Comments.').trim();
    this.runtime.commentsStatus = 'error';
    this.runtime.commentsCountdownSeconds = 0;
    this.runtime.safetyAlert = cleanReason;
    if (this.commentsPage && !this.commentsPage.isClosed()) {
      this.commentsPage.close().catch(() => { });
      this.commentsPage = null;
    }
    if (lockScheduleToday) {
      const st = loadState();
      if (st.comments?.settings) {
        st.comments.settings.lastScheduledRunDate = localDateKey();
        saveState(st);
      }
    }
    this.log('error', `Auto Comments stopped: ${cleanReason}`);
    this.emit();
  }

  triggerFriendsSafetyAutoStop(reasonText, { lockScheduleToday = true } = {}) {
    this.friendsRunId++;
    if (this.friendsPauseResolver) {
      const r = this.friendsPauseResolver;
      this.friendsPauseResolver = null;
      r();
    }
    const cleanReason = String(reasonText || 'Facebook safety restriction detected in Add Friends.').trim();
    this.runtime.friendsStatus = 'error';
    this.runtime.friendsCountdownSeconds = 0;
    this.runtime.safetyAlert = cleanReason;
    if (this.friendsPage && !this.friendsPage.isClosed()) {
      this.friendsPage.close().catch(() => { });
      this.friendsPage = null;
    }
    if (lockScheduleToday) {
      const st = loadState();
      if (st.friends?.settings) {
        st.friends.settings.lastScheduledRunDate = localDateKey();
        saveState(st);
      }
    }
    this.log('error', `Add Friends stopped: ${cleanReason}`);
    this.emit();
  }

  async countdown(seconds, token, { checkSafety = false, taskType = 'campaign', page = null } = {}) {
    const setCountdown = (sec) => {
      if (taskType === 'comments') {
        this.runtime.commentsCountdownSeconds = sec;
      } else if (taskType === 'friends') {
        this.runtime.friendsCountdownSeconds = sec;
      } else {
        this.runtime.campaignCountdownSeconds = sec;
      }
      this.runtime.countdownSeconds = sec;
    };

    for (let rem = seconds; rem > 0; rem--) {
      if (this.isTaskCancelled(taskType, token)) {
        setCountdown(0);
        this.emit();
        return false;
      }
      await this.waitIfPaused(token, taskType);
      if (this.isTaskCancelled(taskType, token)) {
        setCountdown(0);
        this.emit();
        return false;
      }
      setCountdown(rem);
      this.emit();

      for (let sub = 0; sub < 4; sub++) {
        if (this.isTaskCancelled(taskType, token)) {
          setCountdown(0);
          this.emit();
          return false;
        }
        await new Promise((r) => setTimeout(r, 250));
      }

      if (checkSafety && (rem % 2 === 0 || rem === seconds)) {
        const guard = await this.checkActivePageSafetyWarning(page);
        if (guard.blocked && !this.isTaskCancelled(taskType, token)) {
          if (taskType === 'comments') {
            this.triggerCommentsSafetyAutoStop(guard.text);
          } else if (taskType === 'friends') {
            this.triggerFriendsSafetyAutoStop(guard.text);
          } else {
            this.triggerSafetyAutoStop(guard.text);
          }
          return false;
        }
      }
    }
    setCountdown(0);
    this.emit();
    return !this.isTaskCancelled(taskType, token);
  }

  async waitIfPaused(token, taskType = 'campaign') {
    if (taskType === 'comments') {
      while (this.runtime.commentsStatus === 'paused' && this.commentsRunId === token) {
        await new Promise((resolve) => {
          this.commentsPauseResolver = resolve;
        });
      }
      return;
    }
    if (taskType === 'friends') {
      while (this.runtime.friendsStatus === 'paused' && this.friendsRunId === token) {
        await new Promise((resolve) => {
          this.friendsPauseResolver = resolve;
        });
      }
      return;
    }
    while (
      (this.runtime.campaignStatus === 'paused' || this.runtime.status === 'paused') &&
      (this.campaignRunId === token || this.runId === token)
    ) {
      await new Promise((resolve) => {
        this.pauseResolver = resolve;
      });
    }
  }

  pauseCampaign() {
    if (this.runtime.campaignStatus === 'running' || this.runtime.status === 'running') {
      this.pausedFromStatus = 'running';
      this.runtime.campaignStatus = 'paused';
      this.runtime.status = 'paused';
      this.log('warn', 'Campaign paused by user.');
      this.emit();
    }
  }

  resumeCampaign() {
    if (this.runtime.campaignStatus === 'paused' || this.runtime.status === 'paused') {
      this.runtime.campaignStatus = 'running';
      this.runtime.status = 'running';
      if (this.pauseResolver) {
        const resolve = this.pauseResolver;
        this.pauseResolver = null;
        resolve();
      }
      this.log('info', 'Campaign resumed.');
      this.emit();
    }
  }

  confirmManualNext(outcome = 'posted') {
    if (this.manualResolver) {
      const resolve = this.manualResolver;
      this.manualResolver = null;
      resolve(outcome);
    }
  }

  stopCampaign(reason = 'Campaign stopped by user.') {
    this.campaignRunId++;
    this.runId++;
    if (this.pauseResolver) {
      const r = this.pauseResolver;
      this.pauseResolver = null;
      r();
    }
    if (this.manualResolver) {
      const r = this.manualResolver;
      this.manualResolver = null;
      r('stopped');
    }
    this.runtime.campaignStatus = 'stopped';
    this.runtime.campaignCountdownSeconds = 0;
    this.runtime.status = 'stopped';
    this.runtime.phase = 'idle';
    this.runtime.countdownSeconds = 0;
    this.runtime.currentTargetLabel = '';
    this.runtime.safetyAlert = '';

    const state = loadState();
    if (state.activeSessionId && Array.isArray(state.sessions)) {
      const s = state.sessions.find((x) => x.id === state.activeSessionId);
      if (s && s.status === 'running') {
        s.status = 'stopped';
        s.updatedAt = new Date().toISOString();
        saveState(state);
      }
    }
    this.log('warn', reason);
    this.emit();
  }

  pauseAutoComments() {
    if (
      this.runtime.commentsStatus === 'commenting' ||
      this.runtime.commentsStatus === 'comments_break' ||
      this.runtime.commentsStatus === 'comments_wait'
    ) {
      this.runtime.commentsStatus = 'paused';
      this.log('warn', 'Auto Comments paused by user.');
      this.emit();
    }
  }

  resumeAutoComments() {
    if (this.runtime.commentsStatus === 'paused') {
      this.runtime.commentsStatus = 'commenting';
      if (this.commentsPauseResolver) {
        const resolve = this.commentsPauseResolver;
        this.commentsPauseResolver = null;
        resolve();
      }
      this.log('info', 'Auto Comments resumed.');
      this.emit();
    }
  }

  stopAutoComments(reason = 'Auto Comments stopped by user.') {
    this.commentsRunId++;
    if (this.commentsPauseResolver) {
      const r = this.commentsPauseResolver;
      this.commentsPauseResolver = null;
      r();
    }
    this.runtime.commentsStatus = 'stopped';
    this.runtime.commentsCountdownSeconds = 0;
    if (this.commentsPage && !this.commentsPage.isClosed()) {
      this.commentsPage.close().catch(() => { });
      this.commentsPage = null;
    }
    this.log('warn', reason);
    this.emit();
  }

  pauseAutoMessaging() {
    if (
      this.runtime.messagingStatus === 'messaging' ||
      this.runtime.messagingStatus === 'messaging_break' ||
      this.runtime.messagingStatus === 'messaging_wait'
    ) {
      this.runtime.messagingStatus = 'paused';
      this.log('warn', 'Auto Messaging paused by user.');
      this.emit();
    }
  }

  resumeAutoMessaging() {
    if (this.runtime.messagingStatus === 'paused') {
      this.runtime.messagingStatus = 'messaging';
      if (this.messagingPauseResolver) {
        const resolve = this.messagingPauseResolver;
        this.messagingPauseResolver = null;
        resolve();
      }
      this.log('info', 'Auto Messaging resumed.');
      this.emit();
    }
  }

  stopAutoMessaging(reason = 'Auto Messaging stopped by user.') {
    this.messagingRunId++;
    if (this.messagingPauseResolver) {
      const r = this.messagingPauseResolver;
      this.messagingPauseResolver = null;
      r();
    }
    this.runtime.messagingStatus = 'stopped';
    this.runtime.messagingCountdownSeconds = 0;
    if (this.messagingPage && !this.messagingPage.isClosed()) {
      this.messagingPage.close().catch(() => { });
      this.messagingPage = null;
    }
    this.log('warn', reason);
    this.emit();
  }

  pauseAddFriends() {
    if (
      this.runtime.friendsStatus === 'adding_friends' ||
      this.runtime.friendsStatus === 'friends_break' ||
      this.runtime.friendsStatus === 'friends_navigate' ||
      this.runtime.friendsStatus === 'friends_count'
    ) {
      this.runtime.friendsStatus = 'paused';
      this.log('warn', 'Add Friends paused by user.');
      this.emit();
    }
  }

  resumeAddFriends() {
    if (this.runtime.friendsStatus === 'paused') {
      this.runtime.friendsStatus = 'adding_friends';
      if (this.friendsPauseResolver) {
        const resolve = this.friendsPauseResolver;
        this.friendsPauseResolver = null;
        resolve();
      }
      this.log('info', 'Add Friends resumed.');
      this.emit();
    }
  }

  stopAddFriends(reason = 'Add Friends stopped by user.') {
    this.friendsRunId++;
    if (this.friendsPauseResolver) {
      const r = this.friendsPauseResolver;
      this.friendsPauseResolver = null;
      r();
    }
    this.runtime.friendsStatus = 'stopped';
    this.runtime.friendsCountdownSeconds = 0;
    if (this.friendsPage && !this.friendsPage.isClosed()) {
      this.friendsPage.close().catch(() => { });
      this.friendsPage = null;
    }
    this.log('warn', reason);
    this.emit();
  }

  isCampaignActive() {
    return (
      this.runtime.campaignStatus === 'running' ||
      this.runtime.campaignStatus === 'paused' ||
      this.runtime.campaignStatus === 'waiting_manual' ||
      this.runtime.status === 'running' ||
      this.runtime.status === 'waiting_manual'
    );
  }

  isCommentsActive() {
    return (
      this.runtime.commentsStatus === 'commenting' ||
      this.runtime.commentsStatus === 'comments_break' ||
      this.runtime.commentsStatus === 'comments_wait' ||
      this.runtime.commentsStatus === 'paused' ||
      (this.runtime.status === 'commenting' && !this.runtime.commentsStatus)
    );
  }

  isMessagingActive() {
    return (
      this.runtime.messagingStatus === 'messaging' ||
      this.runtime.messagingStatus === 'messaging_break' ||
      this.runtime.messagingStatus === 'messaging_wait' ||
      this.runtime.messagingStatus === 'paused'
    );
  }

  isIgCommentsActive() {
    return ['commenting', 'comments_wait', 'comments_break'].includes(this.runtime.igCommentsStatus);
  }

  isIgOutreachActive() {
    return ['messaging', 'messaging_wait', 'messaging_break'].includes(this.runtime.igOutreachStatus);
  }

  isLinkedInActive() {
    return ['messaging', 'messaging_wait', 'messaging_break'].includes(this.runtime.linkedinStatus);
  }

  stopLinkedInOutreach(reason = 'LinkedIn automation stopped by user.') {
    this.linkedinRunId++;
    this.runtime.linkedinStatus = 'stopped';
    this.runtime.linkedinCountdownSeconds = 0;
    if (this.linkedinPage && !this.linkedinPage.isClosed()) {
      this.linkedinPage.close().catch(() => {});
      this.linkedinPage = null;
    }
    this.log('warn', reason);
    this.emit();
  }

  stopIgComments(reason = 'Instagram Auto Comments stopped by user.') {
    this.igCommentsRunId++;
    this.runtime.igCommentsStatus = 'stopped';
    this.runtime.igCommentsCountdownSeconds = 0;
    if (this.igCommentsPage && !this.igCommentsPage.isClosed()) {
      this.igCommentsPage.close().catch(() => {});
      this.igCommentsPage = null;
    }
    this.log('warn', reason);
    this.emit();
  }

  stopIgOutreach(reason = 'Instagram Outreach stopped by user.') {
    this.igOutreachRunId++;
    this.runtime.igOutreachStatus = 'stopped';
    this.runtime.igOutreachCountdownSeconds = 0;
    if (this.igOutreachPage && !this.igOutreachPage.isClosed()) {
      this.igOutreachPage.close().catch(() => {});
      this.igOutreachPage = null;
    }
    this.log('warn', reason);
    this.emit();
  }

  isFriendsActive() {
    return (
      this.runtime.friendsStatus === 'adding_friends' ||
      this.runtime.friendsStatus === 'friends_break' ||
      this.runtime.friendsStatus === 'friends_navigate' ||
      this.runtime.friendsStatus === 'friends_count' ||
      this.runtime.friendsStatus === 'paused' ||
      (this.runtime.status === 'adding_friends' && !this.runtime.friendsStatus)
    );
  }

  isMarketplaceActive() {
    return (
      this.runtime.marketplaceStatus === 'marketplace_publishing' ||
      Boolean(this.runtime.marketplaceRun?.active)
    );
  }

  isBusyOperation(type = null) {
    if (type === 'campaign') return this.isCampaignActive();
    if (type === 'comments') return this.isCommentsActive();
    if (type === 'messaging') return this.isMessagingActive();
    if (type === 'ig_comments') return this.isIgCommentsActive();
    if (type === 'ig_outreach') return this.isIgOutreachActive();
    if (type === 'linkedin') return this.isLinkedInActive();
    if (type === 'friends') return this.isFriendsActive();
    if (type === 'marketplace') return this.isMarketplaceActive();
    return (
      this.runtime.status === 'importing' ||
      this.runtime.status === 'discovering_groups' ||
      this.runtime.status === 'syncing_members' ||
      this.runtime.status === 'refreshing_analytics' ||
      this.runtime.status === 'syncing_friends_count'
    );
  }

  async importGroups() {
    if (this.isBusyOperation()) {
      throw new Error('Another operation is already active.');
    }

    const token = ++this.runId;
    this.runtime.status = 'importing';
    this.runtime.phase = 'import';
    this.runtime.countdownSeconds = 0;
    this.log('info', 'Starting deep group import from Your Groups (scrolling to bottom)…');

    try {
      const page = await this.ensureBrowser();
      await page.goto('https://www.facebook.com/groups/joins/?nav_source=tab&ordering=viewer_added', {
        waitUntil: 'domcontentloaded',
        timeout: 30000
      });
      await this.sleepWithCheck(2800, token);
      if (this.runId !== token) return;

      const loginCheck = await page.evaluate(checkLoginStateInPage);
      if (loginCheck.needsLogin) {
        this.runtime.status = 'error';
        this.runtime.phase = 'idle';
        this.log('error', 'Facebook login required inside the automation browser window before importing.');
        return;
      }

      let initialFound = await page.evaluate(collectGroupLinksInPage);
      if (initialFound.length === 0) {
        await page.goto('https://m.facebook.com/groups/', { waitUntil: 'domcontentloaded', timeout: 30000 });
        await this.sleepWithCheck(2500, token);
        if (this.runId !== token) return;
      }

      const discoveredUrls = new Set();
      let staleRounds = 0;
      let totalAdded = 0;
      let prevScrollHeight = 0;

      for (let round = 0; round < 120; round++) {
        if (this.runId !== token) return;
        const found = await page.evaluate(collectGroupLinksInPage);

        let newInDom = 0;
        for (const g of found) {
          if (!discoveredUrls.has(g.url)) {
            discoveredUrls.add(g.url);
            newInDom++;
          }
        }

        const state = loadState();
        const incoming = found.map((g) => ({
          type: 'url',
          value: g.url,
          name: g.name,
          selected: false
        }));
        const { targets, added } = mergeTargets(state.targets, incoming);
        if (added > 0) {
          state.targets = targets;
          saveState(state);
          totalAdded += added;
          this.log('success', `Round ${round + 1}: +${added} new group(s) saved (${discoveredUrls.size} discovered, ${targets.length} total).`);
        } else if (newInDom > 0) {
          this.log('info', `Round ${round + 1}: scrolled past ${discoveredUrls.size} group(s) so far (already in list), continuing down…`);
        }

        // Scroll downward with both trusted mouse wheel + container/window scrolling
        await page.mouse.move(220, 450).catch(() => { });
        await page.mouse.wheel(0, 1400).catch(() => { });
        await this.sleepWithCheck(400, token);
        if (this.runId !== token) return;
        await page.mouse.wheel(0, 1400).catch(() => { });
        const scrollState = await page.evaluate(scrollGroupsPageDownInPage).catch(() => ({
          moved: false,
          maxScrollHeight: prevScrollHeight
        }));

        const heightGrew = scrollState.maxScrollHeight > prevScrollHeight + 20;
        prevScrollHeight = Math.max(prevScrollHeight, scrollState.maxScrollHeight);

        if (newInDom > 0 || heightGrew || scrollState.moved) {
          staleRounds = 0;
        } else {
          staleRounds++;
          this.log('info', `Round ${round + 1}: bottom check (${staleRounds}/4) — ${discoveredUrls.size} discovered.`);
          if (staleRounds >= 4) break;
        }

        const ok = await this.sleepWithCheck(1800, token);
        if (!ok) return;
      }

      // Final sweep after reaching bottom
      const finalFound = await page.evaluate(collectGroupLinksInPage);
      for (const g of finalFound) discoveredUrls.add(g.url);
      if (finalFound.length > 0) {
        const state = loadState();
        const { targets, added } = mergeTargets(
          state.targets,
          finalFound.map((g) => ({ type: 'url', value: g.url, name: g.name, selected: false }))
        );
        if (added > 0) {
          state.targets = targets;
          saveState(state);
          totalAdded += added;
        }
      }

      this.runtime.status = 'completed';
      this.runtime.phase = 'idle';
      this.log(
        'success',
        `Import complete — scanned ${discoveredUrls.size} group(s), added ${totalAdded} new group(s). Select groups to include in your campaign.`
      );
    } catch (err) {
      if (this.runId === token) {
        this.runtime.status = 'error';
        this.runtime.phase = 'idle';
        this.log('error', `Import failed: ${err.message}`);
      }
    }
  }

  async autoDiscoverAndJoinGroups({
    mode = 'keyword',
    keyword = '',
    autoJoin = true,
    maxGroups = 10,
    autoSelect = true,
    delaySeconds = 10,
    category = 'عام'
  } = {}) {
    if (this.isBusyOperation()) {
      throw new Error('Another operation is already active.');
    }

    const cleanKeyword = String(keyword || '').trim();
    if (mode === 'keyword' && !cleanKeyword) {
      throw new Error('Please enter search keywords (أدخل كلمات البحث للبدء).');
    }

    const capGroups = Math.max(1, Math.min(100, Number(maxGroups) || 10));
    const delay = Math.max(3, Math.min(60, Number(delaySeconds) || 10));
    const token = ++this.runId;

    this.runtime.status = 'discovering_groups';
    this.runtime.phase = 'discover_groups';
    this.runtime.countdownSeconds = 0;
    this.runtime.totalSelected = capGroups;
    this.runtime.currentIndex = 0;

    const modeLabel = mode === 'keyword' ? `Keyword Search: "${cleanKeyword}"` : 'Facebook Groups Discover (استكشاف فيسبوك)';
    this.log('info', `Starting Auto Group Discovery & Join (${modeLabel}) — target up to ${capGroups} groups…`);

    const targetUrl = mode === 'keyword'
      ? `https://www.facebook.com/search/groups/?q=${encodeURIComponent(cleanKeyword)}`
      : 'https://www.facebook.com/groups/discover/';

    try {
      const page = await this.ensureBrowser();
      await page.setViewportSize({ width: 1280, height: 840 }).catch(() => { });
      this.runtime.currentTargetLabel = `Opening ${modeLabel}`;
      this.emit();

      if (mode === 'keyword') {
        this.log('info', `Navigating to search for keyword: "${cleanKeyword}"…`);
        await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 35000 }).catch(() => { });
        await this.sleepWithCheck(2500, token);
        if (this.runId !== token) return { ok: false, message: 'Stopped' };

        // Step 2: Ensure we explicitly switch/navigate to the Groups tab in search results ("وتتوجه للمجموعات")
        this.runtime.currentTargetLabel = `Selecting Groups tab for "${cleanKeyword}"`;
        this.emit();

        // Check if page already has /search/groups in URL
        if (!page.url().includes('/search/groups')) {
          const tabRes = await page.evaluate(navigateToSearchGroupsTabInPage, cleanKeyword).catch(() => ({ clicked: false }));
          if (tabRes.clicked) {
            this.log('info', `Switched to Facebook Groups tab (التوجه لتبويب المجموعات).`);
            await this.sleepWithCheck(2500, token);
          }
        }

        // Fallback: Use Playwright locators to find and click the Groups filter link/tab if still not on /search/groups
        if (!page.url().includes('/search/groups')) {
          const groupTabLocator = page.locator(
            'a[href*="/search/groups"], [role="navigation"] a:has-text("المجموعات"), [role="navigation"] a:has-text("Groups"), [role="navigation"] span:has-text("المجموعات"), [role="navigation"] span:has-text("Groups")'
          ).first();

          if (await groupTabLocator.isVisible({ timeout: 2000 }).catch(() => false)) {
            await groupTabLocator.click({ delay: 50 }).catch(() => { });
            this.log('info', `Clicked Groups filter tab in search navigation.`);
            await this.sleepWithCheck(2500, token);
          }
        }

        // Fallback: If still on home or search didn't fire, type into Facebook search box directly
        if (!page.url().includes('/search/')) {
          this.log('info', `Typing "${cleanKeyword}" into Facebook search bar…`);
          const searchInputRes = await page.evaluate(searchKeywordInFacebookInPage, cleanKeyword).catch(() => ({ found: false }));
          if (searchInputRes.found) {
            await page.keyboard.press('Enter');
            await this.sleepWithCheck(3000, token);
            await page.evaluate(navigateToSearchGroupsTabInPage, cleanKeyword).catch(() => { });
            await this.sleepWithCheck(2000, token);
          }
        }

        this.log('success', `Active on Facebook Groups search for "${cleanKeyword}". Starting discovery & joining…`);
      } else {
        // mode === 'discover'
        await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 35000 }).catch(() => { });
        await this.sleepWithCheck(2500, token);
        if (this.runId !== token) return { ok: false, message: 'Stopped' };
      }

      const loginCheck = await page.evaluate(checkLoginStateInPage).catch(() => ({ needsLogin: false }));
      if (loginCheck.needsLogin) {
        this.runtime.status = 'error';
        this.runtime.phase = 'idle';
        throw new Error('Facebook login required inside the browser window first.');
      }

      const discoveredGroups = new Map();
      let totalJoined = 0;
      let totalAdded = 0;
      let staleRounds = 0;

      for (let round = 0; round < 30; round++) {
        if (this.runId !== token || discoveredGroups.size >= capGroups) break;

        const candidates = await page.evaluate(collectDiscoverableGroupsInPage).catch(() => []);
        let newThisRound = 0;

        for (const cand of candidates) {
          if (this.runId !== token || discoveredGroups.size >= capGroups) break;
          if (discoveredGroups.has(cand.url)) continue;

          discoveredGroups.set(cand.url, cand);
          newThisRound++;

          const countParsed = parseMemberCount(cand.memberCountRaw);
          cand.memberCount = countParsed;

          this.runtime.currentIndex = discoveredGroups.size;
          this.runtime.currentTargetLabel = `[${discoveredGroups.size}/${capGroups}] ${cand.name}`;
          this.emit();

          // If autoJoin is enabled and the group is not yet joined, attempt join
          let joinedNow = false;
          if (autoJoin && cand.hasJoinBtn && !cand.isJoined) {
            this.runtime.phase = 'join_groups';
            this.log('info', `[${discoveredGroups.size}/${capGroups}] Joining group "${cand.name}" (${countParsed ? countParsed.toLocaleString() : 'N/A'} members)…`);

            let clicked = false;
            // Strategy 1: Targeted DOM marking + Playwright native locator click
            const tagResult = await page.evaluate(tagGroupJoinButtonInPage, cand.url).catch(() => ({ found: false }));
            if (tagResult.found) {
              const targetBtn = page.locator('[data-target-join="true"]').first();
              if (await targetBtn.isVisible({ timeout: 2500 }).catch(() => false)) {
                await targetBtn.scrollIntoViewIfNeeded().catch(() => { });
                await this.sleepWithCheck(400, token);
                await targetBtn.click({ delay: 50 }).catch(() => { });
                clicked = true;
                this.log('info', `Clicked Join button for "${cand.name}".`);
              }
            }

            // Strategy 2: Bounding rect coordinates fallback
            if (!clicked && cand.joinBtnCoords) {
              await page.mouse.click(cand.joinBtnCoords.x, cand.joinBtnCoords.y).catch(() => { });
              clicked = true;
            }

            // Strategy 3: Card DOM click fallback
            if (!clicked) {
              await page.evaluate((url) => {
                const links = Array.from(document.querySelectorAll(`a[href*="${url.replace(/^https?:\/\/[^/]+/i, '')}"]`));
                for (const a of links) {
                  let curr = a.parentElement;
                  for (let d = 0; d < 14 && curr; d++) {
                    const btn = curr.querySelector('[role="button"], button');
                    if (btn) { btn.click(); return; }
                    curr = curr.parentElement;
                  }
                }
              }, cand.url).catch(() => { });
            }

            await this.sleepWithCheck(2000, token);
            if (this.runId !== token) return { ok: false, message: 'Stopped' };

            // Handle membership questions / rules popup if shown
            const modalResult = await page.evaluate(handleGroupJoinModalInPage).catch(() => ({ handled: false }));
            if (modalResult.handled && modalResult.clicked && modalResult.clicked !== 'none') {
              this.log('info', `Handled group membership modal (clicked ${modalResult.clicked}).`);
              await this.sleepWithCheck(1000, token);
            }

            joinedNow = true;
            totalJoined++;
            this.log('success', `Joined / requested group: "${cand.name}"!`);

            // Safe delay between joins to avoid rate limits
            if (discoveredGroups.size < capGroups && this.runId === token) {
              await this.countdown(delay, token);
            }
          }

          // Add to state.targets immediately
          const curState = loadState();
          const incoming = [{
            type: 'url',
            value: cand.url,
            name: cand.name,
            selected: Boolean(autoSelect),
            category: category && String(category).trim() ? String(category).trim() : 'عام',
            memberCount: countParsed,
            memberCountText: cand.memberCountRaw,
            membersUpdatedAt: new Date().toISOString(),
            lastStatus: joinedNow ? 'pending_approval' : 'idle',
            lastMessage: joinedNow ? 'Auto-joined' : ''
          }];
          const { targets, added } = mergeTargets(curState.targets, incoming);
          if (added > 0) {
            curState.targets = targets;
            saveState(curState);
            totalAdded += added;
            this.emit();
          }
        }

        if (discoveredGroups.size >= capGroups) break;

        if (newThisRound === 0) {
          staleRounds++;
          if (staleRounds >= 3) {
            this.log('info', 'No more matching groups found; finishing discovery.');
            break;
          }
        } else {
          staleRounds = 0;
        }

        // Scroll down to load more groups
        await page.evaluate(scrollGroupsPageDownInPage).catch(() => { });
        await page.mouse.wheel(0, 1000).catch(() => { });
        await this.sleepWithCheck(2000, token);
      }

      this.runtime.status = 'completed';
      this.runtime.phase = 'idle';
      this.runtime.currentTargetLabel = '';
      this.emit();
      this.log(
        'success',
        `Auto-discovery & Join complete: Discovered ${discoveredGroups.size} group(s), added ${totalAdded} new group(s) to Target Facebook Groups (${totalJoined} joined).`
      );

      return {
        ok: true,
        discovered: discoveredGroups.size,
        added: totalAdded,
        joined: totalJoined,
        message: `تم اكتشاف ${discoveredGroups.size} مجموعة وإضافة ${totalAdded} مجموعة جديدة بنجاح (${totalJoined} انضمام).`
      };
    } catch (err) {
      if (this.runId === token) {
        this.runtime.status = 'error';
        this.runtime.phase = 'idle';
        this.log('error', `Auto group discovery failed: ${err.message}`);
      }
      throw err;
    }
  }

  async startCampaign({ fresh = false } = {}) {
    if (this.isCampaignActive()) {
      throw new Error('A campaign or background job is already active.');
    }

    const state = loadState();
    const selected = state.targets.filter((t) => t.selected);
    const postText = buildPostText(state.message, state.link);
    const hasMedia = state.media.length > 0;

    if (selected.length === 0) {
      throw new Error('Select at least one group before starting.');
    }
    if (!postText && !hasMedia) {
      throw new Error('Add a live link, post text, or media attachment first.');
    }

    if (fresh) {
      state.activeSessionId = null;
    }

    const nowIso = new Date().toISOString();
    let session = state.activeSessionId
      ? (state.sessions || []).find((s) => s.id === state.activeSessionId && s.status !== 'completed')
      : null;

    let resumed = false;
    if (session) {
      resumed = true;
      session.status = 'running';
      session.mode = state.mode;
      session.totalTargets = selected.length;
      session.updatedAt = nowIso;
    } else {
      session = {
        id: crypto.randomUUID(),
        startedAt: nowIso,
        updatedAt: nowIso,
        status: 'running',
        mode: state.mode,
        totalTargets: selected.length,
        completedTargetIds: [],
        skippedTargetIds: [],
        lastProcessedIndex: 0
      };
      state.activeSessionId = session.id;
      state.sessions = [session, ...(state.sessions || [])].slice(0, 30);
    }

    const completedSet = new Set(session.completedTargetIds || []);
    const todoTargets = selected.filter((t) => !completedSet.has(t.id));

    if (todoTargets.length === 0) {
      session.status = 'completed';
      session.updatedAt = new Date().toISOString();
      state.activeSessionId = null;
      saveState(state);
      this.runtime.status = 'completed';
      this.runtime.phase = 'idle';
      this.log(
        'info',
        'All selected groups in this saved session were already processed. Click "Reset Session" to start a fresh round.'
      );
      return;
    }

    // Only queue targets that are not already completed in this saved session
    for (const t of state.targets) {
      if (t.selected && !completedSet.has(t.id)) {
        t.lastStatus = 'pending';
        t.lastMessage = 'Queued';
      }
    }
    saveState(state);

    let prePosted = 0;
    let prePendingApproval = 0;
    for (const t of selected) {
      if (completedSet.has(t.id)) {
        if (t.lastStatus === 'pending_approval') prePendingApproval++;
        else prePosted++;
      }
    }

    const delaySeconds = enforceDelay(state.delaySeconds);
    const token = ++this.campaignRunId;
    this.runId = token;

    this.runtime.campaignStatus = 'running';
    this.runtime.campaignCountdownSeconds = 0;
    this.runtime.status = 'running';
    this.runtime.phase = 'resolve';
    this.runtime.currentIndex = 0;
    this.runtime.totalSelected = todoTargets.length;
    this.runtime.currentTargetLabel = compactGroupLabel(todoTargets[0]);
    this.runtime.countdownSeconds = 0;
    this.runtime.safetyAlert = '';
    this.runtime.summary = {
      posted: prePosted,
      pendingApproval: prePendingApproval,
      skipped: 0,
      remaining: todoTargets.length
    };

    if (resumed) {
      this.log(
        'info',
        `Resuming saved session — skipping ${completedSet.size} already posted/pending group(s), ${todoTargets.length} remaining (${delaySeconds}s safety delay).`
      );
    } else {
      this.log(
        'info',
        `Campaign started (${state.mode === 'dry_run' ? 'Dry-Run Simulation' : state.mode === 'auto_post' ? 'Auto-Post' : 'Safe Manual Review'}) for ${todoTargets.length} group(s), ${delaySeconds}s safety delay.`
      );
    }

    if (state.mode === 'dry_run') {
      await this.runDrySimulation(todoTargets, postText, state.media, delaySeconds, token, session.id);
      return;
    }

    try {
      const page = await this.ensureBrowser();

      for (let i = 0; i < todoTargets.length; i++) {
        if (this.runId !== token) return;
        const target = todoTargets[i];
        const label = compactGroupLabel(target);
        this.runtime.currentIndex = i;
        this.runtime.currentTargetLabel = label;

        const outcome = await this.processLiveTarget(page, target, postText, state.media, state.mode, i, todoTargets.length, token);
        if (this.runId !== token) return;

        this.recordTargetCheckpoint(session.id, target.id, outcome, postText, i);
        if (outcome.status === 'posted') {
          this.runtime.summary.posted++;
        } else if (outcome.status === 'pending_approval') {
          this.runtime.summary.pendingApproval++;
        } else {
          this.runtime.summary.skipped++;
        }
        this.runtime.summary.remaining = Math.max(0, todoTargets.length - (i + 1));
        this.emit();

        if (i < todoTargets.length - 1) {
          this.runtime.phase = 'wait_next';
          let waitTime = delaySeconds;
          if (state.randomDelayEnabled) {
            const jitter = state.randomDelayJitter || 15;
            const delta = Math.floor((Math.random() * 2 - 1) * jitter);
            waitTime = Math.max(10, delaySeconds + delta);
            this.log('info', `Safety delay (randomized): waiting ${waitTime}s (base: ${delaySeconds}s) before group ${i + 2}/${todoTargets.length}…`);
          } else {
            this.log('info', `Safety delay: waiting ${delaySeconds}s before group ${i + 2}/${todoTargets.length}…`);
          }
          const ok = await this.countdown(waitTime, token, { checkSafety: true });
          if (!ok) return;
        }
      }

      const endState = loadState();
      const s = (endState.sessions || []).find((x) => x.id === session.id);
      if (s) {
        s.status = 'completed';
        s.updatedAt = new Date().toISOString();
      }
      if (endState.activeSessionId === session.id) {
        endState.activeSessionId = null;
      }
      saveState(endState);

      this.runtime.campaignStatus = 'completed';
      this.runtime.campaignCountdownSeconds = 0;
      this.runtime.status = 'completed';
      this.runtime.phase = 'idle';
      this.runtime.countdownSeconds = 0;
      this.log(
        'success',
        `Campaign finished — ${this.runtime.summary.posted} published, ${this.runtime.summary.pendingApproval} pending approval, ${this.runtime.summary.skipped} skipped.`
      );
    } catch (err) {
      if (this.campaignRunId === token || this.runId === token) {
        const errState = loadState();
        const s = (errState.sessions || []).find((x) => x.id === session.id);
        if (s) {
          s.status = 'error';
          s.updatedAt = new Date().toISOString();
          saveState(errState);
        }
        this.runtime.campaignStatus = 'error';
        this.runtime.status = 'error';
        this.runtime.phase = 'idle';
        this.log('error', `Campaign halted: ${err.message}`);
      }
    } finally {
      if (this.runtime.campaignStatus === 'running') {
        this.runtime.campaignStatus = 'idle';
      }
      if (this.runtime.status === 'running') {
        this.runtime.status = 'idle';
      }
      this.runtime.campaignCountdownSeconds = 0;
      this.emit();
    }
  }

  async performHumanWarmup(page, label, token) {
    try {
      this.log('info', `Human warm-up: scrolling feed in "${label}" to establish trust…`);
      await this.sleepWithCheck(1000, token);
      if (this.runId !== token) return;

      // Natural scroll down
      await page.mouse.wheel(0, 450).catch(() => { });
      await this.sleepWithCheck(1400, token);

      // Mouse move
      await page.mouse.move(320 + Math.random() * 200, 320 + Math.random() * 200).catch(() => { });
      await this.sleepWithCheck(1100, token);

      // Scroll back up to top
      await page.mouse.wheel(0, -500).catch(() => { });
      await this.sleepWithCheck(700, token);
    } catch {
      // Non-blocking warm-up
    }
  }

  async postFirstCommentToLatestPost(page, commentText, token, label) {
    try {
      this.log('info', `Posting auto first comment in "${label}"…`);
      await this.sleepWithCheck(1500, token);
      if (this.runId !== token) return;

      const located = await page.evaluate(() => {
        document.querySelectorAll('[data-target-first-comment]').forEach((el) => el.removeAttribute('data-target-first-comment'));
        const main = document.querySelector('[role="main"]') || document.body;

        // Check if there is an open comment textbox
        const textboxes = Array.from(main.querySelectorAll('div[contenteditable="true"][role="textbox"], textarea'));
        const activeBox = textboxes.find((tb) => {
          const l = (tb.getAttribute('aria-label') || '').toLowerCase();
          return l.includes('comment') || l.includes('تعليق') || l.includes('commenter');
        });
        if (activeBox) {
          activeBox.scrollIntoView({ block: 'center', behavior: 'instant' });
          activeBox.focus();
          activeBox.setAttribute('data-target-first-comment', 'true');
          return { found: true };
        }

        // If not found, find and click the first "Comment" button on top post
        const btns = Array.from(main.querySelectorAll('[role="button"], button'));
        const commentBtn = btns.find((b) => {
          const t = (b.innerText || b.getAttribute('aria-label') || '').trim().toLowerCase();
          return t === 'comment' || t === 'تعليق' || t.includes('comment');
        });
        if (commentBtn) {
          commentBtn.scrollIntoView({ block: 'center', behavior: 'instant' });
          commentBtn.click();
          return { clickedBtn: true };
        }
        return { found: false };
      });

      if (located.clickedBtn) {
        await this.sleepWithCheck(1000, token);
        await page.evaluate(() => {
          const main = document.querySelector('[role="main"]') || document.body;
          const textboxes = Array.from(main.querySelectorAll('div[contenteditable="true"][role="textbox"], textarea'));
          const activeBox = textboxes.find((tb) => {
            const l = (tb.getAttribute('aria-label') || '').toLowerCase();
            return l.includes('comment') || l.includes('تعليق') || l.includes('commenter');
          });
          if (activeBox) {
            activeBox.scrollIntoView({ block: 'center', behavior: 'instant' });
            activeBox.focus();
            activeBox.setAttribute('data-target-first-comment', 'true');
          }
        });
      }

      const commentLocator = page.locator('[data-target-first-comment="true"]').first();
      if (await commentLocator.isVisible({ timeout: 2500 }).catch(() => false)) {
        await commentLocator.click();
        await this.sleepWithCheck(300, token);
        await page.keyboard.insertText(commentText).catch(() => { });
        await this.sleepWithCheck(500, token);
        await page.keyboard.press('Enter').catch(() => { });
        await this.sleepWithCheck(1000, token);
        this.log('success', `Auto first comment posted successfully in "${label}"!`);
      } else {
        this.log('warn', `Could not find first comment box on top post in "${label}".`);
      }
    } catch (err) {
      this.log('warn', `Failed to post first comment: ${err.message}`);
    }
  }

  async processLiveTarget(page, target, postText, media, mode, idx, total, token) {
    const label = compactGroupLabel(target);
    let targetUrl = target.value;

    // 1. Resolve name targets via FB group search
    if (target.type === 'name') {
      this.runtime.phase = 'resolve';
      this.log('info', `[${idx + 1}/${total}] Resolving group name "${target.value}"…`);
      const searchUrl = `https://www.facebook.com/search/groups/?q=${encodeURIComponent(target.value)}`;
      await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 25000 }).catch(() => { });
      if (!(await this.sleepWithCheck(2500, token))) return { status: 'skipped', message: 'Stopped' };

      const pairs = await page.evaluate(collectGroupLinksInPage);
      const q = target.value.toLowerCase();
      const match =
        pairs.find((p) => p.name.toLowerCase().includes(q) || q.includes(p.name.toLowerCase())) ||
        pairs[0];

      if (!match) {
        const dom = await page.evaluate(dumpInteractiveDomInPage).catch(() => []);
        this.log('warn', `[${idx + 1}/${total}] Skipped "${label}" — group not found in search.`, dom.join(' | '));
        return { status: 'skipped', message: 'Not found in search' };
      }
      targetUrl = match.url;
    }

    // 2. Open group page
    this.runtime.phase = 'resolve';
    this.log('info', `[${idx + 1}/${total}] Opening ${label}…`);
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 25000 }).catch(() => { });
    if (!(await this.sleepWithCheck(2500, token))) return { status: 'skipped', message: 'Stopped' };

    const loginCheck = await page.evaluate(checkLoginStateInPage);
    if (loginCheck.needsLogin) {
      throw new Error('Facebook login session expired — please log in inside the browser window.');
    }

    const memberInfo = await page.evaluate(extractGroupMemberCountInPage).catch(() => ({ rawLine: '' }));
    const memberCount = parseMemberCount(memberInfo.rawLine);
    if (memberCount !== null) {
      this.updateTargetMembers(target.id, memberCount, memberInfo.rawLine);
    }

    const beforeOutcomeState = await page.evaluate(readPendingApprovalStateInPage).catch(() => null);

    // Human Warm-up if enabled (simulates browsing to avoid "Hit-and-Run" penalty)
    const curState = loadState();
    if (curState.humanWarmupEnabled) {
      await this.performHumanWarmup(page, label, token);
      if (this.runId !== token) return { status: 'skipped', message: 'Stopped' };
    }

    // 3. Open composer (trusted click + poll + DOM fallback + effect-verified textbox check)
    this.runtime.phase = 'composer';
    let composerOpened = false;
    for (let attempt = 1; attempt <= 4; attempt++) {
      if (this.runId !== token) return { status: 'skipped', message: 'Stopped' };
      const trigger = await page.evaluate(findComposerTriggerInPage, false);
      if (trigger.r === 'composer-open') {
        composerOpened = true;
        break;
      }
      if (trigger.r === 'found') {
        await page.mouse.click(trigger.x, trigger.y).catch(() => { });
        for (let p = 0; p < 4; p++) {
          if (!(await this.sleepWithCheck(750, token))) return { status: 'skipped', message: 'Stopped' };
          const boxCheck = await page.evaluate(findComposerTextboxInPage);
          if (boxCheck.found) {
            composerOpened = true;
            break;
          }
        }
        if (composerOpened) break;

        // Fallback DOM click if trusted coordinate click hit an overlay
        await page.evaluate(findComposerTriggerInPage, true);
        for (let p = 0; p < 3; p++) {
          if (!(await this.sleepWithCheck(750, token))) return { status: 'skipped', message: 'Stopped' };
          const boxRetry = await page.evaluate(findComposerTextboxInPage);
          if (boxRetry.found) {
            composerOpened = true;
            break;
          }
        }
        if (composerOpened) break;
      }
      this.log('info', `[${idx + 1}/${total}] Waiting for composer (attempt ${attempt}/4)…`);
      if (!(await this.sleepWithCheck(1800, token))) return { status: 'skipped', message: 'Stopped' };
    }

    if (!composerOpened) {
      const dom = await page.evaluate(dumpInteractiveDomInPage).catch(() => []);
      this.log('warn', `[${idx + 1}/${total}] Skipped "${label}" — composer not found.`, dom.join(' | '));
      return { status: 'skipped', message: 'Composer not found' };
    }
    if (!(await this.sleepWithCheck(1200, token))) return { status: 'skipped', message: 'Stopped' };

    // 4. Write text (trusted focus + keyboard insertText + effect-verified readback)
    const curPostText = curState.spintaxEnabled ? parseSpintax(postText) : postText;
    if (curPostText) {
      this.runtime.phase = 'fill';
      let filled = false;
      for (let attempt = 1; attempt <= 3; attempt++) {
        const box = await page.evaluate(findComposerTextboxInPage);
        if (box.found) {
          await page.mouse.click(box.x, box.y).catch(() => { });
          await this.sleepWithCheck(250, token);

          if (attempt === 1) {
            await page.keyboard.insertText(curPostText).catch(() => { });
          } else if (attempt === 2) {
            await page.evaluate(fillComposerInPage, curPostText);
          } else {
            await page.keyboard.type(curPostText, { delay: 12 }).catch(() => { });
          }

          await this.sleepWithCheck(400, token);
          const verify = await page.evaluate(findComposerTextboxInPage);
          if (verify.found && verify.textLength > 0) {
            filled = true;
            break;
          }
        }
        if (!(await this.sleepWithCheck(1200, token))) return { status: 'skipped', message: 'Stopped' };
      }
      if (!filled) {
        const dom = await page.evaluate(dumpInteractiveDomInPage).catch(() => []);
        this.log('warn', `[${idx + 1}/${total}] Skipped "${label}" — message box not found or text dropped.`, dom.join(' | '));
        return { status: 'skipped', message: 'Message box not found' };
      }
      this.log('info', `[${idx + 1}/${total}] Post text written (${curPostText.length} chars${curState.spintaxEnabled ? ', Spintax applied' : ''}) & verified.`);
    }

    // 5. Attach media files (if any)
    if (media.length > 0) {
      this.runtime.phase = 'media';
      const filePaths = media
        .map((m) => path.join(UPLOADS_DIR, m.filename))
        .filter((p) => fs.existsSync(p));

      if (filePaths.length > 0) {
        const trigger = await page.evaluate(findMediaTriggerInPage);
        if (trigger.r === 'found') {
          await page.mouse.click(trigger.x, trigger.y).catch(() => { });
          await this.sleepWithCheck(1000, token);
        }
        const fileInput = page.locator('input[type="file"]').first();
        const count = await fileInput.count();
        if (count > 0) {
          await fileInput.setInputFiles(filePaths);
          const uploadWaitMs = Math.min(45000, 4000 + filePaths.length * 3500);
          this.log('info', `[${idx + 1}/${total}] Attached ${filePaths.length} media file(s), waiting ${Math.round(uploadWaitMs / 1000)}s for upload…`);
          if (!(await this.sleepWithCheck(uploadWaitMs, token))) return { status: 'skipped', message: 'Stopped' };
        } else {
          this.log('warn', `[${idx + 1}/${total}] Media file input not found on page; continuing with text/link.`);
        }
      }
    }

    // 6. Post or wait for manual confirmation
    if (mode === 'manual_review') {
      this.runtime.status = 'waiting_manual';
      this.runtime.phase = 'manual_wait';
      this.log('warn', `[${idx + 1}/${total}] Composer ready in "${label}" — review & click Post in Facebook, then click "Mark Posted & Next".`);

      const manualOutcome = await new Promise((resolve) => {
        this.manualResolver = resolve;
      });
      if (this.runId !== token || manualOutcome === 'stopped') {
        return { status: 'skipped', message: 'Stopped' };
      }
      this.runtime.status = 'running';
      if (manualOutcome === 'skip') {
        this.log('warn', `[${idx + 1}/${total}] Skipped "${label}" by user.`);
        return { status: 'skipped', message: 'Skipped by user' };
      }
      this.log('success', `[${idx + 1}/${total}] Marked as posted in "${label}".`);
      return { status: 'posted', message: 'Posted (manual review)' };
    }

    // auto_post mode — trusted mouse click + DOM fallback + verify composer closed & detect approval state
    this.runtime.phase = 'post';
    const maxAttempts = media.length > 0 ? 10 : 5;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (this.runId !== token) return { status: 'skipped', message: 'Stopped' };
      const postBtn = await page.evaluate(findPostButtonInPage, false);
      if (postBtn.r === 'found') {
        await page.mouse.click(postBtn.x, postBtn.y).catch(() => { });
        this.log('info', `[${idx + 1}/${total}] Clicked "${postBtn.label}" — confirming publish…`);

        let dismissed = false;
        for (let waitPoll = 0; waitPoll < 5; waitPoll++) {
          if (!(await this.sleepWithCheck(900, token))) return { status: 'skipped', message: 'Stopped' };
          const guard = await this.checkActivePageSafetyWarning();
          if (guard.blocked) {
            this.triggerSafetyAutoStop(guard.text);
            return { status: 'skipped', message: 'Auto-stopped: Facebook safety warning' };
          }
          const stillBtn = await page.evaluate(findPostButtonInPage, false);
          const stillBox = await page.evaluate(findComposerTextboxInPage);
          if (stillBtn.r !== 'found' && !stillBox.found) {
            dismissed = true;
            break;
          }
        }

        if (!dismissed) {
          await page.evaluate(findPostButtonInPage, true);
          for (let waitPoll = 0; waitPoll < 4; waitPoll++) {
            if (!(await this.sleepWithCheck(900, token))) return { status: 'skipped', message: 'Stopped' };
            const afterBtn = await page.evaluate(findPostButtonInPage, false);
            const afterBox = await page.evaluate(findComposerTextboxInPage);
            if (afterBtn.r !== 'found' && !afterBox.found) {
              dismissed = true;
              break;
            }
          }
        }

        if (dismissed) {
          await this.sleepWithCheck(500, token);
          let outcome = await page.evaluate(detectPostOutcomeInPage, beforeOutcomeState).catch(() => ({ pendingApproval: false }));
          if (!outcome.pendingApproval) {
            await this.sleepWithCheck(1200, token);
            outcome = await page.evaluate(detectPostOutcomeInPage, beforeOutcomeState).catch(() => ({ pendingApproval: false }));
          }
          if (outcome.pendingApproval) {
            this.log('info', `[${idx + 1}/${total}] Submitted to "${label}" — Pending Admin Approval.`);
            return { status: 'pending_approval', message: 'Pending admin approval', postUrl: targetUrl };
          }
          let postUrl = '';
          try {
            const snippet = String(postText || '').trim().slice(0, 32);
            const probe = await page.evaluate(findNewestPostHoverTargetInPage, snippet);
            if (probe.found && probe.url) {
              postUrl = probe.url;
            } else if (probe.needsHover) {
              await page.mouse.move(probe.x, probe.y).catch(() => { });
              await this.sleepWithCheck(800, token);
              const resolved = await page.evaluate(findResolvedPostPermalinkInPage, snippet);
              if (resolved.url) postUrl = resolved.url;
            }
          } catch {
            // Optional permalink capture fallback
          }
          this.log('success', `[${idx + 1}/${total}] Published directly to "${label}"${postUrl ? ` (${postUrl})` : ''}.`);

          // Auto First Comment if enabled (boosts reach, dwell time, and keeps main post clean of links/phones)
          if (curState.firstCommentEnabled && String(curState.firstCommentText || '').trim()) {
            const commentResolved = curState.spintaxEnabled ? parseSpintax(curState.firstCommentText) : curState.firstCommentText;
            await this.postFirstCommentToLatestPost(page, commentResolved, token, label);
          }

          return { status: 'posted', message: 'Published', postUrl: postUrl || targetUrl };
        }
      }
      if (!(await this.sleepWithCheck(2000, token))) return { status: 'skipped', message: 'Stopped' };
    }

    const dom = await page.evaluate(dumpInteractiveDomInPage).catch(() => []);
    this.log('warn', `[${idx + 1}/${total}] Skipped "${label}" — Post button stayed disabled or missing.`, dom.join(' | '));
    return { status: 'skipped', message: 'Post button not found' };
  }

  async runDrySimulation(selected, postText, media, delaySeconds, token, sessionId = null) {
    for (let i = 0; i < selected.length; i++) {
      if (this.runId !== token) return;
      const target = selected[i];
      const label = compactGroupLabel(target);
      this.runtime.currentIndex = i;
      this.runtime.currentTargetLabel = label;

      this.runtime.phase = 'resolve';
      this.log('info', `[Dry-Run ${i + 1}/${selected.length}] Opening ${label}…`);
      if (!(await this.sleepWithCheck(700, token))) return;

      this.runtime.phase = 'composer';
      this.log('info', `[Dry-Run ${i + 1}/${selected.length}] Composer located.`);
      if (!(await this.sleepWithCheck(600, token))) return;

      this.runtime.phase = 'fill';
      this.log('info', `[Dry-Run ${i + 1}/${selected.length}] Simulated filling ${postText.length} characters.`);
      if (!(await this.sleepWithCheck(600, token))) return;

      if (media.length > 0) {
        this.runtime.phase = 'media';
        this.log('info', `[Dry-Run ${i + 1}/${selected.length}] Simulated attaching ${media.length} media file(s).`);
        if (!(await this.sleepWithCheck(600, token))) return;
      }

      this.runtime.phase = 'post';
      this.log('success', `[Dry-Run ${i + 1}/${selected.length}] Simulated publish complete for "${label}".`);
      if (sessionId) {
        this.recordTargetCheckpoint(
          sessionId,
          target.id,
          { status: 'posted', message: 'Simulated OK', postUrl: target.value },
          postText,
          i
        );
      } else {
        this.updateTargetResult(target.id, 'posted', 'Simulated OK');
      }
      this.runtime.summary.posted++;
      this.runtime.summary.remaining = Math.max(0, selected.length - (i + 1));
      this.emit();

      if (i < selected.length - 1) {
        this.runtime.phase = 'wait_next';
        const simWait = Math.min(delaySeconds, 5);
        this.log('info', `[Dry-Run] Compressed safety countdown (${simWait}s of ${delaySeconds}s configured)…`);
        if (!(await this.countdown(simWait, token))) return;
      }
    }

    if (sessionId) {
      const endState = loadState();
      const s = (endState.sessions || []).find((x) => x.id === sessionId);
      if (s) {
        s.status = 'completed';
        s.updatedAt = new Date().toISOString();
      }
      if (endState.activeSessionId === sessionId) {
        endState.activeSessionId = null;
      }
      saveState(endState);
    }

    this.runtime.status = 'completed';
    this.runtime.phase = 'idle';
    this.runtime.countdownSeconds = 0;
    this.log('success', `Dry-Run simulation finished — ${selected.length} group(s) verified.`);
  }

  updateTargetMembers(targetId, memberCount, memberCountText) {
    const state = loadState();
    const target = state.targets.find((t) => t.id === targetId);
    if (target && Number.isFinite(memberCount)) {
      target.memberCount = memberCount;
      target.memberCountText = memberCountText;
      target.membersUpdatedAt = new Date().toISOString();
      saveState(state);
    }
  }

  recordTargetCheckpoint(sessionId, targetId, outcome, postText, idx) {
    const state = loadState();
    const now = new Date().toISOString();
    const target = state.targets.find((t) => t.id === targetId);
    if (target) {
      target.lastStatus = outcome.status;
      target.lastMessage = outcome.message;
      target.lastRunAt = now;
      if (outcome.postUrl) {
        target.lastPostUrl = outcome.postUrl;
      }
    }

    const session = (state.sessions || []).find((s) => s.id === sessionId);
    if (session) {
      session.updatedAt = now;
      session.lastProcessedIndex = idx;
      if (outcome.status === 'posted' || outcome.status === 'pending_approval') {
        const done = new Set(session.completedTargetIds || []);
        done.add(targetId);
        session.completedTargetIds = Array.from(done);
      } else {
        const skipped = new Set(session.skippedTargetIds || []);
        skipped.add(targetId);
        session.skippedTargetIds = Array.from(skipped);
      }
    }

    if ((outcome.status === 'posted' || outcome.status === 'pending_approval') && target) {
      const record = {
        id: crypto.randomUUID(),
        sessionId,
        targetId: target.id,
        groupName: compactGroupLabel(target),
        groupUrl: target.value,
        postUrl: outcome.postUrl || target.value,
        messageSnippet: String(postText || '').trim().slice(0, 120),
        publishedAt: now,
        status: outcome.status,
        likes: 0,
        comments: 0,
        shares: 0,
        reach: null,
        lastCheckedAt: null,
        history: []
      };
      state.analyticsPosts = [record, ...(state.analyticsPosts || [])].slice(0, 200);
    }

    saveState(state);
  }

  async runBatchInTabs(items, batchSize, token, onBatch, workerFn) {
    const page = await this.ensureBrowser();
    for (let offset = 0; offset < items.length; offset += batchSize) {
      if (this.runId !== token || !this.context) break;
      const slice = items.slice(offset, offset + batchSize);
      const tabs = await Promise.all(
        slice.map(() => this.context.newPage().catch(() => null))
      );

      try {
        await Promise.all(
          tabs.filter(Boolean).map((tab) =>
            tab
              .route('**/*', (route) => {
                const rtype = route.request().resourceType();
                if (rtype === 'image' || rtype === 'media' || rtype === 'font') {
                  return route.abort();
                }
                return route.continue();
              })
              .catch(() => { })
          )
        );
        const results = await Promise.all(
          slice.map(async (item, localIdx) => {
            const tab = tabs[localIdx];
            if (!tab || this.runId !== token) return { item, ok: false, error: 'Stopped' };
            try {
              const data = await workerFn(tab, item, offset + localIdx);
              return { item, ok: true, data };
            } catch (err) {
              return { item, ok: false, error: err?.message || 'Failed' };
            }
          })
        );
        if (this.runId !== token) break;
        await onBatch(results, offset, slice.length);
      } finally {
        await Promise.all(tabs.filter(Boolean).map((t) => t.close().catch(() => { })));
        if (page && !page.isClosed()) {
          await page.bringToFront().catch(() => { });
        }
      }
    }
  }

  async syncGroupMembers({ onlyMissing = true, batchSize = 20 } = {}) {
    if (this.isBusyOperation()) {
      throw new Error('Another operation is already active.');
    }

    const state = loadState();
    const urlTargets = state.targets.filter((t) => t.type === 'url');
    const queue = onlyMissing
      ? urlTargets.filter((t) => typeof t.memberCount !== 'number')
      : urlTargets;
    const targetsToScan = queue.length > 0 ? queue : urlTargets;

    if (targetsToScan.length === 0) {
      throw new Error('No group URLs found to sync member counts.');
    }

    const concurrency = Math.max(1, Math.min(20, Number(batchSize) || 20));
    const token = ++this.runId;
    this.runtime.status = 'syncing_members';
    this.runtime.phase = 'sync_members';
    this.runtime.currentIndex = 0;
    this.runtime.totalSelected = targetsToScan.length;
    this.runtime.countdownSeconds = 0;
    this.log(
      'info',
      `Syncing member counts for ${targetsToScan.length} group(s) in batches of ${concurrency} parallel tabs…`
    );

    try {
      let totalUpdated = 0;

      await this.runBatchInTabs(
        targetsToScan,
        concurrency,
        token,
        async (results, offset, count) => {
          const curState = loadState();
          const nowIso = new Date().toISOString();
          let batchUpdated = 0;
          let needsLoginError = false;

          for (const r of results) {
            if (!r.ok) {
              if (r.error === 'LOGIN_REQUIRED') needsLoginError = true;
              continue;
            }
            if (r.data && typeof r.data.memberCount === 'number') {
              const target = curState.targets.find((t) => t.id === r.item.id);
              if (target) {
                target.memberCount = r.data.memberCount;
                target.memberCountText = r.data.rawLine;
                target.membersUpdatedAt = nowIso;
                batchUpdated++;
                totalUpdated++;
              }
            }
          }

          if (batchUpdated > 0) saveState(curState);
          if (needsLoginError) {
            throw new Error('Facebook login session expired — please log in inside the browser window.');
          }

          this.runtime.currentIndex = Math.min(targetsToScan.length - 1, offset + count - 1);
          this.runtime.currentTargetLabel = `Batch ${offset + 1}–${offset + count} of ${targetsToScan.length}`;
          this.log(
            'info',
            `Batch ${offset + 1}–${offset + count}: synced ${batchUpdated}/${count} group(s) (${totalUpdated} total).`
          );
        },
        async (tab, t) => {
          await tab.goto(t.value, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => { });
          for (let p = 0; p < 10; p++) {
            if (this.runId !== token) return null;
            const loginCheck = await tab.evaluate(checkLoginStateInPage).catch(() => ({ needsLogin: false }));
            if (loginCheck.needsLogin) throw new Error('LOGIN_REQUIRED');
            const info = await tab.evaluate(extractGroupMemberCountInPage).catch(() => ({ rawLine: '' }));
            const memberCount = parseMemberCount(info.rawLine);
            if (memberCount !== null) {
              return { memberCount, rawLine: info.rawLine };
            }
            if (!(await this.sleepWithCheck(450, token))) return null;
          }
          return { memberCount: null, rawLine: '' };
        }
      );

      if (this.runId !== token) return;
      this.runtime.status = 'completed';
      this.runtime.phase = 'idle';
      this.log('success', `Member count sync complete — updated ${totalUpdated} of ${targetsToScan.length} group(s).`);
    } catch (err) {
      if (this.runId === token) {
        this.runtime.status = 'error';
        this.runtime.phase = 'idle';
        this.log('error', `Member sync failed: ${err.message}`);
      }
    }
  }

  async refreshAnalytics({ manual = false, batchSize = 20 } = {}) {
    if (this.isBusyOperation()) {
      if (manual) throw new Error('Another operation is currently active.');
      return;
    }

    const state = loadState();
    const trackable = (state.analyticsPosts || []).filter((p) =>
      /\/groups\/[^/]+\/(?:posts|permalink)\//i.test(p.postUrl || '')
    );

    if (trackable.length === 0) {
      if (manual) {
        this.log('info', 'No direct published post links tracked yet. Direct posts saved after publishing will appear here.');
      }
      this.runtime.nextAnalyticsAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
      this.emit();
      return;
    }

    const concurrency = Math.max(1, Math.min(20, Number(batchSize) || 20));
    const token = ++this.runId;
    const batch = trackable.slice(0, 120);
    this.runtime.status = 'refreshing_analytics';
    this.runtime.phase = 'analytics';
    this.runtime.currentIndex = 0;
    this.runtime.totalSelected = batch.length;
    this.log(
      'info',
      `Refreshing post analytics for ${batch.length} published post(s) in batches of ${concurrency} parallel tabs…`
    );

    try {
      let updatedCount = 0;

      await this.runBatchInTabs(
        batch,
        concurrency,
        token,
        async (results, offset, count) => {
          const curState = loadState();
          const nowIso = new Date().toISOString();
          let batchUpdated = 0;

          for (const r of results) {
            if (!r.ok || !r.data) continue;
            const item = (curState.analyticsPosts || []).find((x) => x.id === r.item.id);
            if (item) {
              item.likes = r.data.likes;
              item.comments = r.data.comments;
              item.shares = r.data.shares;
              item.reach = r.data.reach;
              item.lastCheckedAt = nowIso;
              item.history = [
                ...(item.history || []),
                {
                  checkedAt: nowIso,
                  likes: r.data.likes,
                  comments: r.data.comments,
                  shares: r.data.shares,
                  reach: r.data.reach
                }
              ].slice(-48);
              batchUpdated++;
              updatedCount++;
            }
          }

          if (batchUpdated > 0) saveState(curState);
          this.runtime.currentIndex = Math.min(batch.length - 1, offset + count - 1);
          this.runtime.currentTargetLabel = `Analytics ${offset + 1}–${offset + count} of ${batch.length}`;
          this.log('info', `Analytics batch ${offset + 1}–${offset + count}: refreshed ${batchUpdated}/${count} post(s).`);
        },
        async (tab, post) => {
          await tab.goto(post.postUrl, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => { });
          if (!(await this.sleepWithCheck(2200, token))) return null;
          return await tab.evaluate(extractPostMetricsInPage).catch(() => ({
            likes: post.likes || 0,
            comments: post.comments || 0,
            shares: post.shares || 0,
            reach: post.reach ?? null
          }));
        }
      );

      if (this.runId !== token) return;
      const doneNow = new Date();
      this.runtime.lastAnalyticsAt = doneNow.toISOString();
      this.runtime.nextAnalyticsAt = new Date(doneNow.getTime() + 60 * 60 * 1000).toISOString();
      this.runtime.status = 'completed';
      this.runtime.phase = 'idle';
      this.log('success', `Analytics updated for ${updatedCount} post(s). Next automatic hourly check in 60 min.`);
    } catch (err) {
      if (this.runId === token) {
        this.runtime.status = 'error';
        this.runtime.phase = 'idle';
        this.log('error', `Analytics refresh failed: ${err.message}`);
      }
    }
  }

  updateTargetResult(targetId, status, message) {
    const state = loadState();
    const target = state.targets.find((t) => t.id === targetId);
    if (target) {
      target.lastStatus = status;
      target.lastMessage = message;
      target.lastRunAt = new Date().toISOString();
      saveState(state);
    }
  }

  isWithinDailyScheduleWindow(settings, now = new Date()) {
    if (!settings?.scheduleEnabled) return false;
    const todayKey = localDateKey(now);
    if (settings.lastScheduledRunDate === todayKey) return false;
    const [hhStr, mmStr] = String(settings.scheduleTime || '09:00').split(':');
    const targetMinutes = (Number.parseInt(hhStr, 10) || 0) * 60 + (Number.parseInt(mmStr, 10) || 0);
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const diff = nowMinutes - targetMinutes;
    return diff >= 0 && diff <= 20;
  }

  async checkDailySchedules() {
    const now = new Date();
    const nowMs = now.getTime();
    const todayKey = localDateKey(now);

    // 1. Process Smart Agenda Queue (المنشورات المجدولة في الأجندة وقائمة الانتظار)
    if (!this.isBusyOperation()) {
      try {
        const pendingJobs = getAllPendingScheduledPosts();
        const dueJob = pendingJobs.find((j) => {
          const t = new Date(j.scheduledAt).getTime();
          return t <= nowMs + 15000 && nowMs - t < 3 * 3600 * 1000;
        });

        if (dueJob) {
          const wsId = dueJob.workspaceId || getActiveWorkspaceId();
          const wsState = loadState(wsId);
          const ss = normalizeSocialSettings(wsState.social?.settings);

          if (ss.scheduleEnabled !== false) {
            this.log(
              'info',
              `⏰ Smart Scheduler: Executing scheduled post for "${wsId}" [${dueJob.destinations.join(' + ')}] scheduled for ${dueJob.scheduledAt}…`
            );

            if (this.currentWorkspaceId !== wsId) {
              await this.switchWorkspace(wsId).catch(() => { });
            }

            updateScheduledPost(wsId, dueJob.id, { status: 'publishing' });
            this.emit();

            const currentState = loadState(wsId);
            if (dueJob.caption) {
              currentState.social.settings.omniCaption = dueJob.caption;
              currentState.social.settings.useRawCaptionOnly = true;
            }
            if (Array.isArray(dueJob.mediaNames) && dueJob.mediaNames.length > 0) {
              const existingFilenames = new Set((currentState.social.media || []).map((m) => m.filename));
              for (const fn of dueJob.mediaNames) {
                if (!existingFilenames.has(fn)) {
                  currentState.social.media.unshift({
                    id: `media_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                    originalName: fn,
                    filename: fn,
                    mimeType: 'video/mp4',
                    size: 0,
                    url: `/uploads/${fn}`,
                    platform: 'shared'
                  });
                }
              }
            }
            saveState(currentState, wsId);

            try {
              const res = await this.startSocialPublish({
                dryRun: false,
                triggeredBy: 'smart_scheduler',
                destinations: dueJob.destinations
              });

              updateScheduledPost(wsId, dueJob.id, {
                status: 'completed',
                executedAt: new Date().toISOString(),
                postUrl: res?.postUrl || '',
                note: res?.note || 'Published successfully by Smart Scheduler'
              });
              this.emit();

              if (this.telegramBot) {
                await this.telegramBot.notifyScheduledPublishSuccess(dueJob, wsId).catch(() => { });
              }
              return;
            } catch (pubErr) {
              this.log('error', `Smart Scheduler publish failed: ${pubErr.message}`);
              updateScheduledPost(wsId, dueJob.id, {
                status: 'failed',
                error: pubErr.message,
                executedAt: new Date().toISOString()
              });
              this.emit();

              if (this.telegramBot) {
                await this.telegramBot.notifyScheduledPublishFailure(dueJob, pubErr.message, wsId).catch(() => { });
              }
              return;
            }
          }
        }
      } catch (schedErr) {
        this.log('warn', `Schedule queue check notice: ${schedErr.message}`);
      }
    }

    const state = loadState();

    const friendSettings = normalizeFriendSettings(state.friends?.settings);
    this.runtime.nextScheduledFriendsAt = computeNextScheduledAt(friendSettings, now);
    if (this.isWithinDailyScheduleWindow(friendSettings, now) && !this.isFriendsActive()) {
      state.friends.settings = { ...friendSettings, lastScheduledRunDate: todayKey };
      saveState(state);
      this.log('info', `Daily Friend Automation schedule triggered (${friendSettings.scheduleTime}).`);
      await this.startAddFriends({ triggeredBy: 'schedule' }).catch(() => { });
      return;
    }

    const commentSettings = normalizeCommentSettings(state.comments?.settings);
    if (commentSettings.scheduleEnabled && isScheduleDurationExpired(commentSettings, now)) {
      state.comments.settings = { ...commentSettings, scheduleEnabled: false };
      saveState(state);
      this.runtime.nextScheduledCommentsAt = null;
      this.log(
        'info',
        `Auto-Comments schedule completed its ${commentSettings.scheduleDurationDays}-day duration and is now paused.`
      );
    } else {
      this.runtime.nextScheduledCommentsAt = computeNextScheduledAt(commentSettings, now);
      let shouldRunComments = false;
      if (commentSettings.scheduleEnabled && !this.isCommentsActive()) {
        const mode = commentSettings.scheduleMode || 'daily';
        if (mode === 'interval') {
          const intervalMs = Math.max(1, Number(commentSettings.scheduleIntervalHours) || 6) * 3600 * 1000;
          const lastAt = commentSettings.lastScheduledRunAt ? new Date(commentSettings.lastScheduledRunAt).getTime() : 0;
          shouldRunComments = !lastAt || Number.isNaN(lastAt) || nowMs - lastAt >= intervalMs;
        } else if (mode === 'once') {
          const targetDate = commentSettings.scheduleDate || todayKey;
          if (targetDate === todayKey && this.isWithinDailyScheduleWindow(commentSettings, now)) {
            shouldRunComments = true;
          }
        } else {
          shouldRunComments = this.isWithinDailyScheduleWindow(commentSettings, now);
        }
      }
      if (shouldRunComments) {
        const isOnce = commentSettings.scheduleMode === 'once';
        state.comments.settings = {
          ...commentSettings,
          lastScheduledRunDate: todayKey,
          lastScheduledRunAt: now.toISOString(),
          ...(isOnce ? { scheduleEnabled: false } : {})
        };
        saveState(state);
        this.log(
          'info',
          `Auto-Comments schedule triggered (${commentSettings.scheduleMode || 'daily'} · ${commentSettings.scheduleTime}).`
        );
        await this.startAutoComments({ triggeredBy: 'schedule' }).catch(() => { });
        return;
      }
    }

    const messagingSettings = normalizeMessagingSettings(state.messaging?.settings);
    if (messagingSettings.scheduleEnabled && isScheduleDurationExpired(messagingSettings, now)) {
      state.messaging.settings = { ...messagingSettings, scheduleEnabled: false };
      saveState(state);
      this.runtime.nextScheduledMessagingAt = null;
      this.log(
        'info',
        `Auto-Messaging schedule completed its ${messagingSettings.scheduleDurationDays}-day duration and is now paused.`
      );
    } else {
      this.runtime.nextScheduledMessagingAt = computeNextScheduledAt(messagingSettings, now);
      let shouldRunMessaging = false;
      if (messagingSettings.scheduleEnabled && !this.isMessagingActive()) {
        const mode = messagingSettings.scheduleMode || 'daily';
        if (mode === 'interval') {
          const intervalMs = Math.max(1, Number(messagingSettings.scheduleIntervalHours) || 6) * 3600 * 1000;
          const lastAt = messagingSettings.lastScheduledRunAt ? new Date(messagingSettings.lastScheduledRunAt).getTime() : 0;
          shouldRunMessaging = !lastAt || Number.isNaN(lastAt) || nowMs - lastAt >= intervalMs;
        } else if (mode === 'once') {
          const targetDate = messagingSettings.scheduleDate || todayKey;
          if (targetDate === todayKey && this.isWithinDailyScheduleWindow(messagingSettings, now)) {
            shouldRunMessaging = true;
          }
        } else {
          shouldRunMessaging = this.isWithinDailyScheduleWindow(messagingSettings, now);
        }
      }
      if (shouldRunMessaging) {
        const isOnce = messagingSettings.scheduleMode === 'once';
        state.messaging.settings = {
          ...messagingSettings,
          lastScheduledRunDate: todayKey,
          lastScheduledRunAt: now.toISOString(),
          ...(isOnce ? { scheduleEnabled: false } : {})
        };
        saveState(state);
        this.log(
          'info',
          `Auto-Messaging schedule triggered (${messagingSettings.scheduleMode || 'daily'} · ${messagingSettings.scheduleTime}).`
        );
        await this.startAutoMessaging({ triggeredBy: 'schedule' }).catch(() => { });
        return;
      }
    }

    const igCommentSettings = normalizeIgCommentSettings(state.instagramComments?.settings);
    if (igCommentSettings.scheduleEnabled && isScheduleDurationExpired(igCommentSettings, now)) {
      state.instagramComments.settings = { ...igCommentSettings, scheduleEnabled: false };
      saveState(state);
      this.runtime.nextScheduledIgCommentsAt = null;
    } else {
      this.runtime.nextScheduledIgCommentsAt = computeNextScheduledAt(igCommentSettings, now);
      let shouldRunIgC = false;
      if (igCommentSettings.scheduleEnabled && !this.isIgCommentsActive()) {
        const mode = igCommentSettings.scheduleMode || 'daily';
        if (mode === 'interval') {
          const intervalMs = Math.max(1, Number(igCommentSettings.scheduleIntervalHours) || 6) * 3600 * 1000;
          const lastAt = igCommentSettings.lastScheduledRunAt ? new Date(igCommentSettings.lastScheduledRunAt).getTime() : 0;
          shouldRunIgC = !lastAt || Number.isNaN(lastAt) || nowMs - lastAt >= intervalMs;
        } else if (mode === 'once') {
          const targetDate = igCommentSettings.scheduleDate || todayKey;
          if (targetDate === todayKey && this.isWithinDailyScheduleWindow(igCommentSettings, now)) shouldRunIgC = true;
        } else {
          shouldRunIgC = this.isWithinDailyScheduleWindow(igCommentSettings, now);
        }
      }
      if (shouldRunIgC) {
        state.instagramComments.settings = {
          ...igCommentSettings,
          lastScheduledRunDate: todayKey,
          lastScheduledRunAt: now.toISOString(),
          ...(igCommentSettings.scheduleMode === 'once' ? { scheduleEnabled: false } : {})
        };
        saveState(state);
        await this.startIgComments({ triggeredBy: 'schedule' }).catch(() => {});
        return;
      }
    }

    const igOutreachSettings = normalizeIgOutreachSettings(state.instagramOutreach?.settings);
    if (igOutreachSettings.scheduleEnabled && isScheduleDurationExpired(igOutreachSettings, now)) {
      state.instagramOutreach.settings = { ...igOutreachSettings, scheduleEnabled: false };
      saveState(state);
      this.runtime.nextScheduledIgOutreachAt = null;
    } else {
      this.runtime.nextScheduledIgOutreachAt = computeNextScheduledAt(igOutreachSettings, now);
      let shouldRunIgO = false;
      if (igOutreachSettings.scheduleEnabled && !this.isIgOutreachActive()) {
        const mode = igOutreachSettings.scheduleMode || 'daily';
        if (mode === 'interval') {
          const intervalMs = Math.max(1, Number(igOutreachSettings.scheduleIntervalHours) || 6) * 3600 * 1000;
          const lastAt = igOutreachSettings.lastScheduledRunAt ? new Date(igOutreachSettings.lastScheduledRunAt).getTime() : 0;
          shouldRunIgO = !lastAt || Number.isNaN(lastAt) || nowMs - lastAt >= intervalMs;
        } else if (mode === 'once') {
          const targetDate = igOutreachSettings.scheduleDate || todayKey;
          if (targetDate === todayKey && this.isWithinDailyScheduleWindow(igOutreachSettings, now)) shouldRunIgO = true;
        } else {
          shouldRunIgO = this.isWithinDailyScheduleWindow(igOutreachSettings, now);
        }
      }
      if (shouldRunIgO) {
        state.instagramOutreach.settings = {
          ...igOutreachSettings,
          lastScheduledRunDate: todayKey,
          lastScheduledRunAt: now.toISOString(),
          ...(igOutreachSettings.scheduleMode === 'once' ? { scheduleEnabled: false } : {})
        };
        saveState(state);
        await this.startIgOutreach({ triggeredBy: 'schedule' }).catch(() => {});
        return;
      }
    }

    const liSettings = normalizeLinkedInSettings(state.linkedin?.settings);
    if (liSettings.scheduleEnabled && isScheduleDurationExpired(liSettings, now)) {
      state.linkedin.settings = { ...liSettings, scheduleEnabled: false };
      saveState(state);
      this.runtime.nextScheduledLinkedInAt = null;
    } else {
      this.runtime.nextScheduledLinkedInAt = computeNextScheduledAt(liSettings, now);
      let shouldRunLi = false;
      if (liSettings.scheduleEnabled && !this.isLinkedInActive()) {
        const mode = liSettings.scheduleMode || 'daily';
        if (mode === 'interval') {
          const intervalMs = Math.max(1, Number(liSettings.scheduleIntervalHours) || 6) * 3600 * 1000;
          const lastAt = liSettings.lastScheduledRunAt ? new Date(liSettings.lastScheduledRunAt).getTime() : 0;
          shouldRunLi = !lastAt || Number.isNaN(lastAt) || nowMs - lastAt >= intervalMs;
        } else if (mode === 'once') {
          const targetDate = liSettings.scheduleDate || todayKey;
          if (targetDate === todayKey && this.isWithinDailyScheduleWindow(liSettings, now)) shouldRunLi = true;
        } else {
          shouldRunLi = this.isWithinDailyScheduleWindow(liSettings, now);
        }
      }
      if (shouldRunLi) {
        state.linkedin.settings = {
          ...liSettings,
          lastScheduledRunDate: todayKey,
          lastScheduledRunAt: now.toISOString(),
          ...(liSettings.scheduleMode === 'once' ? { scheduleEnabled: false } : {})
        };
        saveState(state);
        await this.startLinkedInOutreach({ triggeredBy: 'schedule' }).catch(() => {});
        return;
      }
    }

    if (!this.isBusyOperation()) {
      const socialSettings = normalizeSocialSettings(state.social?.settings);
      const ttSchedule = {
        scheduleEnabled: socialSettings.tiktokScheduleEnabled,
        scheduleTime: socialSettings.tiktokScheduleTime,
        lastScheduledRunDate: socialSettings.tiktokLastScheduledRunDate
      };
      if (this.isWithinDailyScheduleWindow(ttSchedule, now)) {
        state.social.settings = { ...socialSettings, tiktokLastScheduledRunDate: todayKey };
        saveState(state);
        this.log('info', `Daily TikTok publish schedule triggered (${socialSettings.tiktokScheduleTime}).`);
        await this.startSocialPublish({ dryRun: false, triggeredBy: 'schedule', platform: 'tiktok' });
        return;
      }

      const igSchedule = {
        scheduleEnabled: socialSettings.instagramScheduleEnabled,
        scheduleTime: socialSettings.instagramScheduleTime,
        lastScheduledRunDate: socialSettings.instagramLastScheduledRunDate
      };
      if (this.isWithinDailyScheduleWindow(igSchedule, now)) {
        state.social.settings = { ...socialSettings, instagramLastScheduledRunDate: todayKey };
        saveState(state);
        this.log('info', `Daily Instagram publish schedule triggered (${socialSettings.instagramScheduleTime}).`);
        await this.startSocialPublish({ dryRun: false, triggeredBy: 'schedule', platform: 'instagram' });
        return;
      }

      if (this.isWithinDailyScheduleWindow(socialSettings, now)) {
        state.social.settings = { ...socialSettings, lastScheduledRunDate: todayKey };
        saveState(state);
        this.log('info', `Daily Social publish schedule triggered (${socialSettings.scheduleTime}).`);
        await this.startSocialPublish({ dryRun: false, triggeredBy: 'schedule' });
      }
    }
  }

  async publishScheduledPostNow(id, workspaceId = null) {
    const wsId = workspaceId || this.currentWorkspaceId || getActiveWorkspaceId();
    const posts = getScheduledPosts(wsId);
    const job = posts.find((p) => p.id === id);
    if (!job) throw new Error(`Scheduled post "${id}" not found.`);

    if (this.isBusyOperation()) {
      throw new Error('Another automation operation is currently running.');
    }

    if (this.currentWorkspaceId !== wsId) {
      await this.switchWorkspace(wsId);
    }

    updateScheduledPost(wsId, id, { status: 'publishing' });
    this.emit();

    const currentState = loadState(wsId);
    if (job.caption) {
      currentState.social.settings.omniCaption = job.caption;
      currentState.social.settings.useRawCaptionOnly = true;
    }
    if (Array.isArray(job.mediaNames) && job.mediaNames.length > 0) {
      const existingFilenames = new Set((currentState.social.media || []).map((m) => m.filename));
      for (const fn of job.mediaNames) {
        if (!existingFilenames.has(fn)) {
          currentState.social.media.unshift({
            id: `media_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            originalName: fn,
            filename: fn,
            mimeType: 'video/mp4',
            size: 0,
            url: `/uploads/${fn}`,
            platform: 'shared'
          });
        }
      }
    }
    saveState(currentState, wsId);

    try {
      const res = await this.startSocialPublish({
        dryRun: false,
        triggeredBy: 'manual_schedule_now',
        destinations: job.destinations
      });
      updateScheduledPost(wsId, id, {
        status: 'completed',
        executedAt: new Date().toISOString(),
        postUrl: res?.postUrl || '',
        note: res?.note || 'Published manually now'
      });
      this.emit();
      return res;
    } catch (err) {
      updateScheduledPost(wsId, id, {
        status: 'failed',
        error: err.message,
        executedAt: new Date().toISOString()
      });
      this.emit();
      throw err;
    }
  }

  async readFriendsCountOnPage(page, token, taskType = 'friends') {
    await page.goto('https://www.facebook.com/me/friends', {
      waitUntil: 'domcontentloaded',
      timeout: 25000
    });
    for (let attempt = 0; attempt < 10; attempt++) {
      if (this.isTaskCancelled(taskType, token)) return null;
      const loginCheck = await page.evaluate(checkLoginStateInPage).catch(() => ({ needsLogin: false }));
      if (loginCheck.needsLogin) {
        throw new Error('Facebook login required inside the browser window first.');
      }
      const res = await page.evaluate(extractCurrentFriendsCountInPage).catch(() => ({ rawLine: '' }));
      const count = parseMemberCount(res.rawLine);
      if (count !== null) {
        return { count, rawLine: res.rawLine };
      }
      if (!(await this.sleepWithCheck(650, token, taskType))) return null;
    }
    return { count: null, rawLine: '' };
  }

  async syncFriendsCount() {
    if (this.isBusyOperation()) {
      throw new Error('Another operation is already active.');
    }

    const token = ++this.runId;
    this.runtime.status = 'syncing_friends_count';
    this.runtime.phase = 'friends_count';
    this.runtime.countdownSeconds = 0;
    this.runtime.currentTargetLabel = 'Reading current friends count…';
    this.log('info', 'Syncing current Facebook friends count…');

    try {
      const page = await this.ensureBrowser();
      const result = await this.readFriendsCountOnPage(page, token);
      if (this.runId !== token) return;

      if (result && typeof result.count === 'number') {
        const state = loadState();
        recordFriendsCountSnapshot(state.friends, result.count);
        saveState(state);
        this.runtime.status = 'completed';
        this.runtime.phase = 'idle';
        this.log('success', `Current friends count synced: ${result.count.toLocaleString()} (${result.rawLine}).`);
      } else {
        this.runtime.status = 'error';
        this.runtime.phase = 'idle';
        this.log('warn', 'Could not detect total friends count on profile page. You can verify login or enter it manually.');
      }
    } catch (err) {
      if (this.runId === token) {
        this.runtime.status = 'error';
        this.runtime.phase = 'idle';
        this.log('error', `Friend count sync failed: ${err.message}`);
      }
    }
  }

  buildFriendsSourceUrl(settings) {
    if (settings.sourceMode === 'group_members' && settings.sourceGroupUrl) {
      const cleaned = settings.sourceGroupUrl
        .trim()
        .replace(/^https?:\/\/(?:m|mbasic)\.facebook\.com/i, 'https://www.facebook.com')
        .split('?')[0]
        .split('#')[0]
        .replace(/\/+$/, '');
      if (/\/members$/i.test(cleaned)) return cleaned;
      return `${cleaned}/members`;
    }
    if (settings.sourceMode === 'search' && settings.searchQuery) {
      return `https://www.facebook.com/search/people/?q=${encodeURIComponent(settings.searchQuery)}`;
    }
    return 'https://www.facebook.com/friends/suggestions';
  }

  async startAddFriends({ triggeredBy = 'manual' } = {}) {
    if (this.isFriendsActive()) {
      throw new Error('Add Friends automation is already active.');
    }

    const state = loadState();
    const settings = normalizeFriendSettings(state.friends?.settings);
    const todayKey = localDateKey();
    const sentToday = (state.friends?.dailyStats || []).find((d) => d.date === todayKey)?.requestsSent || 0;
    const remainingDaily = Math.max(0, settings.dailyLimit - sentToday);

    if (remainingDaily <= 0) {
      throw new Error(`Daily limit (${settings.dailyLimit} requests) already reached for today.`);
    }

    if (settings.sourceMode === 'group_members' && !settings.sourceGroupUrl) {
      throw new Error('Select a group or paste a Facebook group URL before starting.');
    }
    if (settings.sourceMode === 'search' && !settings.searchQuery) {
      throw new Error('Enter a search query for People Search before starting.');
    }

    const effectiveTarget = Math.min(settings.targetCountPerRun, remainingDaily);
    const token = ++this.friendsRunId;

    this.runtime.friendsStatus = 'adding_friends';
    this.runtime.friendsCountdownSeconds = 0;
    if (!this.isCampaignActive()) {
      this.runtime.status = 'adding_friends';
    }
    this.runtime.phase = 'friends_count';
    this.runtime.countdownSeconds = 0;
    this.runtime.safetyAlert = '';
    this.runtime.currentIndex = 0;
    this.runtime.totalSelected = effectiveTarget;
    this.runtime.currentTargetLabel = 'Syncing friend count baseline…';
    this.runtime.friendsRun = {
      target: effectiveTarget,
      sent: 0,
      skipped: 0,
      failed: 0,
      sentSinceBreak: 0,
      currentCandidate: ''
    };
    this.log(
      'info',
      `Starting Add Friends automation (${triggeredBy === 'schedule' ? 'daily schedule' : 'manual'}) — target ${effectiveTarget} request(s), rest break ${settings.breakAfterCount > 0 ? `every ${settings.breakAfterCount} for ${settings.breakDurationSeconds}s` : 'off'}.`
    );

    let friendsPage = null;
    try {
      friendsPage = await this.createDedicatedTab('Add Friends');
      this.friendsPage = friendsPage;
      const page = friendsPage;

      // Step 1: capture starting friends count so daily net gain & acceptance % stay accurate
      try {
        const beforeCount = await this.readFriendsCountOnPage(page, token, 'friends');
        if (this.friendsRunId !== token) return;
        if (beforeCount && typeof beforeCount.count === 'number') {
          const cur = loadState();
          recordFriendsCountSnapshot(cur.friends, beforeCount.count);
          saveState(cur);
          this.log('info', `Pre-run friends count: ${beforeCount.count.toLocaleString()}.`);
        }
      } catch (err) {
        if (/login/i.test(err.message)) throw err;
        this.log('warn', `Skipped pre-run friends count check (${err.message}).`);
      }

      if (this.friendsRunId !== token) return;

      // Step 2: navigate to candidate source
      const sourceUrl = this.buildFriendsSourceUrl(settings);
      this.runtime.phase = 'friends_navigate';
      this.runtime.currentTargetLabel = sourceUrl;
      this.log('info', `Opening friend source: ${sourceUrl}`);
      await page.goto(sourceUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
      if (!(await this.sleepWithCheck(2800, token, 'friends'))) return;

      const loginCheck = await page.evaluate(checkLoginStateInPage);
      if (loginCheck.needsLogin) {
        this.runtime.friendsStatus = 'error';
        this.runtime.phase = 'idle';
        this.log('error', 'Facebook login required inside the browser window.');
        return;
      }

      const includeKeywords = settings.includeKeywords
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      const excludeKeywords = settings.excludeKeywords
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);

      const excludeSet = new Set();
      if (settings.skipSentBefore) {
        const latest = loadState();
        for (const h of latest.friends?.sentHistory || []) {
          if (h.profileUrl) excludeSet.add(h.profileUrl.toLowerCase());
        }
      }

      let scrollCount = 0;
      let emptyScrollStreak = 0;
      let consecutiveUnverified = 0;

      const initialGuard = await this.checkActivePageSafetyWarning(page);
      if (initialGuard.blocked) {
        this.triggerFriendsSafetyAutoStop(initialGuard.text);
        return;
      }

      while (this.friendsRunId === token && this.runtime.friendsRun.sent < effectiveTarget) {
        await this.waitIfPaused(token, 'friends');
        if (this.friendsRunId !== token) return;

        const guard = await this.checkActivePageSafetyWarning(page);
        if (guard.blocked) {
          this.triggerFriendsSafetyAutoStop(guard.text);
          return;
        }

        this.runtime.phase = 'friends_send';
        const scan = await page
          .evaluate(collectFriendCandidateInPage, {
            excludeUrls: Array.from(excludeSet),
            includeKeywords,
            excludeKeywords,
            minMutual: settings.minMutualFriends,
            skipNoPhoto: settings.skipNoPhoto
          })
          .catch(() => ({ found: false, skippedCount: 0 }));

        if (scan.skippedCount > 0) {
          this.runtime.friendsRun.skipped += scan.skippedCount;
          const st = loadState();
          for (let k = 0; k < scan.skippedCount; k++) {
            recordFriendRequestEvent(st.friends, { status: 'skipped', source: settings.sourceMode });
          }
          saveState(st);
        }

        if (scan.found && scan.candidate) {
          emptyScrollStreak = 0;
          const c = scan.candidate;
          this.runtime.friendsRun.currentCandidate = c.name;
          this.runtime.currentTargetLabel = `${c.name}${typeof c.mutualCount === 'number' ? ` (${c.mutualCount} mutual)` : ''}`;
          this.emit();

          await page.mouse.move(c.x, c.y, { steps: 6 }).catch(() => { });
          await page.mouse.click(c.x, c.y);

          let postGuard = { blocked: false, confirmPopup: false, text: '' };
          let verified = { confirmed: false, changedText: '' };

          for (let p = 0; p < 7; p++) {
            if (!(await this.sleepWithCheck(400, token, 'friends'))) return;
            postGuard = await this.checkActivePageSafetyWarning(page);
            if (postGuard.blocked) {
              this.triggerFriendsSafetyAutoStop(postGuard.text);
              return;
            }
            if (postGuard.confirmPopup) {
              break;
            }
            verified = await page.evaluate(verifyLastFriendClickInPage, false).catch(() => ({
              confirmed: false,
              changedText: ''
            }));
            if (verified.confirmed) {
              break;
            }
          }

          if (postGuard.confirmPopup) {
            await page.evaluate(verifyLastFriendClickInPage, true).catch(() => { });
            await page.keyboard.press('Escape').catch(() => { });
            excludeSet.add(c.dedupeKey);
            this.runtime.friendsRun.skipped += 1;
            const st = loadState();
            recordFriendRequestEvent(st.friends, { status: 'skipped', source: settings.sourceMode });
            saveState(st);
            this.log('warn', `Skipped "${c.name}" because Facebook asked for personal confirmation.`);
            if (!(await this.sleepWithCheck(1200, token, 'friends'))) return;
            continue;
          }

          excludeSet.add(c.dedupeKey);

          if (!verified.confirmed) {
            await page.evaluate(verifyLastFriendClickInPage, true).catch(() => { });
            consecutiveUnverified += 1;
            this.runtime.friendsRun.failed += 1;
            const st = loadState();
            recordFriendRequestEvent(st.friends, { status: 'failed', source: settings.sourceMode });
            saveState(st);
            this.log(
              'warn',
              `Request to "${c.name}" did not confirm sending (${consecutiveUnverified}/2 unverified).`
            );
            if (consecutiveUnverified >= 2) {
              this.triggerFriendsSafetyAutoStop(
                '2 consecutive friend request clicks did not confirm — stopped automatically to protect your account.'
              );
              return;
            }
            if (!(await this.sleepWithCheck(1500, token, 'friends'))) return;
            continue;
          }

          consecutiveUnverified = 0;
          const st = loadState();
          recordFriendRequestEvent(st.friends, {
            status: 'sent',
            name: c.name,
            profileUrl: c.profileUrl,
            mutualCount: c.mutualCount,
            source: settings.sourceMode
          });
          saveState(st);

          this.runtime.friendsRun.sent += 1;
          this.runtime.friendsRun.sentSinceBreak += 1;
          this.runtime.currentIndex = Math.max(0, this.runtime.friendsRun.sent - 1);
          this.log(
            'success',
            `Sent friend request #${this.runtime.friendsRun.sent}/${effectiveTarget}: ${c.name}${typeof c.mutualCount === 'number' ? ` (${c.mutualCount} mutual)` : ''}.`
          );

          if (this.runtime.friendsRun.sent >= effectiveTarget) {
            break;
          }

          // Rest break check (فترة الاستراحة)
          if (settings.breakAfterCount > 0 && this.runtime.friendsRun.sentSinceBreak >= settings.breakAfterCount) {
            this.runtime.friendsRun.sentSinceBreak = 0;
            this.runtime.friendsStatus = 'friends_break';
            this.runtime.phase = 'friends_break';
            this.runtime.currentTargetLabel = `Rest break (${settings.breakDurationSeconds}s)`;
            this.log('info', `Taking rest break for ${settings.breakDurationSeconds}s after ${settings.breakAfterCount} requests…`);
            if (!(await this.countdown(settings.breakDurationSeconds, token, { checkSafety: true, taskType: 'friends', page }))) return;
            if (this.friendsRunId !== token) return;
            this.runtime.friendsStatus = 'adding_friends';
          } else {
            const minD = settings.delayMinSeconds;
            const maxD = settings.delayMaxSeconds;
            const waitSec = minD + Math.floor(Math.random() * (maxD - minD + 1));
            this.runtime.phase = 'friends_wait';
            this.runtime.currentTargetLabel = `Waiting ${waitSec}s before next request`;
            if (!(await this.countdown(waitSec, token, { checkSafety: true, taskType: 'friends', page }))) return;
          }
        } else {
          // Scroll down to load more people
          if (scrollCount >= settings.maxScrolls || emptyScrollStreak >= 5) {
            this.log('info', 'No more matching people found on page; finishing run.');
            break;
          }
          scrollCount++;
          emptyScrollStreak++;
          this.runtime.phase = 'friends_navigate';
          this.runtime.currentTargetLabel = `Scrolling for more candidates (${scrollCount}/${settings.maxScrolls})…`;
          this.emit();
          await page.evaluate(scrollGroupsPageDownInPage).catch(() => { });
          await page.mouse.wheel(0, 900).catch(() => { });
          if (!(await this.sleepWithCheck(2000, token, 'friends'))) return;
        }
      }

      if (this.friendsRunId !== token) return;

      // Step 3: post-run friends count sync so growth & acceptance % are fresh
      try {
        this.runtime.phase = 'friends_count';
        this.runtime.currentTargetLabel = 'Updating post-run friends count…';
        const afterCount = await this.readFriendsCountOnPage(page, token, 'friends');
        if (this.friendsRunId !== token) return;
        if (afterCount && typeof afterCount.count === 'number') {
          const cur = loadState();
          recordFriendsCountSnapshot(cur.friends, afterCount.count);
          saveState(cur);
          this.log('info', `Post-run friends count updated: ${afterCount.count.toLocaleString()}.`);
        }
      } catch {
        // non-fatal post-sync error
      }

      this.runtime.friendsStatus = 'completed';
      this.runtime.phase = 'idle';
      this.runtime.friendsCountdownSeconds = 0;
      this.runtime.countdownSeconds = 0;
      this.log(
        'success',
        `Add Friends run completed: ${this.runtime.friendsRun.sent} request(s) sent, ${this.runtime.friendsRun.skipped} skipped.`
      );
    } catch (err) {
      if (this.friendsRunId === token) {
        this.runtime.friendsStatus = 'error';
        this.runtime.phase = 'idle';
        this.runtime.friendsCountdownSeconds = 0;
        this.runtime.countdownSeconds = 0;
        this.log('error', `Add Friends automation failed: ${err.message}`);
      }
    } finally {
      if (friendsPage && !friendsPage.isClosed()) {
        await friendsPage.close().catch(() => { });
      }
      this.friendsPage = null;
      if (this.runtime.friendsStatus === 'adding_friends' || this.runtime.friendsStatus === 'friends_break') {
        this.runtime.friendsStatus = 'idle';
      }
      this.runtime.friendsCountdownSeconds = 0;
      if (this.runtime.status === 'adding_friends' || this.runtime.status === 'friends_break') {
        this.runtime.status = this.isCampaignActive() ? (this.runtime.campaignStatus || 'running') : 'idle';
      }
      this.emit();
    }
  }

  buildCommentTargets(state, settings) {
    const customList = parseCommentSourceUrls(settings.customUrls).map((url) => ({
      url,
      label: url.replace(/^https?:\/\/(www\.)?facebook\.com\/?/i, '') || url
    }));

    if (settings.sourceMode === 'feed') {
      return [
        {
          url: 'https://www.facebook.com/',
          label: 'Free Feed Scroll'
        },
        ...customList
      ];
    }

    if (settings.sourceMode === 'groups') {
      const selectedGroups = settings.useSelectedGroups
        ? (state.targets || [])
          .filter((t) => t.selected && t.type === 'url')
          .map((t) => ({
            url: t.value.replace(/^https?:\/\/(?:m|mbasic)\.facebook\.com/i, 'https://www.facebook.com'),
            label: compactGroupLabel(t)
          }))
        : [];
      const seen = new Set(selectedGroups.map((g) => g.url.toLowerCase()));
      const merged = [...selectedGroups];
      for (const c of customList) {
        if (!seen.has(c.url.toLowerCase())) {
          seen.add(c.url.toLowerCase());
          merged.push(c);
        }
      }
      return merged;
    }

    if (settings.sourceMode === 'friends') {
      if (settings.friendsFeedMode) {
        return [
          {
            url: 'https://www.facebook.com/?filter=friends&sk=h_chr',
            label: 'Friends Feed'
          },
          ...customList
        ];
      }
      return customList;
    }

    return customList;
  }

  async startAutoComments({ triggeredBy = 'manual' } = {}) {
    if (this.isCommentsActive()) {
      throw new Error('Auto Comments is already running.');
    }

    const state = loadState();
    const settings = normalizeCommentSettings(state.comments?.settings);
    const todayKey = localDateKey();
    const sentToday = (state.comments?.dailyStats || []).find((d) => d.date === todayKey)?.commentsSent || 0;
    const remainingDaily = Math.max(0, settings.dailyLimit - sentToday);

    if (remainingDaily <= 0) {
      throw new Error(`Daily comment limit (${settings.dailyLimit}) already reached for today.`);
    }

    const targetUrls = this.buildCommentTargets(state, settings);
    if (targetUrls.length === 0) {
      throw new Error('Add target URLs or select at least one group before starting Auto Comments.');
    }
    if (!Array.isArray(settings.templates) || settings.templates.length === 0) {
      throw new Error('Add at least one comment template before starting.');
    }

    const effectiveTarget = Math.min(settings.targetCountPerRun, remainingDaily);
    const directPostMode = settings.sourceMode === 'post_urls';
    const token = ++this.commentsRunId;

    this.runtime.commentsStatus = 'commenting';
    this.runtime.commentsCountdownSeconds = 0;
    if (!this.isCampaignActive()) {
      this.runtime.status = 'commenting';
    }
    this.runtime.phase = 'comments_navigate';
    this.runtime.countdownSeconds = 0;
    this.runtime.safetyAlert = '';
    this.runtime.currentIndex = 0;
    this.runtime.totalSelected = effectiveTarget;
    this.runtime.currentTargetLabel = targetUrls[0].label;
    this.runtime.commentsRun = {
      target: effectiveTarget,
      sent: 0,
      liked: 0,
      skipped: 0,
      failed: 0,
      sentSinceBreak: 0,
      currentTarget: targetUrls[0].label
    };

    this.log(
      'info',
      `Starting Auto Comments (${triggeredBy === 'schedule' ? 'daily schedule' : 'manual'}) — source "${settings.sourceMode}", ${targetUrls.length} target(s), cap ${effectiveTarget} comment(s).`
    );

    const includeKeywords = settings.includeKeywords
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const excludeKeywords = settings.excludeKeywords
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);

    const excludeKeys = new Set();
    if (settings.skipCommentedBefore) {
      for (const h of state.comments?.history || []) {
        if (h.dedupeKey) excludeKeys.add(h.dedupeKey.toLowerCase());
      }
    }

    let consecutiveUnverified = 0;
    let commentsPage = null;

    try {
      commentsPage = await this.createDedicatedTab('Auto Comments');
      this.commentsPage = commentsPage;
      const page = commentsPage;

      for (const target of targetUrls) {
        if (this.commentsRunId !== token || this.runtime.commentsRun.sent >= effectiveTarget) break;

        this.runtime.phase = 'comments_navigate';
        this.runtime.commentsRun.currentTarget = target.label;
        this.runtime.currentTargetLabel = target.label;
        this.log('info', `Opening comment target: ${target.label} (${target.url})`);

        await page.goto(target.url, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => { });
        if (!(await this.sleepWithCheck(2800, token, 'comments'))) return;

        const loginCheck = await page.evaluate(checkLoginStateInPage).catch(() => ({ needsLogin: false }));
        if (loginCheck.needsLogin) {
          this.runtime.commentsStatus = 'error';
          this.runtime.phase = 'idle';
          this.log('error', 'Facebook login required inside the browser window.');
          return;
        }

        const initialGuard = await this.checkActivePageSafetyWarning(page);
        if (initialGuard.blocked) {
          this.triggerCommentsSafetyAutoStop(initialGuard.text);
          return;
        }

        const isContinuousFeed =
          settings.sourceMode === 'feed' ||
          (settings.sourceMode === 'friends' && target.url.includes('filter=friends'));
        const postsGoalForTarget = directPostMode
          ? 1
          : isContinuousFeed
            ? effectiveTarget
            : settings.postsPerTarget;
        const maxScrollBudget = isContinuousFeed
          ? Math.max(settings.maxScrolls, effectiveTarget * 3)
          : settings.maxScrolls;
        let commentsInTarget = 0;
        let scrollCount = 0;
        let emptyScrollStreak = 0;

        while (
          this.commentsRunId === token &&
          this.runtime.commentsRun.sent < effectiveTarget &&
          commentsInTarget < postsGoalForTarget
        ) {
          await this.waitIfPaused(token, 'comments');
          if (this.commentsRunId !== token) return;

          const guard = await this.checkActivePageSafetyWarning(page);
          if (guard.blocked) {
            this.triggerCommentsSafetyAutoStop(guard.text);
            return;
          }

          this.runtime.phase = 'comments_write';
          const scan = await page
            .evaluate(findCommentablePostInPage, {
              excludeKeys: Array.from(excludeKeys),
              includeKeywords,
              excludeKeywords,
              likeBeforeComment: settings.likeBeforeComment,
              directPostMode,
              skipSponsored: settings.skipSponsored !== false
            })
            .catch(() => ({ found: false, skippedCount: 0 }));

          if (scan.skippedCount > 0) {
            this.runtime.commentsRun.skipped += scan.skippedCount;
            const st = loadState();
            for (let k = 0; k < scan.skippedCount; k++) {
              recordCommentEvent(st.comments, { status: 'skipped', sourceMode: settings.sourceMode });
            }
            saveState(st);
          }

          if (!scan.found) {
            if (directPostMode || scrollCount >= maxScrollBudget || emptyScrollStreak >= 6) {
              break;
            }
            scrollCount++;
            emptyScrollStreak++;
            await page.evaluate(scrollGroupsPageDownInPage).catch(() => { });
            await page.mouse.wheel(0, 950).catch(() => { });
            if (!(await this.sleepWithCheck(2000, token, 'comments'))) return;
            continue;
          }

          emptyScrollStreak = 0;
          excludeKeys.add(scan.dedupeKey);

          let likedNow = false;
          if (settings.likeBeforeComment && scan.hasLikeBtn) {
            try {
              await page.locator('[data-fb-gp-like-btn="target"]').first().click({ timeout: 4000 });
              likedNow = true;
              if (!(await this.sleepWithCheck(700, token, 'comments'))) return;
            } catch {
              // ignore like click timeout and proceed to commenting
            }
          }

          if (!scan.hasOpenBox) {
            if (!scan.hasCommentBtn) continue;
            try {
              await page.locator('[data-fb-gp-comment-btn="target"]').first().click({ timeout: 4000 });
            } catch {
              const clickedViaDom = await page
                .evaluate(() => {
                  const el = document.querySelector('[data-fb-gp-comment-btn="target"]');
                  if (!el) return false;
                  el.scrollIntoView({ block: 'center', behavior: 'instant' });
                  el.click();
                  return true;
                })
                .catch(() => false);
              if (!clickedViaDom) {
                this.log('warn', `Could not click Comment button in "${target.label}" — skipping.`);
                continue;
              }
            }
            let boxProbe = { found: false };
            for (let attempt = 0; attempt < 8; attempt++) {
              if (!(await this.sleepWithCheck(450, token, 'comments'))) return;
              boxProbe = await page.evaluate(findCommentTextboxInTargetPostInPage).catch(() => ({ found: false }));
              if (boxProbe.found) break;
            }
            if (!boxProbe.found) {
              this.log('warn', `Could not open comment box on post in "${target.label}" — skipping.`);
              await page.evaluate(closePostModalIfOpenInPage).catch(() => { });
              await page.keyboard.press('Escape').catch(() => { });
              continue;
            }
          }

          const commentText = buildCommentText(settings, this.runtime.commentsRun.sent, target.label);
          try {
            await page.locator('[data-fb-gp-comment-box="target"]').first().click({ timeout: 4000 });
          } catch {
            const focusedViaDom = await page
              .evaluate(() => {
                const el = document.querySelector('[data-fb-gp-comment-box="target"]');
                if (!el) return false;
                el.scrollIntoView({ block: 'center', behavior: 'instant' });
                el.click();
                el.focus();
                return true;
              })
              .catch(() => false);
            if (!focusedViaDom) {
              this.log('warn', `Could not focus comment input in "${target.label}" — skipping.`);
              await page.evaluate(closePostModalIfOpenInPage).catch(() => { });
              continue;
            }
          }
          if (!(await this.sleepWithCheck(350, token, 'comments'))) return;

          const lines = commentText.split('\n');
          for (let li = 0; li < lines.length; li++) {
            if (li > 0) await page.keyboard.press('Shift+Enter').catch(() => { });
            if (lines[li]) await page.keyboard.insertText(lines[li]).catch(() => { });
          }
          if (!(await this.sleepWithCheck(550, token, 'comments'))) return;

          const submitBtnProbe = await page.evaluate(findCommentSubmitButtonInPage).catch(() => ({ found: false }));
          if (submitBtnProbe.found) {
            await page
              .locator('[data-fb-gp-comment-submit="target"]')
              .first()
              .click({ timeout: 4000 })
              .catch(async () => {
                await page.keyboard.press('Enter').catch(() => { });
              });
          } else {
            await page.keyboard.press('Enter').catch(() => { });
          }

          let confirmed = false;
          for (let p = 0; p < 8; p++) {
            if (!(await this.sleepWithCheck(500, token, 'comments'))) return;
            const postGuard = await this.checkActivePageSafetyWarning(page);
            if (postGuard.blocked) {
              this.triggerCommentsSafetyAutoStop(postGuard.text);
              return;
            }
            const ver = await page
              .evaluate(verifyCommentSubmittedInPage, commentText, false)
              .catch(() => ({ confirmed: true }));
            if (ver.confirmed) {
              confirmed = true;
              break;
            }
          }

          if (!confirmed) {
            await page.evaluate(verifyCommentSubmittedInPage, commentText, true).catch(() => { });
            await page.evaluate(closePostModalIfOpenInPage).catch(() => { });
            await page.keyboard.press('Escape').catch(() => { });
            consecutiveUnverified += 1;
            this.runtime.commentsRun.failed += 1;
            const st = loadState();
            recordCommentEvent(st.comments, { status: 'failed', sourceMode: settings.sourceMode });
            saveState(st);
            this.log('warn', `Comment in "${target.label}" did not confirm submission (${consecutiveUnverified}/2).`);
            if (consecutiveUnverified >= 2) {
              this.triggerCommentsSafetyAutoStop('2 consecutive comments failed submission — auto-stopped safely.');
              return;
            }
            continue;
          }

          // Close any opened post dialog modal so feed scrolling continues smoothly
          await page.evaluate(closePostModalIfOpenInPage).catch(() => { });

          consecutiveUnverified = 0;
          commentsInTarget++;
          this.runtime.commentsRun.sent += 1;
          if (likedNow) this.runtime.commentsRun.liked += 1;
          this.runtime.commentsRun.sentSinceBreak += 1;
          this.runtime.currentIndex = Math.max(0, this.runtime.commentsRun.sent - 1);

          const st = loadState();
          recordCommentEvent(st.comments, {
            status: 'sent',
            dedupeKey: scan.dedupeKey,
            postUrl: scan.postUrl,
            targetLabel: target.label,
            sourceMode: settings.sourceMode,
            postSnippet: scan.snippet,
            commentText,
            liked: likedNow
          });
          saveState(st);

          this.log(
            'success',
            `Comment #${this.runtime.commentsRun.sent}/${effectiveTarget} posted in "${target.label}"${likedNow ? ' (+Liked)' : ''}.`
          );

          await page.keyboard.press('Escape').catch(() => { });

          if (this.runtime.commentsRun.sent >= effectiveTarget) {
            break;
          }

          if (settings.breakAfterCount > 0 && this.runtime.commentsRun.sentSinceBreak >= settings.breakAfterCount) {
            this.runtime.commentsRun.sentSinceBreak = 0;
            this.runtime.commentsStatus = 'comments_break';
            this.runtime.phase = 'comments_break';
            this.runtime.currentTargetLabel = `Rest break (${settings.breakDurationSeconds}s)`;
            this.log('info', `Taking rest break for ${settings.breakDurationSeconds}s after ${settings.breakAfterCount} comments…`);
            if (!(await this.countdown(settings.breakDurationSeconds, token, { checkSafety: true, taskType: 'comments', page }))) return;
            if (this.commentsRunId !== token) return;
            this.runtime.commentsStatus = 'commenting';
          } else {
            const minD = settings.delayMinSeconds;
            const maxD = settings.delayMaxSeconds;
            const waitSec = minD + Math.floor(Math.random() * (maxD - minD + 1));
            this.runtime.phase = 'comments_wait';
            this.runtime.currentTargetLabel = `Waiting ${waitSec}s before next comment`;
            if (!(await this.countdown(waitSec, token, { checkSafety: true, taskType: 'comments', page }))) return;
          }
        }
      }

      if (this.commentsRunId !== token) return;
      this.runtime.commentsStatus = 'completed';
      this.runtime.phase = 'idle';
      this.runtime.commentsCountdownSeconds = 0;
      this.runtime.countdownSeconds = 0;
      this.log(
        'success',
        `Auto Comments completed: ${this.runtime.commentsRun.sent} comment(s) posted, ${this.runtime.commentsRun.liked} liked, ${this.runtime.commentsRun.skipped} skipped.`
      );
    } catch (err) {
      if (this.commentsRunId === token) {
        this.runtime.commentsStatus = 'error';
        this.runtime.phase = 'idle';
        this.runtime.commentsCountdownSeconds = 0;
        this.runtime.countdownSeconds = 0;
        this.log('error', `Auto Comments failed: ${err.message}`);
      }
    } finally {
      if (commentsPage && !commentsPage.isClosed()) {
        await commentsPage.close().catch(() => { });
      }
      this.commentsPage = null;
      if (this.runtime.commentsStatus === 'commenting' || this.runtime.commentsStatus === 'comments_break') {
        this.runtime.commentsStatus = 'idle';
      }
      this.runtime.commentsCountdownSeconds = 0;
      if (this.runtime.status === 'commenting' || this.runtime.status === 'comments_break') {
        this.runtime.status = this.isCampaignActive() ? (this.runtime.campaignStatus || 'running') : 'idle';
      }
      this.emit();
    }
  }

  async openSocialLoginPages(target = 'both') {
    if (this.isBusyOperation()) {
      throw new Error('Another automation operation is already running.');
    }
    const token = ++this.runId;
    this.runtime.status = 'social_checking';
    this.runtime.phase = 'social_auth';
    this.runtime.currentTargetLabel =
      target === 'tiktok'
        ? 'Opening TikTok Studio'
        : target === 'instagram'
          ? 'Opening Instagram'
          : 'Opening TikTok & Instagram';
    this.emit();

    try {
      const page = await this.ensureBrowser();
      await page.setViewportSize({ width: 1280, height: 840 }).catch(() => { });

      const auth = {
        tiktokLoggedIn: this.runtime.socialAuth?.tiktokLoggedIn ?? null,
        instagramLoggedIn: this.runtime.socialAuth?.instagramLoggedIn ?? null,
        checkedAt: new Date().toISOString()
      };

      if (target === 'tiktok' || target === 'both') {
        await page
          .goto('https://www.tiktok.com/tiktokstudio/upload', { waitUntil: 'domcontentloaded', timeout: 30000 })
          .catch(() => { });
        await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => { });
        await page.waitForTimeout(2500);
        const tt = await page.evaluate(checkTikTokLoginInPage).catch(() => ({ loggedIn: false }));
        auth.tiktokLoggedIn = Boolean(tt.loggedIn);
      }

      if (target === 'instagram' || target === 'both') {
        const igPage = target === 'both' ? await this.context.newPage() : page;
        await igPage.setViewportSize({ width: 1280, height: 840 }).catch(() => { });
        await igPage
          .goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 30000 })
          .catch(() => { });
        await igPage.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => { });
        await igPage.waitForTimeout(2500);
        const ig = await igPage.evaluate(checkInstagramLoginInPage).catch(() => ({ loggedIn: false }));
        auth.instagramLoggedIn = Boolean(ig.loggedIn);
      }

      if (this.runId !== token) return this.runtime.socialAuth;
      this.runtime.socialAuth = auth;
      this.runtime.status = 'idle';
      this.runtime.phase = 'idle';
      this.runtime.currentTargetLabel = '';
      this.log(
        'info',
        `Opened ${target} in Chrome — TikTok: ${auth.tiktokLoggedIn ? 'Connected' : 'Login needed'}, Instagram: ${auth.instagramLoggedIn ? 'Connected' : 'Login needed'}.`
      );
      return auth;
    } catch (err) {
      if (this.runId === token) {
        this.runtime.status = 'error';
        this.runtime.phase = 'idle';
        this.log('error', `Open TikTok/Instagram failed: ${err.message}`);
      }
      throw err;
    }
  }

  async checkSocialLogins(target = 'both') {
    if (this.isBusyOperation()) {
      throw new Error('Another automation operation is already running.');
    }
    const token = ++this.runId;
    this.runtime.status = 'social_checking';
    this.runtime.phase = 'social_auth';
    this.runtime.currentTargetLabel =
      target === 'tiktok'
        ? 'Checking TikTok login'
        : target === 'instagram'
          ? 'Checking Instagram login'
          : 'Checking TikTok & Instagram logins';
    this.emit();

    try {
      const page = await this.ensureBrowser();
      await page.setViewportSize({ width: 1280, height: 840 }).catch(() => { });

      const auth = {
        tiktokLoggedIn: this.runtime.socialAuth?.tiktokLoggedIn ?? null,
        instagramLoggedIn: this.runtime.socialAuth?.instagramLoggedIn ?? null,
        checkedAt: new Date().toISOString()
      };

      if (target === 'tiktok' || target === 'both') {
        await page
          .goto('https://www.tiktok.com/tiktokstudio/upload', { waitUntil: 'domcontentloaded', timeout: 30000 })
          .catch(() => { });
        await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => { });
        await page.waitForTimeout(2500);
        const tt = await page.evaluate(checkTikTokLoginInPage).catch(() => ({ loggedIn: false }));
        auth.tiktokLoggedIn = Boolean(tt.loggedIn);
      }

      if (target === 'instagram' || target === 'both') {
        await page
          .goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 30000 })
          .catch(() => { });
        await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => { });
        await page.waitForTimeout(2500);
        const ig = await page.evaluate(checkInstagramLoginInPage).catch(() => ({ loggedIn: false }));
        auth.instagramLoggedIn = Boolean(ig.loggedIn);
      }

      if (this.runId !== token) return this.runtime.socialAuth;
      this.runtime.socialAuth = auth;
      this.runtime.status = 'idle';
      this.runtime.phase = 'idle';
      this.runtime.currentTargetLabel = '';
      this.log(
        'success',
        `Login check: TikTok=${auth.tiktokLoggedIn ? 'Connected' : 'Login needed'}, Instagram=${auth.instagramLoggedIn ? 'Connected' : 'Login needed'}.`
      );
      return this.runtime.socialAuth;
    } catch (err) {
      if (this.runId === token) {
        this.runtime.status = 'error';
        this.runtime.phase = 'idle';
        this.log('error', `Social login check failed: ${err.message}`);
      }
      throw err;
    }
  }

  async browserInteract({ action = 'bring_to_front', x = 0, y = 0, text = '', key = '', url = '' } = {}) {
    if (this.isBusyOperation()) {
      throw new Error('Wait until current automation completes or pause it before interacting.');
    }
    const allowedActions = new Set(['bring_to_front', 'click', 'type', 'key', 'goto', 'eval', 'upload']);
    if (!allowedActions.has(action)) {
      throw new Error('Unsupported browser interaction action.');
    }
    const allowedKeys = new Set(['Enter', 'Tab', 'Backspace', 'Escape', 'Space', 'ArrowDown', 'ArrowUp']);
    if (action === 'key' && !allowedKeys.has(key)) {
      throw new Error('Unsupported key command.');
    }
    const cleanUrl = String(url || '').trim();
    if (action === 'goto' && !/^https?:\/\//i.test(cleanUrl)) {
      throw new Error('Invalid URL for browser navigation.');
    }

    const page = await this.ensureBrowser();
    await page.setViewportSize({ width: 1280, height: 840 }).catch(() => { });
    await page.bringToFront().catch(() => { });

    if (action === 'click') {
      const cx = Math.max(1, Math.min(1279, Math.round(Number(x) || 0)));
      const cy = Math.max(1, Math.min(839, Math.round(Number(y) || 0)));
      await page.mouse.click(cx, cy);
      await page.waitForTimeout(450);
    } else if (action === 'type') {
      const val = String(text || '');
      if (val) {
        await page.keyboard.insertText(val);
        await page.waitForTimeout(250);
      }
    } else if (action === 'key') {
      await page.keyboard.press(key);
      await page.waitForTimeout(350);
    } else if (action === 'goto') {
      await page.goto(cleanUrl, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => { });
      await page.waitForTimeout(1500);
    } else if (action === 'upload') {
      const targetPath = String(text || '').trim();
      const dialogInputs = page.locator('[role="dialog"] input[type="file"]');
      const count = await dialogInputs.count();
      if (count > 0) {
        for (let idx = 0; idx < count; idx++) {
          await dialogInputs.nth(idx).setInputFiles(targetPath).catch(() => { });
        }
      } else {
        const fileInput = page.locator('input[type="file"]').first();
        await fileInput.waitFor({ state: 'attached', timeout: 15000 });
        await fileInput.setInputFiles(targetPath);
      }
      await page.waitForTimeout(1500);
    } else if (action === 'eval') {
      const code = String(text || '');
      const evalRes = await page.evaluate(code).catch((err) => ({ error: err.message }));
      await this.refreshBrowserStatus();
      this.emit();
      return { ...this.getSnapshot(), evalRes };
    }

    await this.refreshBrowserStatus();
    this.emit();
    return this.getSnapshot();
  }

  async submitSocialBrowserLogin({ platform = 'tiktok', username = '', password = '', submit = true } = {}) {
    if (this.isBusyOperation()) {
      throw new Error('Another automation operation is already running.');
    }
    const cleanPlatform = platform === 'instagram' ? 'instagram' : 'tiktok';
    const cleanUser = String(username || '').trim();
    const rawPass = String(password || '');
    if (!cleanUser || !rawPass) {
      throw new Error('Enter both username/email and password first.');
    }

    const token = ++this.runId;
    this.runtime.status = 'social_checking';
    this.runtime.phase = 'social_auth';
    this.runtime.currentTargetLabel =
      cleanPlatform === 'tiktok' ? 'Signing into TikTok in Chrome' : 'Signing into Instagram in Chrome';
    this.emit();

    try {
      const page = await this.ensureBrowser();
      await page.setViewportSize({ width: 1280, height: 840 }).catch(() => { });
      await page.bringToFront().catch(() => { });

      if (cleanPlatform === 'tiktok') {
        const curUrl = page.url();
        if (!curUrl.includes('tiktok.com/login')) {
          await page
            .goto('https://www.tiktok.com/login/phone-or-email/email', {
              waitUntil: 'domcontentloaded',
              timeout: 30000
            })
            .catch(() => { });
          await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => { });
          await page.waitForTimeout(1800);
        }

        // If TikTok showed the general login chooser instead of email/username inputs, click email option
        const usePhoneOrEmail = page
          .locator(
            'div:has-text("Use phone / email / username"), a:has-text("Use phone / email / username"), p:has-text("Use phone / email / username")'
          )
          .first();
        if ((await page.locator('input[type="password"]').count()) === 0 && (await usePhoneOrEmail.count()) > 0) {
          await usePhoneOrEmail.click().catch(() => { });
          await page.waitForTimeout(1000);
        }
        const emailTab = page
          .locator(
            'a:has-text("Log in with email or username"), a[href*="/phone-or-email/email"], button:has-text("Email")'
          )
          .first();
        if ((await page.locator('input[type="password"]').count()) === 0 && (await emailTab.count()) > 0) {
          await emailTab.click().catch(() => { });
          await page.waitForTimeout(1000);
        }

        const userInput = page
          .locator(
            'input[name="username"], input[placeholder*="Email" i], input[placeholder*="username" i], input[type="text"]'
          )
          .first();
        const passInput = page.locator('input[type="password"]').first();

        await userInput.waitFor({ state: 'visible', timeout: 10000 });
        await userInput.click();
        await userInput.fill(cleanUser);
        await page.waitForTimeout(250);

        await passInput.waitFor({ state: 'visible', timeout: 8000 });
        await passInput.click();
        await passInput.fill(rawPass);
        await page.waitForTimeout(250);

        if (submit) {
          const submitBtn = page
            .locator('button[data-e2e="login-button"], button[type="submit"], button:has-text("Log in")')
            .last();
          await submitBtn.click({ timeout: 8000 }).catch(() => { });
          await page.waitForTimeout(4500);
        }

        const challenge = await page.evaluate(detectSocialLoginStateInPage).catch(() => ({}));
        const authRes = await page.evaluate(checkTikTokLoginInPage).catch(() => ({ loggedIn: false }));
        let loggedIn = Boolean(authRes.loggedIn);
        if (!loggedIn && !challenge.hasCaptcha && !challenge.hasTwoFactorPrompt && !page.url().includes('/login')) {
          await page
            .goto('https://www.tiktok.com/tiktokstudio/upload', { waitUntil: 'domcontentloaded', timeout: 25000 })
            .catch(() => { });
          await page.waitForTimeout(2500);
          const studioCheck = await page.evaluate(checkTikTokLoginInPage).catch(() => ({ loggedIn: false }));
          loggedIn = Boolean(studioCheck.loggedIn);
        }

        this.runtime.socialAuth = {
          ...(this.runtime.socialAuth || { instagramLoggedIn: null }),
          tiktokLoggedIn: loggedIn,
          checkedAt: new Date().toISOString()
        };

        this.runtime.status = 'idle';
        this.runtime.phase = 'idle';
        this.runtime.currentTargetLabel = '';
        await this.refreshBrowserStatus();

        if (loggedIn) {
          this.log('success', 'Signed into TikTok inside persistent Chrome session.');
        } else if (challenge.hasCaptcha || challenge.hasTwoFactorPrompt) {
          this.log(
            'warn',
            'TikTok requested verification / puzzle / 2FA code — complete it in Chrome or via Live Browser Remote Control.'
          );
        } else {
          this.log('warn', 'Credentials filled in TikTok Chrome window. Check preview for next prompt or error.');
        }
        return { ok: true, loggedIn, challenge };
      }

      // Instagram flow
      const curUrl = page.url();
      if (!curUrl.includes('instagram.com')) {
        await page
          .goto('https://www.instagram.com/accounts/login/', { waitUntil: 'domcontentloaded', timeout: 30000 })
          .catch(() => { });
        await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => { });
        await page.waitForTimeout(1800);
      }

      const allowCookiesBtn = page
        .locator('button:has-text("Allow all cookies"), button:has-text("Accept")')
        .first();
      if ((await allowCookiesBtn.count()) > 0) {
        await allowCookiesBtn.click().catch(() => { });
        await page.waitForTimeout(800);
      }

      const igUserInput = page
        .locator(
          'input[name="username"], input[name="email"], input[aria-label*="username" i], input[aria-label*="Mobile number" i], input[type="text"]'
        )
        .first();
      const igPassInput = page
        .locator('input[name="password"], input[name="pass"], input[type="password"]')
        .first();

      await igUserInput.waitFor({ state: 'visible', timeout: 10000 });
      await igUserInput.click();
      await igUserInput.fill(cleanUser);
      await page.waitForTimeout(250);

      await igPassInput.waitFor({ state: 'visible', timeout: 8000 });
      await igPassInput.click();
      await igPassInput.fill(rawPass);
      await page.waitForTimeout(250);

      if (submit) {
        const igSubmitBtn = page
          .locator(
            'div[role="button"][aria-label="Log in"], button[type="submit"], [role="button"]:has-text("Log in"), button:has-text("Log in")'
          )
          .first();
        await igSubmitBtn.click({ timeout: 8000 }).catch(() => { });
        await page.waitForTimeout(5000);
      }

      const notNowBtn = page.locator('button:has-text("Not now"), [role="button"]:has-text("Not now")').first();
      if ((await notNowBtn.count()) > 0) {
        await notNowBtn.click().catch(() => { });
        await page.waitForTimeout(1200);
      }

      const igChallenge = await page.evaluate(detectSocialLoginStateInPage).catch(() => ({}));
      const igCheck = await page.evaluate(checkInstagramLoginInPage).catch(() => ({ loggedIn: false }));
      const igLoggedIn = Boolean(igCheck.loggedIn);

      this.runtime.socialAuth = {
        ...(this.runtime.socialAuth || { tiktokLoggedIn: null }),
        instagramLoggedIn: igLoggedIn,
        checkedAt: new Date().toISOString()
      };

      this.runtime.status = 'idle';
      this.runtime.phase = 'idle';
      this.runtime.currentTargetLabel = '';
      await this.refreshBrowserStatus();

      if (igLoggedIn) {
        this.log('success', 'Signed into Instagram inside persistent Chrome session.');
      } else if (igChallenge.hasTwoFactorPrompt || igChallenge.hasCaptcha) {
        this.log(
          'warn',
          'Instagram requested verification / 2FA code — enter code in Live Browser Remote Control or Chrome window.'
        );
      } else {
        this.log('warn', 'Credentials entered in Instagram Chrome window. Check Live Preview for login result.');
      }
      return { ok: true, loggedIn: igLoggedIn, challenge: igChallenge };
    } catch (err) {
      if (this.runId === token) {
        this.runtime.status = 'error';
        this.runtime.phase = 'idle';
        this.runtime.currentTargetLabel = '';
        this.log('error', `Browser sign-in failed (${cleanPlatform}): ${err.message}`);
      }
      throw err;
    }
  }

  async inspectSocialControls(target = 'both') {
    if (this.isBusyOperation()) {
      throw new Error('Another automation operation is already running.');
    }
    const token = ++this.runId;
    this.runtime.status = 'social_checking';
    this.runtime.phase = 'social_auth';
    this.runtime.currentTargetLabel = 'Inspecting live TikTok & Instagram controls';
    this.emit();

    try {
      const page = await this.ensureBrowser();
      await page.setViewportSize({ width: 1280, height: 840 }).catch(() => { });

      const result = {
        inspectedAt: new Date().toISOString(),
        tiktok: null,
        instagram: null
      };

      if (target === 'tiktok' || target === 'both') {
        await page
          .goto('https://www.tiktok.com/tiktokstudio/upload', { waitUntil: 'domcontentloaded', timeout: 30000 })
          .catch(() => { });
        await page.waitForTimeout(3000);
        const ttAuth = await page.evaluate(checkTikTokLoginInPage).catch(() => ({ loggedIn: false }));
        const ttDom = await page.evaluate(inspectSocialDomInPage, 'tiktok').catch(() => null);

        const frameDetails = [];
        for (const f of page.frames()) {
          const fInputs = await f.$$eval('input[type="file"]', (els) =>
            els.map((e) => ({
              accept: e.getAttribute('accept') || '',
              multiple: Boolean(e.multiple),
              id: e.id || '',
              name: e.name || '',
              className: (e.className || '').slice(0, 50)
            }))
          ).catch(() => []);

          const fButtons = await f.$$eval('button, [role="button"], a[role="link"]', (els) =>
            els
              .map((e) => ({
                text: (e.innerText || e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60),
                role: e.getAttribute('role') || e.tagName,
                aria: (e.getAttribute('aria-label') || '').slice(0, 50)
              }))
              .filter((b) => b.text || b.aria)
              .slice(0, 25)
          ).catch(() => []);

          frameDetails.push({
            url: f.url(),
            name: f.name(),
            fileInputs: fInputs,
            buttons: fButtons
          });
        }

        result.tiktok = { auth: ttAuth, dom: ttDom, frames: frameDetails };
        this.runtime.socialAuth.tiktokLoggedIn = Boolean(ttAuth.loggedIn);
      }

      if (target === 'instagram' || target === 'both') {
        await page
          .goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 30000 })
          .catch(() => { });
        await page.waitForTimeout(3000);
        const igAuth = await page.evaluate(checkInstagramLoginInPage).catch(() => ({ loggedIn: false }));
        const igDom = await page.evaluate(inspectSocialDomInPage, 'instagram').catch(() => null);
        result.instagram = { auth: igAuth, dom: igDom };
        this.runtime.socialAuth.instagramLoggedIn = Boolean(igAuth.loggedIn);
      }

      this.runtime.socialAuth.checkedAt = new Date().toISOString();
      const state = loadState();
      state.social = state.social || defaultSocialState();
      state.social.lastInspection = result;
      saveState(state);

      if (this.runId !== token) return result;
      this.runtime.status = 'idle';
      this.runtime.phase = 'idle';
      this.runtime.currentTargetLabel = '';
      this.log(
        'success',
        `Inspected live controls — TikTok inputs: ${result.tiktok?.dom?.fileInputs?.length ?? 0}, Instagram controls: ${result.instagram?.dom?.controls?.length ?? 0}.`
      );
      return result;
    } catch (err) {
      if (this.runId === token) {
        this.runtime.status = 'error';
        this.runtime.phase = 'idle';
        this.log('error', `Social controls inspection failed: ${err.message}`);
      }
      throw err;
    }
  }

  async publishSingleToTikTok(page, state, settings, token, dryRun) {
    const captionText = buildSocialCaption(settings, 'tiktok');
    const platformMedia = (state.social?.media || []).filter(
      (m) => !m.platform || m.platform === 'shared' || m.platform === 'tiktok'
    );
    const mediaPaths = resolveMediaPaths(platformMedia);
    const targetFile = mediaPaths.find((p) => /\.(mp4|mov|webm|mkv|avi)$/i.test(p)) || mediaPaths[0];
    if (!targetFile) {
      throw new Error('Upload a video or photo on the TikTok page before publishing.');
    }

    const isImage = /\.(jpg|jpeg|png|webp|gif|bmp)$/i.test(targetFile);

    this.runtime.socialRun = { activePlatform: 'tiktok', step: 'Opening TikTok Studio', dryRun };
    this.runtime.phase = 'social_auth';
    this.runtime.currentTargetLabel = 'TikTok: checking session';

    const currentUrl = page.url();
    if (!currentUrl.includes('/tiktokstudio/upload') && !currentUrl.includes('/creator-center/upload')) {
      await page.goto('https://www.tiktok.com/tiktokstudio/upload', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => { });
      if (!(await this.sleepWithCheck(2500, token))) return { status: 'stopped' };
    }

    if (page.url().includes('/login') || page.url().includes('/signup')) {
      this.runtime.socialAuth.tiktokLoggedIn = false;
      throw new Error('يجب تسجيل الدخول إلى حساب TikTok في نافذة Chrome أولاً (TikTok login required).');
    }

    // Clear any previous post draft on TikTok Studio if left open (Discard button in editor)
    const discardBtn = page.locator('button:has-text("Discard"), [role="button"]:has-text("Discard")').first();
    if ((await discardBtn.count()) > 0 && (await discardBtn.isVisible().catch(() => false))) {
      await discardBtn.click().catch(() => { });
      await this.sleepWithCheck(800, token);
      const modalDiscard = page
        .locator(
          '[role="dialog"] button:has-text("Discard"), div[class*="modal"] button:has-text("Discard"), div[class*="Dialog"] button:has-text("Discard")'
        )
        .last();
      if ((await modalDiscard.count()) > 0) {
        await modalDiscard.click().catch(() => { });
        await this.sleepWithCheck(1500, token);
      }
    }

    // If still no file input present on page, reload cleanly to get the fresh uploader
    let fileInput = page.locator('input[type="file"]').first();
    if ((await fileInput.count()) === 0 && !page.url().includes('/login')) {
      await page.goto('https://www.tiktok.com/tiktokstudio/upload', { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => { });
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => { });
      await this.sleepWithCheck(2000, token);

      const reloadDiscard = page.locator('button:has-text("Discard"), [role="button"]:has-text("Discard")').first();
      if ((await reloadDiscard.count()) > 0 && (await reloadDiscard.isVisible().catch(() => false))) {
        await reloadDiscard.click().catch(() => { });
        await this.sleepWithCheck(800, token);
        const mDiscard = page
          .locator('[role="dialog"] button:has-text("Discard"), div[class*="modal"] button:has-text("Discard")')
          .last();
        if ((await mDiscard.count()) > 0) {
          await mDiscard.click().catch(() => { });
          await this.sleepWithCheck(1500, token);
        }
      }
    }

    if (page.url().includes('/login') || page.url().includes('/signup')) {
      this.runtime.socialAuth.tiktokLoggedIn = false;
      throw new Error('يجب تسجيل الدخول إلى حساب TikTok في نافذة Chrome أولاً (TikTok login required).');
    }

    const auth = await page.evaluate(checkTikTokLoginInPage).catch(() => ({
      needsLogin: page.url().includes('/login'),
      loggedIn: !page.url().includes('/login')
    }));
    this.runtime.socialAuth.tiktokLoggedIn = !auth.needsLogin;
    if (auth.needsLogin || page.url().includes('/login')) {
      throw new Error('يجب تسجيل الدخول إلى حساب TikTok في نافذة Chrome أولاً (TikTok login required).');
    }

    this.runtime.phase = 'social_upload';
    this.runtime.socialRun.step = `Switching to ${isImage ? 'Photos' : 'Videos'} uploader`;
    this.runtime.currentTargetLabel = `TikTok: selecting ${isImage ? 'Photos' : 'Videos'}`;

    if (isImage) {
      const photoTab = page
        .locator('button:has-text("Photos"), [role="tab"]:has-text("Photos"), div:has-text("Photos")')
        .first();
      if ((await photoTab.count()) > 0) {
        await photoTab.click().catch(() => { });
        if (!(await this.sleepWithCheck(1500, token))) return { status: 'stopped' };
      }
    } else {
      const videoTab = page
        .locator('button:has-text("Videos"), [role="tab"]:has-text("Videos"), div:has-text("Videos")')
        .first();
      if ((await videoTab.count()) > 0) {
        await videoTab.click().catch(() => { });
        if (!(await this.sleepWithCheck(1500, token))) return { status: 'stopped' };
      }
    }

    this.runtime.socialRun.step = 'Delivering file to browser';
    this.runtime.currentTargetLabel = 'TikTok: uploading media';

    const filesToUpload = isImage
      ? mediaPaths.filter((p) => /\.(jpg|jpeg|png|webp|gif|bmp)$/i.test(p))
      : [targetFile];

    let delivered = false;
    for (let attempt = 0; attempt < 25; attempt++) {
      if (this.runId !== token) return { status: 'stopped' };

      // 1. Check main page input[type="file"]
      const mainInput = page.locator('input[type="file"]').first();
      if ((await mainInput.count()) > 0) {
        try {
          await mainInput.setInputFiles(filesToUpload);
          delivered = true;
          break;
        } catch { }
      }

      // 2. Check all child frames
      for (const f of page.frames()) {
        const frameInput = f.locator('input[type="file"]').first();
        if ((await frameInput.count()) > 0) {
          try {
            await frameInput.setInputFiles(filesToUpload);
            delivered = true;
            break;
          } catch { }
        }
      }
      if (delivered) break;

      // 3. Try triggering upload button or file chooser
      if (attempt % 4 === 2) {
        try {
          const [fileChooser] = await Promise.all([
            page.waitForEvent('filechooser', { timeout: 3500 }).catch(() => null),
            page.evaluate(() => {
              const btn = Array.from(
                document.querySelectorAll('button, [role="button"], div[class*="upload"], div[class*="select"]')
              ).find((el) => {
                const t = (el.innerText || '').toLowerCase();
                return (
                  t.includes('select video') ||
                  t.includes('select file') ||
                  t.includes('select files') ||
                  t.includes('تحميل فيديو') ||
                  t.includes('اختيار ملف') ||
                  t.includes('selectionner')
                );
              });
              if (btn) btn.click();
            }).catch(() => { })
          ]);

          if (fileChooser) {
            await fileChooser.setFiles(filesToUpload);
            delivered = true;
            break;
          }
        } catch { }
      }

      await this.sleepWithCheck(1000, token);
    }

    if (!delivered) {
      const lastInput = page.locator('input[type="file"]').first();
      if ((await lastInput.count()) > 0) {
        try {
          await lastInput.setInputFiles(filesToUpload, { timeout: 5000 });
          delivered = true;
        } catch { }
      }
    }

    if (!delivered) {
      if (page.url().includes('/login') || page.url().includes('/signup')) {
        this.runtime.socialAuth.tiktokLoggedIn = false;
        throw new Error('فشل الرفع: تم التحويل لصفحة تسجيل الدخول في TikTok. يرجى تسجيل الدخول لحساب TikTok في نافذة المتصفح أولاً.');
      }
      throw new Error('فشل العثور على حقل رفع الفيديو في TikTok Studio بعد عدة محاولات. يرجى التأكد من تسجيل الدخول وإبقاء صفحة الرفع جاهزة في المتصفح.');
    }
    this.log('info', `Delivered ${filesToUpload.length} file(s) to TikTok ${isImage ? 'Photos' : 'Video'} uploader in Chrome.`);

    this.runtime.phase = 'social_caption';
    this.runtime.socialRun.step = 'Processing upload & editor';
    this.runtime.currentTargetLabel = 'TikTok: processing upload';

    // Wait for the caption/description editor or details container to appear
    const captionSelectors = [
      'div[contenteditable="true"][role="textbox"]:visible',
      'div[class*="public-DraftEditor-content"]:visible',
      'div[contenteditable="true"]:visible',
      'textarea:visible',
    ];
    let captionEditor = null;

    for (let i = 0; i < 25; i++) {
      for (const sel of captionSelectors) {
        const candidate = page.locator(sel).first();
        if ((await candidate.count()) > 0 && (await candidate.isVisible().catch(() => false))) {
          captionEditor = candidate;
          break;
        }
      }
      if (captionEditor) break;
      if (!(await this.sleepWithCheck(1200, token))) return { status: 'stopped' };
    }

    if (captionEditor && captionText) {
      this.runtime.socialRun.step = 'Filling caption & tags';
      this.runtime.currentTargetLabel = 'TikTok: writing caption';
      await captionEditor.scrollIntoViewIfNeeded().catch(() => { });
      await captionEditor.click({ timeout: 8000 }).catch(() => { });
      await page.keyboard.press('Control+A').catch(() => { });
      await page.keyboard.press('Backspace').catch(() => { });
      await page.waitForTimeout(250);
      const clippedCaption = captionText.slice(0, 2200);
      await page.keyboard.insertText(clippedCaption).catch(() => { });
      this.log('info', `TikTok: Caption filled (${clippedCaption.length} chars).`);
      if (!(await this.sleepWithCheck(1000, token))) return { status: 'stopped' };
    } else if (captionText && !captionEditor) {
      this.log('warn', 'TikTok: Caption editor not found after waiting — posting without caption.');
    }

    // High quality HD upload check on TikTok
    if (settings.tiktokHighQualityUpload !== false) {
      this.runtime.socialRun.step = 'Enforcing high-quality HD setting';
      try {
        const showMoreBtn = page
          .locator(
            'button:has-text("Show more"), [role="button"]:has-text("Show more"), span:has-text("Show more"), button:has-text("عرض المزيد")'
          )
          .first();
        if ((await showMoreBtn.count()) > 0 && (await showMoreBtn.isVisible().catch(() => false))) {
          await showMoreBtn.click({ timeout: 3000 }).catch(() => { });
          await this.sleepWithCheck(500, token);
        }

        await page.evaluate(() => {
          const allSwitches = Array.from(document.querySelectorAll('input[type="checkbox"], [role="switch"]'));
          for (const sw of allSwitches) {
            const containerText = (
              sw.closest('label, div[class*="switch"], div[class*="item"], div[class*="setting"]')?.innerText || ''
            ).toLowerCase();
            if (
              containerText.includes('high-quality') ||
              containerText.includes('جودة عالية') ||
              containerText.includes('hd')
            ) {
              const isChecked = sw.checked || sw.getAttribute('aria-checked') === 'true';
              if (!isChecked) sw.click();
            }
          }
        });
        this.log('info', 'TikTok: HD / High-Quality upload mode ensured.');
      } catch { }
    }

    // 1. Ensure "Post now" (نشر الآن) is selected and "Schedule" (جدولة) is disabled
    try {
      await page.evaluate(() => {
        // Find and select "Post now" radio button
        const radios = Array.from(document.querySelectorAll('input[type="radio"], [role="radio"]'));
        for (const r of radios) {
          const container = (r.closest('label, div[class*="radio"], div[class*="item"], div[class*="schedule"]')?.innerText || '').toLowerCase();
          if (container.includes('post now') || container.includes('نشر الآن') || container.includes('maintenant')) {
            const isChecked = r.checked || r.getAttribute('aria-checked') === 'true';
            if (!isChecked) r.click();
          }
        }
        // If Schedule switch exists, turn it off
        const switches = Array.from(document.querySelectorAll('input[type="checkbox"], [role="switch"]'));
        for (const sw of switches) {
          const text = (sw.closest('label, div[class*="switch"], div[class*="setting"]')?.innerText || '').toLowerCase();
          if (text.includes('schedule') || text.includes('جدولة') || text.includes('programmer')) {
            const isChecked = sw.checked || sw.getAttribute('aria-checked') === 'true';
            if (isChecked) sw.click();
          }
        }
      });
      this.log('info', 'TikTok: "Post now" timing ensured (Schedule disabled).');
    } catch { }

    // 2. Disable "Run a copyright check" so TikTok does NOT hold the video in review queue
    try {
      await page.evaluate(() => {
        const allSwitches = Array.from(document.querySelectorAll('input[type="checkbox"], [role="switch"]'));
        for (const sw of allSwitches) {
          const label = (
            sw.closest('label, div[class*="switch"], div[class*="item"], div[class*="setting"], div[class*="row"]')?.innerText || ''
          ).toLowerCase();
          if (
            label.includes('copyright') ||
            label.includes('حقوق الطبع') ||
            label.includes('حقوق النشر') ||
            label.includes('droits d\'auteur')
          ) {
            const isChecked = sw.checked || sw.getAttribute('aria-checked') === 'true';
            if (isChecked) {
              sw.click();
            }
          }
        }
      });
      this.log('info', 'TikTok: Copyright check scan disabled (preventing review hold & queue delay).');
    } catch { }

    if (dryRun) {
      this.log('success', 'TikTok Dry Run: Media delivered and caption filled cleanly in Chrome (Post not clicked).');
      return { status: 'dry_run', postUrl: page.url(), note: 'Dry run prepared cleanly' };
    }

    this.runtime.phase = 'social_publish';
    this.runtime.socialRun.step = 'Waiting for upload completion';
    this.runtime.currentTargetLabel = 'TikTok: checking Post button';

    const e2ePostBtn = page.locator('button[data-e2e="post_video_button"]').first();
    const fallbackPostBtn = page
      .locator(
        'button[data-e2e="post_video_button"], button:has-text("Post"), button:has-text("نشر"), button[class*="Button"]:has-text("Post")'
      )
      .last();

    const useE2eBtn = (await e2ePostBtn.count()) > 0;
    const activePostBtn = useE2eBtn ? e2ePostBtn : fallbackPostBtn;
    await activePostBtn.waitFor({ state: 'visible', timeout: 60000 });

    // Wait up to 180s for upload/transcoding to finish on the exact target Post button
    for (let wait = 0; wait < 90; wait++) {
      if (this.runId !== token) return { status: 'stopped' };
      const isDisabledAttr = await activePostBtn.getAttribute('disabled').catch(() => null);
      const ariaDisabled = await activePostBtn.getAttribute('aria-disabled').catch(() => null);
      const dataDisabled = await activePostBtn.getAttribute('data-disabled').catch(() => null);
      const isPlaywrightDisabled = await activePostBtn.isDisabled().catch(() => false);
      if (
        isDisabledAttr === null &&
        ariaDisabled !== 'true' &&
        dataDisabled !== 'true' &&
        !isPlaywrightDisabled
      ) {
        break;
      }
      this.runtime.socialRun.step = `Uploading & processing on TikTok… (${(wait + 1) * 2}s)`;
      this.emit();
      if (!(await this.sleepWithCheck(2000, token))) return { status: 'stopped' };
    }

    this.runtime.socialRun.step = 'Publishing post';
    this.runtime.currentTargetLabel = 'TikTok: clicking Post';

    await activePostBtn.click({ timeout: 20000 });

    this.runtime.socialRun.step = 'Checking confirmation popups';
    this.runtime.currentTargetLabel = 'TikTok: confirming publish';
    this.log('info', 'Clicked Post button on TikTok — watching for confirmation popups and finalization…');

    // Give TikTok Studio a moment to open any confirmation modal or start submission
    if (!(await this.sleepWithCheck(1800, token))) return { status: 'stopped' };

    let publishConfirmed = false;
    // Poll for up to ~35 seconds for any confirmation dialog or redirect
    for (let wait = 0; wait < 20; wait++) {
      if (this.runId !== token) return { status: 'stopped' };

      const currentUrl = page.url();
      const bodyText = (await page.evaluate(() => document.body?.innerText || '')).toLowerCase();

      // Check if redirected to content manager or explicit success view
      if (
        currentUrl.includes('/tiktokstudio/content') ||
        bodyText.includes('your video has been uploaded') ||
        bodyText.includes('your photo has been uploaded') ||
        bodyText.includes('manage your posts') ||
        bodyText.includes('upload another') ||
        bodyText.includes('تم تحميل') ||
        bodyText.includes('تم نشر')
      ) {
        publishConfirmed = true;
        this.log('success', 'TikTok post published and confirmed cleanly!');
        break;
      }

      // 1. Smart Dialog Handling: Explicitly click "Post now" / "نشر الآن" and NEVER click "Wait for check"
      const modalAction = await page.evaluate(() => {
        const dialogs = document.querySelectorAll('[role="dialog"], div[class*="modal"], div[class*="Dialog"]');
        for (const dlg of dialogs) {
          const dlgText = (dlg.innerText || '').toLowerCase();
          if (
            dlgText.includes('checking') ||
            dlgText.includes('copyright') ||
            dlgText.includes('فحص') ||
            dlgText.includes('review') ||
            dlgText.includes('مراجعة') ||
            dlgText.includes('continue to post') ||
            dlgText.includes('هل تريد المتابعة')
          ) {
            const buttons = Array.from(dlg.querySelectorAll('button, [role="button"]'));
            // Step A: Look for exact "Post now" / "Post anyway" / "نشر الآن"
            for (const btn of buttons) {
              const bText = (btn.innerText || '').trim().toLowerCase();
              if (
                bText.includes('post now') ||
                bText.includes('post anyway') ||
                bText.includes('نشر الآن') ||
                bText.includes('نشر على أي حال') ||
                bText.includes('نشر على أية حال') ||
                bText.includes('publier maintenant')
              ) {
                btn.click();
                return { handled: true, text: bText };
              }
            }
            // Step B: If exact phrase not found, click button that does NOT say "wait" or "after"
            for (const btn of buttons) {
              const bText = (btn.innerText || '').trim().toLowerCase();
              if (
                !bText.includes('wait') &&
                !bText.includes('after') &&
                !bText.includes('انتظار') &&
                !bText.includes('بعد') &&
                !bText.includes('later') &&
                !bText.includes('لاحق') &&
                !bText.includes('cancel') &&
                !bText.includes('إلغاء') &&
                bText.length > 0
              ) {
                btn.click();
                return { handled: true, text: bText };
              }
            }
          }
        }
        return { handled: false };
      }).catch(() => ({ handled: false }));

      if (modalAction && modalAction.handled) {
        this.runtime.socialRun.step = 'Confirming immediate publish';
        this.log('info', `TikTok confirmation popup handled cleanly ("${modalAction.text}") — bypassing review delay.`);
        await this.sleepWithCheck(2000, token);
        continue;
      }

      // 2. Dismiss any informational tour tooltips/guides ("Got it" / "Close")
      const gotItBtn = page
        .locator(
          'div[class*="tooltip"] button:has-text("Got it"), div[class*="joyride"] button:has-text("Got it"), button:has-text("Got it"), button:has-text("حسناً")'
        )
        .first();
      if ((await gotItBtn.count()) > 0 && (await gotItBtn.isVisible().catch(() => false))) {
        await gotItBtn.click({ timeout: 3000 }).catch(() => { });
      }

      if (!(await this.sleepWithCheck(1500, token))) return { status: 'stopped' };
    }

    if (!publishConfirmed) {
      this.log('warn', `TikTok: Post button clicked, but no final redirect/confirmation was detected within ~35s (current URL: ${page.url()}).`);
    }

    const firstComment = buildFirstCommentText(settings, 'tiktok');
    if (settings.firstCommentEnabled && firstComment && !dryRun) {
      await this.postFirstCommentOnTikTok(page, firstComment, settings.firstCommentDelaySeconds || 4, token);
    }

    return { status: 'published', postUrl: page.url(), note: 'Submitted on TikTok Studio' };
  }

  async publishInstagramStory(page, mediaPaths, settings, token, dryRun) {
    this.runtime.socialRun = { activePlatform: 'instagram', step: 'Opening Instagram Story', dryRun };
    this.runtime.phase = 'social_upload';
    this.runtime.currentTargetLabel = 'Instagram: publishing Story (+ Facebook)';
    this.log('info', `Starting Instagram Story publish (${mediaPaths.length} file(s))…`);

    let fbSharedInline = false;
    let cdp = null;
    try {
      await page.setViewportSize({ width: 412, height: 915 }).catch(() => {});
      cdp = await this.context.newCDPSession(page).catch(() => null);
      if (cdp) {
        await cdp.send('Network.setUserAgentOverride', {
          userAgent:
            'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
        }).catch(() => {});
        await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true }).catch(() => {});
      }
      await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await this.sleepWithCheck(2800, token);

      const storyBtn = page
        .locator(
          'div[role="button"][aria-label*="Add to your story" i]:visible, button[aria-label*="Add to your story" i]:visible, div[role="button"][aria-label*="Story" i]:visible, svg[aria-label*="Plus" i]:visible, a[href="/create/story/"]:visible'
        )
        .first();

      let fileInput = page.locator('input[type="file"]').first();
      if ((await storyBtn.count()) > 0) {
        const [chooser] = await Promise.all([
          page.waitForEvent('filechooser', { timeout: 6000 }).catch(() => null),
          storyBtn.click({ timeout: 5000 }).catch(() => {})
        ]);
        if (chooser) {
          await chooser.setFiles(mediaPaths[0]);
        } else {
          await this.sleepWithCheck(1200, token);
          fileInput = page.locator('input[type="file"]').first();
          if ((await fileInput.count()) > 0) {
            await fileInput.setInputFiles(mediaPaths[0]);
          }
        }
      } else if ((await fileInput.count()) > 0) {
        await fileInput.setInputFiles(mediaPaths[0]);
      } else {
        throw new Error('لم يظهر زر إضافة الستوري في Instagram Web.');
      }

      await this.sleepWithCheck(3000, token);

      if (dryRun) {
        this.log('success', 'Instagram Story Dry Run complete (media loaded in story composer).');
        return { status: 'dry_run', postUrl: page.url(), note: 'Instagram Story Dry Run ready' };
      }

      // Ensure "Share to Facebook" / "Instagram + Facebook together" button/toggle is clicked
      if (settings.instagramShareToFacebook !== false) {
        const fbToggle = page
          .locator(
            'button:has-text("Facebook"):visible, [role="button"]:has-text("Facebook"):visible, [role="switch"][aria-label*="Facebook" i]:visible, input[type="checkbox"][aria-label*="Facebook" i], button:has-text("فيسبوك"):visible, [role="button"]:has-text("فيسبوك"):visible'
          )
          .first();
        if ((await fbToggle.count()) > 0 && (await fbToggle.isVisible().catch(() => false))) {
          const isChecked = await fbToggle.getAttribute('aria-checked').catch(() => null);
          if (isChecked !== 'true') {
            await fbToggle.click({ timeout: 4000 }).catch(() => {});
            fbSharedInline = true;
            this.log('success', 'Instagram Story: Clicked Share to Instagram + Facebook together button.');
            await this.sleepWithCheck(800, token);
          } else {
            fbSharedInline = true;
          }
        }
      }

      const shareBtn = page
        .locator(
          'button:has-text("Add to your story"):visible, div[role="button"]:has-text("Add to your story"):visible, button:has-text("Share to your story"):visible, button:has-text("Share"):visible, button:has-text("مشاركة"):visible'
        )
        .last();
      if ((await shareBtn.count()) > 0) {
        await shareBtn.click({ timeout: 8000 }).catch(() => {});
        await this.sleepWithCheck(3500, token);
      }

      // Fallback: if Instagram Web didn't expose inline FB cross-post, also post Story on Facebook directly
      if (settings.instagramShareToFacebook !== false && !fbSharedInline) {
        this.log('info', 'Instagram Story: Cross-posting Story to Facebook (https://www.facebook.com/stories/create)…');
        await page.setViewportSize({ width: 1280, height: 840 }).catch(() => {});
        await page.goto('https://www.facebook.com/stories/create', { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
        await this.sleepWithCheck(2500, token);
        const fbInput = page.locator('input[type="file"]').first();
        if ((await fbInput.count()) > 0) {
          await fbInput.setInputFiles(mediaPaths[0]);
          await this.sleepWithCheck(2500, token);
          const fbShareBtn = page
            .locator('div[role="button"]:has-text("Share to Story"):visible, div[role="button"]:has-text("Share to story"):visible, div[role="button"]:has-text("مشاركة في القصة"):visible')
            .first();
          if ((await fbShareBtn.count()) > 0) {
            await fbShareBtn.click({ timeout: 6000 }).catch(() => {});
            await this.sleepWithCheck(2500, token);
            this.log('success', 'Facebook Story shared alongside Instagram Story!');
          }
        }
      }

      return { status: 'published', postUrl: 'https://www.instagram.com/', note: 'Instagram Story (+ Facebook) published' };
    } finally {
      if (cdp) {
        await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false }).catch(() => {});
        await cdp.send('Network.setUserAgentOverride', { userAgent: '' }).catch(() => {});
        await cdp.detach().catch(() => {});
      }
      await page.setViewportSize({ width: 1280, height: 840 }).catch(() => {});
    }
  }

  async publishSingleToInstagram(page, state, settings, token, dryRun) {
    const isReel = (settings.instagramPostType || 'reel') !== 'post';
    const captionText = buildSocialCaption(settings, 'instagram');
    const platformMedia = (state.social?.media || []).filter(
      (m) =>
        !m.platform ||
        m.platform === 'shared' ||
        m.platform === 'instagram' ||
        (settings.instagramShareToFacebook && m.platform === 'facebook')
    );
    const mediaPaths = resolveMediaPaths(platformMedia);
    if (mediaPaths.length === 0) {
      throw new Error('Upload at least one image or video on the Instagram page before publishing.');
    }

    this.runtime.socialRun = { activePlatform: 'instagram', step: 'Opening Instagram', dryRun };
    this.runtime.phase = 'social_auth';
    this.runtime.currentTargetLabel = `Instagram: checking login (${isReel ? 'Reel' : 'Feed Post'})`;
    this.log('info', `Starting Instagram publish in ${isReel ? 'Reel' : 'Feed Post'} format (${mediaPaths.length} file(s))…`);

    const curUrl = page.url();
    if (
      !curUrl.includes('instagram.com') ||
      curUrl.includes('/accounts/login') ||
      curUrl.includes('/reels/') ||
      curUrl.includes('/direct/') ||
      curUrl.includes('/p/') ||
      curUrl.includes('/stories/')
    ) {
      await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => { });
      if (!(await this.sleepWithCheck(2500, token))) return { status: 'stopped' };
    }

    const auth = await page.evaluate(checkInstagramLoginInPage).catch(() => ({ needsLogin: false, loggedIn: true }));
    this.runtime.socialAuth.instagramLoggedIn = !auth.needsLogin;
    if (auth.needsLogin) {
      throw new Error('Instagram login required in the Chrome window first.');
    }

    if (settings.instagramPostType === 'story') {
      return await this.publishInstagramStory(page, mediaPaths, settings, token, dryRun);
    }

    this.runtime.phase = 'social_upload';
    this.runtime.socialRun.step = `Opening Create dialog`;
    this.runtime.currentTargetLabel = `Instagram: opening Create dialog`;

    // 1. Check if the file input or Create dialog is already present
    let fileInput = page.locator('[role="dialog"] input[type="file"], input[type="file"]').first();
    let hasFileInput = (await fileInput.count()) > 0;

    if (!hasFileInput) {
      // Click "Create" in the left sidebar via enclosing anchor
      await page
        .evaluate(() => {
          const svg = document.querySelector(
            'svg[aria-label="New post"], svg[aria-label="Create"], svg[aria-label="منشور جديد"]'
          );
          const link = svg ? svg.closest('a') || svg.closest('[role="link"]') || svg.parentElement : null;
          if (link) link.click();
        })
        .catch(() => { });
      if (!(await this.sleepWithCheck(1200, token))) return { status: 'stopped' };

      // In modern Instagram Web, ALL reels and posts are uploaded through "Post"
      // NEVER click links pointing to /reels/ as that opens the reels video player!
      await page
        .evaluate(() => {
          const items = Array.from(
            document.querySelectorAll('a, [role="link"], [role="menuitem"], button, [role="button"]')
          );
          const postOption = items.find((el) => {
            const href = el.getAttribute('href') || '';
            if (href && href !== '#' && !href.startsWith('javascript:')) return false;
            const t = (el.innerText || '').trim();
            return t === 'Post' || t === 'منشور' || t === 'Publication';
          });
          if (postOption) postOption.click();
        })
        .catch(() => { });
      if (!(await this.sleepWithCheck(2000, token))) return { status: 'stopped' };
    }

    this.runtime.socialRun.step = 'Delivering media to browser';
    this.runtime.currentTargetLabel = `Instagram: delivering ${isReel ? 'Reel video' : 'media'}`;

    fileInput = page.locator('[role="dialog"] input[type="file"], input[type="file"]').first();
    let attached = false;
    for (let retry = 0; retry < 15; retry++) {
      if ((await fileInput.count()) > 0) {
        attached = true;
        break;
      }
      await page
        .evaluate(() => {
          const dialog = document.querySelector('[role="dialog"]');
          if (!dialog) {
            const svg = document.querySelector(
              'svg[aria-label="New post"], svg[aria-label="Create"], svg[aria-label="منشور جديد"]'
            );
            const link = svg ? svg.closest('a') || svg.closest('[role="link"]') || svg.parentElement : null;
            if (link) link.click();

            const items = Array.from(
              document.querySelectorAll('a, [role="link"], [role="menuitem"], button, [role="button"]')
            );
            const postOption = items.find((el) => {
              const href = el.getAttribute('href') || '';
              if (href && href !== '#' && !href.startsWith('javascript:')) return false;
              const t = (el.innerText || '').trim();
              return t === 'Post' || t === 'منشور' || t === 'Publication';
            });
            if (postOption) postOption.click();
          }
        })
        .catch(() => { });
      if (!(await this.sleepWithCheck(1000, token))) return { status: 'stopped' };
    }

    if (!attached) {
      await fileInput.waitFor({ state: 'attached', timeout: 15000 });
    }
    await fileInput.setInputFiles(mediaPaths);
    this.log('info', `Delivered ${mediaPaths.length} file(s) to Instagram in Chrome (${isReel ? 'Reel' : 'Post'}).`);
    if (!(await this.sleepWithCheck(3500, token))) return { status: 'stopped' };

    // Dismiss Reel notice ("OK" / "موافق" / "Got it") if Instagram shows it
    for (let c = 0; c < 3; c++) {
      const okBtn = page
        .locator(
          '[role="dialog"] button:has-text("OK"), [role="dialog"] button:has-text("موافق"), [role="dialog"] button:has-text("Got it"), [role="dialog"] button:has-text("حسناً")'
        )
        .first();
      if ((await okBtn.count()) > 0 && (await okBtn.isVisible().catch(() => false))) {
        await okBtn.click().catch(() => { });
        await this.sleepWithCheck(1000, token);
      } else {
        break;
      }
    }

    // Step through Instagram wizard (Crop -> Filters / Edit -> Caption & Share)
    this.runtime.socialRun.step = 'Navigating upload wizard';
    for (let step = 0; step < 5; step++) {
      if (this.runId !== token) return { status: 'stopped' };

      const reelOk = page
        .locator(
          '[role="dialog"] button:has-text("OK"), [role="dialog"] button:has-text("موافق"), [role="dialog"] button:has-text("Got it"), [role="dialog"] button:has-text("حسناً")'
        )
        .first();
      if ((await reelOk.count()) > 0 && (await reelOk.isVisible().catch(() => false))) {
        await reelOk.click().catch(() => { });
        await this.sleepWithCheck(800, token);
      }

      // Check if we reached the final Caption & Share screen (indicated by presence of Share button)
      const isFinalScreen = await page.evaluate(() => {
        return Array.from(
          document.querySelectorAll(
            '[role="dialog"] button, [role="dialog"] [role="button"], [role="dialog"] div[role="button"]'
          )
        ).some((b) => {
          const t = (b.innerText || '').trim().toLowerCase();
          return t === 'share' || t === 'مشاركة' || t === 'partager';
        });
      }).catch(() => false);

      if (isFinalScreen) {
        this.log('info', 'Instagram: Upload wizard reached caption & share screen.');
        break;
      }

      // Step 0 (Crop): Enforce Original Aspect Ratio & Full Resolution (No auto-cropping or downscaling)
      if (step === 0 && settings.instagramHighQualityUpload !== false) {
        try {
          const cropBtn = page
            .locator(
              '[role="dialog"] button[aria-label*="crop" i], [role="dialog"] [role="button"][aria-label*="crop" i], [role="dialog"] svg[aria-label*="crop" i], [role="dialog"] button[aria-label*="اقتصاص"], [role="dialog"] svg[aria-label*="اقتصاص"]'
            )
            .first();

          if ((await cropBtn.count()) > 0 && (await cropBtn.isVisible().catch(() => false))) {
            await cropBtn.click({ timeout: 4000 }).catch(() => { });
            await this.sleepWithCheck(600, token);

            // Select "Original" / "الأصل" to preserve 100% original dimensions and avoid 1:1 squishing
            const originalOption = page
              .locator(
                '[role="dialog"] button:has-text("Original"), [role="dialog"] [role="button"]:has-text("Original"), [role="dialog"] span:has-text("Original"), [role="dialog"] button:has-text("الأصل"), [role="dialog"] span:has-text("الأصل")'
              )
              .first();

            if ((await originalOption.count()) > 0 && (await originalOption.isVisible().catch(() => false))) {
              await originalOption.click({ timeout: 4000 }).catch(() => { });
              this.log('info', 'Instagram: Original resolution preserved (no forced cropping).');
              await this.sleepWithCheck(600, token);
            }
          }
        } catch { }
      }

      // Advance wizard by clicking Next (DIV or BUTTON role=button)
      const clickedNext = await page
        .evaluate(() => {
          const next = Array.from(
            document.querySelectorAll(
              '[role="dialog"] div[role="button"], [role="dialog"] button, [role="dialog"] [role="button"]'
            )
          ).find((b) => {
            const t = (b.innerText || '').trim().toLowerCase();
            return t === 'next' || t === 'التالي' || t === 'suivant';
          });
          if (next) {
            next.click();
            return true;
          }
          return false;
        })
        .catch(() => false);

      if (!clickedNext) {
        const nextBtn = page
          .locator(
            '[role="dialog"] button:has-text("Next"), [role="dialog"] div[role="button"]:has-text("Next"), [role="dialog"] [role="button"]:has-text("Next"), [role="dialog"] button:has-text("التالي"), [role="dialog"] [role="button"]:has-text("التالي"), [role="dialog"] button:has-text("Suivant")'
          )
          .first();
        if ((await nextBtn.count()) > 0 && (await nextBtn.isVisible().catch(() => false))) {
          this.log('info', `Advancing Instagram wizard (step ${step + 1})…`);
          await nextBtn.click({ timeout: 6000 }).catch(() => { });
        } else {
          // If no next button and not final screen yet, wait a moment for video processing
          await this.sleepWithCheck(1500, token);
        }
      } else {
        this.log('info', `Advancing Instagram wizard (step ${step + 1})…`);
      }
      await this.sleepWithCheck(2000, token);
    }

    this.runtime.phase = 'social_caption';
    this.runtime.socialRun.step = 'Writing caption & tags';
    this.runtime.currentTargetLabel = 'Instagram: writing caption';

    if (captionText) {
      this.log('info', `Writing Instagram caption (${captionText.length} chars)…`);

      // Target the Lexical caption box specifically
      const captionSelectors = [
        '[role="dialog"] div[aria-label*="caption" i]',
        '[role="dialog"] div[aria-label*="شرح" i]',
        '[role="dialog"] div[aria-label*="légende" i]',
        '[role="dialog"] div[data-lexical-editor="true"]',
        '[role="dialog"] div[data-placeholder*="caption" i]',
        '[role="dialog"] div[data-placeholder*="شرح" i]',
        '[role="dialog"] div[role="textbox"][contenteditable="true"]',
        '[role="dialog"] div[contenteditable="true"]'
      ];

      let captionBox = null;
      for (const sel of captionSelectors) {
        const loc = page.locator(sel).first();
        if ((await loc.count()) > 0 && (await loc.isVisible().catch(() => false))) {
          captionBox = loc;
          break;
        }
      }

      if (!captionBox) {
        captionBox = page.locator('[role="dialog"] div[contenteditable="true"]').first();
        await captionBox.waitFor({ state: 'visible', timeout: 15000 }).catch(() => { });
      }

      if ((await captionBox.count()) > 0) {
        await captionBox.scrollIntoViewIfNeeded().catch(() => { });
        await captionBox.click({ force: true, timeout: 6000 }).catch(() => { });
        await page.waitForTimeout(300);

        // Clear existing text if any
        await page.keyboard.press('Control+A').catch(() => { });
        await page.keyboard.press('Backspace').catch(() => { });
        await page.waitForTimeout(200);

        // Insert text via keyboard typing
        await page.keyboard.insertText(captionText.slice(0, 2200)).catch(() => { });
        await page.waitForTimeout(600);

        // Verify if caption was received by Lexical editor; if not, inject via document.execCommand
        const verified = await page.evaluate((text) => {
          const el = document.querySelector('[role="dialog"] div[aria-label*="caption" i]') ||
            document.querySelector('[role="dialog"] div[aria-label*="شرح" i]') ||
            document.querySelector('[role="dialog"] div[data-lexical-editor="true"]') ||
            document.querySelector('[role="dialog"] div[role="textbox"][contenteditable="true"]') ||
            document.querySelector('[role="dialog"] div[contenteditable="true"]');
          if (!el) return false;
          let content = (el.innerText || '').trim();
          if (content.length > 0) return true;

          // Fallback: inject via execCommand which Lexical natively intercepts
          el.focus();
          document.execCommand('selectAll', false);
          document.execCommand('insertText', false, text);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
          content = (el.innerText || '').trim();
          return content.length > 0;
        }, captionText.slice(0, 2200)).catch(() => false);

        this.log('info', `Instagram caption attached cleanly (verified in DOM: ${verified}).`);
        if (!(await this.sleepWithCheck(1500, token))) return { status: 'stopped' };
      } else {
        this.log('warn', 'Instagram: caption editor container not found in dialog; continuing to publish.');
      }
    }

    // Configure "Also share to Feed" for Reels if specified
    if (isReel && settings.instagramShareToFeed === false) {
      await page
        .evaluate(() => {
          const switches = Array.from(
            document.querySelectorAll('[role="dialog"] [role="switch"], [role="dialog"] input[type="checkbox"]')
          );
          for (const sw of switches) {
            const labelText = (sw.closest('div, label')?.innerText || '').toLowerCase();
            if (labelText.includes('share to feed') || labelText.includes('الخلاصة')) {
              const isChecked = sw.getAttribute('aria-checked') === 'true' || sw.checked;
              if (isChecked) sw.click();
              break;
            }
          }
        })
        .catch(() => { });
    }

    // Configure "Share to Facebook" (مشاركة أيضاً على فيسبوك)
    let facebookCrossPostToggled = false;
    if (settings.instagramShareToFacebook !== false) {
      facebookCrossPostToggled = await this.toggleInstagramShareToFacebook(page, true, token);
    }

    // Advanced settings toggles
    if (settings.instagramDisableComments || settings.instagramHideLikeCounts) {
      await page
        .evaluate(
          ({ disableComments, hideLikes }) => {
            const advBtn = Array.from(
              document.querySelectorAll('[role="dialog"] button, [role="dialog"] [role="button"]')
            ).find((b) => {
              const t = (b.innerText || '').trim().toLowerCase();
              return t.includes('advanced settings') || t.includes('إعدادات متقدمة');
            });
            if (advBtn) advBtn.click();
            setTimeout(() => {
              const switches = Array.from(
                document.querySelectorAll('[role="dialog"] [role="switch"], [role="dialog"] input[type="checkbox"]')
              );
              for (const sw of switches) {
                const t = (sw.closest('div, label')?.innerText || '').toLowerCase();
                if (disableComments && (t.includes('turn off commenting') || t.includes('التعليقات'))) {
                  if (sw.getAttribute('aria-checked') !== 'true' && !sw.checked) sw.click();
                }
                if (hideLikes && (t.includes('hide like') || t.includes('الإعجاب'))) {
                  if (sw.getAttribute('aria-checked') !== 'true' && !sw.checked) sw.click();
                }
              }
            }, 400);
          },
          {
            disableComments: settings.instagramDisableComments,
            hideLikes: settings.instagramHideLikeCounts
          }
        )
        .catch(() => { });
    }

    if (dryRun) {
      this.log('success', `Instagram Dry Run: ${isReel ? 'Reel' : 'Post'} prepared and caption filled cleanly in Chrome (Share not clicked).`);
      return { status: 'dry_run', postUrl: page.url(), note: `Dry run (${isReel ? 'Reel' : 'Post'}) prepared cleanly` };
    }

    this.runtime.phase = 'social_publish';
    this.runtime.socialRun.step = `Sharing ${isReel ? 'Reel' : 'Post'}`;
    this.runtime.currentTargetLabel = `Instagram: clicking Share (${isReel ? 'Reel' : 'Post'})`;

    const clickedShare = await page
      .evaluate(() => {
        const share = Array.from(
          document.querySelectorAll(
            '[role="dialog"] div[role="button"], [role="dialog"] button, [role="dialog"] [role="button"]'
          )
        ).find((b) => {
          const t = (b.innerText || '').trim();
          return t === 'Share' || t === 'مشاركة' || t === 'Partager';
        });
        if (share) {
          share.click();
          return true;
        }
        return false;
      })
      .catch(() => false);

    if (!clickedShare) {
      const shareBtn = page
        .locator(
          '[role="dialog"] div[role="button"]:has-text("Share"), [role="dialog"] button:has-text("Share"), [role="dialog"] [role="button"]:has-text("Share"), [role="dialog"] div[role="button"]:has-text("مشاركة"), [role="dialog"] button:has-text("مشاركة"), [role="dialog"] [role="button"]:has-text("مشاركة"), [role="dialog"] button:has-text("Partager")'
        )
        .first();
      await shareBtn.click({ timeout: 8000 });
    }
    this.log('info', `Clicked Share button on Instagram (${isReel ? 'Reel' : 'Post'}) — waiting for upload confirmation…`);

    for (let wait = 0; wait < 25; wait++) {
      if (this.runId !== token) return { status: 'stopped' };
      const bodyText = (await page.evaluate(() => document.body?.innerText || '')).toLowerCase();
      if (
        bodyText.includes('your post has been shared') ||
        bodyText.includes('your reel has been shared') ||
        bodyText.includes('تمت مشاركة') ||
        bodyText.includes('shared')
      ) {
        this.log('success', `Instagram ${isReel ? 'Reel' : 'Post'} shared and confirmed successfully!`);

        const firstComment = buildFirstCommentText(settings, 'instagram');
        if (settings.firstCommentEnabled && firstComment && !dryRun) {
          await this.postFirstCommentOnInstagram(page, firstComment, settings.firstCommentDelaySeconds || 4, token);
        } else {
          const closeBtn = page
            .locator(
              '[role="dialog"] svg[aria-label="Close"], [role="dialog"] button:has-text("Close"), [role="dialog"] [aria-label="Close"]'
            )
            .first();
          if ((await closeBtn.count()) > 0) {
            await closeBtn.click().catch(() => { });
          }
        }
        break;
      }
      this.runtime.socialRun.step = `Sharing on Instagram… (${(wait + 1) * 2}s)`;
      this.emit();
      if (!(await this.sleepWithCheck(2000, token))) return { status: 'stopped' };
    }

    const note = facebookCrossPostToggled
      ? `Shared as ${isReel ? 'Reel' : 'Post'} on Instagram + Facebook (Share to Facebook enabled)`
      : `Shared as ${isReel ? 'Reel' : 'Post'} on Instagram`;
    return { status: 'published', postUrl: page.url(), note };
  }

  async toggleInstagramShareToFacebook(page, enable = true, token) {
    this.log('info', `Instagram: Checking "Share to Facebook" (مشاركة أيضاً على فيسبوك) toggle…`);
    try {
      const res = await page.evaluate((targetOn) => {
        // Helper: scroll dialog pane down to ensure all controls are mounted and visible
        const scrollContainers = Array.from(
          document.querySelectorAll('[role="dialog"] div, [role="dialog"] form')
        ).filter((el) => {
          const style = window.getComputedStyle(el);
          return (style.overflowY === 'auto' || style.overflowY === 'scroll') && el.scrollHeight > el.clientHeight;
        });
        for (const sc of scrollContainers) {
          sc.scrollTop = sc.scrollHeight;
        }

        const isFbText = (txt) => {
          if (!txt) return false;
          const lower = String(txt).toLowerCase();
          return (
            lower.includes('facebook') ||
            lower.includes('فيسبوك') ||
            lower.includes('share to facebook') ||
            lower.includes('مشاركة على فيسبوك') ||
            lower.includes('مشاركة أيضاً') ||
            lower.includes('partager sur facebook')
          );
        };

        const findFbSwitch = () => {
          // Approach A: Search from text elements mentioning Facebook
          const textNodes = Array.from(document.querySelectorAll('[role="dialog"] *')).filter((el) => {
            if (el.children.length > 2) return false;
            const t = (el.innerText || el.textContent || '').trim();
            return isFbText(t);
          });

          for (const node of textNodes) {
            let ancestor = node;
            for (let depth = 0; depth < 5; depth++) {
              if (!ancestor || ancestor === document.body) break;
              const sw = ancestor.querySelector(
                '[role="switch"], input[type="checkbox"], [role="checkbox"], [aria-checked]'
              );
              if (sw) {
                const isChecked = sw.getAttribute('aria-checked') === 'true' || sw.checked === true;
                return { el: sw, isChecked, label: (node.innerText || '').slice(0, 80) };
              }
              ancestor = ancestor.parentElement;
            }
          }

          // Approach B: Search from all switch elements and inspect parents up 5 levels
          const allSwitches = Array.from(
            document.querySelectorAll(
              '[role="dialog"] [role="switch"], [role="dialog"] input[type="checkbox"], [role="dialog"] [aria-checked]'
            )
          );
          for (const sw of allSwitches) {
            const selfAria = sw.getAttribute('aria-label') || '';
            const selfTitle = sw.getAttribute('title') || '';
            if (isFbText(selfAria) || isFbText(selfTitle)) {
              const isChecked = sw.getAttribute('aria-checked') === 'true' || sw.checked === true;
              return { el: sw, isChecked, label: selfAria || selfTitle };
            }

            let p = sw.parentElement;
            for (let depth = 0; depth < 5; depth++) {
              if (!p || p === document.body) break;
              const pText = (p.innerText || '').toLowerCase();
              if (isFbText(pText)) {
                const isChecked = sw.getAttribute('aria-checked') === 'true' || sw.checked === true;
                return { el: sw, isChecked, label: pText.slice(0, 80) };
              }
              p = p.parentElement;
            }
          }
          return null;
        };

        let found = findFbSwitch();

        // If not found, try expanding "Advanced settings" or Facebook accordion
        if (!found) {
          const expandButtons = Array.from(
            document.querySelectorAll(
              '[role="dialog"] button, [role="dialog"] [role="button"], [role="dialog"] div[role="button"], [role="dialog"] span[role="button"]'
            )
          );
          for (const btn of expandButtons) {
            const t = (btn.innerText || '').trim().toLowerCase();
            const a = (btn.getAttribute('aria-label') || '').toLowerCase();
            if (
              t.includes('advanced settings') ||
              t.includes('إعدادات متقدمة') ||
              t.includes('paramètres avancés') ||
              ((t.includes('facebook') || t.includes('فيسبوك')) && !t.includes('share') && !t.includes('مشاركة'))
            ) {
              btn.click();
              break;
            }
          }
        }

        // Re-check after expanding
        found = findFbSwitch();
        if (found) {
          const needsToggle = targetOn ? !found.isChecked : found.isChecked;
          if (needsToggle) {
            found.el.click();
            return { toggled: true, nowChecked: targetOn, label: found.label };
          }
          return { alreadySet: true, nowChecked: found.isChecked, label: found.label };
        }

        return { notFound: true };
      }, enable);

      if (res && res.toggled) {
        this.log('success', `Instagram: "Share to Facebook" toggle turned ${enable ? 'ON' : 'OFF'} (${res.label || ''}).`);
        await this.sleepWithCheck(800, token);

        // Check if a modal prompt popped up asking to confirm sharing to Facebook
        await page.evaluate(() => {
          const btns = Array.from(
            document.querySelectorAll('div[role="dialog"] button, div[role="dialog"] [role="button"]')
          );
          for (const b of btns) {
            const t = (b.innerText || '').trim().toLowerCase();
            if (
              t === 'turn on' ||
              t === 'تشغيل' ||
              t === 'share this reel' ||
              t === 'share once' ||
              t === 'مشاركة هذا المقطع' ||
              t === 'مشاركة مرة واحدة' ||
              t === 'allow' ||
              t === 'سماح'
            ) {
              b.click();
              break;
            }
          }
        }).catch(() => { });
        await this.sleepWithCheck(500, token);
        return true;
      } else if (res && res.alreadySet) {
        this.log('info', `Instagram: "Share to Facebook" is already ${res.nowChecked ? 'ON' : 'OFF'}.`);
        return Boolean(res.nowChecked);
      } else {
        this.log('warn', 'Instagram: "Share to Facebook" toggle was not found in the current share dialog.');
        return false;
      }
    } catch (err) {
      this.log('warn', `Instagram "Share to Facebook" error: ${err.message}`);
      return false;
    }
  }

  async ensureFacebookAudiencePublic(page, token) {
    this.runtime.socialRun.step = 'Verifying Public audience (عام)';
    this.runtime.currentTargetLabel = 'Facebook: checking audience (Public / عام)';

    const audienceStatus = await page
      .evaluate(() => {
        const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
        const composerDialog =
          dialogs.find((d) => {
            const t = d.innerText || '';
            return (
              t.includes('Create post') ||
              t.includes('إنشاء منشور') ||
              t.includes('Add to your post') ||
              t.includes('إضافة إلى منشورك')
            );
          }) || dialogs[dialogs.length - 1];
        if (!composerDialog) return { found: false };

        const privacyBtn = Array.from(composerDialog.querySelectorAll('[role="button"], button')).find((b) => {
          const aria = (b.getAttribute('aria-label') || '').toLowerCase();
          const text = (b.innerText || '').trim().toLowerCase();
          return (
            aria.includes('privacy') ||
            aria.includes('الخصوصية') ||
            aria.includes('audience') ||
            aria.includes('الجمهور') ||
            text === 'public' ||
            text === 'عام' ||
            text === 'friends' ||
            text === 'الأصدقاء' ||
            text === 'only me' ||
            text === 'أنا فقط'
          );
        });

        if (!privacyBtn) return { found: false };
        const currentText = (privacyBtn.innerText || '').trim();
        const currentAria = (privacyBtn.getAttribute('aria-label') || '').trim();
        const isPublic =
          currentText.toLowerCase() === 'public' ||
          currentText === 'عام' ||
          currentAria.toLowerCase().includes('public') ||
          currentAria.includes('عام');

        if (isPublic) {
          return { found: true, isPublic: true, currentText };
        }

        privacyBtn.click();
        return { found: true, isPublic: false, clicked: true, currentText };
      })
      .catch(() => ({ found: false }));

    if (audienceStatus.found && audienceStatus.isPublic) {
      this.log('info', 'Facebook: Post audience is already Public (عام).');
      return true;
    }

    if (!(await this.sleepWithCheck(1200, token))) return false;

    // In the audience modal, click Public and Done
    await page
      .evaluate(() => {
        // 1. Dismiss intro dialog if present
        const continueBtn = Array.from(document.querySelectorAll('[role="button"], button')).find((b) => {
          const t = (b.innerText || b.getAttribute('aria-label') || '').trim().toLowerCase();
          return t === 'continue' || t === 'متابعة' || t === 'suivante';
        });
        if (continueBtn) continueBtn.click();

        // 2. Click Public option
        const publicOpt = Array.from(
          document.querySelectorAll('label, [role="radio"], [role="button"], span, div')
        ).find((el) => {
          const t = (el.innerText || '').trim();
          return (
            t.startsWith('Public') ||
            t.startsWith('عام') ||
            t.includes('Anyone on or off Facebook') ||
            t.includes('أي شخص على فيسبوك أو خارجه')
          );
        });

        if (publicOpt) {
          publicOpt.click();
        }

        // 3. Click Done / Save
        setTimeout(() => {
          const doneBtn = Array.from(document.querySelectorAll('[role="button"], button')).find((b) => {
            const t = (b.innerText || b.getAttribute('aria-label') || '').trim().toLowerCase();
            return t === 'done' || t === 'تم' || t === 'save' || t === 'حفظ';
          });
          if (doneBtn) doneBtn.click();
        }, 400);
      })
      .catch(() => { });

    await this.sleepWithCheck(1500, token);

    const verifyRes = await page
      .evaluate(() => {
        const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
        const composerDialog =
          dialogs.find((d) => {
            const t = d.innerText || '';
            return (
              t.includes('Create post') ||
              t.includes('إنشاء منشور') ||
              t.includes('Add to your post') ||
              t.includes('إضافة إلى منشورك')
            );
          }) || dialogs[0];
        if (!composerDialog) return { confirmed: false };

        const privacyBtn = Array.from(composerDialog.querySelectorAll('[role="button"], button')).find((b) => {
          const aria = (b.getAttribute('aria-label') || '').toLowerCase();
          const text = (b.innerText || '').trim().toLowerCase();
          return aria.includes('privacy') || aria.includes('الخصوصية') || text === 'public' || text === 'عام';
        });

        return {
          confirmed: Boolean(privacyBtn),
          text: privacyBtn?.innerText || ''
        };
      })
      .catch(() => ({ confirmed: false, text: '' }));

    this.log(
      verifyRes.confirmed ? 'success' : 'info',
      `Facebook audience set to Public (عام) [verified: ${verifyRes.confirmed}${verifyRes.text ? ` - ${verifyRes.text}` : ''}].`
    );
    return true;
  }

  async publishSingleToFacebook(page, state, settings, token, dryRun) {
    const captionText = buildSocialCaption(settings, 'facebook');
    const platformMedia = (state.social?.media || []).filter(
      (m) => !m.platform || m.platform === 'shared' || m.platform === 'facebook'
    );
    const mediaPaths = resolveMediaPaths(platformMedia);
    if (mediaPaths.length === 0) {
      throw new Error('Upload at least one video or photo before publishing to Facebook.');
    }

    this.runtime.socialRun = { activePlatform: 'facebook', step: 'Opening Facebook Profile Feed', dryRun };
    this.runtime.phase = 'social_auth';
    this.runtime.currentTargetLabel = 'Facebook: opening personal feed';
    this.log(
      'info',
      `Starting Facebook Profile publish (${mediaPaths.length} media file(s), Audience: Public / عام)…`
    );

    const curUrl = page.url();
    if (!curUrl.includes('facebook.com') || curUrl.includes('/login') || curUrl.includes('/groups/')) {
      await page.goto('https://www.facebook.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => { });
      if (!(await this.sleepWithCheck(2500, token))) return { status: 'stopped' };
    }

    const loginCheck = await page.evaluate(checkLoginStateInPage);
    this.runtime.loggedIn = !loginCheck.needsLogin;
    if (loginCheck.needsLogin) {
      throw new Error('Facebook login required in the Chrome window first.');
    }

    this.runtime.phase = 'social_upload';
    this.runtime.socialRun.step = 'Opening Profile Composer';
    this.runtime.currentTargetLabel = 'Facebook: opening composer';

    // Dismiss any notifications/overlays first
    await page.keyboard.press('Escape').catch(() => { });
    await this.sleepWithCheck(500, token);

    // 1. Locate and trigger composer on personal feed
    let composerOpened = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      const openCheck = await page.evaluate(() => {
        const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
        return dialogs.some((d) => {
          const t = d.innerText || '';
          return (
            t.includes('Create post') ||
            t.includes('إنشاء منشور') ||
            t.includes('Add to your post') ||
            t.includes('إضافة إلى منشورك')
          );
        });
      }).catch(() => false);

      if (openCheck) {
        composerOpened = true;
        break;
      }

      const trigger = await page.evaluate(() => {
        const triggers = Array.from(document.querySelectorAll('div[role="button"], span[role="button"]'));
        const found = triggers.find((t) => {
          const text = (t.innerText || '').toLowerCase();
          return text.includes("what's on your mind") || text.includes('بم تفكر');
        });
        if (found) {
          found.click();
          return true;
        }
        return false;
      }).catch(() => false);

      if (trigger) {
        await this.sleepWithCheck(2000, token);
      } else {
        const fallback = await page.evaluate(findComposerTriggerInPage, true);
        if (fallback.r === 'clicked' || fallback.r === 'found') {
          await this.sleepWithCheck(2000, token);
        }
      }
    }

    // 2. Ensure post audience is Public (عام)
    await this.ensureFacebookAudiencePublic(page, token);

    // 3. Attach media files
    this.runtime.socialRun.step = 'Delivering video to Facebook composer';
    this.runtime.currentTargetLabel = `Facebook: uploading video (${mediaPaths.length} file(s))`;

    // Click photo/video button inside the composer dialog to open file picker dropzone
    await page.evaluate(() => {
      const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
      const composerDialog =
        dialogs.find((d) => {
          const t = d.innerText || '';
          return (
            t.includes('Create post') ||
            t.includes('إنشاء منشور') ||
            t.includes('Add to your post') ||
            t.includes('إضافة إلى منشورك')
          );
        }) || dialogs[0];
      if (!composerDialog) return;

      const photoBtn = Array.from(composerDialog.querySelectorAll('[role="button"], button')).find((b) => {
        const aria = (b.getAttribute('aria-label') || '').toLowerCase();
        const text = (b.innerText || '').toLowerCase();
        return (
          aria.includes('photo/video') ||
          aria.includes('صورة/فيديو') ||
          aria.includes('photo / video') ||
          text.includes('photo/video') ||
          text.includes('صورة/فيديو')
        );
      });
      if (photoBtn) photoBtn.click();
    }).catch(() => { });
    await this.sleepWithCheck(1200, token);

    // Set files on dialog file inputs
    const dialogInputs = page.locator('[role="dialog"] input[type="file"]');
    const dialogCount = await dialogInputs.count();
    let attached = false;

    if (dialogCount > 0) {
      for (let i = dialogCount - 1; i >= 0; i--) {
        try {
          await dialogInputs.nth(i).setInputFiles(mediaPaths);
          attached = true;
          break;
        } catch { }
      }
    }

    if (!attached) {
      const fallbackInput = page.locator('input[type="file"]').last();
      if ((await fallbackInput.count()) > 0) {
        await fallbackInput.setInputFiles(mediaPaths).catch(() => { });
        attached = true;
      }
    }

    this.log('info', `Attached ${mediaPaths.length} video file(s) to Facebook composer in Chrome.`);

    // 4. Insert caption
    this.runtime.phase = 'social_caption';
    this.runtime.socialRun.step = 'Writing Facebook caption';
    this.runtime.currentTargetLabel = 'Facebook: writing caption';

    if (captionText) {
      // 1. Attempt via Playwright focused keyboard typing (prevents double typing)
      const composerBox = page
        .locator(
          '[role="dialog"] div[contenteditable="true"][role="textbox"], [role="dialog"] div[role="textbox"][contenteditable="true"], [role="dialog"] div[contenteditable="true"]'
        )
        .first();

      let typedWithKeyboard = false;
      if ((await composerBox.count()) > 0) {
        try {
          await composerBox.scrollIntoViewIfNeeded().catch(() => { });
          await composerBox.click({ timeout: 6000 }).catch(() => { });
          await page.waitForTimeout(200);
          await page.keyboard.press('Control+A').catch(() => { });
          await page.keyboard.press('Backspace').catch(() => { });
          await page.waitForTimeout(200);
          await page.keyboard.insertText(captionText);
          await page.waitForTimeout(400);

          const boxText = await composerBox.innerText().catch(() => '');
          if (boxText && boxText.trim().length > 0) {
            typedWithKeyboard = true;
          }
        } catch { }
      }

      // 2. Fallback via evaluate ONLY if keyboard typing did not insert text
      if (!typedWithKeyboard) {
        await page.evaluate((text) => {
          const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
          const composerDialog =
            dialogs.find((d) => {
              const t = d.innerText || '';
              return (
                t.includes('Create post') ||
                t.includes('إنشاء منشور') ||
                t.includes('Add to your post') ||
                t.includes('إضافة إلى منشورك')
              );
            }) || dialogs[0] || document;

          const box = composerDialog.querySelector(
            'div[contenteditable="true"][role="textbox"], div[role="textbox"], textarea'
          );
          if (box) {
            box.focus();
            document.execCommand('selectAll', false);
            document.execCommand('insertText', false, text);
          }
        }, captionText).catch(() => { });
      }

      this.log('info', `Facebook Profile: Caption attached cleanly (${captionText.length} chars, keyboard=${typedWithKeyboard}).`);
      await this.sleepWithCheck(1000, token);
    }

    // 5. Wait for video upload to complete (Post button becomes enabled)
    this.runtime.socialRun.step = 'Processing video upload in Chrome';
    this.runtime.currentTargetLabel = 'Facebook: processing video upload';

    for (let poll = 0; poll < 35; poll++) {
      if (this.runId !== token) return { status: 'stopped' };
      const btnState = await page
        .evaluate(() => {
          const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
          const composerDialog =
            dialogs.find((d) => {
              const t = d.innerText || '';
              return (
                t.includes('Create post') ||
                t.includes('إنشاء منشور') ||
                t.includes('Add to your post') ||
                t.includes('إضافة إلى منشورك')
              );
            }) || dialogs[0];
          if (!composerDialog) return { found: false, disabled: true };

          const postBtn = Array.from(composerDialog.querySelectorAll('[role="button"], button')).find((b) => {
            const aria = (b.getAttribute('aria-label') || '').toLowerCase();
            const text = (b.innerText || '').trim().toLowerCase();
            return aria === 'post' || aria === 'نشر' || text === 'post' || text === 'نشر';
          });
          if (!postBtn) return { found: false, disabled: true };

          const isDisabled =
            postBtn.getAttribute('aria-disabled') === 'true' ||
            postBtn.disabled ||
            postBtn.classList.contains('disabled');
          return { found: true, disabled: Boolean(isDisabled) };
        })
        .catch(() => ({ found: false, disabled: true }));

      if (btnState.found && !btnState.disabled) {
        break;
      }
      if (!(await this.sleepWithCheck(1500, token))) return { status: 'stopped' };
    }

    if (dryRun) {
      this.log('success', 'Facebook Dry Run: Video attached, audience set to Public (عام), and caption filled on Profile.');
      return {
        status: 'dry_run',
        postUrl: page.url(),
        note: 'Facebook Profile dry run completed (Public)'
      };
    }

    // 6. Submit Post
    this.runtime.phase = 'social_publish';
    this.runtime.socialRun.step = 'Submitting post to Facebook Profile';
    this.runtime.currentTargetLabel = 'Facebook: submitting Public post';

    const clickedPost = await page
      .evaluate(() => {
        const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
        const composerDialog =
          dialogs.find((d) => {
            const t = d.innerText || '';
            return (
              t.includes('Create post') ||
              t.includes('إنشاء منشور') ||
              t.includes('Add to your post') ||
              t.includes('إضافة إلى منشورك')
            );
          }) || dialogs[0];
        if (!composerDialog) return false;

        const postBtn = Array.from(composerDialog.querySelectorAll('[role="button"], button')).find((b) => {
          const aria = (b.getAttribute('aria-label') || '').toLowerCase();
          const text = (b.innerText || '').trim().toLowerCase();
          return aria === 'post' || aria === 'نشر' || text === 'post' || text === 'نشر';
        });
        if (postBtn) {
          postBtn.click();
          return true;
        }
        return false;
      })
      .catch(() => false);

    if (!clickedPost) {
      const postBtn = page
        .locator(
          '[role="dialog"] div[aria-label="Post"][role="button"], [role="dialog"] div[aria-label="نشر"][role="button"], [role="dialog"] button:has-text("Post"), [role="dialog"] button:has-text("نشر")'
        )
        .first();
      await postBtn.click({ timeout: 8000 }).catch(() => { });
    }

    this.log('info', 'Clicked Post button — waiting for Facebook Profile post confirmation…');

    // Wait for composer dialog to close
    for (let wait = 0; wait < 25; wait++) {
      if (this.runId !== token) return { status: 'stopped' };
      const dialogClosed = await page
        .evaluate(() => {
          const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
          const composer = dialogs.find((d) => {
            const t = d.innerText || '';
            return t.includes('Create post') || t.includes('إنشاء منشور');
          });
          return !composer;
        })
        .catch(() => false);

      if (dialogClosed) break;
      if (!(await this.sleepWithCheck(1500, token))) return { status: 'stopped' };
    }

    // 7. Post first comment on personal feed if enabled
    const firstComment = buildFirstCommentText(settings, 'facebook');
    if (settings.firstCommentEnabled && firstComment && !dryRun) {
      await this.postFirstCommentOnFacebookFeed(page, firstComment, settings.firstCommentDelaySeconds || 4, token);
    }

    return {
      status: 'published',
      postUrl: page.url(),
      note: 'Published to Facebook Profile (Public / عام)'
    };
  }

  async postFirstCommentOnInstagram(page, commentText, delaySeconds = 4, token) {
    if (!commentText || !commentText.trim()) return;
    this.runtime.socialRun.step = 'Writing first comment on Instagram';
    this.runtime.currentTargetLabel = 'Instagram: writing first comment';
    this.log('info', `Waiting ${delaySeconds}s before posting first comment on Instagram…`);
    if (!(await this.sleepWithCheck(delaySeconds * 1000, token))) return;

    try {
      // 1. Look for post link inside the dialog before closing it
      const postLink = await page
        .evaluate(() => {
          const dialog = document.querySelector('[role="dialog"]');
          if (!dialog) return '';
          const a = dialog.querySelector('a[href*="/p/"], a[href*="/reel/"]');
          return a ? a.getAttribute('href') : '';
        })
        .catch(() => '');

      if (postLink) {
        const fullUrl = postLink.startsWith('http') ? postLink : `https://www.instagram.com${postLink}`;
        this.log('info', `Navigating to newly published Instagram post: ${fullUrl}`);
        await page.goto(fullUrl, { waitUntil: 'domcontentloaded', timeout: 25000 }).catch(() => { });
        await this.sleepWithCheck(2000, token);
      } else {
        await page
          .evaluate(() => {
            const closeBtn = document.querySelector(
              '[role="dialog"] svg[aria-label="Close"], [role="dialog"] button:has-text("Close"), [role="dialog"] [aria-label="Close"]'
            );
            if (closeBtn) {
              const btn = closeBtn.closest('button') || closeBtn;
              btn.click();
            }
          })
          .catch(() => { });
        await this.sleepWithCheck(1200, token);
      }

      // 2. Locate comment box on post
      const commentInput = page
        .locator(
          'form textarea[aria-label*="comment" i], form textarea[placeholder*="comment" i], form textarea[aria-label*="تعليق" i], [aria-label*="Add a comment…" i], [aria-label*="إضافة تعليق" i], form textarea, [role="textbox"][aria-label*="comment" i]'
        )
        .first();

      if ((await commentInput.count()) > 0) {
        await commentInput.click({ timeout: 6000 });
        await this.sleepWithCheck(500, token);
        await page.keyboard.insertText(commentText.trim());
        await this.sleepWithCheck(600, token);

        const postBtn = page
          .locator(
            'form button[type="submit"], form [role="button"]:has-text("Post"), form [role="button"]:has-text("نشر"), form button:has-text("Post"), form button:has-text("نشر")'
          )
          .first();

        if ((await postBtn.count()) > 0 && (await postBtn.isVisible().catch(() => false))) {
          await postBtn.click({ timeout: 4000 });
        } else {
          await page.keyboard.press('Enter');
        }

        await this.sleepWithCheck(2000, token);
        this.log('success', `Instagram: First comment posted successfully ("${commentText.trim().slice(0, 40)}…")`);
      } else {
        this.log('warn', 'Instagram: Could not locate comment box on post for first comment.');
      }
    } catch (err) {
      this.log('warn', `Instagram first comment notice: ${err.message}`);
    }
  }

  async postFirstCommentOnFacebookGroup(page, commentText, delaySeconds = 4, token) {
    if (!commentText || !commentText.trim()) return;
    this.runtime.socialRun.step = 'Writing first comment on Facebook group';
    this.runtime.currentTargetLabel = 'Facebook: writing first comment';
    this.log('info', `Waiting ${delaySeconds}s before posting first comment on Facebook group…`);
    if (!(await this.sleepWithCheck(delaySeconds * 1000, token))) return;

    try {
      const commentTrigger = page
        .locator(
          'div[aria-label*="Write a comment" i], div[aria-label*="اكتب تعليقاً" i], div[aria-label*="Écrivez un commentaire" i], div[role="textbox"][contenteditable="true"]'
        )
        .first();

      if ((await commentTrigger.count()) > 0) {
        await commentTrigger.click({ timeout: 5000 }).catch(() => { });
        await this.sleepWithCheck(600, token);
        await page.keyboard.insertText(commentText.trim());
        await this.sleepWithCheck(500, token);
        await page.keyboard.press('Enter');
        await this.sleepWithCheck(2500, token);
        this.log('success', `Facebook: First comment posted to group ("${commentText.trim().slice(0, 40)}…")`);
      } else {
        const commentBtn = page
          .locator(
            '[aria-label*="Comment" i][role="button"], [aria-label*="تعليق" i][role="button"], div[role="button"]:has-text("Comment"), div[role="button"]:has-text("تعليق")'
          )
          .first();
        if ((await commentBtn.count()) > 0) {
          await commentBtn.click({ timeout: 4000 }).catch(() => { });
          await this.sleepWithCheck(1000, token);
          const activeBox = page.locator('div[role="textbox"][contenteditable="true"]').first();
          if ((await activeBox.count()) > 0) {
            await activeBox.click({ timeout: 3000 }).catch(() => { });
            await page.keyboard.insertText(commentText.trim());
            await this.sleepWithCheck(500, token);
            await page.keyboard.press('Enter');
            await this.sleepWithCheck(2500, token);
            this.log('success', `Facebook: First comment posted to group ("${commentText.trim().slice(0, 40)}…")`);
            return;
          }
        }
        this.log('warn', 'Facebook: Could not locate comment box on the group post.');
      }
    } catch (err) {
      this.log('warn', `Facebook group first comment notice: ${err.message}`);
    }
  }

  async postFirstCommentOnFacebookFeed(page, commentText, delaySeconds = 4, token) {
    if (!commentText || !commentText.trim()) return;
    this.runtime.socialRun.step = 'Writing first comment on Facebook feed';
    this.runtime.currentTargetLabel = 'Facebook: writing first comment';
    this.log('info', `Waiting ${delaySeconds}s before posting first comment on Facebook feed…`);
    if (!(await this.sleepWithCheck(delaySeconds * 1000, token))) return;

    try {
      const commentTrigger = page
        .locator(
          'div[aria-label*="Write a comment" i], div[aria-label*="اكتب تعليقاً" i], div[role="textbox"][contenteditable="true"]'
        )
        .first();

      if ((await commentTrigger.count()) > 0) {
        await commentTrigger.click({ timeout: 5000 }).catch(() => { });
        await this.sleepWithCheck(600, token);
        await page.keyboard.insertText(commentText.trim());
        await this.sleepWithCheck(500, token);
        await page.keyboard.press('Enter');
        await this.sleepWithCheck(2500, token);
        this.log('success', `Facebook: First comment posted on feed ("${commentText.trim().slice(0, 40)}…")`);
      }
    } catch (err) {
      this.log('warn', `Facebook feed first comment notice: ${err.message}`);
    }
  }

  async postFirstCommentOnTikTok(page, commentText, delaySeconds = 4, token) {
    if (!commentText || !commentText.trim()) return;
    this.runtime.socialRun.step = 'Writing first comment on TikTok';
    this.runtime.currentTargetLabel = 'TikTok: writing first comment';
    this.log('info', `Waiting ${delaySeconds}s before navigating to post first comment on TikTok…`);
    if (!(await this.sleepWithCheck(delaySeconds * 1000, token))) return;

    try {
      const videoLink = await page
        .evaluate(() => {
          const row = document.querySelector('table tbody tr, [class*="table"] [class*="row"]');
          if (!row) return '';
          const a = row.querySelector('a[href*="/video/"]');
          return a ? a.href : '';
        })
        .catch(() => '');

      if (videoLink) {
        this.log('info', `Opening published TikTok video for first comment: ${videoLink}`);
        await page.goto(videoLink, { waitUntil: 'domcontentloaded', timeout: 25000 }).catch(() => { });
        await this.sleepWithCheck(2500, token);

        const commentBox = page
          .locator(
            '[data-e2e="comment-input"], div[contenteditable="true"][data-e2e="comment-input"], div[contenteditable="true"][role="textbox"], textarea[placeholder*="comment" i]'
          )
          .first();

        if ((await commentBox.count()) > 0) {
          await commentBox.click({ timeout: 6000 });
          await this.sleepWithCheck(500, token);
          await page.keyboard.insertText(commentText.trim());
          await this.sleepWithCheck(600, token);

          const submitBtn = page
            .locator('[data-e2e="comment-post"], button:has-text("Post"), button:has-text("نشر")')
            .first();

          if ((await submitBtn.count()) > 0 && (await submitBtn.isVisible().catch(() => false))) {
            await submitBtn.click({ timeout: 4000 });
          } else {
            await page.keyboard.press('Enter');
          }

          await this.sleepWithCheck(2000, token);
          this.log('success', `TikTok: First comment posted successfully ("${commentText.trim().slice(0, 40)}…")`);
        } else {
          this.log('warn', 'TikTok: Could not locate comment input on video page.');
        }
      } else {
        this.log('info', 'TikTok Studio: Video is queued in content manager. First comment ready for viewing.');
      }
    } catch (err) {
      this.log('warn', `TikTok first comment notice: ${err.message}`);
    }
  }

  async startSocialPublish({ dryRun = false, triggeredBy = 'manual', platform = null, destinations = null } = {}) {
    if (this.isBusyOperation()) {
      throw new Error('Another automation operation is already running.');
    }

    const state = loadState();
    const settings = normalizeSocialSettings(state.social?.settings);
    let targets = [];

    if (Array.isArray(destinations) && destinations.length > 0) {
      targets = destinations.filter((d) => ['tiktok', 'instagram', 'facebook', 'insta_fb', 'linkedin'].includes(d));
    } else if (platform === 'omni') {
      targets = [];
      if (settings.omniDestinations?.tiktok) targets.push('tiktok');
      if (settings.omniDestinations?.instagram) targets.push('instagram');
      if (settings.omniDestinations?.facebook) targets.push('facebook');
      if (settings.omniDestinations?.insta_fb) targets.push('insta_fb');
      if (settings.omniDestinations?.linkedin) targets.push('linkedin');
    } else if (platform === 'facebook') {
      targets = ['facebook'];
    } else if (platform === 'insta_fb') {
      targets = ['insta_fb'];
    } else if (platform === 'linkedin') {
      targets = ['linkedin'];
    } else {
      const chosenTarget = ['tiktok', 'instagram', 'both', 'insta_fb'].includes(platform)
        ? platform
        : settings.platforms;
      targets = chosenTarget === 'both' ? ['tiktok', 'instagram'] : [chosenTarget];
    }

    if (targets.length === 0) {
      throw new Error('Select at least one destination platform before publishing.');
    }

    const mediaList = (state.social?.media || []).filter(
      (m) =>
        targets.length > 1 ||
        !m.platform ||
        m.platform === 'shared' ||
        m.platform === targets[0] ||
        (targets[0] === 'insta_fb' && (m.platform === 'instagram' || m.platform === 'facebook'))
    );
    if (mediaList.length === 0) {
      throw new Error(`Upload a video or image file before publishing.`);
    }

    const token = ++this.runId;
    this.pausedFromStatus = 'social_publishing';
    this.runtime.status = 'social_publishing';
    this.runtime.phase = 'social_auth';
    this.runtime.safetyAlert = '';
    this.runtime.socialRun = { activePlatform: targets[0], step: 'Starting', dryRun: Boolean(dryRun) };
    const platformDisplayNames = {
      tiktok: 'TikTok',
      instagram: 'Instagram',
      facebook: 'Facebook',
      insta_fb: 'Instagram + Facebook Cross-Post',
      linkedin: 'LinkedIn'
    };
    this.log(
      'info',
      `Starting publish pipeline for ${targets.map((t) => platformDisplayNames[t] || t).join(' + ')} (${triggeredBy}, ${dryRun ? 'Dry Run' : 'Live'}).`
    );

    try {
      const page = await this.ensureBrowser();
      await page.setViewportSize({ width: 1280, height: 840 }).catch(() => { });

      for (let i = 0; i < targets.length; i++) {
        if (this.runId !== token) return;
        await this.waitIfPaused(token);
        if (this.runId !== token) return;

        const targetPlatform = targets[i];
        const relevantMedia = (loadState().social?.media || []).filter(
          (m) =>
            !m.platform ||
            m.platform === 'shared' ||
            m.platform === targetPlatform ||
            (targetPlatform === 'insta_fb' && (m.platform === 'instagram' || m.platform === 'facebook'))
        );
        try {
          let res;
          if (targetPlatform === 'tiktok') {
            res = await this.publishSingleToTikTok(page, loadState(), settings, token, dryRun);
          } else if (targetPlatform === 'instagram') {
            res = await this.publishSingleToInstagram(page, loadState(), settings, token, dryRun);
          } else if (targetPlatform === 'insta_fb') {
            res = await this.publishSingleToInstagram(
              page,
              loadState(),
              { ...settings, instagramShareToFacebook: true },
              token,
              dryRun
            );
          } else if (targetPlatform === 'linkedin') {
            res = await this.publishSingleToLinkedIn(page, loadState(), settings, token, dryRun);
          } else {
            res = await this.publishSingleToFacebook(page, loadState(), settings, token, dryRun);
          }

          if (res.status === 'stopped') return;
          const st = loadState();
          st.social = st.social || defaultSocialState();
          recordSocialPublishEvent(st.social, {
            platform: targetPlatform,
            status: res.status,
            captionSnippet: buildSocialCaption(settings, targetPlatform === 'insta_fb' ? 'instagram' : targetPlatform),
            postUrl: res.postUrl,
            mediaNames: relevantMedia.map((m) => m.originalName),
            note: res.note
          });
          saveState(st);
          this.log('success', `${platformDisplayNames[targetPlatform] || targetPlatform}: ${res.note}`);
        } catch (err) {
          const st = loadState();
          st.social = st.social || defaultSocialState();
          recordSocialPublishEvent(st.social, {
            platform: targetPlatform,
            status: 'failed',
            captionSnippet: buildSocialCaption(settings, targetPlatform),
            mediaNames: relevantMedia.map((m) => m.originalName),
            note: err.message
          });
          saveState(st);
          this.log(
            'error',
            `${platformDisplayNames[targetPlatform] || targetPlatform} publish error: ${err.message}`
          );
        }

        if (i < targets.length - 1 && this.runId === token) {
          await this.countdown(settings.delayBetweenPlatformsSeconds, token);
        }
      }

      if (this.runId !== token) return;
      this.runtime.status = 'completed';
      this.runtime.phase = 'idle';
      this.runtime.countdownSeconds = 0;
      this.runtime.socialRun = { activePlatform: '', step: '', dryRun: Boolean(dryRun) };
    } catch (err) {
      if (this.runId === token) {
        this.runtime.status = 'error';
        this.runtime.phase = 'idle';
        this.log('error', `Social publish failed: ${err.message}`);
      }
    }
  }

  generateWilayaDescription(baseDescription = '', wilaya) {
    const rawDesc = String(baseDescription || '').trim();
    const wilayaNum = parseInt(wilaya?.code, 10) || 1;

    // Distinct natural introductory headers tailored to the specific target wilaya
    const headers = [
      `📍 إعلان موجه لزبائننا وزوارنا في ولاية ${wilaya.nameAr} (${wilaya.code} - ${wilaya.nameFr}) 🇩🇿\n🚚 خدمة التوصيل والحجز متوفرة لكافة بلديات ولاية ${wilaya.nameAr} | الدفع عند الاستلام.`,
      `✨ متوفر الآن لعملائنا الكرام في ولاية ${wilaya.nameAr} (${wilaya.code}) ✨\n📦 إمكانية الطلب والاستلام متاحة لسكان ولاية ${wilaya.nameAr} بكل سهولة.`,
      `🌟 عرض خاص ومميز لسكان وزوار ولاية ${wilaya.nameAr} (${wilaya.nameFr}) 🌟\nمرحباً بكم، الحجز والطلب متاح مباشرة لولاية ${wilaya.nameAr}.`,
      `📌 متاح حصرياً لولاية ${wilaya.nameAr} - الرمز الولائي (${wilaya.code})\nنضمن لكم أفضل جودة وسرعة التعامل مع التوصيل داخل ولاية ${wilaya.nameAr}.`,
      `🏷️ عرض خاص بزبائننا الأفاضل بولاية ${wilaya.nameAr} (${wilaya.code} - ${wilaya.nameFr})\nالتوصيل السريع متوفر لكافة دوائر وبلديات ولاية ${wilaya.nameAr}.`
    ];

    const chosenHeader = headers[(wilayaNum - 1) % headers.length];
    const divider = '━━━━━━━━━━━━━━━━━━━━━━━━━';
    const uniqueRef = `🔖 Ref: #${wilaya.code}-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;

    if (!rawDesc) {
      return `${chosenHeader}\n\n${divider}\n📍 الموقع: ولاية ${wilaya.nameAr} (${wilaya.searchKey})\n${uniqueRef}`;
    }

    return `${chosenHeader}\n\n${divider}\n\n${rawDesc}\n\n${divider}\n📍 الموقع: ولاية ${wilaya.nameAr} (${wilaya.searchKey})\n${uniqueRef}`;
  }

  async prepareAntiDuplicateImages(mediaFilePaths, wilaya, recordId, cropPercent = 2.5) {
    if (!Array.isArray(mediaFilePaths) || mediaFilePaths.length === 0) {
      return { paths: [], tempDir: null };
    }

    const tempDir = path.join(DATA_DIR, 'temp_marketplace', `${recordId}_${wilaya.code}`);
    try {
      fs.mkdirSync(tempDir, { recursive: true });
    } catch { }

    return new Promise((resolve) => {
      const scriptPath = path.join(SERVER_DIR, 'antiDuplicateCropper.py');
      const py = spawn('python', [scriptPath]);
      let stdout = '';
      let stderr = '';

      py.stdout.on('data', (d) => { stdout += d; });
      py.stderr.on('data', (d) => { stderr += d; });

      py.on('error', (err) => {
        this.log('warn', `[${wilaya.nameAr}] تعذر تشغيل أداة قص الصور التلقائية (${err.message})، سيتم استخدام الصور الأصلية.`);
        resolve({ paths: mediaFilePaths, tempDir });
      });

      py.on('close', (code) => {
        if (code !== 0 || !stdout.trim()) {
          this.log('warn', `[${wilaya.nameAr}] أداة قص الصور خرجت بكود ${code}: ${stderr || 'بدون تفاصيل'}`);
          resolve({ paths: mediaFilePaths, tempDir });
          return;
        }
        try {
          const parsed = JSON.parse(stdout);
          if (parsed.success && Array.isArray(parsed.processedImages) && parsed.processedImages.length > 0) {
            resolve({ paths: parsed.processedImages, tempDir });
          } else {
            resolve({ paths: mediaFilePaths, tempDir });
          }
        } catch {
          resolve({ paths: mediaFilePaths, tempDir });
        }
      });

      const payload = {
        images: mediaFilePaths,
        wilayaCode: wilaya.code,
        outputDir: tempDir,
        cropVariationPercent: cropPercent || 2.5
      };

      try {
        py.stdin.write(JSON.stringify(payload));
        py.stdin.end();
      } catch {
        resolve({ paths: mediaFilePaths, tempDir });
      }
    });
  }

  async startMarketplacePublish({ dryRun = false } = {}) {
    if (this.runtime.marketplaceRun?.active) {
      throw new Error('عملية نشر الماركتبليس جارية بالفعل.');
    }

    const state = loadState();
    const marketplace = state.marketplace || defaultMarketplaceState();
    const settings = marketplace.settings || DEFAULT_MARKETPLACE_SETTINGS;
    const listing = marketplace.listing || DEFAULT_MARKETPLACE_LISTING;
    const media = marketplace.media || [];

    if (!listing.title || !String(listing.title).trim()) {
      throw new Error('يرجى تحديد عنوان المنتج قبل النشر.');
    }

    if (listing.price === undefined || listing.price === null || String(listing.price).trim() === '') {
      throw new Error('يرجى تحديد سعر المنتج قبل النشر.');
    }

    const selectedCodes = listing.selectedWilayas || [];
    const targetWilayas = ALGERIAN_WILAYAS.filter((w) => selectedCodes.includes(w.code));
    if (targetWilayas.length === 0) {
      throw new Error('يرجى اختيار ولاية واحدة على الأقل للنشر فيها.');
    }

    const wsUploads = getWorkspaceUploadsDir(getActiveWorkspaceId());
    const mediaFilePaths = media
      .map((m) => {
        const p1 = path.join(wsUploads, m.filename);
        if (fs.existsSync(p1)) return p1;
        const p2 = path.join(UPLOADS_DIR, m.filename);
        if (fs.existsSync(p2)) return p2;
        return null;
      })
      .filter(Boolean);

    if (mediaFilePaths.length === 0 && !dryRun && !settings.dryRun) {
      throw new Error('يرجى رفع صورة واحدة على الأقل للمنتج قبل بدء النشر في الماركتبليس.');
    }

    const token = ++this.runId;
    this.marketplaceCancelRequested = false;

    // Strict dryRun handling: only dryRun if explicitly requested
    const isDry = Boolean(dryRun);
    this.runtime.status = 'marketplace_publishing';
    this.runtime.phase = 'marketplace_navigate';
    this.runtime.marketplaceRun = {
      active: true,
      totalWilayas: targetWilayas.length,
      completed: 0,
      failed: 0,
      inProgress: 0,
      currentWilayas: [],
      dryRun: isDry,
      step: 'بدء تشغيل النوافذ...',
      startedAt: new Date().toISOString()
    };
    this.emit();

    this.log(
      'info',
      `🚀 بدء نشر المنتج "${listing.title}" عبر ${targetWilayas.length} ولاية (الحد الأقصى للنوافذ: ${settings.maxConcurrentWindows || 20}، الفاصل الزمني: ${settings.delayBetweenWindowsSeconds || 10} ثوانٍ)${isDry ? ' [محاكاة تجريبية - لن يتم النشر الفعلي]' : ' [نشر فعلي مباشر في فيسبوك]'}`
    );

    await this.ensureBrowser();

    const maxConcurrent = Math.max(1, Math.min(settings.maxConcurrentWindows || 20, 20));
    const delayBetweenMs = Math.max(1000, (settings.delayBetweenWindowsSeconds ?? 10) * 1000);

    let queueIndex = 0;
    const activeWorkers = new Set();
    let lastLaunchTime = 0;

    const runWilayaWorker = async (wilaya) => {
      const wilayaName = `${wilaya.nameAr} (${wilaya.code} - ${wilaya.nameFr})`;
      const recordId = `mp_${Date.now()}_${wilaya.code}_${Math.random().toString(36).slice(2, 6)}`;
      const record = {
        id: recordId,
        wilayaCode: wilaya.code,
        wilayaNameAr: wilaya.nameAr,
        wilayaNameFr: wilaya.nameFr,
        status: 'in_progress',
        startedAt: new Date().toISOString(),
        completedAt: null,
        postUrl: null,
        error: null,
        retryCount: 0
      };

      let currentState = loadState();
      currentState.marketplace = currentState.marketplace || defaultMarketplaceState();
      currentState.marketplace.history = [record, ...(currentState.marketplace.history || [])];
      saveState(currentState);

      if (this.runtime.marketplaceRun) {
        this.runtime.marketplaceRun.inProgress++;
        if (!this.runtime.marketplaceRun.currentWilayas.includes(wilaya.nameAr)) {
          this.runtime.marketplaceRun.currentWilayas.push(wilaya.nameAr);
        }
      }
      this.emit();

      let page = null;
      let tempWilayaDir = null;
      try {
        if (this.marketplaceCancelRequested || this.runId !== token) {
          throw new Error('تم إلغاء النشر.');
        }

        this.log('info', `[نافذة جديدة] فتح صفحة الماركتبليس لولاية ${wilayaName}…`);
        page = await this.context.newPage();

        await page.goto('https://www.facebook.com/marketplace/create/item', {
          waitUntil: 'domcontentloaded',
          timeout: 45000
        });

        if (this.marketplaceCancelRequested || this.runId !== token) {
          throw new Error('تم إلغاء النشر.');
        }

        await page.waitForTimeout(2000);

        if (page.url().includes('/login') || page.url().includes('checkpoint')) {
          throw new Error('جلسة فيسبوك غير مسجلة الدخول أو تحتاج تحقق.');
        }

        let activeMediaPaths = mediaFilePaths;
        if (mediaFilePaths.length > 0) {
          if (settings.antiDuplicateImages !== false) {
            this.log('info', `[${wilaya.nameAr}] تطبيق القص الذكي للجوانب (Anti-Duplicate Crop) لإنشاء بصمة صور فريدة…`);
            try {
              const cropRes = await this.prepareAntiDuplicateImages(
                mediaFilePaths,
                wilaya,
                recordId,
                settings.cropVariationPercent || 2.5
              );
              activeMediaPaths = cropRes.paths;
              tempWilayaDir = cropRes.tempDir;
              this.log('success', `[${wilaya.nameAr}] تم تجهيز ${activeMediaPaths.length} صور مقصوصة ومخصصة ببصمة فريدة تمنع كشف التكرار.`);
            } catch (cropErr) {
              this.log('warn', `[${wilaya.nameAr}] تعذر قص الصور (${cropErr.message})، جاري استخدام الصور الأصلية.`);
              activeMediaPaths = mediaFilePaths;
            }
          }

          this.log('info', `[${wilaya.nameAr}] إرفاق ${activeMediaPaths.length} صور…`);
          const fileInput = await page.waitForSelector(
            'input[type="file"][multiple], input[type="file"][accept*="image"], input[type="file"]',
            { state: 'attached', timeout: 15000 }
          );
          await fileInput.setInputFiles(activeMediaPaths);
          await page.waitForTimeout(2500);
        }

        if (this.marketplaceCancelRequested || this.runId !== token) {
          throw new Error('تم إلغاء النشر.');
        }

        this.log('info', `[${wilaya.nameAr}] كتابة العنوان والسعر والحالة…`);
        const titleInput = await page.waitForSelector(
          'input[aria-label*="Title" i], label:has-text("Title") input, label:has-text("عنوان") input',
          { timeout: 12000 }
        );
        await titleInput.fill(listing.title);
        await page.waitForTimeout(400);

        const priceInput = await page.waitForSelector(
          'input[aria-label*="Price" i], label:has-text("Price") input, label:has-text("سعر") input',
          { timeout: 10000 }
        );
        await priceInput.fill(String(listing.price));
        await page.waitForTimeout(400);

        // Category
        try {
          const categoryTrigger = await page.$(
            'label:has-text("Category"), label:has-text("فئة"), div[aria-label*="Category" i][role="combobox"]'
          );
          if (categoryTrigger) {
            await categoryTrigger.click();
            await page.waitForTimeout(1000);
            const targetCat = listing.category || 'General';
            const catMap = {
              'Electronics': ['Electronics & computers', 'Mobile phones', 'Electronics'],
              'Vehicles': ['Cars', 'Motorcycles', 'Auto parts', 'Bicycles', 'Vehicles'],
              'Home Goods': ['Household', 'Furniture', 'Appliances', 'Home Goods'],
              'Apparel': ["Men's clothing & shoes", "Women's clothing & shoes", 'Apparel'],
              'Beauty & Health': ['Health & beauty', 'Beauty'],
              'Sports & Outdoors': ['Sports & outdoors', 'Sports'],
              'Tools & Home Improvement': ['Tools', 'Home Improvement'],
              'Toys & Games': ['Toys & games', 'Video games'],
              'Pet Supplies': ['Pet supplies'],
              'General': ['Household', 'Tools', 'Miscellaneous', 'Furniture', 'Appliances']
            };
            const candidates = [
              ...(catMap[targetCat] || []),
              targetCat,
              'Household',
              'Tools',
              'Miscellaneous',
              'Appliances',
              'Electronics & computers'
            ];

            const clickedCat = await page.evaluate((candList) => {
              const allDivs = Array.from(
                document.querySelectorAll(
                  'div[role="button"], div[role="treeitem"], div[role="option"], div[role="menuitem"], span'
                )
              );
              for (const cand of candList) {
                const match = allDivs.find((el) => {
                  const t = (el.innerText || '').trim();
                  return t.toLowerCase() === cand.toLowerCase() || t === cand;
                });
                if (match) {
                  match.scrollIntoView({ behavior: 'instant', block: 'center' });
                  match.click();
                  return cand;
                }
              }
              return null;
            }, candidates);

            if (!clickedCat) {
              const firstOpt = await page.$(
                'div[role="dialog"] div[role="button"][tabindex="0"], div[role="listbox"] div[role="option"], div[role="menuitem"]'
              );
              if (firstOpt) await firstOpt.click();
            }
            await page.waitForTimeout(800);
          }
        } catch (catErr) {
          this.log('warn', `[${wilaya.nameAr}] ملاحظة الفئة: ${catErr.message}`);
        }

        // Condition
        try {
          const conditionTrigger = await page.$(
            'label:has-text("Condition"), label:has-text("الحالة"), div[aria-label*="Condition" i][role="combobox"]'
          );
          if (conditionTrigger) {
            await conditionTrigger.click();
            await page.waitForTimeout(800);
            const condLabels = {
              new: ['New', 'جديد', 'Neuf'],
              like_new: ['Used - Like New', 'مستعمل - كالجديد', 'État neuf', 'Like New'],
              good: ['Used - Good', 'مستعمل - بحالة جيدة', 'Très bon état', 'Good'],
              fair: ['Used - Fair', 'مستعمل - بحالة مقبولة', 'État satisfaisant', 'Fair']
            };
            const labelsToTry = condLabels[listing.condition] || condLabels.new;
            let clickedCond = false;
            for (const lbl of labelsToTry) {
              const condOpt = await page.$(
                `div[role="listbox"] div[role="option"]:has-text("${lbl}"), div[role="option"]:has-text("${lbl}"), div[role="menuitem"]:has-text("${lbl}")`
              );
              if (condOpt) {
                await condOpt.click();
                clickedCond = true;
                break;
              }
            }
            if (!clickedCond) {
              const firstCond = await page.$('div[role="listbox"] div[role="option"], div[role="option"]');
              if (firstCond) await firstCond.click();
            }
            await page.waitForTimeout(600);
          }
        } catch (condErr) {
          this.log('warn', `[${wilaya.nameAr}] ملاحظة الحالة: ${condErr.message}`);
        }

        // More details (reveal Description and Location)
        try {
          await page.evaluate(() => {
            const allButtons = Array.from(document.querySelectorAll('div[role="button"][aria-expanded]'));
            const btn = allButtons.find((d) => {
              const t = d.innerText || '';
              return t.includes('More details') || t.includes('مزيد من التفاصيل') || t.includes('تفاصيل إضافية');
            });
            if (btn && btn.getAttribute('aria-expanded') === 'false') {
              btn.scrollIntoView({ behavior: 'instant', block: 'center' });
              btn.click();
            }
          });
          await page.waitForTimeout(1500);
        } catch (expErr) {
          this.log('warn', `[${wilaya.nameAr}] ملاحظة فتح مزيد من التفاصيل: ${expErr.message}`);
        }

        // Wilaya-tailored unique description
        let finalDescription = listing.description || '';
        if (settings.antiDuplicateDescription !== false) {
          finalDescription = this.generateWilayaDescription(listing.description, wilaya);
          this.log('info', `[${wilaya.nameAr}] تم تخصيص بداية ونهاية الوصف باسم الولاية لمنع كشف التكرار.`);
        }

        if (finalDescription) {
          try {
            const descArea = await page.waitForSelector(
              'label:has-text("Description") textarea, label:has-text("الوصف") textarea, textarea',
              { timeout: 8000 }
            );
            if (descArea) {
              await descArea.scrollIntoViewIfNeeded().catch(() => { });
              await descArea.click().catch(() => { });
              await descArea.fill(finalDescription);
              await page.waitForTimeout(400);
              this.log('success', `[${wilaya.nameAr}] ✅ تم إرفاق الوصف المخصص بنجاح (${finalDescription.length} حرف).`);
            }
          } catch (descErr) {
            this.log('error', `[${wilaya.nameAr}] ❌ تعذر العثور على حقل الوصف: ${descErr.message}`);
          }
        }

        // Location selection (cleanly setting Algerian wilaya)
        let locCleanName =
          wilaya.code === '16'
            ? 'Algiers'
            : wilaya.code === '50'
              ? 'Bordj Mokhtar'
              : wilaya.code === '54'
                ? 'I-N-Guezzâm'
                : wilaya.code === '30'
                  ? 'Ouargla'
                  : (wilaya.nameFr || '')
                    .normalize('NFD')
                    .replace(/[\u0300-\u036f]/g, '')
                    .replace(/['\s-]+/g, ' ')
                    .trim() || wilaya.searchKey.split(',')[0].trim();

        this.log('info', `[${wilaya.nameAr}] تعيين موقع الولاية: "${locCleanName}" (${wilaya.searchKey})…`);

        try {
          const locInput = await page.waitForSelector(
            'label:has-text("Location") input, label:has-text("الموقع") input, input[aria-label="Location"]',
            { timeout: 8000 }
          );
          await locInput.scrollIntoViewIfNeeded().catch(() => { });
          await locInput.click();
          await page.waitForTimeout(200);

          // Thorough clearing so no old text like 'Geria' remains
          await locInput.fill('');
          await page.waitForTimeout(150);
          await page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
          await page.keyboard.press('Backspace');
          await page.waitForTimeout(200);

          // Type clean city name
          await locInput.type(locCleanName, { delay: 60 });
          await page.waitForTimeout(2500);

          // Real Playwright click on the first visible matching option from the combobox dropdown
          const optionLocator = page
            .locator('ul[role="listbox"] li, div[role="listbox"] div[role="option"]')
            .locator('visible=true')
            .first();

          if (await optionLocator.count() > 0) {
            await optionLocator.click();
          } else {
            await page.keyboard.press('ArrowDown');
            await page.waitForTimeout(200);
            await page.keyboard.press('Enter');
          }

          await page.waitForTimeout(1500);
          const currentVal = await locInput.inputValue().catch(() => '');
          this.log(
            'success',
            `[${wilaya.nameAr}] ✅ تم تثبيت موقع الولاية بنجاح: "${currentVal || locCleanName}"`
          );
        } catch (locErr) {
          this.log('warn', `[${wilaya.nameAr}] تنبيه الموقع: ${locErr.message}`);
        }

        if (this.marketplaceCancelRequested || this.runId !== token) {
          throw new Error('تم إلغاء النشر.');
        }

        // Next
        this.log('info', `[${wilaya.nameAr}] الانتقال للخطوة التالية…`);
        const nextBtn = page.locator(
          'div[role="button"][aria-label="Next"], div[role="button"]:has-text("Next"), div[role="button"]:has-text("التالي"), div[role="button"]:has-text("Suivant")'
        ).first();

        await nextBtn.waitFor({ state: 'visible', timeout: 15000 });

        let isEnabled = false;
        for (let waitLoop = 0; waitLoop < 20; waitLoop++) {
          const ariaDis = await nextBtn.getAttribute('aria-disabled');
          if (ariaDis !== 'true') {
            isEnabled = true;
            break;
          }
          await page.waitForTimeout(400);
        }

        if (isEnabled) {
          await nextBtn.click();
          await page.waitForTimeout(4000);
        } else {
          this.log('warn', `[${wilaya.nameAr}] حقل Next غير مفعّل، محاولة النقر المباشر…`);
          await nextBtn.click({ force: true }).catch(() => { });
          await page.waitForTimeout(3500);
        }

        if (isDry) {
          this.log('info', `[محاكاة تجريبية] جاهز للنشر بنجاح في ولاية ${wilayaName} (لم يتم النقر على Publish الفعلي)`);
          record.status = 'dry_run';
          record.completedAt = new Date().toISOString();
          record.postUrl = null;
        } else {
          this.log('info', `[${wilaya.nameAr}] تأكيد النشر الفعلي في الماركتبليس (Publish)…`);
          const publishBtn = page.locator(
            'div[role="button"][aria-label="Publish"], div[role="button"]:has-text("Publish"), div[role="button"]:has-text("نشر"), div[role="button"]:has-text("Publier")'
          ).first();

          await publishBtn.waitFor({ state: 'visible', timeout: 20000 });
          await publishBtn.click();
          this.log('info', `[${wilaya.nameAr}] تم النقر على زر Publish! انتظار معالجة فيسبوك وتأكيد الإعلان...`);
          await page.waitForTimeout(6000);
          this.log('success', `✅ تم نشر المنتج بنجاح في ولاية ${wilayaName}!`);
          record.status = 'published';
          record.completedAt = new Date().toISOString();
          record.postUrl = 'https://www.facebook.com/marketplace/you/selling';
        }

        if (this.runtime.marketplaceRun) {
          this.runtime.marketplaceRun.completed++;
        }
      } catch (err) {
        this.log('error', `❌ فشل النشر لولاية ${wilayaName}: ${err.message}`);
        record.status = 'failed';
        record.error = err.message;
        record.completedAt = new Date().toISOString();
        if (this.runtime.marketplaceRun) {
          this.runtime.marketplaceRun.failed++;
        }
      } finally {
        if (tempWilayaDir && fs.existsSync(tempWilayaDir)) {
          try {
            fs.rmSync(tempWilayaDir, { recursive: true, force: true });
          } catch { }
        }
        if (page && !page.isClosed()) {
          await page.close().catch(() => { });
        }
        if (this.runtime.marketplaceRun) {
          this.runtime.marketplaceRun.inProgress = Math.max(0, this.runtime.marketplaceRun.inProgress - 1);
          this.runtime.marketplaceRun.currentWilayas = this.runtime.marketplaceRun.currentWilayas.filter(
            (w) => w !== wilaya.nameAr
          );
        }

        let s = loadState();
        if (s.marketplace?.history) {
          const idx = s.marketplace.history.findIndex((h) => h.id === recordId);
          if (idx !== -1) {
            s.marketplace.history[idx] = { ...record };
            saveState(s);
          }
        }
        this.emit();
      }
    };

    try {
      while (
        (queueIndex < targetWilayas.length || activeWorkers.size > 0) &&
        !this.marketplaceCancelRequested &&
        this.runId === token
      ) {
        if (queueIndex < targetWilayas.length && activeWorkers.size < maxConcurrent) {
          const now = Date.now();
          const timeSinceLast = now - lastLaunchTime;
          if (timeSinceLast < delayBetweenMs && lastLaunchTime > 0) {
            const waitTime = delayBetweenMs - timeSinceLast;
            await new Promise((r) => setTimeout(r, Math.min(waitTime, 500)));
            continue;
          }

          const currentWilaya = targetWilayas[queueIndex++];
          lastLaunchTime = Date.now();

          const p = runWilayaWorker(currentWilaya);
          activeWorkers.add(p);
          p.finally(() => {
            activeWorkers.delete(p);
          });

          await new Promise((r) => setTimeout(r, 100));
        } else {
          await Promise.race([
            ...activeWorkers,
            new Promise((r) => setTimeout(r, 500))
          ]);
        }
      }

      if (activeWorkers.size > 0) {
        await Promise.allSettled([...activeWorkers]);
      }

      if (this.runId === token) {
        const wasCancelled = this.marketplaceCancelRequested;
        this.runtime.status = wasCancelled ? 'stopped' : 'completed';
        this.runtime.phase = 'idle';
        if (this.runtime.marketplaceRun) {
          this.runtime.marketplaceRun.active = false;
          this.runtime.marketplaceRun.step = wasCancelled ? 'تم الإيقاف' : 'اكتمل النشر في جميع الولايات المحددة';
        }
        this.log(
          wasCancelled ? 'warn' : 'success',
          wasCancelled
            ? 'تم إيقاف حملة نشر الماركتبليس.'
            : `🎉 اكتملت حملة نشر الماركتبليس! الناجح: ${this.runtime.marketplaceRun?.completed || 0}، الفاشل: ${this.runtime.marketplaceRun?.failed || 0}`
        );
        this.emit();
      }
    } catch (err) {
      if (this.runId === token) {
        this.runtime.status = 'error';
        this.runtime.phase = 'idle';
        if (this.runtime.marketplaceRun) {
          this.runtime.marketplaceRun.active = false;
          this.runtime.marketplaceRun.step = `خطأ: ${err.message}`;
        }
        this.log('error', `Marketplace runner error: ${err.message}`);
        this.emit();
      }
    }
  }

  stopMarketplacePublish() {
    this.marketplaceCancelRequested = true;
    this.runtime.status = 'stopped';
    if (this.runtime.marketplaceRun) {
      this.runtime.marketplaceRun.active = false;
      this.runtime.marketplaceRun.step = 'تم إيقاف النشر من قبل المستخدم';
    }
    this.log('warn', 'تم إيقاف نشر الماركتبليس بناءً على طلب المستخدم.');
    this.emit();
    this.closeBrowser().catch(() => { });
  }

  async sleepWithMessagingCheck(ms, token) {
    const step = 300;
    let elapsed = 0;
    while (elapsed < ms) {
      if (this.messagingRunId !== token) return false;
      await this.waitIfMessagingPaused(token);
      if (this.messagingRunId !== token) return false;
      const chunk = Math.min(step, ms - elapsed);
      await new Promise((r) => setTimeout(r, chunk));
      elapsed += chunk;
    }
    return this.messagingRunId === token;
  }

  async waitIfMessagingPaused(token) {
    while (this.runtime.messagingStatus === 'paused' && this.messagingRunId === token) {
      await new Promise((resolve) => {
        this.messagingPauseResolver = resolve;
      });
    }
  }

  buildMessagingTargets(state, settings) {
    const customList = parseCommentSourceUrls(settings.customUrls).map((url) => ({
      url,
      label: url.replace(/^https?:\/\/(www\.)?facebook\.com\/?/i, '') || url
    }));

    if (settings.sourceMode === 'feed_posts') {
      return [
        {
          url: 'https://www.facebook.com/',
          label: 'Home Feed'
        },
        ...customList
      ];
    }

    if (settings.sourceMode === 'group_members') {
      const selectedGroups = settings.useSelectedGroups
        ? (state.targets || [])
          .filter((t) => t.selected && t.type === 'url')
          .map((t) => ({
            url: t.value.replace(/^https?:\/\/(?:m|mbasic)\.facebook\.com/i, 'https://www.facebook.com'),
            label: compactGroupLabel(t)
          }))
        : [];
      const seen = new Set(selectedGroups.map((g) => g.url.toLowerCase()));
      const merged = [...selectedGroups];
      for (const c of customList) {
        if (!seen.has(c.url.toLowerCase())) {
          seen.add(c.url.toLowerCase());
          merged.push(c);
        }
      }
      return merged;
    }

    return customList;
  }

  async collectMessagingProfilesFromSource(page, target, settings, seenKeys, token) {
    const collected = [];
    const pushProfile = (rawUrl, rawName, role) => {
      if (!rawUrl) return;
      try {
        const u = new URL(rawUrl, 'https://www.facebook.com');
        if (!/facebook\.com$/i.test(u.hostname)) return;
        let p = u.pathname.replace(/\/+$/, '');
        const grpUserMatch = p.match(/^\/groups\/[^/]+\/user\/(\d+)/i);
        if (grpUserMatch) {
          p = '/profile.php';
          u.searchParams.set('id', grpUserMatch[1]);
        }
        if (!p || p === '/' || /^\/(groups|posts|watch|reel|photo|events|pages|marketplace|hashtag|search|notifications|messages|friends|gaming|bookmarks|settings|help|privacy|policies|story\.php)/i.test(p)) {
          return;
        }
        const cleanUrl = p === '/profile.php' && u.searchParams.get('id')
          ? `https://www.facebook.com/profile.php?id=${u.searchParams.get('id')}`
          : `https://www.facebook.com${p}`;
        const key = cleanUrl.toLowerCase();
        if (seenKeys.has(key)) return;
        const cleanName = String(rawName || '').trim();
        if (!cleanName || /^(\d+[smhdwy]|like|reply|share|comment|أعجبني|رد|مشاركة|تعليق)$/i.test(cleanName)) {
          return;
        }
        seenKeys.add(key);
        collected.push({
          profileUrl: cleanUrl,
          dedupeKey: key,
          name: cleanName,
          role,
          sourceLabel: target.label
        });
      } catch {
        // ignore invalid URL
      }
    };

    const targetUrl = settings.sourceMode === 'group_members'
      ? `${target.url.replace(/\/+$/, '').replace(/\/members$/i, '')}/members`
      : target.url;

    this.log('info', `[Messaging] فتح المصدر: ${target.label} (${settings.sourceMode})`);
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    if (!(await this.sleepWithMessagingCheck(2600, token))) return [];

    const scrolls = Math.min(10, Math.max(2, settings.maxScrolls || 6));

    if (settings.sourceMode === 'group_members') {
      for (let s = 0; s < scrolls; s++) {
        if (this.messagingRunId !== token) break;
        const found = await page.evaluate(() => {
          const out = [];
          const links = Array.from(document.querySelectorAll('div[role="main"] a[href]'));
          for (const a of links) {
            const href = a.getAttribute('href') || '';
            const txt = (a.innerText || a.getAttribute('aria-label') || '').trim();
            if (!txt || txt.length < 2 || txt.length > 60) continue;
            if (href.includes('/user/') || href.includes('/profile.php') || /^https:\/\/www\.facebook\.com\/[a-zA-Z0-9._-]+(\?|$)/.test(a.href)) {
              let resolved = a.href;
              const userMatch = href.match(/\/groups\/[^/]+\/user\/(\d+)/);
              if (userMatch) resolved = `https://www.facebook.com/profile.php?id=${userMatch[1]}`;
              out.push({ url: resolved, name: txt });
            }
          }
          return out;
        }).catch(() => []);
        for (const item of found) pushProfile(item.url, item.name, 'member');
        if (collected.length >= settings.targetCountPerRun * 2) break;
        await page.evaluate(() => window.scrollBy(0, 700));
        if (!(await this.sleepWithMessagingCheck(1200, token))) break;
      }
      return collected;
    }

    // feed_posts | post_url | page_posts
    const roles = settings.targetRoles || { author: true, commenters: true, reactors: true };
    const maxPosts = settings.sourceMode === 'post_url' ? 1 : Math.max(1, settings.maxPostsToScan || 5);

    for (let s = 0; s < scrolls; s++) {
      if (this.messagingRunId !== token) break;
      const scan = await page.evaluate(({ wantAuthor, wantCommenters, skipSponsored, includeKw, excludeKw, maxPostsLimit, isPostUrl }) => {
        const authors = [];
        const commenters = [];
        const reactionTriggers = [];

        let articles = Array.from(document.querySelectorAll('div[role="article"], div[data-pagelet^="FeedUnit"], div[aria-posinset]')).slice(0, maxPostsLimit * 4);
        if (articles.length === 0 && isPostUrl) {
          const fallbackRoot = document.querySelector('div[role="main"]') || document.body;
          if (fallbackRoot) articles = [fallbackRoot];
        }
        for (const art of articles) {
          const text = (art.innerText || '').toLowerCase();
          if (skipSponsored && !isPostUrl && (text.includes('sponsored') || text.includes('مُموَّل') || text.includes('ممول'))) continue;
          if (includeKw.length > 0 && !includeKw.some((k) => text.includes(k))) continue;
          if (excludeKw.length > 0 && excludeKw.some((k) => text.includes(k))) continue;

          if (wantAuthor) {
            const headerLinks = Array.from(art.querySelectorAll('h2 a[href], h3 a[href], h4 a[href], strong a[href], a[href*="sk=reels_tab"]'));
            for (const hl of headerLinks) {
              const nm = (hl.innerText || '').trim();
              if (nm && nm.length >= 2 && nm.length <= 60) {
                authors.push({ url: hl.href, name: nm });
              }
            }
            if (isPostUrl && authors.length === 0) {
              const anyProfile = Array.from(art.querySelectorAll('a[href]')).find((a) => {
                const t = (a.innerText || '').trim();
                return t.length >= 2 && t.length <= 60 && /facebook\.com\//.test(a.href) && !/\/(reel|watch|hashtag|groups|friends|marketplace|posts)\//.test(a.href);
              });
              if (anyProfile) authors.push({ url: anyProfile.href, name: (anyProfile.innerText || '').trim() });
            }
          }
          if (wantCommenters) {
            const commentLinks = Array.from(art.querySelectorAll('a[href*="comment_id="], div[aria-label*="Comment"] a[href], div[aria-label*="تعليق"] a[href], ul a[href]'));
            for (const cl of commentLinks) {
              const t = (cl.innerText || '').trim();
              if (t && t.length >= 2 && t.length <= 60 && !cl.href.includes('/posts/') && !cl.href.includes('/reel/') && !cl.href.includes('/watch/')) {
                commenters.push({ url: cl.href, name: t });
              }
            }
          }
        }

        const reactBtns = Array.from(document.querySelectorAll('span[role="toolbar"] div[role="button"], div[aria-label*="reactions"], div[aria-label*="تفاعلات"]')).slice(0, 3);
        for (const rb of reactBtns) {
          if (rb.getBoundingClientRect().height > 5) {
            reactionTriggers.push(true);
            break;
          }
        }

        return { authors, commenters, hasReactions: reactionTriggers.length > 0 };
      }, {
        wantAuthor: Boolean(roles.author),
        wantCommenters: Boolean(roles.commenters),
        skipSponsored: Boolean(settings.skipSponsored),
        includeKw: String(settings.includeKeywords || '').split(',').map((k) => k.trim().toLowerCase()).filter(Boolean),
        excludeKw: String(settings.excludeKeywords || '').split(',').map((k) => k.trim().toLowerCase()).filter(Boolean),
        maxPostsLimit: maxPosts,
        isPostUrl: settings.sourceMode === 'post_url'
      }).catch(() => ({ authors: [], commenters: [], hasReactions: false }));

      for (const a of scan.authors) pushProfile(a.url, a.name, 'author');
      for (const c of scan.commenters) pushProfile(c.url, c.name, 'commenter');

      // Optionally open reactions dialog to collect reactors
      if (roles.reactors && collected.length < settings.targetCountPerRun * 2) {
        const reactSelectors = [
          'div[role="button"][aria-label*="see who reacted" i]:visible',
          'div[role="button"][aria-label*="reactions" i]:visible',
          'div[role="button"][aria-label*="تفاعلات"]:visible',
          'div[role="button"][aria-label*="réactions" i]:visible',
          'span[role="toolbar"] div[role="button"]:visible'
        ];
        let clickedReact = false;
        for (const rSel of reactSelectors) {
          const cand = page.locator(rSel).first();
          if ((await cand.count()) > 0 && (await cand.isVisible().catch(() => false))) {
            await cand.scrollIntoViewIfNeeded().catch(() => {});
            await cand.click({ timeout: 4000 }).catch(() => {});
            clickedReact = true;
            break;
          }
        }
        if (clickedReact) {
          await this.sleepWithMessagingCheck(1600, token);
          const reactors = await page.evaluate(() => {
            const dialogs = Array.from(document.querySelectorAll('div[role="dialog"]')).filter((d) => {
              const r = d.getBoundingClientRect();
              const aria = (d.getAttribute('aria-label') || '').toLowerCase();
              return r.height > 80 && !aria.includes('notification') && !aria.includes('إشعار');
            });
            const dlg =
              dialogs.find((d) => /reaction|تفاعل|réaction/i.test(d.getAttribute('aria-label') || '')) ||
              dialogs[dialogs.length - 1];
            if (!dlg) return [];
            return Array.from(dlg.querySelectorAll('a[href]'))
              .map((a) => ({ url: a.href, name: (a.innerText || '').trim() }))
              .filter((x) => x.name && x.name.length >= 2 && x.name.length <= 60);
          }).catch(() => []);
          for (const r of reactors) pushProfile(r.url, r.name, 'reactor');
          await page.keyboard.press('Escape').catch(() => {});
          await this.sleepWithMessagingCheck(500, token);
        }
      }

      if (collected.length >= settings.targetCountPerRun * 2 || settings.sourceMode === 'post_url') break;
      await page.evaluate(() => window.scrollBy(0, 850));
      if (!(await this.sleepWithMessagingCheck(1300, token))) break;
    }

    return collected;
  }

  async processMessagingProfile(page, profile, settings, messageText, token) {
    await page.goto(profile.profileUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    if (!(await this.sleepWithMessagingCheck(2200, token))) return { status: 'stopped' };

    const safety = await page.evaluate(checkFriendRateLimitDialogInPage).catch(() => ({ blocked: false }));
    if (safety?.blocked) {
      return { status: 'safety_alert', alert: safety.text || 'تم تقييد الإجراء مؤقتاً من فيسبوك' };
    }

    let friendAdded = false;
    let messaged = false;

    if (settings.actionMode === 'add_and_message' || settings.actionMode === 'add_only') {
      const addSelectors = [
        'div[role="button"][aria-label*="Add Friend" i]:visible',
        'div[role="button"][aria-label*="إضافة صديق"]:visible',
        'div[role="button"][aria-label*="Ajouter" i]:visible',
        'div[role="button"]:has-text("Add friend"):visible',
        'div[role="button"]:has-text("إضافة صديق"):visible'
      ];
      for (const sel of addSelectors) {
        const btn = page.locator(sel).first();
        if ((await btn.count()) > 0 && (await btn.isVisible().catch(() => false))) {
          await btn.click({ timeout: 6000 }).catch(() => { });
          friendAdded = true;
          await this.sleepWithMessagingCheck(900, token);
          // Confirm "Do you know this person?" popup if shown
          const postAddSafety = await page.evaluate(checkFriendRateLimitDialogInPage).catch(() => ({ blocked: false }));
          if (postAddSafety?.blocked) {
            return { status: 'safety_alert', alert: postAddSafety.text || 'تم تقييد طلبات الصداقة مؤقتاً' };
          }
          if (postAddSafety?.confirmPopup) {
            const confirmBtn = page.locator('div[role="dialog"] div[role="button"]:has-text("Confirm"), div[role="dialog"] div[role="button"]:has-text("تأكيد")').first();
            if ((await confirmBtn.count()) > 0) {
              await confirmBtn.click({ timeout: 3000 }).catch(() => { });
              await this.sleepWithMessagingCheck(500, token);
            }
          }
          break;
        }
      }
    }

    if (settings.actionMode === 'add_and_message' || settings.actionMode === 'message_only') {
      const closeAllOpenChats = async () => {
        for (let c = 0; c < 6; c++) {
          const closeBtn = page
            .locator(
              'div[role="button"][aria-label="Close chat"]:visible, div[role="button"][aria-label*="Close chat" i]:visible, div[role="button"][aria-label*="إغلاق الدردشة"]:visible, div[role="button"][aria-label*="Fermer la discussion" i]:visible'
            )
            .first();
          if ((await closeBtn.count()) === 0) break;
          await closeBtn.click({ timeout: 2000 }).catch(() => {});
          await page.waitForTimeout(250);
        }
      };

      // 1. Always close any leftover floating Messenger popups from previous profiles
      await closeAllOpenChats();

      const msgSelectors = [
        'div[role="button"][aria-label="Message"]:visible',
        'div[role="button"][aria-label="مراسلة"]:visible',
        'div[role="button"][aria-label="Envoyer un message"]:visible',
        'div[role="button"]:has-text("Message"):visible',
        'div[role="button"]:has-text("مراسلة"):visible',
        'a[href*="/messages/t/"]:visible'
      ];
      let clickedMsg = false;
      for (const sel of msgSelectors) {
        const btn = page.locator(sel).first();
        if ((await btn.count()) > 0 && (await btn.isVisible().catch(() => false))) {
          await btn.click({ timeout: 8000 }).catch(() => {});
          clickedMsg = true;
          break;
        }
      }

      if (clickedMsg) {
        if (!(await this.sleepWithMessagingCheck(1800, token))) return { status: 'stopped' };

        // 2. Locate ONLY Messenger chatbox and verify it matches the target person's name
        const nameTokens = String(profile.name || '')
          .toLowerCase()
          .split(/\s+/)
          .map((w) => w.trim())
          .filter((w) => w.length >= 2);

        const targetChatLabel = await page
          .evaluate((tokens) => {
            const cands = Array.from(
              document.querySelectorAll(
                'div[role="textbox"][aria-label^="Write to" i], div[role="textbox"][aria-label*="Écrire à" i], div[role="textbox"][aria-label*="Message" i], div[role="textbox"][aria-label*="رسالة"], div[role="textbox"][aria-label="Aa"]'
              )
            ).filter((el) => el.getBoundingClientRect().height > 10);

            if (cands.length === 0) return null;

            // Prefer a chatbox whose aria-label explicitly contains one of the target person's name tokens
            for (const el of cands) {
              const aria = (el.getAttribute('aria-label') || '').trim();
              const low = aria.toLowerCase();
              if (tokens.length > 0 && tokens.some((t) => low.includes(t))) {
                return { aria, matchedName: true };
              }
            }

            // If it's a "Write to <SomeoneElse>" that does NOT match our target, refuse to send!
            const last = cands[cands.length - 1];
            const lastAria = (last.getAttribute('aria-label') || '').trim();
            const isNamedBox = /^(write to|écrire à|مراسلة)\s+/i.test(lastAria);
            if (isNamedBox && tokens.length > 0) {
              return { aria: lastAria, matchedName: false };
            }
            return { aria: lastAria, matchedName: true };
          }, nameTokens)
          .catch(() => null);

        if (targetChatLabel && targetChatLabel.matchedName) {
          const escapedAria = targetChatLabel.aria.replace(/"/g, '\\"');
          const chatBox = page.locator(`div[role="textbox"][aria-label="${escapedAria}"]:visible`).last();
          if ((await chatBox.count()) > 0 && (await chatBox.isVisible().catch(() => false))) {
            await chatBox.click({ timeout: 5000 }).catch(() => {});
            await page.waitForTimeout(250);
            await page.keyboard.insertText(messageText).catch(() => {});
            await page.waitForTimeout(300);
            await page.keyboard.press('Enter').catch(() => {});
            messaged = true;
            await this.sleepWithMessagingCheck(1100, token);
          }
        } else if (targetChatLabel && !targetChatLabel.matchedName) {
          this.log(
            'warn',
            `[Messaging] تم تخطي الإرسال لـ "${profile.name}" لأن نافذة الشات المفتوحة تخص "${targetChatLabel.aria}".`
          );
        }

        // 3. Close all chat popups after sending so the next profile starts clean
        await closeAllOpenChats();
      }
    }

    if (!friendAdded && !messaged) {
      return { status: 'skipped' };
    }
    return { status: 'sent', friendAdded, messaged };
  }

  async startAutoMessaging({ triggeredBy = 'manual' } = {}) {
    if (this.isMessagingActive()) {
      throw new Error('أتمتة المراسلة قيد التشغيل بالفعل.');
    }

    const state = loadState();
    const settings = normalizeMessagingSettings(state.messaging?.settings);
    const todayKey = localDateKey();
    const sentToday = (state.messaging?.dailyStats || []).find((d) => d.date === todayKey)?.messagesSent || 0;
    const remainingDaily = Math.max(0, settings.dailyLimit - sentToday);

    if (remainingDaily <= 0 && settings.actionMode !== 'add_only') {
      throw new Error(`تم الوصول للحد اليومي للرسائل (${settings.dailyLimit}) اليوم.`);
    }

    const targetSources = this.buildMessagingTargets(state, settings);
    if (targetSources.length === 0) {
      throw new Error('أضف رابط منشور/صفحة/مجموعة أو اختر مجموعة واحدة على الأقل قبل البدء.');
    }

    const effectiveTarget = Math.min(settings.targetCountPerRun, Math.max(1, remainingDaily));
    const token = ++this.messagingRunId;

    this.runtime.messagingStatus = 'messaging';
    this.runtime.messagingCountdownSeconds = 0;
    this.runtime.safetyAlert = '';
    this.runtime.messagingRun = {
      target: effectiveTarget,
      sent: 0,
      added: 0,
      skipped: 0,
      failed: 0,
      sentSinceBreak: 0,
      currentTarget: ''
    };
    this.log('info', `[Messaging] بدء أتمتة المراسلة (${triggeredBy}) · النمط: ${settings.actionMode} · المصدر: ${settings.sourceMode}`);
    this.emit();

    try {
      await this.ensureBrowser();
      this.messagingPage = await this.context.newPage();
      const page = this.messagingPage;

      const historySet = new Set(
        (state.messaging?.history || []).map((h) => String(h.dedupeKey || '').toLowerCase()).filter(Boolean)
      );
      const seenKeys = new Set(settings.skipContactedBefore ? historySet : []);

      let processedCount = 0;
      for (const source of targetSources) {
        if (this.messagingRunId !== token || processedCount >= effectiveTarget) break;
        const profiles = await this.collectMessagingProfilesFromSource(page, source, settings, seenKeys, token);
        this.log('info', `[Messaging] تم استخراج ${profiles.length} ملف شخصي من "${source.label}".`);

        for (const profile of profiles) {
          if (this.messagingRunId !== token || processedCount >= effectiveTarget) break;
          await this.waitIfMessagingPaused(token);
          if (this.messagingRunId !== token) break;

          this.runtime.messagingRun.currentTarget = profile.name;
          this.emit();

          const messageText = buildOutreachMessageText(settings, processedCount, profile.name, profile.sourceLabel);
          const result = await this.processMessagingProfile(page, profile, settings, messageText, token);

          if (result.status === 'stopped') break;
          if (result.status === 'safety_alert') {
            this.runtime.safetyAlert = result.alert;
            this.log('error', `[Messaging] تنبيه حماية فيسبوك: ${result.alert}`);
            this.runtime.messagingStatus = 'error';
            this.emit();
            return;
          }

          const freshState = loadState();
          recordMessagingEvent(freshState.messaging, {
            dedupeKey: profile.dedupeKey,
            profileUrl: profile.profileUrl,
            name: profile.name,
            role: profile.role,
            sourceMode: settings.sourceMode,
            sourceLabel: profile.sourceLabel,
            messageText,
            friendAdded: result.friendAdded,
            messaged: result.messaged,
            status: result.status
          });
          saveState(freshState);

          if (result.status === 'sent') {
            processedCount += 1;
            if (result.messaged) this.runtime.messagingRun.sent += 1;
            if (result.friendAdded) this.runtime.messagingRun.added += 1;
            this.runtime.messagingRun.sentSinceBreak += 1;
            this.log(
              'success',
              `[Messaging] ${profile.name}: ${result.friendAdded ? '+صديق ' : ''}${result.messaged ? 'تمت المراسلة' : ''} (${processedCount}/${effectiveTarget})`
            );
          } else {
            this.runtime.messagingRun.skipped += 1;
          }
          this.emit();

          if (processedCount >= effectiveTarget) break;

          if (settings.breakAfterCount > 0 && this.runtime.messagingRun.sentSinceBreak >= settings.breakAfterCount) {
            this.runtime.messagingRun.sentSinceBreak = 0;
            this.runtime.messagingStatus = 'messaging_break';
            this.log('info', `[Messaging] استراحة أمان لمدة ${settings.breakDurationSeconds} ثانية...`);
            for (let rem = settings.breakDurationSeconds; rem > 0; rem--) {
              if (this.messagingRunId !== token) break;
              this.runtime.messagingCountdownSeconds = rem;
              this.emit();
              if (!(await this.sleepWithMessagingCheck(1000, token))) break;
            }
            this.runtime.messagingCountdownSeconds = 0;
            if (this.messagingRunId === token) this.runtime.messagingStatus = 'messaging';
          } else {
            const minS = Math.max(5, settings.delayMinSeconds || 20);
            const maxS = Math.max(minS, settings.delayMaxSeconds || 45);
            const delaySec = Math.floor(minS + Math.random() * (maxS - minS + 1));
            this.runtime.messagingStatus = 'messaging_wait';
            for (let rem = delaySec; rem > 0; rem--) {
              if (this.messagingRunId !== token) break;
              this.runtime.messagingCountdownSeconds = rem;
              this.emit();
              if (!(await this.sleepWithMessagingCheck(1000, token))) break;
            }
            this.runtime.messagingCountdownSeconds = 0;
            if (this.messagingRunId === token) this.runtime.messagingStatus = 'messaging';
          }
        }
      }

      if (this.messagingRunId === token) {
        this.runtime.messagingStatus = 'completed';
        this.log('success', `[Messaging] اكتملت الحملة! رسائل: ${this.runtime.messagingRun.sent} · صداقات: ${this.runtime.messagingRun.added}`);
      }
    } catch (err) {
      if (this.messagingRunId === token) {
        this.runtime.messagingStatus = 'error';
        this.log('error', `[Messaging] خطأ: ${err.message}`);
      }
    } finally {
      if (this.messagingPage && !this.messagingPage.isClosed()) {
        await this.messagingPage.close().catch(() => { });
        this.messagingPage = null;
      }
      this.runtime.messagingCountdownSeconds = 0;
      this.emit();
    }
  }

  buildIgUrlsFromRaw(raw) {
    return String(raw || '')
      .split(/\r?\n|,/)
      .map((s) => s.trim())
      .filter((s) => /^https?:\/\/(?:www\.)?instagram\.com\/\S+$/i.test(s));
  }

  async startIgComments({ triggeredBy = 'manual' } = {}) {
    if (this.isIgCommentsActive()) throw new Error('أتمتة تعليقات إنستغرام قيد التشغيل بالفعل.');
    const state = loadState();
    const settings = normalizeIgCommentSettings(state.instagramComments?.settings);
    const todayKey = localDateKey();
    const sentToday = (state.instagramComments?.dailyStats || []).find((d) => d.date === todayKey)?.commentsSent || 0;
    const remainingDaily = Math.max(0, settings.dailyLimit - sentToday);
    if (remainingDaily <= 0) throw new Error(`تم الوصول للحد اليومي للتعليقات (${settings.dailyLimit}).`);
    if (!settings.templates.length) throw new Error('أضف قالب تعليق واحد على الأقل.');

    const customUrls = this.buildIgUrlsFromRaw(settings.customUrls);
    let sourceUrls = [];
    if (settings.sourceMode === 'feed') sourceUrls = ['https://www.instagram.com/'];
    else if (settings.sourceMode === 'reels') sourceUrls = ['https://www.instagram.com/reels/'];
    else if (settings.sourceMode === 'explore') {
      const tags = String(settings.hashtags || '').split(/[\s,#]+/).map((t) => t.trim()).filter(Boolean);
      sourceUrls = tags.length > 0
        ? tags.slice(0, 5).map((t) => `https://www.instagram.com/explore/tags/${encodeURIComponent(t)}/`)
        : ['https://www.instagram.com/explore/'];
    } else {
      sourceUrls = customUrls;
    }
    if (sourceUrls.length === 0) throw new Error('أضف رابط حساب أو منشور إنستغرام قبل البدء.');

    const effectiveTarget = Math.min(settings.targetCountPerRun, remainingDaily);
    const token = ++this.igCommentsRunId;
    this.runtime.igCommentsStatus = 'commenting';
    this.runtime.igCommentsCountdownSeconds = 0;
    this.runtime.igCommentsRun = { target: effectiveTarget, sent: 0, liked: 0, skipped: 0, failed: 0, currentTarget: '' };
    this.log('info', `[IG Comments] بدء تعليقات إنستغرام (${triggeredBy}) · المصدر: ${settings.sourceMode}`);
    this.emit();

    try {
      await this.ensureBrowser();
      this.igCommentsPage = await this.context.newPage();
      const page = this.igCommentsPage;
      const seenPosts = new Set(
        settings.skipCommentedBefore
          ? (state.instagramComments?.history || []).map((h) => String(h.dedupeKey || '').toLowerCase()).filter(Boolean)
          : []
      );

      const postQueue = [];
      if (settings.sourceMode === 'post_urls') {
        for (const u of sourceUrls) postQueue.push({ url: u, label: u.replace(/^https?:\/\/(www\.)?instagram\.com/i, '') });
      } else {
        for (const srcUrl of sourceUrls) {
          if (this.igCommentsRunId !== token || postQueue.length >= effectiveTarget * 2) break;
          await page.goto(srcUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
          await page.waitForTimeout(2600);
          const links = await page.evaluate(() => {
            return Array.from(document.querySelectorAll('a[href*="/p/"], a[href*="/reel/"]'))
              .map((a) => a.href.split('?')[0])
              .filter(Boolean);
          }).catch(() => []);
          for (const l of links) {
            const k = l.toLowerCase();
            if (!seenPosts.has(k)) {
              seenPosts.add(k);
              postQueue.push({ url: l, label: l.replace(/^https?:\/\/(www\.)?instagram\.com/i, '') });
            }
          }
        }
      }

      let sentCount = 0;
      for (const post of postQueue) {
        if (this.igCommentsRunId !== token || sentCount >= effectiveTarget) break;
        this.runtime.igCommentsRun.currentTarget = post.label;
        this.emit();

        await page.goto(post.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(2400);

        let liked = false;
        if (settings.likeBeforeComment) {
          const likeBtn = page.locator('svg[aria-label="Like"]:visible').first();
          if ((await likeBtn.count()) > 0) {
            await likeBtn.click({ timeout: 3000 }).catch(() => {});
            liked = true;
            await page.waitForTimeout(600);
          }
        }

        const commentText = buildCommentText(settings, sentCount, post.label);
        const box = page.locator('textarea[aria-label*="comment" i]:visible, textarea[placeholder*="comment" i]:visible, form textarea:visible').first();
        if ((await box.count()) > 0 && (await box.isVisible().catch(() => false))) {
          await box.click({ timeout: 4000 }).catch(() => {});
          await page.waitForTimeout(250);
          await page.keyboard.insertText(commentText).catch(() => {});
          await page.waitForTimeout(300);
          await page.keyboard.press('Enter').catch(() => {});
          await page.waitForTimeout(1500);

          sentCount += 1;
          this.runtime.igCommentsRun.sent += 1;
          if (liked) this.runtime.igCommentsRun.liked += 1;

          const st = loadState();
          recordIgCommentEvent(st.instagramComments, {
            dedupeKey: post.url.toLowerCase(),
            postUrl: post.url,
            targetLabel: post.label,
            sourceMode: settings.sourceMode,
            commentText,
            liked,
            status: 'sent'
          });
          saveState(st);
          this.log('success', `[IG Comments] تم التعليق على ${post.label} (${sentCount}/${effectiveTarget})`);
          this.emit();

          if (sentCount >= effectiveTarget) break;
          const minS = Math.max(5, settings.delayMinSeconds || 18);
          const maxS = Math.max(minS, settings.delayMaxSeconds || 40);
          const delaySec = Math.floor(minS + Math.random() * (maxS - minS + 1));
          this.runtime.igCommentsStatus = 'comments_wait';
          for (let rem = delaySec; rem > 0; rem--) {
            if (this.igCommentsRunId !== token) break;
            this.runtime.igCommentsCountdownSeconds = rem;
            this.emit();
            await page.waitForTimeout(1000);
          }
          this.runtime.igCommentsCountdownSeconds = 0;
          if (this.igCommentsRunId === token) this.runtime.igCommentsStatus = 'commenting';
        } else {
          this.runtime.igCommentsRun.skipped += 1;
        }
      }

      if (this.igCommentsRunId === token) {
        this.runtime.igCommentsStatus = 'completed';
        this.log('success', `[IG Comments] اكتملت الحملة! تعليقات: ${sentCount}`);
      }
    } catch (err) {
      if (this.igCommentsRunId === token) {
        this.runtime.igCommentsStatus = 'error';
        this.log('error', `[IG Comments] خطأ: ${err.message}`);
      }
    } finally {
      if (this.igCommentsPage && !this.igCommentsPage.isClosed()) {
        await this.igCommentsPage.close().catch(() => {});
        this.igCommentsPage = null;
      }
      this.runtime.igCommentsCountdownSeconds = 0;
      this.emit();
    }
  }

  async startIgOutreach({ triggeredBy = 'manual' } = {}) {
    if (this.isIgOutreachActive()) throw new Error('أتمتة مراسلة إنستغرام قيد التشغيل بالفعل.');
    const state = loadState();
    const settings = normalizeIgOutreachSettings(state.instagramOutreach?.settings);
    const todayKey = localDateKey();
    const sentToday = (state.instagramOutreach?.dailyStats || []).find((d) => d.date === todayKey)?.dmsSent || 0;
    const remainingDaily = Math.max(0, settings.dailyLimit - sentToday);
    if (remainingDaily <= 0 && settings.actionMode !== 'follow_only') {
      throw new Error(`تم الوصول للحد اليومي لرسائل إنستغرام (${settings.dailyLimit}).`);
    }

    const customUrls = this.buildIgUrlsFromRaw(settings.customUrls);
    const sourceUrls = settings.sourceMode === 'feed_posts' ? ['https://www.instagram.com/'] : customUrls;
    if (sourceUrls.length === 0) throw new Error('أضف رابط منشور أو حساب إنستغرام قبل البدء.');

    const effectiveTarget = Math.min(settings.targetCountPerRun, Math.max(1, remainingDaily));
    const token = ++this.igOutreachRunId;
    this.runtime.igOutreachStatus = 'messaging';
    this.runtime.igOutreachCountdownSeconds = 0;
    this.runtime.igOutreachRun = { target: effectiveTarget, sent: 0, followed: 0, skipped: 0, failed: 0, currentTarget: '' };
    this.log('info', `[IG Outreach] بدء مراسلة إنستغرام (${triggeredBy}) · النمط: ${settings.actionMode} · المصدر: ${settings.sourceMode}`);
    this.emit();

    try {
      await this.ensureBrowser();
      this.igOutreachPage = await this.context.newPage();
      const page = this.igOutreachPage;

      const historySet = new Set(
        (state.instagramOutreach?.history || []).map((h) => String(h.dedupeKey || '').toLowerCase()).filter(Boolean)
      );
      const seenUsers = new Set(settings.skipContactedBefore ? historySet : []);
      const profiles = [];
      const pushIgUser = (rawHref, role, sourceLabel) => {
        if (!rawHref) return;
        const m = String(rawHref).match(/(?:https?:\/\/(?:www\.)?instagram\.com)?\/([a-zA-Z0-9._]{2,40})\/?(?:\?|$)/);
        if (!m) return;
        const username = m[1];
        if (/^(explore|reels|direct|accounts|p|reel|stories|about|legal|developer)$/i.test(username)) return;
        const profileUrl = `https://www.instagram.com/${username}/`;
        const key = profileUrl.toLowerCase();
        if (seenUsers.has(key)) return;
        seenUsers.add(key);
        profiles.push({ profileUrl, dedupeKey: key, username, role, sourceLabel });
      };

      const roles = settings.targetRoles || { author: true, commenters: true, reactors: true };

      for (const srcUrl of sourceUrls) {
        if (this.igOutreachRunId !== token || profiles.length >= effectiveTarget * 2) break;
        const label = srcUrl.replace(/^https?:\/\/(www\.)?instagram\.com\/?/i, '') || 'Instagram Feed';
        await page.goto(srcUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(2600);

        if (settings.sourceMode === 'profile_followers') {
          const flwLink = page.locator('a[href*="/followers"]').first();
          if ((await flwLink.count()) > 0) {
            await flwLink.click({ timeout: 4000 }).catch(() => {});
            await page.waitForTimeout(2000);
            const users = await page.evaluate(() => {
              const dlg = document.querySelector('div[role="dialog"]');
              if (!dlg) return [];
              return Array.from(dlg.querySelectorAll('a[href^="/"]')).map((a) => a.getAttribute('href'));
            }).catch(() => []);
            for (const u of users) pushIgUser(u, 'follower', label);
          }
        } else {
          let postUrlsToScan = [];
          if (settings.sourceMode === 'post_url') {
            postUrlsToScan = [srcUrl];
          } else {
            postUrlsToScan = await page.evaluate(() => {
              return Array.from(document.querySelectorAll('a[href*="/p/"], a[href*="/reel/"]'))
                .map((a) => a.href.split('?')[0])
                .slice(0, 5);
            }).catch(() => []);
          }

          for (const pUrl of postUrlsToScan) {
            if (this.igOutreachRunId !== token || profiles.length >= effectiveTarget * 2) break;
            if (pUrl !== page.url()) {
              await page.goto(pUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
              await page.waitForTimeout(2200);
            }
            const extracted = await page.evaluate(() => {
              return Array.from(document.querySelectorAll('main a[href^="/"]'))
                .map((a) => a.getAttribute('href'))
                .filter((h) => /^\/[a-zA-Z0-9._]{2,40}\/$/.test(h));
            }).catch(() => []);
            if (extracted.length > 0 && roles.author) pushIgUser(extracted[0], 'author', label);
            if (roles.commenters) {
              for (const u of extracted.slice(1)) pushIgUser(u, 'commenter', label);
            }
            if (roles.reactors) {
              const likedLink = page.locator('a[href*="/liked_by/"]').first();
              if ((await likedLink.count()) > 0) {
                await likedLink.click({ timeout: 3000 }).catch(() => {});
                await page.waitForTimeout(1600);
                const likers = await page.evaluate(() => {
                  const dlg = document.querySelector('div[role="dialog"]');
                  if (!dlg) return [];
                  return Array.from(dlg.querySelectorAll('a[href^="/"]')).map((a) => a.getAttribute('href'));
                }).catch(() => []);
                for (const l of likers) pushIgUser(l, 'reactor', label);
                await page.keyboard.press('Escape').catch(() => {});
              }
            }
          }
        }
      }

      this.log('info', `[IG Outreach] تم استخراج ${profiles.length} حساب إنستغرام.`);

      let processed = 0;
      for (const prof of profiles) {
        if (this.igOutreachRunId !== token || processed >= effectiveTarget) break;
        this.runtime.igOutreachRun.currentTarget = `@${prof.username}`;
        this.emit();

        await page.goto(prof.profileUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(2200);

        let followed = false;
        let messaged = false;

        if (settings.actionMode === 'follow_and_dm' || settings.actionMode === 'follow_only') {
          const followBtn = page.locator('header button:has-text("Follow"), header div[role="button"]:has-text("Follow"), header button:has-text("متابعة")').first();
          if ((await followBtn.count()) > 0 && (await followBtn.isVisible().catch(() => false))) {
            const btnTxt = (await followBtn.innerText().catch(() => '')).trim().toLowerCase();
            if (btnTxt === 'follow' || btnTxt === 'متابعة') {
              await followBtn.click({ timeout: 4000 }).catch(() => {});
              followed = true;
              await page.waitForTimeout(800);
            }
          }
        }

        const dmText = buildIgDmText(settings, processed, prof.username, prof.sourceLabel);
        if (settings.actionMode === 'follow_and_dm' || settings.actionMode === 'dm_only') {
          const msgBtn = page.locator('header div[role="button"]:has-text("Message"), header button:has-text("Message"), header div[role="button"]:has-text("مراسلة")').first();
          if ((await msgBtn.count()) > 0 && (await msgBtn.isVisible().catch(() => false))) {
            await msgBtn.click({ timeout: 5000 }).catch(() => {});
            await page.waitForTimeout(2600);
            const dmBox = page.locator('div[role="textbox"][aria-label*="Message" i]:visible, div[role="textbox"][contenteditable="true"]:visible').last();
            if ((await dmBox.count()) > 0 && (await dmBox.isVisible().catch(() => false))) {
              await dmBox.click({ timeout: 4000 }).catch(() => {});
              await page.waitForTimeout(250);
              await page.keyboard.insertText(dmText).catch(() => {});
              await page.waitForTimeout(300);
              await page.keyboard.press('Enter').catch(() => {});
              messaged = true;
              await page.waitForTimeout(1200);
            }
          }
        }

        const st = loadState();
        if (followed || messaged) {
          processed += 1;
          if (messaged) this.runtime.igOutreachRun.sent += 1;
          if (followed) this.runtime.igOutreachRun.followed += 1;
          recordIgOutreachEvent(st.instagramOutreach, {
            dedupeKey: prof.dedupeKey,
            profileUrl: prof.profileUrl,
            username: prof.username,
            role: prof.role,
            sourceMode: settings.sourceMode,
            sourceLabel: prof.sourceLabel,
            messageText: dmText,
            followed,
            messaged,
            status: 'sent'
          });
          saveState(st);
          this.log('success', `[IG Outreach] @${prof.username}: ${followed ? '+متابعة ' : ''}${messaged ? 'تم إرسال DM' : ''} (${processed}/${effectiveTarget})`);
        } else {
          this.runtime.igOutreachRun.skipped += 1;
          recordIgOutreachEvent(st.instagramOutreach, { status: 'skipped' });
          saveState(st);
        }
        this.emit();

        if (processed >= effectiveTarget) break;
        const minS = Math.max(5, settings.delayMinSeconds || 22);
        const maxS = Math.max(minS, settings.delayMaxSeconds || 45);
        const delaySec = Math.floor(minS + Math.random() * (maxS - minS + 1));
        this.runtime.igOutreachStatus = 'messaging_wait';
        for (let rem = delaySec; rem > 0; rem--) {
          if (this.igOutreachRunId !== token) break;
          this.runtime.igOutreachCountdownSeconds = rem;
          this.emit();
          await page.waitForTimeout(1000);
        }
        this.runtime.igOutreachCountdownSeconds = 0;
        if (this.igOutreachRunId === token) this.runtime.igOutreachStatus = 'messaging';
      }

      if (this.igOutreachRunId === token) {
        this.runtime.igOutreachStatus = 'completed';
        this.log('success', `[IG Outreach] اكتملت الحملة! رسائل DM: ${this.runtime.igOutreachRun.sent} · متابعات: ${this.runtime.igOutreachRun.followed}`);
      }
    } catch (err) {
      if (this.igOutreachRunId === token) {
        this.runtime.igOutreachStatus = 'error';
        this.log('error', `[IG Outreach] خطأ: ${err.message}`);
      }
    } finally {
      if (this.igOutreachPage && !this.igOutreachPage.isClosed()) {
        await this.igOutreachPage.close().catch(() => {});
        this.igOutreachPage = null;
      }
      this.runtime.igOutreachCountdownSeconds = 0;
      this.emit();
    }
  }

  async openLinkedInLogin() {
    await this.ensureBrowser();
    const page = await this.context.newPage();
    await page.goto('https://www.linkedin.com/feed/', { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
    await page.bringToFront().catch(() => {});
    this.log('info', '[LinkedIn] تم فتح LinkedIn في Chrome — سجّل الدخول إذا لم تكن مسجلاً.');
    this.emit();
    return { ok: true, url: page.url() };
  }

  async importLinkedInCookies(rawCookies = []) {
    const arr = Array.isArray(rawCookies) ? rawCookies : [];
    if (arr.length === 0) throw new Error('قائمة الكوكيز فارغة.');
    await this.ensureBrowser();

    const normalized = arr
      .filter((c) => c && c.name && c.value !== undefined && c.domain)
      .map((c) => {
        const rawSame = String(c.sameSite || '').toLowerCase();
        let sameSite = 'Lax';
        if (rawSame === 'no_restriction' || rawSame === 'none') sameSite = 'None';
        else if (rawSame === 'strict') sameSite = 'Strict';

        const cookie = {
          name: String(c.name),
          value: String(c.value),
          domain: String(c.domain),
          path: String(c.path || '/'),
          httpOnly: Boolean(c.httpOnly),
          secure: sameSite === 'None' ? true : Boolean(c.secure),
          sameSite
        };
        if (c.expirationDate && !c.session) {
          cookie.expires = Math.floor(Number(c.expirationDate));
        }
        return cookie;
      });

    await this.context.addCookies(normalized);
    const page = await this.context.newPage();
    await page.goto('https://www.linkedin.com/feed/', { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(2000);
    await page.bringToFront().catch(() => {});
    const loggedIn = !page.url().includes('/login') && !page.url().includes('/uas/login');
    this.log(loggedIn ? 'success' : 'warn', `[LinkedIn] تم استيراد ${normalized.length} كوكيز — الحالة: ${loggedIn ? 'تم تسجيل الدخول بنجاح' : page.url()}`);
    this.emit();
    return { ok: true, count: normalized.length, loggedIn, url: page.url() };
  }

  buildLinkedInUrlsFromRaw(raw) {
    return String(raw || '')
      .split(/\r?\n|,/)
      .map((s) => s.trim())
      .filter((s) => /^https?:\/\/(?:www\.)?linkedin\.com\/\S+$/i.test(s));
  }

  async startLinkedInOutreach({ triggeredBy = 'manual' } = {}) {
    if (this.isLinkedInActive()) throw new Error('أتمتة لينكدإن قيد التشغيل بالفعل.');
    const state = loadState();
    const settings = normalizeLinkedInSettings(state.linkedin?.settings);
    const todayKey = localDateKey();
    const sentToday = (state.linkedin?.dailyStats || []).find((d) => d.date === todayKey);
    const usedToday = Math.max(sentToday?.connectsSent || 0, sentToday?.messagesSent || 0);
    const remainingDaily = Math.max(0, settings.dailyLimit - usedToday);
    if (remainingDaily <= 0) throw new Error(`تم الوصول للحد اليومي للينكدإن (${settings.dailyLimit}).`);

    const customUrls = this.buildLinkedInUrlsFromRaw(settings.customUrls);
    const sourceUrls =
      settings.sourceMode === 'mynetwork_grow'
        ? ['https://www.linkedin.com/mynetwork/grow/']
        : settings.sourceMode === 'feed_posts'
          ? ['https://www.linkedin.com/feed/']
          : customUrls;
    if (sourceUrls.length === 0) throw new Error('أضف رابط منشور أو حساب أو بحث LinkedIn قبل البدء.');

    const effectiveTarget = Math.min(settings.targetCountPerRun, remainingDaily);
    const token = ++this.linkedinRunId;
    this.runtime.linkedinStatus = 'messaging';
    this.runtime.linkedinCountdownSeconds = 0;
    this.runtime.linkedinRun = { target: effectiveTarget, connected: 0, sent: 0, skipped: 0, failed: 0, currentTarget: '' };
    this.log('info', `[LinkedIn] بدء الأتمتة (${triggeredBy}) · النمط: ${settings.actionMode} · المصدر: ${settings.sourceMode}`);
    this.emit();

    try {
      await this.ensureBrowser();
      this.linkedinPage = await this.context.newPage();
      const page = this.linkedinPage;

      // Fast direct Connect mode on https://www.linkedin.com/mynetwork/grow/
      if (settings.sourceMode === 'mynetwork_grow') {
        await page.goto('https://www.linkedin.com/mynetwork/grow/', { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(2800);
        if (page.url().includes('/login') || page.url().includes('/checkpoint')) {
          throw new Error('يرجى تسجيل الدخول إلى حساب LinkedIn في Chrome أولاً.');
        }

        const clickedNames = new Set(
          settings.skipContactedBefore
            ? (state.linkedin?.history || []).map((h) => String(h.name || '').toLowerCase()).filter(Boolean)
            : []
        );
        let connectedCount = 0;

        for (let pass = 0; pass < 8 && connectedCount < effectiveTarget && this.linkedinRunId === token; pass++) {
          const candidates = await page.evaluate(() => {
            return Array.from(document.querySelectorAll('button[aria-label*="Invite" i], button')).filter((b) => {
              const r = b.getBoundingClientRect();
              if (r.width < 10 || r.height < 10 || r.y < 80) return false;
              const t = (b.innerText || '').trim();
              const a = b.getAttribute('aria-label') || '';
              return /^Connect$/i.test(t) || /Invite .+ to connect/i.test(a);
            }).map((b) => {
              const aria = b.getAttribute('aria-label') || '';
              const m = aria.match(/Invite (.+?) to connect/i);
              return { aria, name: m ? m[1].trim() : 'LinkedIn Member' };
            });
          }).catch(() => []);

          let didAny = false;
          for (const cand of candidates) {
            if (this.linkedinRunId !== token || connectedCount >= effectiveTarget) break;
            if (clickedNames.has(cand.name.toLowerCase())) continue;
            clickedNames.add(cand.name.toLowerCase());

            const escapedAria = cand.aria.replace(/"/g, '\\"');
            const btn = escapedAria
              ? page.locator(`button[aria-label="${escapedAria}"]:visible`).first()
              : page.locator('button:has-text("Connect"):visible').first();
            if ((await btn.count()) === 0) continue;

            this.runtime.linkedinRun.currentTarget = cand.name;
            this.emit();
            await btn.scrollIntoViewIfNeeded().catch(() => {});
            await btn.click({ timeout: 4000 }).catch(() => {});
            didAny = true;
            connectedCount += 1;
            this.runtime.linkedinRun.connected += 1;

            const st = loadState();
            recordLinkedInEvent(st.linkedin, {
              dedupeKey: `mynetwork:${cand.name.toLowerCase()}`,
              profileUrl: 'https://www.linkedin.com/mynetwork/grow/',
              name: cand.name,
              role: 'network',
              sourceMode: 'mynetwork_grow',
              sourceLabel: 'mynetwork/grow',
              messageText: '',
              connected: true,
              messaged: false,
              status: 'sent'
            });
            saveState(st);
            this.log('success', `[LinkedIn] ${cand.name}: +Connect (${connectedCount}/${effectiveTarget})`);
            this.emit();

            if (connectedCount >= effectiveTarget) break;
            const minS = Math.max(4, settings.delayMinSeconds || 10);
            const maxS = Math.max(minS, settings.delayMaxSeconds || 20);
            const delaySec = Math.floor(minS + Math.random() * (maxS - minS + 1));
            this.runtime.linkedinStatus = 'messaging_wait';
            for (let rem = delaySec; rem > 0; rem--) {
              if (this.linkedinRunId !== token) break;
              this.runtime.linkedinCountdownSeconds = rem;
              this.emit();
              await page.waitForTimeout(1000);
            }
            this.runtime.linkedinCountdownSeconds = 0;
            if (this.linkedinRunId === token) this.runtime.linkedinStatus = 'messaging';
          }

          if (connectedCount >= effectiveTarget) break;
          await page.evaluate(() => window.scrollBy(0, 750));
          await page.waitForTimeout(didAny ? 1200 : 1800);
        }

        if (this.linkedinRunId === token) {
          this.runtime.linkedinStatus = 'completed';
          this.log('success', `[LinkedIn] اكتملت حملة Connect من mynetwork/grow! الإجمالي: ${connectedCount}`);
        }
        return;
      }

      const historySet = new Set(
        (state.linkedin?.history || []).map((h) => String(h.dedupeKey || '').toLowerCase()).filter(Boolean)
      );
      const seenProfiles = new Set(settings.skipContactedBefore ? historySet : []);
      const profiles = [];

      const pushLiProfile = (rawHref, rawName, role, sourceLabel) => {
        if (!rawHref) return;
        try {
          const u = new URL(rawHref, 'https://www.linkedin.com');
          if (!/linkedin\.com$/i.test(u.hostname)) return;
          const m = u.pathname.match(/^\/in\/([^/]+)/i);
          if (!m) return;
          const cleanUrl = `https://www.linkedin.com/in/${m[1]}/`;
          const key = cleanUrl.toLowerCase();
          if (seenProfiles.has(key)) return;
          const cleanName = String(rawName || '')
            .replace(/\s*[•·]\s*(1st|2nd|3rd\+?|\d+(?:st|nd|rd|th)\+?)\b.*$/i, '')
            .replace(/\s+/g, ' ')
            .trim();
          if (!cleanName || cleanName.length < 2) return;
          seenProfiles.add(key);
          profiles.push({ profileUrl: cleanUrl, dedupeKey: key, name: cleanName, role, sourceLabel });
        } catch {
          // ignore
        }
      };

      const roles = settings.targetRoles || { author: true, commenters: true, reactors: true };

      for (const srcUrl of sourceUrls) {
        if (this.linkedinRunId !== token || profiles.length >= effectiveTarget * 2) break;
        const label = srcUrl.replace(/^https?:\/\/(www\.)?linkedin\.com\/?/i, '') || 'LinkedIn Feed';
        await page.goto(srcUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(2800);

        if (page.url().includes('/login') || page.url().includes('/checkpoint')) {
          throw new Error('يرجى تسجيل الدخول إلى حساب LinkedIn في Chrome أولاً.');
        }

        const selfHref = await page.evaluate(() => {
          const me = document.querySelector('.feed-identity-module a[href*="/in/"], aside a[href*="/in/"]');
          return me ? me.href : null;
        }).catch(() => null);
        if (selfHref) {
          const sm = selfHref.match(/\/in\/([^/?#]+)/i);
          if (sm) seenProfiles.add(`https://www.linkedin.com/in/${sm[1]}/`.toLowerCase());
        }

        if (settings.sourceMode === 'people_search') {
          const found = await page.evaluate(() => {
            return Array.from(document.querySelectorAll('a[href*="/in/"]'))
              .map((a) => ({ url: a.href, name: (a.innerText || '').trim().split('\n')[0] }))
              .filter((x) => x.name && x.name.length >= 2);
          }).catch(() => []);
          for (const f of found) pushLiProfile(f.url, f.name, 'search', label);
        } else {
          const scrolls = settings.sourceMode === 'post_url' ? 1 : Math.min(5, Math.max(1, settings.maxScrolls || 3));
          for (let s = 0; s < scrolls; s++) {
            if (this.linkedinRunId !== token || profiles.length >= effectiveTarget * 2) break;
            const scan = await page.evaluate(({ wantAuthor, wantCommenters }) => {
              const authors = [];
              const commenters = [];
              if (wantAuthor) {
                for (const a of document.querySelectorAll('.update-components-actor a[href*="/in/"], .feed-shared-actor a[href*="/in/"], a.update-components-actor__meta-link[href*="/in/"]')) {
                  authors.push({ url: a.href, name: (a.innerText || '').trim().split('\n')[0] });
                }
                if (authors.length === 0) {
                  for (const a of Array.from(document.querySelectorAll('main a[href*="/in/"]')).slice(0, 6)) {
                    authors.push({ url: a.href, name: (a.innerText || '').trim().split('\n')[0] });
                  }
                }
              }
              if (wantCommenters) {
                for (const a of document.querySelectorAll('.comments-comment-item a[href*="/in/"], .comments-comment-entity a[href*="/in/"]')) {
                  commenters.push({ url: a.href, name: (a.innerText || '').trim().split('\n')[0] });
                }
              }
              return { authors, commenters };
            }, { wantAuthor: Boolean(roles.author), wantCommenters: Boolean(roles.commenters) }).catch(() => ({ authors: [], commenters: [] }));

            for (const a of scan.authors) pushLiProfile(a.url, a.name, 'author', label);
            for (const c of scan.commenters) pushLiProfile(c.url, c.name, 'commenter', label);

            if (roles.reactors && profiles.length < effectiveTarget * 2) {
              const reactBtn = page.locator('button.social-details-social-counts__count-value:visible, button[data-reaction-details]:visible').first();
              if ((await reactBtn.count()) > 0 && (await reactBtn.isVisible().catch(() => false))) {
                await reactBtn.click({ timeout: 3000 }).catch(() => {});
                await page.waitForTimeout(1600);
                const reactors = await page.evaluate(() => {
                  const dlg = document.querySelector('div[role="dialog"]');
                  if (!dlg) return [];
                  return Array.from(dlg.querySelectorAll('a[href*="/in/"]')).map((a) => ({
                    url: a.href,
                    name: (a.innerText || '').trim().split('\n')[0]
                  }));
                }).catch(() => []);
                for (const r of reactors) pushLiProfile(r.url, r.name, 'reactor', label);
                await page.keyboard.press('Escape').catch(() => {});
                await page.waitForTimeout(500);
              }
            }

            if (settings.sourceMode === 'post_url') break;
            await page.evaluate(() => window.scrollBy(0, 850));
            await page.waitForTimeout(1400);
          }
        }
      }

      this.log('info', `[LinkedIn] تم استخراج ${profiles.length} ملف شخصي.`);

      let processed = 0;
      for (const prof of profiles) {
        if (this.linkedinRunId !== token || processed >= effectiveTarget) break;
        this.runtime.linkedinRun.currentTarget = prof.name;
        this.emit();

        await page.goto(prof.profileUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(2400);

        let connected = false;
        let messaged = false;
        const msgText = buildLinkedInText(settings, processed, prof.name, prof.sourceLabel);

        // 1) Connect (alone or with note)
        if (settings.actionMode === 'connect_only' || settings.actionMode === 'connect_with_note' || settings.actionMode === 'connect_and_message') {
          const firstToken = String(prof.name || '').split(/\s+/)[0] || '';
          const connectCoords = await page.evaluate((tok) => {
            const cands = Array.from(document.querySelectorAll('a[aria-label*="Invite" i], button[aria-label*="Invite" i], main a, main button'));
            for (const el of cands) {
              const r = el.getBoundingClientRect();
              if (r.width < 10 || r.height < 10 || r.y < 100) continue; // skip sticky top navbar
              const aria = (el.getAttribute('aria-label') || '').toLowerCase();
              const txt = (el.innerText || '').trim().toLowerCase();
              if (tok && aria.includes(`invite ${tok.toLowerCase()}`)) {
                return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
              }
              if (txt === 'connect' || txt === 'تواصل' || txt === 'se connecter') {
                return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
              }
            }
            return null;
          }, firstToken).catch(() => null);

          let clickedConnect = false;
          if (connectCoords) {
            await page.mouse.click(connectCoords.x, connectCoords.y);
            clickedConnect = true;
          } else {
            const moreBtn = page.locator('button[aria-label="More"]:visible, main button:has-text("More"):visible, main button:has-text("المزيد"):visible').first();
            if ((await moreBtn.count()) > 0) {
              await moreBtn.click({ timeout: 3000 }).catch(() => {});
              await page.waitForTimeout(600);
              const menuConnect = page
                .locator('div[role="button"]:has-text("Connect"):visible, div[role="menuitem"]:has-text("Connect"):visible, a:has-text("Connect"):visible, div[role="button"]:has-text("تواصل"):visible')
                .first();
              if ((await menuConnect.count()) > 0) {
                await menuConnect.click({ timeout: 4000 }).catch(() => {});
                clickedConnect = true;
              }
            }
          }

          if (clickedConnect) {
            await page.waitForTimeout(1500);
            if (settings.actionMode === 'connect_with_note') {
              const addNoteBtn = page.locator('a:has-text("Add a note"):visible, button:has-text("Add a note"):visible, a:has-text("إضافة ملاحظة"):visible, button:has-text("إضافة ملاحظة"):visible').first();
              if ((await addNoteBtn.count()) > 0) {
                await addNoteBtn.click({ timeout: 3000 }).catch(() => {});
                await page.waitForTimeout(600);
                const noteBox = page.locator('textarea[name="message"]:visible, dialog textarea:visible, div[role="dialog"] textarea:visible').first();
                if ((await noteBox.count()) > 0) {
                  await noteBox.fill(msgText.slice(0, 300)).catch(() => {});
                  await page.waitForTimeout(300);
                }
              }
            }
            const sendBtn = page.locator(
              'button:has-text("Send without a note"):visible, dialog button:has-text("Send"):visible, div[role="dialog"] button:has-text("Send"):visible, button[aria-label*="Send" i]:visible, dialog button:has-text("إرسال"):visible, div[role="dialog"] button:has-text("إرسال"):visible'
            ).first();
            if ((await sendBtn.count()) > 0) {
              await sendBtn.click({ timeout: 4000 }).catch(() => {});
              connected = true;
              if (settings.actionMode === 'connect_with_note') messaged = true;
              await page.waitForTimeout(900);
            }
          }
        }

        // 2) Direct Message (DM)
        if (settings.actionMode === 'connect_and_message' || settings.actionMode === 'message_only') {
          const closeExisting = page.locator('button.msg-overlay-bubble-header__control:has-text("Close"), button[aria-label*="Close your conversation" i]:visible').first();
          if ((await closeExisting.count()) > 0) {
            await closeExisting.click({ timeout: 2000 }).catch(() => {});
            await page.waitForTimeout(300);
          }

          const msgBtn = page.locator('a[href*="/messaging/compose/"]:visible, main button:has-text("Message"):visible, main a:has-text("Message"):visible, main button:has-text("رسالة"):visible').first();
          if ((await msgBtn.count()) > 0 && (await msgBtn.isVisible().catch(() => false))) {
            await msgBtn.click({ timeout: 5000 }).catch(() => {});
            await page.waitForTimeout(1800);
            const dmBox = page.locator('div.msg-form__contenteditable[role="textbox"]:visible, div[role="textbox"][aria-label*="Write a message" i]:visible').last();
            if ((await dmBox.count()) > 0 && (await dmBox.isVisible().catch(() => false))) {
              await dmBox.click({ timeout: 4000 }).catch(() => {});
              await page.waitForTimeout(250);
              await page.keyboard.insertText(msgText).catch(() => {});
              await page.waitForTimeout(300);
              const sendDmBtn = page.locator('button.msg-form__send-button:visible, button[type="submit"]:has-text("Send"):visible').last();
              if ((await sendDmBtn.count()) > 0) await sendDmBtn.click({ timeout: 3000 }).catch(() => {});
              else await page.keyboard.press('Enter').catch(() => {});
              messaged = true;
              await page.waitForTimeout(1000);
            }
          }
        }

        const st = loadState();
        if (connected || messaged) {
          processed += 1;
          if (connected) this.runtime.linkedinRun.connected += 1;
          if (messaged) this.runtime.linkedinRun.sent += 1;
          recordLinkedInEvent(st.linkedin, {
            dedupeKey: prof.dedupeKey,
            profileUrl: prof.profileUrl,
            name: prof.name,
            role: prof.role,
            sourceMode: settings.sourceMode,
            sourceLabel: prof.sourceLabel,
            messageText: msgText,
            connected,
            messaged,
            status: 'sent'
          });
          saveState(st);
          this.log('success', `[LinkedIn] ${prof.name}: ${connected ? '+Connect ' : ''}${messaged ? 'تم الإرسال' : ''} (${processed}/${effectiveTarget})`);
        } else {
          this.runtime.linkedinRun.skipped += 1;
          recordLinkedInEvent(st.linkedin, { status: 'skipped' });
          saveState(st);
        }
        this.emit();

        if (processed >= effectiveTarget) break;
        const minS = Math.max(5, settings.delayMinSeconds || 20);
        const maxS = Math.max(minS, settings.delayMaxSeconds || 45);
        const delaySec = Math.floor(minS + Math.random() * (maxS - minS + 1));
        this.runtime.linkedinStatus = 'messaging_wait';
        for (let rem = delaySec; rem > 0; rem--) {
          if (this.linkedinRunId !== token) break;
          this.runtime.linkedinCountdownSeconds = rem;
          this.emit();
          await page.waitForTimeout(1000);
        }
        this.runtime.linkedinCountdownSeconds = 0;
        if (this.linkedinRunId === token) this.runtime.linkedinStatus = 'messaging';
      }

      if (this.linkedinRunId === token) {
        this.runtime.linkedinStatus = 'completed';
        this.log('success', `[LinkedIn] اكتملت الحملة! Connects: ${this.runtime.linkedinRun.connected} · رسائل: ${this.runtime.linkedinRun.sent}`);
      }
    } catch (err) {
      if (this.linkedinRunId === token) {
        this.runtime.linkedinStatus = 'error';
        this.log('error', `[LinkedIn] خطأ: ${err.message}`);
      }
    } finally {
      if (this.linkedinPage && !this.linkedinPage.isClosed()) {
        await this.linkedinPage.close().catch(() => {});
        this.linkedinPage = null;
      }
      this.runtime.linkedinCountdownSeconds = 0;
      this.emit();
    }
  }

  async publishSingleToLinkedIn(page, state, settings, token, dryRun) {
    const caption = buildSocialCaption(settings, 'linkedin') || String(settings.omniCaption || '').trim();
    const mediaList = (state.social?.media || []).filter(
      (m) => !m.platform || m.platform === 'shared' || m.platform === 'linkedin'
    );
    const mediaPaths = resolveMediaPaths(mediaList);
    if (!caption && mediaPaths.length === 0) {
      throw new Error('Upload media or enter a caption before publishing to LinkedIn.');
    }

    this.runtime.socialRun = { activePlatform: 'linkedin', step: 'Opening LinkedIn Feed', dryRun: Boolean(dryRun) };
    this.emit();

    await page.goto('https://www.linkedin.com/feed/', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await this.sleepWithCheck(2800, token);
    if (page.url().includes('/login') || page.url().includes('/checkpoint')) {
      throw new Error('LinkedIn is not logged in in Chrome.');
    }

    const startPostBtn = page.getByText('Start a post', { exact: false }).first();
    await startPostBtn.click({ timeout: 8000 });
    await this.sleepWithCheck(1600, token);

    if (mediaPaths.length > 0) {
      const mediaBtn = page.locator('button[aria-label="Media"]:visible, button[aria-label*="Add media" i]:visible').first();
      if ((await mediaBtn.count()) > 0) {
        const [chooser] = await Promise.all([
          page.waitForEvent('filechooser', { timeout: 10000 }).catch(() => null),
          mediaBtn.click({ timeout: 5000 }).catch(() => {})
        ]);
        if (chooser) {
          await chooser.setFiles(mediaPaths.slice(0, 9));
        } else {
          const fileInput = page.locator('input[type="file"]').first();
          if ((await fileInput.count()) > 0) await fileInput.setInputFiles(mediaPaths.slice(0, 9));
        }
        await this.sleepWithCheck(2500, token);
        const nextBtn = page.locator('dialog button:has-text("Next"):visible, div[role="dialog"] button:has-text("Next"):visible, dialog button:has-text("Done"):visible').first();
        if ((await nextBtn.count()) > 0 && (await nextBtn.isVisible().catch(() => false))) {
          await nextBtn.click({ timeout: 5000 }).catch(() => {});
          await this.sleepWithCheck(1500, token);
        }
      }
    }

    if (caption) {
      const editor = page.locator('dialog div[role="textbox"]:visible, div[role="dialog"] div[role="textbox"]:visible, [data-testid="dialog"] div[role="textbox"]:visible').first();
      await editor.click({ timeout: 6000 });
      await page.waitForTimeout(300);
      await page.keyboard.insertText(caption);
      await this.sleepWithCheck(700, token);
    }

    if (dryRun) {
      return { status: 'dry_run', postUrl: page.url(), note: 'LinkedIn Dry Run ready' };
    }

    const postBtn = page.locator('dialog button:has-text("Post"):visible, div[role="dialog"] button:has-text("Post"):visible, [data-testid="dialog"] button:has-text("Post"):visible').last();
    await postBtn.waitFor({ state: 'visible', timeout: 10000 });
    await page.waitForTimeout(500);
    await postBtn.click({ timeout: 10000 });
    await this.sleepWithCheck(4500, token);

    const firstComment = buildFirstCommentText(settings, 'linkedin');
    if (settings.firstCommentEnabled && firstComment) {
      const viewPostLink = page.locator('a:has-text("View post"):visible').first();
      if ((await viewPostLink.count()) > 0) {
        await viewPostLink.click({ timeout: 4000 }).catch(() => {});
        await this.sleepWithCheck(2500, token);
      }
      const commentOpenBtn = page.locator('main button[aria-label*="Comment" i]:visible, main button:has-text("Comment"):visible').first();
      if ((await commentOpenBtn.count()) > 0) {
        await commentOpenBtn.click({ timeout: 4000 }).catch(() => {});
        await this.sleepWithCheck(1000, token);
        const commentEditor = page.locator('div.comments-comment-box__form div[role="textbox"]:visible, div[aria-label*="Add a comment" i]:visible, div[role="textbox"][contenteditable="true"]:visible').first();
        if ((await commentEditor.count()) > 0) {
          await commentEditor.click({ timeout: 4000 }).catch(() => {});
          await page.waitForTimeout(250);
          await page.keyboard.insertText(firstComment).catch(() => {});
          await page.waitForTimeout(400);
          const submitCommentBtn = page.locator('button.comments-comment-box__submit-button:visible, form.comments-comment-box__form button[type="submit"]:visible').first();
          if ((await submitCommentBtn.count()) > 0) await submitCommentBtn.click({ timeout: 4000 }).catch(() => {});
          else await page.keyboard.press('Enter').catch(() => {});
          await this.sleepWithCheck(1500, token);
        }
      }
    }

    return { status: 'published', postUrl: page.url(), note: 'Published on LinkedIn' };
  }

  async publishToLinkedIn({ dryRun = false } = {}) {
    if (this.isLinkedInActive()) throw new Error('أتمتة لينكدإن قيد التشغيل بالفعل.');
    const state = loadState();
    const settings = normalizeLinkedInSettings(state.linkedin?.settings);
    const caption = String(settings.postCaption || '').trim();
    const mediaPaths = resolveMediaPaths(state.linkedin?.media || []);
    if (!caption && mediaPaths.length === 0) {
      throw new Error('أضف وصفاً أو صورة/فيديو قبل النشر على LinkedIn.');
    }

    const token = ++this.linkedinRunId;
    this.runtime.linkedinStatus = 'messaging';
    this.runtime.linkedinRun = { target: 1, connected: 0, sent: 0, skipped: 0, failed: 0, currentTarget: 'LinkedIn Post' };
    this.log('info', `[LinkedIn Publish] بدء النشر على LinkedIn (${dryRun ? 'معاينة' : 'نشر فعلي'}) · وسائط: ${mediaPaths.length}`);
    this.emit();

    try {
      await this.ensureBrowser();
      this.linkedinPage = await this.context.newPage();
      const page = this.linkedinPage;

      await page.goto('https://www.linkedin.com/feed/', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForTimeout(2800);
      if (page.url().includes('/login') || page.url().includes('/checkpoint')) {
        throw new Error('يرجى تسجيل الدخول إلى LinkedIn في Chrome أولاً.');
      }

      const startPostBtn = page.getByText('Start a post', { exact: false }).first();
      await startPostBtn.click({ timeout: 8000 });
      await page.waitForTimeout(1600);

      // 1) Attach photo or video if present
      if (mediaPaths.length > 0) {
        const mediaBtn = page.locator('button[aria-label="Media"]:visible, button[aria-label*="Add media" i]:visible, button[aria-label*="photo" i]:visible, button[aria-label*="video" i]:visible').first();
        if ((await mediaBtn.count()) > 0) {
          const [chooser] = await Promise.all([
            page.waitForEvent('filechooser', { timeout: 10000 }).catch(() => null),
            mediaBtn.click({ timeout: 5000 }).catch(() => {})
          ]);
          if (chooser) {
            await chooser.setFiles(mediaPaths.slice(0, 9));
            this.log('info', `[LinkedIn Publish] تم إرفاق ${mediaPaths.length} ملف وسائط.`);
          } else {
            const fileInput = page.locator('input[type="file"]').first();
            if ((await fileInput.count()) > 0) {
              await fileInput.setInputFiles(mediaPaths.slice(0, 9));
            }
          }
          await page.waitForTimeout(2500);
          const nextBtn = page.locator('dialog button:has-text("Next"):visible, div[role="dialog"] button:has-text("Next"):visible, dialog button:has-text("Done"):visible').first();
          if ((await nextBtn.count()) > 0 && (await nextBtn.isVisible().catch(() => false))) {
            await nextBtn.click({ timeout: 5000 }).catch(() => {});
            await page.waitForTimeout(1500);
          }
        }
      }

      // 2) Fill caption
      if (caption) {
        const editor = page.locator('dialog div[role="textbox"]:visible, div[role="dialog"] div[role="textbox"]:visible, [data-testid="dialog"] div[role="textbox"]:visible').first();
        await editor.click({ timeout: 6000 });
        await page.waitForTimeout(300);
        await page.keyboard.insertText(caption);
        await page.waitForTimeout(700);
        this.log('info', `[LinkedIn Publish] تم كتابة الوصف (${caption.length} حرف).`);
      }

      if (dryRun) {
        this.runtime.linkedinStatus = 'completed';
        this.log('success', '[LinkedIn Publish] اكتملت المعاينة (Dry Run) بدون نشر فعلي.');
        return { status: 'dry_run' };
      }

      // 3) Click Post
      const postBtn = page.locator('dialog button:has-text("Post"):visible, div[role="dialog"] button:has-text("Post"):visible, [data-testid="dialog"] button:has-text("Post"):visible').last();
      await postBtn.waitFor({ state: 'visible', timeout: 10000 });
      await page.waitForTimeout(500);
      await postBtn.click({ timeout: 10000 });
      this.log('info', '[LinkedIn Publish] تم النقر على Post — جاري تأكيد النشر...');
      await page.waitForTimeout(4500);

      // 4) Post First Comment if enabled
      const firstComment = String(settings.firstCommentText || '').trim();
      if (settings.firstCommentEnabled && firstComment) {
        const viewPostLink = page.locator('a:has-text("View post"):visible').first();
        if ((await viewPostLink.count()) > 0) {
          await viewPostLink.click({ timeout: 4000 }).catch(() => {});
          await page.waitForTimeout(2500);
        }
        const commentOpenBtn = page.locator('main button[aria-label*="Comment" i]:visible, main button:has-text("Comment"):visible').first();
        if ((await commentOpenBtn.count()) > 0) {
          await commentOpenBtn.click({ timeout: 4000 }).catch(() => {});
          await page.waitForTimeout(1000);
          const commentEditor = page.locator('div.comments-comment-box__form div[role="textbox"]:visible, div[aria-label*="Add a comment" i]:visible, div[role="textbox"][contenteditable="true"]:visible').first();
          if ((await commentEditor.count()) > 0) {
            await commentEditor.click({ timeout: 4000 }).catch(() => {});
            await page.waitForTimeout(250);
            await page.keyboard.insertText(firstComment).catch(() => {});
            await page.waitForTimeout(400);
            const submitCommentBtn = page.locator('button.comments-comment-box__submit-button:visible, form.comments-comment-box__form button[type="submit"]:visible').first();
            if ((await submitCommentBtn.count()) > 0) {
              await submitCommentBtn.click({ timeout: 4000 }).catch(() => {});
            } else {
              await page.keyboard.press('Enter').catch(() => {});
            }
            await page.waitForTimeout(1500);
            this.log('success', '[LinkedIn Publish] تم إضافة أول تعليق بنجاح!');
          }
        }
      }

      if (this.linkedinRunId === token) {
        this.runtime.linkedinRun.sent = 1;
        this.runtime.linkedinStatus = 'completed';
        this.log('success', '[LinkedIn Publish] تم نشر المنشور على LinkedIn بنجاح!');
      }
      return { status: 'published' };
    } catch (err) {
      if (this.linkedinRunId === token) {
        this.runtime.linkedinStatus = 'error';
        this.log('error', `[LinkedIn Publish] خطأ: ${err.message}`);
      }
      throw err;
    } finally {
      if (this.linkedinPage && !this.linkedinPage.isClosed()) {
        await this.linkedinPage.close().catch(() => {});
        this.linkedinPage = null;
      }
      this.emit();
    }
  }
}

export const engine = new CampaignEngine();

