import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  Clock,
  Coffee,
  Download,
  ExternalLink,
  Globe,
  Link2,
  MessageCircle,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ScrollText,
  Send,
  ShieldAlert,
  Sliders,
  Square,
  Trash2,
  UserPlus,
  Users,
  Zap
} from 'lucide-react';
import type {
  CommentScheduleMode,
  GroupTarget,
  MessagingActionMode,
  MessagingAutomationSettings,
  MessagingSourceMode,
  MessagingStoreState,
  RuntimeState
} from '../types';
import { getLocalDateKey } from '../utils/friendsMetrics';
import { BrowserPreviewCard } from './BrowserPreviewCard';

interface MessagingTabProps {
  messaging: MessagingStoreState;
  groups: GroupTarget[];
  runtime: RuntimeState;
  busyBrowser: boolean;
  onUpdateSettings: (patch: Partial<MessagingAutomationSettings>, immediate?: boolean) => void;
  onStartMessaging: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onClearHistory: (resetStats: boolean) => void;
  onLaunchBrowser: () => void;
}

const ACTION_MODES: { id: MessagingActionMode; title: string; desc: string }[] = [
  {
    id: 'add_and_message',
    title: 'إضافة صديق + إرسال رسالة',
    desc: 'يرسل طلب صداقة أولاً ثم يفتح الماسنجر ويرسل رسالة شخصية مخصصة'
  },
  {
    id: 'message_only',
    title: 'مراسلة فقط (بدون إضافة)',
    desc: 'يتواصل مباشرة عبر زر مراسلة دون إرسال طلب صداقة'
  },
  {
    id: 'add_only',
    title: 'إضافة صديق فقط',
    desc: 'يرسل طلبات صداقة للمستهدفين من المنشورات أو الصفحات أو المجموعات'
  }
];

const SOURCE_OPTIONS: { id: MessagingSourceMode; title: string; shortTitle: string; desc: string; accent: string }[] = [
  {
    id: 'feed_posts',
    title: 'منشورات الصفحة الرئيسية (Home Feed)',
    shortTitle: 'الرئيسية',
    desc: 'استخراج أصحاب المنشورات والمعلقين والمعجبين من الصفحة الرئيسية تلقائياً',
    accent: '#10b981'
  },
  {
    id: 'post_url',
    title: 'رابط منشور محدد (Post URL)',
    shortTitle: 'منشور محدد',
    desc: 'ضع رابط منشور أو ريل وسيتم استهداف صاحبه والمعلقين والمعجبين عليه',
    accent: '#8b5cf6'
  },
  {
    id: 'page_posts',
    title: 'رابط صفحة فيسبوك (كل منشوراتها)',
    shortTitle: 'صفحة فيسبوك',
    desc: 'يزور الصفحة المحددة ويمسح منشوراتها لاستخراج المتفاعلين ومراسلتهم',
    accent: '#06b6d4'
  },
  {
    id: 'group_members',
    title: 'أعضاء مجموعة فيسبوك (Group Members)',
    shortTitle: 'أعضاء مجموعة',
    desc: 'يدخل إلى تبويب الأعضاء في المجموعة ويضيفهم ويرسل لهم رسائل تلقائياً',
    accent: '#3b82f6'
  }
];

const SCHEDULE_MODES: { id: CommentScheduleMode; label: string }[] = [
  { id: 'daily', label: 'يومياً في وقت محدد' },
  { id: 'once', label: 'مرة واحدة (تاريخ ووقت)' },
  { id: 'interval', label: 'تكرار كل عدة ساعات' }
];

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return 'غير مجدول';
  try {
    return new Date(iso).toLocaleString('ar-DZ', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return iso;
  }
}

function previewMessage(template: string, link: string): string {
  const spintax = String(template || '').replace(/\{([^{}]+)\}/g, (full, body: string) => {
    if (!body.includes('|')) return full;
    const parts = body.split('|').map((s) => s.trim()).filter(Boolean);
    return parts[0] || '';
  });
  const text = spintax
    .replace(/\{name\}|\{الاسم\}/gi, 'أمين بن ناصر')
    .replace(/\{firstName\}|\{الاسم_الاول\}/gi, 'أمين')
    .replace(/\{source\}|\{المصدر\}/gi, 'مجموعة السياحة')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return link.trim() ? `${text}\n${link.trim()}` : text;
}

function countValidUrls(raw: string): number {
  if (!raw) return 0;
  const seen = new Set<string>();
  for (const line of String(raw).split(/\r?\n|,/)) {
    const t = line.trim();
    if (/^https?:\/\/(?:www\.|m\.|mbasic\.|fb\.)?(?:facebook\.com|fb\.watch)\/\S+$/i.test(t)) {
      seen.add(t.toLowerCase());
    }
  }
  return seen.size;
}

export function MessagingTab({
  messaging,
  groups,
  runtime,
  busyBrowser,
  onUpdateSettings,
  onStartMessaging,
  onPause,
  onResume,
  onStop,
  onClearHistory,
  onLaunchBrowser
}: MessagingTabProps) {
  const settings = messaging.settings;
  const [subView, setSubView] = useState<'studio' | 'analytics'>('studio');
  const [newTemplateDraft, setNewTemplateDraft] = useState('');

  const todayKey = getLocalDateKey();
  const dailyStats = messaging.dailyStats || [];
  const todayRow = dailyStats.find((r) => r.date === todayKey);
  const sentToday = todayRow?.messagesSent || 0;
  const addedToday = todayRow?.friendsAdded || 0;
  const totalMessages = dailyStats.reduce((a, r) => a + (r.messagesSent || 0), 0);
  const totalFriendsAdded = dailyStats.reduce((a, r) => a + (r.friendsAdded || 0), 0);
  const totalSkipped = dailyStats.reduce((a, r) => a + (r.skipped || 0), 0);
  const todayPct = settings.dailyLimit > 0 ? Math.min(100, Math.round((sentToday / settings.dailyLimit) * 100)) : 0;

  const effectiveStatus = runtime.messagingStatus || 'idle';
  const isPaused = effectiveStatus === 'paused';
  const isRunning =
    effectiveStatus === 'messaging' ||
    effectiveStatus === 'messaging_wait' ||
    effectiveStatus === 'messaging_break' ||
    isPaused;

  const selectedUrlGroups = useMemo(
    () => groups.filter((g) => g.selected && g.type === 'url'),
    [groups]
  );
  const customUrlCount = useMemo(() => countValidUrls(settings.customUrls), [settings.customUrls]);
  const targetCount = useMemo(() => {
    if (settings.sourceMode === 'feed_posts') return 1 + customUrlCount;
    if (settings.sourceMode === 'group_members') {
      return (settings.useSelectedGroups ? selectedUrlGroups.length : 0) + customUrlCount;
    }
    return customUrlCount;
  }, [settings.sourceMode, settings.useSelectedGroups, selectedUrlGroups.length, customUrlCount]);

  const nonEmptyTemplates = useMemo(
    () => (settings.templates || []).map((t) => t.trim()).filter(Boolean),
    [settings.templates]
  );
  const canStart =
    !isRunning &&
    targetCount > 0 &&
    (settings.actionMode === 'add_only' || nonEmptyTemplates.length > 0);

  const runState = runtime.messagingRun || {
    target: settings.targetCountPerRun,
    sent: 0,
    added: 0,
    skipped: 0,
    failed: 0,
    sentSinceBreak: 0,
    currentTarget: ''
  };
  const runPct = runState.target > 0 ? Math.min(100, Math.round(((runState.sent || runState.added) / runState.target) * 100)) : 0;

  const chartDays = useMemo(() => [...dailyStats].sort((a, b) => a.date.localeCompare(b.date)).slice(-14), [dailyStats]);
  const maxChartVal = useMemo(() => {
    let m = 1;
    for (const d of chartDays) {
      if ((d.messagesSent || 0) > m) m = d.messagesSent;
      if ((d.friendsAdded || 0) > m) m = d.friendsAdded;
    }
    return m;
  }, [chartDays]);
  const recentHistory = useMemo(() => (messaging.history || []).slice(0, 50), [messaging.history]);
  const activeSourceMeta = SOURCE_OPTIONS.find((s) => s.id === settings.sourceMode) || SOURCE_OPTIONS[0];
  const visibleLogs = (runtime.logs || []).slice(0, 40);
  const scheduleMode: CommentScheduleMode = settings.scheduleMode || 'daily';

  return (
    <div className="tab-page" dir="rtl">
      {/* Header & KPI Bar */}
      <section
        className="card"
        style={{
          background:
            'linear-gradient(135deg, rgba(16,185,129,0.10) 0%, rgba(15,23,42,0.03) 55%, rgba(59,130,246,0.10) 100%)',
          borderColor: 'rgba(16,185,129,0.25)'
        }}
      >
        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 12,
                  background: 'rgba(16,185,129,0.15)',
                  color: '#10b981',
                  display: 'grid',
                  placeItems: 'center'
                }}
              >
                <Send size={20} />
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <h1 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>قسم المراسلة وإضافة الأصدقاء الذكي</h1>
                  <span className={`status-badge ${isRunning ? 'is-running' : 'is-neutral'}`}>{effectiveStatus}</span>
                </div>
                <p style={{ margin: '2px 0 0', fontSize: 12, opacity: 0.78 }}>
                  استهدف أصحاب المنشورات والمعلقين والمعجبين وأعضاء المجموعات والصفحات مع خيار الإضافة + المراسلة أو المراسلة فقط
                </p>
              </div>
            </div>

            <div
              style={{
                display: 'inline-flex',
                padding: 4,
                borderRadius: 12,
                background: 'var(--bg-subtle, rgba(15,23,42,0.06))',
                border: '1px solid var(--border)',
                gap: 4
              }}
            >
              <button
                type="button"
                className={`btn btn-sm ${subView === 'studio' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setSubView('studio')}
              >
                <Sliders size={14} />
                <span>الإعدادات والتشغيل</span>
              </button>
              <button
                type="button"
                className={`btn btn-sm ${subView === 'analytics' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setSubView('analytics')}
              >
                <BarChart3 size={14} />
                <span>التحليلات والسجل ({recentHistory.length})</span>
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 10 }}>
            <div className="stat-box">
              <div className="stat-label">رسائل اليوم</div>
              <div className="stat-value">
                {sentToday} <span className="field-hint">/ {settings.dailyLimit}</span>
              </div>
              <div className="field-hint">{todayPct}% من الحد اليومي · +{addedToday} صداقة</div>
            </div>
            <div className="stat-box">
              <div className="stat-label">الإجمالي التراكمي</div>
              <div className="stat-value">{totalMessages.toLocaleString()}</div>
              <div className="field-hint">{totalFriendsAdded.toLocaleString()} طلب صداقة · {totalSkipped} تخطي</div>
            </div>
            <div className="stat-box">
              <div className="stat-label">التشغيل النشط</div>
              <div className="stat-value">
                {runState.sent} <span className="field-hint">/ {runState.target}</span>
              </div>
              <div className="field-hint">{runState.added} صداقة · {runState.currentTarget || 'في الانتظار'}</div>
            </div>
            <div className="stat-box">
              <div className="stat-label">الجدولة التلقائية</div>
              <div className="stat-value" style={{ fontSize: 15 }}>
                {settings.scheduleEnabled ? settings.scheduleTime : 'يدوي'}
              </div>
              <div className="field-hint">
                {settings.scheduleEnabled ? formatDateTime(runtime.nextScheduledMessagingAt) : 'تشغيل عند الطلب'}
              </div>
            </div>
            <div className="stat-box">
              <div className="stat-label">المصدر النشط</div>
              <div className="stat-value" style={{ fontSize: 15, color: activeSourceMeta.accent }}>
                {activeSourceMeta.shortTitle}
              </div>
              <div className="field-hint">{targetCount} هدف جاهز</div>
            </div>
          </div>
        </div>
      </section>

      {subView === 'analytics' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <section className="card">
            <div className="card-header">
              <div className="card-title-group">
                <span className="step-badge"><BarChart3 size={14} /></span>
                <div>
                  <h2 className="card-title">نشاط المراسلة والإضافات (آخر 14 يوماً)</h2>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <a className="btn btn-secondary btn-sm" href="/api/messaging/csv" download>
                  <Download size={14} />
                  <span>تصدير CSV</span>
                </a>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => onClearHistory(false)}
                  disabled={recentHistory.length === 0}
                >
                  <Trash2 size={14} />
                  <span>مسح السجل</span>
                </button>
              </div>
            </div>
            <div className="card-body">
              {chartDays.length === 0 ? (
                <div className="field-hint">لا توجد بيانات مراسلة مسجلة بعد.</div>
              ) : (
                <div className="chart-wrap">
                  <div className="chart-bars">
                    {chartDays.map((day) => {
                      const msgH = Math.round(((day.messagesSent || 0) / maxChartVal) * 100);
                      const addH = Math.round(((day.friendsAdded || 0) / maxChartVal) * 100);
                      return (
                        <div key={day.date} className="chart-col" title={`${day.date}: ${day.messagesSent} رسالة · ${day.friendsAdded} صداقة`}>
                          <div className="chart-bar-pair">
                            <div className="chart-bar chart-bar-sent" style={{ height: `${Math.max(msgH, day.messagesSent ? 6 : 0)}%` }} />
                            <div className="chart-bar chart-bar-accepted" style={{ height: `${Math.max(addH, day.friendsAdded ? 6 : 0)}%` }} />
                          </div>
                          <span className="chart-date">{day.date.slice(5)}</span>
                        </div>
                      );
                    })}
                  </div>
                  <div className="chart-legend">
                    <span><i className="legend-dot legend-sent" /> رسائل مرسلة</span>
                    <span><i className="legend-dot legend-accepted" /> طلبات صداقة</span>
                  </div>
                </div>
              )}

              {recentHistory.length > 0 && (
                <div className="table-wrap" style={{ marginTop: 14 }}>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>الشخص</th>
                        <th>الدور / المصدر</th>
                        <th>الرسالة</th>
                        <th>الإجراء</th>
                        <th>الوقت</th>
                        <th>الملف</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recentHistory.map((item) => (
                        <tr key={item.id}>
                          <td><strong>{item.name}</strong></td>
                          <td>
                            <div>{item.role}</div>
                            <div className="field-hint">{item.sourceLabel}</div>
                          </td>
                          <td style={{ maxWidth: 300, fontSize: 12 }}>{item.messageText}</td>
                          <td>
                            <span className="status-badge is-running">
                              {item.friendAdded ? '+صديق ' : ''}
                              {item.messaged ? 'رسالة' : ''}
                            </span>
                          </td>
                          <td className="field-hint">{formatDateTime(item.contactedAt)}</td>
                          <td>
                            <a href={item.profileUrl} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm">
                              <ExternalLink size={13} />
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        </div>
      ) : (
        <div className="workspace">
          <div className="col-main">
            {/* Card 1: Action Mode + Source Mode */}
            <section className="card">
              <div className="card-header">
                <div className="card-title-group">
                  <span className="step-badge">1</span>
                  <div>
                    <h2 className="card-title">نمط الإجراء ومصدر الاستهداف</h2>
                    <p className="card-desc">حدد طريقة التواصل (إضافة + مراسلة أو مراسلة فقط) ومكان استخراج الأشخاص.</p>
                  </div>
                </div>
              </div>
              <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div>
                  <div className="field-label" style={{ marginBottom: 8 }}>نمط الإجراء</div>
                  <div className="mode-grid mode-grid-3">
                    {ACTION_MODES.map((m) => {
                      const active = settings.actionMode === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          className={`mode-card ${active ? 'is-selected' : ''}`}
                          onClick={() => onUpdateSettings({ actionMode: m.id }, true)}
                        >
                          <div className="mode-card-title" style={{ justifyContent: 'space-between', width: '100%' }}>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                              {m.id === 'add_and_message' && <UserPlus size={15} />}
                              {m.id === 'message_only' && <MessageCircle size={15} />}
                              {m.id === 'add_only' && <Users size={15} />}
                              <span>{m.title}</span>
                            </span>
                            {active && <CheckCircle2 size={15} />}
                          </div>
                          <p className="mode-card-desc">{m.desc}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="field-label" style={{ marginBottom: 8 }}>المصدر المستهدف</div>
                  <div className="mode-grid mode-grid-2">
                    {SOURCE_OPTIONS.map((opt) => {
                      const active = settings.sourceMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          className={`mode-card ${active ? 'is-selected' : ''}`}
                          onClick={() => onUpdateSettings({ sourceMode: opt.id }, true)}
                        >
                          <div className="mode-card-title" style={{ justifyContent: 'space-between', width: '100%' }}>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                              {opt.id === 'feed_posts' && <ScrollText size={15} />}
                              {opt.id === 'post_url' && <Link2 size={15} />}
                              {opt.id === 'page_posts' && <Globe size={15} />}
                              {opt.id === 'group_members' && <Users size={15} />}
                              <span>{opt.title}</span>
                            </span>
                            {active && <CheckCircle2 size={15} />}
                          </div>
                          <p className="mode-card-desc">{opt.desc}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {settings.sourceMode !== 'group_members' && (
                  <div>
                    <div className="field-label" style={{ marginBottom: 8 }}>من نراسل/نضيف من المنشور؟</div>
                    <div className="mode-grid mode-grid-3">
                      <label className={`toggle-card ${settings.targetRoles?.author ? 'is-active' : ''}`} style={{ minWidth: 0, alignItems: 'center' }}>
                        <input
                          type="checkbox"
                          checked={settings.targetRoles?.author !== false}
                          onChange={(e) =>
                            onUpdateSettings({ targetRoles: { ...settings.targetRoles, author: e.target.checked } }, true)
                          }
                        />
                        <span style={{ fontSize: 13, fontWeight: 700 }}>صاحب المنشور</span>
                      </label>
                      <label className={`toggle-card ${settings.targetRoles?.commenters ? 'is-active' : ''}`} style={{ minWidth: 0, alignItems: 'center' }}>
                        <input
                          type="checkbox"
                          checked={settings.targetRoles?.commenters !== false}
                          onChange={(e) =>
                            onUpdateSettings({ targetRoles: { ...settings.targetRoles, commenters: e.target.checked } }, true)
                          }
                        />
                        <span style={{ fontSize: 13, fontWeight: 700 }}>المعلقون</span>
                      </label>
                      <label className={`toggle-card ${settings.targetRoles?.reactors ? 'is-active' : ''}`} style={{ minWidth: 0, alignItems: 'center' }}>
                        <input
                          type="checkbox"
                          checked={settings.targetRoles?.reactors !== false}
                          onChange={(e) =>
                            onUpdateSettings({ targetRoles: { ...settings.targetRoles, reactors: e.target.checked } }, true)
                          }
                        />
                        <span style={{ fontSize: 13, fontWeight: 700 }}>المعجبون (التفاعلات)</span>
                      </label>
                    </div>
                  </div>
                )}

                {settings.sourceMode === 'group_members' && (
                  <label className={`toggle-card ${settings.useSelectedGroups ? 'is-active' : ''}`}>
                    <input
                      type="checkbox"
                      checked={settings.useSelectedGroups}
                      onChange={(e) => onUpdateSettings({ useSelectedGroups: e.target.checked }, true)}
                    />
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700 }}>
                        استخدام المجموعات المحددة ({selectedUrlGroups.length} مجموعة)
                      </div>
                      <div className="field-hint">يفتح تبويب الأعضاء في المجموعات المحددة تلقائياً.</div>
                    </div>
                  </label>
                )}

                <div className="field-group">
                  <label className="field-label">
                    <span>
                      {settings.sourceMode === 'feed_posts' && 'روابط إضافية اختيارية'}
                      {settings.sourceMode === 'post_url' && 'رابط المنشور أو عدة روابط (رابط في كل سطر)'}
                      {settings.sourceMode === 'page_posts' && 'روابط صفحات فيسبوك (رابط في كل سطر)'}
                      {settings.sourceMode === 'group_members' && 'روابط مجموعات إضافية (اختياري)'}
                    </span>
                    <span className="field-hint">{customUrlCount} رابط صالح</span>
                  </label>
                  <textarea
                    className="textarea"
                    rows={3}
                    value={settings.customUrls}
                    onChange={(e) => onUpdateSettings({ customUrls: e.target.value })}
                    placeholder="https://www.facebook.com/..."
                  />
                </div>
              </div>
            </section>

            {/* Card 2: Message Templates */}
            <section className="card">
              <div className="card-header">
                <div className="card-title-group">
                  <span className="step-badge">2</span>
                  <div>
                    <h2 className="card-title">قوالب الرسائل الشخصية</h2>
                    <p className="card-desc">
                      يدعم <code>{'{name}'}</code> لاسم الشخص، <code>{'{firstName}'}</code> للاسم الأول، <code>{'{source}'}</code> للمصدر، و Spintax.
                    </p>
                  </div>
                </div>
              </div>
              <div className="card-body">
                <div className="template-list">
                  {(settings.templates || []).map((tpl, idx) => (
                    <div key={idx} className="template-item">
                      <div className="template-item-head">
                        <span className="field-hint">قالب #{idx + 1}</span>
                        {settings.templates.length > 1 && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() =>
                              onUpdateSettings(
                                { templates: settings.templates.filter((_, i) => i !== idx) },
                                true
                              )
                            }
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                      <textarea
                        className="textarea"
                        rows={2}
                        value={tpl}
                        onChange={(e) => {
                          const next = [...settings.templates];
                          next[idx] = e.target.value;
                          onUpdateSettings({ templates: next });
                        }}
                      />
                      <div className="field-hint" style={{ marginTop: 4 }}>
                        معاينة: {previewMessage(tpl, settings.messageLink)}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="template-add-row">
                  <input
                    type="text"
                    className="input"
                    value={newTemplateDraft}
                    onChange={(e) => setNewTemplateDraft(e.target.value)}
                    placeholder="أهلاً {firstName}، تشرفت بالتعرف عليك..."
                  />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      const val = newTemplateDraft.trim() || 'مرحباً {firstName}، كيف حالك؟';
                      onUpdateSettings({ templates: [...settings.templates, val] }, true);
                      setNewTemplateDraft('');
                    }}
                  >
                    <Plus size={14} />
                    <span>إضافة</span>
                  </button>
                </div>

                <div className="friends-settings-grid">
                  <div className="field-group">
                    <label className="field-label">طريقة التبديل</label>
                    <select
                      className="input"
                      value={settings.rotationMode}
                      onChange={(e) =>
                        onUpdateSettings(
                          { rotationMode: e.target.value === 'random' ? 'random' : 'round_robin' },
                          true
                        )
                      }
                    >
                      <option value="round_robin">بالتناوب</option>
                      <option value="random">عشوائي</option>
                    </select>
                  </div>
                  <div className="field-group">
                    <label className="field-label">رابط مرفق (اختياري)</label>
                    <input
                      type="text"
                      className="input"
                      value={settings.messageLink}
                      onChange={(e) => onUpdateSettings({ messageLink: e.target.value })}
                      placeholder="https://example.com"
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* Card 3: Pacing & Schedule */}
            <section className="card">
              <div className="card-header">
                <div className="card-title-group">
                  <span className="step-badge">3</span>
                  <div>
                    <h2 className="card-title">الجدولة والحدود والأمان</h2>
                  </div>
                </div>
              </div>
              <div className="card-body">
                <label className={`toggle-card ${settings.scheduleEnabled ? 'is-active' : ''}`}>
                  <input
                    type="checkbox"
                    checked={settings.scheduleEnabled}
                    onChange={(e) => onUpdateSettings({ scheduleEnabled: e.target.checked }, true)}
                  />
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700 }}>
                      <CalendarClock size={14} style={{ display: 'inline', marginLeft: 6 }} />
                      تفعيل الجدولة التلقائية للمراسلة
                    </div>
                  </div>
                </label>

                <div className="friends-settings-grid">
                  <div className="field-group">
                    <label className="field-label">نمط الجدولة</label>
                    <select
                      className="input"
                      value={scheduleMode}
                      onChange={(e) => onUpdateSettings({ scheduleMode: e.target.value as CommentScheduleMode }, true)}
                    >
                      {SCHEDULE_MODES.map((m) => (
                        <option key={m.id} value={m.id}>{m.label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field-group">
                    <label className="field-label">الوقت</label>
                    <input
                      type="time"
                      className="input"
                      value={settings.scheduleTime || '12:00'}
                      onChange={(e) => onUpdateSettings({ scheduleTime: e.target.value }, true)}
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">عدد أيام الحملة (0 = مستمر)</label>
                    <input
                      type="number"
                      min={0}
                      max={365}
                      className="input"
                      value={settings.scheduleDurationDays || 0}
                      onChange={(e) =>
                        onUpdateSettings({ scheduleDurationDays: Math.max(0, Number(e.target.value) || 0) }, true)
                      }
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">عدد الأشخاص / تشغيل</label>
                    <input
                      type="number"
                      min={1}
                      max={200}
                      className="input"
                      value={settings.targetCountPerRun}
                      onChange={(e) => onUpdateSettings({ targetCountPerRun: Number(e.target.value) || 15 })}
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">الحد اليومي</label>
                    <input
                      type="number"
                      min={1}
                      max={300}
                      className="input"
                      value={settings.dailyLimit}
                      onChange={(e) => onUpdateSettings({ dailyLimit: Number(e.target.value) || 30 })}
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">أقل انتظار (ث)</label>
                    <input
                      type="number"
                      min={5}
                      max={180}
                      className="input"
                      value={settings.delayMinSeconds}
                      onChange={(e) => onUpdateSettings({ delayMinSeconds: Number(e.target.value) || 20 })}
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">أقصى انتظار (ث)</label>
                    <input
                      type="number"
                      min={5}
                      max={240}
                      className="input"
                      value={settings.delayMaxSeconds}
                      onChange={(e) => onUpdateSettings({ delayMaxSeconds: Number(e.target.value) || 45 })}
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">استراحة بعد كل</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      className="input"
                      value={settings.breakAfterCount}
                      onChange={(e) => onUpdateSettings({ breakAfterCount: Number(e.target.value) || 0 })}
                    />
                  </div>
                </div>

                <label className={`toggle-card ${settings.skipContactedBefore ? 'is-active' : ''}`}>
                  <input
                    type="checkbox"
                    checked={settings.skipContactedBefore}
                    onChange={(e) => onUpdateSettings({ skipContactedBefore: e.target.checked }, true)}
                  />
                  <span style={{ fontSize: 13, fontWeight: 700 }}>منع تكرار مراسلة نفس الشخص مستقبلاً</span>
                </label>
              </div>
            </section>
          </div>

          {/* Right Control Column */}
          <div className="col-side">
            <section className="card">
              <div className="card-header">
                <div className="card-title-group">
                  <span className="step-badge"><Zap size={14} /></span>
                  <div>
                    <h2 className="card-title">محرك المراسلة التلقائي</h2>
                  </div>
                </div>
                <span className={`status-badge ${isRunning ? 'is-running' : 'is-neutral'}`}>{effectiveStatus}</span>
              </div>
              <div className="card-body">
                {runtime.safetyAlert && (
                  <div className="banner banner-danger">
                    <ShieldAlert size={15} />
                    <span>{runtime.safetyAlert}</span>
                  </div>
                )}

                <div className="action-bar">
                  {!isRunning ? (
                    <button type="button" className="btn btn-primary" onClick={onStartMessaging} disabled={!canStart}>
                      <Play size={15} />
                      <span>بدء المراسلة</span>
                    </button>
                  ) : isPaused ? (
                    <button type="button" className="btn btn-primary" onClick={onResume}>
                      <Play size={15} />
                      <span>استئناف</span>
                    </button>
                  ) : (
                    <button type="button" className="btn btn-secondary" onClick={onPause}>
                      <Pause size={15} />
                      <span>إيقاف مؤقت</span>
                    </button>
                  )}

                  {isRunning && (
                    <button type="button" className="btn btn-danger" onClick={onStop}>
                      <Square size={14} />
                      <span>إيقاف</span>
                    </button>
                  )}
                </div>

                {!canStart && !isRunning && (
                  <div className="banner banner-warn">
                    <AlertTriangle size={15} />
                    <span>أضف رابطاً أو اختر مجموعة واملأ قالب رسالة واحد على الأقل.</span>
                  </div>
                )}

                <div>
                  <div className="progress-meta">
                    <span>التقدم</span>
                    <span>{runPct}%</span>
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${runPct}%` }} />
                  </div>
                </div>

                {(effectiveStatus === 'messaging_break' || (runtime.messagingCountdownSeconds ?? 0) > 0) && (
                  <div className="banner banner-info">
                    <Coffee size={15} />
                    <span>
                      {effectiveStatus === 'messaging_break'
                        ? `استراحة أمان: ${runtime.messagingCountdownSeconds ?? 0}ث`
                        : `الانتظار التالي: ${runtime.messagingCountdownSeconds ?? 0}ث`}
                    </span>
                  </div>
                )}
              </div>
            </section>

            <BrowserPreviewCard runtime={runtime} busyBrowser={busyBrowser} onLaunchBrowser={onLaunchBrowser} />

            <section className="card">
              <div className="card-header">
                <div className="card-title-group">
                  <span className="step-badge"><Activity size={13} /></span>
                  <h2 className="card-title">السجل المباشر</h2>
                </div>
              </div>
              <div className="card-body">
                {visibleLogs.length === 0 ? (
                  <div className="field-hint">لا توجد سجلات حالياً.</div>
                ) : (
                  <div className="log-list">
                    {visibleLogs.map((log) => (
                      <div key={log.id} className={`log-item is-${log.level}`}>
                        <span className="log-time">
                          {new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                        </span>
                        <span className="log-msg">{log.message}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
