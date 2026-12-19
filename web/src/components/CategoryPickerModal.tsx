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
      className="tk-f48f9a"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div
        className="card tk-e6dbf9"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="tk-908484"
        >
          <div>
            <h3
              className="tk-454442"
            >
              {mode === 'edit' ? (
                <>
                  <span>Edit Category: &quot;{initialCategoryName}&quot; (تعديل التصنيف ومجموعاته)</span>
                </>
              ) : (
                <>
                  <Plus size={18} className="tk-de7050" />
                  <span>Create Category &amp; Assign Groups (إنشاء تصنيف وتحديد المجموعات)</span>
                </>
              )}
            </h3>
            <p
              className="tk-6c2b65"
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
          className="tk-9162b2"
        >
          {error && (
            <div
              className="banner banner-warn tk-4d2771"
            >
              {error}
            </div>
          )}

          {/* Category Name Input */}
          <div>
            <label
              className="tk-510285"
            >
              {mode === 'edit'
                ? 'Category Name (اسم التصنيف بعد التعديل):'
                : 'Category Name (اسم التصنيف الجديد):'}
            </label>
            <input
              type="text"
              className="input tk-9fb53b"
              placeholder="e.g. عقارات، سيارات، تجارة إلكترونية، بيع وشراء..."
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSave();
              }}
              disabled={saving}
              autoFocus
            />
          </div>

          {/* Group Picker Section */}
          <div
            className="tk-54e466"
          >
            <div
              className="tk-fffb6e"
            >
              <div className="tk-a58096">
                <span className="tk-97a90b">
                  Pick Groups from List (تحديد المجموعات لهذا التصنيف):
                </span>
                <span className="badge badge-pending tk-fdec1e">
                  {selectedIds.size} of {targets.length} Selected
                </span>
              </div>

              <div className="tk-e5a783">
                <button
                  type="button"
                  className="btn btn-sm tk-ac0a32"
                  onClick={handleSelectAllFiltered}
                  disabled={saving}
                >
                  Select Filtered ({filteredTargets.length})
                </button>
                <button
                  type="button"
                  className="btn btn-sm tk-ac0a32"
                  onClick={handleDeselectAll}
                  disabled={selectedIds.size === 0 || saving}
                >
                  Deselect All
                </button>
              </div>
            </div>

            {/* Search & Filter inside the modal */}
            <div className="tk-a58096">
              <div className="input-wrap tk-52dcac">
                <Search size={14} className="input-icon" />
                <input
                  type="search"
                  className="input has-icon tk-24d4e8"
                  placeholder="Search groups to filter list..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  disabled={saving}
                />
              </div>

              <select
                className="input tk-e608ab"
                value={filterCat}
                onChange={(e) => setFilterCat(e.target.value)}
                disabled={saving}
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
              className="tk-d7e364"
            >
              {filteredTargets.length === 0 ? (
                <div
                  className="tk-7c26ad"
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
                        className="tk-8e5d65"
                        aria-label={`Select ${title}`}
                      />

                      <div className="tk-50933f">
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
                          className="tk-822871"
                        >
                          {target.value}
                        </div>
                      </div>

                      <span
                        className="badge badge-neutral tk-1c295b"
                      >
                        {target.category || 'عام'}
                      </span>

                      <span
                        className="badge badge-neutral tk-a2892c"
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
          className="tk-612521"
        >
          <span className="tk-ed3c36">
            {selectedIds.size} group(s) will belong to this category.
          </span>

          <div className="tk-2c673c">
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

