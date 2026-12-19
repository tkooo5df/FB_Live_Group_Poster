import { useEffect, useMemo, useState } from 'react';
import { CheckSquare, Plus, Search, Users, X } from 'lucide-react';
import type { GroupTarget } from '../types';

export interface CategoryPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: 'create' | 'edit';
  initialCategoryName?: string;
  existingCategories: string[];
  targets: GroupTarget[];
  preSelectedIds?: string[];
  onSave: (payload: {
    categoryName: string;
    selectedTargetIds: string[];
    oldCategoryName?: string;
  }) => Promise<void> | void;
}

function formatMembers(num: number | null | undefined): string {
  if (typeof num !== 'number') return '0';
  return num.toLocaleString();
}

export function CategoryPickerModal({
  isOpen,
  onClose,
  mode,
  initialCategoryName = '',
  existingCategories,
  targets,
  preSelectedIds = [],
  onSave
}: CategoryPickerModalProps) {
  const [catName, setCatName] = useState(initialCategoryName);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set(preSelectedIds));
  const [search, setSearch] = useState('');
  const [filterCat, setFilterCat] = useState<string>('all');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setCatName(initialCategoryName);
      setSelectedIds(new Set(preSelectedIds));
      setSearch('');
      setFilterCat('all');
      setError('');
      setSaving(false);
    }
  }, [isOpen, initialCategoryName, preSelectedIds]);

  const filteredTargets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return targets.filter((t) => {
      if (filterCat !== 'all') {
        const tCat = (t.category || 'عام').trim().toLowerCase();
        if (tCat !== filterCat.toLowerCase()) return false;
      }
      if (!q) return true;
      const title = (t.name || t.value).toLowerCase();
      return title.includes(q) || t.value.toLowerCase().includes(q);
    });
  }, [targets, search, filterCat]);

  if (!isOpen) return null;

  const handleToggleGroup = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleSelectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const t of filteredTargets) {
        next.add(t.id);
      }
      return next;
    });
  };

  const handleDeselectAll = () => {
    setSelectedIds(new Set());
  };

  const handleSave = async () => {
    const trimmed = catName.trim();
    if (!trimmed) {
      setError('يرجى إدخال اسم التصنيف (Category name is required).');
      return;
    }

    if (mode === 'create') {
      const exists = existingCategories.some(
        (c) => c.toLowerCase() === trimmed.toLowerCase()
      );
      if (exists) {
        setError(`التصنيف "${trimmed}" موجود مسبقاً. اختر اسماً آخر.`);
        return;
      }
    } else if (mode === 'edit') {
      const isOtherExist = existingCategories.some(
        (c) =>
          c.toLowerCase() === trimmed.toLowerCase() &&
          c.toLowerCase() !== initialCategoryName.toLowerCase()
      );
      if (isOtherExist) {
        setError(`اسم التصنيف "${trimmed}" موجود مسبقاً.`);
        return;
      }
    }

    setSaving(true);
    setError('');
    try {
      await onSave({
        categoryName: trimmed,
        selectedTargetIds: Array.from(selectedIds),
        oldCategoryName: mode === 'edit' ? initialCategoryName : undefined
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'فشل حفظ التصنيف');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(0, 0, 0, 0.65)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div
        className="card"
        style={{
          width: '100%',
          maxWidth: 680,
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.5)',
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
          <div>
            <h3
              style={{
                margin: 0,
                fontSize: 16,
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                color: 'var(--text-primary)'
              }}
            >
              {mode === 'edit' ? (
                <>
                  <span>Edit Category: &quot;{initialCategoryName}&quot; (تعديل التصنيف ومجموعاته)</span>
                </>
              ) : (
                <>
                  <Plus size={18} style={{ color: 'var(--brand-primary)' }} />
                  <span>Create Category &amp; Assign Groups (إنشاء تصنيف وتحديد المجموعات)</span>
                </>
              )}
            </h3>
            <p
              style={{
                margin: '4px 0 0',
                fontSize: 12.5,
                color: 'var(--text-secondary)'
              }}
            >
              {mode === 'edit'
                ? 'Rename this category or update which groups are assigned to it directly from the list below.'
                : 'Enter category name and check the groups you want to assign to this category directly.'}
            </p>
          </div>
          <button
            type="button"
            className="btn btn-icon btn-ghost"
            onClick={onClose}
            disabled={saving}
            aria-label="Close dialog"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div
          style={{
            padding: '16px 20px',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
            overflowY: 'auto',
            flex: 1
          }}
        >
          {error && (
            <div
              className="banner banner-warn"
              style={{ padding: '8px 12px', fontSize: 12.5, margin: 0 }}
            >
              {error}
            </div>
          )}

          {/* Category Name Input */}
          <div>
            <label
              style={{
                display: 'block',
                fontSize: 13,
                fontWeight: 600,
                marginBottom: 6,
                color: 'var(--text-primary)'
              }}
            >
              {mode === 'edit'
                ? 'Category Name (اسم التصنيف بعد التعديل):'
                : 'Category Name (اسم التصنيف الجديد):'}
            </label>
            <input
              type="text"
              className="input"
              placeholder="e.g. عقارات، سيارات، تجارة إلكترونية، بيع وشراء..."
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSave();
              }}
              disabled={saving}
              style={{ width: '100%', fontSize: 13.5 }}
              autoFocus
            />
          </div>

          {/* Group Picker Section */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-md)',
              padding: 12,
              background: 'var(--bg-surface-subtle)'
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 8
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>
                  Pick Groups from List (تحديد المجموعات لهذا التصنيف):
                </span>
                <span className="badge badge-pending" style={{ fontWeight: 700 }}>
                  {selectedIds.size} of {targets.length} Selected
                </span>
              </div>

              <div style={{ display: 'inline-flex', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: '3px 8px', fontSize: 12 }}
                  onClick={handleSelectAllFiltered}
                  disabled={saving}
                >
                  Select Filtered ({filteredTargets.length})
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: '3px 8px', fontSize: 12 }}
                  onClick={handleDeselectAll}
                  disabled={selectedIds.size === 0 || saving}
                >
                  Deselect All
                </button>
              </div>
            </div>

            {/* Search & Filter inside the modal */}
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <div className="input-wrap" style={{ flex: 1 }}>
                <Search size={14} className="input-icon" />
                <input
                  type="search"
                  className="input has-icon"
                  placeholder="Search groups to filter list..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  disabled={saving}
                  style={{ fontSize: 12.5 }}
                />
              </div>

              <select
                className="input"
                value={filterCat}
                onChange={(e) => setFilterCat(e.target.value)}
                disabled={saving}
                style={{ width: 150, fontSize: 12.5, padding: '5px 8px' }}
                title="Filter by current category"
              >
                <option value="all">All Existing ({targets.length})</option>
                {existingCategories.map((c) => (
                  <option key={c} value={c}>
                    {c} ({targets.filter((t) => (t.category || 'عام').toLowerCase() === c.toLowerCase()).length})
                  </option>
                ))}
              </select>
            </div>

            {/* Scrollable list of groups */}
            <div
              style={{
                maxHeight: 280,
                overflowY: 'auto',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-card)'
              }}
            >
              {filteredTargets.length === 0 ? (
                <div
                  style={{
                    padding: 24,
                    textAlign: 'center',
                    color: 'var(--text-secondary)',
                    fontSize: 13
                  }}
                >
                  No groups match the filter.
                </div>
              ) : (
                filteredTargets.map((target) => {
                  const isChecked = selectedIds.has(target.id);
                  const title = target.name && target.name.trim() ? target.name.trim() : target.value;
                  return (
                    <div
                      key={target.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        padding: '9px 12px',
                        borderBottom: '1px solid var(--border-subtle)',
                        cursor: 'pointer',
                        background: isChecked ? 'var(--brand-soft)' : 'transparent',
                        transition: 'background 0.1s ease'
                      }}
                      onClick={() => !saving && handleToggleGroup(target.id)}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => handleToggleGroup(target.id)}
                        onClick={(e) => e.stopPropagation()}
                        disabled={saving}
                        style={{ cursor: 'pointer', width: 16, height: 16 }}
                        aria-label={`Select ${title}`}
                      />

                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: 13,
                            fontWeight: 600,
                            color: isChecked ? 'var(--brand-primary)' : 'var(--text-primary)',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis'
                          }}
                        >
                          {title}
                        </div>
                        <div
                          style={{
                            fontSize: 11.5,
                            color: 'var(--text-secondary)',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis'
                          }}
                        >
                          {target.value}
                        </div>
                      </div>

                      <span
                        className="badge badge-neutral"
                        style={{ fontSize: 11, padding: '2px 6px' }}
                      >
                        {target.category || 'عام'}
                      </span>

                      <span
                        className="badge badge-neutral"
                        style={{
                          fontSize: 11,
                          padding: '2px 6px',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4
                        }}
                      >
                        <Users size={11} />
                        <span>
                          {typeof target.memberCount === 'number'
                            ? `${formatMembers(target.memberCount)} عضو`
                            : 'Pending'}
                        </span>
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '14px 20px',
            borderTop: '1px solid var(--border-subtle)',
            background: 'var(--bg-surface)'
          }}
        >
          <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
            {selectedIds.size} group(s) will belong to this category.
          </span>

          <div style={{ display: 'inline-flex', gap: 8 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={!catName.trim() || saving}
              onClick={handleSave}
            >
              {mode === 'edit' ? <CheckSquare size={14} /> : <Plus size={14} />}
              <span>
                {mode === 'edit'
                  ? 'Save Changes (حفظ التعديلات)'
                  : 'Save Category & Assign Groups (حفظ التصنيف وتعيين المجموعات)'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

