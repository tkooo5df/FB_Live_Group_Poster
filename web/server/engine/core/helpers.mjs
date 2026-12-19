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
} from '../../store.mjs';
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
} from '../../domScripts.mjs';
import {
  generateScenePlan,
  buildDirectorPrompt,
  buildFinalScenes,
  extractJson,
  validate,
  snapDuration,
  FLOW_INSTRUCTION,
  VALID_DURATIONS
} from '../../director.mjs';


const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const SERVER_DIR = path.resolve(__dirname, '..', '..');

export function isScheduleDurationExpired(settings, now = new Date()) {
  const days = Number(settings?.scheduleDurationDays) || 0;
  if (days <= 0 || !settings?.scheduleStartDate) return false;
  const [y, m, d] = String(settings.scheduleStartDate).split('-').map((n) => Number.parseInt(n, 10));
  if (!y || !m || !d) return false;
  const startDay = new Date(y, m - 1, d, 0, 0, 0, 0);
  const todayDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const diffDays = Math.floor((todayDay.getTime() - startDay.getTime()) / 86400000);
  return diffDays >= days;
}

export function computeNextScheduledAt(settings, now = new Date()) {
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

export function resolveMediaPaths(mediaList) {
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

export function findBrowserExecutable() {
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

