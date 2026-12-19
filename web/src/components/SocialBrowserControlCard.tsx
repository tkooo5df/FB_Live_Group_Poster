import { useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  Monitor,
  RefreshCw,
  ScanSearch,
  ShieldCheck
} from 'lucide-react';
import type { RuntimeState, SocialDomInspection } from '../types';

interface SocialBrowserControlCardProps {
  platform: 'tiktok' | 'instagram';
  runtime: RuntimeState;
  inspection: SocialDomInspection | null;
  busyBrowser: boolean;
  onOpenLogin: () => void;
  onCheckLogin: () => void;
  onInspectControls: () => void;
  onSubmitBrowserLogin: (creds: { username: string; password: string }) => Promise<void>;
  onFocusBrowser: () => Promise<void>;
}

function formatDateTime(iso: string | null | undefined) {
  if (!iso) return 'Not checked';
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

export function SocialBrowserControlCard({
  platform,
  runtime,
  inspection,
  busyBrowser,
  onOpenLogin,
  onCheckLogin,
  onInspectControls,
  onSubmitBrowserLogin,
  onFocusBrowser
}: SocialBrowserControlCardProps) {
  const [loginDrawerOpen, setLoginDrawerOpen] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const isBusy =
    busyBrowser ||
    runtime.status === 'social_checking' ||
    runtime.status === 'social_publishing' ||
    runtime.status === 'running' ||
    runtime.status === 'importing';

  const auth = runtime.socialAuth || {
    tiktokLoggedIn: null,
    instagramLoggedIn: null,
    checkedAt: null
  };
  const isLoggedIn = platform === 'tiktok' ? auth.tiktokLoggedIn : auth.instagramLoggedIn;
  const label = platform === 'tiktok' ? 'TikTok Studio' : 'Instagram Web';
  const targetUrl =
    platform === 'tiktok' ? 'tiktok.com/tiktokstudio/upload' : 'instagram.com';

  const platformInspection =
    platform === 'tiktok' ? inspection?.tiktok : inspection?.instagram;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password || submitting || isBusy) return;
    setSubmitting(true);
    try {
      await onSubmitBrowserLogin({ username: username.trim(), password });
      setPassword('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="card">
      <div className="card-header">
        <div className="card-title-group">
          <span className="step-badge">1</span>
          <div>
            <h2 className="card-title">{label} — Single Browser Control &amp; Sign In</h2>
            <p className="card-desc">
              Uses the same single persistent Chrome browser ({targetUrl}) so sessions and cookies stay together locally.
            </p>
          </div>
        </div>
        {isLoggedIn === true ? (
          <span className="status-badge is-posted">
            <CheckCircle2 size={13} />
            <span>Connected</span>
          </span>
        ) : isLoggedIn === false ? (
          <span className="status-badge is-warn">Login Needed</span>
        ) : (
          <span className="status-badge is-neutral">Not Checked</span>
        )}
      </div>

      <div className="card-body">
        <div className="action-row">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setLoginDrawerOpen((v) => !v)}
            disabled={isBusy}
          >
            <KeyRound size={15} />
            <span>
              {loginDrawerOpen
                ? 'Hide Browser Login Controls'
                : 'Control Browser: Enter Username & Password'}
            </span>
          </button>

          <button
            type="button"
            className="btn"
            onClick={onOpenLogin}
            disabled={isBusy}
          >
            <ExternalLink size={15} />
            <span>Open {platform === 'tiktok' ? 'TikTok' : 'Instagram'} in Chrome</span>
          </button>

          <button
            type="button"
            className="btn"
            onClick={onCheckLogin}
            disabled={isBusy}
          >
            <RefreshCw size={15} />
            <span>Check Login</span>
          </button>

          <button
            type="button"
            className="btn"
            onClick={onInspectControls}
            disabled={isBusy}
          >
            <ScanSearch size={15} />
            <span>Discover Page Buttons &amp; Controls</span>
          </button>
        </div>

        {loginDrawerOpen && (
          <form className="social-login-panel" onSubmit={handleSubmit}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 13.5 }}>
                Enter {platform === 'tiktok' ? 'TikTok' : 'Instagram'} Username &amp; Password in Chrome
              </strong>
              <button
                type="button"
                className="btn btn-sm"
                disabled={isBusy}
                onClick={() => void onFocusBrowser()}
              >
                <Monitor size={14} />
                <span>Bring Chrome Window to Front</span>
              </button>
            </div>

            <p className="field-hint" style={{ margin: 0 }}>
              Typed directly into the shared Chrome browser window. Passwords are never saved to disk or logs — cookies remain stored locally in Chrome.
            </p>

            <div className="friends-settings-grid">
              <div className="field-group">
                <label className="field-label" htmlFor={`${platform}-login-user`}>
                  <span>Username, Email, or Phone</span>
                </label>
                <input
                  id={`${platform}-login-user`}
                  type="text"
                  autoComplete="off"
                  className="input"
                  placeholder={platform === 'tiktok' ? '@username or email' : 'username or email'}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor={`${platform}-login-pass`}>
                  <span>Password</span>
                </label>
                <div className="password-input-wrap">
                  <input
                    id={`${platform}-login-pass`}
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="off"
                    className="input"
                    placeholder="Account password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="password-eye-btn"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>
            </div>

            <div className="action-row">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={isBusy || submitting || !username.trim() || !password}
              >
                <LogIn size={15} />
                <span>
                  {submitting
                    ? 'Filling & Signing In…'
                    : `Fill Credentials & Sign In to ${platform === 'tiktok' ? 'TikTok' : 'Instagram'}`}
                </span>
              </button>
              <span className="field-hint">
                If 2FA code or puzzle appears, use Chrome or enable Control mode in Live Browser Preview.
              </span>
            </div>
          </form>
        )}

        {platformInspection && (
          <div className="banner banner-info" style={{ fontSize: 12.5 }}>
            <div className="banner-title">
              <ShieldCheck size={15} />
              <span>
                Discovered Live DOM Controls ({formatDateTime(inspection?.inspectedAt)})
              </span>
            </div>
            <div>
              <strong>URL:</strong> {platformInspection.dom?.url || '—'}
              <br />
              <strong>Status:</strong>{' '}
              {platformInspection.auth?.loggedIn ? 'Logged in' : 'Login required'} —{' '}
              {platformInspection.dom?.fileInputs?.length ?? 0} file input(s),{' '}
              {platformInspection.dom?.editors?.length ?? 0} caption/editor field(s),{' '}
              {platformInspection.dom?.controls?.length ?? 0} button/toggle control(s).
            </div>
            {platformInspection.dom?.controls && platformInspection.dom.controls.length > 0 && (
              <div style={{ marginTop: 6, maxHeight: 140, overflowY: 'auto', fontSize: 11.5 }}>
                {platformInspection.dom.controls.slice(0, 18).map((c, idx) => (
                  <div key={`${c.tag}-${idx}`}>
                    <code>{c.tag}</code>
                    {c.role ? ` [${c.role}]` : ''}: {c.text || c.aria || c.e2e}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

