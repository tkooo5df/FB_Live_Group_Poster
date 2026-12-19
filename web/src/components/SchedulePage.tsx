import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Film,
  Play,
  Plus,
  RefreshCw,
  Share2,
  Sparkles,
  Timer,
  Trash2,
  X
} from 'lucide-react';
import { api } from '../api';
import type {
  AppSnapshot,
  MediaAsset,
  ScheduledPostItem,
  ScheduledPostStatus,
  SocialAutomationSettings
} from '../types';

interface SchedulePageProps {
  snapshot: AppSnapshot | null;
  onRefresh: () => void;
  mediaList?: MediaAsset[];
  socialSettings?: SocialAutomationSettings;
}

export function SchedulePage({
  snapshot,
  onRefresh,
  mediaList = [],
  socialSettings
}: SchedulePageProps) {
  const currentWsId = snapshot?.workspaces?.activeId || 'default';
  const queue: ScheduledPostItem[] = snapshot?.store?.social?.scheduleQueue || [];
  const scheduleEnabled = snapshot?.store?.social?.settings?.scheduleEnabled !== false;

  // Tabs for Queue list: 'pending' | 'completed' | 'all'
  const [activeFilter, setActiveFilter] = useState<'pending' | 'completed' | 'all'>('pending');

  // Calendar state
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);

  // Modal State for adding new scheduled post
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newDate, setNewDate] = useState(() => {
    const d = new Date();
    return d.toISOString().split('T')[0];
  });
  const [newTime, setNewTime] = useState(() => {
    const d = new Date(Date.now() + 30 * 60 * 1000);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  });
  const [newCaption, setNewCaption] = useState(
    socialSettings?.omniCaption || socialSettings?.caption || ''
  );
  const [selectedPlatforms, setSelectedPlatforms] = useState<Record<string, boolean>>({
    insta_fb: true,
    tiktok: true,
    instagram: false,
    facebook: false
  });
  const [selectedMediaFile, setSelectedMediaFile] = useState<string>(
    mediaList[0]?.filename || ''
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');

  // Live countdown ticker to next scheduled post (ticks every second)
  const [nowMs, setNowMs] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Compute next pending job
  const pendingJobs = useMemo(() => {
    return queue
      .filter((item) => item.status === 'pending')
      .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());
  }, [queue]);

  const completedJobs = useMemo(() => {
    return queue
      .filter((item) => item.status === 'completed')
      .sort((a, b) => new Date(b.executedAt || b.scheduledAt).getTime() - new Date(a.executedAt || a.scheduledAt).getTime());
  }, [queue]);

  const nextJob = pendingJobs[0] || null;

  // Filtered queue according to selected tab and selected calendar day
  const displayedJobs = useMemo(() => {
    let list = queue;
    if (activeFilter === 'pending') {
      list = pendingJobs;
    } else if (activeFilter === 'completed') {
      list = completedJobs;
    }
    if (selectedDayKey) {
      list = list.filter((j) => {
        try {
          const key = new Date(j.scheduledAt).toISOString().split('T')[0];
          return key === selectedDayKey;
        } catch {
          return false;
        }
      });
    }
    return list;
  }, [queue, activeFilter, pendingJobs, completedJobs, selectedDayKey]);

  // Master Scheduler Toggle
  const handleToggleMasterScheduler = async () => {
    try {
      setActionError('');
      await api.toggleAutoScheduler(!scheduleEnabled);
      setActionSuccess(
        !scheduleEnabled
          ? 'تم تفعيل المجدول الآلي بنجاح — سيتم النشر تلقائياً فور اقتراب المواعيد.'
          : 'تم إيقاف المجدول الآلي مؤقتاً.'
      );
      setTimeout(() => setActionSuccess(''), 4000);
      onRefresh();
    } catch (err: any) {
      setActionError(err.message || 'فشل تغيير حالة المجدول');
    }
  };

  // Immediate Publish Now action
  const handlePublishNow = async (id: string) => {
    if (!confirm('هل تريد نشر هذا المنشور المجدول الآن مباشرة عبر المتصفح؟')) return;
    try {
      setActionError('');
      await api.publishScheduledPostNow(id);
      setActionSuccess('بدأت عملية النشر الفوري بنجاح!');
      setTimeout(() => setActionSuccess(''), 4000);
      onRefresh();
    } catch (err: any) {
      setActionError(err.message || 'فشل النشر الفوري للمنشور');
    }
  };

  // Cancel / Delete scheduled post
  const handleDeletePost = async (id: string) => {
    if (!confirm('هل أنت متأكد من حذف هذا الموعد من الأجندة؟')) return;
    try {
      setActionError('');
      await api.deleteScheduledPost(id);
      setActionSuccess('تم حذف المنشور المجدول من الأجندة.');
      setTimeout(() => setActionSuccess(''), 3000);
      onRefresh();
    } catch (err: any) {
      setActionError(err.message || 'فشل حذف المنشور');
    }
  };

  // Quick preset button click in modal
  const applyPreset = (minutesFromNow: number) => {
    const target = new Date(Date.now() + minutesFromNow * 60 * 1000);
    setNewDate(target.toISOString().split('T')[0]);
    setNewTime(
      `${String(target.getHours()).padStart(2, '0')}:${String(target.getMinutes()).padStart(2, '0')}`
    );
  };

  const applyAbsolutePreset = (targetHours: number, addDays: number = 0) => {
    const target = new Date();
    target.setDate(target.getDate() + addDays);
    target.setHours(targetHours, 0, 0, 0);
    // If target has passed today, move to tomorrow
    if (target.getTime() <= Date.now()) {
      target.setDate(target.getDate() + 1);
    }
    setNewDate(target.toISOString().split('T')[0]);
    setNewTime(`${String(targetHours).padStart(2, '0')}:00`);
  };

  // Submit new schedule
  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError('');
    setIsSubmitting(true);
    try {
      const [hh, mm] = newTime.split(':').map(Number);
      const [year, month, day] = newDate.split('-').map(Number);
      const scheduledDate = new Date(year, month - 1, day, hh, mm, 0);

      if (isNaN(scheduledDate.getTime())) {
        throw new Error('يرجى تحديد تاريخ وساعة صالحة.');
      }
      if (scheduledDate.getTime() <= Date.now() - 60000) {
        throw new Error('تاريخ الموعد المحدد في الماضي! يرجى اختيار موعد قادم.');
      }

      const destinations: ('tiktok' | 'instagram' | 'facebook' | 'insta_fb')[] = [];
      if (selectedPlatforms.tiktok) destinations.push('tiktok');
      if (selectedPlatforms.instagram) destinations.push('instagram');
      if (selectedPlatforms.facebook) destinations.push('facebook');
      if (selectedPlatforms.insta_fb) destinations.push('insta_fb');

      if (destinations.length === 0) {
        throw new Error('يرجى تحديد منصة واحدة على الأقل للنشر.');
      }

      await api.addScheduledPost({
        workspaceId: currentWsId,
        scheduledAt: scheduledDate.toISOString(),
        caption: newCaption.trim(),
        destinations,
        mediaNames: selectedMediaFile ? [selectedMediaFile] : []
      });

      setIsAddModalOpen(false);
      setActionSuccess('تمت إضافة المنشور للأجندة بنجاح وسيتم نشره تلقائياً في الموعد المحدد!');
      setTimeout(() => setActionSuccess(''), 5000);
      onRefresh();
    } catch (err: any) {
      setActionError(err.message || 'فشل حفظ الموعد في الأجندة');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Calendar rendering helpers
  const calendarDays = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDay = new Date(year, month, 1).getDay(); // 0 = Sun
    const totalDays = new Date(year, month + 1, 0).getDate();

    // Map scheduled dates to counts
    const dateCounts: Record<string, { count: number; items: ScheduledPostItem[] }> = {};
    for (const item of queue) {
      try {
        const k = new Date(item.scheduledAt).toISOString().split('T')[0];
        if (!dateCounts[k]) dateCounts[k] = { count: 0, items: [] };
        dateCounts[k].count++;
        dateCounts[k].items.push(item);
      } catch {}
    }

    const cells: {
      dayNum: number | null;
      dateKey: string | null;
      isToday: boolean;
      postCount: number;
      hasPending: boolean;
      hasCompleted: boolean;
    }[] = [];

    // Empty cells before first day
    for (let i = 0; i < firstDay; i++) {
      cells.push({
        dayNum: null,
        dateKey: null,
        isToday: false,
        postCount: 0,
        hasPending: false,
        hasCompleted: false
      });
    }

    const todayStr = new Date().toISOString().split('T')[0];
    for (let d = 1; d <= totalDays; d++) {
      const dateKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const entry = dateCounts[dateKey];
      const hasPending = Boolean(entry?.items.some((i) => i.status === 'pending'));
      const hasCompleted = Boolean(entry?.items.some((i) => i.status === 'completed'));
      cells.push({
        dayNum: d,
        dateKey,
        isToday: dateKey === todayStr,
        postCount: entry?.count || 0,
        hasPending,
        hasCompleted
      });
    }

    return cells;
  }, [calendarMonth, queue]);

  const monthName = calendarMonth.toLocaleString('ar-EG', { month: 'long', year: 'numeric' });

  // Format countdown string for next job
  const formatCountdown = (targetIso: string) => {
    const diff = new Date(targetIso).getTime() - nowMs;
    if (diff <= 0) return { label: 'حالي أو جاري التنفيذ الآن!', urgent: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
    const days = Math.floor(diff / (24 * 3600 * 1000));
    const hours = Math.floor((diff % (24 * 3600 * 1000)) / (3600 * 1000));
    const minutes = Math.floor((diff % (3600 * 1000)) / (60 * 1000));
    const seconds = Math.floor((diff % (60 * 1000)) / 1000);
    return {
      label: `${days > 0 ? `${days}d ` : ''}${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`,
      urgent: diff < 30 * 60 * 1000,
      days,
      hours,
      minutes,
      seconds
    };
  };

  return (
    <div className="flow-page-root" style={{ padding: '24px 20px', maxWidth: 1280, margin: '0 auto' }}>
      {/* Notifications */}
      {actionSuccess && (
        <div
          style={{
            padding: '12px 16px',
            marginBottom: 16,
            borderRadius: 12,
            background: 'rgba(16, 185, 129, 0.15)',
            border: '1px solid rgba(16, 185, 129, 0.4)',
            color: '#10b981',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            fontSize: 14,
            fontWeight: 600
          }}
        >
          <CheckCircle2 size={18} />
          <span>{actionSuccess}</span>
        </div>
      )}
      {actionError && (
        <div
          style={{
            padding: '12px 16px',
            marginBottom: 16,
            borderRadius: 12,
            background: 'rgba(239, 68, 68, 0.15)',
            border: '1px solid rgba(239, 68, 68, 0.4)',
            color: '#ef4444',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            fontSize: 14,
            fontWeight: 600
          }}
        >
          <AlertCircle size={18} />
          <span>{actionError}</span>
        </div>
      )}

      {/* Page Header */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
          marginBottom: 24
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 14,
              background: 'linear-gradient(135deg, #8b5cf6 0%, #6366f1 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              boxShadow: '0 8px 20px rgba(99, 102, 241, 0.35)'
            }}
          >
            <Calendar size={26} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <h1 style={{ fontSize: 22, fontWeight: 800, margin: 0, color: 'var(--text-primary)' }}>
                الأجندة والمؤقت الذكي
              </h1>
              <span
                style={{
                  fontSize: 12,
                  padding: '2px 8px',
                  borderRadius: 20,
                  background: 'rgba(139, 92, 246, 0.15)',
                  color: '#8b5cf6',
                  fontWeight: 700
                }}
              >
                Smart Agenda
              </span>
            </div>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
              جدولة المنشورات وتحديد ساعات النشر التلقائي عبر المنصات مع مراقبة المواعيد الحية
            </p>
          </div>
        </div>

        {/* Master Control & Add Button */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {/* Master Auto-Publish Switch */}
          <div
            onClick={handleToggleMasterScheduler}
            style={{
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '8px 16px',
              borderRadius: 30,
              background: scheduleEnabled ? 'rgba(16, 185, 129, 0.12)' : 'var(--bg-surface-subtle)',
              border: `1.5px solid ${scheduleEnabled ? 'rgba(16, 185, 129, 0.5)' : 'var(--border-subtle)'}`,
              transition: 'all 0.2s ease'
            }}
            title="انقر لتفعيل أو إيقاف تنفيذ المواعيد المجدولة تلقائياً"
          >
            <span
              style={{
                width: 10,
                height: 10,
                borderRadius: '50%',
                background: scheduleEnabled ? '#10b981' : '#9ca3af',
                boxShadow: scheduleEnabled ? '0 0 8px #10b981' : 'none'
              }}
            />
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span style={{ fontSize: 12.5, fontWeight: 700, color: scheduleEnabled ? '#10b981' : 'var(--text-secondary)' }}>
                {scheduleEnabled ? 'المجدول الآلي: شغال ومفعّل' : 'المجدول الآلي: متوقف مؤقتاً'}
              </span>
              <span style={{ fontSize: 10, color: 'var(--text-secondary)' }}>
                {scheduleEnabled ? 'النشر يتم مباشرة عند اقتراب الموعد' : 'لن يتم النشر تلقائياً'}
              </span>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setIsAddModalOpen(true)}
            style={{
              borderRadius: 24,
              padding: '9px 18px',
              fontSize: 13,
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              background: 'linear-gradient(135deg, #8b5cf6 0%, #6366f1 100%)',
              border: 'none',
              boxShadow: '0 4px 14px rgba(99, 102, 241, 0.4)'
            }}
          >
            <Plus size={16} />
            <span>إضافة موعد جديد</span>
          </button>
        </div>
      </div>

      {/* Live Next Run Hero Banner */}
      {nextJob ? (
        (() => {
          const cd = formatCountdown(nextJob.scheduledAt);
          const scheduledD = new Date(nextJob.scheduledAt);
          return (
            <div
              style={{
                marginBottom: 24,
                padding: '20px 24px',
                borderRadius: 18,
                background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.12) 0%, rgba(139, 92, 246, 0.08) 100%)',
                border: '1.5px solid rgba(99, 102, 241, 0.35)',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 20
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                <div
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: 14,
                    background: cd.urgent
                      ? 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)'
                      : 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#fff',
                    boxShadow: '0 6px 16px rgba(99, 102, 241, 0.3)'
                  }}
                >
                  <Timer size={28} />
                </div>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 800,
                        textTransform: 'uppercase',
                        padding: '2px 8px',
                        borderRadius: 6,
                        background: cd.urgent ? 'rgba(245, 158, 11, 0.2)' : 'rgba(99, 102, 241, 0.2)',
                        color: cd.urgent ? '#f59e0b' : '#6366f1'
                      }}
                    >
                      {cd.urgent ? '⚡ الموعد اقترب جداً' : '⏱️ المنشور القادم التالي'}
                    </span>
                    <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                      {scheduledD.toLocaleDateString('ar-EG', { weekday: 'short', month: 'short', day: 'numeric' })} في تمام الساعة{' '}
                      <b>{scheduledD.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}</b>
                    </span>
                  </div>
                  <h3 style={{ margin: '6px 0 0', fontSize: 18, fontWeight: 800, color: 'var(--text-primary)' }}>
                    {nextJob.caption ? `"${nextJob.caption.slice(0, 70)}..."` : '(بدون كابشن)'}
                  </h3>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
                    {nextJob.destinations.map((d) => (
                      <span
                        key={d}
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: 12,
                          background:
                            d === 'insta_fb'
                              ? 'linear-gradient(135deg, #8b5cf6, #ec4899)'
                              : d === 'tiktok'
                                ? '#000'
                                : '#1877f2',
                          color: '#fff'
                        }}
                      >
                        {d === 'insta_fb' ? '📸⚡👤 INSTA + FB' : d.toUpperCase()}
                      </span>
                    ))}
                    {nextJob.mediaNames?.[0] && (
                      <span style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <Film size={13} />
                        {nextJob.mediaNames[0]}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Countdown Clocks & Quick Action */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div style={{ display: 'flex', gap: 6 }}>
                  <div
                    style={{
                      background: 'var(--bg-card)',
                      borderRadius: 10,
                      padding: '8px 12px',
                      textAlign: 'center',
                      minWidth: 50,
                      border: '1px solid var(--border-subtle)'
                    }}
                  >
                    <span style={{ fontSize: 20, fontWeight: 800, color: 'var(--text-primary)', display: 'block', lineHeight: 1 }}>
                      {String(cd.hours).padStart(2, '0')}
                    </span>
                    <span style={{ fontSize: 10, color: 'var(--text-secondary)' }}>ساعة</span>
                  </div>
                  <div
                    style={{
                      background: 'var(--bg-card)',
                      borderRadius: 10,
                      padding: '8px 12px',
                      textAlign: 'center',
                      minWidth: 50,
                      border: '1px solid var(--border-subtle)'
                    }}
                  >
                    <span style={{ fontSize: 20, fontWeight: 800, color: 'var(--text-primary)', display: 'block', lineHeight: 1 }}>
                      {String(cd.minutes).padStart(2, '0')}
                    </span>
                    <span style={{ fontSize: 10, color: 'var(--text-secondary)' }}>دقيقة</span>
                  </div>
                  <div
                    style={{
                      background: 'var(--bg-card)',
                      borderRadius: 10,
                      padding: '8px 12px',
                      textAlign: 'center',
                      minWidth: 50,
                      border: '1px solid var(--border-subtle)'
                    }}
                  >
                    <span
                      style={{
                        fontSize: 20,
                        fontWeight: 800,
                        color: cd.urgent ? '#f59e0b' : 'var(--brand-primary)',
                        display: 'block',
                        lineHeight: 1
                      }}
                    >
                      {String(cd.seconds).padStart(2, '0')}
                    </span>
                    <span style={{ fontSize: 10, color: 'var(--text-secondary)' }}>ثانية</span>
                  </div>
                </div>

                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => handlePublishNow(nextJob.id)}
                  style={{
                    borderRadius: 20,
                    padding: '8px 14px',
                    fontSize: 12.5,
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    background: '#10b981',
                    border: 'none',
                    color: '#fff'
                  }}
                  title="نشر المنشور فوراً الآن دون انتظار الموعد"
                >
                  <Play size={13} fill="#fff" />
                  <span>نشر الآن</span>
                </button>
              </div>
            </div>
          );
        })()
      ) : (
        <div
          style={{
            marginBottom: 24,
            padding: '16px 20px',
            borderRadius: 14,
            background: 'var(--bg-surface-subtle)',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: 10,
                background: 'rgba(139, 92, 246, 0.15)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#8b5cf6'
              }}
            >
              <Clock size={20} />
            </div>
            <div>
              <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>
                الأجندة جاهزة — لا توجد منشورات مجدولة قيد الانتظار حالياً
              </span>
              <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--text-secondary)' }}>
                أضف موعداً لنشر الفيديو في ساعة محددة أو استخدم بوت التلغرام لاختيار توقيت النشر.
              </p>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-outline"
            onClick={() => setIsAddModalOpen(true)}
            style={{ borderRadius: 20, fontSize: 12.5 }}
          >
            <Plus size={14} />
            <span>جدولة منشور</span>
          </button>
        </div>
      )}

      {/* Main Grid: Calendar on Left/Top, Queue on Right */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(320px, 420px) 1fr',
          gap: 24,
          alignItems: 'start'
        }}
      >
        {/* Left Column: Visual Calendar (شكل الأجندة) */}
        <div
          style={{
            background: 'var(--bg-card)',
            borderRadius: 18,
            border: '1px solid var(--border-subtle)',
            padding: 20,
            boxShadow: 'var(--shadow-sm)'
          }}
        >
          {/* Calendar Month Header */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 16
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Calendar size={18} color="var(--brand-primary)" />
              <h2 style={{ fontSize: 16, fontWeight: 800, margin: 0, color: 'var(--text-primary)' }}>
                {monthName}
              </h2>
            </div>
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                type="button"
                className="btn btn-icon btn-sm"
                onClick={() =>
                  setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1))
                }
                title="الشهر السابق"
              >
                <ChevronRight size={16} />
              </button>
              <button
                type="button"
                className="btn btn-icon btn-sm"
                onClick={() =>
                  setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1))
                }
                title="الشهر القادم"
              >
                <ChevronLeft size={16} />
              </button>
            </div>
          </div>

          {/* Weekday headers */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(7, 1fr)',
              textAlign: 'center',
              fontSize: 11,
              fontWeight: 700,
              color: 'var(--text-secondary)',
              marginBottom: 8
            }}
          >
            <span>أحد</span>
            <span>اثنين</span>
            <span>ثلاثاء</span>
            <span>أربعاء</span>
            <span>خميس</span>
            <span>جمعة</span>
            <span>سبت</span>
          </div>

          {/* Days Grid */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(7, 1fr)',
              gap: 6
            }}
          >
            {calendarDays.map((cell, idx) => {
              if (cell.dayNum === null) {
                return <div key={`empty-${idx}`} style={{ height: 42 }} />;
              }
              const isSelected = selectedDayKey === cell.dateKey;
              return (
                <div
                  key={cell.dateKey}
                  onClick={() => {
                    if (isSelected) {
                      setSelectedDayKey(null);
                    } else if (cell.dateKey) {
                      setSelectedDayKey(cell.dateKey);
                    }
                  }}
                  style={{
                    height: 46,
                    borderRadius: 10,
                    border: isSelected
                      ? '2px solid var(--brand-primary)'
                      : cell.isToday
                        ? '1.5px solid rgba(99, 102, 241, 0.4)'
                        : '1px solid var(--border-subtle)',
                    background: isSelected
                      ? 'rgba(99, 102, 241, 0.15)'
                      : cell.isToday
                        ? 'rgba(99, 102, 241, 0.06)'
                        : 'var(--bg-surface-subtle)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    position: 'relative',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <span
                    style={{
                      fontSize: 12.5,
                      fontWeight: cell.isToday || isSelected ? 800 : 600,
                      color: cell.isToday ? 'var(--brand-primary)' : 'var(--text-primary)'
                    }}
                  >
                    {cell.dayNum}
                  </span>
                  {cell.postCount > 0 && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 3, marginTop: 2 }}>
                      <span
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: '50%',
                          background: cell.hasPending ? '#10b981' : '#6366f1'
                        }}
                      />
                      <span style={{ fontSize: 9.5, fontWeight: 800, color: cell.hasPending ? '#10b981' : '#6366f1' }}>
                        {cell.postCount}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {selectedDayKey && (
            <div
              style={{
                marginTop: 14,
                padding: '8px 12px',
                borderRadius: 8,
                background: 'rgba(99, 102, 241, 0.08)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: 12
              }}
            >
              <span>
                تصفية حسب اليوم: <b>{selectedDayKey}</b>
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setSelectedDayKey(null)}
                style={{ padding: '2px 8px', fontSize: 11 }}
              >
                عرض الكل
              </button>
            </div>
          )}
        </div>

        {/* Right Column: Scheduled Posts Queue & History */}
        <div
          style={{
            background: 'var(--bg-card)',
            borderRadius: 18,
            border: '1px solid var(--border-subtle)',
            padding: 20,
            boxShadow: 'var(--shadow-sm)'
          }}
        >
          {/* Header & Filter Tabs */}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              marginBottom: 18,
              borderBottom: '1px solid var(--border-subtle)',
              paddingBottom: 14
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Clock size={18} color="var(--brand-primary)" />
              <h2 style={{ fontSize: 16, fontWeight: 800, margin: 0, color: 'var(--text-primary)' }}>
                قائمة المواعيد وجدول النشر
              </h2>
            </div>

            {/* Filter Pills */}
            <div style={{ display: 'flex', gap: 6, background: 'var(--bg-surface-subtle)', padding: 3, borderRadius: 20 }}>
              <button
                type="button"
                onClick={() => setActiveFilter('pending')}
                style={{
                  border: 'none',
                  borderRadius: 16,
                  padding: '5px 12px',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  background: activeFilter === 'pending' ? 'var(--brand-primary)' : 'transparent',
                  color: activeFilter === 'pending' ? '#fff' : 'var(--text-secondary)'
                }}
              >
                المجدولة القادمة ({pendingJobs.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveFilter('completed')}
                style={{
                  border: 'none',
                  borderRadius: 16,
                  padding: '5px 12px',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  background: activeFilter === 'completed' ? 'var(--brand-primary)' : 'transparent',
                  color: activeFilter === 'completed' ? '#fff' : 'var(--text-secondary)'
                }}
              >
                المنفذة بنجاح ({completedJobs.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveFilter('all')}
                style={{
                  border: 'none',
                  borderRadius: 16,
                  padding: '5px 12px',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  background: activeFilter === 'all' ? 'var(--brand-primary)' : 'transparent',
                  color: activeFilter === 'all' ? '#fff' : 'var(--text-secondary)'
                }}
              >
                الكل ({queue.length})
              </button>
            </div>
          </div>

          {/* List of Scheduled Posts */}
          {displayedJobs.length === 0 ? (
            <div
              style={{
                padding: '48px 20px',
                textAlign: 'center',
                color: 'var(--text-secondary)'
              }}
            >
              <Calendar size={40} style={{ opacity: 0.35, marginBottom: 12 }} />
              <p style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>
                {activeFilter === 'pending'
                  ? 'لا توجد منشورات قادمة مجدولة حالياً.'
                  : activeFilter === 'completed'
                    ? 'لم يتم تسجيل أي عمليات نشر سابقة من الأجندة بعد.'
                    : 'القائمة فارغة.'}
              </p>
              <p style={{ margin: '6px 0 0', fontSize: 12 }}>
                اضغط على زر "إضافة موعد جديد" في الأعلى لجدولة منشورك القادم.
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {displayedJobs.map((item) => {
                const isPending = item.status === 'pending';
                const isCompleted = item.status === 'completed';
                const isPublishing = item.status === 'publishing';
                const d = new Date(item.scheduledAt);
                const dateText = d.toLocaleString('ar-EG', {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit'
                });

                return (
                  <div
                    key={item.id}
                    style={{
                      borderRadius: 14,
                      border: '1px solid var(--border-subtle)',
                      background: isPublishing
                        ? 'rgba(99, 102, 241, 0.08)'
                        : isCompleted
                          ? 'rgba(16, 185, 129, 0.04)'
                          : 'var(--bg-surface-subtle)',
                      padding: 16,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 800,
                            padding: '3px 9px',
                            borderRadius: 12,
                            background: isPublishing
                              ? '#6366f1'
                              : isCompleted
                                ? '#10b981'
                                : item.status === 'failed'
                                  ? '#ef4444'
                                  : 'rgba(99, 102, 241, 0.2)',
                            color: isPublishing || isCompleted || item.status === 'failed' ? '#fff' : '#6366f1'
                          }}
                        >
                          {isPublishing
                            ? '⏳ جاري النشر الآن'
                            : isCompleted
                              ? '✓ مكتمل'
                              : item.status === 'failed'
                                ? '✗ فشل النشر'
                                : item.status === 'cancelled'
                                  ? 'ملغي'
                                  : 'قيد الانتظار'}
                        </span>
                        <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>
                          {dateText}
                        </span>
                        {item.source === 'telegram' && (
                          <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 8, background: 'rgba(0, 136, 204, 0.15)', color: '#0088cc', fontWeight: 700 }}>
                            بوت التلغرام
                          </span>
                        )}
                      </div>

                      {/* Action buttons */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {isPending && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => handlePublishNow(item.id)}
                            style={{
                              fontSize: 11.5,
                              padding: '4px 10px',
                              borderRadius: 14,
                              background: 'rgba(16, 185, 129, 0.15)',
                              color: '#10b981',
                              border: '1px solid rgba(16, 185, 129, 0.3)'
                            }}
                            title="نشر الآن فوراً"
                          >
                            <Play size={12} />
                            <span>نشر الآن</span>
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-icon btn-sm"
                          onClick={() => handleDeletePost(item.id)}
                          style={{ color: '#ef4444' }}
                          title="حذف الموعد"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    {/* Caption Preview */}
                    <div style={{ fontSize: 13, color: 'var(--text-primary)', lineHeight: 1.4 }}>
                      {item.caption ? item.caption : <i style={{ color: 'var(--text-secondary)' }}>(بدون كابشن)</i>}
                    </div>

                    {/* Platforms & Media Footer */}
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontSize: 11 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {item.destinations.map((d) => (
                          <span
                            key={d}
                            style={{
                              padding: '2px 7px',
                              borderRadius: 8,
                              background:
                                d === 'insta_fb'
                                  ? 'linear-gradient(135deg, #8b5cf6, #ec4899)'
                                  : d === 'tiktok'
                                    ? '#000'
                                    : '#1877f2',
                              color: '#fff',
                              fontWeight: 700
                            }}
                          >
                            {d === 'insta_fb' ? '📸⚡👤 INSTA + FB' : d.toUpperCase()}
                          </span>
                        ))}
                        {item.mediaNames?.[0] && (
                          <span style={{ color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <Film size={12} />
                            {item.mediaNames[0]}
                          </span>
                        )}
                      </div>

                      {item.postUrl && (
                        <a
                          href={item.postUrl}
                          target="_blank"
                          rel="noreferrer"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--brand-primary)', fontWeight: 600 }}
                        >
                          <span>عرض المنشور</span>
                          <ExternalLink size={11} />
                        </a>
                      )}
                      {item.error && (
                        <span style={{ color: '#ef4444', fontWeight: 600 }}>
                          خطأ: {item.error}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Add New Scheduled Post Modal */}
      {isAddModalOpen && (
        <div className="modal-backdrop" onClick={() => setIsAddModalOpen(false)}>
          <div
            className="modal-card"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 560, padding: 24, borderRadius: 20 }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 10,
                    background: 'linear-gradient(135deg, #8b5cf6, #6366f1)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#fff'
                  }}
                >
                  <Plus size={20} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>جدولة منشور في الأجندة</h3>
                  <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    حدد تاريخ وساعة النشر والمنصات المستهدفة
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-icon"
                onClick={() => setIsAddModalOpen(false)}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateSchedule}>
              {/* Quick Presets */}
              <div style={{ marginBottom: 16 }}>
                <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: 8 }}>
                  ⚡ مواعيد سريعة جاهزة:
                </label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => applyPreset(15)}>
                    +15 دقيقة
                  </button>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => applyPreset(30)}>
                    +30 دقيقة
                  </button>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => applyPreset(60)}>
                    +1 ساعة
                  </button>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => applyPreset(180)}>
                    +3 ساعات
                  </button>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => applyAbsolutePreset(20, 0)}>
                    🌙 الليلة 20:00
                  </button>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => applyAbsolutePreset(10, 1)}>
                    🌅 غداً 10:00
                  </button>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => applyAbsolutePreset(18, 1)}>
                    🌇 غداً 18:00
                  </button>
                </div>
              </div>

              {/* Date & Time Input */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 6 }}>
                    📅 تاريخ النشر:
                  </label>
                  <input
                    type="date"
                    className="input"
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    required
                    style={{ width: '100%' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 6 }}>
                    ⏰ ساعة النشر:
                  </label>
                  <input
                    type="time"
                    className="input"
                    value={newTime}
                    onChange={(e) => setNewTime(e.target.value)}
                    required
                    style={{ width: '100%' }}
                  />
                </div>
              </div>

              {/* Target Platforms */}
              <div style={{ marginBottom: 16 }}>
                <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 8 }}>
                  🌐 المنصات المستهدفة:
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '8px 12px',
                      borderRadius: 10,
                      background: selectedPlatforms.insta_fb ? 'rgba(139, 92, 246, 0.15)' : 'var(--bg-surface-subtle)',
                      border: `1px solid ${selectedPlatforms.insta_fb ? '#8b5cf6' : 'var(--border-subtle)'}`,
                      cursor: 'pointer',
                      fontSize: 12.5,
                      fontWeight: 700
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(selectedPlatforms.insta_fb)}
                      onChange={(e) => setSelectedPlatforms({ ...selectedPlatforms, insta_fb: e.target.checked })}
                    />
                    <span>📸⚡👤 INSTA + FB</span>
                  </label>

                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '8px 12px',
                      borderRadius: 10,
                      background: selectedPlatforms.tiktok ? 'rgba(0, 0, 0, 0.08)' : 'var(--bg-surface-subtle)',
                      border: `1px solid ${selectedPlatforms.tiktok ? '#000' : 'var(--border-subtle)'}`,
                      cursor: 'pointer',
                      fontSize: 12.5,
                      fontWeight: 700
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(selectedPlatforms.tiktok)}
                      onChange={(e) => setSelectedPlatforms({ ...selectedPlatforms, tiktok: e.target.checked })}
                    />
                    <span>🎵 TikTok Studio</span>
                  </label>

                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '8px 12px',
                      borderRadius: 10,
                      background: selectedPlatforms.instagram ? 'rgba(236, 72, 153, 0.12)' : 'var(--bg-surface-subtle)',
                      border: `1px solid ${selectedPlatforms.instagram ? '#ec4899' : 'var(--border-subtle)'}`,
                      cursor: 'pointer',
                      fontSize: 12.5,
                      fontWeight: 700
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(selectedPlatforms.instagram)}
                      onChange={(e) => setSelectedPlatforms({ ...selectedPlatforms, instagram: e.target.checked })}
                    />
                    <span>📸 Instagram Reel</span>
                  </label>

                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '8px 12px',
                      borderRadius: 10,
                      background: selectedPlatforms.facebook ? 'rgba(24, 119, 242, 0.12)' : 'var(--bg-surface-subtle)',
                      border: `1px solid ${selectedPlatforms.facebook ? '#1877f2' : 'var(--border-subtle)'}`,
                      cursor: 'pointer',
                      fontSize: 12.5,
                      fontWeight: 700
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(selectedPlatforms.facebook)}
                      onChange={(e) => setSelectedPlatforms({ ...selectedPlatforms, facebook: e.target.checked })}
                    />
                    <span>👤 Facebook Profile</span>
                  </label>
                </div>
              </div>

              {/* Media Selection */}
              <div style={{ marginBottom: 16 }}>
                <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 6 }}>
                  🎬 ملف الفيديو المحدد من الاستوديو:
                </label>
                {mediaList.length > 0 ? (
                  <select
                    className="select"
                    value={selectedMediaFile}
                    onChange={(e) => setSelectedMediaFile(e.target.value)}
                    style={{ width: '100%' }}
                  >
                    {mediaList.map((m) => (
                      <option key={m.filename} value={m.filename}>
                        {m.originalName || m.filename} ({(m.size / (1024 * 1024)).toFixed(1)} MB)
                      </option>
                    ))}
                  </select>
                ) : (
                  <div style={{ fontSize: 12, color: '#f59e0b', padding: '8px 12px', background: 'rgba(245, 158, 11, 0.1)', borderRadius: 8 }}>
                    ⚠️ لا توجد فيديوهات مرفوعة في مساحة العمل الحالية. يمكنك رفع فيديو من تبويب Multi-Post أو عبر بوت التلغرام.
                  </div>
                )}
              </div>

              {/* Caption */}
              <div style={{ marginBottom: 20 }}>
                <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 6 }}>
                  ✍️ الكابشن المرفق مع المنشور:
                </label>
                <textarea
                  className="textarea"
                  rows={3}
                  value={newCaption}
                  onChange={(e) => setNewCaption(e.target.value)}
                  placeholder="اكتب كابشن المنشور والهاشتاغات هنا..."
                  style={{ width: '100%', resize: 'vertical' }}
                />
              </div>

              {/* Submit Buttons */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setIsAddModalOpen(false)}
                  disabled={isSubmitting}
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={isSubmitting}
                  style={{
                    borderRadius: 20,
                    padding: '8px 20px',
                    background: 'linear-gradient(135deg, #8b5cf6, #6366f1)',
                    border: 'none',
                    fontWeight: 700
                  }}
                >
                  {isSubmitting ? 'جاري الحفظ…' : 'تأكيد الجدولة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

