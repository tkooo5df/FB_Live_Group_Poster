/**
 * DOM automation helpers for Playwright evaluation against m.facebook.com / www.facebook.com.
 * Returns bounding-box coordinates so the Node/Playwright engine can perform real trusted clicks
 * and trusted keyboard input, with DOM fallbacks.
 */

export function collectGroupLinksInPage() {
  const seen = new Set();
  const out = [];
  const skip = new Set(['feed', 'discover', 'yours', 'joins', 'groups', 'create', 'categories']);
  const ignoredLabels = new Set([
    'view group',
    'عرض المجموعة',
    'voir le groupe',
    'see all',
    'عرض الكل',
    'your feed',
    'discover',
    'your groups',
    'مجموعاتك',
    'create new group',
    'إنشاء مجموعة جديدة',
    'join',
    'joined',
    'انضمام',
    'تم الانضمام'
  ]);
  const links = document.querySelectorAll('a[href*="/groups/"]');
  for (const a of links) {
    const href = a.href || '';
    const m = href.match(/facebook\.com\/groups\/([^/?#]+)/i);
    if (!m) continue;
    const slug = m[1];
    if (skip.has(slug.toLowerCase())) continue;
    if (/\/groups\/[^/?#]+\/(posts|user|permalink|members|media|events|files|about|search|requests)/i.test(href)) {
      continue;
    }
    const name = (a.innerText || '').trim().split('\n')[0].trim();
    if (!name || name.length < 2 || name.length > 140) continue;
    if (ignoredLabels.has(name.toLowerCase())) continue;
    if (seen.has(slug.toLowerCase())) continue;
    seen.add(slug.toLowerCase());
    out.push({
      name,
      url: href.split('?')[0].split('#')[0]
    });
  }
  return out.slice(0, 2500);
}

export function navigateToSearchGroupsTabInPage(keyword) {
  const curUrl = window.location.href || '';
  const onGroupsTab = /facebook\.com\/search\/groups/i.test(curUrl);

  // 1. Look for explicit search filter link for Groups:
  // Examples: a[href*="/search/groups"] or a[href*="search/groups/"]
  const filterLinks = Array.from(document.querySelectorAll('a[href*="/search/groups"]'));
  for (const link of filterLinks) {
    const rect = link.getBoundingClientRect();
    if (rect.width > 15 && rect.height > 15) {
      link.click();
      return { clicked: true, method: 'filter_link', href: link.href };
    }
  }

  // 2. Look for elements labeled 'المجموعات' or 'Groups' or 'Groupes' inside the search filters area
  const navContainers = [
    ...document.querySelectorAll('[role="navigation"], [aria-label*="Search"], [aria-label*="بحث"], [aria-label*="Filters"], [aria-label*="عوامل تصفية"], div[data-pagelet="LeftRail"]'),
    document.body
  ];

  for (const container of navContainers) {
    const candidates = Array.from(container.querySelectorAll('div[role="button"], div[role="tab"], div[role="listitem"], a, span'));
    for (const el of candidates) {
      const text = (el.innerText || el.getAttribute('aria-label') || '').trim().toLowerCase();
      if (text === 'المجموعات' || text === 'groups' || text === 'groupes') {
        const rect = el.getBoundingClientRect();
        // Ensure it is in the sidebar or top filter area (left < 460px or top < 250px)
        if (rect.width > 20 && rect.height > 15 && (rect.left < 460 || rect.top < 250)) {
          el.click();
          return { clicked: true, method: 'filter_text', text };
        }
      }
    }
  }

  return { clicked: false, onGroupsTab };
}

export function searchKeywordInFacebookInPage(keyword) {
  const clean = String(keyword || '').trim();
  if (!clean) return { found: false };

  // Look for Facebook search input in the top header
  const inputs = Array.from(document.querySelectorAll(
    'input[type="search"], input[aria-label*="Search Facebook"], input[aria-label*="بحث في فيسبوك"], input[aria-label*="Search"], input[aria-label*="بحث"], input[placeholder*="Search"], input[placeholder*="بحث"]'
  ));

  for (const inp of inputs) {
    const rect = inp.getBoundingClientRect();
    if (rect.width > 50 && rect.height > 20 && rect.top >= 0 && rect.top < 120) {
      inp.focus();
      inp.click();
      return {
        found: true,
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2
      };
    }
  }

  return { found: false };
}

export function collectDiscoverableGroupsInPage() {
  const seen = new Set();
  const out = [];
  const skipSlugs = new Set(['feed', 'discover', 'yours', 'joins', 'groups', 'create', 'categories', 'search']);
  const ignoredLabels = new Set([
    'view group', 'عرض المجموعة', 'voir le groupe',
    'see all', 'عرض الكل', 'your feed', 'discover',
    'your groups', 'مجموعاتك', 'create new group', 'إنشاء مجموعة جديدة',
    'join', 'joined', 'انضمام', 'تم الانضمام', 'visit', 'زيارة', 'members', 'أعضاء'
  ]);

  // Prioritize search results inside [role="main"] or [role="feed"] to avoid sidebar widgets
  const mainRoot = document.querySelector('[role="main"], [role="feed"], div[data-pagelet="SearchResults"]') || document.body;
  const links = Array.from(mainRoot.querySelectorAll('a[href*="/groups/"]'));

  for (const a of links) {
    const href = a.href || '';
    const m = href.match(/facebook\.com\/groups\/([^/?#]+)/i);
    if (!m) continue;
    const slug = m[1];
    if (skipSlugs.has(slug.toLowerCase())) continue;
    if (/\/groups\/[^/?#]+\/(posts|user|permalink|members|media|events|files|about|search|requests)/i.test(href)) {
      continue;
    }
    if (seen.has(slug.toLowerCase())) continue;

    const rawName = (a.innerText || '').trim().split('\n')[0].trim();
    if (!rawName || rawName.length < 2 || rawName.length > 140) continue;
    if (ignoredLabels.has(rawName.toLowerCase())) continue;

    // Traverse upwards to find the enclosing card container (depth up to 15)
    let container = a.parentElement;
    let card = null;
    for (let depth = 0; depth < 15 && container && container !== mainRoot && container !== document.body; depth++) {
      if (container.getAttribute('role') === 'article' || container.getAttribute('role') === 'listitem') {
        card = container;
        break;
      }
      const btns = Array.from(container.querySelectorAll('[role="button"], button'));
      const hasActionBtn = btns.some(b => {
        const t = (b.innerText || b.getAttribute('aria-label') || '').trim().toLowerCase();
        return t === 'join' || t === 'انضمام' || t === 'join group' || t === 'انضمام للمجموعة' ||
               t.includes('rejoindre') || t.includes('visit') || t.includes('زيارة') ||
               t.includes('joined') || t.includes('تم الانضمام') || t.includes('member') || t.includes('عضو') ||
               t.includes('requested') || t.includes('تم الطلب');
      });

      if (hasActionBtn) {
        // Ensure this container doesn't encompass multiple other groups
        const groupLinksInside = container.querySelectorAll('a[href*="/groups/"]');
        let distinctGroupsInside = 0;
        const seenInner = new Set();
        for (const gl of groupLinksInside) {
          const gm = gl.href.match(/facebook\.com\/groups\/([^/?#]+)/i);
          if (gm && !skipSlugs.has(gm[1].toLowerCase()) && !seenInner.has(gm[1].toLowerCase())) {
            seenInner.add(gm[1].toLowerCase());
            distinctGroupsInside++;
          }
        }
        if (distinctGroupsInside <= 1) {
          card = container;
          break;
        }
      }
      container = container.parentElement;
    }

    const finalCard = card || a.parentElement || a;
    const cardText = (finalCard.innerText || '');

    // Extract member count raw text (e.g. "Public group · 24K members", "مجموعة عامة · ١٢ ألف عضو")
    let memberCountRaw = '';
    const lines = cardText.split('\n').map(s => s.trim()).filter(Boolean);
    for (const line of lines) {
      if (/(?:\d|[٠-٩])+[\d.,٠-٩\s]*(?:k|m|b|ألف|الف|مليون)?\s*(?:members?|عضوًا|عضو|أعضاء|membres?)/i.test(line)) {
        memberCountRaw = line;
        break;
      }
    }

    // Inspect buttons in the card
    const buttons = Array.from(finalCard.querySelectorAll('[role="button"], button'));
    let joinBtnCoords = null;
    let isJoined = false;

    for (const b of buttons) {
      const bText = (b.innerText || b.getAttribute('aria-label') || '').trim().toLowerCase();
      if (
        bText.includes('joined') ||
        bText.includes('تم الانضمام') ||
        bText.includes('visit') ||
        bText.includes('زيارة') ||
        bText.includes('member') ||
        bText.includes('عضو') ||
        bText.includes('requested') ||
        bText.includes('تم الطلب')
      ) {
        isJoined = true;
      } else if (
        bText === 'join' ||
        bText === 'انضمام' ||
        bText === 'join group' ||
        bText === 'انضمام للمجموعة' ||
        bText.includes('rejoindre')
      ) {
        const r = b.getBoundingClientRect();
        joinBtnCoords = { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
      }
    }

    seen.add(slug.toLowerCase());
    out.push({
      name: rawName,
      url: href.split('?')[0].split('#')[0],
      memberCountRaw,
      isJoined,
      hasJoinBtn: Boolean(joinBtnCoords) && !isJoined,
      joinBtnCoords
    });
  }

  return out.slice(0, 500);
}

export function tagGroupJoinButtonInPage(groupUrl) {
  // Clean up any old markers
  document.querySelectorAll('[data-target-join]').forEach(el => el.removeAttribute('data-target-join'));

  if (!groupUrl) return { found: false, reason: 'Empty URL' };
  const m = groupUrl.match(/facebook\.com\/groups\/([^/?#]+)/i);
  const slug = (m ? m[1] : groupUrl).toLowerCase();

  const mainRoot = document.querySelector('[role="main"], [role="feed"], div[data-pagelet="SearchResults"]') || document.body;
  const links = Array.from(mainRoot.querySelectorAll('a[href*="/groups/"]')).filter(a => {
    const h = (a.href || '').toLowerCase();
    return h.includes(`/groups/${slug}`) && !h.includes('/search') && !h.includes('/feed');
  });

  for (const a of links) {
    let container = a.parentElement;
    let card = null;
    for (let depth = 0; depth < 15 && container && container !== mainRoot; depth++) {
      if (container.getAttribute('role') === 'article' || container.getAttribute('role') === 'listitem') {
        card = container;
        break;
      }
      const btns = Array.from(container.querySelectorAll('[role="button"], button'));
      const hasAction = btns.some(b => {
        const t = (b.innerText || b.getAttribute('aria-label') || '').trim().toLowerCase();
        return t === 'join' || t === 'انضمام' || t === 'join group' || t === 'انضمام للمجموعة' || t.includes('rejoindre');
      });
      if (hasAction) {
        card = container;
        break;
      }
      container = container.parentElement;
    }

    if (!card) continue;

    const buttons = Array.from(card.querySelectorAll('[role="button"], button'));
    const joinBtn = buttons.find(b => {
      const t = (b.innerText || b.getAttribute('aria-label') || '').trim().toLowerCase();
      return t === 'join' || t === 'انضمام' || t === 'join group' || t === 'انضمام للمجموعة' || t.includes('rejoindre');
    });

    if (joinBtn) {
      joinBtn.setAttribute('data-target-join', 'true');
      joinBtn.scrollIntoView({ behavior: 'instant', block: 'center' });
      return {
        found: true,
        name: (a.innerText || '').trim(),
        btnText: (joinBtn.innerText || joinBtn.getAttribute('aria-label') || '').trim()
      };
    }
  }

  return { found: false, reason: 'Button not found for URL' };
}

export function handleGroupJoinModalInPage() {
  const allDialogs = Array.from(document.querySelectorAll('[role="dialog"], [aria-modal="true"]'));
  if (allDialogs.length === 0) return { handled: false };

  // Filter out Messenger, Notifications, Chat heads
  const groupDialog = allDialogs.find(d => {
    const aria = (d.getAttribute('aria-label') || '').toLowerCase();
    if (aria === 'messenger' || aria === 'notifications' || aria.includes('chat')) return false;
    const txt = (d.innerText || '').toLowerCase();
    if (txt.includes('restore chat history') || txt.includes('enter your pin') || txt.includes('forgotten pin')) return false;

    // Check if it looks like a group join modal
    return (
      txt.includes('rule') || txt.includes('قواعد') || txt.includes('règle') ||
      txt.includes('question') || txt.includes('أسئلة') || txt.includes('سؤال') ||
      txt.includes('agree') || txt.includes('أوافق') || txt.includes('accept') ||
      txt.includes('choose how to join') || txt.includes('انضمام إلى المجموعة') ||
      txt.includes('انضمام كـ') || txt.includes('join group') || txt.includes('rejoindre') ||
      txt.includes('submit') || txt.includes('إرسال')
    );
  });

  if (!groupDialog) return { handled: false };

  // 1. If "Choose how to join" profile radio/item is present, ensure profile is selected
  const profileOption = groupDialog.querySelector('[role="radio"][aria-checked="true"], [role="radio"]');
  if (profileOption && profileOption.getAttribute('aria-checked') !== 'true') {
    profileOption.click();
  }

  // 2. Check agreement checkboxes
  const checkboxes = Array.from(groupDialog.querySelectorAll('input[type="checkbox"], [role="checkbox"]'));
  for (const cb of checkboxes) {
    const isChecked = cb.checked || cb.getAttribute('aria-checked') === 'true';
    if (!isChecked) {
      cb.click();
    }
  }

  // 3. If there are unanswered text inputs, fill with agreement
  const inputs = Array.from(groupDialog.querySelectorAll('textarea, input[type="text"]'));
  for (const inp of inputs) {
    if (!inp.value || inp.value.trim() === '') {
      inp.value = 'أوافق على جميع شروط وقواعد المجموعة.';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      inp.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  // 4. Click Submit / Join Group button
  const buttons = Array.from(groupDialog.querySelectorAll('[role="button"], button'));
  const submitBtn = buttons.find(b => {
    const txt = (b.innerText || b.getAttribute('aria-label') || '').trim().toLowerCase();
    return (
      txt === 'submit' || txt === 'إرسال' || txt.includes('submit') || txt.includes('إرسال') ||
      txt === 'join group' || txt === 'انضمام للمجموعة' || txt === 'join' || txt === 'انضمام' ||
      txt.includes('envoyer') || txt.includes('rejoindre')
    );
  });

  if (submitBtn) {
    submitBtn.click();
    return { handled: true, clicked: (submitBtn.innerText || 'submit').trim() };
  }

  return { handled: true, clicked: 'none' };
}

export function scrollGroupsPageDownInPage() {
  const beforeY = window.scrollY || document.documentElement.scrollTop || 0;
  let maxScrollHeight = Math.max(
    document.documentElement.scrollHeight || 0,
    document.body?.scrollHeight || 0
  );
  let moved = false;

  const step = Math.max(window.innerHeight * 1.4, 900);
  window.scrollBy(0, step);
  const afterY = window.scrollY || document.documentElement.scrollTop || 0;
  if (afterY > beforeY + 2) moved = true;

  for (const el of document.querySelectorAll('*')) {
    const st = getComputedStyle(el);
    if ((st.overflowY === 'auto' || st.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 40) {
      maxScrollHeight = Math.max(maxScrollHeight, el.scrollHeight);
      const prevTop = el.scrollTop;
      el.scrollTop = Math.min(el.scrollHeight, prevTop + step);
      if (el.scrollTop > prevTop + 2) moved = true;
    }
  }

  return {
    moved,
    scrollY: afterY,
    maxScrollHeight
  };
}

export function checkLoginStateInPage() {
  const href = window.location.href || '';
  const hasLoginInput = Boolean(
    document.querySelector('input[name="email"], input[name="pass"], form[action*="login"]')
  );
  const isCheckpoint = /checkpoint|login/i.test(href);
  return {
    url: href,
    loggedIn: !hasLoginInput && !isCheckpoint && /facebook\.com/i.test(href),
    needsLogin: hasLoginInput || /\/login/i.test(href),
    checkpoint: /checkpoint/i.test(href)
  };
}

export function findComposerTriggerInPage(doClick = false) {
  const triggerWords = [
    'write something',
    "what's on your mind",
    'create a public post',
    'create post',
    'say something',
    'share something',
    'اكتب شيئ',
    'اكتب شي',
    'بم تفكر',
    'بماذا تفكر',
    'إنشاء منشور',
    'انشاء منشور',
    'أضف منشور',
    'exprimez-vous',
    'écrivez quelque chose',
    'créer une publication',
    'kuch likhein',
    'کچھ لکھیں'
  ];

  // Check if an actual POST composer textbox (NOT a comment/search box) is already open
  const openEditor = Array.from(
    document.querySelectorAll('div[contenteditable="true"], div[role="textbox"], textarea')
  ).find((el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 100 || r.height < 30) return false;
    if (r.bottom < 0 || r.top > window.innerHeight * 1.5) return false;
    const meta = (
      (el.getAttribute('aria-label') || '') +
      ' ' +
      (el.getAttribute('placeholder') || '')
    ).toLowerCase();
    if (
      meta.includes('search') ||
      meta.includes('comment') ||
      meta.includes('reply') ||
      meta.includes('بحث') ||
      meta.includes('تعليق') ||
      meta.includes('رد') ||
      meta.includes('recherch') ||
      meta.includes('commentaire')
    ) {
      return false;
    }
    return Boolean(el.closest('[role="dialog"]')) || meta.includes('write') || meta.includes('mind') || meta.includes('post') || meta.includes('اكتب') || meta.includes('تفكر') || meta.includes('منشور');
  });

  if (openEditor) {
    const r = openEditor.getBoundingClientRect();
    return { r: 'composer-open', x: r.left + r.width / 2, y: r.top + r.height / 2, label: 'already-open' };
  }

  const els = document.querySelectorAll(
    'div[role="button"], span[role="button"], a[role="button"], [role="textbox"], button'
  );
  let best = null;
  let bestScore = -1;

  for (const e of els) {
    const r = e.getBoundingClientRect();
    if (r.width < 40 || r.height < 18) continue;
    if (r.bottom < 0 || r.top > window.innerHeight * 2) continue;

    const t = (
      (e.getAttribute('aria-label') || '') +
      ' ' +
      (e.innerText || '') +
      ' ' +
      (e.getAttribute('placeholder') || '')
    )
      .replace(/\s+/g, ' ')
      .toLowerCase()
      .trim();

    if (
      !t ||
      t.length > 80 ||
      t.includes('search') ||
      t.includes('comment') ||
      t.includes('بحث') ||
      t.includes('تعليق') ||
      t.includes('recherch')
    ) {
      continue;
    }

    for (const w of triggerWords) {
      if (t.includes(w)) {
        let score = 10;
        if (r.top >= 0 && r.top < window.innerHeight) score += 10;
        if (r.width >= 150) score += 5;
        if (e.getAttribute('role') === 'button') score += 3;
        if (score > bestScore) {
          bestScore = score;
          best = { el: e, label: t.slice(0, 40) };
        }
        break;
      }
    }
  }

  if (!best) return { r: 'notfound' };

  best.el.scrollIntoView({ block: 'center' });
  const rect = best.el.getBoundingClientRect();
  if (doClick) {
    best.el.click();
    return { r: 'clicked', label: best.label };
  }
  return {
    r: 'found',
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
    label: best.label
  };
}

export function findComposerTextboxInPage() {
  const roots = [
    ...document.querySelectorAll('[role="dialog"]'),
    document
  ];

  for (const root of roots) {
    const candidates = root.querySelectorAll(
      'div[contenteditable="true"], div[role="textbox"], textarea'
    );
    let best = null;
    let bestScore = -1;

    for (const el of candidates) {
      const r = el.getBoundingClientRect();
      if (r.width < 100 || r.height < 28) continue;
      if (r.bottom < 0 || r.top > window.innerHeight * 2) continue;

      const meta = (
        (el.getAttribute('aria-label') || '') +
        ' ' +
        (el.getAttribute('placeholder') || '') +
        ' ' +
        (el.getAttribute('name') || '')
      ).toLowerCase();

      if (
        meta.includes('search') ||
        meta.includes('comment') ||
        meta.includes('reply') ||
        meta.includes('بحث') ||
        meta.includes('تعليق') ||
        meta.includes('رد') ||
        meta.includes('recherch') ||
        meta.includes('commentaire')
      ) {
        continue;
      }

      let score = 0;
      if (el.getAttribute('contenteditable') === 'true') score += 5;
      if (el.tagName === 'TEXTAREA') score += 4;
      if (root !== document) score += 12;
      if (
        meta.includes('write') ||
        meta.includes('post') ||
        meta.includes('mind') ||
        meta.includes('اكتب') ||
        meta.includes('تفكر') ||
        meta.includes('منشور') ||
        meta.includes('exprimez')
      ) {
        score += 10;
      }
      if (r.height >= 50) score += 4;
      if (r.top >= 0 && r.top < window.innerHeight) score += 3;

      if (score > bestScore) {
        bestScore = score;
        best = el;
      }
    }

    if (best) {
      best.scrollIntoView({ block: 'center' });
      best.focus();
      const rect = best.getBoundingClientRect();
      const currentText = (best.value !== undefined ? best.value : best.textContent) || '';
      return {
        found: true,
        tag: best.tagName.toLowerCase(),
        x: rect.left + Math.min(rect.width / 2, 120),
        y: rect.top + Math.min(rect.height / 2, 40),
        textLength: currentText.trim().length
      };
    }
  }

  return { found: false, textLength: 0 };
}

export function fillComposerInPage(text) {
  const roots = [
    ...document.querySelectorAll('[role="dialog"]'),
    document
  ];

  for (const root of roots) {
    const ces = root.querySelectorAll('div[contenteditable="true"], div[role="textbox"]');
    for (const ce of ces) {
      const r = ce.getBoundingClientRect();
      if (r.width < 100 || r.height < 28) continue;
      const meta = ((ce.getAttribute('aria-label') || '') + ' ' + (ce.getAttribute('placeholder') || '')).toLowerCase();
      if (
        meta.includes('search') ||
        meta.includes('comment') ||
        meta.includes('بحث') ||
        meta.includes('تعليق')
      ) {
        continue;
      }
      ce.focus();
      document.execCommand('selectAll', false);
      document.execCommand('insertText', false, text);
      let len = (ce.textContent || '').trim().length;
      if (len === 0) {
        ce.textContent = text;
        ce.dispatchEvent(new InputEvent('input', { bubbles: true, data: text, inputType: 'insertText' }));
        len = (ce.textContent || '').trim().length;
      }
      return { r: 'filled', length: len };
    }

    const tas = root.querySelectorAll('textarea');
    for (const ta of tas) {
      const r = ta.getBoundingClientRect();
      if (r.width < 100 || r.height < 28) continue;
      ta.focus();
      ta.value = text;
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      ta.dispatchEvent(new Event('change', { bubbles: true }));
      return { r: 'filled', length: ta.value.trim().length };
    }
  }
  return { r: 'notfound', length: 0 };
}

export function findMediaTriggerInPage() {
  const words = [
    'photo/video',
    'photo / video',
    'photo/video or emoji',
    'photo/vidéo',
    'صورة/فيديو',
    'صورة / فيديو',
    'صور/فيديو',
    'فوٹو/ویڈیو',
    'فوٹو / ویڈیو'
  ];
  const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
  const scopes = dialogs.length > 0 ? [...dialogs, document] : [document];

  for (const scope of scopes) {
    const els = scope.querySelectorAll('div[role="button"], a[role="button"], span[role="button"], button');
    for (const e of els) {
      const r = e.getBoundingClientRect();
      if (r.width < 12 || r.height < 12) continue;
      const t = ((e.getAttribute('aria-label') || '') + ' ' + (e.innerText || '')).toLowerCase();
      for (const w of words) {
        if (t.includes(w)) {
          e.scrollIntoView({ block: 'center' });
          const rect = e.getBoundingClientRect();
          return { r: 'found', x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        }
      }
    }
  }
  const hasFileInput = Boolean(document.querySelector('input[type="file"]'));
  return { r: hasFileInput ? 'input-ready' : 'notfound' };
}

export function findPostButtonInPage(doClick = false) {
  const exactWords = ['post', 'publish', 'نشر', 'نشر الآن', 'publier', 'پوسٹ', 'publicar'];
  const blockedFragments = [
    'create post',
    'create a public post',
    'post settings',
    'anonymous post',
    'my posts',
    'your posts',
    'schedule post',
    'boost post',
    'comment',
    'share',
    'react',
    'like',
    'actions for',
    'view post',
    'إنشاء منشور',
    'اعدادات المنشور',
    'إعدادات المنشور',
    'منشوراتك',
    'منشوراتي',
    'تعليق',
    'مشاركة',
    'إعجاب'
  ];

  const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
  const scopes = dialogs.length > 0 ? [...dialogs, document] : [document];

  let best = null;
  let bestScore = -1;

  for (let s = 0; s < scopes.length; s++) {
    const scope = scopes[s];
    const inDialog = scope !== document;
    const els = scope.querySelectorAll('div[role="button"], span[role="button"], button, input[type="submit"]');

    for (const e of els) {
      if (e.getAttribute('aria-disabled') === 'true' || e.disabled) continue;
      const r = e.getBoundingClientRect();
      if (r.width < 18 || r.height < 16) continue;
      if (r.bottom < 0 || r.top > window.innerHeight * 2) continue;

      const aria = (e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').toLowerCase().trim();
      const text = (e.innerText || e.value || '').replace(/\s+/g, ' ').toLowerCase().trim();
      const rawLabel = (aria + ' ' + text).replace(/\s+/g, ' ').trim();

      if (!rawLabel || rawLabel.length > 32) continue;
      if (blockedFragments.some((b) => rawLabel.includes(b))) continue;

      let matched = false;
      let score = 0;

      for (const w of exactWords) {
        if (aria === w || text === w) {
          matched = true;
          score += 25;
          break;
        }
      }

      if (!matched) continue;
      if (inDialog) score += 20;
      const bg = window.getComputedStyle(e).backgroundColor || '';
      if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') score += 4;

      if (score > bestScore) {
        bestScore = score;
        best = { el: e, label: text || aria };
      }
    }

    if (best && inDialog) break;
  }

  if (!best) return { r: 'notfound' };

  best.el.scrollIntoView({ block: 'center' });
  const rect = best.el.getBoundingClientRect();
  if (doClick) {
    best.el.click();
    return { r: 'clicked', label: best.label };
  }
  return {
    r: 'found',
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
    label: best.label
  };
}

export function readPendingApprovalStateInPage() {
  const bodyText = (document.body?.innerText || '').toLowerCase();
  const countMatches = [
    bodyText.match(/pending\s+admin\s+approval[\s\S]{0,120}?(\d+)\s+posts?/i),
    bodyText.match(/(\d+)\s+pending\s+posts?/i),
    bodyText.match(/بانتظار\s+موافقة\s+المسؤول[\s\S]{0,120}?(\d+)/i),
    bodyText.match(/منشور(?:ات|ان)?\s+(?:قيد\s+المراجعة|بانتظار\s+الموافقة)[\s\S]{0,120}?(\d+)/i),
    bodyText.match(/(\d+)\s+منشور(?:ات|ان)?\s+(?:قيد\s+المراجعة|بانتظار\s+الموافقة)/i),
    bodyText.match(/en\s+attente\s+d['’]approbation[\s\S]{0,120}?(\d+)\s+publications?/i),
  ];
  let pendingCount = null;
  for (const m of countMatches) {
    if (m && m[1]) {
      const n = parseInt(m[1], 10);
      if (Number.isFinite(n)) {
        pendingCount = n;
        break;
      }
    }
  }
  const hasPendingBanner =
    bodyText.includes('pending admin approval') ||
    bodyText.includes('بانتظار موافقة المسؤول') ||
    bodyText.includes('قيد المراجعة') ||
    bodyText.includes('en attente d’approbation') ||
    bodyText.includes("en attente d'approbation");

  return {
    pendingCount,
    hasPendingBanner,
  };
}

export function detectPostOutcomeInPage(baseline = null) {
  const bodyText = (document.body?.innerText || '').toLowerCase();
  const alertTexts = Array.from(document.querySelectorAll('[role="alert"], [role="status"]'))
    .map((e) => ((e.getAttribute('aria-label') || '') + ' ' + (e.innerText || '')).toLowerCase())
    .join(' ');

  const toastPendingPatterns = [
    'submitted for approval',
    'submitted for admin approval',
    'your post is pending',
    'your post has been submitted',
    'post submitted',
    'waiting for admin approval',
    'will need admin approval',
    'pending admin approval',
    'pending approval',
    'تم إرسال منشورك',
    'بانتظار موافقة المسؤول',
    'في انتظار الموافقة',
    'بانتظار القبول',
    'قيد المراجعة',
    'soumis pour approbation',
    'en attente d’approbation',
    "en attente d'approbation",
  ];

  const toastIndicatesPending = toastPendingPatterns.some((p) => alertTexts.includes(p));

  const countMatches = [
    bodyText.match(/pending\s+admin\s+approval[\s\S]{0,120}?(\d+)\s+posts?/i),
    bodyText.match(/(\d+)\s+pending\s+posts?/i),
    bodyText.match(/بانتظار\s+موافقة\s+المسؤول[\s\S]{0,120}?(\d+)/i),
    bodyText.match(/منشور(?:ات|ان)?\s+(?:قيد\s+المراجعة|بانتظار\s+الموافقة)[\s\S]{0,120}?(\d+)/i),
    bodyText.match(/(\d+)\s+منشور(?:ات|ان)?\s+(?:قيد\s+المراجعة|بانتظار\s+الموافقة)/i),
    bodyText.match(/en\s+attente\s+d['’]approbation[\s\S]{0,120}?(\d+)\s+publications?/i),
  ];
  let afterCount = null;
  for (const m of countMatches) {
    if (m && m[1]) {
      const n = parseInt(m[1], 10);
      if (Number.isFinite(n)) {
        afterCount = n;
        break;
      }
    }
  }
  const afterHasBanner =
    bodyText.includes('pending admin approval') ||
    bodyText.includes('بانتظار موافقة المسؤول') ||
    bodyText.includes('قيد المراجعة') ||
    bodyText.includes('en attente d’approbation') ||
    bodyText.includes("en attente d'approbation");

  let isPendingApproval = false;
  if (toastIndicatesPending) {
    isPendingApproval = true;
  } else if (baseline && typeof baseline === 'object') {
    const beforeCount = typeof baseline.pendingCount === 'number' ? baseline.pendingCount : null;
    const beforeHasBanner = Boolean(baseline.hasPendingBanner);
    if (afterCount !== null && beforeCount !== null && afterCount > beforeCount) {
      isPendingApproval = true;
    } else if (afterCount !== null && beforeCount === null && !beforeHasBanner) {
      isPendingApproval = true;
    } else if (!beforeHasBanner && afterHasBanner) {
      isPendingApproval = true;
    }
  } else {
    const fallbackAria = Array.from(document.querySelectorAll('[aria-label]'))
      .map((e) => (e.getAttribute('aria-label') || '').toLowerCase())
      .join(' ');
    const combined = bodyText + ' ' + alertTexts + ' ' + fallbackAria;
    const fallbackPatterns = [
      'learn more about pending admin',
      'submitted for approval',
      'your post is pending',
      'post submitted',
      'waiting for admin',
      'تم إرسال منشورك',
      'بانتظار القبول',
      'soumis pour approbation',
    ];
    isPendingApproval = toastIndicatesPending || fallbackPatterns.some((p) => combined.includes(p));
  }

  return {
    pendingApproval: isPendingApproval,
    afterCount,
    afterHasBanner,
    toastIndicatesPending,
  };
}

export function dumpInteractiveDomInPage() {
  const out = [];
  const els = document.querySelectorAll(
    'div[role="button"], [role="textbox"], textarea, div[contenteditable="true"], button'
  );
  for (let i = 0; i < els.length && out.length < 24; i++) {
    const e = els[i];
    const r = e.getBoundingClientRect();
    if (r.width < 10 || r.height < 10) continue;
    const t = (e.getAttribute('aria-label') || e.innerText || e.value || '').replace(/\s+/g, ' ').trim();
    if (t) out.push(t.slice(0, 32));
  }
  return out;
}

export function extractGroupMemberCountInPage() {
  const text = (document.body?.innerText || '').slice(0, 4000);
  const lines = text.split('\n').map((s) => s.trim()).filter(Boolean);
  for (const line of lines.slice(0, 35)) {
    if (/(?:\d|[٠-٩])+[\d.,٠-٩\s]*(?:k|m|b|ألف|الف|مليون)?\s*(?:members?|عضوًا|عضو|أعضاء|membres?)/i.test(line)) {
      return { rawLine: line };
    }
  }
  const links = Array.from(document.querySelectorAll('a[href*="/members"], [role="main"] span'));
  for (const el of links.slice(0, 40)) {
    const t = (el.innerText || '').trim();
    if (t && t.length < 60 && /(?:members?|عضو|أعضاء|membres?)/i.test(t) && /\d|[٠-٩]/.test(t)) {
      return { rawLine: t };
    }
  }
  return { rawLine: '' };
}

export function findNewestPostHoverTargetInPage(snippet = '') {
  const feed = document.querySelector('[role="feed"]') || document.body;
  const cleanSnip = String(snippet || '').trim().toLowerCase().slice(0, 28);

  const cards = Array.from(feed.querySelectorAll('div')).filter((d) => {
    const txt = (d.innerText || '');
    return cleanSnip ? txt.toLowerCase().includes(cleanSnip) : false;
  });
  const scopes = cards.length > 0 ? [cards[0], feed] : [feed];

  for (const scope of scopes) {
    for (const a of scope.querySelectorAll('a[href]')) {
      const href = a.getAttribute('href') || '';
      if (/\/groups\/[^/]+\/(?:posts|permalink)\//i.test(href)) {
        const cleanUrl = (a.href || href).split('?')[0].split('#')[0];
        return { found: true, url: cleanUrl };
      }
      if (href.startsWith('?__cft__')) {
        const r = a.getBoundingClientRect();
        if (r.width >= 4 && r.height >= 4 && r.top >= 0 && r.bottom <= window.innerHeight + 300) {
          return {
            found: false,
            needsHover: true,
            x: r.left + r.width / 2,
            y: r.top + r.height / 2
          };
        }
      }
    }
  }
  return { found: false, needsHover: false };
}

export function findResolvedPostPermalinkInPage(snippet = '') {
  const feed = document.querySelector('[role="feed"]') || document.body;
  const cleanSnip = String(snippet || '').trim().toLowerCase().slice(0, 28);

  const links = Array.from(feed.querySelectorAll('a[href]')).filter((a) =>
    /\/groups\/[^/?#]+\/(?:posts|permalink)\//i.test(a.getAttribute('href') || a.href || '')
  );

  if (cleanSnip) {
    for (const a of links) {
      let cur = a;
      for (let i = 0; i < 8 && cur.parentElement; i++) {
        cur = cur.parentElement;
        if ((cur.innerText || '').toLowerCase().includes(cleanSnip)) {
          return { url: (a.href || '').split('?')[0].split('#')[0] };
        }
      }
    }
  }

  if (links[0]) {
    return { url: (links[0].href || '').split('?')[0].split('#')[0] };
  }
  return { url: '' };
}

export function extractPostMetricsInPage() {
  const dlgs = Array.from(document.querySelectorAll('[role="dialog"]')).filter((d) => {
    const t = (d.innerText || '').toLowerCase();
    return t.includes('comment') || t.includes('like') || t.includes('share') || t.includes('تعليق') || t.includes('إعجاب') || t.includes('مشارك');
  });
  const scope = dlgs.length > 0 ? dlgs[dlgs.length - 1] : (document.querySelector('[role="main"]') || document.body);
  const fullText = scope?.innerText || '';
  const ariaList = Array.from(scope.querySelectorAll('[aria-label]'))
    .map((e) => (e.getAttribute('aria-label') || '').trim())
    .filter(Boolean);
  const textLines = fullText.split('\n').map((s) => s.trim()).filter(Boolean);
  const combined = [...ariaList, ...textLines];

  const parseScaled = (numPart, suffixPart) => {
    let numStr = String(numPart || '');
    const suffix = String(suffixPart || '').toLowerCase();
    if (suffix) {
      numStr = numStr.replace(',', '.');
    } else if (/^\d{1,3}(?:[.,]\d{3})+$/.test(numStr)) {
      numStr = numStr.replace(/[.,]/g, '');
    } else {
      numStr = numStr.replace(',', '.');
    }
    let val = Number.parseFloat(numStr);
    if (!Number.isFinite(val)) return null;
    if (suffix === 'k' || suffix === 'ألف' || suffix === 'الف') val *= 1000;
    else if (suffix === 'm' || suffix === 'مليون') val *= 1000000;
    return Math.round(val);
  };

  let likes = 0;
  let comments = 0;
  let shares = 0;
  let reach = null;

  for (const raw of combined) {
    const low = String(raw || '')
      .replace(/\u200f|\u200e|\u00a0/g, ' ')
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .toLowerCase();

    const mReactionsPrefix = low.match(/(?:all\s+reactions|reactions|see\s+who\s+reacted|التفاعلات)\D{0,20}(\d+(?:[.,]\d+)?)\s*(?:(k|m)(?![a-z])|(ألف|الف|مليون))?/i);
    if (mReactionsPrefix) {
      const n = parseScaled(mReactionsPrefix[1], mReactionsPrefix[2] || mReactionsPrefix[3]);
      if (n !== null && n > likes) likes = n;
    }
    const mLikes = low.match(/(\d+(?:[.,]\d+)?)\s*(?:(k|m)(?![a-z])|(ألف|الف|مليون))?\s*(?:reactions?|likes?|others?|إعجاب|تفاعل)/i);
    if (mLikes) {
      const n = parseScaled(mLikes[1], mLikes[2] || mLikes[3]);
      if (n !== null && n > likes) likes = n;
    }

    const mComments = low.match(/(\d+(?:[.,]\d+)?)\s*(?:(k|m)(?![a-z])|(ألف|الف|مليون))?\s*(?:comments?|تعليق(?:ات|اً)?|commentaires?)/i);
    if (mComments) {
      const n = parseScaled(mComments[1], mComments[2] || mComments[3]);
      if (n !== null && n > comments) comments = n;
    }

    const mShares = low.match(/(\d+(?:[.,]\d+)?)\s*(?:(k|m)(?![a-z])|(ألف|الف|مليون))?\s*(?:shares?|مشارك(?:ة|ات)?|partages?)/i);
    if (mShares) {
      const n = parseScaled(mShares[1], mShares[2] || mShares[3]);
      if (n !== null && n > shares) shares = n;
    }

    const mReachBefore = low.match(/(\d+(?:[.,]\d+)?)\s*(?:(k|m)(?![a-z])|(ألف|الف|مليون))?\s*(?:views?|plays?|people\s+reached|reached|مشاهد(?:ة|ات)?|وصول|vues?|personnes\s+atteintes)/i);
    if (mReachBefore) {
      const n = parseScaled(mReachBefore[1], mReachBefore[2] || mReachBefore[3]);
      if (n !== null && (reach === null || n > reach)) reach = n;
    }
    const mReachAfter = low.match(/(?:تم\s+الوصول\s+إلى|people\s+reached)\D{0,15}(\d+(?:[.,]\d+)?)\s*(?:(k|m)(?![a-z])|(ألف|الف|مليون))?/i);
    if (mReachAfter) {
      const n = parseScaled(mReachAfter[1], mReachAfter[2] || mReachAfter[3]);
      if (n !== null && (reach === null || n > reach)) reach = n;
    }
  }

  // Fallback for standalone reaction count right next to "All reactions:" label
  if (likes === 0) {
    for (let i = 0; i < textLines.length - 1; i++) {
      if (/^all reactions:?$/i.test(textLines[i]) || /^التفاعلات/.test(textLines[i])) {
        const m = textLines[i + 1].match(/(\d+(?:[.,]\d+)?)\s*(?:(k|m)(?![a-z])|(ألف|الف|مليون))?/i);
        if (m) {
          const n = parseScaled(m[1], m[2] || m[3]);
          if (n !== null) {
            likes = n;
            break;
          }
        }
      }
    }
  }

  return { likes, comments, shares, reach };
}

export function extractCurrentFriendsCountInPage() {
  const clean = (s) =>
    String(s || '')
      .replace(/\u200f|\u200e|\u00a0/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const candidates = [];
  const main = document.querySelector('[role="main"]') || document.body;
  if (!main) return { rawLine: '', url: window.location.href || '' };

  for (const el of main.querySelectorAll('a[href*="/friends"], h1, h2, span, div')) {
    const t = clean(el.innerText);
    if (!t || t.length > 70) continue;
    const low = t.toLowerCase();
    if (
      low.includes('mutual') ||
      low.includes('مشترك') ||
      low.includes('en commun') ||
      low.includes('suggest') ||
      low.includes('اقتر') ||
      low.includes('request') ||
      low.includes('طلب')
    ) {
      continue;
    }
    if (
      /(?:\d|[٠-٩])+[\d.,٠-٩\s]*(?:k|m|ألف|الف|مليون)?\s*(?:friends?|صديقًا|صديق|أصدقاء|اصدقاء|amis?)/i.test(t) ||
      /(?:all\s+friends|friends|كل\s+الأصدقاء|الأصدقاء|tous\s+les\s+amis?)\D{0,10}(?:\d|[٠-٩])+[\d.,٠-٩\s]*(?:k|m|ألف|الف|مليون)?/i.test(t)
    ) {
      candidates.push(t);
    }
  }

  for (const line of candidates) {
    if (/\d|[٠-٩]/.test(line)) {
      return { rawLine: line, url: window.location.href || '' };
    }
  }

  const lines = (main.innerText || '').slice(0, 5000).split('\n').map(clean).filter(Boolean);
  for (const line of lines.slice(0, 40)) {
    const low = line.toLowerCase();
    if (low.includes('mutual') || low.includes('مشترك') || low.includes('en commun')) continue;
    if (/(?:\d|[٠-٩])+[\d.,٠-٩\s]*(?:k|m|ألف|الف|مليون)?\s*(?:friends?|صديقًا|صديق|أصدقاء|اصدقاء|amis?)/i.test(line)) {
      return { rawLine: line, url: window.location.href || '' };
    }
  }
  return { rawLine: '', url: window.location.href || '' };
}

export function checkFriendRateLimitDialogInPage() {
  const matchBlock = (low) =>
    low.includes("you can't use this feature") ||
    low.includes('you cannot use this feature') ||
    low.includes('we limit how often you can post') ||
    low.includes('protect the community from spam') ||
    low.includes('temporarily blocked') ||
    low.includes('you’re restricted') ||
    low.includes("you're restricted") ||
    low.includes('action blocked') ||
    low.includes('slow down') ||
    low.includes("can't send friend request") ||
    low.includes("couldn't send friend request") ||
    low.includes('محظور مؤقت') ||
    low.includes('لا يمكنك استخدام هذه الميزة') ||
    low.includes('لا يمكنك إرسال طلبات') ||
    low.includes('نحد من عدد المرات') ||
    low.includes('حماية المجتمع من المحتوى غير المرغوب') ||
    low.includes('temporairement bloqué') ||
    low.includes('vous ne pouvez pas utiliser cette fonctionnalité') ||
    low.includes('nous limitons la fréquence');

  const selectors = '[role="dialog"], [role="alertdialog"], [role="alert"], [aria-live="assertive"], [aria-live="polite"]';
  const dialogs = Array.from(document.querySelectorAll(selectors));
  for (const dlg of dialogs) {
    const txt = (dlg.innerText || '').trim();
    const low = txt.toLowerCase();
    if (!low) continue;
    if (matchBlock(low)) {
      return { blocked: true, confirmPopup: false, text: txt.slice(0, 220) };
    }
    if (
      low.includes('do you know this person') ||
      low.includes('هل تعرف هذا الشخص') ||
      low.includes('connaissez-vous cette personne')
    ) {
      return { blocked: false, confirmPopup: true, text: txt.slice(0, 180) };
    }
  }
  return { blocked: false, confirmPopup: false, text: '' };
}

export function collectFriendCandidateInPage(opts = {}) {
  const excludeUrls = new Set(Array.isArray(opts.excludeUrls) ? opts.excludeUrls : []);
  const includeKeywords = Array.isArray(opts.includeKeywords) ? opts.includeKeywords : [];
  const excludeKeywords = Array.isArray(opts.excludeKeywords) ? opts.excludeKeywords : [];
  const minMutual = Number(opts.minMutual || 0);
  const skipNoPhoto = Boolean(opts.skipNoPhoto);

  const normalizeDigits = (s) =>
    String(s || '')
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/\u200f|\u200e|\u00a0/g, ' ')
      .trim();

  const cleanProfileUrl = (raw) => {
    try {
      const u = new URL(raw, window.location.origin);
      if (!/facebook\.com$/i.test(u.hostname)) return '';
      const p = u.pathname.replace(/\/+$/, '');
      if (p === '/profile.php') {
        const id = u.searchParams.get('id');
        return id ? `https://www.facebook.com/profile.php?id=${id}` : '';
      }
      if (
        !p ||
        /^\/(?:friends|groups|watch|marketplace|events|notifications|messages|photo|stories|story|hashtag|login|help|settings|search)/i.test(p)
      ) {
        return '';
      }
      return `https://www.facebook.com${p}`;
    } catch {
      return '';
    }
  };

  const isAddFriendLabel = (rawText, ariaLabel) => {
    const candidates = [rawText, ariaLabel]
      .map((s) => normalizeDigits(s).toLowerCase().replace(/\s+/g, ' '))
      .filter(Boolean);
    for (const t of candidates) {
      if (
        t.includes('cancel') ||
        t.includes('remove') ||
        t.includes('delete') ||
        t.includes('confirm') ||
        t.includes('request sent') ||
        t.includes('story') ||
        t.includes('photo') ||
        t.includes('bio') ||
        t.includes('إلغاء') ||
        t.includes('حذف') ||
        t.includes('تأكيد') ||
        t.includes('تم إرسال') ||
        t.includes('إزالة') ||
        t.includes('annuler') ||
        t.includes('supprimer') ||
        t.includes('confirmer') ||
        t.includes('envoyée')
      ) {
        return false;
      }
      if (
        t === 'add friend' ||
        /^add .+ as a friend$/i.test(t) ||
        t === 'إضافة صديق' ||
        t === 'اضافة صديق' ||
        t === 'إضافة كصديق' ||
        /^إضافة .+ كصديق/.test(t) ||
        t === 'ajouter' ||
        /^ajouter(?: .+ )?comme ami/.test(t) ||
        /^ajouter à vos amis/.test(t)
      ) {
        return true;
      }
    }
    return false;
  };

  const buttons = Array.from(document.querySelectorAll('[role="button"], button'));
  let seenButtons = 0;
  let skippedCount = 0;
  let lastSkipReason = '';

  for (const btn of buttons) {
    if (btn.getAttribute('data-fb-gp-checked')) continue;
    const aria = btn.getAttribute('aria-label') || '';
    const txt = btn.innerText || '';
    if (!isAddFriendLabel(txt, aria)) continue;

    const rect = btn.getBoundingClientRect();
    if (rect.width < 28 || rect.height < 20) continue;
    const style = getComputedStyle(btn);
    if (style.visibility === 'hidden' || style.display === 'none') continue;
    if (btn.closest('[aria-hidden="true"]')) continue;

    seenButtons++;

    let card = btn;
    for (let step = 0; step < 8 && card.parentElement; step++) {
      const parent = card.parentElement;
      const pRect = parent.getBoundingClientRect();
      if (pRect.height > 460 || pRect.width > 760) break;
      card = parent;
      const hasProfileLink = Array.from(card.querySelectorAll('a[href]')).some((a) => cleanProfileUrl(a.href));
      if (hasProfileLink && step >= 2) break;
    }

    let profileUrl = '';
    let candidateName = '';
    for (const a of card.querySelectorAll('a[href]')) {
      const cleaned = cleanProfileUrl(a.href);
      if (!cleaned) continue;
      if (!profileUrl) profileUrl = cleaned;
      const linkText = normalizeDigits(a.innerText).split('\n')[0].trim();
      if (linkText && linkText.length >= 2 && linkText.length <= 80 && !candidateName) {
        candidateName = linkText;
      }
    }

    if (!candidateName) {
      const lines = normalizeDigits(card.innerText || '')
        .split('\n')
        .map((s) => s.trim())
        .filter((s) => s.length >= 2 && s.length <= 70 && !isAddFriendLabel(s, ''));
      if (lines[0]) candidateName = lines[0];
    }

    const dedupeKey = profileUrl ? profileUrl.toLowerCase() : `name:${(candidateName || '').toLowerCase()}`;
    if (excludeUrls.has(dedupeKey) || (profileUrl && excludeUrls.has(profileUrl.toLowerCase()))) {
      btn.setAttribute('data-fb-gp-checked', 'skip-dup');
      skippedCount++;
      lastSkipReason = 'duplicate';
      continue;
    }

    const cardText = normalizeDigits(card.innerText || '');
    const cardLow = cardText.toLowerCase();

    let mutualCount = null;
    const mMutual = cardLow.match(
      /(\d+)\s*(?:mutual\s+friends?|friends?\s+in\s+common|أصدقاء\s+مشتركون|صديق\s+مشترك|amis?\s+en\s+commun)/i
    );
    if (mMutual) {
      mutualCount = Number.parseInt(mMutual[1], 10);
    }

    if (minMutual > 0 && (mutualCount === null || mutualCount < minMutual)) {
      btn.setAttribute('data-fb-gp-checked', 'skip-mutual');
      skippedCount++;
      lastSkipReason = 'min_mutual';
      continue;
    }

    if (skipNoPhoto) {
      const hasAvatar = Array.from(card.querySelectorAll('img, image')).some((img) => {
        const r = img.getBoundingClientRect();
        const src = img.getAttribute('src') || img.getAttribute('xlink:href') || '';
        return r.width >= 28 && r.height >= 28 && src && !src.includes('static.xx.fbcdn.net/rsrc.php');
      });
      if (!hasAvatar) {
        btn.setAttribute('data-fb-gp-checked', 'skip-photo');
        skippedCount++;
        lastSkipReason = 'no_photo';
        continue;
      }
    }

    if (includeKeywords.length > 0 && !includeKeywords.some((kw) => cardLow.includes(kw))) {
      btn.setAttribute('data-fb-gp-checked', 'skip-include');
      skippedCount++;
      lastSkipReason = 'include_keyword';
      continue;
    }

    if (excludeKeywords.length > 0 && excludeKeywords.some((kw) => cardLow.includes(kw))) {
      btn.setAttribute('data-fb-gp-checked', 'skip-exclude');
      skippedCount++;
      lastSkipReason = 'exclude_keyword';
      continue;
    }

    btn.scrollIntoView({ block: 'center', behavior: 'instant' });
    const postRect = btn.getBoundingClientRect();
    btn.setAttribute('data-fb-gp-checked', 'target');

    return {
      found: true,
      seenButtons,
      skippedCount,
      lastSkipReason,
      candidate: {
        name: candidateName || 'Facebook User',
        profileUrl: profileUrl || dedupeKey,
        dedupeKey,
        mutualCount,
        x: postRect.left + postRect.width / 2,
        y: postRect.top + postRect.height / 2
      }
    };
  }

  return {
    found: false,
    seenButtons,
    skippedCount,
    lastSkipReason
  };
}

export function verifyLastFriendClickInPage(finalize = false) {
  const targets = Array.from(document.querySelectorAll('[data-fb-gp-checked="target"]'));
  const el = targets[targets.length - 1];
  if (!el) return { confirmed: true, changedText: 'removed' };

  const btnTxt = ((el.getAttribute('aria-label') || '') + ' ' + (el.innerText || '')).toLowerCase().trim();
  const cardTxt = (el.parentElement?.parentElement?.innerText || el.parentElement?.innerText || '').toLowerCase();
  const combined = `${btnTxt} ${cardTxt}`;

  if (
    btnTxt.includes('cancel') ||
    btnTxt.includes('request sent') ||
    btnTxt.includes('requested') ||
    btnTxt.includes('إلغاء') ||
    btnTxt.includes('تم إرسال') ||
    btnTxt.includes('طلب مرسل') ||
    btnTxt.includes('annuler') ||
    btnTxt.includes('envoyée') ||
    /\brequest sent\b/i.test(cardTxt) ||
    cardTxt.includes('تم إرسال الطلب') ||
    cardTxt.includes('invitation envoyée')
  ) {
    el.setAttribute('data-fb-gp-checked', 'sent');
    return { confirmed: true, changedText: (btnTxt || combined).slice(0, 40) };
  }

  if (finalize) {
    el.setAttribute('data-fb-gp-checked', 'done');
  }
  return { confirmed: false, changedText: btnTxt.slice(0, 40) };
}

export function findCommentablePostInPage(opts = {}) {
  const excludeKeys = new Set(Array.isArray(opts.excludeKeys) ? opts.excludeKeys : []);
  const includeKeywords = Array.isArray(opts.includeKeywords) ? opts.includeKeywords : [];
  const excludeKeywords = Array.isArray(opts.excludeKeywords) ? opts.excludeKeywords : [];
  const wantLike = Boolean(opts.likeBeforeComment);
  const directPostMode = Boolean(opts.directPostMode);
  const skipSponsored = opts.skipSponsored !== false;

  // Clear active DOM target markers from prior attempt
  for (const attr of [
    'data-fb-gp-post-card',
    'data-fb-gp-comment-btn',
    'data-fb-gp-like-btn',
    'data-fb-gp-comment-box',
    'data-fb-gp-comment-submit'
  ]) {
    for (const el of document.querySelectorAll(`[${attr}]`)) {
      el.removeAttribute(attr);
    }
  }

  const isCommentBoxEl = (el) => {
    const meta = (
      (el.getAttribute('aria-label') || '') +
      ' ' +
      (el.getAttribute('placeholder') || '')
    ).toLowerCase();
    if (
      meta.includes('search') ||
      meta.includes('بحث') ||
      meta.includes("what's on your mind") ||
      meta.includes('write something') ||
      meta.includes('اكتب شيئ') ||
      meta.includes('بم تفكر') ||
      meta.includes('reply') ||
      meta.includes('رد')
    ) {
      return false;
    }
    return (
      meta.includes('comment') ||
      meta.includes('تعليق') ||
      meta.includes('commenter') ||
      meta.includes('commentaire')
    );
  };

  // Matches the main post's "Comment" action button (NOT per-comment Reply/Like buttons)
  const isPostCommentBtn = (btn) => {
    if (btn.closest('[role="article"]') || btn.closest('[role="dialog"]')) return false;
    const aria = (btn.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().toLowerCase();
    const txt = (btn.innerText || '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (
      aria.startsWith('comment on ') ||
      aria.startsWith('leave a comment') ||
      aria.startsWith('write a comment') ||
      aria.startsWith('commenter sur') ||
      aria.includes('التعليق على') ||
      aria.includes('اكتب تعليق') ||
      aria === 'comment' ||
      aria === 'تعليق' ||
      aria === 'commenter'
    ) {
      return true;
    }
    if (
      !aria &&
      (txt === 'comment' || txt === 'leave a comment' || txt === 'تعليق' || txt === 'commenter')
    ) {
      return true;
    }
    return false;
  };

  const isPostLikeBtn = (btn) => {
    if (btn.closest('[role="article"]') && !directPostMode) return false;
    if (btn.getAttribute('aria-pressed') === 'true') return false;
    const aria = (btn.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().toLowerCase();
    const txt = (btn.innerText || '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (aria.startsWith('like:') || aria.includes('people reacted')) return false;
    if (
      aria.startsWith('react with like') ||
      aria.startsWith('تفاعل بـ أعجبني') ||
      aria.startsWith('أعجبني على') ||
      aria === 'like' ||
      aria === 'أعجبني' ||
      aria === 'اعجبني' ||
      aria === 'إعجاب' ||
      aria === "j'aime" ||
      aria === 'j’aime'
    ) {
      return true;
    }
    if (
      !aria &&
      (txt === 'like' || txt === 'أعجبني' || txt === 'اعجبني' || txt === 'إعجاب' || txt === "j'aime")
    ) {
      return true;
    }
    return false;
  };

  const isSponsoredCard = (card) => {
    if (card.querySelector('a[href*="/ads/"], a[href*="ad_id="], a[aria-label*="Sponsored"], a[aria-label*="مُموَّل"]')) {
      return true;
    }
    const headerSlice = (card.innerText || '').slice(0, 320).toLowerCase();
    return headerSlice.includes('sponsored') || headerSlice.includes('مُموَّل') || headerSlice.includes('ممول') || headerSlice.includes('sponsorisé');
  };

  const extractPostUrl = (scope) => {
    for (const a of scope.querySelectorAll('a[href]')) {
      const href = a.getAttribute('href') || '';
      if (/\/(?:posts|permalink|reel|videos|photo)\/|permalink\.php|story_fbid/i.test(href)) {
        try {
          const u = new URL(href, window.location.origin);
          if (u.pathname.includes('permalink.php') || u.searchParams.has('story_fbid')) {
            const sf = u.searchParams.get('story_fbid');
            const id = u.searchParams.get('id');
            return `${u.origin}${u.pathname}?story_fbid=${sf || ''}&id=${id || ''}`;
          }
          return `${u.origin}${u.pathname}`.replace(/\/+$/, '');
        } catch {
          return href.split('?')[0];
        }
      }
    }
    if (directPostMode) {
      return window.location.href.split('#')[0];
    }
    return '';
  };

  // Build candidate post cards by walking up from each post's Comment button
  const seenCards = new Set();
  const candidates = [];

  const commentBtns = Array.from(document.querySelectorAll('[role="button"], button, a[role="button"]')).filter((btn) => {
    const r = btn.getBoundingClientRect();
    return r.width >= 20 && r.height >= 16 && isPostCommentBtn(btn);
  });

  for (const btn of commentBtns) {
    let card = btn;
    let cur = btn.parentElement;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      const role = cur.getAttribute('role');
      if (role === 'feed' || role === 'main') break;
      const nested = Array.from(cur.querySelectorAll('[role="button"], button, a[role="button"]')).filter(isPostCommentBtn);
      if (nested.length > 1) break;
      card = cur;
      cur = cur.parentElement;
    }
    if (!seenCards.has(card)) {
      seenCards.add(card);
      candidates.push({ card, commentBtn: btn });
    }
  }

  // Fallback for direct post links or legacy [role="article"] layouts
  if (candidates.length === 0) {
    let legacyArts = Array.from(document.querySelectorAll('[role="article"]')).filter((art) => {
      if (art.parentElement && art.parentElement.closest('[role="article"]')) return false;
      const r = art.getBoundingClientRect();
      return r.width >= 200 && r.height >= 100;
    });
    if (legacyArts.length === 0 && directPostMode) {
      const main = document.querySelector('[role="main"]') || document.body;
      if (main) legacyArts = [main];
    }
    for (const art of legacyArts) {
      const btn = Array.from(art.querySelectorAll('[role="button"], button')).find((b) => {
        const r = b.getBoundingClientRect();
        return r.width >= 20 && r.height >= 16 && isPostCommentBtn(b);
      });
      candidates.push({ card: art, commentBtn: btn || null });
    }
  }

  let skippedCount = 0;

  for (const { card, commentBtn } of candidates) {
    if (card.getAttribute('data-fb-gp-comment-checked')) continue;

    if (skipSponsored && !directPostMode && isSponsoredCard(card)) {
      card.setAttribute('data-fb-gp-comment-checked', 'skip-sponsored');
      skippedCount++;
      continue;
    }

    const rawText = (card.innerText || '').replace(/\s+/g, ' ').trim();
    // Ignore repeated visual obfuscation noise like "Facebook Facebook Facebook..." when extracting snippet
    const cleanedSnippet = rawText.replace(/(?:\bFacebook\b\s*){3,}/gi, '').trim().slice(0, 180);
    const snippet = cleanedSnippet || rawText.slice(0, 180);
    const low = rawText.toLowerCase();
    const postUrl = extractPostUrl(card);
    const btnAria = (commentBtn?.getAttribute('aria-label') || '').trim();
    const dedupeKey = postUrl
      ? postUrl.toLowerCase()
      : `text:${(snippet || btnAria).slice(0, 72).toLowerCase()}`;

    if (excludeKeys.has(dedupeKey)) {
      card.setAttribute('data-fb-gp-comment-checked', 'skip-dup');
      skippedCount++;
      continue;
    }

    if (includeKeywords.length > 0 && !includeKeywords.some((kw) => low.includes(kw))) {
      card.setAttribute('data-fb-gp-comment-checked', 'skip-include');
      skippedCount++;
      continue;
    }

    if (excludeKeywords.length > 0 && excludeKeywords.some((kw) => low.includes(kw))) {
      card.setAttribute('data-fb-gp-comment-checked', 'skip-exclude');
      skippedCount++;
      continue;
    }

    const openBox = Array.from(
      card.querySelectorAll('div[contenteditable="true"][role="textbox"], div[contenteditable="true"], textarea')
    ).find((el) => {
      const r = el.getBoundingClientRect();
      return r.width >= 60 && r.height >= 16 && isCommentBoxEl(el);
    });

    if (!openBox && !commentBtn) {
      card.setAttribute('data-fb-gp-comment-checked', 'skip-nocomment');
      continue;
    }

    const likeBtn = wantLike
      ? Array.from(card.querySelectorAll('[role="button"], button')).find((btn) => {
          const r = btn.getBoundingClientRect();
          return r.width >= 20 && r.height >= 16 && isPostLikeBtn(btn);
        })
      : null;

    card.setAttribute('data-fb-gp-comment-checked', 'target');
    card.setAttribute('data-fb-gp-post-card', 'target');
    if (likeBtn) likeBtn.setAttribute('data-fb-gp-like-btn', 'target');
    if (commentBtn) commentBtn.setAttribute('data-fb-gp-comment-btn', 'target');
    if (openBox) openBox.setAttribute('data-fb-gp-comment-box', 'target');

    (commentBtn || openBox).scrollIntoView({ block: 'center', behavior: 'instant' });

    return {
      found: true,
      skippedCount,
      postUrl: postUrl || window.location.href.split('#')[0],
      dedupeKey,
      snippet: snippet || btnAria,
      hasLikeBtn: Boolean(likeBtn),
      hasOpenBox: Boolean(openBox),
      hasCommentBtn: Boolean(commentBtn)
    };
  }

  return { found: false, skippedCount };
}

export function findCommentTextboxInTargetPostInPage() {
  for (const el of document.querySelectorAll('[data-fb-gp-comment-box]')) {
    el.removeAttribute('data-fb-gp-comment-box');
  }

  const scopes = [];
  const dlgs = Array.from(document.querySelectorAll('[role="dialog"]'));
  if (dlgs.length > 0) scopes.push(dlgs[dlgs.length - 1]);
  const targetCard = document.querySelector('[data-fb-gp-post-card="target"]');
  if (targetCard) scopes.push(targetCard);
  const main = document.querySelector('[role="main"]');
  if (main) scopes.push(main);

  for (const scope of scopes) {
    const boxes = Array.from(
      scope.querySelectorAll('div[contenteditable="true"][role="textbox"], div[contenteditable="true"], textarea')
    );
    for (const el of boxes) {
      const r = el.getBoundingClientRect();
      if (r.width < 60 || r.height < 16) continue;
      const meta = (
        (el.getAttribute('aria-label') || '') +
        ' ' +
        (el.getAttribute('placeholder') || '')
      ).toLowerCase();
      if (
        meta.includes('search') ||
        meta.includes('بحث') ||
        meta.includes('write something') ||
        meta.includes('اكتب شيئ') ||
        meta.includes("what's on your mind") ||
        meta.includes('بم تفكر') ||
        meta.includes('reply') ||
        meta.includes('رد')
      ) {
        continue;
      }
      if (
        meta.includes('comment') ||
        meta.includes('تعليق') ||
        meta.includes('commenter') ||
        meta.includes('commentaire') ||
        scope !== main
      ) {
        el.setAttribute('data-fb-gp-comment-box', 'target');
        el.scrollIntoView({ block: 'center', behavior: 'instant' });
        el.focus();
        return {
          found: true,
          inDialog: Boolean(el.closest('[role="dialog"]'))
        };
      }
    }
  }
  return { found: false };
}

export function findCommentSubmitButtonInPage() {
  for (const el of document.querySelectorAll('[data-fb-gp-comment-submit]')) {
    el.removeAttribute('data-fb-gp-comment-submit');
  }
  const box = document.querySelector('[data-fb-gp-comment-box="target"]');
  if (!box) return { found: false };
  const form = box.closest('form') || box.parentElement?.parentElement?.parentElement?.parentElement;
  if (!form) return { found: false };

  const submitBtn = Array.from(form.querySelectorAll('[role="button"], button')).find((btn) => {
    if (btn.getAttribute('aria-disabled') === 'true' || btn.disabled) return false;
    const aria = (btn.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().toLowerCase();
    return (
      aria === 'comment' ||
      aria === 'send' ||
      aria === 'submit' ||
      aria === 'post' ||
      aria === 'تعليق' ||
      aria === 'إرسال' ||
      aria === 'ارسال' ||
      aria === 'نشر' ||
      aria === 'commenter' ||
      aria === 'envoyer'
    );
  });

  if (!submitBtn) return { found: false };
  const r = submitBtn.getBoundingClientRect();
  if (r.width < 12 || r.height < 12) return { found: false };
  submitBtn.setAttribute('data-fb-gp-comment-submit', 'target');
  return { found: true };
}

export function verifyCommentSubmittedInPage(snippet = '', finalize = false) {
  const cleanSnip = String(snippet || '').trim().slice(0, 24).toLowerCase();
  const targetCard = document.querySelector('[data-fb-gp-post-card="target"]');
  const targetBox = document.querySelector('[data-fb-gp-comment-box="target"]');
  const dlgs = Array.from(document.querySelectorAll('[role="dialog"]'));
  const scope = (dlgs.length > 0 ? dlgs[dlgs.length - 1] : targetCard) || document.body;

  if (targetBox) {
    const boxText = (targetBox.innerText || targetBox.value || '').trim().toLowerCase();
    if (cleanSnip && boxText.includes(cleanSnip)) {
      if (finalize && targetCard) targetCard.setAttribute('data-fb-gp-comment-checked', 'done');
      return { confirmed: false, reason: 'still_in_box' };
    }
    if (!boxText || boxText.length < 2) {
      if (targetCard) targetCard.setAttribute('data-fb-gp-comment-checked', 'done');
      return { confirmed: true, reason: 'box_cleared' };
    }
  }

  if (cleanSnip) {
    const allText = (scope?.innerText || '').toLowerCase();
    if (allText.includes(cleanSnip)) {
      if (targetCard) targetCard.setAttribute('data-fb-gp-comment-checked', 'done');
      return { confirmed: true, reason: 'appeared_in_feed' };
    }
  }

  if (finalize && targetCard) {
    targetCard.setAttribute('data-fb-gp-comment-checked', 'done');
  }
  return { confirmed: true, reason: 'box_cleared' };
}

export function closePostModalIfOpenInPage() {
  const dlgs = Array.from(document.querySelectorAll('[role="dialog"]'));
  if (dlgs.length === 0) return false;
  const top = dlgs[dlgs.length - 1];
  const txt = (top.innerText || '').toLowerCase();
  if (
    txt.includes("you can't use this feature") ||
    txt.includes('we limit how often') ||
    txt.includes('temporarily blocked')
  ) {
    return false;
  }
  const closeBtn = Array.from(top.querySelectorAll('[role="button"], button')).find((b) => {
    const a = (b.getAttribute('aria-label') || '').trim().toLowerCase();
    return a === 'close' || a === 'إغلاق' || a === 'fermer';
  });
  if (closeBtn) {
    closeBtn.click();
    return true;
  }
  return false;
}

export function checkTikTokLoginInPage() {
  try {
    const url = window.location.href || '';
    const bodyText = (document.body?.innerText || '').toLowerCase();
    const onLoginRoute = /\/login\b|\/signup\b/i.test(url);
    const hasLoginForm = Boolean(
      document.querySelector('input[type="password"], input[name="username"], [data-e2e="login-button"], a[href*="/login"]')
    );
    const hasLoginPrompt =
      bodyText.includes('log in to tiktok') ||
      bodyText.includes('sign up for tiktok') ||
      bodyText.includes('تسجيل الدخول إلى تيك توك') ||
      bodyText.includes('connexion à tiktok');

    const onStudioRoute =
      !onLoginRoute &&
      (url.includes('/tiktokstudio') ||
        url.includes('/creator-center') ||
        (url.includes('/upload') && !onLoginRoute) ||
        (document.title || '').toLowerCase().includes('tiktok studio'));

    const fileInput = document.querySelector('input[type="file"]');
    const hasStudioButtons = Array.from(document.querySelectorAll('button, a, div[role="button"]')).some((el) => {
      const t = (el.innerText || el.textContent || '').trim().toLowerCase();
      return t === 'home' || t === 'posts' || t === 'manage' || t === 'upload' || t === 'select video' || t === 'تحميل فيديو';
    });

    const hasStudioUi =
      onStudioRoute ||
      Boolean(fileInput) ||
      Boolean(document.querySelector('[data-e2e="profile-icon"], [data-e2e="upload-icon"], div[contenteditable="true"]')) ||
      hasStudioButtons;

    const needsLogin = onLoginRoute || hasLoginForm || (hasLoginPrompt && !onStudioRoute) || !hasStudioUi;
    return {
      needsLogin,
      loggedIn: !needsLogin && hasStudioUi,
      hasFileInput: Boolean(fileInput),
      onStudioRoute,
      url
    };
  } catch (err) {
    const url = (window.location && window.location.href) || '';
    const isLogin = /\/login\b|\/signup\b/i.test(url);
    return {
      needsLogin: isLogin,
      loggedIn: !isLogin,
      hasFileInput: false,
      onStudioRoute: false,
      url,
      error: err.message
    };
  }
}

export function checkInstagramLoginInPage() {
  const url = window.location.href;
  const bodyText = (document.body?.innerText || '').toLowerCase();
  const hasLoginForm = Boolean(
    document.querySelector(
      'form input[name="username"], form input[name="password"], input[name="username"], input[name="email"], input[name="pass"]'
    )
  );
  const onLoginRoute = /\/accounts\/login/i.test(url);
  const hasLoginButtons =
    bodyText.includes('log in with facebook') ||
    bodyText.includes('forgotten password') ||
    bodyText.includes('forgot password') ||
    bodyText.includes('create new account') ||
    bodyText.includes('تسجيل الدخول بحساب فيسبوك') ||
    bodyText.includes('إنشاء حساب جديد');

  const hasCreateTrigger = Boolean(
    Array.from(document.querySelectorAll('a, [role="link"], [role="button"], button, svg[aria-label]')).find((el) => {
      const a = (el.getAttribute('aria-label') || '').toLowerCase();
      const t = (el.innerText || '').trim().toLowerCase();
      return (
        a === 'new post' ||
        a === 'create' ||
        a.includes('منشور جديد') ||
        a.includes('إنشاء') ||
        a.includes('nouvelle publication') ||
        t === 'create' ||
        t === 'إنشاء' ||
        t === 'créer'
      );
    })
  );
  const hasNavUi = Boolean(
    document.querySelector(
      'svg[aria-label="Home"], svg[aria-label="Direct"], a[href="/direct/inbox/"], a[href*="/explore/"]'
    )
  );

  const needsLogin = onLoginRoute || hasLoginForm || hasLoginButtons || (!hasCreateTrigger && !hasNavUi);
  return {
    needsLogin,
    loggedIn: !needsLogin && (hasCreateTrigger || hasNavUi),
    hasCreateTrigger,
    url
  };
}

export function inspectSocialDomInPage(platform = 'tiktok') {
  const url = window.location.href;
  const fileInputs = Array.from(document.querySelectorAll('input[type="file"]')).map((inp) => ({
    accept: inp.getAttribute('accept') || '',
    multiple: Boolean(inp.multiple),
    id: inp.id || '',
    name: inp.name || '',
    className: (inp.className || '').slice(0, 60)
  }));

  const editors = Array.from(
    document.querySelectorAll('div[contenteditable="true"], [role="textbox"], textarea')
  )
    .map((el) => {
      const r = el.getBoundingClientRect();
      return {
        tag: el.tagName,
        role: el.getAttribute('role') || '',
        aria: el.getAttribute('aria-label') || '',
        placeholder: el.getAttribute('placeholder') || '',
        w: Math.round(r.width),
        h: Math.round(r.height)
      };
    })
    .filter((e) => e.w > 20 || e.h > 10)
    .slice(0, 15);

  const controls = Array.from(
    document.querySelectorAll(
      'button, [role="button"], a[role="link"], [role="switch"], [role="checkbox"], input[type="checkbox"], [role="combobox"], select'
    )
  )
    .map((el) => {
      const r = el.getBoundingClientRect();
      const text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60);
      const aria = (el.getAttribute('aria-label') || '').trim().slice(0, 60);
      const e2e = el.getAttribute('data-e2e') || '';
      return {
        tag: el.tagName,
        role: el.getAttribute('role') || '',
        text,
        aria,
        e2e,
        checked: el.getAttribute('aria-checked') ?? el.checked ?? null,
        disabled: el.getAttribute('aria-disabled') || el.disabled || false,
        x: Math.round(r.left + r.width / 2),
        y: Math.round(r.top + r.height / 2),
        w: Math.round(r.width),
        h: Math.round(r.height)
      };
    })
    .filter((c) => (c.w >= 14 && c.h >= 14) && (c.text || c.aria || c.e2e))
    .slice(0, 50);

  return {
    platform,
    url,
    title: document.title,
    checkedAt: new Date().toISOString(),
    fileInputs,
    editors,
    controls
  };
}

export function detectSocialLoginStateInPage() {
  const url = window.location.href;
  const text = (document.body?.innerText || '').toLowerCase();
  const hasPasswordInput = Boolean(document.querySelector('input[type="password"]'));
  const hasOtpInput = Boolean(
    document.querySelector(
      'input[name*="code" i], input[placeholder*="code" i], input[autocomplete="one-time-code"], input[placeholder*="رمز"]'
    )
  );
  const hasCaptcha =
    text.includes('drag the slider') ||
    text.includes('verify to continue') ||
    text.includes('confirm you are human') ||
    text.includes('captcha') ||
    Boolean(document.querySelector('[class*="captcha" i], [id*="captcha" i]'));
  const hasTwoFactorPrompt =
    hasOtpInput ||
    text.includes('verification code') ||
    text.includes('two-factor') ||
    text.includes('enter code') ||
    text.includes('رمز التحقق');
  const hasErrorBanner =
    text.includes('incorrect') ||
    text.includes('wrong password') ||
    text.includes('maximum number of attempts') ||
    text.includes('sorry, your password was incorrect') ||
    text.includes('كلمة السر غير صحيحة');

  return {
    url,
    hasPasswordInput,
    hasOtpInput,
    hasCaptcha,
    hasTwoFactorPrompt,
    hasErrorBanner
  };
}
