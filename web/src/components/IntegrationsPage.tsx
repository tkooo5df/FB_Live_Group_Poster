import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Code2, Copy, KeyRound, Plus, RefreshCw, ShieldCheck, Trash2, Webhook } from 'lucide-react';
import { api } from '../api';
import type { ExternalIntegrationsResponse } from '../types';

export function IntegrationsPage() {
  const [data, setData] = useState<ExternalIntegrationsResponse | null>(null);
  const [workspaceId, setWorkspaceId] = useState('default');
  const [label, setLabel] = useState('Telegram Tourism Agent');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedId, setCopiedId] = useState('');
  const [selectedSnippet, setSelectedSnippet] = useState<'python' | 'node' | 'curl'>('python');

  const refresh = useCallback(async () => {
    try {
      const res = await api.getIntegrations();
      setData(res);
      if (res.activeWorkspaceId && !workspaceId) {
        setWorkspaceId(res.activeWorkspaceId);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load integrations');
    }
  }, [workspaceId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleCreateKey = async () => {
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await api.createIntegrationKey({
        workspaceId: workspaceId || 'default',
        label: label.trim() || 'External Agent',
        webhookUrl: webhookUrl.trim()
      });
      setData(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create API key');
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = (id: string, value: string) => {
    void navigator.clipboard.writeText(value);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(''), 1800);
  };

  const activeKey = data?.keys?.[0];
  const sampleToken = activeKey?.apiKey || 'fbp_YOUR_WORKSPACE_API_KEY';
  const sampleWs = activeKey?.workspaceId || workspaceId || 'default';
  const baseUrl = window.location.origin;

  const pythonSnippet = `import requests

BASE_URL = "${baseUrl}/api/external/v1"
HEADERS = {"Authorization": "Bearer ${sampleToken}"}

# 1) النشر في مجموعات فيسبوك لمشروع (${sampleWs})
r1 = requests.post(f"{BASE_URL}/groups/post", headers=HEADERS, json={
    "workspaceId": "${sampleWs}",
    "category": "سياحة",  # اختياري: أو استخدم targetIds
    "text": "عرض سياحي جديد من وكيل التلغرام!",
    "mediaUrls": ["https://example.com/photo.jpg"],  # اختياري
    "dryRun": False
})
print(r1.json())

# 2) النشر على مواقع التواصل (TikTok / Instagram / Facebook)
r2 = requests.post(f"{BASE_URL}/social/publish", headers=HEADERS, json={
    "workspaceId": "${sampleWs}",
    "platform": "omni",
    "destinations": ["facebook", "instagram", "tiktok"],
    "caption": "اكتشف رحلتنا القادمة!",
    "mediaUrls": ["https://example.com/reel.mp4"]
})
print(r2.json())

# 3) تشغيل التعليقات التلقائية
r3 = requests.post(f"{BASE_URL}/comments/start", headers=HEADERS, json={
    "workspaceId": "${sampleWs}",
    "templates": ["تواصل معنا على الخاص للحجز!"],
    "postLimit": 10
})
print(r3.json())`;

  const nodeSnippet = `const BASE_URL = "${baseUrl}/api/external/v1";
const HEADERS = {
  "Content-Type": "application/json",
  "Authorization": "Bearer ${sampleToken}"
};

// النشر في المجموعات لمشروع (${sampleWs})
const res = await fetch(\`\${BASE_URL}/groups/post\`, {
  method: "POST",
  headers: HEADERS,
  body: JSON.stringify({
    workspaceId: "${sampleWs}",
    category: "سياحة",
    text: "عرض سياحي جديد من الوكيل!",
    mediaUrls: ["https://example.com/photo.jpg"],
    dryRun: false
  })
});
console.log(await res.json());`;

  const curlSnippet = `# النشر في المجموعات
curl -X POST "${baseUrl}/api/external/v1/groups/post" \\
  -H "Authorization: Bearer ${sampleToken}" \\
  -H "Content-Type: application/json" \\
  -d '{"workspaceId":"${sampleWs}","text":"عرض سياحي جديد!","dryRun":false}'

# النشر على مواقع التواصل
curl -X POST "${baseUrl}/api/external/v1/social/publish" \\
  -H "Authorization: Bearer ${sampleToken}" \\
  -H "Content-Type: application/json" \\
  -d '{"workspaceId":"${sampleWs}","platform":"omni","destinations":["facebook","instagram"],"caption":"رحلة جديدة!"}'

# فحص الحالة
curl -H "Authorization: Bearer ${sampleToken}" "${baseUrl}/api/external/v1/status"`;

  const activeSnippetText =
    selectedSnippet === 'python' ? pythonSnippet : selectedSnippet === 'node' ? nodeSnippet : curlSnippet;

  return (
    <main className="workspace tk-91e647">
      <div className="col-main tk-31b022">
        <section className="card">
          <div className="card-header">
            <div className="card-title-group">
              <span className="step-badge tk-d1e421">
                <Webhook size={15} />
              </span>
              <div>
                <h2 className="card-title">واجهة الربط الخارجية (External Agent &amp; Workspace API)</h2>
                <p className="card-desc">
                  اربط هذا البرنامج مع مشاريعك الأخرى (مثل وكيل التلغرام في مشروع السياحي) لتشغيل النشر في المجموعات، التواصل الاجتماعي، والتعليقات حسب المشروع (Workspace).
                </p>
              </div>
            </div>
            <button type="button" className="btn btn-sm" onClick={() => void refresh()}>
              <RefreshCw size={13} />
              <span>تحديث</span>
            </button>
          </div>

          {errorMsg && (
            <div className="banner banner-danger tk-02d219">
              {errorMsg}
            </div>
          )}

          <div className="tk-858b8a">
            <div className="field-group tk-0c1fb0">
              <label className="field-label">المشروع المرتبط (Workspace)</label>
              <select
                className="input"
                value={workspaceId}
                onChange={(e) => setWorkspaceId(e.target.value)}
              >
                {(data?.workspaces || [{ id: 'default', name: 'Default' }]).map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name} ({ws.id})
                  </option>
                ))}
              </select>
            </div>
            <div className="field-group tk-0c1fb0">
              <label className="field-label">اسم الوكيل / المشروع الخارجي</label>
              <input
                type="text"
                className="input"
                placeholder="مثال: Telegram Tourism Agent"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => void handleCreateKey()}
            >
              <Plus size={14} />
              <span>توليد مفتاح ربط API Key</span>
            </button>
          </div>

          <div className="field-group tk-ae641d">
            <label className="field-label tk-792340">Webhook URL (اختياري)</label>
            <input
              type="text"
              className="input"
              placeholder="http://127.0.0.1:8000/webhook/fb-poster"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
            />
          </div>
        </section>

        {/* Active API Keys List */}
        <section className="card">
          <div className="card-header">
            <div className="card-title-group">
              <span className="step-badge">
                <KeyRound size={14} />
              </span>
              <div>
                <h3 className="card-title">مفاتيح الربط النشطة ({data?.keys.length ?? 0})</h3>
                <p className="card-desc">كل مفتاح يربط الوكيل الخارجي بالمشروع المحدد تلقائياً عند استدعاء الـ API.</p>
              </div>
            </div>
          </div>

          {(data?.keys || []).length === 0 ? (
            <div className="empty-state tk-52a355">
              <ShieldCheck size={24} />
              <span>لا توجد مفاتيح ربط بعد — اختر المشروع واضغط &quot;توليد مفتاح ربط API Key&quot;.</span>
            </div>
          ) : (
            <div className="tk-6597c4">
              {data!.keys.map((k) => {
                const wsName = data?.workspaces.find((w) => w.id === k.workspaceId)?.name || k.workspaceId;
                return (
                  <div
                    key={k.id}
                    className="tk-7b51e1"
                  >
                    <div className="tk-aa2946">
                      <div className="tk-422c89">
                        {k.label} <span className="badge">{wsName}</span>
                      </div>
                      <div className="tk-ece3b7">
                        {k.apiKey}
                      </div>
                    </div>
                    <div className="toolbar-group">
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => handleCopy(k.id, k.apiKey)}
                      >
                        {copiedId === k.id ? <CheckCircle2 size={13} /> : <Copy size={13} />}
                        <span>{copiedId === k.id ? 'تم النسخ' : 'نسخ المفتاح'}</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        onClick={() => void api.deleteIntegrationKey(k.id).then(setData)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Ready-to-use Code Snippets */}
        <section className="card">
          <div className="card-header">
            <div className="card-title-group">
              <span className="step-badge tk-42d62f">
                <Code2 size={14} />
              </span>
              <div>
                <h3 className="card-title">أكواد الربط الجاهزة لوكيل التلغرام / المشاريع الخارجية</h3>
                <p className="card-desc">انسخ الكود مباشرة داخل مشروعك السياحي للتحكم في النشر في المجموعات، السوشيال، والتعليقات.</p>
              </div>
            </div>
            <div className="toolbar-group">
              {(['python', 'node', 'curl'] as const).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  className={`btn btn-sm ${selectedSnippet === lang ? 'btn-primary' : ''}`}
                  onClick={() => setSelectedSnippet(lang)}
                >
                  {lang.toUpperCase()}
                </button>
              ))}
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => handleCopy('snippet', activeSnippetText)}
              >
                {copiedId === 'snippet' ? <CheckCircle2 size={13} /> : <Copy size={13} />}
                <span>{copiedId === 'snippet' ? 'تم النسخ' : 'نسخ الكود'}</span>
              </button>
            </div>
          </div>

          <pre
            className="tk-d24f11"
          >
            {activeSnippetText}
          </pre>
        </section>
      </div>

      {/* Side Column: Endpoints Reference & Audit Log */}
      <div className="col-side tk-31b022">
        <section className="card">
          <div className="card-header">
            <h3 className="card-title">نقاط النهاية (Endpoints)</h3>
          </div>
          <div className="tk-d71ec0">
            <div><strong>POST</strong> /api/external/v1/groups/post</div>
            <div><strong>POST</strong> /api/external/v1/social/publish</div>
            <div><strong>POST</strong> /api/external/v1/comments/start</div>
            <div><strong>POST</strong> /api/external/v1/messaging/start</div>
            <div><strong>POST</strong> /api/external/v1/instagram/story</div>
            <div><strong>POST</strong> /api/external/v1/instagram/comments/start</div>
            <div><strong>POST</strong> /api/external/v1/instagram/outreach/start</div>
            <div><strong>POST</strong> /api/external/v1/linkedin/outreach/start</div>
            <div><strong>POST</strong> /api/external/v1/linkedin/publish</div>
            <div><strong>POST</strong> /api/external/v1/linkedin/cookies</div>
            <div><strong>GET</strong> /api/external/v1/status</div>
            <div><strong>GET</strong> /api/external/v1/workspaces</div>
            <div><strong>POST</strong> /api/external/v1/stop</div>
            <div><strong>POST</strong> /api/external/v1/fblive/call</div>
            <hr className="tk-d796e8" />
            <div><strong>GET</strong> /api/external/v1/browser/tabs</div>
            <div><strong>POST</strong> /api/external/v1/browser/tab</div>
            <div><strong>POST</strong> /api/external/v1/browser/navigate</div>
            <div><strong>GET/POST</strong> /api/external/v1/browser/inspect</div>
            <div><strong>GET/POST</strong> /api/external/v1/browser/screenshot</div>
            <div><strong>POST</strong> /api/external/v1/browser/act</div>
          </div>
        </section>

        <section className="card tk-52dcac">
          <div className="card-header">
            <h3 className="card-title">سجل طلبات الوكلاء الخارجيين</h3>
            <span className="badge">{data?.auditLogs.length ?? 0}</span>
          </div>
          <div className="tk-af039f">
            {(data?.auditLogs || []).length === 0 ? (
              <div className="field-hint">لا توجد طلبات واردة بعد.</div>
            ) : (
              data!.auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="tk-4c89e7"
                >
                  <div className="tk-fdec1e">
                    {log.label} · <span className="badge">{log.workspaceId}</span>
                  </div>
                  <div className="tk-5dc16d">
                    {log.endpoint} {log.detail ? `(${log.detail})` : ''}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
