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
    <div className="tab-pane active tk-21494f">
      {/* Header Banner */}
      <div
        className="tk-05237b"
      >
        <div className="tk-07804b">
          <div
            className="tk-7e3bc0"
          >
            <Store size={28} />
          </div>
          <div>
            <div className="tk-a58096">
              <h2 className="tk-5dca06">
                نشر المنتجات في فيسبوك ماركتبليس (Facebook Marketplace - 58 Wilaya)
              </h2>
              <span
                className="tk-3ddbdc"
              >
                20 نوافذ متزامنة · فاصل 10 ثوانٍ
              </span>
            </div>
            <p className="tk-e221c8">
              أدخل معلومات وحالة وسعر وصور المنتج وحدد الولايات الجزائرية، وسيقوم النظام بالنشر التلقائي عبر فتح 20 نافذة متزامنة مع فاصل 10 ثوانٍ بين كل نافذة حتى إتمام جميع الولايات.
            </p>
          </div>
        </div>

        <div className="tk-15ae1b">
          <button
            type="button"
            className="btn btn-primary tk-f43059"
            onClick={handleSaveListingAndSettings}
            disabled={isSaving || isPublishing}
          >
            <CheckCircle2 size={15} />
            <span>{isSaving ? 'جاري الحفظ…' : 'حفظ بيانات المنتج'}</span>
          </button>
          {saveSuccessNotice && (
            <span className="tk-218ed6">✓ تم الحفظ</span>
          )}
        </div>
      </div>

      {/* Real-time Publishing Status Card (if active or just finished) */}
      {isPublishing && (
        <div
          className="tk-8df16c"
        >
          <div className="tk-ce5477">
            <div className="tk-15ae1b">
              <span className="status-dot pulse tk-0d6993" />
              <span className="tk-4cb451">
                {mpRun?.dryRun ? 'محاكاة النشر التجريبي جارية الآن…' : 'جاري نشر المنتج عبر الولايات المحددة…'}
              </span>
              <span className="tk-3c2770">({mpRun?.step || 'قيد المعالجة'})</span>
            </div>
            <button
              type="button"
              className="btn btn-danger tk-0625a5"
              onClick={handleStopPublish}
            >
              <StopCircle size={15} />
              <span>إيقاف النشر فوراً</span>
            </button>
          </div>

          {/* Progress bar */}
          <div className="tk-8e5453">
            <div className="tk-144052">
              <span>
                التقدم: {mpRun ? mpRun.completed + mpRun.failed : 0} من أصل {mpRun?.totalWilayas || selectedWilayas.length} ولاية
              </span>
              <span>
                الناجح: <strong className="tk-e1fdc7">{mpRun?.completed || 0}</strong> | الفاشل: <strong className="tk-b1efb0">{mpRun?.failed || 0}</strong> | النوافذ النشطة حالياً: <strong className="tk-de7050">{mpRun?.inProgress || 0} / {maxWindows}</strong>
              </span>
            </div>
            <div className="tk-6a9681">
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
            <div className="tk-9afdea">
              <span className="tk-c266c2">الولايات قيد النشر الآن:</span>
              {mpRun.currentWilayas.map((name) => (
                <span
                  key={name}
                  className="tk-370811"
                >
                  📍 {name}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main 2-column Grid */}
      <div className="tk-adef83">
        {/* Left Column: Product Info & Photos Upload */}
        <div className="tk-4402fd">
          {/* Card 1: Product Basic Info */}
          <div className="card tk-3e72e6">
            <div className="tk-c3ef03">
              <Tag size={18} color="#1877f2" />
              <h3 className="tk-b7a874">1. معلومات المنتج والتسعير</h3>
            </div>

            <div className="tk-49bce7">
              {/* Title */}
              <div>
                <label className="tk-4f4d82">
                  عنوان المنتج (Title) <span className="tk-b1efb0">*</span>
                </label>
                <input
                  type="text"
                  className="input input-bordered tk-3475ae"
                  value={localTitle}
                  onChange={(e) => setLocalTitle(e.target.value)}
                  placeholder="مثال: آيفون 15 برو ماكس 256 جيجا أصلي مع التوصيل مجاناً"
                />
              </div>

              {/* Price & Category Row */}
              <div className="tk-89af19">
                <div>
                  <label className="tk-4f4d82">
                    السعر بالدينار الجزائري (DZD) <span className="tk-b1efb0">*</span>
                  </label>
                  <input
                    type="number"
                    className="input input-bordered tk-3475ae"
                    value={localPrice}
                    onChange={(e) => setLocalPrice(e.target.value)}
                    placeholder="مثال: 45000"
                  />
                </div>

                <div>
                  <label className="tk-4f4d82">
                    الفئة (Category)
                  </label>
                  <select
                    className="select select-bordered tk-b07853"
                    value={localCategory}
                    onChange={(e) => setLocalCategory(e.target.value)}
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
                <label className="tk-4f4d82">
                  حالة المنتج (Condition) <span className="tk-b1efb0">*</span>
                </label>
                <div className="tk-bda7f6">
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
                      <div className="tk-8ab806">
                        <span style={{ fontSize: 13, fontWeight: 700, color: localCondition === opt.value ? '#1877f2' : 'var(--text-primary)' }}>
                          {opt.labelAr}
                        </span>
                        <input
                          type="radio"
                          name="conditionRadio"
                          checked={localCondition === opt.value}
                          onChange={() => setLocalCondition(opt.value)}
                          className="tk-62113f"
                        />
                      </div>
                      <div className="tk-13a476">
                        {opt.descAr}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Description */}
              <div>
                <label className="tk-4f4d82">
                  وصف المنتج وتفاصيل الطلب والتوصيل (Description)
                </label>
                <textarea
                  className="textarea textarea-bordered tk-491462"
                  rows={4}
                  value={localDescription}
                  onChange={(e) => setLocalDescription(e.target.value)}
                  placeholder="اكتب مواصفات المنتج، الألوان المتوفرة، رقم الهاتف، إمكانية التوصيل لجميع الولايات والدفع عند الاستلام..."
                />
              </div>
            </div>
          </div>

          {/* Card 2: Product Images */}
          <div className="card tk-3e72e6">
            <div className="tk-68ec5a">
              <div className="tk-a58096">
                <ImageIcon size={18} color="#1877f2" />
                <h3 className="tk-b7a874">2. صور المنتج (Photos)</h3>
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
                  className="tk-8251cb"
                />
              </label>
            </div>

            {/* Media Gallery Grid */}
            {media.length === 0 ? (
              <div
                className="tk-c62b52"
              >
                <ImageIcon size={36} color="var(--text-secondary)" className="tk-9734d9" />
                <p className="tk-60bdb1">
                  لم يتم رفع صور للمنتج بعد. يرجى رفع صورة أو أكثر لتضمينها في إعلان الماركتبليس.
                </p>
                <p className="tk-dfc193">
                  (يدعم JPG, PNG, WEBP حتى 10 صور)
                </p>
              </div>
            ) : (
              <div className="tk-6083f6">
                {media.map((item, idx) => (
                  <div
                    key={item.id}
                    className="tk-5ac16a"
                  >
                    <img
                      src={item.url}
                      alt={item.originalName}
                      className="tk-8d74e4"
                    />
                    <div
                      className="tk-6676e8"
                      onClick={() => handleDeleteMedia(item.id)}
                      title="حذف الصورة"
                    >
                      <Trash2 size={13} color="#ef4444" />
                    </div>
                    {idx === 0 && (
                      <span
                        className="tk-2804ff"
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
            className="card tk-0ad3c2"
          >
            <div className="tk-af5b99">
              <Layers size={18} color="#1877f2" />
              <h3 className="tk-b7a874">3. إعدادات النشر والتحكم</h3>
            </div>

            <div className="tk-bdb917">
              <div>
                <label className="tk-74aadc">
                  أقصى نوافذ متزامنة (Max Windows)
                </label>
                <div className="tk-a58096">
                  <input
                    type="number"
                    min={1}
                    max={30}
                    className="input input-bordered tk-b1f03f"
                    value={maxWindows}
                    onChange={(e) => setMaxWindows(Number(e.target.value))}
                    disabled={isPublishing}
                  />
                  <span className="tk-424504">نافذة</span>
                </div>
              </div>

              <div>
                <label className="tk-74aadc">
                  الفاصل الزمني بين فتح النوافذ
                </label>
                <div className="tk-a58096">
                  <input
                    type="number"
                    min={3}
                    max={60}
                    className="input input-bordered tk-b1f03f"
                    value={delaySeconds}
                    onChange={(e) => setDelaySeconds(Number(e.target.value))}
                    disabled={isPublishing}
                  />
                  <span className="tk-424504">ثانية</span>
                </div>
              </div>
            </div>

            {/* Anti-Duplicate Protection Settings Deck */}
            <div
              className="tk-9106bf"
            >
              <div className="tk-f3e473">
                <ShieldCheck size={18} color="#10b981" />
                <span className="tk-026831">
                  نظام الحماية من كشف التكرار (Anti-Duplicate System)
                </span>
                <span
                  className="tk-136116"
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
                  className="tk-053008"
                />
                <div>
                  <div className="tk-0d83c0">
                    ✍️ تعديل بداية ونهاية الوصف باسم الولاية (توليد وصف فريد لكل ولاية)
                  </div>
                  <div className="tk-968226">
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
                  className="tk-053008"
                />
                <div>
                  <div className="tk-0d83c0">
                    ✂️ قص الجوانب تلقائياً لكل ولاية (بصمة بصرية ورقمية فريدة للصور)
                  </div>
                  <div className="tk-968226">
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
                className="tk-62113f"
              />
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: dryRun ? '#b45309' : 'var(--text-primary)' }}>
                  وضع التجربة والمحاكاة الآمنة (Dry-Run Mode)
                </div>
                <div className="tk-13a476">
                  يفتح النوافذ ويملأ البيانات ويرفع الصور ويحدد موقع الولاية دون الضغط على زر Publish الفعلي لتأكيد عمل كل شيء بدقة.
                </div>
              </div>
            </div>

            {/* Start / Stop Buttons */}
            <div className="tk-bccf37">
              {!isPublishing ? (
                <>
                  <button
                    type="button"
                    className="btn btn-primary tk-fbdb7d"
                    onClick={() => handleStartPublish(false)}
                  >
                    <Play size={16} />
                    <span>🚀 بدء النشر الفعلي في {selectedWilayas.length} ولاية عبر 20 نافذة</span>
                  </button>

                  <button
                    type="button"
                    className="btn btn-outline tk-d050e8"
                    onClick={() => handleStartPublish(true)}
                    title="تجربة ملء البيانات وفحص الحقول دون الضغط على زر Publish الفعلي"
                  >
                    <Eye size={15} />
                    <span>محاكاة تجريبية (Dry-Run)</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="btn btn-danger tk-a7d8c9"
                  onClick={handleStopPublish}
                >
                  <StopCircle size={18} />
                  <span>إيقاف عملية النشر الحالية</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right Column: 58 Algerian Wilayas Selector & History */}
        <div className="tk-4402fd">
          {/* Wilayas Selector Card */}
          <div className="card tk-3e72e6">
            <div className="tk-ce5477">
              <div className="tk-a58096">
                <MapPin size={18} color="#1877f2" />
                <h3 className="tk-b7a874">الولايات الجزائرية المستهدفة</h3>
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
            <div className="tk-f2195a">
              <button
                type="button"
                className="btn btn-xs btn-outline tk-2c42ad"
                onClick={handleSelectAllWilayas}
              >
                تحديد الكل (58 ولاية)
              </button>
              <button
                type="button"
                className="btn btn-xs btn-outline tk-2c42ad"
                onClick={handleSelectMajorWilayas}
              >
                الولايات الكبرى (14 ولاية)
              </button>
              <button
                type="button"
                className="btn btn-xs btn-ghost tk-8f60b4"
                onClick={handleDeselectAllWilayas}
              >
                إلغاء التحديد
              </button>
            </div>

            {/* Filter Search Input */}
            <div className="tk-e7d2dc">
              <Search
                size={14}
                color="var(--text-secondary)"
                className="tk-76d86e"
              />
              <input
                type="text"
                className="input input-bordered tk-e5e530"
                value={wilayaSearch}
                onChange={(e) => setWilayaSearch(e.target.value)}
                placeholder="ابحث عن ولاية بالاسم أو الرقم (مثال: الجزائر، وهران، 16)..."
              />
            </div>

            {/* Wilayas Grid / Chips */}
            <div
              className="tk-8d9f80"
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
                    <div className="tk-013fe7">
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
                      className="tk-50c121"
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Publishing History Card */}
          <div className="card tk-3e72e6">
            <div className="tk-eb33c0">
              <div className="tk-a58096">
                <Clock size={18} color="#1877f2" />
                <h3 className="tk-b7a874">سجل النشر في الولايات</h3>
              </div>
              <div className="tk-a58096">
                <span className="tk-0882df">
                  نشر فعلي: <strong className="tk-e1fdc7">{publishedCount}</strong>
                  {dryRunCount > 0 && (
                    <> | محاكاة: <strong className="tk-897f02">{dryRunCount}</strong></>
                  )}{' '}
                  | فشل: <strong className="tk-b1efb0">{failedCount}</strong>
                </span>
                {history.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-xs btn-ghost tk-8f60b4"
                    onClick={handleClearHistory}
                    title="مسح السجل"
                  >
                    مسح
                  </button>
                )}
              </div>
            </div>

            {history.length === 0 ? (
              <div
                className="tk-73944a"
              >
                لا توجد عمليات نشر مسجلة حتى الآن.
              </div>
            ) : (
              <div className="tk-80a4f4">
                <table className="table tk-6309e7">
                  <thead>
                    <tr>
                      <th className="tk-45224f">الولاية</th>
                      <th className="tk-b49581">الحالة</th>
                      <th className="tk-78c59d">التوقيت</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.slice(0, 50).map((h) => (
                      <tr key={h.id}>
                        <td className="tk-a3b143">
                          {h.wilayaCode} - {h.wilayaNameAr}
                        </td>
                        <td className="tk-b49581">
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
                        <td className="tk-c36cc1">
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

