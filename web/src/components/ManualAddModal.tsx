import { useState } from 'react';
import { Plus, X } from 'lucide-react';

interface ManualAddModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (rawUrls: string, names: string[]) => Promise<number>;
}

export function ManualAddModal({ open, onClose, onSubmit }: ManualAddModalProps) {
  const [urlsText, setUrlsText] = useState('');
  const [namesText, setNamesText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSave = async () => {
    const names = namesText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (!urlsText.trim() && names.length === 0) {
      setError('Paste at least one Facebook Group URL or group name.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await onSubmit(urlsText, names);
      setUrlsText('');
      setNamesText('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add groups');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Add target groups">
      <div className="modal-card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Add Facebook Groups</h3>
            <p className="card-desc">
              Paste direct group URLs (recommended) or group names to resolve via search.
            </p>
          </div>
          <button type="button" className="btn btn-icon btn-ghost" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="card-body">
          <div className="field">
            <label className="field-label" htmlFor="manual-urls-input">
              Group URLs (one per line)
            </label>
            <textarea
              id="manual-urls-input"
              className="textarea"
              placeholder={'https://www.facebook.com/groups/yourgroup1\nhttps://m.facebook.com/groups/123456789'}
              value={urlsText}
              onChange={(e) => setUrlsText(e.target.value)}
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="manual-names-input">
              Or Group Names (optional, one per line)
            </label>
            <textarea
              id="manual-names-input"
              className="textarea"
              style={{ minHeight: 76 }}
              placeholder="React Developers Community"
              value={namesText}
              onChange={(e) => setNamesText(e.target.value)}
            />
          </div>

          {error && <span className="field-error">{error}</span>}

          <div className="toolbar" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void handleSave()}
              disabled={submitting}
            >
              <Plus size={15} />
              <span>{submitting ? 'Adding…' : 'Add to Group List'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

