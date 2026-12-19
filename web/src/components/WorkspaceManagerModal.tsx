import { useState } from 'react';
import { Briefcase, Check, Palette, Plus, Trash2, X } from 'lucide-react';
import type { WorkspaceItem } from '../types';

export interface WorkspaceManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  workspaces: WorkspaceItem[];
  activeWorkspaceId: string;
  onSwitchWorkspace: (id: string) => Promise<void> | void;
  onCreateWorkspace: (data: { name: string; color?: string; description?: string }) => Promise<void> | void;
  onUpdateWorkspace: (id: string, data: { name?: string; color?: string; description?: string }) => Promise<void> | void;
  onDeleteWorkspace: (id: string) => Promise<void> | void;
}

const PRESET_COLORS = [
  '#2563eb', // Blue
  '#10b981', // Emerald
  '#f59e0b', // Amber
  '#ef4444', // Red
  '#8b5cf6', // Purple
  '#ec4899', // Pink
  '#06b6d4', // Cyan
  '#64748b'  // Slate
];

export function WorkspaceManagerModal({
  isOpen,
  onClose,
  workspaces,
  activeWorkspaceId,
  onSwitchWorkspace,
  onCreateWorkspace,
  onUpdateWorkspace,
  onDeleteWorkspace
}: WorkspaceManagerModalProps) {
  const [tab, setTab] = useState<'list' | 'create'>('list');
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState(PRESET_COLORS[0]);
  const [newDesc, setNewDesc] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleCreate = async () => {
    const trimmed = newName.trim();
    if (!trimmed) {
      setError('يرجى كتابة اسم مساحة العمل (Workspace name is required).');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await onCreateWorkspace({
        name: trimmed,
        color: newColor,
        description: newDesc.trim()
      });
      setNewName('');
      setNewDesc('');
      setTab('list');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create workspace');
    } finally {
      setLoading(false);
    }
  };

  const handleStartEdit = (ws: WorkspaceItem) => {
    setEditingId(ws.id);
    setEditName(ws.name);
    setEditColor(ws.color || PRESET_COLORS[0]);
    setEditDesc(ws.description || '');
  };

  const handleSaveEdit = async () => {
    if (!editingId) return;
    const trimmed = editName.trim();
    if (!trimmed) {
      setError('يرجى كتابة اسم مساحة العمل.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await onUpdateWorkspace(editingId, {
        name: trimmed,
        color: editColor,
        description: editDesc.trim()
      });
      setEditingId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update workspace');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    setLoading(true);
    setError('');
    try {
      await onDeleteWorkspace(id);
      setDeleteConfirmId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete workspace');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="tk-951a57"
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) onClose();
      }}
    >
      <div
        className="card tk-d73d8e"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="tk-908484"
        >
          <div className="tk-15ae1b">
            <div
              className="tk-8a533f"
            >
              <Briefcase size={18} />
            </div>
            <div>
              <h3 className="tk-802d25">
                Workspaces &amp; Brands (مساحات العمل وحسابات البراند)
              </h3>
              <p className="tk-8f572a">
                Each workspace has its own isolated Chrome session, login cookies, targets, and campaigns.
              </p>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-icon btn-ghost"
            onClick={onClose}
            disabled={loading}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        {/* Tab switch */}
        <div
          className="tk-c938af"
        >
          <button
            type="button"
            className={`tk-24d4e8 ${`btn btn-sm ${tab === 'list' ? 'btn-primary' : ''}`}`}
            onClick={() => setTab('list')}
          >
            Workspaces List ({workspaces.length})
          </button>
          <button
            type="button"
            className={`tk-24d4e8 ${`btn btn-sm ${tab === 'create' ? 'btn-primary' : ''}`}`}
            onClick={() => setTab('create')}
          >
            <Plus size={13} />
            <span>New Workspace (إنشاء مساحة جديدة)</span>
          </button>
        </div>

        {/* Body */}
        <div
          className="tk-8ef7a6"
        >
          {error && (
            <div className="banner banner-warn tk-4d2771">
              {error}
            </div>
          )}

          {tab === 'create' ? (
            <div className="tk-49bce7">
              <div>
                <label className="tk-4f4d82">
                  Workspace / Brand Name (اسم مساحة العمل أو الحساب):
                </label>
                <input
                  type="text"
                  className="input tk-9fb53b"
                  placeholder="e.g. حساب العقارات، سيارات دبي، المتجر الرئيسي..."
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  disabled={loading}
                  autoFocus
                />
              </div>

              <div>
                <label className="tk-4f4d82">
                  Brand Color (لون التمييز):
                </label>
                <div className="tk-9a7484">
                  {PRESET_COLORS.map((col) => (
                    <button
                      key={col}
                      type="button"
                      onClick={() => setNewColor(col)}
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: '50%',
                        background: col,
                        border: newColor === col ? '3px solid #fff' : '2px solid transparent',
                        cursor: 'pointer',
                        boxShadow: newColor === col ? `0 0 0 2px ${col}` : 'none',
                        transition: 'transform 0.15s ease'
                      }}
                      title={col}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="tk-4f4d82">
                  Description (وصف اختياري):
                </label>
                <input
                  type="text"
                  className="input tk-2bbde9"
                  placeholder="ملاحظات حول هذا الحساب أو الجمهور المستهدف..."
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  disabled={loading}
                />
              </div>

              <div
                className="tk-ce6cdb"
              >
                تبدأ كل مساحة عمل جديدة مستقلة تماماً بنسبة 100%: قائمة مجموعات جديدة (0 مجموعات)، متصفح كروم مستقل بحساباته الخاصة، ورسائل وإعدادات وتحليلات منفصلة بدون أي تداخل مع باقي المساحات.
              </div>

              <div className="tk-01e767">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setTab('list')}
                  disabled={loading}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={handleCreate}
                  disabled={loading || !newName.trim()}
                >
                  <Plus size={14} />
                  <span>Create Workspace (إنشاء المساحة)</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="tk-6597c4">
              {workspaces.map((ws) => {
                const isActive = ws.id === activeWorkspaceId;
                const isEditing = editingId === ws.id;

                if (isEditing) {
                  return (
                    <div
                      key={ws.id}
                      className="tk-d89d4b"
                    >
                      <input
                        type="text"
                        className="input tk-9eec06"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        placeholder="Workspace name"
                      />
                      <div className="tk-a58096">
                        {PRESET_COLORS.map((col) => (
                          <button
                            key={col}
                            type="button"
                            onClick={() => setEditColor(col)}
                            style={{
                              width: 22,
                              height: 22,
                              borderRadius: '50%',
                              background: col,
                              border: editColor === col ? '2px solid #fff' : 'none',
                              cursor: 'pointer'
                            }}
                          />
                        ))}
                      </div>
                      <input
                        type="text"
                        className="input tk-24d4e8"
                        value={editDesc}
                        onChange={(e) => setEditDesc(e.target.value)}
                        placeholder="Description (optional)"
                      />
                      <div className="tk-f72157">
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setEditingId(null)}
                          disabled={loading}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={handleSaveEdit}
                          disabled={loading || !editName.trim()}
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={ws.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 14px',
                      borderRadius: 'var(--radius-md)',
                      border: isActive
                        ? '1px solid var(--brand-primary)'
                        : '1px solid var(--border-subtle)',
                      background: isActive ? 'var(--brand-soft)' : 'var(--bg-card)',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div className="tk-e9daf4">
                      <div
                        style={{
                          width: 12,
                          height: 12,
                          borderRadius: '50%',
                          background: ws.color || '#2563eb',
                          flexShrink: 0
                        }}
                      />
                      <div className="tk-330f39">
                        <div className="tk-013fe7">
                          <span
                            className="tk-bb36de"
                          >
                            {ws.name}
                          </span>
                          {isActive && (
                            <span
                              className="badge badge-posted tk-5f2069"
                            >
                              Active (النشط)
                            </span>
                          )}
                        </div>
                        {ws.description && (
                          <div
                            className="tk-e869dc"
                          >
                            {ws.description}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="tk-57e084">
                      {!isActive && (
                        <button
                          type="button"
                          className="btn btn-sm btn-primary tk-435129"
                          onClick={async () => {
                            await onSwitchWorkspace(ws.id);
                            onClose();
                          }}
                          disabled={loading}
                        >
                          <Check size={13} />
                          <span>Switch to This (تبديل)</span>
                        </button>
                      )}

                      <button
                        type="button"
                        className="btn btn-icon btn-ghost"
                        onClick={() => handleStartEdit(ws)}
                        disabled={loading}
                        title="Edit Workspace"
                      >
                        <Palette size={13} />
                      </button>

                      {ws.id !== 'default' && workspaces.length > 1 && (
                        deleteConfirmId === ws.id ? (
                          <div className="tk-18a0ac">
                            <button
                              type="button"
                              className="btn btn-sm btn-danger tk-c85caa"
                              onClick={() => handleDelete(ws.id)}
                              disabled={loading}
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm tk-c85caa"
                              onClick={() => setDeleteConfirmId(null)}
                              disabled={loading}
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-icon btn-ghost"
                            onClick={() => setDeleteConfirmId(ws.id)}
                            disabled={loading}
                            title="Delete Workspace"
                          >
                            <Trash2 size={13} />
                          </button>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className="tk-5b2885"
        >
          <span className="tk-c266c2">
            Switching workspace automatically reloads its Chrome session and targets.
          </span>
          <button type="button" className="btn btn-sm" onClick={onClose} disabled={loading}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

