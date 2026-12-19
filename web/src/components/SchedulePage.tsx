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
    <div className="flow-page-root tk-810db0">
      {/* Notifications */}
      {actionSuccess && (
        <div
          className="tk-85fe9e"
        >
          <CheckCircle2 size={18} />
          <span>{actionSuccess}</span>
        </div>
      )}
      {actionError && (
        <div
          className="tk-2501b0"
        >
          <AlertCircle size={18} />
          <span>{actionError}</span>
        </div>
      )}

      {/* Page Header */}
      <div
        className="tk-2e9971"
      >
        <div className="tk-07804b">
          <div
            className="tk-3eebcd"
          >
            <Calendar size={26} />
          </div>
          <div>
            <div className="tk-15ae1b">
              <h1 className="tk-1be936">
                الأجندة والمؤقت الذكي
              </h1>
              <span
                className="tk-3d4068"
              >
                Smart Agenda
              </span>
            </div>
            <p className="tk-e221c8">
              جدولة المنشورات وتحديد ساعات النشر التلقائي عبر المنصات مع مراقبة المواعيد الحية
            </p>
          </div>
        </div>

        {/* Master Control & Add Button */}
        <div className="tk-15ae1b">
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
            <div className="tk-787001">
              <span style={{ fontSize: 12.5, fontWeight: 700, color: scheduleEnabled ? '#10b981' : 'var(--text-secondary)' }}>
                {scheduleEnabled ? 'المجدول الآلي: شغال ومفعّل' : 'المجدول الآلي: متوقف مؤقتاً'}
              </span>
              <span className="tk-3c5606">
                {scheduleEnabled ? 'النشر يتم مباشرة عند اقتراب الموعد' : 'لن يتم النشر تلقائياً'}
              </span>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-primary tk-b3d304"
            onClick={() => setIsAddModalOpen(true)}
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
              className="tk-61b287"
            >
              <div className="tk-c0b3a6">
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
                  <div className="tk-a58096">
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
                    <span className="tk-3c2770">
                      {scheduledD.toLocaleDateString('ar-EG', { weekday: 'short', month: 'short', day: 'numeric' })} في تمام الساعة{' '}
                      <b>{scheduledD.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}</b>
                    </span>
                  </div>
                  <h3 className="tk-d217f2">
                    {nextJob.caption ? `"${nextJob.caption.slice(0, 70)}..."` : '(بدون كابشن)'}
                  </h3>
                  <div className="tk-f7d5f7">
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
                      <span className="tk-e47cfd">
                        <Film size={13} />
                        {nextJob.mediaNames[0]}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Countdown Clocks & Quick Action */}
              <div className="tk-07804b">
                <div className="tk-6209be">
                  <div
                    className="tk-bd6ddc"
                  >
                    <span className="tk-db3258">
                      {String(cd.hours).padStart(2, '0')}
                    </span>
                    <span className="tk-3c5606">ساعة</span>
                  </div>
                  <div
                    className="tk-bd6ddc"
                  >
                    <span className="tk-db3258">
                      {String(cd.minutes).padStart(2, '0')}
                    </span>
                    <span className="tk-3c5606">دقيقة</span>
                  </div>
                  <div
                    className="tk-bd6ddc"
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
                    <span className="tk-3c5606">ثانية</span>
                  </div>
                </div>

                <button
                  type="button"
                  className="btn btn-sm btn-primary tk-6579f7"
                  onClick={() => handlePublishNow(nextJob.id)}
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
          className="tk-dab7a1"
        >
          <div className="tk-cc7761">
            <div
              className="tk-6ca417"
            >
              <Clock size={20} />
            </div>
            <div>
              <span className="tk-62dfb0">
                الأجندة جاهزة — لا توجد منشورات مجدولة قيد الانتظار حالياً
              </span>
              <p className="tk-fb7a2c">
                أضف موعداً لنشر الفيديو في ساعة محددة أو استخدم بوت التلغرام لاختيار توقيت النشر.
              </p>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-outline tk-bd2dc4"
            onClick={() => setIsAddModalOpen(true)}
          >
            <Plus size={14} />
            <span>جدولة منشور</span>
          </button>
        </div>
      )}

      {/* Main Grid: Calendar on Left/Top, Queue on Right */}
      <div
        className="tk-2f2f1a"
      >
        {/* Left Column: Visual Calendar (شكل الأجندة) */}
        <div
          className="tk-b805de"
        >
          {/* Calendar Month Header */}
          <div
            className="tk-68ec5a"
          >
            <div className="tk-a58096">
              <Calendar size={18} color="var(--brand-primary)" />
              <h2 className="tk-df2b17">
                {monthName}
              </h2>
            </div>
            <div className="tk-8f4042">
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
            className="tk-3741e2"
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
            className="tk-1f2c3a"
          >
            {calendarDays.map((cell, idx) => {
              if (cell.dayNum === null) {
                return <div key={`empty-${idx}`} className="tk-de56d5" />;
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
                    <div className="tk-f5604b">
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
              className="tk-a438e4"
            >
              <span>
                تصفية حسب اليوم: <b>{selectedDayKey}</b>
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-sm tk-44d3d7"
                onClick={() => setSelectedDayKey(null)}
              >
                عرض الكل
              </button>
            </div>
          )}
        </div>

        {/* Right Column: Scheduled Posts Queue & History */}
        <div
          className="tk-b805de"
        >
          {/* Header & Filter Tabs */}
          <div
            className="tk-b406c3"
          >
            <div className="tk-a58096">
              <Clock size={18} color="var(--brand-primary)" />
              <h2 className="tk-df2b17">
                قائمة المواعيد وجدول النشر
              </h2>
            </div>

            {/* Filter Pills */}
            <div className="tk-8d5197">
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
              className="tk-d3b544"
            >
              <Calendar size={40} className="tk-5e6057" />
              <p className="tk-eb0be5">
                {activeFilter === 'pending'
                  ? 'لا توجد منشورات قادمة مجدولة حالياً.'
                  : activeFilter === 'completed'
                    ? 'لم يتم تسجيل أي عمليات نشر سابقة من الأجندة بعد.'
                    : 'القائمة فارغة.'}
              </p>
              <p className="tk-73f827">
                اضغط على زر "إضافة موعد جديد" في الأعلى لجدولة منشورك القادم.
              </p>
            </div>
          ) : (
            <div className="tk-20f7f5">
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
                    <div className="tk-1379f9">
                      <div className="tk-a58096">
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
                        <span className="tk-97a90b">
                          {dateText}
                        </span>
                        {item.source === 'telegram' && (
                          <span className="tk-3dfa62">
                            بوت التلغرام
                          </span>
                        )}
                      </div>

                      {/* Action buttons */}
                      <div className="tk-013fe7">
                        {isPending && (
                          <button
                            type="button"
                            className="btn btn-sm tk-7789c9"
                            onClick={() => handlePublishNow(item.id)}
                            title="نشر الآن فوراً"
                          >
                            <Play size={12} />
                            <span>نشر الآن</span>
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-icon btn-sm tk-b1efb0"
                          onClick={() => handleDeletePost(item.id)}
                          title="حذف الموعد"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    {/* Caption Preview */}
                    <div className="tk-d3eb8c">
                      {item.caption ? item.caption : <i className="tk-a94124">(بدون كابشن)</i>}
                    </div>

                    {/* Platforms & Media Footer */}
                    <div className="tk-551048">
                      <div className="tk-013fe7">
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
                          <span className="tk-cdb89c">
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
                          className="tk-c5a181"
                        >
                          <span>عرض المنشور</span>
                          <ExternalLink size={11} />
                        </a>
                      )}
                      {item.error && (
                        <span className="tk-b7d80f">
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
            className="modal-card tk-1b33c8"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="tk-073d72">
              <div className="tk-15ae1b">
                <div
                  className="tk-93a115"
                >
                  <Plus size={20} />
                </div>
                <div>
                  <h3 className="tk-4ac722">جدولة منشور في الأجندة</h3>
                  <span className="tk-c266c2">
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
              <div className="tk-246fef">
                <label className="tk-1c5ce2">
                  ⚡ مواعيد سريعة جاهزة:
                </label>
                <div className="tk-07988e">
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
              <div className="tk-bdb917">
                <div>
                  <label className="tk-de065b">
                    📅 تاريخ النشر:
                  </label>
                  <input
                    type="date"
                    className="input tk-64c1cf"
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="tk-de065b">
                    ⏰ ساعة النشر:
                  </label>
                  <input
                    type="time"
                    className="input tk-64c1cf"
                    value={newTime}
                    onChange={(e) => setNewTime(e.target.value)}
                    required
                  />
                </div>
              </div>

              {/* Target Platforms */}
              <div className="tk-246fef">
                <label className="tk-9ee54d">
                  🌐 المنصات المستهدفة:
                </label>
                <div className="tk-bc8769">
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
              <div className="tk-246fef">
                <label className="tk-de065b">
                  🎬 ملف الفيديو المحدد من الاستوديو:
                </label>
                {mediaList.length > 0 ? (
                  <select
                    className="select tk-64c1cf"
                    value={selectedMediaFile}
                    onChange={(e) => setSelectedMediaFile(e.target.value)}
                  >
                    {mediaList.map((m) => (
                      <option key={m.filename} value={m.filename}>
                        {m.originalName || m.filename} ({(m.size / (1024 * 1024)).toFixed(1)} MB)
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="tk-ef60f8">
                    ⚠️ لا توجد فيديوهات مرفوعة في مساحة العمل الحالية. يمكنك رفع فيديو من تبويب Multi-Post أو عبر بوت التلغرام.
                  </div>
                )}
              </div>

              {/* Caption */}
              <div className="tk-19fd7a">
                <label className="tk-de065b">
                  ✍️ الكابشن المرفق مع المنشور:
                </label>
                <textarea
                  className="textarea tk-1cf39c"
                  rows={3}
                  value={newCaption}
                  onChange={(e) => setNewCaption(e.target.value)}
                  placeholder="اكتب كابشن المنشور والهاشتاغات هنا..."
                />
              </div>

              {/* Submit Buttons */}
              <div className="tk-679e96">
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
                  className="btn btn-primary tk-a110b7"
                  disabled={isSubmitting}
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

