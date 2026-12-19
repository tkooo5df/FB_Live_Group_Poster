import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Contact,
  Download,
  FolderPlus,
  Globe,
  ImagePlus,
  MessageCircle,
  Power,
  RefreshCw,
  Send,
  Square,
  Trash2,
  Users
} from 'lucide-react';
import { api } from '../api';
import type { WhatsAppStateResponse } from '../types';

function parseContactsFromText(
  raw: string,
  prefix: string
): Array<{ name: string; firstName: string; lastName: string; phone: string }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const seen = new Set<string>();
  const out: Array<{ name: string; firstName: string; lastName: string; phone: string }> = [];
  let idx = 1;
  for (const line of lines) {
    let customName = '';
    let phonePart = line;
    const parts = line.split(/[,;\t|]+/).map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      const phoneIdx = parts.findIndex((p) => /^\+?[\d\s\-()]{7,20}$/.test(p));
      if (phoneIdx !== -1) {
        phonePart = parts[phoneIdx];
        customName = parts.filter((_, i) => i !== phoneIdx).join(' ').trim();
      }
    }
    let digits = phonePart.replace(/[^\d+]/g, '');
    if (digits.startsWith('00')) digits = '+' + digits.slice(2);
    const bareDigits = digits.replace(/\D/g, '');
    if (bareDigits.length < 7 || bareDigits.length > 16) continue;
    const formatted = digits.startsWith('+') ? digits : `+${bareDigits}`;
    if (seen.has(bareDigits)) continue;
    seen.add(bareDigits);

    const fullName = customName || `${prefix.trim() || 'WA'} ${idx}`;
    const nameTokens = fullName.split(/\s+/).filter(Boolean);
    const firstName = nameTokens[0] || fullName;
    const lastName = nameTokens.slice(1).join(' ');
    out.push({ name: fullName, firstName, lastName, phone: formatted });
    idx += 1;
  }
  return out;
}

function triggerBlobDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function WhatsAppPage() {
  const [state, setState] = useState<WhatsAppStateResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [contactPrefix, setContactPrefix] = useState('WA');
  const [groupLink, setGroupLink] = useState('');

  const refresh = useCallback(async () => {
    try {
      const next = await api.getWhatsAppState();
      setState(next);
    } catch {
      // Ignore transient poll errors
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const isRunning = state?.runtime.status === 'running' || state?.runtime.status === 'stopping';

  useEffect(() => {
    const id = window.setInterval(() => {
      void refresh();
    }, isRunning ? 1200 : 4000);
    return () => window.clearInterval(id);
  }, [isRunning, refresh]);

  const updateSetting = async (patch: Partial<WhatsAppStateResponse['settings']>) => {
    setState((prev) => (prev ? { ...prev, settings: { ...prev.settings, ...patch } } : prev));
    try {
      const next = await api.updateWhatsAppSettings(patch);
      setState(next);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر حفظ الإعدادات');
    }
  };

  const runAction = async (fn: () => Promise<WhatsAppStateResponse>, okText?: string) => {
    setBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const next = await fn();
      setState(next);
      if (okText) setStatusMsg(okText);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'حدث خطأ');
    } finally {
      setBusy(false);
    }
  };

  const rt = state?.runtime;
  const settings = state?.settings;

  const parsedContacts = useMemo(
    () => parseContactsFromText(settings?.numbersText ?? '', contactPrefix),
    [settings?.numbersText, contactPrefix]
  );

  const handleDownloadVcf = () => {
    setErrorMsg('');
    if (parsedContacts.length === 0) {
      setErrorMsg('أدخل رقماً واحداً على الأقل في قائمة الأرقام لتوليد ملف جهات الاتصال.');
      return;
    }
    const vcf = parsedContacts
      .map((c) =>
        [
          'BEGIN:VCARD',
          'VERSION:3.0',
          `FN:${c.name}`,
          `N:${c.lastName};${c.firstName};;;`,
          `TEL;TYPE=CELL:${c.phone}`,
          'END:VCARD'
        ].join('\r\n')
      )
      .join('\r\n');
    triggerBlobDownload(`whatsapp-contacts-${parsedContacts.length}.vcf`, vcf, 'text/vcard;charset=utf-8');
    setStatusMsg(`تم توليد وتحميل ملف vCard يحتوي على ${parsedContacts.length} جهة اتصال.`);
  };

  const handleDownloadCsv = () => {
    setErrorMsg('');
    if (parsedContacts.length === 0) {
      setErrorMsg('أدخل رقماً واحداً على الأقل في قائمة الأرقام لتوليد ملف جهات الاتصال.');
      return;
    }
    const escapeCsv = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const rows = [
      'Name,Given Name,Family Name,Phone 1 - Type,Phone 1 - Value',
      ...parsedContacts.map(
        (c) =>
          `${escapeCsv(c.name)},${escapeCsv(c.firstName)},${escapeCsv(c.lastName)},Mobile,${escapeCsv(c.phone)}`
      )
    ];
    triggerBlobDownload(`google-contacts-${parsedContacts.length}.csv`, '\uFEFF' + rows.join('\r\n'), 'text/csv;charset=utf-8');
    setStatusMsg(`تم توليد وتحميل ملف Google Contacts CSV يحتوي على ${parsedContacts.length} جهة اتصال.`);
  };

  return (
    <main className="workspace tk-91e647">
      <div className="col-main tk-31b022">
        {/* Header & Browser Login Card */}
        <section className="card">
          <div className="card-header">
            <div className="card-title-group">
              <span className="step-badge tk-52a134">
                <MessageCircle size={15} />
              </span>
              <div>
                <h2 className="card-title">WhatsApp Web Automation (إرسال رسائل + إنشاء مجموعات)</h2>
                <p className="card-desc">
                  افتح متصفح WhatsApp Web وسجّل الدخول بمسح QR مرة واحدة، ثم أرسل الرسائل والوسائط أو أنشئ المجموعات تلقائياً.
                </p>
              </div>
            </div>
            <span className={`status-badge ${rt?.loggedIn ? 'is-success' : 'is-neutral'}`}>
              {rt?.loggedIn ? 'مسجل الدخول ●' : rt?.browserOpen ? 'بانتظار مسح QR' : 'المتصفح مغلق'}
            </span>
          </div>

          <div className="toolbar-group tk-44580d">
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => void runAction(() => api.launchWhatsAppBrowser(), 'تم فتح WhatsApp Web')}
            >
              <Globe size={14} />
              <span>فتح متصفح WhatsApp Web</span>
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => void runAction(() => api.checkWhatsAppLogin())}
            >
              <RefreshCw size={14} />
              <span>فحص تسجيل الدخول</span>
            </button>
            {rt?.browserOpen && (
              <button
                type="button"
                className="btn btn-ghost"
                disabled={busy}
                onClick={() => void runAction(() => api.closeWhatsAppBrowser(), 'تم إغلاق المتصفح')}
              >
                <Power size={14} />
                <span>إغلاق المتصفح</span>
              </button>
            )}
          </div>

          {errorMsg && (
            <div className="banner banner-warn tk-171a67">
              <span>{errorMsg}</span>
            </div>
          )}
          {statusMsg && (
            <div className="banner tk-26defa">
              <CheckCircle2 size={15} color="#25D366" />
              <span>{statusMsg}</span>
            </div>
          )}
        </section>

        {/* Numbers + Message + Media Card */}
        <section className="card">
          <div className="card-header">
            <div className="card-title-group">
              <span className="step-badge">1</span>
              <div>
                <h2 className="card-title">الأرقام والرسالة والوسائط (صورة أو فيديو)</h2>
                <p className="card-desc">ضع رقماً أو قائمة أرقام مع رمز الدولة (كل رقم في سطر، مثال: 213555123456)</p>
              </div>
            </div>
          </div>

          <div className="field-group">
            <label className="field-label">قائمة الأرقام (مع رمز الدولة بدون + أو مع +)</label>
            <textarea
              className="input tk-617e04"
              rows={5}
              placeholder={'213555123456\n213661987654\n+213770112233'}
              value={settings?.numbersText ?? ''}
              disabled={isRunning}
              onChange={(e) => void updateSetting({ numbersText: e.target.value })}
            />
          </div>

          <div className="field-group">
            <div className="tk-4ca0a0">
              <label className="field-label tk-0c1fb0">نص الرسالة</label>
              <button
                type="button"
                className="btn btn-ghost tk-3e0140"
                disabled={isRunning}
                onClick={() =>
                  void updateSetting({
                    message: `${settings?.message ?? ''}${(settings?.message ?? '').endsWith(' ') || !(settings?.message ?? '') ? '' : ' '}{name}`
                  })
                }
              >
                + إدراج كود الاسم <code>{'{name}'}</code>
              </button>
            </div>
            <textarea
              className="input"
              rows={4}
              placeholder="مثال: مرحباً {name}، ..."
              value={settings?.message ?? ''}
              disabled={isRunning}
              onChange={(e) => void updateSetting({ message: e.target.value })}
            />
            <div className="field-hint">
              ضع <code>{'{name}'}</code> أو <code>{'{الاسم}'}</code> داخل الرسالة ليتم استبداله تلقائياً باسم كل شخص من القائمة (مثل <code>sal bennacer</code>).
            </div>
          </div>

          <div className="tk-c73add">
            <label className="btn tk-62113f">
              <ImagePlus size={14} />
              <span>إرفاق صورة أو فيديو</span>
              <input
                type="file"
                accept="image/*,video/*"
                multiple
                className="tk-8251cb"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    void runAction(() => api.uploadWhatsAppMedia(e.target.files!), 'تم رفع الملف بنجاح');
                    e.target.value = '';
                  }
                }}
              />
            </label>

            <div className="tk-b85d52">
              <div className="field-group tk-1c44aa">
                <label className="field-label tk-792340">التأخير بين الأرقام (ثانية)</label>
                <input
                  type="number"
                  min={2}
                  max={60}
                  className="input"
                  disabled={isRunning}
                  value={settings?.delaySeconds ?? 5}
                  onChange={(e) => void updateSetting({ delaySeconds: Math.max(2, Number(e.target.value) || 5) })}
                />
              </div>
              <div className="field-group tk-1c44aa">
                <label className="field-label tk-792340">سكون بعد كل (شخص)</label>
                <input
                  type="number"
                  min={0}
                  max={1000}
                  className="input"
                  disabled={isRunning}
                  value={settings?.restEveryCount ?? 15}
                  onChange={(e) => void updateSetting({ restEveryCount: Math.max(0, Math.round(Number(e.target.value) || 0)) })}
                />
              </div>
              <div className="field-group tk-1c44aa">
                <label className="field-label tk-792340">مدة السكون (دقيقة)</label>
                <input
                  type="number"
                  min={0}
                  max={180}
                  className="input"
                  disabled={isRunning}
                  value={settings?.restMinutes ?? 10}
                  onChange={(e) => void updateSetting({ restMinutes: Math.max(0, Number(e.target.value) || 0) })}
                />
              </div>
            </div>
          </div>

          {(state?.media?.length || 0) > 0 && (
            <div className="tk-dd396f">
              {state!.media.map((m) => (
                <div
                  key={m.id}
                  className="tk-ff6490"
                >
                  <span>{m.originalName || m.filename}</span>
                  <button
                    type="button"
                    className="btn btn-icon btn-ghost"
                    onClick={() => void runAction(() => api.deleteWhatsAppMedia(m.id))}
                    title="حذف"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="toolbar-group tk-cbdb4d">
            {!isRunning ? (
              <button
                type="button"
                className="btn btn-primary tk-2e8140"
                disabled={busy}
                onClick={() =>
                  void runAction(() =>
                    api.sendWhatsAppMessages({
                      numbersText: settings?.numbersText,
                      message: settings?.message,
                      delaySeconds: settings?.delaySeconds,
                      restEveryCount: settings?.restEveryCount,
                      restMinutes: settings?.restMinutes
                    })
                  )
                }
              >
                <Send size={14} />
                <span>إرسال الرسالة والوسائط للأرقام</span>
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-danger tk-6f4e36"
                onClick={() => void runAction(() => api.stopWhatsApp())}
              >
                <Square size={14} />
                <span>إيقاف الإرسال</span>
              </button>
            )}
          </div>
        </section>

        {/* Create Group Card */}
        <section className="card">
          <div className="card-header">
            <div className="card-title-group">
              <span className="step-badge tk-42d62f">
                <Users size={15} />
              </span>
              <div>
                <h2 className="card-title">إنشاء مجموعة واتساب وإضافة الأرقام</h2>
                <p className="card-desc">ينشئ مجموعة جديدة بالاسم المحدد ويضيف إليها الأرقام الموضوعة أعلاه تلقائياً.</p>
              </div>
            </div>
          </div>

          <div className="tk-b85d52">
            <div className="field-group tk-f83afd">
              <label className="field-label">اسم المجموعة الجديدة</label>
              <input
                type="text"
                className="input"
                placeholder="مثال: عملاء المتجر VIP"
                disabled={isRunning}
                value={settings?.groupName ?? ''}
                onChange={(e) => void updateSetting({ groupName: e.target.value })}
              />
            </div>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || isRunning}
              onClick={() =>
                void runAction(() =>
                  api.createWhatsAppGroup({
                    groupName: settings?.groupName,
                    numbersText: settings?.numbersText
                  })
                )
              }
            >
              <FolderPlus size={14} />
              <span>إنشاء المجموعة وإضافة الأرقام</span>
            </button>
          </div>

          <div
            className="tk-da75f7"
          >
            <div className="field-group tk-f83afd">
              <label className="field-label">أو أضف الأرقام لمجموعة موجودة (رابط دعوة المجموعة)</label>
              <input
                type="text"
                className="input"
                placeholder="https://chat.whatsapp.com/..."
                disabled={isRunning}
                value={groupLink}
                onChange={(e) => setGroupLink(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || isRunning}
              onClick={() =>
                void runAction(() =>
                  api.addWhatsAppGroupMembers({
                    groupLink,
                    numbersText: settings?.numbersText
                  })
                )
              }
            >
              <Users size={14} />
              <span>إضافة الأرقام للمجموعة الموجودة</span>
            </button>
          </div>
        </section>

        {/* Bulk Contacts Generator (.vcf / Google CSV) Card */}
        <section className="card">
          <div className="card-header">
            <div className="card-title-group">
              <span className="step-badge tk-549ed7">
                <Contact size={15} />
              </span>
              <div>
                <h2 className="card-title">مولّد ملف جهات الاتصال (1000+ رقم دفعة واحدة)</h2>
                <p className="card-desc">
                  يحوّل قائمة الأرقام أعلاه إلى ملف <code>.vcf</code> أو Google Contacts <code>.csv</code> لاستيرادها في هاتفك دفعة واحدة خلال ثوانٍ فتظهر تلقائياً في واتساب.
                </p>
              </div>
            </div>
            <span className="status-badge is-neutral">{parsedContacts.length} رقم جاهز</span>
          </div>

          <div className="tk-b85d52">
            <div className="field-group tk-71b198">
              <label className="field-label">بادئة اسم جهة الاتصال (مثلاً: عميل)</label>
              <input
                type="text"
                className="input"
                placeholder="WA"
                value={contactPrefix}
                onChange={(e) => setContactPrefix(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="btn btn-primary"
              disabled={parsedContacts.length === 0}
              onClick={handleDownloadVcf}
            >
              <Download size={14} />
              <span>تحميل ملف .vcf ({parsedContacts.length})</span>
            </button>
            <button
              type="button"
              className="btn"
              disabled={parsedContacts.length === 0}
              onClick={handleDownloadCsv}
            >
              <Download size={14} />
              <span>تحميل Google CSV</span>
            </button>
          </div>
          <div className="field-hint tk-15d9cd">
            افتح ملف <code>.vcf</code> على الهاتف مباشرة، أو ارفع ملف <code>.csv</code> / <code>.vcf</code> على <strong>contacts.google.com</strong> ليتم حفظ جميع الأرقام ومزامنتها مع واتساب ويب.
          </div>
        </section>
      </div>

      {/* Side Column: Stats & Live Logs */}
      <div className="col-side tk-31b022">
        <section className="card">
          <div className="card-header">
            <h3 className="card-title">حالة التنفيذ</h3>
            <span className={`status-badge ${isRunning ? 'is-success' : 'is-neutral'}`}>
              {rt?.status || 'idle'}
            </span>
          </div>
          <div className="stats-row tk-7f7a71">
            <div className="stat-box">
              <div className="stat-label">الإجمالي</div>
              <div className="stat-value">{rt?.totalCount ?? 0}</div>
            </div>
            <div className="stat-box">
              <div className="stat-label">نجح</div>
              <div className="stat-value tk-001f8d">{rt?.sentCount ?? 0}</div>
            </div>
            <div className="stat-box">
              <div className="stat-label">فشل/تخطي</div>
              <div className="stat-value tk-b1efb0">{rt?.failedCount ?? 0}</div>
            </div>
          </div>
          {rt?.currentTarget && (
            <div className="field-hint tk-15d9cd">
              الحالي: <strong>{rt.currentTarget}</strong>
            </div>
          )}
        </section>

        <section className="card tk-52dcac">
          <div className="card-header">
            <h3 className="card-title">سجل عمليات واتساب</h3>
          </div>
          <div className="tk-69fa3e">
            {(rt?.logs || []).length === 0 ? (
              <div className="field-hint">لا توجد عمليات بعد. افتح المتصفح وسجّل الدخول للبدء.</div>
            ) : (
              rt!.logs.map((l) => (
                <div
                  key={l.id}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 8,
                    fontSize: 12,
                    background: 'var(--bg-surface-subtle)',
                    borderRight: `3px solid ${
                      l.level === 'success'
                        ? '#25D366'
                        : l.level === 'warn'
                          ? '#f59e0b'
                          : l.level === 'error'
                            ? '#ef4444'
                            : '#3b82f6'
                    }`
                  }}
                >
                  {l.message}
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </main>
  );
}

