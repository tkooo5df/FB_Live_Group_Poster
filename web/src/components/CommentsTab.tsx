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
  Filter,
  GitBranch,
  Globe,
  Heart,
  Link2,
  MessageSquare,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ScrollText,
  Settings2,
  ShieldAlert,
  Shuffle,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  TrendingUp,
  UserCheck,
  Users,
  Workflow,
  Zap
} from 'lucide-react';
import type {
  CommentAutomationSettings,
  CommentScheduleMode,
  CommentSourceMode,
  CommentWorkflowNodeState,
  CommentsStoreState,
  EnginePhase,
  GroupTarget,
  RuntimeState
} from '../types';
import { summarizeCommentsAnalytics } from '../utils/commentsMetrics';
import { BrowserPreviewCard } from './BrowserPreviewCard';

interface CommentsTabProps {
  comments: CommentsStoreState;
  groups: GroupTarget[];
  runtime: RuntimeState;
  busyBrowser: boolean;
  onUpdateSettings: (patch: Partial<CommentAutomationSettings>, immediate?: boolean) => void;
  onStartComments: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onClearHistory: (resetStats: boolean) => void;
  onLaunchBrowser: () => void;
}

type CommentsSubView = 'studio' | 'workflow' | 'analytics';

const COMMENT_STEPS: { key: string; label: string }[] = [
  { key: 'comments_navigate', label: 'فتح الهدف' },
  { key: 'comments_write', label: 'إعجاب وتعليق' },
  { key: 'comments_wait', label: 'تأخير بشري' },
  { key: 'comments_break', label: 'استراحة' }
];

const HOUR_OPTIONS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTE_STEP_OPTIONS = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'));

const SOURCE_OPTIONS: {
  id: CommentSourceMode;
  title: string;
  shortTitle: string;
  desc: string;
  accent: string;
}[] = [
  {
    id: 'groups',
    title: 'مجموعات فيسبوك (Groups)',
    shortTitle: 'المجموعات',
    desc: 'التعليق على أحدث المنشورات داخل المجموعات المحددة أو روابط مجموعات مخصصة',
    accent: '#3b82f6'
  },
  {
    id: 'post_urls',
    title: 'منشور محدد (Post / Reel)',
    shortTitle: 'منشور محدد',
    desc: 'فتح روابط منشورات أو ريلز أو فيديوهات محددة والتعليق عليها مباشرة',
    accent: '#8b5cf6'
  },
  {
    id: 'pages',
    title: 'صفحات فيسبوك (Pages)',
    shortTitle: 'الصفحات',
    desc: 'زيارة صفحات فيسبوك العامة أو التجارية والتعليق على آخر منشوراتها',
    accent: '#06b6d4'
  },
  {
    id: 'feed',
    title: 'المنشورات الرئيسية (Home Feed)',
    shortTitle: 'الرئيسية',
    desc: 'التمرير الطبيعي في الصفحة الرئيسية لفيسبوك والتعليق مع تخطي الإعلانات',
    accent: '#10b981'
  },
  {
    id: 'friends',
    title: 'الأصدقاء والملفات (Friends)',
    shortTitle: 'الأصدقاء',
    desc: 'التفاعل والتعليق على منشورات الأصدقاء أو روابط ملفات شخصية محددة',
    accent: '#f59e0b'
  }
];

const SCHEDULE_MODES: { id: CommentScheduleMode; label: string; desc: string }[] = [
  { id: 'daily', label: 'يومياً في وقت محدد', desc: 'يعمل كل يوم عند الساعة المختارة' },
  { id: 'once', label: 'مرة واحدة (تاريخ ووقت)', desc: 'يعمل في تاريخ ووقت محدد ثم يتوقف' },
  { id: 'interval', label: 'تكرار كل عدة ساعات', desc: 'يعمل تلقائياً كل N ساعة' }
];

const DEFAULT_WORKFLOW_NODES: CommentWorkflowNodeState[] = [
  { id: 'node-trigger', type: 'trigger', title: '1. المشغّل والجدولة', enabled: true, x: 24, y: 110 },
  { id: 'node-source', type: 'source', title: '2. المصدر والمهمة', enabled: true, x: 255, y: 110 },
  { id: 'node-filter', type: 'filter', title: '3. الفلترة والأمان', enabled: true, x: 486, y: 110 },
  { id: 'node-action', type: 'action', title: '4. التعليق والتفاعل', enabled: true, x: 717, y: 110 },
  { id: 'node-analytics', type: 'analytics', title: '5. التحليلات والحد', enabled: true, x: 948, y: 110 }
];

interface WorkflowPreset {
  id: string;
  name: string;
  badge: string;
  patch: Partial<CommentAutomationSettings>;
}

const WORKFLOW_PRESETS: WorkflowPreset[] = [
  {
    id: 'groups-daily-7d',
    name: 'أتمتة المجموعات اليومية (7 أيام)',
    badge: 'الأكثر استخداماً',
    patch: {
      sourceMode: 'groups',
      useSelectedGroups: true,
      scheduleEnabled: true,
      scheduleMode: 'daily',
      scheduleTime: '11:00',
      scheduleDurationDays: 7,
      targetCountPerRun: 15,
      dailyLimit: 35,
      likeBeforeComment: true,
      skipCommentedBefore: true,
      skipSponsored: true
    }
  },
  {
    id: 'pages-engage',
    name: 'التفاعل على الصفحات كل 6 ساعات',
    badge: 'صفحات',
    patch: {
      sourceMode: 'pages',
      scheduleEnabled: true,
      scheduleMode: 'interval',
      scheduleIntervalHours: 6,
      scheduleDurationDays: 14,
      postsPerTarget: 2,
      targetCountPerRun: 12,
      dailyLimit: 30,
      likeBeforeComment: true
    }
  },
  {
    id: 'feed-natural',
    name: 'المنشورات الرئيسية (تفاعل طبيعي)',
    badge: 'الرئيسية',
    patch: {
      sourceMode: 'feed',
      scheduleEnabled: true,
      scheduleMode: 'daily',
      scheduleTime: '14:00',
      scheduleDurationDays: 0,
      targetCountPerRun: 10,
      dailyLimit: 25,
      maxScrolls: 20,
      skipSponsored: true,
      likeBeforeComment: true
    }
  },
  {
    id: 'specific-post-burst',
    name: 'حملة منشور محدد (مرة واحدة)',
    badge: 'منشور محدد',
    patch: {
      sourceMode: 'post_urls',
      scheduleEnabled: true,
      scheduleMode: 'once',
      scheduleDurationDays: 1,
      targetCountPerRun: 20,
      likeBeforeComment: true
    }
  }
];

function stepIdxForCommentPhase(phase: EnginePhase): number {
  if (phase === 'comments_navigate') return 0;
  if (phase === 'comments_write') return 1;
  if (phase === 'comments_wait') return 2;
  if (phase === 'comments_break') return 3;
  return -1;
}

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

function computeRemainingDays(settings: CommentAutomationSettings): {
  totalDays: number;
  elapsedDays: number;
  remainingDays: number | null;
  endDateLabel: string | null;
} {
  const totalDays = Number(settings.scheduleDurationDays) || 0;
  if (totalDays <= 0) {
    return { totalDays: 0, elapsedDays: 0, remainingDays: null, endDateLabel: null };
  }
  const startStr = settings.scheduleStartDate || new Date().toISOString().slice(0, 10);
  const [y, m, d] = startStr.split('-').map((n) => Number.parseInt(n, 10));
  if (!y || !m || !d) {
    return { totalDays, elapsedDays: 0, remainingDays: totalDays, endDateLabel: null };
  }
  const start = new Date(y, m - 1, d, 0, 0, 0, 0);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const elapsedDays = Math.max(0, Math.floor((today.getTime() - start.getTime()) / 86400000));
  const remainingDays = Math.max(0, totalDays - elapsedDays);
  const endDate = new Date(start.getTime() + Math.max(0, totalDays - 1) * 86400000);
  const endDateLabel = `${endDate.getFullYear()}-${String(endDate.getMonth() + 1).padStart(2, '0')}-${String(endDate.getDate()).padStart(2, '0')}`;
  return { totalDays, elapsedDays, remainingDays, endDateLabel };
}

function previewTemplate(template: string, targetLabel: string, commentLink: string): string {
  const spintaxResolved = String(template || '').replace(/\{([^{}]+)\}/g, (full, body: string) => {
    if (!body.includes('|')) return full;
    const parts = body
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean);
    return parts[0] || '';
  });
  const withTarget = spintaxResolved.replace(/\{(?:group|target)\}/gi, targetLabel || 'المجتمع');
  const clean = withTarget.replace(/\s{2,}/g, ' ').trim();
  return commentLink.trim() ? `${clean}\n${commentLink.trim()}` : clean;
}

function countValidCustomUrls(raw: string): number {
  if (!raw) return 0;
  const seen = new Set<string>();
  for (const line of String(raw).split(/\r?\n|,/)) {
    const t = line.trim();
    if (!t) continue;
    if (/^https?:\/\/(?:www\.|m\.|mbasic\.|fb\.)?(?:facebook\.com|fb\.watch)\/\S+$/i.test(t)) {
      seen.add(t.toLowerCase());
    }
  }
  return seen.size;
}

export function CommentsTab({
  comments,
  groups,
  runtime,
  busyBrowser,
  onUpdateSettings,
  onStartComments,
  onPause,
  onResume,
  onStop,
  onClearHistory,
  onLaunchBrowser
}: CommentsTabProps) {
  const settings = comments.settings;
  const metrics = useMemo(() => summarizeCommentsAnalytics(comments), [comments]);

  const [subView, setSubView] = useState<CommentsSubView>('studio');
  const [selectedNodeId, setSelectedNodeId] = useState<string>('node-trigger');
  const [newTemplateDraft, setNewTemplateDraft] = useState('');
  const [flowApplyNotice, setFlowApplyNotice] = useState<string | null>(null);

  const scheduleMode: CommentScheduleMode = settings.scheduleMode || 'daily';
  const durationInfo = useMemo(() => computeRemainingDays(settings), [settings]);

  const workflowNodes = useMemo<CommentWorkflowNodeState[]>(() => {
    if (settings.workflow?.nodes && settings.workflow.nodes.length === 5) {
      return settings.workflow.nodes;
    }
    return DEFAULT_WORKFLOW_NODES;
  }, [settings.workflow]);

  const isPausedComments =
    runtime.commentsStatus === 'paused' ||
    (runtime.status === 'paused' && String(runtime.phase || '').startsWith('comments_'));
  const isCommenting =
    runtime.commentsStatus === 'commenting' ||
    runtime.commentsStatus === 'comments_break' ||
    runtime.commentsStatus === 'comments_wait' ||
    isPausedComments ||
    runtime.status === 'commenting' ||
    runtime.status === 'comments_break';

  const effectiveCommentsStatus =
    runtime.commentsStatus && runtime.commentsStatus !== 'idle'
      ? runtime.commentsStatus
      : isCommenting
        ? runtime.status
        : 'idle';

  const commentsCountdown = runtime.commentsCountdownSeconds ?? runtime.countdownSeconds;
  const isCampaignRunningParallel = runtime.campaignStatus === 'running' || runtime.status === 'running';

  const selectedUrlGroups = useMemo(
    () => groups.filter((g) => g.selected && g.type === 'url'),
    [groups]
  );

  const customUrlCount = useMemo(
    () => countValidCustomUrls(settings.customUrls),
    [settings.customUrls]
  );

  const configuredTargetCount = useMemo(() => {
    if (settings.sourceMode === 'feed') return 1 + customUrlCount;
    if (settings.sourceMode === 'groups') {
      return (settings.useSelectedGroups ? selectedUrlGroups.length : 0) + customUrlCount;
    }
    if (settings.sourceMode === 'friends') {
      return (settings.friendsFeedMode ? 1 : 0) + customUrlCount;
    }
    return customUrlCount;
  }, [
    settings.sourceMode,
    settings.useSelectedGroups,
    settings.friendsFeedMode,
    selectedUrlGroups.length,
    customUrlCount
  ]);

  const nonEmptyTemplates = useMemo(
    () => settings.templates.map((t) => t.trim()).filter(Boolean),
    [settings.templates]
  );

  const canStart = !isCommenting && configuredTargetCount > 0 && nonEmptyTemplates.length > 0;

  const [schedHour = '11', schedMinute = '00'] = (settings.scheduleTime || '11:00').split(':');
  const minuteOptions = useMemo(() => {
    if (MINUTE_STEP_OPTIONS.includes(schedMinute)) return MINUTE_STEP_OPTIONS;
    return [...MINUTE_STEP_OPTIONS, schedMinute].sort();
  }, [schedMinute]);

  const chartDays = useMemo(() => {
    return [...(comments.dailyStats || [])]
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-14);
  }, [comments.dailyStats]);

  const maxChartVal = useMemo(() => {
    let max = 1;
    for (const d of chartDays) {
      if ((d.commentsSent || 0) > max) max = d.commentsSent;
      if ((d.likesGiven || 0) > max) max = d.likesGiven;
    }
    return max;
  }, [chartDays]);

  const sourceBreakdown = useMemo(() => {
    const counts: Record<string, number> = {
      groups: 0,
      post_urls: 0,
      pages: 0,
      feed: 0,
      friends: 0
    };
    for (const item of comments.history || []) {
      if (item.status === 'sent') {
        const key = item.sourceMode in counts ? item.sourceMode : 'groups';
        counts[key] += 1;
      }
    }
    const total = Object.values(counts).reduce((a, b) => a + b, 0) || 1;
    return SOURCE_OPTIONS.map((opt) => ({
      ...opt,
      count: counts[opt.id] || 0,
      pct: Math.round(((counts[opt.id] || 0) / total) * 100)
    }));
  }, [comments.history]);

  const successRate = useMemo(() => {
    const total = metrics.totalSent + metrics.totalFailed;
    if (total === 0) return 100;
    return Math.round((metrics.totalSent / total) * 100);
  }, [metrics.totalSent, metrics.totalFailed]);

  const sortedDailyStats = useMemo(
    () => [...(comments.dailyStats || [])].sort((a, b) => b.date.localeCompare(a.date)),
    [comments.dailyStats]
  );

  const recentHistory = useMemo(() => (comments.history || []).slice(0, 40), [comments.history]);

  const runState = runtime.commentsRun || {
    target: settings.targetCountPerRun,
    sent: 0,
    liked: 0,
    skipped: 0,
    failed: 0,
    sentSinceBreak: 0,
    currentTarget: ''
  };
  const runPct =
    runState.target > 0 ? Math.min(100, Math.round((runState.sent / runState.target) * 100)) : 0;
  const activeStepIdx = stepIdxForCommentPhase(runtime.phase);
  const visibleLogs = (runtime.logs || []).slice(0, 40);
  const activeSourceMeta = SOURCE_OPTIONS.find((s) => s.id === settings.sourceMode) || SOURCE_OPTIONS[0];
  const selectedNode = workflowNodes.find((n) => n.id === selectedNodeId) || workflowNodes[0];

  const handleUpdateTemplate = (index: number, value: string) => {
    const next = [...settings.templates];
    next[index] = value;
    onUpdateSettings({ templates: next });
  };

  const handleRemoveTemplate = (index: number) => {
    if (settings.templates.length <= 1) return;
    const next = settings.templates.filter((_, i) => i !== index);
    onUpdateSettings({ templates: next }, true);
  };

  const handleAddTemplate = () => {
    const draft = newTemplateDraft.trim();
    const nextValue = draft || 'شكراً على المشاركة المفيدة! {نتمنى لكم التوفيق|محتوى رائع جداً}';
    onUpdateSettings({ templates: [...settings.templates, nextValue] }, true);
    setNewTemplateDraft('');
  };

  const handleApplyPreset = (preset: WorkflowPreset) => {
    onUpdateSettings(
      {
        ...preset.patch,
        scheduleStartDate:
          (preset.patch.scheduleDurationDays || 0) > 0
            ? new Date().toISOString().slice(0, 10)
            : null,
        workflow: {
          presetId: preset.id,
          name: preset.name,
          nodes: workflowNodes
        }
      },
      true
    );
    setFlowApplyNotice(`تم تجهيز مسار "${preset.name}" وتطبيقه على المحرك.`);
    setTimeout(() => setFlowApplyNotice(null), 3500);
  };

  const handleToggleNodeEnabled = (nodeId: string) => {
    const nextNodes = workflowNodes.map((n) => (n.id === nodeId ? { ...n, enabled: !n.enabled } : n));
    const targetNode = nextNodes.find((n) => n.id === nodeId);
    const extraPatch: Partial<CommentAutomationSettings> = {};
    if (targetNode?.type === 'trigger') {
      extraPatch.scheduleEnabled = targetNode.enabled;
    } else if (targetNode?.type === 'filter') {
      extraPatch.skipSponsored = targetNode.enabled;
      extraPatch.skipCommentedBefore = targetNode.enabled;
    }
    onUpdateSettings(
      {
        ...extraPatch,
        workflow: {
          presetId: settings.workflow?.presetId || 'custom',
          name: settings.workflow?.name || 'مسار التعليقات المخصص',
          nodes: nextNodes
        }
      },
      true
    );
  };

  const nodeSummaryText = (node: CommentWorkflowNodeState): string => {
    if (node.type === 'trigger') {
      if (!settings.scheduleEnabled) return 'تشغيل يدوي';
      const daysTag =
        durationInfo.totalDays > 0 ? ` · ${durationInfo.remainingDays}ي متبقية` : ' · مستمر';
      if (scheduleMode === 'interval') return `كل ${settings.scheduleIntervalHours || 6} ساعات${daysTag}`;
      if (scheduleMode === 'once') return `${settings.scheduleDate || 'اليوم'} ${settings.scheduleTime}${daysTag}`;
      return `يومياً ${settings.scheduleTime}${daysTag}`;
    }
    if (node.type === 'source') {
      return `${activeSourceMeta.shortTitle} (${configuredTargetCount} هدف)`;
    }
    if (node.type === 'filter') {
      const flags = [
        settings.skipSponsored ? 'تخطي الإعلانات' : '',
        settings.skipCommentedBefore ? 'منع التكرار' : ''
      ].filter(Boolean);
      return flags.length ? flags.join(' · ') : 'بدون فلاتر';
    }
    if (node.type === 'action') {
      return `${nonEmptyTemplates.length} قوالب · ${settings.likeBeforeComment ? 'إعجاب + تعليق' : 'تعليق فقط'}`;
    }
    return `حد ${settings.dailyLimit}/يوم · ${metrics.sentToday} اليوم`;
  };

  return (
    <div className="tab-page" dir="rtl">
      {/* Top Hero Header & KPI Row */}
      <section
        className="card"
        style={{
          background:
            'linear-gradient(135deg, rgba(24,119,242,0.10) 0%, rgba(15,23,42,0.03) 55%, rgba(16,185,129,0.08) 100%)',
          borderColor: 'rgba(24,119,242,0.22)'
        }}
      >
        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 12,
                  background: 'rgba(24,119,242,0.14)',
                  color: '#2563eb',
                  display: 'grid',
                  placeItems: 'center'
                }}
              >
                <MessageSquare size={20} />
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <h1 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
                    استوديو أتمتة تعليقات فيسبوك
                  </h1>
                  <span className={`status-badge ${isCommenting ? 'is-running' : 'is-neutral'}`}>
                    {effectiveCommentsStatus}
                  </span>
                </div>
                <p style={{ margin: '2px 0 0', fontSize: 12, opacity: 0.78 }}>
                  تحكم كامل بالتعليق التلقائي في المجموعات والصفحات والمنشورات الرئيسية + مصمم مسارات بأسلوب n8n + تحليلات مفصلة
                </p>
              </div>
            </div>

            {/* Sub-View Switcher */}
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
                className={`btn btn-sm ${subView === 'workflow' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setSubView('workflow')}
              >
                <Workflow size={14} />
                <span>مصمم الأتمتة (n8n)</span>
              </button>
              <button
                type="button"
                className={`btn btn-sm ${subView === 'analytics' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setSubView('analytics')}
              >
                <BarChart3 size={14} />
                <span>التحليلات والسجل</span>
              </button>
            </div>
          </div>

          {/* 5 KPI Cards */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
              gap: 10
            }}
          >
            <div className="stat-box">
              <div className="stat-label">تعليقات اليوم</div>
              <div className="stat-value">
                {metrics.sentToday} <span className="field-hint">/ {metrics.dailyLimit}</span>
              </div>
              <div
                style={{
                  marginTop: 6,
                  height: 5,
                  borderRadius: 99,
                  background: 'rgba(148,163,184,0.2)',
                  overflow: 'hidden'
                }}
              >
                <div
                  style={{
                    width: `${metrics.todayPctOfLimit}%`,
                    height: '100%',
                    background: 'linear-gradient(90deg,#2563eb,#10b981)'
                  }}
                />
              </div>
            </div>

            <div className="stat-box">
              <div className="stat-label">الإجمالي ونسبة النجاح</div>
              <div className="stat-value">
                {metrics.totalSent.toLocaleString()}{' '}
                <span style={{ fontSize: 12, color: '#10b981', fontWeight: 700 }}>({successRate}%)</span>
              </div>
              <div className="field-hint">
                {metrics.totalLikes.toLocaleString()} إعجاب · {metrics.totalSkipped.toLocaleString()} تخطي
              </div>
            </div>

            <div className="stat-box">
              <div className="stat-label">التشغيل الحالي</div>
              <div className="stat-value">
                {runState.sent} <span className="field-hint">/ {runState.target}</span>
              </div>
              <div className="field-hint">
                {runState.liked} إعجاب · {runState.failed} فشل
              </div>
            </div>

            <div className="stat-box">
              <div className="stat-label">الجدولة والمدة</div>
              <div className="stat-value" style={{ fontSize: 15 }}>
                {!settings.scheduleEnabled
                  ? 'يدوي'
                  : scheduleMode === 'interval'
                    ? `كل ${settings.scheduleIntervalHours || 6}س`
                    : `${settings.scheduleTime}`}
              </div>
              <div className="field-hint">
                {settings.scheduleEnabled
                  ? durationInfo.totalDays > 0
                    ? `متبقي ${durationInfo.remainingDays} من ${durationInfo.totalDays} يوم`
                    : `التالي: ${formatDateTime(runtime.nextScheduledCommentsAt)}`
                  : 'الجدولة متوقفة'}
              </div>
            </div>

            <div className="stat-box">
              <div className="stat-label">المهمة / المصدر</div>
              <div className="stat-value" style={{ fontSize: 15, color: activeSourceMeta.accent }}>
                {activeSourceMeta.shortTitle}
              </div>
              <div className="field-hint">{configuredTargetCount} هدف جاهز · {nonEmptyTemplates.length} قالب</div>
            </div>
          </div>
        </div>
      </section>

      {/* =================================================================== */}
      {/* VIEW 1: n8n-STYLE VISUAL WORKFLOW BUILDER                           */}
      {/* =================================================================== */}
      {subView === 'workflow' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <section className="card">
            <div className="card-header">
              <div className="card-title-group">
                <span className="step-badge">
                  <GitBranch size={14} />
                </span>
                <div>
                  <h2 className="card-title">مصمم مسارات الأتمتة المرئي (أسلوب n8n)</h2>
                  <p className="card-desc">
                    اختر قالباً جاهزاً أو اضغط على أي عقدة لتعديل إعداداتها ثم طبّق المسار على المحرك فوراً.
                  </p>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    onUpdateSettings(
                      {
                        workflow: {
                          presetId: settings.workflow?.presetId || 'custom',
                          name: settings.workflow?.name || 'مسار التعليقات',
                          nodes: workflowNodes
                        }
                      },
                      true
                    );
                    setFlowApplyNotice('تم حفظ وتطبيق المسار على إعدادات المحرك بنجاح.');
                    setTimeout(() => setFlowApplyNotice(null), 3000);
                  }}
                >
                  <CheckCircle2 size={14} />
                  <span>حفظ وتطبيق المسار</span>
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!canStart}
                  onClick={() => {
                    setFlowApplyNotice('تم تطبيق المسار وبدء التنفيذ!');
                    onStartComments();
                  }}
                >
                  <Play size={14} />
                  <span>تطبيق وتشغيل الآن</span>
                </button>
              </div>
            </div>

            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* Presets Strip */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                <span style={{ fontSize: 12, fontWeight: 700, opacity: 0.75 }}>قوالب جاهزة:</span>
                {WORKFLOW_PRESETS.map((preset) => {
                  const isCurrent = settings.workflow?.presetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={`btn btn-sm ${isCurrent ? 'btn-primary' : 'btn-ghost'}`}
                      style={{ border: '1px solid var(--border)' }}
                      onClick={() => handleApplyPreset(preset)}
                    >
                      <Sparkles size={13} />
                      <span>{preset.name}</span>
                      <span
                        style={{
                          fontSize: 10,
                          padding: '1px 6px',
                          borderRadius: 99,
                          background: 'rgba(255,255,255,0.14)'
                        }}
                      >
                        {preset.badge}
                      </span>
                    </button>
                  );
                })}
              </div>

              {flowApplyNotice && (
                <div className="banner banner-info">
                  <CheckCircle2 size={15} />
                  <span>{flowApplyNotice}</span>
                </div>
              )}

              {/* Split Canvas + Node Inspector */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(0, 1.7fr) minmax(300px, 1fr)',
                  gap: 14,
                  alignItems: 'stretch'
                }}
              >
                {/* Interactive n8n Dotted Canvas */}
                <div
                  dir="ltr"
                  style={{
                    position: 'relative',
                    minHeight: 330,
                    overflowX: 'auto',
                    borderRadius: 14,
                    border: '1px solid rgba(148,163,184,0.28)',
                    backgroundColor: '#0b1120',
                    backgroundImage:
                      'radial-gradient(rgba(148,163,184,0.22) 1px, transparent 1px)',
                    backgroundSize: '18px 18px',
                    padding: 16
                  }}
                >
                  <div style={{ position: 'relative', width: 1160, height: 285 }}>
                    {/* SVG Bezier Wires */}
                    <svg
                      width={1160}
                      height={285}
                      style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
                    >
                      {workflowNodes.slice(0, -1).map((node, i) => {
                        const next = workflowNodes[i + 1];
                        const x1 = node.x + 190;
                        const y1 = node.y + 42;
                        const x2 = next.x;
                        const y2 = next.y + 42;
                        const cx1 = x1 + 35;
                        const cx2 = x2 - 35;
                        const activeWire = node.enabled && next.enabled;
                        return (
                          <g key={`${node.id}-${next.id}`}>
                            <path
                              d={`M ${x1} ${y1} C ${cx1} ${y1}, ${cx2} ${y2}, ${x2} ${y2}`}
                              fill="none"
                              stroke={activeWire ? (isCommenting ? '#10b981' : '#3b82f6') : '#475569'}
                              strokeWidth={2.5}
                              strokeDasharray={activeWire ? (isCommenting ? '6 4' : 'none') : '5 5'}
                            />
                            <circle cx={x1} cy={y1} r={4} fill="#60a5fa" />
                            <circle cx={x2} cy={y2} r={4} fill="#34d399" />
                          </g>
                        );
                      })}
                    </svg>

                    {/* Nodes */}
                    {workflowNodes.map((node) => {
                      const isSelected = selectedNode?.id === node.id;
                      const accentMap: Record<CommentWorkflowNodeState['type'], string> = {
                        trigger: '#f59e0b',
                        source: '#3b82f6',
                        filter: '#8b5cf6',
                        action: '#10b981',
                        analytics: '#06b6d4'
                      };
                      const accent = accentMap[node.type];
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
                            background: isSelected ? '#172554' : '#111827',
                            border: `2px solid ${isSelected ? '#60a5fa' : node.enabled ? accent : '#334155'}`,
                            boxShadow: isSelected
                              ? '0 0 0 4px rgba(59,130,246,0.22)'
                              : '0 8px 20px rgba(0,0,0,0.35)',
                            color: '#f8fafc',
                            padding: '10px 12px',
                            cursor: 'pointer',
                            opacity: node.enabled ? 1 : 0.55,
                            transition: 'all 0.15s ease'
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 6,
                              marginBottom: 6
                            }}
                          >
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                fontSize: 12,
                                fontWeight: 700,
                                color: accent
                              }}
                            >
                              {node.type === 'trigger' && <Clock size={14} />}
                              {node.type === 'source' && <Globe size={14} />}
                              {node.type === 'filter' && <Filter size={14} />}
                              {node.type === 'action' && <Zap size={14} />}
                              {node.type === 'analytics' && <TrendingUp size={14} />}
                              <span>{node.title}</span>
                            </span>
                            {(node.type === 'trigger' || node.type === 'filter') && (
                              <input
                                type="checkbox"
                                checked={node.enabled}
                                onClick={(e) => e.stopPropagation()}
                                onChange={() => handleToggleNodeEnabled(node.id)}
                                title="تفعيل/تعطيل العقدة"
                              />
                            )}
                          </div>
                          <div style={{ fontSize: 11, color: '#cbd5e1', lineHeight: 1.45 }}>
                            {nodeSummaryText(node)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Right-side Node Inspector */}
                <div
                  className="card"
                  style={{ margin: 0, border: '1px solid var(--border)', background: 'var(--bg-card)' }}
                >
                  <div className="card-header">
                    <div className="card-title-group">
                      <Settings2 size={16} />
                      <div>
                        <h3 className="card-title" style={{ fontSize: 14 }}>
                          إعدادات العقدة: {selectedNode.title}
                        </h3>
                      </div>
                    </div>
                  </div>
                  <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {selectedNode.type === 'trigger' && (
                      <>
                        <label className={`toggle-card ${settings.scheduleEnabled ? 'is-active' : ''}`}>
                          <input
                            type="checkbox"
                            checked={settings.scheduleEnabled}
                            onChange={(e) =>
                              onUpdateSettings(
                                {
                                  scheduleEnabled: e.target.checked,
                                  scheduleStartDate:
                                    e.target.checked && (settings.scheduleDurationDays || 0) > 0
                                      ? settings.scheduleStartDate || new Date().toISOString().slice(0, 10)
                                      : settings.scheduleStartDate
                                },
                                true
                              )
                            }
                          />
                          <div>
                            <div style={{ fontSize: 13, fontWeight: 700 }}>تفعيل الجدولة التلقائية</div>
                            <div className="field-hint">تشغيل تلقائي حسب الوقت وعدد الأيام</div>
                          </div>
                        </label>

                        <div className="field-group">
                          <label className="field-label">نمط التشغيل</label>
                          <select
                            className="input"
                            value={scheduleMode}
                            onChange={(e) =>
                              onUpdateSettings({ scheduleMode: e.target.value as CommentScheduleMode }, true)
                            }
                          >
                            {SCHEDULE_MODES.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        {scheduleMode === 'interval' ? (
                          <div className="field-group">
                            <label className="field-label">التكرار كل (ساعات)</label>
                            <input
                              type="number"
                              min={1}
                              max={24}
                              className="input"
                              value={settings.scheduleIntervalHours || 6}
                              onChange={(e) =>
                                onUpdateSettings(
                                  { scheduleIntervalHours: Number(e.target.value) || 6 },
                                  true
                                )
                              }
                            />
                          </div>
                        ) : (
                          <div className="friends-settings-grid">
                            {scheduleMode === 'once' && (
                              <div className="field-group">
                                <label className="field-label">التاريخ</label>
                                <input
                                  type="date"
                                  className="input"
                                  value={settings.scheduleDate || new Date().toISOString().slice(0, 10)}
                                  onChange={(e) =>
                                    onUpdateSettings({ scheduleDate: e.target.value }, true)
                                  }
                                />
                              </div>
                            )}
                            <div className="field-group">
                              <label className="field-label">الوقت</label>
                              <input
                                type="time"
                                className="input"
                                value={settings.scheduleTime || '11:00'}
                                onChange={(e) =>
                                  onUpdateSettings({ scheduleTime: e.target.value }, true)
                                }
                              />
                            </div>
                          </div>
                        )}

                        <div className="field-group">
                          <label className="field-label">
                            <span>عدد أيام الأتمتة</span>
                            <span className="field-hint">0 = مستمر بلا حد</span>
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={365}
                            className="input"
                            value={settings.scheduleDurationDays || 0}
                            onChange={(e) => {
                              const days = Math.max(0, Number(e.target.value) || 0);
                              onUpdateSettings(
                                {
                                  scheduleDurationDays: days,
                                  scheduleStartDate:
                                    days > 0 ? new Date().toISOString().slice(0, 10) : null
                                },
                                true
                              );
                            }}
                          />
                        </div>
                      </>
                    )}

                    {selectedNode.type === 'source' && (
                      <>
                        <div className="field-group">
                          <label className="field-label">المهمة / المصدر المستهدف</label>
                          <select
                            className="input"
                            value={settings.sourceMode}
                            onChange={(e) =>
                              onUpdateSettings({ sourceMode: e.target.value as CommentSourceMode }, true)
                            }
                          >
                            {SOURCE_OPTIONS.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.title}
                              </option>
                            ))}
                          </select>
                        </div>

                        {settings.sourceMode === 'groups' && (
                          <label className={`toggle-card ${settings.useSelectedGroups ? 'is-active' : ''}`}>
                            <input
                              type="checkbox"
                              checked={settings.useSelectedGroups}
                              onChange={(e) =>
                                onUpdateSettings({ useSelectedGroups: e.target.checked }, true)
                              }
                            />
                            <div>
                              <div style={{ fontSize: 12, fontWeight: 700 }}>
                                استخدام المجموعات المحددة ({selectedUrlGroups.length})
                              </div>
                            </div>
                          </label>
                        )}

                        <div className="field-group">
                          <label className="field-label">
                            <span>روابط مخصصة (سطر لكل رابط)</span>
                            <span className="field-hint">{customUrlCount} رابط</span>
                          </label>
                          <textarea
                            className="textarea"
                            rows={4}
                            value={settings.customUrls}
                            onChange={(e) => onUpdateSettings({ customUrls: e.target.value })}
                            placeholder="https://www.facebook.com/..."
                          />
                        </div>
                      </>
                    )}

                    {selectedNode.type === 'filter' && (
                      <>
                        <label className={`toggle-card ${settings.skipSponsored ? 'is-active' : ''}`}>
                          <input
                            type="checkbox"
                            checked={settings.skipSponsored}
                            onChange={(e) =>
                              onUpdateSettings({ skipSponsored: e.target.checked }, true)
                            }
                          />
                          <div style={{ fontSize: 12, fontWeight: 700 }}>تخطي الإعلانات والممول</div>
                        </label>
                        <label className={`toggle-card ${settings.skipCommentedBefore ? 'is-active' : ''}`}>
                          <input
                            type="checkbox"
                            checked={settings.skipCommentedBefore}
                            onChange={(e) =>
                              onUpdateSettings({ skipCommentedBefore: e.target.checked }, true)
                            }
                          />
                          <div style={{ fontSize: 12, fontWeight: 700 }}>منع تكرار التعليق على نفس المنشور</div>
                        </label>
                        <div className="field-group">
                          <label className="field-label">كلمات مفتاحية مطلوبة (اختياري)</label>
                          <input
                            type="text"
                            className="input"
                            value={settings.includeKeywords}
                            onChange={(e) => onUpdateSettings({ includeKeywords: e.target.value })}
                            placeholder="سياحة, عروض, فندق"
                          />
                        </div>
                        <div className="field-group">
                          <label className="field-label">كلمات مستبعدة (اختياري)</label>
                          <input
                            type="text"
                            className="input"
                            value={settings.excludeKeywords}
                            onChange={(e) => onUpdateSettings({ excludeKeywords: e.target.value })}
                            placeholder="ممنوع, إعلان"
                          />
                        </div>
                      </>
                    )}

                    {selectedNode.type === 'action' && (
                      <>
                        <label className={`toggle-card ${settings.likeBeforeComment ? 'is-active' : ''}`}>
                          <input
                            type="checkbox"
                            checked={settings.likeBeforeComment}
                            onChange={(e) =>
                              onUpdateSettings({ likeBeforeComment: e.target.checked }, true)
                            }
                          />
                          <div style={{ fontSize: 12, fontWeight: 700 }}>إعجاب تلقائي قبل التعليق</div>
                        </label>
                        <div className="friends-settings-grid">
                          <div className="field-group">
                            <label className="field-label">أقل تأخير (ث)</label>
                            <input
                              type="number"
                              min={5}
                              max={120}
                              className="input"
                              value={settings.delayMinSeconds}
                              onChange={(e) =>
                                onUpdateSettings({ delayMinSeconds: Number(e.target.value) || 15 })
                              }
                            />
                          </div>
                          <div className="field-group">
                            <label className="field-label">أقصى تأخير (ث)</label>
                            <input
                              type="number"
                              min={5}
                              max={180}
                              className="input"
                              value={settings.delayMaxSeconds}
                              onChange={(e) =>
                                onUpdateSettings({ delayMaxSeconds: Number(e.target.value) || 30 })
                              }
                            />
                          </div>
                        </div>
                        <div className="field-group">
                          <label className="field-label">
                            <span>أول قالب تعليق</span>
                            <span className="field-hint">يدعم {'{خيار1|خيار2}'}</span>
                          </label>
                          <textarea
                            className="textarea"
                            rows={3}
                            value={settings.templates[0] || ''}
                            onChange={(e) => handleUpdateTemplate(0, e.target.value)}
                          />
                        </div>
                      </>
                    )}

                    {selectedNode.type === 'analytics' && (
                      <>
                        <div className="friends-settings-grid">
                          <div className="field-group">
                            <label className="field-label">عدد التعليقات/تشغيل</label>
                            <input
                              type="number"
                              min={1}
                              max={200}
                              className="input"
                              value={settings.targetCountPerRun}
                              onChange={(e) =>
                                onUpdateSettings({ targetCountPerRun: Number(e.target.value) || 15 })
                              }
                            />
                          </div>
                          <div className="field-group">
                            <label className="field-label">الحد اليومي الأقصى</label>
                            <input
                              type="number"
                              min={1}
                              max={500}
                              className="input"
                              value={settings.dailyLimit}
                              onChange={(e) =>
                                onUpdateSettings({ dailyLimit: Number(e.target.value) || 35 })
                              }
                            />
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setSubView('analytics')}
                        >
                          <BarChart3 size={14} />
                          <span>فتح لوحة التحليلات الكاملة</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* =================================================================== */}
      {/* VIEW 2: ANALYTICS & HISTORY DASHBOARD                               */}
      {/* =================================================================== */}
      {subView === 'analytics' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
              gap: 14
            }}
          >
            {/* 14-Day Activity Chart */}
            <section className="card">
              <div className="card-header">
                <div className="card-title-group">
                  <span className="step-badge">
                    <BarChart3 size={14} />
                  </span>
                  <div>
                    <h2 className="card-title">نشاط التعليقات والإعجابات (آخر 14 يوماً)</h2>
                    <p className="card-desc">مقارنة يومية بين التعليقات المرسلة والإعجابات.</p>
                  </div>
                </div>
              </div>
              <div className="card-body">
                {chartDays.length === 0 ? (
                  <div className="field-hint">لا توجد بيانات مسجلة بعد — ابدأ أول حملة تعليقات لتظهر الرسوم البيانية.</div>
                ) : (
                  <div className="chart-wrap">
                    <div className="chart-bars">
                      {chartDays.map((day) => {
                        const sentH = Math.round(((day.commentsSent || 0) / maxChartVal) * 100);
                        const likedH = Math.round(((day.likesGiven || 0) / maxChartVal) * 100);
                        return (
                          <div
                            key={day.date}
                            className="chart-col"
                            title={`${day.date}: ${day.commentsSent} تعليق · ${day.likesGiven} إعجاب · ${day.skipped} تخطي`}
                          >
                            <div className="chart-bar-pair">
                              <div
                                className="chart-bar chart-bar-sent"
                                style={{ height: `${Math.max(sentH, day.commentsSent ? 6 : 0)}%` }}
                              />
                              <div
                                className="chart-bar chart-bar-accepted"
                                style={{ height: `${Math.max(likedH, day.likesGiven ? 6 : 0)}%` }}
                              />
                            </div>
                            <span className="chart-date">{day.date.slice(5)}</span>
                          </div>
                        );
                      })}
                    </div>
                    <div className="chart-legend">
                      <span>
                        <i className="legend-dot legend-sent" /> تعليقات مرسلة
                      </span>
                      <span>
                        <i className="legend-dot legend-accepted" /> إعجابات تلقائية
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* Source Distribution Breakdown */}
            <section className="card">
              <div className="card-header">
                <div className="card-title-group">
                  <span className="step-badge">
                    <TrendingUp size={14} />
                  </span>
                  <div>
                    <h2 className="card-title">توزيع التعليقات حسب المهمة</h2>
                    <p className="card-desc">نسبة الإنجاز عبر المجموعات، الصفحات، المنشورات الرئيسية، والمنشورات المحددة.</p>
                  </div>
                </div>
              </div>
              <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {sourceBreakdown.map((item) => (
                  <div key={item.id} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700 }}>
                      <span>{item.title}</span>
                      <span>
                        {item.count} ({item.pct}%)
                      </span>
                    </div>
                    <div
                      style={{
                        height: 8,
                        borderRadius: 99,
                        background: 'rgba(148,163,184,0.18)',
                        overflow: 'hidden'
                      }}
                    >
                      <div
                        style={{
                          width: `${item.pct}%`,
                          height: '100%',
                          background: item.accent,
                          borderRadius: 99
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Daily Stats & Recent History Table */}
          <section className="card">
            <div className="card-header">
              <div className="card-title-group">
                <span className="step-badge">
                  <Activity size={14} />
                </span>
                <div>
                  <h2 className="card-title">سجل التعليقات التفصيلي</h2>
                  <p className="card-desc">آخر 40 تعليق تم إرساله أو تخطيه مع الروابط والحالة.</p>
                </div>
              </div>
              <div className="header-actions" style={{ display: 'flex', gap: 8 }}>
                <a className="btn btn-secondary btn-sm" href="/api/comments/csv" download>
                  <Download size={14} />
                  <span>تصدير CSV</span>
                </a>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => onClearHistory(false)}
                  disabled={(comments.history || []).length === 0}
                >
                  <Trash2 size={14} />
                  <span>مسح السجل</span>
                </button>
              </div>
            </div>
            <div className="card-body">
              {sortedDailyStats.length > 0 && (
                <div className="table-wrap" style={{ marginBottom: 14 }}>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>التاريخ</th>
                        <th>تم الإرسال</th>
                        <th>إعجاب</th>
                        <th>تخطي</th>
                        <th>فشل</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortedDailyStats.slice(0, 7).map((row) => (
                        <tr key={row.date}>
                          <td>{row.date}</td>
                          <td><strong>{row.commentsSent}</strong></td>
                          <td>{row.likesGiven}</td>
                          <td>{row.skipped}</td>
                          <td>{row.failed}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {recentHistory.length === 0 ? (
                <div className="field-hint">لا يوجد سجل تعليقات حتى الآن.</div>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>الهدف</th>
                        <th>التعليق</th>
                        <th>الحالة</th>
                        <th>الوقت</th>
                        <th>الرابط</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recentHistory.map((item) => (
                        <tr key={item.id}>
                          <td>
                            <div style={{ fontWeight: 700 }}>{item.targetLabel}</div>
                            <div className="field-hint">{item.sourceMode}</div>
                          </td>
                          <td style={{ maxWidth: 320 }}>
                            <div style={{ whiteSpace: 'pre-wrap', fontSize: 12 }}>{item.commentText}</div>
                          </td>
                          <td>
                            <span
                              className={`status-badge ${
                                item.status === 'sent'
                                  ? 'is-running'
                                  : item.status === 'skipped'
                                    ? 'is-neutral'
                                    : 'is-error'
                              }`}
                            >
                              {item.status}
                              {item.liked ? ' + ♥' : ''}
                            </span>
                          </td>
                          <td className="field-hint">{formatDateTime(item.commentedAt)}</td>
                          <td>
                            {item.postUrl ? (
                              <a
                                href={item.postUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="btn btn-ghost btn-sm"
                              >
                                <ExternalLink size={13} />
                              </a>
                            ) : (
                              '—'
                            )}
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
      )}

      {/* =================================================================== */}
      {/* VIEW 3: MAIN AUTOMATION STUDIO & CONTROLS                           */}
      {/* =================================================================== */}
      {subView === 'studio' && (
        <div className="workspace">
          <div className="col-main">
            {/* Card 1: Sources & Missions */}
            <section className="card">
              <div className="card-header">
                <div className="card-title-group">
                  <span className="step-badge">1</span>
                  <div>
                    <h2 className="card-title">مهمة ومصدر التعليقات</h2>
                    <p className="card-desc">
                      اختر أين سيتم التعليق: المجموعات، منشور محدد، الصفحات، المنشورات الرئيسية، أو الأصدقاء.
                    </p>
                  </div>
                </div>
                <span className="status-badge is-neutral">
                  {configuredTargetCount} هدف جاهز
                </span>
              </div>

              <div className="card-body">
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
                        <div className="mode-card-title">
                          {opt.id === 'feed' && <ScrollText size={15} />}
                          {opt.id === 'groups' && <Users size={15} />}
                          {opt.id === 'pages' && <Globe size={15} />}
                          {opt.id === 'friends' && <UserCheck size={15} />}
                          {opt.id === 'post_urls' && <Link2 size={15} />}
                          <span>{opt.title}</span>
                        </div>
                        <p className="mode-card-desc">{opt.desc}</p>
                      </button>
                    );
                  })}
                </div>

                {settings.sourceMode === 'feed' && (
                  <div className="banner banner-info">
                    <div className="banner-title">
                      <ScrollText size={15} />
                      <span>وضع المنشورات الرئيسية نشط</span>
                    </div>
                    <div>
                      يفتح الصفحة الرئيسية لفيسبوك ويتصفحها بشكل طبيعي مع تخطي الإعلانات والمنشورات المكررة حتى الوصول لهدف ({settings.targetCountPerRun}).
                    </div>
                  </div>
                )}

                {settings.sourceMode === 'groups' && (
                  <label className={`toggle-card ${settings.useSelectedGroups ? 'is-active' : ''}`}>
                    <input
                      type="checkbox"
                      checked={settings.useSelectedGroups}
                      onChange={(e) =>
                        onUpdateSettings({ useSelectedGroups: e.target.checked }, true)
                      }
                    />
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700 }}>
                        استخدام المجموعات المحددة من قائمة المجموعات ({selectedUrlGroups.length} محددة)
                      </div>
                      <div className="field-hint">
                        يمر تلقائياً على روابط المجموعات التي حددتها دون الحاجة لإعادة إدخالها.
                      </div>
                    </div>
                  </label>
                )}

                {settings.sourceMode === 'friends' && (
                  <label className={`toggle-card ${settings.friendsFeedMode ? 'is-active' : ''}`}>
                    <input
                      type="checkbox"
                      checked={settings.friendsFeedMode}
                      onChange={(e) =>
                        onUpdateSettings({ friendsFeedMode: e.target.checked }, true)
                      }
                    />
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700 }}>
                        تضمين خلاصة الأصدقاء الرئيسية
                      </div>
                      <div className="field-hint">
                        التفاعل مع منشورات الأصدقاء الأخيرة بالإضافة إلى أي روابط ملفات شخصية بالأسفل.
                      </div>
                    </div>
                  </label>
                )}

                <div className="field-group">
                  <label className="field-label" htmlFor="comments-custom-urls">
                    <span>
                      {settings.sourceMode === 'feed' && 'روابط إضافية بعد الرئيسية (اختياري)'}
                      {settings.sourceMode === 'groups' && 'روابط مجموعات إضافية (اختياري)'}
                      {settings.sourceMode === 'pages' && 'روابط صفحات فيسبوك (رابط في كل سطر)'}
                      {settings.sourceMode === 'friends' && 'روابط ملفات أصدقاء محددة (اختياري)'}
                      {settings.sourceMode === 'post_urls' && 'روابط المنشورات / الريلز / الفيديوهات المحددة'}
                    </span>
                    <span className="field-hint">{customUrlCount} رابط صالح</span>
                  </label>
                  <textarea
                    id="comments-custom-urls"
                    className="textarea"
                    rows={3}
                    value={settings.customUrls}
                    onChange={(e) => onUpdateSettings({ customUrls: e.target.value })}
                    placeholder="https://www.facebook.com/..."
                  />
                </div>

                {settings.sourceMode !== 'post_urls' && (
                  <div className="friends-settings-grid">
                    {settings.sourceMode !== 'feed' && (
                      <div className="field-group">
                        <label className="field-label" htmlFor="comments-posts-per-target">
                          <span>أقصى تعليقات لكل هدف</span>
                          <span className="field-hint">1 - 15</span>
                        </label>
                        <input
                          id="comments-posts-per-target"
                          type="number"
                          min={1}
                          max={15}
                          className="input"
                          value={settings.postsPerTarget}
                          onChange={(e) =>
                            onUpdateSettings({ postsPerTarget: Number(e.target.value) || 2 })
                          }
                        />
                      </div>
                    )}
                    <div className="field-group">
                      <label className="field-label" htmlFor="comments-max-scrolls">
                        <span>أقصى عدد تمريرات (Scrolls)</span>
                        <span className="field-hint">1 - 100</span>
                      </label>
                      <input
                        id="comments-max-scrolls"
                        type="number"
                        min={1}
                        max={100}
                        className="input"
                        value={settings.maxScrolls}
                        onChange={(e) =>
                          onUpdateSettings({ maxScrolls: Number(e.target.value) || 15 })
                        }
                      />
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* Card 2: Templates */}
            <section className="card">
              <div className="card-header">
                <div className="card-title-group">
                  <span className="step-badge">2</span>
                  <div>
                    <h2 className="card-title">قوالب التعليقات والتدوير الذكي</h2>
                    <p className="card-desc">
                      أضف عدة تعليقات متغيرة مع دعم Spintax مثل{' '}
                      <code>{'{أهلاً|مرحباً}'}</code> و <code>{'{target}'}</code>.
                    </p>
                  </div>
                </div>
                <span className="status-badge is-neutral">{nonEmptyTemplates.length} قوالب</span>
              </div>

              <div className="card-body">
                <div className="template-list">
                  {settings.templates.map((tpl, idx) => (
                    <div key={idx} className="template-item">
                      <div className="template-item-head">
                        <span className="field-hint">قالب #{idx + 1}</span>
                        {settings.templates.length > 1 && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => handleRemoveTemplate(idx)}
                            title="حذف القالب"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                      <textarea
                        className="textarea"
                        rows={2}
                        value={tpl}
                        onChange={(e) => handleUpdateTemplate(idx, e.target.value)}
                      />
                      <div className="field-hint" style={{ marginTop: 4 }}>
                        معاينة: {previewTemplate(tpl, 'مجموعة السياحة', settings.commentLink)}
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
                    placeholder="اكتب قالب تعليق جديد..."
                  />
                  <button type="button" className="btn btn-secondary" onClick={handleAddTemplate}>
                    <Plus size={14} />
                    <span>إضافة قالب</span>
                  </button>
                </div>

                <div className="friends-settings-grid">
                  <div className="field-group">
                    <label className="field-label" htmlFor="comments-rotation-mode">
                      <span>طريقة التبديل</span>
                    </label>
                    <select
                      id="comments-rotation-mode"
                      className="input"
                      value={settings.rotationMode}
                      onChange={(e) =>
                        onUpdateSettings(
                          { rotationMode: e.target.value === 'random' ? 'random' : 'round_robin' },
                          true
                        )
                      }
                    >
                      <option value="round_robin">بالتناوب المنظم</option>
                      <option value="random">عشوائي</option>
                    </select>
                  </div>

                  <div className="field-group">
                    <label className="field-label" htmlFor="comments-link">
                      <span>رابط مرفق (اختياري)</span>
                    </label>
                    <input
                      id="comments-link"
                      type="text"
                      className="input"
                      value={settings.commentLink}
                      onChange={(e) => onUpdateSettings({ commentLink: e.target.value })}
                      placeholder="https://example.com"
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* Card 3: Automation Schedule, Duration Days & Pacing */}
            <section className="card">
              <div className="card-header">
                <div className="card-title-group">
                  <span className="step-badge">3</span>
                  <div>
                    <h2 className="card-title">الجدولة التلقائية، عدد الأيام، والسرعة الآمنة</h2>
                    <p className="card-desc">
                      حدّد وقت التشغيل اليومي أو المخصص وعدد الأيام لتعمل الأتمتة تلقائياً دون تدخل.
                    </p>
                  </div>
                </div>
              </div>

              <div className="card-body">
                {/* Schedule Box */}
                <label className={`toggle-card ${settings.scheduleEnabled ? 'is-active' : ''}`}>
                  <input
                    type="checkbox"
                    checked={settings.scheduleEnabled}
                    onChange={(e) =>
                      onUpdateSettings(
                        {
                          scheduleEnabled: e.target.checked,
                          scheduleStartDate:
                            e.target.checked && (settings.scheduleDurationDays || 0) > 0
                              ? settings.scheduleStartDate || new Date().toISOString().slice(0, 10)
                              : settings.scheduleStartDate
                        },
                        true
                      )
                    }
                  />
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700 }}>
                      <CalendarClock size={14} style={{ display: 'inline', marginLeft: 6 }} />
                      تفعيل الأتمتة المجدولة التلقائية
                    </div>
                    <div className="field-hint">
                      {settings.scheduleEnabled
                        ? `التشغيل القادم: ${formatDateTime(runtime.nextScheduledCommentsAt)}`
                        : 'قم بالتفعيل لتشغيل التعليقات يومياً أو في وقت محدد أو كل عدة ساعات.'}
                    </div>
                  </div>
                </label>

                <div className="friends-settings-grid">
                  <div className="field-group">
                    <label className="field-label">نمط الجدولة</label>
                    <select
                      className="input"
                      value={scheduleMode}
                      onChange={(e) =>
                        onUpdateSettings({ scheduleMode: e.target.value as CommentScheduleMode }, true)
                      }
                    >
                      {SCHEDULE_MODES.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {scheduleMode === 'interval' ? (
                    <div className="field-group">
                      <label className="field-label">
                        <span>التكرار كل (ساعات)</span>
                        <span className="field-hint">1 - 24 ساعة</span>
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={24}
                        className="input"
                        value={settings.scheduleIntervalHours || 6}
                        onChange={(e) =>
                          onUpdateSettings({ scheduleIntervalHours: Number(e.target.value) || 6 }, true)
                        }
                      />
                    </div>
                  ) : (
                    <div className="field-group">
                      <label className="field-label">وقت التشغيل</label>
                      <div style={{ display: 'flex', gap: 6 }} dir="ltr">
                        <select
                          className="input"
                          value={schedHour}
                          onChange={(e) =>
                            onUpdateSettings({ scheduleTime: `${e.target.value}:${schedMinute}` }, true)
                          }
                        >
                          {HOUR_OPTIONS.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                        <select
                          className="input"
                          value={schedMinute}
                          onChange={(e) =>
                            onUpdateSettings({ scheduleTime: `${schedHour}:${e.target.value}` }, true)
                          }
                        >
                          {minuteOptions.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}

                  {scheduleMode === 'once' && (
                    <div className="field-group">
                      <label className="field-label">تاريخ التشغيل المحدد</label>
                      <input
                        type="date"
                        className="input"
                        value={settings.scheduleDate || new Date().toISOString().slice(0, 10)}
                        onChange={(e) => onUpdateSettings({ scheduleDate: e.target.value }, true)}
                      />
                    </div>
                  )}

                  <div className="field-group">
                    <label className="field-label">
                      <span>عدد أيام الأتمتة</span>
                      <span className="field-hint">0 = مستمر دائماً</span>
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={365}
                      className="input"
                      value={settings.scheduleDurationDays || 0}
                      onChange={(e) => {
                        const days = Math.max(0, Number(e.target.value) || 0);
                        onUpdateSettings(
                          {
                            scheduleDurationDays: days,
                            scheduleStartDate: days > 0 ? new Date().toISOString().slice(0, 10) : null
                          },
                          true
                        );
                      }}
                    />
                  </div>
                </div>

                {durationInfo.totalDays > 0 && (
                  <div className="banner banner-info">
                    <Clock size={15} />
                    <span>
                      مدة الحملة: <strong>{durationInfo.totalDays} يوم</strong> · المتبقي:{' '}
                      <strong>{durationInfo.remainingDays} يوم</strong>
                      {durationInfo.endDateLabel ? ` (تنتهي في ${durationInfo.endDateLabel})` : ''}
                    </span>
                  </div>
                )}

                {/* Pacing & Safety */}
                <div className="friends-settings-grid">
                  <div className="field-group">
                    <label className="field-label">
                      <span>التعليقات في كل تشغيل</span>
                      <span className="field-hint">1 - 200</span>
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={200}
                      className="input"
                      value={settings.targetCountPerRun}
                      onChange={(e) =>
                        onUpdateSettings({ targetCountPerRun: Number(e.target.value) || 15 })
                      }
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">
                      <span>الحد اليومي الأقصى</span>
                      <span className="field-hint">1 - 500</span>
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      className="input"
                      value={settings.dailyLimit}
                      onChange={(e) =>
                        onUpdateSettings({ dailyLimit: Number(e.target.value) || 35 })
                      }
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">
                      <span>أقل انتظار بين تعليقين (ث)</span>
                    </label>
                    <input
                      type="number"
                      min={5}
                      max={120}
                      className="input"
                      value={settings.delayMinSeconds}
                      onChange={(e) =>
                        onUpdateSettings({ delayMinSeconds: Number(e.target.value) || 15 })
                      }
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">
                      <span>أقصى انتظار بين تعليقين (ث)</span>
                    </label>
                    <input
                      type="number"
                      min={5}
                      max={180}
                      className="input"
                      value={settings.delayMaxSeconds}
                      onChange={(e) =>
                        onUpdateSettings({ delayMaxSeconds: Number(e.target.value) || 30 })
                      }
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">
                      <span>استراحة بعد كل (تعليقات)</span>
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      className="input"
                      value={settings.breakAfterCount}
                      onChange={(e) =>
                        onUpdateSettings({ breakAfterCount: Number(e.target.value) || 0 })
                      }
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">
                      <span>مدة الاستراحة (ث)</span>
                    </label>
                    <input
                      type="number"
                      min={15}
                      max={1800}
                      className="input"
                      value={settings.breakDurationSeconds}
                      onChange={(e) =>
                        onUpdateSettings({ breakDurationSeconds: Number(e.target.value) || 120 })
                      }
                    />
                  </div>
                </div>

                <div className="friends-toggles-row">
                  <label className={`toggle-card ${settings.likeBeforeComment ? 'is-active' : ''}`}>
                    <input
                      type="checkbox"
                      checked={settings.likeBeforeComment}
                      onChange={(e) =>
                        onUpdateSettings({ likeBeforeComment: e.target.checked }, true)
                      }
                    />
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700 }}>
                        <Heart size={13} style={{ display: 'inline', marginLeft: 5 }} />
                        إعجاب قبل التعليق
                      </div>
                    </div>
                  </label>
                  <label className={`toggle-card ${settings.skipCommentedBefore ? 'is-active' : ''}`}>
                    <input
                      type="checkbox"
                      checked={settings.skipCommentedBefore}
                      onChange={(e) =>
                        onUpdateSettings({ skipCommentedBefore: e.target.checked }, true)
                      }
                    />
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700 }}>منع تكرار التعليق</div>
                    </div>
                  </label>
                  <label className={`toggle-card ${settings.skipSponsored ? 'is-active' : ''}`}>
                    <input
                      type="checkbox"
                      checked={settings.skipSponsored}
                      onChange={(e) =>
                        onUpdateSettings({ skipSponsored: e.target.checked }, true)
                      }
                    />
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700 }}>تخطي الممول والإعلانات</div>
                    </div>
                  </label>
                </div>

                <div className="friends-settings-grid">
                  <div className="field-group">
                    <label className="field-label">كلمات مفتاحية مطلوبة (اختياري)</label>
                    <input
                      type="text"
                      className="input"
                      value={settings.includeKeywords}
                      onChange={(e) => onUpdateSettings({ includeKeywords: e.target.value })}
                      placeholder="سياحة, سفر, عرض"
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">كلمات مستبعدة (اختياري)</label>
                    <input
                      type="text"
                      className="input"
                      value={settings.excludeKeywords}
                      onChange={(e) => onUpdateSettings({ excludeKeywords: e.target.value })}
                      placeholder="ممنوع, إعلان"
                    />
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* Right Control Column */}
          <div className="col-side">
            <section className="card">
              <div className="card-header">
                <div className="card-title-group">
                  <span className="step-badge">
                    <Zap size={14} />
                  </span>
                  <div>
                    <h2 className="card-title">محرك التعليقات التلقائي</h2>
                    <p className="card-desc">تحكم مباشر في التشغيل والإيقاف المؤقت.</p>
                  </div>
                </div>
                <span className={`status-badge ${isCommenting ? 'is-running' : 'is-neutral'}`}>
                  {effectiveCommentsStatus}
                </span>
              </div>

              <div className="card-body">
                {runtime.safetyAlert && (
                  <div className="banner banner-danger">
                    <div className="banner-title">
                      <ShieldAlert size={15} />
                      <span>تم الإيقاف الاحترازي للحماية</span>
                    </div>
                    <div>{runtime.safetyAlert}</div>
                  </div>
                )}

                {isCampaignRunningParallel && (
                  <div className="banner banner-info">
                    <div className="banner-title">
                      <Shuffle size={15} />
                      <span>تشغيل متوازٍ مع حملة النشر</span>
                    </div>
                  </div>
                )}

                <div className="action-bar">
                  {!isCommenting ? (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={onStartComments}
                      disabled={!canStart}
                    >
                      <Play size={15} />
                      <span>بدء أتمتة التعليقات</span>
                    </button>
                  ) : isPausedComments ? (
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

                  {isCommenting && (
                    <button type="button" className="btn btn-danger" onClick={onStop}>
                      <Square size={14} />
                      <span>إيقاف</span>
                    </button>
                  )}

                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setSubView('workflow')}
                  >
                    <Workflow size={14} />
                    <span>فتح المصمم</span>
                  </button>
                </div>

                {!canStart && !isCommenting && (
                  <div className="banner banner-warn">
                    <AlertTriangle size={15} />
                    <span>
                      {configuredTargetCount === 0
                        ? 'أضف رابطاً أو اختر مجموعة في البطاقة (1).'
                        : 'أضف قالب تعليق واحد على الأقل.'}
                    </span>
                  </div>
                )}

                {/* Progress */}
                <div>
                  <div className="progress-meta">
                    <span>تقدم التشغيل الحالي</span>
                    <span>
                      {runState.sent} / {runState.target} ({runPct}%)
                    </span>
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${runPct}%` }} />
                  </div>
                </div>

                {/* Live Stepper */}
                <div className="stepper">
                  {COMMENT_STEPS.map((step, idx) => {
                    const isActive = isCommenting && activeStepIdx === idx;
                    const isDone = isCommenting && activeStepIdx > idx;
                    return (
                      <div
                        key={step.key}
                        className={`step-item ${isActive ? 'is-active' : ''} ${isDone ? 'is-done' : ''}`}
                      >
                        <div className="step-dot">{isDone ? '✓' : idx + 1}</div>
                        <div className="step-label">{step.label}</div>
                      </div>
                    );
                  })}
                </div>

                {(effectiveCommentsStatus === 'comments_break' || commentsCountdown !== null) && (
                  <div className="banner banner-info">
                    <Coffee size={15} />
                    <span>
                      {effectiveCommentsStatus === 'comments_break'
                        ? `استراحة بشرية: ${commentsCountdown ?? 0}ث متبقية...`
                        : `الانتظار: ${commentsCountdown}ث`}
                    </span>
                  </div>
                )}
              </div>
            </section>

            <BrowserPreviewCard
              runtime={runtime}
              busyBrowser={busyBrowser}
              onLaunchBrowser={onLaunchBrowser}
            />

            <section className="card">
              <div className="card-header">
                <div className="card-title-group">
                  <span className="step-badge">
                    <RotateCcw size={13} />
                  </span>
                  <div>
                    <h2 className="card-title">السجل المباشر</h2>
                  </div>
                </div>
              </div>
              <div className="card-body">
                {visibleLogs.length === 0 ? (
                  <div className="field-hint">لا توجد سجلات نشاط حالياً.</div>
                ) : (
                  <div className="log-list">
                    {visibleLogs.map((log) => (
                      <div key={log.id} className={`log-item is-${log.level}`}>
                        <span className="log-time">
                          {new Date(log.timestamp).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit'
                          })}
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
