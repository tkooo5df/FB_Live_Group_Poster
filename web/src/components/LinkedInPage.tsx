import { useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileVideo,
  Globe,
  Link2,
  LogIn,
  MessageCircle,
  MessageSquare,
  Play,
  Plus,
  ScrollText,
  Search,
  Send,
  Sliders,
  Square,
  Trash2,
  UploadCloud,
  UserPlus,
  Users,
  X,
  Zap
} from 'lucide-react';
import type {
  CommentScheduleMode,
  LinkedInActionMode,
  LinkedInSettings,
  LinkedInSourceMode,
  LinkedInStoreState,
  RuntimeState
} from '../types';
import { getLocalDateKey } from '../utils/friendsMetrics';
import { BrowserPreviewCard } from './BrowserPreviewCard';

interface LinkedInPageProps {
  linkedin: LinkedInStoreState;
  runtime: RuntimeState;
  busyBrowser: boolean;
  onUpdateSettings: (patch: Partial<LinkedInSettings>, immediate?: boolean) => void;
  onOpenLogin: () => void;
  onStart: () => void;
  onStop: () => void;
  onClearHistory: (resetStats: boolean) => void;
  onUploadMedia: (files: FileList | File[]) => void;
  onDeleteMedia: (id: string) => void;
  onClearMedia: () => void;
  onPublish: (dryRun: boolean) => void;
  onLaunchBrowser: () => void;
}

const ACTION_MODES: { id: LinkedInActionMode; title: string; desc: string }[] = [
  {
    id: 'connect_only',
    title: 'إرسال Connect فقط (بدون رسالة)',
    desc: 'يرسل طلب تواصل مباشرة دون إرفاق ملاحظة أو رسالة'
  },
  {
    id: 'connect_with_note',
    title: 'إرسال Connect مع رسالة دعوة',
    desc: 'يضيف ملاحظة شخصية (حتى 300 حرف) مع طلب التواصل'
  },
  {
    id: 'connect_and_message',
    title: 'إضافة Connect + إرسال رسالة DM',
    desc: 'يرسل طلب تواصل ثم يفتح المحادثة ويرسل رسالة مباشرة'
  },
  {
    id: 'message_only',
    title: 'مراسلة DM فقط (بدون إضافة)',
    desc: 'يرسل رسالة مباشرة للحسابات المتاح مراسلتها فقط'
  }
];

const SOURCE_OPTIONS: { id: LinkedInSourceMode; title: string; desc: string }[] = [
  {
    id: 'mynetwork_grow',
    title: 'تنمية الشبكة (mynetwork/grow)',
    desc: 'إرسال طلبات Connect مباشرة من صفحة linkedin.com/mynetwork/grow/ بدون رسالة'
  },
  {
    id: 'feed_posts',
    title: 'المنشورات الرئيسية (Home Feed)',
    desc: 'استخراج أصحاب المنشورات والمعلقين والمعجبين من الصفحة الرئيسية'
  },
  {
    id: 'post_url',
    title: 'رابط منشور محدد (Post URL)',
    desc: 'ضع رابط منشور لينكدإن لاستهداف صاحبه والمعلقين والمعجبين عليه'
  },
  {
    id: 'profile_posts',
    title: 'حساب أو صفحة شركة (Profile / Company)',
    desc: 'زيارة صفحة شخص أو شركة ومسح منشوراتها لاستخراج المتفاعلين'
  },
  {
    id: 'people_search',
    title: 'رابط بحث أشخاص أو شبكة (People Search)',
    desc: 'ضع رابط نتائج بحث الأشخاص في لينكدإن لإضافة ومراسلة النتائج'
  }
];

const SCHEDULE_MODES: { id: CommentScheduleMode; label: string }[] = [
  { id: 'daily', label: 'يومياً في وقت محدد' },
  { id: 'once', label: 'مرة واحدة (تاريخ ووقت)' },
  { id: 'interval', label: 'تكرار كل عدة ساعات' }
];

export function LinkedInPage({
  linkedin,
  runtime,
  busyBrowser,
  onUpdateSettings,
  onOpenLogin,
  onStart,
  onStop,
  onClearHistory,
  onUploadMedia,
  onDeleteMedia,
  onClearMedia,
  onPublish,
  onLaunchBrowser
}: LinkedInPageProps) {
  const settings = linkedin.settings;
  const [subView, setSubView] = useState<'studio' | 'publish' | 'analytics'>('studio');
  const [newTpl, setNewTpl] = useState('');
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const mediaList = linkedin.media || [];

  const todayKey = getLocalDateKey();
  const dailyStats = linkedin.dailyStats || [];
  const todayRow = dailyStats.find((r) => r.date === todayKey);
  const connectsToday = todayRow?.connectsSent || 0;
  const messagesToday = todayRow?.messagesSent || 0;
  const totalConnects = dailyStats.reduce((a, r) => a + (r.connectsSent || 0), 0);
  const totalMessages = dailyStats.reduce((a, r) => a + (r.messagesSent || 0), 0);

  const effectiveStatus = runtime.linkedinStatus || 'idle';
  const isRunning = ['messaging', 'messaging_wait', 'messaging_break'].includes(effectiveStatus);
  const runState = runtime.linkedinRun || {
    target: settings.targetCountPerRun,
    connected: 0,
    sent: 0,
    skipped: 0,
    failed: 0,
    currentTarget: ''
  };
  const recentHistory = useMemo(() => (linkedin.history || []).slice(0, 50), [linkedin.history]);
  const visibleLogs = (runtime.logs || []).slice(0, 35);

  return (
    <div className="tab-page" dir="rtl">
      {/* Header & KPI Bar */}
      <section
        className="card"
        style={{
          background:
            'linear-gradient(135deg, rgba(10,102,194,0.12) 0%, rgba(15,23,42,0.03) 55%, rgba(14,165,233,0.10) 100%)',
          borderColor: 'rgba(10,102,194,0.28)'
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
                  background: 'rgba(10,102,194,0.16)',
                  color: '#0a66c2',
                  display: 'grid',
                  placeItems: 'center'
                }}
              >
                <Briefcase size={20} />
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <h1 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>استوديو أتمتة LinkedIn (Connects &amp; DM)</h1>
                  <span className={`status-badge ${isRunning ? 'is-running' : 'is-neutral'}`}>{effectiveStatus}</span>
                </div>
                <p style={{ margin: '2px 0 0', fontSize: 12, opacity: 0.78 }}>
                  إرسال طلبات Connect (وحدها أو برسالة) + مراسلة أصحاب المنشورات والمعلقين والمعجبين
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenLogin}>
                <LogIn size={14} /> <span>فتح LinkedIn في Chrome</span>
              </button>
              <button type="button" className={`btn btn-sm ${subView === 'studio' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setSubView('studio')}>
                <Sliders size={14} /> <span>الربط والمراسلة (Connect &amp; DM)</span>
              </button>
              <button type="button" className={`btn btn-sm ${subView === 'publish' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setSubView('publish')}>
                <Send size={14} /> <span>النشر (صورة/فيديو + أول تعليق)</span>
              </button>
              <button type="button" className={`btn btn-sm ${subView === 'analytics' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setSubView('analytics')}>
                <BarChart3 size={14} /> <span>التحليلات والسجل ({recentHistory.length})</span>
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 10 }}>
            <div className="stat-box">
              <div className="stat-label">Connects اليوم</div>
              <div className="stat-value">
                {connectsToday} <span className="field-hint">/ {settings.dailyLimit}</span>
              </div>
              <div className="field-hint">{messagesToday} رسالة اليوم</div>
            </div>
            <div className="stat-box">
              <div className="stat-label">الإجمالي التراكمي</div>
              <div className="stat-value">{totalConnects.toLocaleString()}</div>
              <div className="field-hint">{totalMessages.toLocaleString()} رسالة مرسلة</div>
            </div>
            <div className="stat-box">
              <div className="stat-label">التشغيل الحالي</div>
              <div className="stat-value">
                {runState.connected} Connect · {runState.sent} DM
              </div>
              <div className="field-hint">{runState.currentTarget || 'جاهز'}</div>
            </div>
            <div className="stat-box">
              <div className="stat-label">الجدولة</div>
              <div className="stat-value" style={{ fontSize: 15 }}>
                {settings.scheduleEnabled ? settings.scheduleTime : 'يدوي'}
              </div>
              <div className="field-hint">{settings.scheduleEnabled ? `${settings.scheduleMode || 'daily'}` : 'تشغيل عند الطلب'}</div>
            </div>
          </div>
        </div>
      </section>

      {subView === 'publish' ? (
        <div className="workspace">
          <div className="col-main">
            <section className="card">
              <div className="card-header">
                <span className="step-badge">1</span>
                <div>
                  <h2 className="card-title">نشر منشور جديد على LinkedIn (فيديو / صورة + وصف + أول تعليق)</h2>
                  <p className="card-desc">ارفع صورة أو فيديو، اكتب الوصف، وفعّل أول تعليق تلقائي بعد النشر.</p>
                </div>
              </div>
              <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div>
                  <input
                    ref={mediaInputRef}
                    type="file"
                    multiple
                    accept="image/*,video/*"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      if (e.target.files?.length) {
                        onUploadMedia(e.target.files);
                        e.target.value = '';
                      }
                    }}
                  />
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <button type="button" className="btn btn-secondary" onClick={() => mediaInputRef.current?.click()}>
                      <UploadCloud size={15} /> <span>رفع صورة أو فيديو ({mediaList.length})</span>
                    </button>
                    {mediaList.length > 0 && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={onClearMedia}>
                        <Trash2 size={14} /> <span>مسح الوسائط</span>
                      </button>
                    )}
                  </div>
                  {mediaList.length > 0 && (
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 10 }}>
                      {mediaList.map((m) => (
                        <div
                          key={m.id}
                          style={{
                            position: 'relative',
                            border: '1px solid var(--border-subtle)',
                            borderRadius: 10,
                            padding: 6,
                            background: 'var(--bg-surface-subtle)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8
                          }}
                        >
                          {m.mimeType?.startsWith('video') ? (
                            <FileVideo size={18} color="#0a66c2" />
                          ) : (
                            <img src={m.url} alt={m.originalName} style={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 6 }} />
                          )}
                          <span style={{ fontSize: 12, maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {m.originalName}
                          </span>
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onDeleteMedia(m.id)}>
                            <X size={13} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="field-group">
                  <label className="field-label">وصف المنشور (Caption)</label>
                  <textarea
                    className="textarea"
                    rows={5}
                    value={settings.postCaption || ''}
                    onChange={(e) => onUpdateSettings({ postCaption: e.target.value })}
                    placeholder="اكتب محتوى منشور LinkedIn هنا..."
                  />
                </div>

                <label className={`toggle-card ${settings.firstCommentEnabled ? 'is-active' : ''}`}>
                  <input
                    type="checkbox"
                    checked={Boolean(settings.firstCommentEnabled)}
                    onChange={(e) => onUpdateSettings({ firstCommentEnabled: e.target.checked }, true)}
                  />
                  <span style={{ fontSize: 13, fontWeight: 700 }}>
                    <MessageSquare size={14} style={{ display: 'inline', marginLeft: 6 }} />
                    إضافة أول تعليق تلقائي بعد النشر (مثلاً رابط الموقع أو هاشتاغات)
                  </span>
                </label>

                {settings.firstCommentEnabled && (
                  <div className="field-group">
                    <label className="field-label">نص أول تعليق</label>
                    <textarea
                      className="textarea"
                      rows={3}
                      value={settings.firstCommentText || ''}
                      onChange={(e) => onUpdateSettings({ firstCommentText: e.target.value })}
                      placeholder="للحجز أو التفاصيل تفضل بزيارة موقعنا: https://..."
                    />
                  </div>
                )}
              </div>
            </section>
          </div>

          <div className="col-side">
            <section className="card">
              <div className="card-header">
                <h2 className="card-title">نشر على LinkedIn</h2>
                <span className={`status-badge ${isRunning ? 'is-running' : 'is-neutral'}`}>{effectiveStatus}</span>
              </div>
              <div className="card-body">
                <div className="action-bar">
                  {!isRunning ? (
                    <>
                      <button type="button" className="btn btn-primary" onClick={() => onPublish(false)}>
                        <Send size={15} /> <span>نشر الآن</span>
                      </button>
                      <button type="button" className="btn btn-secondary" onClick={() => onPublish(true)}>
                        <Play size={14} /> <span>معاينة (Dry Run)</span>
                      </button>
                    </>
                  ) : (
                    <button type="button" className="btn btn-danger" onClick={onStop}>
                      <Square size={14} /> <span>إيقاف</span>
                    </button>
                  )}
                </div>
              </div>
            </section>

            <BrowserPreviewCard runtime={runtime} busyBrowser={busyBrowser} onLaunchBrowser={onLaunchBrowser} />
            <section className="card">
              <div className="card-header"><Activity size={14} /><h3 className="card-title">السجل المباشر</h3></div>
              <div className="card-body">
                <div className="log-list">
                  {visibleLogs.map((log) => (
                    <div key={log.id} className={`log-item is-${log.level}`}><span className="log-msg">{log.message}</span></div>
                  ))}
                </div>
              </div>
            </section>
          </div>
        </div>
      ) : subView === 'analytics' ? (
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">سجل طلبات التواصل والرسائل على LinkedIn</h2>
            <div style={{ display: 'flex', gap: 8 }}>
              <a className="btn btn-secondary btn-sm" href="/api/linkedin/csv" download>
                <Download size={14} /> <span>تصدير CSV</span>
              </a>
              <button type="button" className="btn btn-danger btn-sm" onClick={() => onClearHistory(false)} disabled={recentHistory.length === 0}>
                <Trash2 size={14} /> <span>مسح السجل</span>
              </button>
            </div>
          </div>
          <div className="card-body">
            {recentHistory.length === 0 ? (
              <div className="field-hint">لا توجد عمليات مسجلة على لينكدإن حتى الآن.</div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>الاسم</th>
                      <th>الدور / المصدر</th>
                      <th>الرسالة / الملاحظة</th>
                      <th>الإجراء</th>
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
                            {item.connected ? '+Connect ' : ''}
                            {item.messaged ? 'رسالة' : ''}
                          </span>
                        </td>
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
      ) : (
        <div className="workspace">
          <div className="col-main">
            {/* Card 1: Action Mode + Source */}
            <section className="card">
              <div className="card-header">
                <span className="step-badge">1</span>
                <div>
                  <h2 className="card-title">نمط الإضافة والمراسلة ومصدر الاستهداف</h2>
                  <p className="card-desc">اختر إرسال Connect وحدها أو مع ملاحظة/رسالة، ومكان استخراج الحسابات.</p>
                </div>
              </div>
              <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="mode-grid mode-grid-2">
                  {ACTION_MODES.map((m) => {
                    const active = settings.actionMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        className={`mode-card ${active ? 'is-selected' : ''}`}
                        onClick={() =>
                          onUpdateSettings(
                            m.id === 'connect_only' && settings.sourceMode === 'feed_posts'
                              ? { actionMode: m.id, sourceMode: 'mynetwork_grow' }
                              : { actionMode: m.id },
                            true
                          )
                        }
                      >
                        <div className="mode-card-title" style={{ justifyContent: 'space-between', width: '100%' }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                            {m.id === 'connect_only' && <UserPlus size={15} />}
                            {m.id === 'connect_with_note' && <Users size={15} />}
                            {m.id === 'connect_and_message' && <Zap size={15} />}
                            {m.id === 'message_only' && <MessageCircle size={15} />}
                            <span>{m.title}</span>
                          </span>
                          {active && <CheckCircle2 size={15} />}
                        </div>
                        <p className="mode-card-desc">{m.desc}</p>
                      </button>
                    );
                  })}
                </div>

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
                            {opt.id === 'profile_posts' && <Globe size={15} />}
                            {opt.id === 'people_search' && <Search size={15} />}
                            <span>{opt.title}</span>
                          </span>
                          {active && <CheckCircle2 size={15} />}
                        </div>
                        <p className="mode-card-desc">{opt.desc}</p>
                      </button>
                    );
                  })}
                </div>

                {settings.sourceMode !== 'people_search' && (
                  <div>
                    <div className="field-label" style={{ marginBottom: 8 }}>من نستهدف من المنشور؟</div>
                    <div className="mode-grid mode-grid-3">
                      <label className={`toggle-card ${settings.targetRoles?.author ? 'is-active' : ''}`} style={{ minWidth: 0, alignItems: 'center' }}>
                        <input
                          type="checkbox"
                          checked={settings.targetRoles?.author !== false}
                          onChange={(e) => onUpdateSettings({ targetRoles: { ...settings.targetRoles, author: e.target.checked } }, true)}
                        />
                        <span style={{ fontSize: 13, fontWeight: 700 }}>صاحب المنشور</span>
                      </label>
                      <label className={`toggle-card ${settings.targetRoles?.commenters ? 'is-active' : ''}`} style={{ minWidth: 0, alignItems: 'center' }}>
                        <input
                          type="checkbox"
                          checked={settings.targetRoles?.commenters !== false}
                          onChange={(e) => onUpdateSettings({ targetRoles: { ...settings.targetRoles, commenters: e.target.checked } }, true)}
                        />
                        <span style={{ fontSize: 13, fontWeight: 700 }}>المعلقون</span>
                      </label>
                      <label className={`toggle-card ${settings.targetRoles?.reactors ? 'is-active' : ''}`} style={{ minWidth: 0, alignItems: 'center' }}>
                        <input
                          type="checkbox"
                          checked={settings.targetRoles?.reactors !== false}
                          onChange={(e) => onUpdateSettings({ targetRoles: { ...settings.targetRoles, reactors: e.target.checked } }, true)}
                        />
                        <span style={{ fontSize: 13, fontWeight: 700 }}>المعجبون (التفاعلات)</span>
                      </label>
                    </div>
                  </div>
                )}

                {settings.sourceMode !== 'feed_posts' && settings.sourceMode !== 'mynetwork_grow' && (
                  <div className="field-group">
                    <label className="field-label">روابط LinkedIn (منشور / حساب / بحث في كل سطر)</label>
                    <textarea
                      className="textarea"
                      rows={3}
                      value={settings.customUrls}
                      onChange={(e) => onUpdateSettings({ customUrls: e.target.value })}
                      placeholder="https://www.linkedin.com/posts/..."
                    />
                  </div>
                )}
              </div>
            </section>

            {/* Card 2: Templates & Schedule */}
            <section className="card">
              <div className="card-header">
                <span className="step-badge">2</span>
                <div>
                  <h2 className="card-title">رسائل الدعوة والمراسلة والجدولة</h2>
                  <p className="card-desc">يدعم {'{name}'}, {'{firstName}'}, {'{source}'} و Spintax.</p>
                </div>
              </div>
              <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="template-list">
                  {settings.templates.map((tpl, i) => (
                    <div key={i} className="template-item">
                      <textarea
                        className="textarea"
                        rows={2}
                        value={tpl}
                        onChange={(e) => {
                          const next = [...settings.templates];
                          next[i] = e.target.value;
                          onUpdateSettings({ templates: next });
                        }}
                      />
                    </div>
                  ))}
                </div>
                <div className="template-add-row">
                  <input
                    type="text"
                    className="input"
                    value={newTpl}
                    onChange={(e) => setNewTpl(e.target.value)}
                    placeholder="أهلاً {firstName}، تشرفت بالتواصل معك..."
                  />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      if (!newTpl.trim()) return;
                      onUpdateSettings({ templates: [...settings.templates, newTpl.trim()] }, true);
                      setNewTpl('');
                    }}
                  >
                    <Plus size={14} /> <span>إضافة</span>
                  </button>
                </div>

                <label className={`toggle-card ${settings.scheduleEnabled ? 'is-active' : ''}`}>
                  <input
                    type="checkbox"
                    checked={settings.scheduleEnabled}
                    onChange={(e) => onUpdateSettings({ scheduleEnabled: e.target.checked }, true)}
                  />
                  <span style={{ fontSize: 13, fontWeight: 700 }}>
                    <CalendarClock size={14} style={{ display: 'inline', marginLeft: 5 }} /> تفعيل الجدولة التلقائية
                  </span>
                </label>

                <div className="friends-settings-grid">
                  <div className="field-group">
                    <label className="field-label">نمط الجدولة</label>
                    <select
                      className="input"
                      value={settings.scheduleMode || 'daily'}
                      onChange={(e) => onUpdateSettings({ scheduleMode: e.target.value as CommentScheduleMode }, true)}
                    >
                      {SCHEDULE_MODES.map((m) => (
                        <option key={m.id} value={m.id}>{m.label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field-group">
                    <label className="field-label">الوقت</label>
                    <input type="time" className="input" value={settings.scheduleTime} onChange={(e) => onUpdateSettings({ scheduleTime: e.target.value }, true)} />
                  </div>
                  <div className="field-group">
                    <label className="field-label">عدد الأيام (0 = مستمر)</label>
                    <input
                      type="number"
                      min={0}
                      max={365}
                      className="input"
                      value={settings.scheduleDurationDays || 0}
                      onChange={(e) => onUpdateSettings({ scheduleDurationDays: Number(e.target.value) || 0 }, true)}
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">عدد الأشخاص / تشغيل</label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      className="input"
                      value={settings.targetCountPerRun}
                      onChange={(e) => onUpdateSettings({ targetCountPerRun: Number(e.target.value) || 15 })}
                    />
                  </div>
                </div>
              </div>
            </section>
          </div>

          <div className="col-side">
            <section className="card">
              <div className="card-header">
                <h2 className="card-title">محرك LinkedIn</h2>
                <span className={`status-badge ${isRunning ? 'is-running' : 'is-neutral'}`}>{effectiveStatus}</span>
              </div>
              <div className="card-body">
                <div className="action-bar">
                  {!isRunning ? (
                    <button type="button" className="btn btn-primary" onClick={onStart}>
                      <Play size={15} /> <span>بدء أتمتة LinkedIn</span>
                    </button>
                  ) : (
                    <button type="button" className="btn btn-danger" onClick={onStop}>
                      <Square size={14} /> <span>إيقاف</span>
                    </button>
                  )}
                </div>
                <div className="field-hint" style={{ marginTop: 8 }}>
                  Connects: {runState.connected} · رسائل: {runState.sent} / {runState.target}
                </div>
                {(runtime.linkedinCountdownSeconds ?? 0) > 0 && (
                  <div className="banner banner-info" style={{ marginTop: 8 }}>
                    <Clock size={14} /> <span>الانتظار التالي: {runtime.linkedinCountdownSeconds}ث</span>
                  </div>
                )}
              </div>
            </section>

            <BrowserPreviewCard runtime={runtime} busyBrowser={busyBrowser} onLaunchBrowser={onLaunchBrowser} />

            <section className="card">
              <div className="card-header"><Activity size={14} /><h3 className="card-title">السجل المباشر</h3></div>
              <div className="card-body">
                <div className="log-list">
                  {visibleLogs.map((log) => (
                    <div key={log.id} className={`log-item is-${log.level}`}><span className="log-msg">{log.message}</span></div>
                  ))}
                </div>
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
