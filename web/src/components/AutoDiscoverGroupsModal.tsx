import { useState } from 'react';
import { Compass, Search, UserPlus, X } from 'lucide-react';

interface AutoDiscoverGroupsModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    mode: 'keyword' | 'discover';
    keyword: string;
    autoJoin: boolean;
    maxGroups: number;
    autoSelect: boolean;
    delaySeconds: number;
  }) => Promise<void>;
}

export function AutoDiscoverGroupsModal({ open, onClose, onSubmit }: AutoDiscoverGroupsModalProps) {
  const [mode, setMode] = useState<'keyword' | 'discover'>('keyword');
  const [keyword, setKeyword] = useState('');
  const [autoJoin, setAutoJoin] = useState(true);
  const [autoSelect, setAutoSelect] = useState(true);
  const [maxGroups, setMaxGroups] = useState(10);
  const [delaySeconds, setDelaySeconds] = useState(10);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleStart = async () => {
    if (mode === 'keyword' && !keyword.trim()) {
      setError('يرجى إدخال كلمة البحث أولاً للبحث عن المجموعات.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await onSubmit({
        mode,
        keyword: keyword.trim(),
        autoJoin,
        maxGroups,
        autoSelect,
        delaySeconds
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر بدء الاستكشاف');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Auto-Discover & Join Facebook Groups">
      <div className="modal-card tk-d58991">
        <div className="card-header">
          <div>
            <h3 className="card-title tk-a58096">
              <Compass size={18} />
              <span>استكشاف وانضمام تلقائي للمجموعات (Auto-Discover &amp; Join)</span>
            </h3>
            <p className="card-desc">
              البحث عن مجموعات فيسبوك بالكلمات المفتاحية أو عبر صفحة Discover، استخراج عدد الأعضاء، والانضمام إليها تلقائياً.
            </p>
          </div>
          <button type="button" className="btn btn-icon btn-ghost" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="card-body">
          {/* Source Selection Tabs */}
          <div className="field">
            <label className="field-label">طريقة الاستكشاف (Discovery Source)</label>
            <div className="tk-b731f5">
              <button
                type="button"
                className={`tk-832375 ${`btn btn-sm ${mode === 'keyword' ? 'btn-primary' : ''}`}`}
                onClick={() => setMode('keyword')}
              >
                <Search size={14} />
                <span>بحث بكلمة مفتاحية (Keyword)</span>
              </button>
              <button
                type="button"
                className={`tk-832375 ${`btn btn-sm ${mode === 'discover' ? 'btn-primary' : ''}`}`}
                onClick={() => setMode('discover')}
              >
                <Compass size={14} />
                <span>استكشاف فيسبوك (Discover)</span>
              </button>
            </div>
          </div>

          {mode === 'keyword' && (
            <div className="field">
              <label className="field-label" htmlFor="discover-keyword-input">
                كلمة البحث أو الكلمات المفتاحية (Keyword / Topic)
              </label>
              <input
                id="discover-keyword-input"
                type="text"
                className="input"
                placeholder="مثال: عقارات الجزائر، بيع وشراء، سيارات، برمجة وتصميم"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                autoFocus
              />
              <span className="field-hint">
                يقوم المتصفح بالبحث في فيسبوك عن المجموعات المتعلقة بهذه الكلمة وجلب الروابط وعدد الأعضاء.
              </span>
            </div>
          )}

          {mode === 'discover' && (
            <div
              className="tk-a61c8d"
            >
              سيقوم المتصفح بفتح صفحة <strong>facebook.com/groups/discover</strong> لاستخراج المجموعات المقترحة لحسابك، قراءة عدد أعضائها، والانضمام إليها تلقائياً.
            </div>
          )}

          {/* Settings Grid */}
          <div className="tk-6886ad">
            <div className="field tk-0c1fb0">
              <label className="field-label" htmlFor="max-groups-select">
                الحد الأقصى للمجموعات (Max Groups)
              </label>
              <select
                id="max-groups-select"
                className="select"
                value={maxGroups}
                onChange={(e) => setMaxGroups(Number(e.target.value))}
              >
                <option value={5}>5 مجموعات</option>
                <option value={10}>10 مجموعات</option>
                <option value={20}>20 مجموعة</option>
                <option value={30}>30 مجموعة</option>
                <option value={50}>50 مجموعة</option>
              </select>
            </div>

            <div className="field tk-0c1fb0">
              <label className="field-label" htmlFor="join-delay-select">
                المهلة بين كل انضمام (Pacing Delay)
              </label>
              <select
                id="join-delay-select"
                className="select"
                value={delaySeconds}
                onChange={(e) => setDelaySeconds(Number(e.target.value))}
              >
                <option value={6}>6 ثوانٍ (سريع)</option>
                <option value={10}>10 ثوانٍ (موصى به وآمن)</option>
                <option value={15}>15 ثانية (فائق الأمان)</option>
                <option value={20}>20 ثانية</option>
              </select>
            </div>
          </div>

          {/* Checkboxes */}
          <div className="tk-630c9b">
            <label className="tk-0d4a12">
              <input
                type="checkbox"
                checked={autoJoin}
                onChange={(e) => setAutoJoin(e.target.checked)}
              />
              <span>الانضمام التلقائي للمجموعات غير المنضم إليها (Auto-Click Join)</span>
            </label>

            <label className="tk-0d4a12">
              <input
                type="checkbox"
                checked={autoSelect}
                onChange={(e) => setAutoSelect(e.target.checked)}
              />
              <span>تحديد المجموعات المضافة تلقائياً لاستخدامها في النشر (Auto-Select for Post)</span>
            </label>
          </div>

          {error && <span className="field-error tk-c303ca">{error}</span>}

          <div className="toolbar tk-864e0d">
            <button type="button" className="btn" onClick={onClose} disabled={submitting}>
              إلغاء
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void handleStart()}
              disabled={submitting}
            >
              <UserPlus size={15} />
              <span>{submitting ? 'جاري الاستكشاف…' : 'بدء الاستكشاف والانضمام التلقائي'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

