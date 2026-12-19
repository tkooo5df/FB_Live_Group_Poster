import { useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  Clock,
  ExternalLink,
  Film,
  GitBranch,
  Globe,
  Hash,
  Heart,
  Link2,
  MessageCircle,
  MessageSquare,
  Play,
  Plus,
  ScrollText,
  Send,
  Sparkles,
  Square,
  Trash2,
  UserPlus,
  Users,
  Workflow
} from 'lucide-react';
import type {
  CommentScheduleMode,
  CommentWorkflowNodeState,
  IgCommentAutomationSettings,
  IgCommentSourceMode,
  IgCommentsStoreState,
  IgOutreachActionMode,
  IgOutreachSettings,
  IgOutreachSourceMode,
  IgOutreachStoreState,
  RuntimeState
} from '../types';
import { BrowserPreviewCard } from './BrowserPreviewCard';

interface InstagramAutomationPanelProps {
  mode: 'comments' | 'outreach';
  igComments: IgCommentsStoreState;
  igOutreach: IgOutreachStoreState;
  runtime: RuntimeState;
  busyBrowser: boolean;
  onUpdateIgComments: (patch: Partial<IgCommentAutomationSettings>, immediate?: boolean) => void;
  onStartIgComments: () => void;
  onStopIgComments: () => void;
  onClearIgCommentsHistory: (resetStats: boolean) => void;
  onUpdateIgOutreach: (patch: Partial<IgOutreachSettings>, immediate?: boolean) => void;
  onStartIgOutreach: () => void;
  onStopIgOutreach: () => void;
  onClearIgOutreachHistory: (resetStats: boolean) => void;
  onLaunchBrowser: () => void;
}

const IG_COMMENT_SOURCES: { id: IgCommentSourceMode; title: string; desc: string }[] = [
  { id: 'feed', title: 'الرئيسية (Home Feed)', desc: 'التعليق على منشورات الصفحة الرئيسية في إنستغرام' },
  { id: 'reels', title: 'الريلز (Reels)', desc: 'تصفح الريلز والتفاعل والتعليق عليها تلقائياً' },
  { id: 'explore', title: 'الأكسبلور والهاشتاغات', desc: 'استهداف منشورات الهاشتاغات مثل #algeria #travel' },
  { id: 'profiles', title: 'حسابات معينة (Profiles)', desc: 'زيارة حسابات إنستغرام محددة والتعليق على منشوراتها' },
  { id: 'post_urls', title: 'روابط منشورات محددة', desc: 'فتح روابط /p/ أو /reel/ محددة والتعليق عليها مباشرة' }
];

const IG_OUTREACH_ACTIONS: { id: IgOutreachActionMode; title: string; desc: string }[] = [
  { id: 'follow_and_dm', title: 'متابعة + رسالة DM', desc: 'يتابع الحساب أولاً ثم يرسل له رسالة خاصة مخصصة' },
  { id: 'dm_only', title: 'رسالة DM فقط', desc: 'يرسل رسالة خاصة مباشرة دون متابعة الحساب' },
  { id: 'follow_only', title: 'متابعة فقط', desc: 'يتابع الحسابات المستهدفة دون إرسال رسائل' }
];

const IG_OUTREACH_SOURCES: { id: IgOutreachSourceMode; title: string; desc: string }[] = [
  { id: 'feed_posts', title: 'منشورات الرئيسية', desc: 'استخراج أصحاب المنشورات والمعلقين والمعجبين من الرئيسية' },
  { id: 'post_url', title: 'رابط منشور محدد', desc: 'استهداف صاحب المنشور والمعلقين والمعجبين على رابط معين' },
  { id: 'profile_posts', title: 'حساب إنستغرام (كل منشوراته)', desc: 'يمسح منشورات الحساب لاستخراج المتفاعلين ومراسلتهم' },
  { id: 'profile_followers', title: 'متابعو حساب (Followers)', desc: 'يفتح قائمة المتابعين للحساب المحدد ويتابعهم ويراسلهم' }
];

const SCHEDULE_MODES: { id: CommentScheduleMode; label: string }[] = [
  { id: 'daily', label: 'يومياً في وقت محدد' },
  { id: 'once', label: 'مرة واحدة (تاريخ ووقت)' },
  { id: 'interval', label: 'تكرار كل عدة ساعات' }
];

const DEFAULT_IG_NODES: CommentWorkflowNodeState[] = [
  { id: 'ig-trigger', type: 'trigger', title: '1. المشغّل والجدولة', enabled: true, x: 24, y: 110 },
  { id: 'ig-source', type: 'source', title: '2. المصدر / الهاشتاغ', enabled: true, x: 255, y: 110 },
  { id: 'ig-filter', type: 'filter', title: '3. الفلترة ومنع التكرار', enabled: true, x: 486, y: 110 },
  { id: 'ig-action', type: 'action', title: '4. الإعجاب والتعليق', enabled: true, x: 717, y: 110 },
  { id: 'ig-analytics', type: 'analytics', title: '5. الحد اليومي والسجل', enabled: true, x: 948, y: 110 }
];

export function InstagramAutomationPanel({
  mode,
  igComments,
  igOutreach,
  runtime,
  busyBrowser,
  onUpdateIgComments,
  onStartIgComments,
  onStopIgComments,
  onClearIgCommentsHistory,
  onUpdateIgOutreach,
  onStartIgOutreach,
  onStopIgOutreach,
  onClearIgOutreachHistory,
  onLaunchBrowser
}: InstagramAutomationPanelProps) {
  const [subTab, setSubTab] = useState<'studio' | 'workflow' | 'analytics'>('studio');
  const [selectedNodeId, setSelectedNodeId] = useState('ig-trigger');
  const [newTpl, setNewTpl] = useState('');

  const cSet = igComments.settings;
  const oSet = igOutreach.settings;
  const isCommentsRunning = ['commenting', 'comments_wait', 'comments_break'].includes(runtime.igCommentsStatus || '');
  const isOutreachRunning = ['messaging', 'messaging_wait', 'messaging_break'].includes(runtime.igOutreachStatus || '');
  const visibleLogs = (runtime.logs || []).slice(0, 35);

  const workflowNodes = useMemo(() => {
    if (cSet.workflow?.nodes && cSet.workflow.nodes.length === 5) return cSet.workflow.nodes;
    return DEFAULT_IG_NODES;
  }, [cSet.workflow]);

  if (mode === 'comments') {
    const cHistory = (igComments.history || []).slice(0, 40);
    const totalSent = (igComments.dailyStats || []).reduce((a, r) => a + (r.commentsSent || 0), 0);
    const totalLikes = (igComments.dailyStats || []).reduce((a, r) => a + (r.likesGiven || 0), 0);
    const run = runtime.igCommentsRun || { target: cSet.targetCountPerRun, sent: 0, liked: 0, skipped: 0, failed: 0, currentTarget: '' };
    const selectedNode = workflowNodes.find((n) => n.id === selectedNodeId) || workflowNodes[0];

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }} dir="rtl">
        {/* Top Bar & Sub-tabs */}
        <section className="card">
          <div className="card-body" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div>
              <h2 className="card-title" style={{ margin: 0 }}>أتمتة تعليقات إنستغرام + مصمم n8n</h2>
              <p className="card-desc" style={{ margin: '2px 0 0' }}>
                التعليق التلقائي على الرئيسية، الريلز، الهاشتاغات، الحسابات، والمنشورات المحددة · الإجمالي: {totalSent} تعليق · {totalLikes} إعجاب
              </p>
            </div>
            <div style={{ display: 'inline-flex', gap: 6 }}>
              <button type="button" className={`btn btn-sm ${subTab === 'studio' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setSubTab('studio')}>
                <MessageSquare size={14} /> <span>الإعدادات</span>
              </button>
              <button type="button" className={`btn btn-sm ${subTab === 'workflow' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setSubTab('workflow')}>
                <Workflow size={14} /> <span>مصمم n8n</span>
              </button>
              <button type="button" className={`btn btn-sm ${subTab === 'analytics' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setSubTab('analytics')}>
                <BarChart3 size={14} /> <span>التحليلات ({cHistory.length})</span>
              </button>
            </div>
          </div>
        </section>

        {subTab === 'workflow' && (
          <section className="card">
            <div className="card-header">
              <div className="card-title-group">
                <span className="step-badge"><GitBranch size={14} /></span>
                <h3 className="card-title">مصمم مسار تعليقات إنستغرام (n8n)</h3>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    onUpdateIgComments({ sourceMode: 'reels', scheduleEnabled: true, scheduleMode: 'daily', scheduleDurationDays: 7, likeBeforeComment: true }, true)
                  }
                >
                  <Sparkles size={14} /> <span>قالب الريلز اليومي (7 أيام)</span>
                </button>
                <button type="button" className="btn btn-primary btn-sm" disabled={isCommentsRunning} onClick={onStartIgComments}>
                  <Play size={14} /> <span>تشغيل المسار</span>
                </button>
              </div>
            </div>
            <div className="card-body">
              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.7fr) minmax(280px, 1fr)', gap: 14 }}>
                <div
                  dir="ltr"
                  style={{
                    position: 'relative',
                    minHeight: 300,
                    overflowX: 'auto',
                    borderRadius: 14,
                    backgroundColor: '#0b1120',
                    backgroundImage: 'radial-gradient(rgba(148,163,184,0.22) 1px, transparent 1px)',
                    backgroundSize: '18px 18px',
                    padding: 16
                  }}
                >
                  <div style={{ position: 'relative', width: 1160, height: 260 }}>
                    <svg width={1160} height={260} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
                      {workflowNodes.slice(0, -1).map((node, i) => {
                        const next = workflowNodes[i + 1];
                        const x1 = node.x + 190;
                        const y1 = node.y + 42;
                        const x2 = next.x;
                        const y2 = next.y + 42;
                        return (
                          <path
                            key={`${node.id}-${next.id}`}
                            d={`M ${x1} ${y1} C ${x1 + 35} ${y1}, ${x2 - 35} ${y2}, ${x2} ${y2}`}
                            fill="none"
                            stroke={isCommentsRunning ? '#10b981' : '#e1306c'}
                            strokeWidth={2.5}
                          />
                        );
                      })}
                    </svg>
                    {workflowNodes.map((node) => {
                      const sel = selectedNode.id === node.id;
                      return (
                        <div
                          key={node.id}
                          dir="rtl"
                          onClick={() => setSelectedNodeId(node.id)}
                          style={{
                            position: 'absolute',
                            left: node.x,
                            top: node.y,
                            width: 190,
                            borderRadius: 12,
                            background: sel ? '#3b0764' : '#111827',
                            border: `2px solid ${sel ? '#f472b6' : '#e1306c'}`,
                            color: '#f8fafc',
                            padding: '10px 12px',
                            cursor: 'pointer'
                          }}
                        >
                          <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>{node.title}</div>
                          <div style={{ fontSize: 11, color: '#cbd5e1' }}>
                            {node.type === 'trigger' && (cSet.scheduleEnabled ? `${cSet.scheduleMode || 'daily'} · ${cSet.scheduleTime}` : 'يدوي')}
                            {node.type === 'source' && cSet.sourceMode}
                            {node.type === 'filter' && (cSet.skipCommentedBefore ? 'منع التكرار' : 'مفتوح')}
                            {node.type === 'action' && `${cSet.templates.length} قوالب`}
                            {node.type === 'analytics' && `الحد ${cSet.dailyLimit}/يوم`}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="card" style={{ margin: 0 }}>
                  <div className="card-header"><h4 className="card-title" style={{ fontSize: 14 }}>{selectedNode.title}</h4></div>
                  <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div className="field-group">
                      <label className="field-label">المصدر</label>
                      <select className="input" value={cSet.sourceMode} onChange={(e) => onUpdateIgComments({ sourceMode: e.target.value as IgCommentSourceMode }, true)}>
                        {IG_COMMENT_SOURCES.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
                      </select>
                    </div>
                    <div className="field-group">
                      <label className="field-label">عدد الأيام (0 = مستمر)</label>
                      <input type="number" min={0} max={365} className="input" value={cSet.scheduleDurationDays || 0} onChange={(e) => onUpdateIgComments({ scheduleDurationDays: Number(e.target.value) || 0 }, true)} />
                    </div>
                    <div className="field-group">
                      <label className="field-label">الحد اليومي</label>
                      <input type="number" min={1} max={200} className="input" value={cSet.dailyLimit} onChange={(e) => onUpdateIgComments({ dailyLimit: Number(e.target.value) || 30 })} />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {subTab === 'analytics' && (
          <section className="card">
            <div className="card-header">
              <h3 className="card-title">سجل تعليقات إنستغرام</h3>
              <button type="button" className="btn btn-danger btn-sm" onClick={() => onClearIgCommentsHistory(false)} disabled={cHistory.length === 0}>
                <Trash2 size={14} /> <span>مسح السجل</span>
              </button>
            </div>
            <div className="card-body">
              {cHistory.length === 0 ? (
                <div className="field-hint">لا توجد تعليقات مسجلة على إنستغرام بعد.</div>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead><tr><th>المنشور</th><th>التعليق</th><th>الحالة</th><th>الرابط</th></tr></thead>
                    <tbody>
                      {cHistory.map((h) => (
                        <tr key={h.id}>
                          <td>{h.targetLabel}</td>
                          <td>{h.commentText}</td>
                          <td><span className="status-badge is-running">{h.status}{h.liked ? ' + ♥' : ''}</span></td>
                          <td><a href={h.postUrl} target="_blank" rel="noreferrer"><ExternalLink size={13} /></a></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        )}

        {subTab === 'studio' && (
          <div className="workspace">
            <div className="col-main">
              <section className="card">
                <div className="card-header"><span className="step-badge">1</span><h3 className="card-title">مصدر التعليقات على إنستغرام</h3></div>
                <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div className="mode-grid mode-grid-2">
                    {IG_COMMENT_SOURCES.map((opt) => {
                      const active = cSet.sourceMode === opt.id;
                      return (
                        <button key={opt.id} type="button" className={`mode-card ${active ? 'is-selected' : ''}`} onClick={() => onUpdateIgComments({ sourceMode: opt.id }, true)}>
                          <div className="mode-card-title" style={{ justifyContent: 'space-between', width: '100%' }}>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                              {opt.id === 'feed' && <ScrollText size={15} />}
                              {opt.id === 'reels' && <Film size={15} />}
                              {opt.id === 'explore' && <Hash size={15} />}
                              {opt.id === 'profiles' && <Globe size={15} />}
                              {opt.id === 'post_urls' && <Link2 size={15} />}
                              <span>{opt.title}</span>
                            </span>
                            {active && <CheckCircle2 size={15} />}
                          </div>
                          <p className="mode-card-desc">{opt.desc}</p>
                        </button>
                      );
                    })}
                  </div>
                  {cSet.sourceMode === 'explore' && (
                    <div className="field-group">
                      <label className="field-label">الهاشتاغات المستهدفة</label>
                      <input type="text" className="input" value={cSet.hashtags} onChange={(e) => onUpdateIgComments({ hashtags: e.target.value })} placeholder="algeria, travel, tourism" />
                    </div>
                  )}
                  {(cSet.sourceMode === 'profiles' || cSet.sourceMode === 'post_urls') && (
                    <div className="field-group">
                      <label className="field-label">الروابط (رابط إنستغرام في كل سطر)</label>
                      <textarea className="textarea" rows={3} value={cSet.customUrls} onChange={(e) => onUpdateIgComments({ customUrls: e.target.value })} placeholder="https://www.instagram.com/..." />
                    </div>
                  )}
                </div>
              </section>

              <section className="card">
                <div className="card-header"><span className="step-badge">2</span><h3 className="card-title">قوالب التعليقات والجدولة</h3></div>
                <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div className="template-list">
                    {cSet.templates.map((tpl, i) => (
                      <div key={i} className="template-item">
                        <textarea className="textarea" rows={2} value={tpl} onChange={(e) => { const next = [...cSet.templates]; next[i] = e.target.value; onUpdateIgComments({ templates: next }); }} />
                      </div>
                    ))}
                  </div>
                  <div className="template-add-row">
                    <input type="text" className="input" value={newTpl} onChange={(e) => setNewTpl(e.target.value)} placeholder="إضافة قالب تعليق..." />
                    <button type="button" className="btn btn-secondary" onClick={() => { if (!newTpl.trim()) return; onUpdateIgComments({ templates: [...cSet.templates, newTpl.trim()] }, true); setNewTpl(''); }}>
                      <Plus size={14} /> <span>إضافة</span>
                    </button>
                  </div>

                  <label className={`toggle-card ${cSet.scheduleEnabled ? 'is-active' : ''}`}>
                    <input type="checkbox" checked={cSet.scheduleEnabled} onChange={(e) => onUpdateIgComments({ scheduleEnabled: e.target.checked }, true)} />
                    <span style={{ fontSize: 13, fontWeight: 700 }}><CalendarClock size={14} style={{ display: 'inline', marginLeft: 5 }} /> تفعيل الجدولة التلقائية</span>
                  </label>
                  <div className="friends-settings-grid">
                    <div className="field-group">
                      <label className="field-label">نمط الجدولة</label>
                      <select className="input" value={cSet.scheduleMode || 'daily'} onChange={(e) => onUpdateIgComments({ scheduleMode: e.target.value as CommentScheduleMode }, true)}>
                        {SCHEDULE_MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                      </select>
                    </div>
                    <div className="field-group">
                      <label className="field-label">الوقت</label>
                      <input type="time" className="input" value={cSet.scheduleTime} onChange={(e) => onUpdateIgComments({ scheduleTime: e.target.value }, true)} />
                    </div>
                    <div className="field-group">
                      <label className="field-label">عدد الأيام (0 = مستمر)</label>
                      <input type="number" min={0} max={365} className="input" value={cSet.scheduleDurationDays || 0} onChange={(e) => onUpdateIgComments({ scheduleDurationDays: Number(e.target.value) || 0 }, true)} />
                    </div>
                    <div className="field-group">
                      <label className="field-label">الهدف لكل تشغيل</label>
                      <input type="number" min={1} max={100} className="input" value={cSet.targetCountPerRun} onChange={(e) => onUpdateIgComments({ targetCountPerRun: Number(e.target.value) || 12 })} />
                    </div>
                  </div>
                  <label className={`toggle-card ${cSet.likeBeforeComment ? 'is-active' : ''}`}>
                    <input type="checkbox" checked={cSet.likeBeforeComment} onChange={(e) => onUpdateIgComments({ likeBeforeComment: e.target.checked }, true)} />
                    <span style={{ fontSize: 13, fontWeight: 700 }}><Heart size={13} style={{ display: 'inline', marginLeft: 5 }} /> إعجاب تلقائي قبل التعليق</span>
                  </label>
                </div>
              </section>
            </div>

            <div className="col-side">
              <section className="card">
                <div className="card-header">
                  <h3 className="card-title">محرك تعليقات إنستغرام</h3>
                  <span className={`status-badge ${isCommentsRunning ? 'is-running' : 'is-neutral'}`}>{runtime.igCommentsStatus || 'idle'}</span>
                </div>
                <div className="card-body">
                  <div className="action-bar">
                    {!isCommentsRunning ? (
                      <button type="button" className="btn btn-primary" onClick={onStartIgComments}><Play size={15} /> <span>بدء التعليقات</span></button>
                    ) : (
                      <button type="button" className="btn btn-danger" onClick={onStopIgComments}><Square size={14} /> <span>إيقاف</span></button>
                    )}
                  </div>
                  <div className="field-hint" style={{ marginTop: 8 }}>
                    التقدم: {run.sent} / {run.target} · {run.currentTarget || 'جاهز'}
                  </div>
                  {(runtime.igCommentsCountdownSeconds ?? 0) > 0 && (
                    <div className="banner banner-info" style={{ marginTop: 8 }}><Clock size={14} /> <span>الانتظار: {runtime.igCommentsCountdownSeconds}ث</span></div>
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

  // OUTREACH MODE (Follow + DM)
  const oHistory = (igOutreach.history || []).slice(0, 40);
  const totalDms = (igOutreach.dailyStats || []).reduce((a, r) => a + (r.dmsSent || 0), 0);
  const totalFollows = (igOutreach.dailyStats || []).reduce((a, r) => a + (r.followed || 0), 0);
  const oRun = runtime.igOutreachRun || { target: oSet.targetCountPerRun, sent: 0, followed: 0, skipped: 0, failed: 0, currentTarget: '' };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }} dir="rtl">
      <section className="card">
        <div className="card-body" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <h2 className="card-title" style={{ margin: 0 }}>قسم المراسلة والمتابعة الذكي لإنستغرام (DM & Follow)</h2>
            <p className="card-desc" style={{ margin: '2px 0 0' }}>
              استهدف أصحاب المنشورات، المعلقين، المعجبين، أو متابعي أي حساب · الإجمالي: {totalDms} رسالة DM · {totalFollows} متابعة
            </p>
          </div>
          <div style={{ display: 'inline-flex', gap: 6 }}>
            <button type="button" className={`btn btn-sm ${subTab === 'studio' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setSubTab('studio')}>
              <Send size={14} /> <span>الإعدادات والتشغيل</span>
            </button>
            <button type="button" className={`btn btn-sm ${subTab === 'analytics' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setSubTab('analytics')}>
              <BarChart3 size={14} /> <span>التحليلات والسجل ({oHistory.length})</span>
            </button>
          </div>
        </div>
      </section>

      {subTab === 'analytics' ? (
        <section className="card">
          <div className="card-header">
            <h3 className="card-title">سجل المراسلات والمتابعات على إنستغرام</h3>
            <button type="button" className="btn btn-danger btn-sm" onClick={() => onClearIgOutreachHistory(false)} disabled={oHistory.length === 0}>
              <Trash2 size={14} /> <span>مسح السجل</span>
            </button>
          </div>
          <div className="card-body">
            {oHistory.length === 0 ? (
              <div className="field-hint">لا توجد مراسلات مسجلة بعد.</div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th>الحساب</th><th>الدور</th><th>الرسالة</th><th>الإجراء</th><th>الرابط</th></tr></thead>
                  <tbody>
                    {oHistory.map((h) => (
                      <tr key={h.id}>
                        <td><strong>@{h.username}</strong></td>
                        <td>{h.role}</td>
                        <td>{h.messageText}</td>
                        <td><span className="status-badge is-running">{h.followed ? '+متابعة ' : ''}{h.messaged ? 'DM' : ''}</span></td>
                        <td><a href={h.profileUrl} target="_blank" rel="noreferrer"><ExternalLink size={13} /></a></td>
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
            <section className="card">
              <div className="card-header"><span className="step-badge">1</span><h3 className="card-title">نمط الإجراء ومصدر الاستهداف</h3></div>
              <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="mode-grid mode-grid-3">
                  {IG_OUTREACH_ACTIONS.map((m) => {
                    const active = oSet.actionMode === m.id;
                    return (
                      <button key={m.id} type="button" className={`mode-card ${active ? 'is-selected' : ''}`} onClick={() => onUpdateIgOutreach({ actionMode: m.id }, true)}>
                        <div className="mode-card-title" style={{ justifyContent: 'space-between', width: '100%' }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                            {m.id === 'follow_and_dm' && <UserPlus size={15} />}
                            {m.id === 'dm_only' && <MessageCircle size={15} />}
                            {m.id === 'follow_only' && <Users size={15} />}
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
                  {IG_OUTREACH_SOURCES.map((opt) => {
                    const active = oSet.sourceMode === opt.id;
                    return (
                      <button key={opt.id} type="button" className={`mode-card ${active ? 'is-selected' : ''}`} onClick={() => onUpdateIgOutreach({ sourceMode: opt.id }, true)}>
                        <div className="mode-card-title" style={{ justifyContent: 'space-between', width: '100%' }}>
                          <span>{opt.title}</span>
                          {active && <CheckCircle2 size={15} />}
                        </div>
                        <p className="mode-card-desc">{opt.desc}</p>
                      </button>
                    );
                  })}
                </div>

                {oSet.sourceMode !== 'profile_followers' && (
                  <div className="mode-grid mode-grid-3">
                    <label className={`toggle-card ${oSet.targetRoles?.author ? 'is-active' : ''}`} style={{ minWidth: 0, alignItems: 'center' }}>
                      <input type="checkbox" checked={oSet.targetRoles?.author !== false} onChange={(e) => onUpdateIgOutreach({ targetRoles: { ...oSet.targetRoles, author: e.target.checked } }, true)} />
                      <span style={{ fontSize: 13, fontWeight: 700 }}>صاحب المنشور</span>
                    </label>
                    <label className={`toggle-card ${oSet.targetRoles?.commenters ? 'is-active' : ''}`} style={{ minWidth: 0, alignItems: 'center' }}>
                      <input type="checkbox" checked={oSet.targetRoles?.commenters !== false} onChange={(e) => onUpdateIgOutreach({ targetRoles: { ...oSet.targetRoles, commenters: e.target.checked } }, true)} />
                      <span style={{ fontSize: 13, fontWeight: 700 }}>المعلقون</span>
                    </label>
                    <label className={`toggle-card ${oSet.targetRoles?.reactors ? 'is-active' : ''}`} style={{ minWidth: 0, alignItems: 'center' }}>
                      <input type="checkbox" checked={oSet.targetRoles?.reactors !== false} onChange={(e) => onUpdateIgOutreach({ targetRoles: { ...oSet.targetRoles, reactors: e.target.checked } }, true)} />
                      <span style={{ fontSize: 13, fontWeight: 700 }}>المعجبون</span>
                    </label>
                  </div>
                )}

                {oSet.sourceMode !== 'feed_posts' && (
                  <div className="field-group">
                    <label className="field-label">روابط إنستغرام (منشور أو حساب في كل سطر)</label>
                    <textarea className="textarea" rows={3} value={oSet.customUrls} onChange={(e) => onUpdateIgOutreach({ customUrls: e.target.value })} placeholder="https://www.instagram.com/..." />
                  </div>
                )}
              </div>
            </section>

            <section className="card">
              <div className="card-header"><span className="step-badge">2</span><h3 className="card-title">قوالب رسائل DM والجدولة</h3></div>
              <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="template-list">
                  {oSet.templates.map((tpl, i) => (
                    <div key={i} className="template-item">
                      <textarea className="textarea" rows={2} value={tpl} onChange={(e) => { const next = [...oSet.templates]; next[i] = e.target.value; onUpdateIgOutreach({ templates: next }); }} />
                    </div>
                  ))}
                </div>
                <div className="template-add-row">
                  <input type="text" className="input" value={newTpl} onChange={(e) => setNewTpl(e.target.value)} placeholder="أهلاً @{username}، تشرفت بالتواصل..." />
                  <button type="button" className="btn btn-secondary" onClick={() => { if (!newTpl.trim()) return; onUpdateIgOutreach({ templates: [...oSet.templates, newTpl.trim()] }, true); setNewTpl(''); }}>
                    <Plus size={14} /> <span>إضافة</span>
                  </button>
                </div>
                <div className="friends-settings-grid">
                  <div className="field-group">
                    <label className="field-label">عدد الحسابات / تشغيل</label>
                    <input type="number" min={1} max={100} className="input" value={oSet.targetCountPerRun} onChange={(e) => onUpdateIgOutreach({ targetCountPerRun: Number(e.target.value) || 12 })} />
                  </div>
                  <div className="field-group">
                    <label className="field-label">الحد اليومي</label>
                    <input type="number" min={1} max={200} className="input" value={oSet.dailyLimit} onChange={(e) => onUpdateIgOutreach({ dailyLimit: Number(e.target.value) || 25 })} />
                  </div>
                </div>
              </div>
            </section>
          </div>

          <div className="col-side">
            <section className="card">
              <div className="card-header">
                <h3 className="card-title">محرك مراسلة إنستغرام</h3>
                <span className={`status-badge ${isOutreachRunning ? 'is-running' : 'is-neutral'}`}>{runtime.igOutreachStatus || 'idle'}</span>
              </div>
              <div className="card-body">
                <div className="action-bar">
                  {!isOutreachRunning ? (
                    <button type="button" className="btn btn-primary" onClick={onStartIgOutreach}><Play size={15} /> <span>بدء المراسلة والمتابعة</span></button>
                  ) : (
                    <button type="button" className="btn btn-danger" onClick={onStopIgOutreach}><Square size={14} /> <span>إيقاف</span></button>
                  )}
                </div>
                <div className="field-hint" style={{ marginTop: 8 }}>
                  DM: {oRun.sent} · متابعات: {oRun.followed} / {oRun.target} · {oRun.currentTarget || 'جاهز'}
                </div>
                {(runtime.igOutreachCountdownSeconds ?? 0) > 0 && (
                  <div className="banner banner-info" style={{ marginTop: 8 }}><Clock size={14} /> <span>الانتظار: {runtime.igOutreachCountdownSeconds}ث</span></div>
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
