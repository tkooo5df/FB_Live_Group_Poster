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
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99999,
        background: 'rgba(0, 0, 0, 0.7)',
        backdropFilter: 'blur(5px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) onClose();
      }}
    >
      <div
        className="card"
        style={{
          width: '100%',
          maxWidth: 640,
          maxHeight: '88vh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.6)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-lg)',
          overflow: 'hidden'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '16px 20px',
            borderBottom: '1px solid var(--border-subtle)',
            background: 'var(--bg-surface)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 'var(--radius-sm)',
                background: 'rgba(37, 99, 235, 0.15)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--brand-primary)'
              }}
            >
              <Briefcase size={18} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                Workspaces &amp; Brands (مساحات العمل وحسابات البراند)
              </h3>
              <p style={{ margin: '2px 0 0', fontSize: 12.5, color: 'var(--text-secondary)' }}>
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
          style={{
            display: 'flex',
            gap: 4,
            padding: '8px 20px',
            borderBottom: '1px solid var(--border-subtle)',
            background: 'var(--bg-surface-subtle)'
          }}
        >
          <button
            type="button"
            className={`btn btn-sm ${tab === 'list' ? 'btn-primary' : ''}`}
            onClick={() => setTab('list')}
            style={{ fontSize: 12.5 }}
          >
            Workspaces List ({workspaces.length})
          </button>
          <button
            type="button"
            className={`btn btn-sm ${tab === 'create' ? 'btn-primary' : ''}`}
            onClick={() => setTab('create')}
            style={{ fontSize: 12.5 }}
          >
            <Plus size={13} />
            <span>New Workspace (إنشاء مساحة جديدة)</span>
          </button>
        </div>

        {/* Body */}
        <div
          style={{
            padding: '16px 20px',
            overflowY: 'auto',
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            gap: 12
          }}
        >
          {error && (
            <div className="banner banner-warn" style={{ padding: '8px 12px', fontSize: 12.5, margin: 0 }}>
              {error}
            </div>
          )}

          {tab === 'create' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                  Workspace / Brand Name (اسم مساحة العمل أو الحساب):
                </label>
                <input
                  type="text"
                  className="input"
                  placeholder="e.g. حساب العقارات، سيارات دبي، المتجر الرئيسي..."
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  disabled={loading}
                  style={{ width: '100%', fontSize: 13.5 }}
                  autoFocus
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                  Brand Color (لون التمييز):
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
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
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                  Description (وصف اختياري):
                </label>
                <input
                  type="text"
                  className="input"
                  placeholder="ملاحظات حول هذا الحساب أو الجمهور المستهدف..."
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  disabled={loading}
                  style={{ width: '100%', fontSize: 13 }}
                />
              </div>

              <div
                style={{
                  padding: '10px 14px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-surface-subtle)',
                  border: '1px solid var(--border-subtle)',
                  fontSize: 12,
                  color: 'var(--text-secondary)',
                  lineHeight: 1.5
                }}
              >
                تبدأ كل مساحة عمل جديدة مستقلة تماماً بنسبة 100%: قائمة مجموعات جديدة (0 مجموعات)، متصفح كروم مستقل بحساباته الخاصة، ورسائل وإعدادات وتحليلات منفصلة بدون أي تداخل مع باقي المساحات.
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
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
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {workspaces.map((ws) => {
                const isActive = ws.id === activeWorkspaceId;
                const isEditing = editingId === ws.id;

                if (isEditing) {
                  return (
                    <div
                      key={ws.id}
                      style={{
                        padding: 12,
                        borderRadius: 'var(--radius-md)',
                        border: '1px solid var(--brand-primary)',
                        background: 'var(--bg-surface-subtle)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10
                      }}
                    >
                      <input
                        type="text"
                        className="input"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        placeholder="Workspace name"
                        style={{ fontSize: 13 }}
                      />
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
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
                        className="input"
                        value={editDesc}
                        onChange={(e) => setEditDesc(e.target.value)}
                        placeholder="Description (optional)"
                        style={{ fontSize: 12.5 }}
                      />
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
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
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          width: 12,
                          height: 12,
                          borderRadius: '50%',
                          background: ws.color || '#2563eb',
                          flexShrink: 0
                        }}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span
                            style={{
                              fontWeight: 700,
                              fontSize: 13.5,
                              color: 'var(--text-primary)',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis'
                            }}
                          >
                            {ws.name}
                          </span>
                          {isActive && (
                            <span
                              className="badge badge-posted"
                              style={{ fontSize: 11, padding: '2px 6px', fontWeight: 600 }}
                            >
                              Active (النشط)
                            </span>
                          )}
                        </div>
                        {ws.description && (
                          <div
                            style={{
                              fontSize: 12,
                              color: 'var(--text-secondary)',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis'
                            }}
                          >
                            {ws.description}
                          </div>
                        )}
                      </div>
                    </div>

                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      {!isActive && (
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={async () => {
                            await onSwitchWorkspace(ws.id);
                            onClose();
                          }}
                          disabled={loading}
                          style={{ fontSize: 12, padding: '4px 10px' }}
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
                          <div style={{ display: 'inline-flex', gap: 4 }}>
                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              style={{ fontSize: 11, padding: '3px 6px' }}
                              onClick={() => handleDelete(ws.id)}
                              disabled={loading}
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ fontSize: 11, padding: '3px 6px' }}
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
          style={{
            padding: '12px 20px',
            borderTop: '1px solid var(--border-subtle)',
            background: 'var(--bg-surface)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}
        >
          <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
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

