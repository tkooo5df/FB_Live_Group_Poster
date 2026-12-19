import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  FileText,
  Filter,
  Image as ImageIcon,
  Layers,
  MapPin,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sliders,
  Sparkles,
  Square,
  StopCircle,
  Store,
  Tag,
  Trash2,
  UploadCloud,
  X
} from 'lucide-react';
import type {
  AlgerianWilaya,
  MarketplaceCondition,
  MarketplaceListing,
  MarketplacePublishRecord,
  MarketplaceSettings,
  MarketplaceStoreState,
  MediaAsset,
  RuntimeState
} from '../types';
import { api } from '../api';

interface MarketplaceTabProps {
  marketplace?: MarketplaceStoreState;
  runtime: RuntimeState;
  busyBrowser?: boolean;
  onRefresh?: () => void;
}

const CATEGORY_OPTIONS = [
  { value: 'Electronics', labelAr: 'إلكترونيات وهواتف (Electronics)' },
  { value: 'Vehicles', labelAr: 'مركبات وسيارات (Vehicles)' },
  { value: 'Home Goods', labelAr: 'أثاث ولوازم منزلية (Home Goods)' },
  { value: 'Apparel', labelAr: 'ملابس وأحذية (Apparel)' },
  { value: 'Beauty & Health', labelAr: 'صحة وجمال وعطور (Beauty)' },
  { value: 'Sports & Outdoors', labelAr: 'رياضة ولياقة (Sports)' },
  { value: 'Tools & Home Improvement', labelAr: 'أدوات ومعدات (Tools)' },
  { value: 'Toys & Games', labelAr: 'ألعاب وترفيه (Toys)' },
  { value: 'Pet Supplies', labelAr: 'مستلزمات حيوانات (Pet)' },
  { value: 'General', labelAr: 'أخرى / عام (General)' }
];

const CONDITION_OPTIONS: { value: MarketplaceCondition; labelAr: string; descAr: string }[] = [
  { value: 'new', labelAr: 'جديد (New)', descAr: 'منتج جديد تماماً وغير مستعمل في علبته' },
  { value: 'like_new', labelAr: 'مستعمل - كالجديد (Like New)', descAr: 'مستعمل بحالة ممتازة وبدون أي عيوب' },
  { value: 'good', labelAr: 'مستعمل - بحالة جيدة (Good)', descAr: 'مستعمل مع علامات استخدام خفيفة وطبيعية' },
  { value: 'fair', labelAr: 'مستعمل - بحالة مقبولة (Fair)', descAr: 'يعمل بشكل طبيعي لكن به علامات استهلاك واضحة' }
];

const MAJOR_WILAYAS_CODES = ['16', '09', '31', '25', '19', '35', '42', '15', '06', '05', '13', '23', '27', '34'];

export function MarketplaceTab({ marketplace, runtime, busyBrowser, onRefresh }: MarketplaceTabProps) {
  const [wilayasList, setWilayasList] = useState<AlgerianWilaya[]>([]);
  const [wilayaSearch, setWilayaSearch] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccessNotice, setSaveSuccessNotice] = useState(false);

  // Fallback defaults
  const settings: MarketplaceSettings = marketplace?.settings || {
    maxConcurrentWindows: 20,
    delayBetweenWindowsSeconds: 10,
    autoRetryFailed: true,
    dryRun: false
  };

  const listing: MarketplaceListing = marketplace?.listing || {
    title: '',
    price: '',
    category: 'Electronics',
    condition: 'new',
    description: '',
    selectedWilayas: ['16', '09', '31', '25', '19', '35', '42']
  };

  const media: MediaAsset[] = marketplace?.media || [];
  const history: MarketplacePublishRecord[] = marketplace?.history || [];

  // Local editable form state
  const [localTitle, setLocalTitle] = useState(listing.title);
  const [localPrice, setLocalPrice] = useState(String(listing.price || ''));
  const [localCategory, setLocalCategory] = useState(listing.category);
  const [localCondition, setLocalCondition] = useState<MarketplaceCondition>(listing.condition);
  const [localDescription, setLocalDescription] = useState(listing.description);
  const [selectedWilayas, setSelectedWilayas] = useState<string[]>(listing.selectedWilayas || []);

  const [maxWindows, setMaxWindows] = useState(settings.maxConcurrentWindows || 20);
  const [delaySeconds, setDelaySeconds] = useState(settings.delayBetweenWindowsSeconds || 10);
  const [dryRun, setDryRun] = useState(settings.dryRun || false);
  const [antiDupDesc, setAntiDupDesc] = useState(settings.antiDuplicateDescription !== false);
  const [antiDupImages, setAntiDupImages] = useState(settings.antiDuplicateImages !== false);

  // Sync when props change
  useEffect(() => {
    if (listing) {
      setLocalTitle(listing.title || '');
      setLocalPrice(String(listing.price || ''));
      setLocalCategory(listing.category || 'Electronics');
      setLocalCondition(listing.condition || 'new');
      setLocalDescription(listing.description || '');
      setSelectedWilayas(listing.selectedWilayas || []);
    }
  }, [listing.title, listing.price, listing.category, listing.condition, listing.description]);

  useEffect(() => {
    if (settings) {
      setMaxWindows(settings.maxConcurrentWindows || 20);
      setDelaySeconds(settings.delayBetweenWindowsSeconds || 10);
      setDryRun(settings.dryRun || false);
      if (settings.antiDuplicateDescription !== undefined) setAntiDupDesc(settings.antiDuplicateDescription);
      if (settings.antiDuplicateImages !== undefined) setAntiDupImages(settings.antiDuplicateImages);
    }
  }, [settings.maxConcurrentWindows, settings.delayBetweenWindowsSeconds, settings.dryRun, settings.antiDuplicateDescription, settings.antiDuplicateImages]);

  // Load wilayas catalog
  useEffect(() => {
    api
      .getMarketplaceWilayas()
      .then((res) => {
        if (res.wilayas && Array.isArray(res.wilayas)) {
          setWilayasList(res.wilayas);
        }
      })
      .catch(() => {});
  }, []);

  // Filter wilayas
  const filteredWilayas = useMemo(() => {
    if (!wilayaSearch.trim()) return wilayasList;
    const q = wilayaSearch.toLowerCase().trim();
    return wilayasList.filter(
      (w) =>
        w.code.includes(q) ||
        w.nameAr.toLowerCase().includes(q) ||
        w.nameFr.toLowerCase().includes(q) ||
        w.searchKey.toLowerCase().includes(q)
    );
  }, [wilayasList, wilayaSearch]);

  const isPublishing = runtime.status === 'marketplace_publishing' || runtime.marketplaceRun?.active;
  const mpRun = runtime.marketplaceRun;

  const handleSaveListingAndSettings = async () => {
    setIsSaving(true);
    try {
      await api.updateMarketplaceSettings({
        settings: {
          maxConcurrentWindows: maxWindows,
          delayBetweenWindowsSeconds: delaySeconds,
          autoRetryFailed: true,
          dryRun,
          antiDuplicateDescription: antiDupDesc,
          antiDuplicateImages: antiDupImages
        },
        listing: {
          title: localTitle,
          price: localPrice,
          category: localCategory,
          condition: localCondition,
          description: localDescription,
          selectedWilayas
        }
      });
      setSaveSuccessNotice(true);
      setTimeout(() => setSaveSuccessNotice(false), 2500);
      onRefresh?.();
    } catch (err: any) {
      alert(`فشل الحفظ: ${err.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleWilaya = (code: string) => {
    setSelectedWilayas((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const handleSelectAllWilayas = () => {
    setSelectedWilayas(wilayasList.map((w) => w.code));
  };

  const handleDeselectAllWilayas = () => {
    setSelectedWilayas([]);
  };

  const handleSelectMajorWilayas = () => {
    setSelectedWilayas(MAJOR_WILAYAS_CODES);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const formData = new FormData();
    for (let i = 0; i < files.length; i++) {
      formData.append('files', files[i]);
    }
    setIsUploading(true);
    try {
      await api.uploadMarketplaceMedia(formData);
      onRefresh?.();
    } catch (err: any) {
      alert(`خطأ في رفع الصور: ${err.message}`);
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  const handleDeleteMedia = async (id: string) => {
    try {
      await api.deleteMarketplaceMedia(id);
      onRefresh?.();
    } catch (err: any) {
      alert(`خطأ في حذف الصورة: ${err.message}`);
    }
  };

  const handleStartPublish = async (forceDryRun = false) => {
    if (!localTitle.trim()) {
      alert('يرجى كتابة عنوان المنتج أولاً.');
      return;
    }
    if (!localPrice.trim()) {
      alert('يرجى تحديد سعر المنتج.');
      return;
    }
    if (selectedWilayas.length === 0) {
      alert('يرجى تحديد ولاية واحدة على الأقل للنشر فيها.');
      return;
    }
    if (media.length === 0 && !forceDryRun) {
      alert('يرجى رفع صورة واحدة على الأقل للمنتج قبل بدء النشر في الماركتبليس.');
      return;
    }

    try {
      const isDry = Boolean(forceDryRun);
      // Auto-save changes first
      await api.updateMarketplaceSettings({
        settings: {
          maxConcurrentWindows: maxWindows,
          delayBetweenWindowsSeconds: delaySeconds,
          autoRetryFailed: true,
          dryRun: isDry,
          antiDuplicateDescription: antiDupDesc,
          antiDuplicateImages: antiDupImages
        },
        listing: {
          title: localTitle,
          price: localPrice,
          category: localCategory,
          condition: localCondition,
          description: localDescription,
          selectedWilayas
        }
      });

      await api.startMarketplacePublish(isDry);
    } catch (err: any) {
      alert(`خطأ في بدء النشر: ${err.message}`);
    }
  };

  const handleStopPublish = async () => {
    try {
      await api.stopMarketplacePublish();
    } catch (err: any) {
      alert(`خطأ في إيقاف النشر: ${err.message}`);
    }
  };

  const handleClearHistory = async () => {
    if (!window.confirm('هل أنت متأكد من رغبتك في مسح سجل نشر الماركتبليس؟')) return;
    try {
      await api.clearMarketplaceHistory();
      onRefresh?.();
    } catch (err: any) {
      alert(`فشل مسح السجل: ${err.message}`);
    }
  };

  const publishedCount = history.filter((h) => h.status === 'published').length;
  const dryRunCount = history.filter((h) => h.status === 'dry_run').length;
  const failedCount = history.filter((h) => h.status === 'failed').length;

  return (
    <div className="tab-pane active" style={{ padding: '20px 24px', maxWidth: 1400, margin: '0 auto' }}>
      {/* Header Banner */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: 'linear-gradient(135deg, rgba(24, 119, 242, 0.12) 0%, rgba(59, 130, 246, 0.05) 100%)',
          border: '1px solid rgba(24, 119, 242, 0.25)',
          borderRadius: 16,
          padding: '18px 24px',
          marginBottom: 24,
          flexWrap: 'wrap',
          gap: 16
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div
            style={{
              width: 52,
              height: 52,
              borderRadius: 14,
              background: '#1877f2',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              boxShadow: '0 4px 14px rgba(24, 119, 242, 0.35)'
            }}
          >
            <Store size={28} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0, color: 'var(--text-primary)' }}>
                نشر المنتجات في فيسبوك ماركتبليس (Facebook Marketplace - 58 Wilaya)
              </h2>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  padding: '3px 8px',
                  borderRadius: 20,
                  background: 'rgba(24, 119, 242, 0.15)',
                  color: '#1877f2'
                }}
              >
                20 نوافذ متزامنة · فاصل 10 ثوانٍ
              </span>
            </div>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
              أدخل معلومات وحالة وسعر وصور المنتج وحدد الولايات الجزائرية، وسيقوم النظام بالنشر التلقائي عبر فتح 20 نافذة متزامنة مع فاصل 10 ثوانٍ بين كل نافذة حتى إتمام جميع الولايات.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleSaveListingAndSettings}
            disabled={isSaving || isPublishing}
            style={{ fontSize: 13, padding: '8px 16px', display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <CheckCircle2 size={15} />
            <span>{isSaving ? 'جاري الحفظ…' : 'حفظ بيانات المنتج'}</span>
          </button>
          {saveSuccessNotice && (
            <span style={{ fontSize: 12, color: '#10b981', fontWeight: 600 }}>✓ تم الحفظ</span>
          )}
        </div>
      </div>

      {/* Real-time Publishing Status Card (if active or just finished) */}
      {isPublishing && (
        <div
          style={{
            background: 'var(--bg-card)',
            border: '2px solid #1877f2',
            borderRadius: 14,
            padding: '18px 22px',
            marginBottom: 24,
            boxShadow: '0 6px 20px rgba(24, 119, 242, 0.15)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="status-dot pulse" style={{ width: 12, height: 12, background: '#1877f2' }} />
              <span style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                {mpRun?.dryRun ? 'محاكاة النشر التجريبي جارية الآن…' : 'جاري نشر المنتج عبر الولايات المحددة…'}
              </span>
              <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>({mpRun?.step || 'قيد المعالجة'})</span>
            </div>
            <button
              type="button"
              className="btn btn-danger"
              onClick={handleStopPublish}
              style={{ fontSize: 13, padding: '6px 14px', display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <StopCircle size={15} />
              <span>إيقاف النشر فوراً</span>
            </button>
          </div>

          {/* Progress bar */}
          <div style={{ marginBottom: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 5 }}>
              <span>
                التقدم: {mpRun ? mpRun.completed + mpRun.failed : 0} من أصل {mpRun?.totalWilayas || selectedWilayas.length} ولاية
              </span>
              <span>
                الناجح: <strong style={{ color: '#10b981' }}>{mpRun?.completed || 0}</strong> | الفاشل: <strong style={{ color: '#ef4444' }}>{mpRun?.failed || 0}</strong> | النوافذ النشطة حالياً: <strong style={{ color: '#1877f2' }}>{mpRun?.inProgress || 0} / {maxWindows}</strong>
              </span>
            </div>
            <div style={{ width: '100%', height: 10, background: 'var(--bg-surface-subtle)', borderRadius: 6, overflow: 'hidden' }}>
              <div
                style={{
                  height: '100%',
                  background: 'linear-gradient(90deg, #1877f2, #3b82f6)',
                  width: `${
                    mpRun && mpRun.totalWilayas > 0
                      ? Math.min(100, Math.round(((mpRun.completed + mpRun.failed) / mpRun.totalWilayas) * 100))
                      : 0
                  }%`,
                  transition: 'width 0.4s ease'
                }}
              />
            </div>
          </div>

          {/* Active Windows Tags */}
          {mpRun && mpRun.currentWilayas && mpRun.currentWilayas.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
              <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>الولايات قيد النشر الآن:</span>
              {mpRun.currentWilayas.map((name) => (
                <span
                  key={name}
                  style={{
                    fontSize: 11.5,
                    padding: '2px 8px',
                    borderRadius: 12,
                    background: 'rgba(24, 119, 242, 0.15)',
                    color: '#1877f2',
                    fontWeight: 600
                  }}
                >
                  📍 {name}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main 2-column Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.15fr 0.85fr', gap: 24, alignItems: 'start' }}>
        {/* Left Column: Product Info & Photos Upload */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          {/* Card 1: Product Basic Info */}
          <div className="card" style={{ padding: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
              <Tag size={18} color="#1877f2" />
              <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>1. معلومات المنتج والتسعير</h3>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* Title */}
              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                  عنوان المنتج (Title) <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <input
                  type="text"
                  className="input input-bordered"
                  value={localTitle}
                  onChange={(e) => setLocalTitle(e.target.value)}
                  placeholder="مثال: آيفون 15 برو ماكس 256 جيجا أصلي مع التوصيل مجاناً"
                  style={{ width: '100%', fontSize: 13.5, padding: '9px 12px' }}
                />
              </div>

              {/* Price & Category Row */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                    السعر بالدينار الجزائري (DZD) <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    type="number"
                    className="input input-bordered"
                    value={localPrice}
                    onChange={(e) => setLocalPrice(e.target.value)}
                    placeholder="مثال: 45000"
                    style={{ width: '100%', fontSize: 13.5, padding: '9px 12px' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                    الفئة (Category)
                  </label>
                  <select
                    className="select select-bordered"
                    value={localCategory}
                    onChange={(e) => setLocalCategory(e.target.value)}
                    style={{ width: '100%', fontSize: 13, padding: '9px 12px' }}
                  >
                    {CATEGORY_OPTIONS.map((cat) => (
                      <option key={cat.value} value={cat.value}>
                        {cat.labelAr}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Condition Options */}
              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                  حالة المنتج (Condition) <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  {CONDITION_OPTIONS.map((opt) => (
                    <div
                      key={opt.value}
                      onClick={() => setLocalCondition(opt.value)}
                      style={{
                        padding: '10px 12px',
                        borderRadius: 10,
                        border: `1.5px solid ${localCondition === opt.value ? '#1877f2' : 'var(--border-subtle)'}`,
                        background: localCondition === opt.value ? 'rgba(24, 119, 242, 0.08)' : 'var(--bg-surface-subtle)',
                        cursor: 'pointer',
                        transition: 'all 0.2s ease'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 }}>
                        <span style={{ fontSize: 13, fontWeight: 700, color: localCondition === opt.value ? '#1877f2' : 'var(--text-primary)' }}>
                          {opt.labelAr}
                        </span>
                        <input
                          type="radio"
                          name="conditionRadio"
                          checked={localCondition === opt.value}
                          onChange={() => setLocalCondition(opt.value)}
                          style={{ cursor: 'pointer' }}
                        />
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                        {opt.descAr}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Description */}
              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                  وصف المنتج وتفاصيل الطلب والتوصيل (Description)
                </label>
                <textarea
                  className="textarea textarea-bordered"
                  rows={4}
                  value={localDescription}
                  onChange={(e) => setLocalDescription(e.target.value)}
                  placeholder="اكتب مواصفات المنتج، الألوان المتوفرة، رقم الهاتف، إمكانية التوصيل لجميع الولايات والدفع عند الاستلام..."
                  style={{ width: '100%', fontSize: 13, padding: '10px 12px' }}
                />
              </div>
            </div>
          </div>

          {/* Card 2: Product Images */}
          <div className="card" style={{ padding: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <ImageIcon size={18} color="#1877f2" />
                <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>2. صور المنتج (Photos)</h3>
                <span
                  style={{
                    fontSize: 11,
                    padding: '2px 8px',
                    borderRadius: 10,
                    background: media.length > 0 ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                    color: media.length > 0 ? '#10b981' : '#ef4444',
                    fontWeight: 700
                  }}
                >
                  {media.length} صورة مرفقة
                </span>
              </div>

              {/* Upload trigger */}
              <label
                className="btn btn-sm btn-outline"
                style={{
                  cursor: isUploading ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 12.5
                }}
              >
                <UploadCloud size={14} />
                <span>{isUploading ? 'جاري الرفع…' : 'إضافة صور للمنتج'}</span>
                <input
                  type="file"
                  multiple
                  accept="image/*"
                  onChange={handleFileUpload}
                  disabled={isUploading || isPublishing}
                  style={{ display: 'none' }}
                />
              </label>
            </div>

            {/* Media Gallery Grid */}
            {media.length === 0 ? (
              <div
                style={{
                  padding: '28px 16px',
                  borderRadius: 12,
                  border: '2px dashed var(--border-subtle)',
                  textAlign: 'center',
                  background: 'var(--bg-surface-subtle)'
                }}
              >
                <ImageIcon size={36} color="var(--text-secondary)" style={{ opacity: 0.5, margin: '0 auto 8px' }} />
                <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
                  لم يتم رفع صور للمنتج بعد. يرجى رفع صورة أو أكثر لتضمينها في إعلان الماركتبليس.
                </p>
                <p style={{ margin: '4px 0 0', fontSize: 11.5, color: 'var(--text-tertiary)' }}>
                  (يدعم JPG, PNG, WEBP حتى 10 صور)
                </p>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: 10 }}>
                {media.map((item, idx) => (
                  <div
                    key={item.id}
                    style={{
                      position: 'relative',
                      borderRadius: 10,
                      overflow: 'hidden',
                      border: '1px solid var(--border-subtle)',
                      aspectRatio: '1 / 1',
                      background: 'var(--bg-surface-subtle)'
                    }}
                  >
                    <img
                      src={item.url}
                      alt={item.originalName}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                    <div
                      style={{
                        position: 'absolute',
                        top: 4,
                        right: 4,
                        background: 'rgba(0, 0, 0, 0.65)',
                        borderRadius: '50%',
                        width: 24,
                        height: 24,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        color: '#fff'
                      }}
                      onClick={() => handleDeleteMedia(item.id)}
                      title="حذف الصورة"
                    >
                      <Trash2 size={13} color="#ef4444" />
                    </div>
                    {idx === 0 && (
                      <span
                        style={{
                          position: 'absolute',
                          bottom: 4,
                          left: 4,
                          background: '#1877f2',
                          color: '#fff',
                          fontSize: 9.5,
                          fontWeight: 700,
                          padding: '2px 5px',
                          borderRadius: 4
                        }}
                      >
                        الرئيسية
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Card 3: Publishing Execution Deck */}
          <div
            className="card"
            style={{
              padding: 20,
              background: 'linear-gradient(180deg, var(--bg-card) 0%, rgba(24, 119, 242, 0.04) 100%)',
              border: '1px solid rgba(24, 119, 242, 0.3)'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
              <Layers size={18} color="#1877f2" />
              <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>3. إعدادات النشر والتحكم</h3>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
              <div>
                <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 4 }}>
                  أقصى نوافذ متزامنة (Max Windows)
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    className="input input-bordered"
                    value={maxWindows}
                    onChange={(e) => setMaxWindows(Number(e.target.value))}
                    disabled={isPublishing}
                    style={{ width: '100%', fontSize: 13, padding: '7px 10px' }}
                  />
                  <span style={{ fontSize: 12, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>نافذة</span>
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 4 }}>
                  الفاصل الزمني بين فتح النوافذ
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input
                    type="number"
                    min={3}
                    max={60}
                    className="input input-bordered"
                    value={delaySeconds}
                    onChange={(e) => setDelaySeconds(Number(e.target.value))}
                    disabled={isPublishing}
                    style={{ width: '100%', fontSize: 13, padding: '7px 10px' }}
                  />
                  <span style={{ fontSize: 12, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>ثانية</span>
                </div>
              </div>
            </div>

            {/* Anti-Duplicate Protection Settings Deck */}
            <div
              style={{
                borderRadius: 12,
                padding: '14px 16px',
                background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.08) 0%, rgba(5, 150, 105, 0.03) 100%)',
                border: '1.5px solid rgba(16, 185, 129, 0.3)',
                marginBottom: 16
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                <ShieldCheck size={18} color="#10b981" />
                <span style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text-primary)' }}>
                  نظام الحماية من كشف التكرار (Anti-Duplicate System)
                </span>
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    padding: '2px 7px',
                    borderRadius: 12,
                    background: '#10b981',
                    color: '#fff'
                  }}
                >
                  مفعل لحماية حسابك
                </span>
              </div>

              {/* Toggle 1: Dynamic Wilaya Description */}
              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  marginBottom: 12,
                  cursor: isPublishing ? 'not-allowed' : 'pointer',
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: antiDupDesc ? 'rgba(16, 185, 129, 0.08)' : 'transparent',
                  border: `1px solid ${antiDupDesc ? 'rgba(16, 185, 129, 0.25)' : 'transparent'}`
                }}
              >
                <input
                  type="checkbox"
                  checked={antiDupDesc}
                  onChange={(e) => setAntiDupDesc(e.target.checked)}
                  disabled={isPublishing}
                  style={{ marginTop: 3, cursor: 'pointer', accentColor: '#10b981' }}
                />
                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                    ✍️ تعديل بداية ونهاية الوصف باسم الولاية (توليد وصف فريد لكل ولاية)
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>
                    يكتب في بداية كل منشور اسم ورقم الولاية ومقدمة ترحيب وخدمات التوصيل ومعرفاً فريداً، مما يمنع خوارزمية فيسبوك من كشف تشابه النصوص بين الولايات.
                  </div>
                </div>
              </label>

              {/* Toggle 2: Smart Edge Cropping */}
              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  cursor: isPublishing ? 'not-allowed' : 'pointer',
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: antiDupImages ? 'rgba(16, 185, 129, 0.08)' : 'transparent',
                  border: `1px solid ${antiDupImages ? 'rgba(16, 185, 129, 0.25)' : 'transparent'}`
                }}
              >
                <input
                  type="checkbox"
                  checked={antiDupImages}
                  onChange={(e) => setAntiDupImages(e.target.checked)}
                  disabled={isPublishing}
                  style={{ marginTop: 3, cursor: 'pointer', accentColor: '#10b981' }}
                />
                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                    ✂️ قص الجوانب تلقائياً لكل ولاية (بصمة بصرية ورقمية فريدة للصور)
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>
                    يقتطع هامشاً صغيراً جداً (1% - 3%) من أطراف كل صورة بشكل مختلف لكل ولاية، فيتغير الهاش الرقمي وأبعاد الصورة وتصبح جديدة تماماً في نظر خوارزمية فيسبوك.
                  </div>
                </div>
              </label>
            </div>

            {/* Dry Run Checkbox */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '10px 14px',
                borderRadius: 8,
                background: dryRun ? 'rgba(234, 179, 8, 0.12)' : 'var(--bg-surface-subtle)',
                border: `1px solid ${dryRun ? 'rgba(234, 179, 8, 0.35)' : 'var(--border-subtle)'}`,
                marginBottom: 16,
                cursor: 'pointer'
              }}
              onClick={() => setDryRun(!dryRun)}
            >
              <input
                type="checkbox"
                checked={dryRun}
                onChange={(e) => setDryRun(e.target.checked)}
                disabled={isPublishing}
                style={{ cursor: 'pointer' }}
              />
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: dryRun ? '#b45309' : 'var(--text-primary)' }}>
                  وضع التجربة والمحاكاة الآمنة (Dry-Run Mode)
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                  يفتح النوافذ ويملأ البيانات ويرفع الصور ويحدد موقع الولاية دون الضغط على زر Publish الفعلي لتأكيد عمل كل شيء بدقة.
                </div>
              </div>
            </div>

            {/* Start / Stop Buttons */}
            <div style={{ display: 'flex', gap: 10 }}>
              {!isPublishing ? (
                <>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => handleStartPublish(false)}
                    style={{
                      flex: 1,
                      fontSize: 14,
                      fontWeight: 800,
                      padding: '12px 18px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 8,
                      background: '#1877f2',
                      boxShadow: '0 4px 14px rgba(24, 119, 242, 0.35)'
                    }}
                  >
                    <Play size={16} />
                    <span>🚀 بدء النشر الفعلي في {selectedWilayas.length} ولاية عبر 20 نافذة</span>
                  </button>

                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => handleStartPublish(true)}
                    title="تجربة ملء البيانات وفحص الحقول دون الضغط على زر Publish الفعلي"
                    style={{ fontSize: 13, padding: '10px 14px', borderColor: 'rgba(234, 179, 8, 0.6)', color: '#b45309' }}
                  >
                    <Eye size={15} />
                    <span>محاكاة تجريبية (Dry-Run)</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={handleStopPublish}
                  style={{
                    flex: 1,
                    fontSize: 14,
                    fontWeight: 800,
                    padding: '12px 18px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8
                  }}
                >
                  <StopCircle size={18} />
                  <span>إيقاف عملية النشر الحالية</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right Column: 58 Algerian Wilayas Selector & History */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          {/* Wilayas Selector Card */}
          <div className="card" style={{ padding: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <MapPin size={18} color="#1877f2" />
                <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>الولايات الجزائرية المستهدفة</h3>
              </div>
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  padding: '3px 9px',
                  borderRadius: 20,
                  background: selectedWilayas.length > 0 ? '#1877f2' : 'var(--bg-surface-subtle)',
                  color: selectedWilayas.length > 0 ? '#fff' : 'var(--text-secondary)'
                }}
              >
                {selectedWilayas.length} / {wilayasList.length || 58} مختارة
              </span>
            </div>

            {/* Presets and Quick Select */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
              <button
                type="button"
                className="btn btn-xs btn-outline"
                onClick={handleSelectAllWilayas}
                style={{ fontSize: 11 }}
              >
                تحديد الكل (58 ولاية)
              </button>
              <button
                type="button"
                className="btn btn-xs btn-outline"
                onClick={handleSelectMajorWilayas}
                style={{ fontSize: 11 }}
              >
                الولايات الكبرى (14 ولاية)
              </button>
              <button
                type="button"
                className="btn btn-xs btn-ghost"
                onClick={handleDeselectAllWilayas}
                style={{ fontSize: 11, color: '#ef4444' }}
              >
                إلغاء التحديد
              </button>
            </div>

            {/* Filter Search Input */}
            <div style={{ position: 'relative', marginBottom: 12 }}>
              <Search
                size={14}
                color="var(--text-secondary)"
                style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)' }}
              />
              <input
                type="text"
                className="input input-bordered"
                value={wilayaSearch}
                onChange={(e) => setWilayaSearch(e.target.value)}
                placeholder="ابحث عن ولاية بالاسم أو الرقم (مثال: الجزائر، وهران، 16)..."
                style={{ width: '100%', fontSize: 12.5, padding: '7px 30px 7px 10px' }}
              />
            </div>

            {/* Wilayas Grid / Chips */}
            <div
              style={{
                maxHeight: 380,
                overflowY: 'auto',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))',
                gap: 8,
                padding: '4px 2px'
              }}
            >
              {filteredWilayas.map((wilaya) => {
                const isSelected = selectedWilayas.includes(wilaya.code);
                return (
                  <div
                    key={wilaya.code}
                    onClick={() => handleToggleWilaya(wilaya.code)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '7px 10px',
                      borderRadius: 8,
                      border: `1.5px solid ${isSelected ? '#1877f2' : 'var(--border-subtle)'}`,
                      background: isSelected ? 'rgba(24, 119, 242, 0.1)' : 'var(--bg-surface-subtle)',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span
                        style={{
                          fontSize: 10.5,
                          fontWeight: 800,
                          padding: '1px 4px',
                          borderRadius: 4,
                          background: isSelected ? '#1877f2' : 'var(--border-subtle)',
                          color: isSelected ? '#fff' : 'var(--text-secondary)'
                        }}
                      >
                        {wilaya.code}
                      </span>
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: isSelected ? 700 : 500,
                          color: isSelected ? '#1877f2' : 'var(--text-primary)'
                        }}
                      >
                        {wilaya.nameAr}
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => handleToggleWilaya(wilaya.code)}
                      style={{ cursor: 'pointer', width: 13, height: 13 }}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Publishing History Card */}
          <div className="card" style={{ padding: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Clock size={18} color="#1877f2" />
                <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>سجل النشر في الولايات</h3>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                  نشر فعلي: <strong style={{ color: '#10b981' }}>{publishedCount}</strong>
                  {dryRunCount > 0 && (
                    <> | محاكاة: <strong style={{ color: '#b45309' }}>{dryRunCount}</strong></>
                  )}{' '}
                  | فشل: <strong style={{ color: '#ef4444' }}>{failedCount}</strong>
                </span>
                {history.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-xs btn-ghost"
                    onClick={handleClearHistory}
                    title="مسح السجل"
                    style={{ fontSize: 11, color: '#ef4444' }}
                  >
                    مسح
                  </button>
                )}
              </div>
            </div>

            {history.length === 0 ? (
              <div
                style={{
                  padding: '24px 16px',
                  borderRadius: 10,
                  textAlign: 'center',
                  background: 'var(--bg-surface-subtle)',
                  color: 'var(--text-secondary)',
                  fontSize: 12.5
                }}
              >
                لا توجد عمليات نشر مسجلة حتى الآن.
              </div>
            ) : (
              <div style={{ maxHeight: 300, overflowY: 'auto' }}>
                <table className="table" style={{ width: '100%', fontSize: 12 }}>
                  <thead>
                    <tr>
                      <th style={{ textAlign: 'right', padding: '6px 8px' }}>الولاية</th>
                      <th style={{ textAlign: 'center', padding: '6px 8px' }}>الحالة</th>
                      <th style={{ textAlign: 'left', padding: '6px 8px' }}>التوقيت</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.slice(0, 50).map((h) => (
                      <tr key={h.id}>
                        <td style={{ padding: '6px 8px', fontWeight: 600 }}>
                          {h.wilayaCode} - {h.wilayaNameAr}
                        </td>
                        <td style={{ textAlign: 'center', padding: '6px 8px' }}>
                          <span
                            style={{
                              fontSize: 10.5,
                              padding: '2px 6px',
                              borderRadius: 10,
                              fontWeight: 700,
                              background:
                                h.status === 'published'
                                  ? 'rgba(16, 185, 129, 0.15)'
                                  : h.status === 'dry_run'
                                  ? 'rgba(234, 179, 8, 0.15)'
                                  : h.status === 'in_progress'
                                  ? 'rgba(59, 130, 246, 0.15)'
                                  : 'rgba(239, 68, 68, 0.15)',
                              color:
                                h.status === 'published'
                                  ? '#10b981'
                                  : h.status === 'dry_run'
                                  ? '#b45309'
                                  : h.status === 'in_progress'
                                  ? '#3b82f6'
                                  : '#ef4444'
                            }}
                          >
                            {h.status === 'published'
                              ? 'تم النشر فعلياً'
                              : h.status === 'dry_run'
                              ? 'محاكاة تجريبية'
                              : h.status === 'in_progress'
                              ? 'قيد المعالجة'
                              : 'فشل'}
                          </span>
                        </td>
                        <td style={{ textAlign: 'left', padding: '6px 8px', color: 'var(--text-secondary)' }}>
                          {h.completedAt
                            ? new Date(h.completedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                            : h.startedAt
                            ? new Date(h.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                            : '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

