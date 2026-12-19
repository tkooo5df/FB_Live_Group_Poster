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
    <main className="workspace" style={{ maxWidth: 1380, margin: '0 auto', padding: '20px 24px' }}>
      <div className="col-main" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <section className="card">
          <div className="card-header">
            <div className="card-title-group">
              <span className="step-badge" style={{ background: '#6366f1', color: '#fff' }}>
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
            <div className="banner banner-danger" style={{ marginBottom: 12 }}>
              {errorMsg}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr auto', gap: 10, alignItems: 'end' }}>
            <div className="field-group" style={{ margin: 0 }}>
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
            <div className="field-group" style={{ margin: 0 }}>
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

          <div className="field-group" style={{ marginTop: 10, marginBottom: 0 }}>
            <label className="field-label" style={{ fontSize: 11.5 }}>Webhook URL (اختياري)</label>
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
            <div className="empty-state" style={{ padding: 24 }}>
              <ShieldCheck size={24} />
              <span>لا توجد مفاتيح ربط بعد — اختر المشروع واضغط &quot;توليد مفتاح ربط API Key&quot;.</span>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {data!.keys.map((k) => {
                const wsName = data?.workspaces.find((w) => w.id === k.workspaceId)?.name || k.workspaceId;
                return (
                  <div
                    key={k.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      flexWrap: 'wrap',
                      padding: '10px 12px',
                      borderRadius: 10,
                      background: 'var(--bg-surface-subtle)',
                      border: '1px solid var(--border-subtle)'
                    }}
                  >
                    <div style={{ minWidth: 200 }}>
                      <div style={{ fontWeight: 700, fontSize: 13 }}>
                        {k.label} <span className="badge">{wsName}</span>
                      </div>
                      <div style={{ fontFamily: 'monospace', fontSize: 12, color: 'var(--text-secondary)', marginTop: 3 }}>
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
              <span className="step-badge" style={{ background: '#0ea5e9', color: '#fff' }}>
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
            style={{
              margin: 0,
              padding: 14,
              borderRadius: 10,
              background: '#0b0f19',
              color: '#a7f3d0',
              fontFamily: 'monospace',
              fontSize: 12,
              overflowX: 'auto',
              direction: 'ltr',
              textAlign: 'left'
            }}
          >
            {activeSnippetText}
          </pre>
        </section>
      </div>

      {/* Side Column: Endpoints Reference & Audit Log */}
      <div className="col-side" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <section className="card">
          <div className="card-header">
            <h3 className="card-title">نقاط النهاية (Endpoints)</h3>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12, direction: 'ltr', fontFamily: 'monospace' }}>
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
            <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '4px 0' }} />
            <div><strong>GET</strong> /api/external/v1/browser/tabs</div>
            <div><strong>POST</strong> /api/external/v1/browser/tab</div>
            <div><strong>POST</strong> /api/external/v1/browser/navigate</div>
            <div><strong>GET/POST</strong> /api/external/v1/browser/inspect</div>
            <div><strong>GET/POST</strong> /api/external/v1/browser/screenshot</div>
            <div><strong>POST</strong> /api/external/v1/browser/act</div>
          </div>
        </section>

        <section className="card" style={{ flex: 1 }}>
          <div className="card-header">
            <h3 className="card-title">سجل طلبات الوكلاء الخارجيين</h3>
            <span className="badge">{data?.auditLogs.length ?? 0}</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 380, overflowY: 'auto' }}>
            {(data?.auditLogs || []).length === 0 ? (
              <div className="field-hint">لا توجد طلبات واردة بعد.</div>
            ) : (
              data!.auditLogs.map((log) => (
                <div
                  key={log.id}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: 'var(--bg-surface-subtle)',
                    border: '1px solid var(--border-subtle)',
                    fontSize: 12
                  }}
                >
                  <div style={{ fontWeight: 700 }}>
                    {log.label} · <span className="badge">{log.workspaceId}</span>
                  </div>
                  <div style={{ fontFamily: 'monospace', fontSize: 11.5, marginTop: 2 }}>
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
