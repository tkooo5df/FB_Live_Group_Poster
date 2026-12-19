import { useMemo, useState } from 'react';
import {
  ArrowDownUp,
  Check,
  CheckSquare,
  Compass,
  Download,
  ExternalLink,
  Layers,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  Square,
  SquareCheck,
  Tag,
  Trash2,
  Users,
  X
} from 'lucide-react';
import type { GroupTarget } from '../types';
import { CategoryPickerModal } from './CategoryPickerModal';

export interface GroupManagerProps {
  targets: GroupTarget[];
  categories?: string[];
  importing: boolean;
  busyCampaign: boolean;
  campaignStatus?: string;
  campaignCurrentIndex?: number;
  onStartImport: () => void;
  onOpenManualModal: () => void;
  onOpenAutoDiscoverModal?: () => void;
  onTriggerAutoDiscover?: (payload: {
    mode: 'keyword' | 'discover';
    keyword: string;
    autoJoin: boolean;
    maxGroups: number;
    autoSelect: boolean;
    delaySeconds: number;
    targetCategory?: string;
  }) => Promise<void>;
  discoveringGroups?: boolean;
  onSyncMembers?: () => void;
  syncingMembers?: boolean;
  onSelectAll: (selected: boolean) => void;
  onToggleTarget: (id: string, selected: boolean) => void;
  onRemoveTarget: (id: string) => void;
  onBatchRemoveTargets?: (ids: string[]) => void;
  onRemoveCategoryGroups?: (category: string) => void;
  onClearTargets: () => void;
  onSortTargets?: (direction: 'asc' | 'desc') => void;
  onSetTargetCategory?: (id: string, category: string) => void;
  onBatchSetCategory?: (ids: string[], category: string) => void;
  onAddCategory?: (name: string) => Promise<void> | void;
  onRenameCategory?: (oldName: string, newName: string) => Promise<void> | void;
  onDeleteCategory?: (name: string) => Promise<void> | void;
  onSelectByCategories?: (categories: string[]) => Promise<void> | void;
  onStartCampaign?: () => void;
  onStartCategoryCampaign?: (category: string) => void;
  onPauseCampaign?: () => void;
  onResumeCampaign?: () => void;
  onStopCampaign?: () => void;
}

type FilterTab = 'all' | 'selected' | 'url' | 'name';
type SortOption = 'members_desc' | 'members_asc' | 'name' | 'default';

function displayTitle(t: GroupTarget): string {
  if (t.name && t.name.trim()) return t.name.trim();
  return t.value.replace(/^https?:\/\/(www\.|m\.|mbasic\.)?/i, '');
}

function formatMembers(num: number | null | undefined): string {
  if (typeof num !== 'number') return '0';
  return num.toLocaleString();
}

export function GroupManager({
  targets,
  categories = ['عام'],
  importing,
  busyCampaign,
  campaignStatus = 'idle',
  campaignCurrentIndex = 0,
  onStartImport,
  onOpenManualModal,
  onOpenAutoDiscoverModal,
  onTriggerAutoDiscover,
  discoveringGroups = false,
  onSyncMembers,
  syncingMembers,
  onSelectAll,
  onToggleTarget,
  onRemoveTarget,
  onBatchRemoveTargets,
  onRemoveCategoryGroups,
  onClearTargets,
  onSortTargets,
  onSetTargetCategory,
  onBatchSetCategory,
  onAddCategory,
  onRenameCategory,
  onDeleteCategory,
  onSelectByCategories,
  onStartCampaign,
  onStartCategoryCampaign,
  onPauseCampaign,
  onResumeCampaign,
  onStopCampaign
}: GroupManagerProps) {
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<FilterTab>('all');
  const [sortBy, setSortBy] = useState<SortOption>('members_desc');
  const [activeCategoryFilter, setActiveCategoryFilter] = useState<string>('all');
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmDeleteTargetId, setConfirmDeleteTargetId] = useState<string | null>(null);
  const [confirmDeleteCatGroups, setConfirmDeleteCatGroups] = useState(false);
  const [confirmDeleteBatch, setConfirmDeleteBatch] = useState(false);

  // Quick inline Auto-Discover & Auto-Join state
  const [inlineMode, setInlineMode] = useState<'keyword' | 'discover'>('keyword');
  const [inlineKeyword, setInlineKeyword] = useState('');
  const [inlineMaxGroups, setInlineMaxGroups] = useState(10);
  const [inlineAutoJoin, setInlineAutoJoin] = useState(true);
  const [inlineCategory, setInlineCategory] = useState('عام');

  // 1-Click Send Category in top bar
  const [instantSendCategory, setInstantSendCategory] = useState<string>('');

  // Selected categories for multi-category checkbox filter/selector
  const [selectedCategoriesForPublish, setSelectedCategoriesForPublish] = useState<string[]>([]);

  // Category Modal State
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
  const [editingCategoryName, setEditingCategoryName] = useState('');
  const [batchAssignTargetCategory, setBatchAssignTargetCategory] = useState('');

  const isCampaignRunning = campaignStatus === 'running' || campaignStatus === 'waiting_manual';
  const isCampaignPaused = campaignStatus === 'paused';

  const selectedTargets = useMemo(() => targets.filter((t) => t.selected), [targets]);
  const selectedCount = selectedTargets.length;
  const allSelected = targets.length > 0 && selectedCount === targets.length;

  const selectedMembersSum = useMemo(
    () =>
      targets
        .filter((t) => t.selected)
        .reduce((sum, t) => sum + (typeof t.memberCount === 'number' ? t.memberCount : 0), 0),
    [targets]
  );

  const allCategoriesList = useMemo(() => {
    const set = new Set<string>(['عام']);
    for (const c of categories) {
      if (c && c.trim()) set.add(c.trim());
    }
    for (const t of targets) {
      if (t.category && t.category.trim()) set.add(t.category.trim());
    }
    return Array.from(set);
  }, [categories, targets]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const cat of allCategoriesList) {
      counts[cat] = 0;
    }
    for (const t of targets) {
      const c = t.category || 'عام';
      counts[c] = (counts[c] || 0) + 1;
    }
    return counts;
  }, [allCategoriesList, targets]);

  // Set default instantSendCategory if unset
  const effectiveInstantCategory = instantSendCategory || allCategoriesList[0] || 'عام';

  // Toggle selection for all groups in a given category
  const handleToggleSelectAllInCategory = (catName: string, select: boolean) => {
    const catLower = catName.trim().toLowerCase();
    const matching = targets.filter((t) => (t.category || 'عام').trim().toLowerCase() === catLower);
    for (const target of matching) {
      if (target.selected !== select) {
        onToggleTarget(target.id, select);
      }
    }
  };

  // Multi-Category Checkbox handler: updates selection across categories
  const handleCategoryCheckboxChange = async (catName: string, checked: boolean) => {
    const updated = checked
      ? [...selectedCategoriesForPublish, catName]
      : selectedCategoriesForPublish.filter((c) => c !== catName);
    setSelectedCategoriesForPublish(updated);

    if (onSelectByCategories) {
      await onSelectByCategories(updated);
    } else {
      const catSet = new Set(updated.map((c) => c.toLowerCase()));
      for (const t of targets) {
        const tCat = (t.category || 'عام').trim().toLowerCase();
        const shouldBeSelected = catSet.has(tCat);
        if (t.selected !== shouldBeSelected) {
          onToggleTarget(t.id, shouldBeSelected);
        }
      }
    }
  };

  const handleInlineSubmit = async () => {
    if (!onTriggerAutoDiscover || busyCampaign || discoveringGroups) return;
    if (inlineMode === 'keyword' && !inlineKeyword.trim()) return;
    await onTriggerAutoDiscover({
      mode: inlineMode,
      keyword: inlineKeyword.trim(),
      autoJoin: inlineAutoJoin,
      maxGroups: inlineMaxGroups,
      autoSelect: true,
      delaySeconds: 10,
      targetCategory: inlineCategory
    });
  };

  const handleOpenCreateCategoryModal = () => {
    setModalMode('create');
    setEditingCategoryName('');
    setIsCategoryModalOpen(true);
  };

  const handleOpenEditCategoryModal = (catName: string) => {
    setModalMode('edit');
    setEditingCategoryName(catName);
    setIsCategoryModalOpen(true);
  };

  const handleCreateCategoryFromSelected = () => {
    setModalMode('create');
    setEditingCategoryName('');
    setIsCategoryModalOpen(true);
  };

  const handleSaveCategoryModal = async ({
    categoryName,
    selectedTargetIds,
    oldCategoryName
  }: {
    categoryName: string;
    selectedTargetIds: string[];
    oldCategoryName?: string;
  }) => {
    if (modalMode === 'edit' && oldCategoryName) {
      if (onRenameCategory && oldCategoryName !== categoryName) {
        await onRenameCategory(oldCategoryName, categoryName);
      }
      if (onBatchSetCategory) {
        await onBatchSetCategory(selectedTargetIds, categoryName);
        const selectedSet = new Set(selectedTargetIds);
        const toResetIds = targets
          .filter(
            (t) =>
              (t.category || 'عام').toLowerCase() === oldCategoryName.toLowerCase() &&
              !selectedSet.has(t.id)
          )
          .map((t) => t.id);
        if (toResetIds.length > 0) {
          await onBatchSetCategory(toResetIds, 'عام');
        }
      }
    } else {
      if (onAddCategory) {
        await onAddCategory(categoryName);
      }
      if (onBatchSetCategory && selectedTargetIds.length > 0) {
        await onBatchSetCategory(selectedTargetIds, categoryName);
      }
    }
  };

  const handleBatchAssignCategory = async (category: string) => {
    if (!onBatchSetCategory || !category) return;
    const ids = selectedTargets.map((t) => t.id);
    if (ids.length === 0) return;
    await onBatchSetCategory(ids, category);
    setBatchAssignTargetCategory('');
  };

  const handleBatchDeleteSelected = () => {
    if (onBatchRemoveTargets && selectedTargets.length > 0) {
      onBatchRemoveTargets(selectedTargets.map((t) => t.id));
      setConfirmDeleteBatch(false);
    }
  };

  const handleDeleteCategoryGroups = () => {
    if (onRemoveCategoryGroups && activeCategoryFilter !== 'all') {
      onRemoveCategoryGroups(activeCategoryFilter);
      setConfirmDeleteCatGroups(false);
      setActiveCategoryFilter('all');
    }
  };

  const processedTargets = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = targets.filter((t) => {
      if (activeCategoryFilter !== 'all') {
        const cat = (t.category || 'عام').trim().toLowerCase();
        if (cat !== activeCategoryFilter.toLowerCase()) return false;
      }
      if (tab === 'selected' && !t.selected) return false;
      if (tab === 'url' && t.type !== 'url') return false;
      if (tab === 'name' && t.type !== 'name') return false;
      if (!q) return true;
      return (
        displayTitle(t).toLowerCase().includes(q) ||
        t.value.toLowerCase().includes(q) ||
        (t.category && t.category.toLowerCase().includes(q))
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'members_desc') {
        const countA = typeof a.memberCount === 'number' ? a.memberCount : -1;
        const countB = typeof b.memberCount === 'number' ? b.memberCount : -1;
        if (countA !== countB) return countB - countA;
        return (a.name || a.value).localeCompare(b.name || b.value);
      }
      if (sortBy === 'members_asc') {
        const countA = typeof a.memberCount === 'number' ? a.memberCount : Infinity;
        const countB = typeof b.memberCount === 'number' ? b.memberCount : Infinity;
        if (countA !== countB) return countA - countB;
        return (a.name || a.value).localeCompare(b.name || b.value);
      }
      if (sortBy === 'name') {
        return (a.name || a.value).localeCompare(b.name || b.value);
      }
      return 0;
    });
  }, [targets, activeCategoryFilter, tab, search, sortBy]);

  return (
    <section className="card tk-de1c05">
      {/* Card Header */}
      <div className="card-header">
        <div className="card-title-group">
          <span className="step-badge">2</span>
          <div>
            <h2 className="card-title">Target Facebook Groups (المجموعات المستهدفة)</h2>
            <p className="card-desc">
              Organize into categories, select all in any category, and launch live campaigns directly from this page.
            </p>
          </div>
        </div>
        <div className="tk-96dc8f">
          <span className="badge badge-pending">
            {selectedCount} of {targets.length} selected
          </span>
          {selectedMembersSum > 0 && (
            <span
              className="badge badge-neutral tk-ebee12"
            >
              <Users size={12} />
              <span>{selectedMembersSum.toLocaleString()} total members</span>
            </span>
          )}
        </div>
      </div>

      <div className="card-body tk-31b022">
        {/* 1. UNIFIED SENDING & CAMPAIGN DISPATCH DECK */}
        <div
          className="tk-3591a1"
        >
          <div
            className="tk-178421"
          >
            <div>
              <div
                className="tk-0bca96"
              >
                <Send size={16} />
                <span>Campaign Publishing &amp; 1-Click Send (الإرسال والنشر الفوري)</span>
              </div>
              <p className="tk-063901">
                Send directly to any category in 1 click, or start campaign on your selected groups without leaving this page.
              </p>
            </div>

            {/* Main Action Buttons */}
            <div className="tk-96dc8f">
              {isCampaignRunning ? (
                <>
                  <div
                    className="badge badge-posted tk-65e294"
                  >
                    <RefreshCw size={12} className="spin" />
                    <span>
                      Live Posting in progress... (Group {campaignCurrentIndex + 1} of {selectedCount})
                    </span>
                  </div>
                  {onPauseCampaign && (
                    <button
                      type="button"
                      className="btn btn-sm btn-warn tk-24d4e8"
                      onClick={onPauseCampaign}
                    >
                      Pause Campaign (إيقاف مؤقت)
                    </button>
                  )}
                  {onStopCampaign && (
                    <button
                      type="button"
                      className="btn btn-sm btn-danger tk-24d4e8"
                      onClick={onStopCampaign}
                    >
                      Stop Campaign (إيقاف)
                    </button>
                  )}
                </>
              ) : isCampaignPaused ? (
                <>
                  <div
                    className="badge badge-approval tk-65e294"
                  >
                    <span>Campaign Paused</span>
                  </div>
                  {onResumeCampaign && (
                    <button
                      type="button"
                      className="btn btn-sm btn-primary tk-24d4e8"
                      onClick={onResumeCampaign}
                    >
                      <Play size={13} />
                      <span>Resume Campaign (استئناف)</span>
                    </button>
                  )}
                  {onStopCampaign && (
                    <button
                      type="button"
                      className="btn btn-sm btn-danger tk-24d4e8"
                      onClick={onStopCampaign}
                    >
                      Stop (إيقاف)
                    </button>
                  )}
                </>
              ) : (
                onStartCampaign && (
                  <button
                    type="button"
                    className="btn btn-primary tk-1cf078"
                    disabled={selectedCount === 0 || busyCampaign}
                    onClick={onStartCampaign}
                    title="بدء نشر الحملة على المجموعات المحددة حالياً مباشرة"
                  >
                    <Send size={15} className="tk-f8b697" />
                    <span>Start Campaign on Selected ({selectedCount}) (بدء النشر على المحدد)</span>
                  </button>
                )
              )}
            </div>
          </div>

          {/* 1-Click Category Send Strip */}
          {onStartCategoryCampaign && (
            <div
              className="tk-5c3a95"
            >
              <label
                className="tk-3f18f3"
              >
                <Tag size={13} className="tk-de7050" />
                <span>1-Click Category Send (الإرسال حسب الفئة بنقرة واحدة):</span>
              </label>

              <select
                className="input tk-96f5b4"
                value={effectiveInstantCategory}
                onChange={(e) => setInstantSendCategory(e.target.value)}
                disabled={busyCampaign}
              >
                {allCategoriesList.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat} ({categoryCounts[cat] || 0} groups)
                  </option>
                ))}
              </select>

              <button
                type="button"
                className="btn btn-sm btn-primary tk-678e97"
                disabled={busyCampaign || (categoryCounts[effectiveInstantCategory] || 0) === 0}
                onClick={() => onStartCategoryCampaign(effectiveInstantCategory)}
                title={`نشر فوري لكافة مجموعات فئة "${effectiveInstantCategory}" بنقرة واحدة دون الحاجة لتحديدها يدوياً`}
              >
                <Send size={13} className="tk-f8b697" />
                <span>Send to This Category in 1-Click (إرسال فوري لفئة &quot;{effectiveInstantCategory}&quot;)</span>
              </button>
            </div>
          )}
        </div>

        {/* 2. CATEGORIES HUB & SELECT-ALL-IN-CATEGORY FEATURE */}
        <div
          className="tk-0b5a7b"
        >
          {/* Header & Add Category Button */}
          <div
            className="tk-eec59b"
          >
            <div className="tk-a58096">
              <Layers size={16} className="tk-de7050" />
              <span className="tk-f2a650">
                Group Categories (فئات المجموعات - CATEGORIES)
              </span>
              <span className="badge badge-neutral tk-792340">
                {allCategoriesList.length} Categories
              </span>
            </div>

            <button
              type="button"
              className="btn btn-sm btn-primary tk-52e023"
              onClick={handleOpenCreateCategoryModal}
              disabled={busyCampaign}
              title="Create a new category and pick groups to assign directly"
            >
              <Plus size={13} />
              <span>Add Category &amp; Pick Groups + (إنشاء تصنيف وتحديد المجموعات +)</span>
            </button>
          </div>

          {/* Category Pills Bar */}
          <div className="tk-96dc8f">
            <span className="tk-cd5ae2">
              Filter / Actions:
            </span>

            {/* All Groups Pill */}
            <button
              type="button"
              className={`tk-98a896 ${`filter-tab ${activeCategoryFilter === 'all' ? 'is-active' : ''}`}`}
              onClick={() => setActiveCategoryFilter('all')}
            >
              All Groups ({targets.length})
            </button>

            {/* Individual Category Pills */}
            {allCategoriesList.map((cat) => {
              const count = categoryCounts[cat] || 0;
              const isActive = activeCategoryFilter.toLowerCase() === cat.toLowerCase();
              return (
                <div
                  key={cat}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    background: isActive ? 'var(--brand-primary)' : 'var(--bg-card)',
                    color: isActive ? '#fff' : 'var(--text-primary)',
                    border: isActive ? '1px solid var(--brand-primary)' : '1px solid var(--border-subtle)',
                    borderRadius: 20,
                    padding: '2px 4px 2px 10px',
                    fontSize: 12,
                    fontWeight: 600,
                    gap: 6,
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                  onClick={() => setActiveCategoryFilter(cat)}
                  title={`Filter list by category "${cat}"`}
                >
                  <Tag size={12} />
                  <span>{cat}</span>
                  <span
                    style={{
                      background: isActive ? 'rgba(255, 255, 255, 0.25)' : 'var(--bg-surface-subtle)',
                      color: isActive ? '#fff' : 'var(--text-secondary)',
                      padding: '1px 6px',
                      borderRadius: 10,
                      fontSize: 11
                    }}
                  >
                    {count}
                  </span>

                  {/* 1-Click Send Button on Pill */}
                  {onStartCategoryCampaign && count > 0 && (
                    <button
                      type="button"
                      className="btn btn-icon btn-ghost"
                      style={{
                        width: 20,
                        height: 20,
                        padding: 0,
                        color: isActive ? '#fff' : 'var(--brand-primary)'
                      }}
                      title={`Send to "${cat}" in 1-Click (إرسال فوري لفئة "${cat}")`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onStartCategoryCampaign(cat);
                      }}
                    >
                      <Send size={11} />
                    </button>
                  )}

                  {/* Edit Category Button */}
                  <button
                    type="button"
                    className="btn btn-icon btn-ghost"
                    style={{
                      width: 20,
                      height: 20,
                      padding: 0,
                      color: isActive ? '#fff' : 'var(--text-secondary)'
                    }}
                    title={`Edit category "${cat}" & change assigned groups (تعديل الفئة ومجموعاتها)`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenEditCategoryModal(cat);
                    }}
                  >
                    <Pencil size={11} />
                  </button>

                  {/* Delete Category Button (Non-default only) */}
                  {cat.toLowerCase() !== 'عام' && onDeleteCategory && (
                    <button
                      type="button"
                      className="btn btn-icon btn-ghost"
                      style={{
                        width: 20,
                        height: 20,
                        padding: 0,
                        color: isActive ? '#fff' : 'var(--color-danger)'
                      }}
                      title={`Delete category "${cat}"`}
                      onClick={async (e) => {
                        e.stopPropagation();
                        if (confirm(`Delete category "${cat}"? Groups in this category will be reset to "عام".`)) {
                          await onDeleteCategory(cat);
                          if (activeCategoryFilter === cat) setActiveCategoryFilter('all');
                        }
                      }}
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* ACTIVE CATEGORY ACTION BAR (SELECT ALL IN CATEGORY & DELETE ALL IN CATEGORY) */}
          {activeCategoryFilter !== 'all' && (
            <div
              className="tk-7717b4"
            >
              <div className="tk-a58096">
                <span className="tk-97a90b">
                  Active Category Filter: &quot;{activeCategoryFilter}&quot; ({categoryCounts[activeCategoryFilter] || 0} groups)
                </span>
              </div>

              <div className="tk-140bd6">
                <button
                  type="button"
                  className="btn btn-sm btn-primary tk-435129"
                  onClick={() => handleToggleSelectAllInCategory(activeCategoryFilter, true)}
                  disabled={busyCampaign || (categoryCounts[activeCategoryFilter] || 0) === 0}
                  title={`تحديد كافة مجموعات فئة "${activeCategoryFilter}"`}
                >
                  <SquareCheck size={13} />
                  <span>Select All in &quot;{activeCategoryFilter}&quot; (تحديد كافة مجموعات الفئة)</span>
                </button>

                <button
                  type="button"
                  className="btn btn-sm tk-435129"
                  onClick={() => handleToggleSelectAllInCategory(activeCategoryFilter, false)}
                  disabled={busyCampaign || (categoryCounts[activeCategoryFilter] || 0) === 0}
                  title={`إلغاء تحديد مجموعات فئة "${activeCategoryFilter}"`}
                >
                  <Square size={13} />
                  <span>Deselect All in &quot;{activeCategoryFilter}&quot; (إلغاء التحديد)</span>
                </button>

                {onRemoveCategoryGroups && (categoryCounts[activeCategoryFilter] || 0) > 0 && (
                  confirmDeleteCatGroups ? (
                    <div className="tk-18a0ac">
                      <button
                        type="button"
                        className="btn btn-sm btn-danger tk-435129"
                        onClick={handleDeleteCategoryGroups}
                      >
                        Confirm Delete All
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm tk-95ef1d"
                        onClick={() => setConfirmDeleteCatGroups(false)}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-sm btn-danger tk-435129"
                      onClick={() => setConfirmDeleteCatGroups(true)}
                    >
                      <Trash2 size={12} />
                      <span>Delete All Groups in &quot;{activeCategoryFilter}&quot;</span>
                    </button>
                  )
                )}
              </div>
            </div>
          )}

          {/* MULTI-CATEGORY CHECKBOX SELECTOR: SELECT BY CATEGORIES BEFORE PUBLISHING */}
          <div
            className="tk-5b27eb"
          >
            <span className="tk-0d83c0">
              Select by Categories Before Publishing (تحديد المجموعات حسب الفئات):
            </span>

            <div className="tk-b0c88e">
              {allCategoriesList.map((cat) => {
                const count = categoryCounts[cat] || 0;
                const isChecked = selectedCategoriesForPublish.includes(cat);
                return (
                  <label
                    key={cat}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      fontSize: 12.5,
                      cursor: 'pointer',
                      userSelect: 'none',
                      color: isChecked ? 'var(--brand-primary)' : 'var(--text-secondary)',
                      fontWeight: isChecked ? 700 : 500
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={(e) => void handleCategoryCheckboxChange(cat, e.target.checked)}
                      disabled={busyCampaign}
                      className="tk-33a964"
                    />
                    <span>{cat}</span>
                    <span className="tk-3c3f4f">({count})</span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>

        {/* 3. INLINE AUTO-DISCOVER & JOIN PANEL */}
        {onTriggerAutoDiscover && (
          <div
            className="tk-0b5a7b"
          >
            <div
              className="tk-eec59b"
            >
              <div className="tk-a58096">
                <Compass size={16} className="tk-de7050" />
                <span className="tk-fb3997">
                  البحث والاستكشاف التلقائي للمجموعات (Auto-Discover &amp; Join)
                </span>
              </div>
              <div className="tk-013fe7">
                <button
                  type="button"
                  className={`tk-435129 ${`btn btn-sm ${inlineMode === 'keyword' ? 'btn-primary' : ''}`}`}
                  onClick={() => setInlineMode('keyword')}
                  disabled={busyCampaign || discoveringGroups}
                >
                  بحث بالكلمة المفتاحية (Keyword)
                </button>
                <button
                  type="button"
                  className={`tk-435129 ${`btn btn-sm ${inlineMode === 'discover' ? 'btn-primary' : ''}`}`}
                  onClick={() => setInlineMode('discover')}
                  disabled={busyCampaign || discoveringGroups}
                >
                  استكشاف فيسبوك (Discover Feed)
                </button>
              </div>
            </div>

            <div className="tk-9a7484">
              {inlineMode === 'keyword' ? (
                <div className="tk-65dd87">
                  <input
                    type="text"
                    className="input tk-2bbde9"
                    placeholder="أدخل كلمة البحث (مثل: عقارات، سيارات، تجارة، بيع وشراء…)"
                    value={inlineKeyword}
                    onChange={(e) => setInlineKeyword(e.target.value)}
                    disabled={busyCampaign || discoveringGroups}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleInlineSubmit();
                    }}
                  />
                </div>
              ) : (
                <div className="tk-74bc23">
                  سيقوم النظام بالدخول إلى قسم استكشاف المجموعات المقترحة على فيسبوك تلقائياً واستخراجها.
                </div>
              )}

              <div className="tk-013fe7">
                <label className="tk-424504">
                  فئة المكتشفة:
                </label>
                <select
                  className="input tk-b887aa"
                  value={inlineCategory}
                  onChange={(e) => setInlineCategory(e.target.value)}
                  disabled={busyCampaign || discoveringGroups}
                >
                  {allCategoriesList.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="tk-013fe7">
                <label className="tk-424504">
                  العدد:
                </label>
                <select
                  className="input tk-96f100"
                  value={inlineMaxGroups}
                  onChange={(e) => setInlineMaxGroups(Number(e.target.value))}
                  disabled={busyCampaign || discoveringGroups}
                >
                  <option value={5}>5</option>
                  <option value={10}>10</option>
                  <option value={20}>20</option>
                  <option value={30}>30</option>
                  <option value={50}>50</option>
                </select>
              </div>

              <label
                className="tk-432def"
              >
                <input
                  type="checkbox"
                  checked={inlineAutoJoin}
                  onChange={(e) => setInlineAutoJoin(e.target.checked)}
                  disabled={busyCampaign || discoveringGroups}
                />
                <span>الانضمام التلقائي</span>
              </label>

              <button
                type="button"
                className="btn btn-primary btn-sm tk-dde153"
                disabled={
                  busyCampaign ||
                  discoveringGroups ||
                  (inlineMode === 'keyword' && !inlineKeyword.trim())
                }
                onClick={() => void handleInlineSubmit()}
              >
                {discoveringGroups ? (
                  <>
                    <RefreshCw size={13} className="spin" />
                    <span>جاري البحث والانضمام…</span>
                  </>
                ) : (
                  <>
                    <Compass size={14} />
                    <span>بدء الاستكشاف والإضافة</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* 4. ACTIONS & MANAGEMENT TOOLBAR */}
        <div className="toolbar tk-34b303">
          <div className="toolbar-group">
            {onOpenAutoDiscoverModal && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={onOpenAutoDiscoverModal}
                disabled={busyCampaign || discoveringGroups}
                title="Search groups by keyword or discover recommended groups and auto-join them"
              >
                <Compass size={14} />
                <span>Advanced Auto-Discover</span>
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm"
              onClick={onStartImport}
              disabled={importing || busyCampaign || discoveringGroups}
              title="Import joined groups from your connected Facebook account"
            >
              <Download size={14} />
              <span>{importing ? 'Scanning Groups…' : 'Import Joined Groups'}</span>
            </button>
            {onSyncMembers && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={onSyncMembers}
                disabled={busyCampaign || targets.length === 0 || syncingMembers || discoveringGroups}
                title="Fetch and update member count for all groups"
              >
                <RefreshCw size={13} className={syncingMembers ? 'spin' : ''} />
                <span>{syncingMembers ? 'Syncing Members…' : 'Sync Members'}</span>
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm"
              onClick={onOpenManualModal}
              disabled={busyCampaign || discoveringGroups}
            >
              <Plus size={14} />
              <span>Add Manual URLs</span>
            </button>
          </div>

          <div className="toolbar-group">
            <button
              type="button"
              className="btn btn-sm"
              disabled={targets.length === 0 || busyCampaign}
              onClick={() => onSelectAll(!allSelected)}
            >
              {allSelected ? <CheckSquare size={14} /> : <Square size={14} />}
              <span>{allSelected ? 'Deselect All' : 'Select All'}</span>
            </button>

            {confirmClear ? (
              <div className="toolbar-group">
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={() => {
                    onClearTargets();
                    setConfirmClear(false);
                  }}
                >
                  Confirm Clear
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setConfirmClear(false)}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn btn-sm btn-danger"
                disabled={targets.length === 0 || busyCampaign}
                onClick={() => setConfirmClear(true)}
              >
                <Trash2 size={14} />
                <span>Clear All</span>
              </button>
            )}
          </div>
        </div>

        {/* 5. SEARCH, SORT, BATCH CATEGORY ASSIGN & BATCH DELETE */}
        <div className="toolbar tk-34b303">
          <div className="input-wrap tk-f4841e">
            <Search size={15} className="input-icon" />
            <input
              type="search"
              className="input has-icon"
              placeholder="Search groups by name, category, or URL…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {/* Sort selector */}
          <div className="tk-96dc8f">
            <div className="tk-57e084">
              <ArrowDownUp size={14} className="tk-a94124" />
              <select
                className="input tk-e6d2c4"
                value={sortBy}
                onChange={(e) => {
                  const val = e.target.value as SortOption;
                  setSortBy(val);
                  if (val === 'members_desc' && onSortTargets) {
                    onSortTargets('desc');
                  } else if (val === 'members_asc' && onSortTargets) {
                    onSortTargets('asc');
                  }
                }}
                title="ترتيب المجموعات (Sort groups)"
              >
                <option value="members_desc">حسب الأعضاء: من الأكبر للأصغر</option>
                <option value="members_asc">حسب الأعضاء: من الأصغر للأكبر</option>
                <option value="name">أبجدياً بالاسم (A-Z)</option>
                <option value="default">الترتيب الأصلي</option>
              </select>
            </div>

            {onSortTargets && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setSortBy('members_desc');
                  onSortTargets('desc');
                }}
                disabled={busyCampaign || targets.length === 0}
                title="ترتيب المجموعات في الحملة حسب عدد الأعضاء تنازلياً وحفظ الترتيب"
              >
                <Users size={13} />
                <span>ترتيب حسب حجم الأعضاء</span>
              </button>
            )}
          </div>

          {/* Filter Tabs */}
          <div className="filter-tabs" role="tablist" aria-label="Filter groups">
            {(['all', 'selected', 'url', 'name'] as FilterTab[]).map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                className={`filter-tab ${tab === key ? 'is-active' : ''}`}
                onClick={() => setTab(key)}
              >
                {key === 'all'
                  ? `All (${targets.length})`
                  : key === 'selected'
                    ? `Selected (${selectedCount})`
                    : key === 'url'
                      ? 'URLs'
                      : 'Names'}
              </button>
            ))}
          </div>
        </div>

        {/* 6. BATCH SELECTION ACTION STRIP (Create Category from Selected, Assign, Bulk Delete) */}
        {selectedCount > 0 && (
          <div
            className="tk-7717b4"
          >
            <div className="tk-a58096">
              <span className="badge badge-pending tk-fdec1e">
                {selectedCount} Selected
              </span>
              <button
                type="button"
                className="btn btn-sm btn-primary tk-435129"
                onClick={handleCreateCategoryFromSelected}
                title="Create a new category containing these selected groups"
              >
                <Plus size={12} />
                <span>Create Category from Selected</span>
              </button>
            </div>

            <div className="tk-140bd6">
              {onBatchSetCategory && (
                <div className="tk-57e084">
                  <span className="tk-c266c2">Assign to:</span>
                  <select
                    className="input tk-ac0a32"
                    value={batchAssignTargetCategory}
                    onChange={(e) => {
                      const val = e.target.value;
                      setBatchAssignTargetCategory(val);
                      if (val) void handleBatchAssignCategory(val);
                    }}
                  >
                    <option value="">Choose category...</option>
                    {allCategoriesList.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {onBatchRemoveTargets && (
                confirmDeleteBatch ? (
                  <div className="tk-18a0ac">
                    <button
                      type="button"
                      className="btn btn-sm btn-danger tk-ac0a32"
                      onClick={handleBatchDeleteSelected}
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm tk-ac0a32"
                      onClick={() => setConfirmDeleteBatch(false)}
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="btn btn-sm btn-danger tk-ac0a32"
                    onClick={() => setConfirmDeleteBatch(true)}
                  >
                    <Trash2 size={12} />
                    <span>Delete Selected ({selectedCount})</span>
                  </button>
                )
              )}
            </div>
          </div>
        )}

        {/* 7. GROUPS LIST / DIRECTORY */}
        {processedTargets.length === 0 ? (
          <div className="empty-state">
            <Users size={28} />
            <div className="tk-0e8de0">
              {targets.length === 0 ? 'No groups loaded yet' : 'No groups match this filter'}
            </div>
            <div className="tk-136092">
              {targets.length === 0
                ? 'Click "Import Joined Groups" after logging in, or search with Auto-Discover to add groups.'
                : 'Try clearing the search box or selecting another category filter.'}
            </div>
          </div>
        ) : (
          <div className="groups-list">
            {processedTargets.map((target, idx) => {
              const statusClass =
                target.lastStatus === 'posted'
                  ? 'badge-posted'
                  : target.lastStatus === 'pending_approval'
                    ? 'badge-approval'
                    : target.lastStatus === 'skipped'
                      ? 'badge-skipped'
                      : target.lastStatus === 'pending'
                        ? 'badge-pending'
                        : '';
              const statusLabel =
                target.lastStatus === 'posted'
                  ? 'published'
                  : target.lastStatus === 'pending_approval'
                    ? 'pending approval'
                    : target.lastStatus;

              const isConfirmingSingleDelete = confirmDeleteTargetId === target.id;

              return (
                <div className="group-row" key={target.id}>
                  {/* Row index */}
                  <span
                    className="tk-94e30a"
                  >
                    #{idx + 1}
                  </span>

                  {/* Selection Checkbox */}
                  <input
                    type="checkbox"
                    className="group-row-check"
                    checked={target.selected}
                    disabled={busyCampaign}
                    onChange={(e) => onToggleTarget(target.id, e.target.checked)}
                    aria-label={`Select ${displayTitle(target)}`}
                  />

                  {/* Title and details */}
                  <div
                    className="group-row-info tk-62113f"
                    onClick={() => !busyCampaign && onToggleTarget(target.id, !target.selected)}
                  >
                    <div className="group-row-title">{displayTitle(target)}</div>
                    <div className="group-row-sub">
                      <span>{target.value}</span>
                      {typeof target.memberCount === 'number' && (
                        <span> · {formatMembers(target.memberCount)} عضو</span>
                      )}
                      {target.lastMessage ? ` · ${target.lastMessage}` : ''}
                    </div>
                  </div>

                  {/* Inline Category Dropdown */}
                  {onSetTargetCategory ? (
                    <select
                      className="input tk-80ec9f"
                      value={target.category || 'عام'}
                      onChange={(e) => onSetTargetCategory(target.id, e.target.value)}
                      disabled={busyCampaign}
                      title="تغيير فئة هذه المجموعة"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {allCategoriesList.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span
                      className="badge badge-neutral tk-ebee12"
                      title="فئة المجموعة (Category)"
                    >
                      <Tag size={11} />
                      <span>{target.category || 'عام'}</span>
                    </span>
                  )}

                  {/* Member count badge */}
                  <span
                    className="badge badge-neutral tk-66e8f5"
                    title="عدد أعضاء المجموعة (Group member count)"
                  >
                    <Users size={12} />
                    <span>
                      {typeof target.memberCount === 'number'
                        ? `${target.memberCount.toLocaleString()} عضو`
                        : (target.memberCountText || 'قيد المزامنة')}
                    </span>
                  </span>

                  <span className="badge">{target.type === 'url' ? 'URL' : 'Name'}</span>

                  {target.lastStatus && target.lastStatus !== 'idle' && (
                    <span className={`badge ${statusClass}`}>{statusLabel}</span>
                  )}

                  {target.type === 'url' && (
                    <a
                      href={target.value}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-icon btn-ghost"
                      title="Open group in new tab"
                      aria-label={`Open ${displayTitle(target)}`}
                    >
                      <ExternalLink size={14} />
                    </a>
                  )}

                  {/* Single delete button */}
                  {isConfirmingSingleDelete ? (
                    <div className="tk-8dab29">
                      <button
                        type="button"
                        className="btn btn-icon btn-ghost tk-75dd1c"
                        onClick={() => {
                          onRemoveTarget(target.id);
                          setConfirmDeleteTargetId(null);
                        }}
                        title="Confirm remove group"
                      >
                        <Check size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-icon btn-ghost"
                        onClick={() => setConfirmDeleteTargetId(null)}
                        title="Cancel"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-icon btn-ghost"
                      disabled={busyCampaign}
                      onClick={() => setConfirmDeleteTargetId(target.id)}
                      title="Remove group"
                      aria-label={`Remove ${displayTitle(target)}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* CATEGORY PICKER / EDIT MODAL */}
      <CategoryPickerModal
        isOpen={isCategoryModalOpen}
        onClose={() => setIsCategoryModalOpen(false)}
        mode={modalMode}
        initialCategoryName={editingCategoryName}
        existingCategories={allCategoriesList}
        targets={targets}
        preSelectedIds={
          modalMode === 'edit'
            ? targets
                .filter(
                  (t) =>
                    (t.category || 'عام').toLowerCase() ===
                    editingCategoryName.toLowerCase()
                )
                .map((t) => t.id)
            : selectedTargets.map((t) => t.id)
        }
        onSave={handleSaveCategoryModal}
      />
    </section>
  );
}
