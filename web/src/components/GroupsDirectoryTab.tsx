import { useMemo, useState } from 'react';
import {
  ArrowDownUp,
  CheckSquare,
  Compass,
  ExternalLink,
  FolderPlus,
  Layers,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  Square,
  Tag,
  Trash2,
  Users,
  X
} from 'lucide-react';
import type { GroupTarget, RuntimeState } from '../types';

interface GroupsDirectoryTabProps {
  targets: GroupTarget[];
  categories?: string[];
  runtime: RuntimeState;
  onToggleTarget: (id: string, selected: boolean) => void;
  onSelectAll: (selected: boolean) => void;
  onSetTargetCategory?: (id: string, category: string) => void;
  onBatchSetCategory?: (ids: string[], category: string) => void;
  onSelectByCategories?: (categories: string[]) => void;
  onAddCategory?: (name: string) => void;
  onRenameCategory?: (oldName: string, newName: string) => void;
  onDeleteCategory?: (name: string) => void;
  onRemoveCategoryGroups?: (category: string) => void;
  onBatchRemoveTargets?: (ids: string[]) => void;
  onSyncMembers: (onlyMissing: boolean) => void;
  onStopJob: () => void;
  onStartImport: () => void;
  onTriggerAutoDiscover?: (payload: {
    mode: 'keyword' | 'discover';
    keyword: string;
    autoJoin: boolean;
    maxGroups: number;
    autoSelect: boolean;
    delaySeconds: number;
    category?: string;
  }) => Promise<void>;
  discoveringGroups?: boolean;
  onStartCampaign?: (fresh?: boolean) => void;
  onStartCategoryCampaign?: (category: string) => void;
  onPauseCampaign?: () => void;
  onResumeCampaign?: () => void;
  onRemoveTarget?: (id: string) => void;
}

type SortOption = 'members_desc' | 'members_asc' | 'name';

function formatMembers(n: number | null | undefined): string {
  if (typeof n !== 'number' || !Number.isFinite(n)) return 'Pending sync';
  return n.toLocaleString();
}

export function GroupsDirectoryTab({
  targets,
  categories = ['عام', 'عقارات', 'تجارة وتسوق', 'سيارات', 'خدمات وتقنية'],
  runtime,
  onToggleTarget,
  onSelectAll,
  onSetTargetCategory,
  onBatchSetCategory,
  onSelectByCategories,
  onAddCategory,
  onRenameCategory,
  onDeleteCategory,
  onRemoveCategoryGroups,
  onBatchRemoveTargets,
  onSyncMembers,
  onStopJob,
  onStartImport,
  onTriggerAutoDiscover,
  discoveringGroups = false,
  onStartCampaign,
  onStartCategoryCampaign,
  onPauseCampaign,
  onResumeCampaign,
  onRemoveTarget
}: GroupsDirectoryTabProps) {
  const [query, setQuery] = useState('');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortOption>('members_desc');

  // Auto-discover inline state
  const [discoverMode, setDiscoverMode] = useState<'keyword' | 'discover'>('keyword');
  const [discoverKeyword, setDiscoverKeyword] = useState('');
  const [discoverMaxGroups, setDiscoverMaxGroups] = useState(10);
  const [discoverAutoJoin, setDiscoverAutoJoin] = useState(true);
  const [discoverDelay, setDiscoverDelay] = useState(12);
  const [discoverCategory, setDiscoverCategory] = useState('عام');

  // Interactive Category Modal: supports both 'create' and 'edit'
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
  const [editingOldCatName, setEditingOldCatName] = useState('');
  const [modalCatName, setModalCatName] = useState('');
  const [modalSelectedIds, setModalSelectedIds] = useState<Set<string>>(new Set());
  const [modalSearch, setModalSearch] = useState('');
  const [modalCurrentCatFilter, setModalCurrentCatFilter] = useState<string>('all');
  const [modalError, setModalError] = useState('');

  // 1-Click Send Category select in header
  const [instantSendCategory, setInstantSendCategory] = useState<string>('');

  // Selected categories for multi-category publishing
  const [selectedCategoriesForPublish, setSelectedCategoriesForPublish] = useState<string[]>([]);

  const isSyncing = runtime.status === 'syncing_members';
  const isDiscovering = runtime.status === 'discovering_groups' || discoveringGroups;
  const isCampaignRunning = runtime.status === 'running' || runtime.status === 'waiting_manual';
  const isCampaignPaused = runtime.status === 'paused';
  const isBusyOther =
    runtime.status === 'importing' ||
    runtime.status === 'refreshing_analytics' ||
    runtime.status === 'syncing_friends_count' ||
    runtime.status === 'adding_friends' ||
    runtime.status === 'friends_break' ||
    runtime.status === 'commenting' ||
    runtime.status === 'comments_break' ||
    runtime.status === 'social_checking' ||
    runtime.status === 'social_publishing';

  const categoryList = useMemo(() => {
    const list = Array.isArray(categories) && categories.length > 0
      ? [...categories]
      : ['عام', 'عقارات', 'تجارة وتسوق', 'سيارات', 'خدمات وتقنية'];
    return Array.from(new Set(list));
  }, [categories]);

  // Count groups per category
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const cat of categoryList) counts[cat] = 0;
    counts['عام'] = counts['عام'] || 0;

    for (const t of targets) {
      const cat = t.category || 'عام';
      counts[cat] = (counts[cat] || 0) + 1;
    }
    return counts;
  }, [targets, categoryList]);

  // Filter and sort targets for the main directory list
  const filteredAndSortedTargets = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = targets.filter((t) => {
      // Category filter
      if (selectedCategoryFilter !== 'all') {
        const cat = t.category || 'عام';
        if (cat !== selectedCategoryFilter) return false;
      }
      // Text search
      if (!q) return true;
      const title = (t.name || t.value).toLowerCase();
      const url = t.value.toLowerCase();
      const cat = (t.category || '').toLowerCase();
      return title.includes(q) || url.includes(q) || cat.includes(q);
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'members_desc') {
        const aNum = typeof a.memberCount === 'number' ? a.memberCount : -1;
        const bNum = typeof b.memberCount === 'number' ? b.memberCount : -1;
        if (bNum !== aNum) return bNum - aNum;
        return (a.name || a.value).localeCompare(b.name || b.value);
      }
      if (sortBy === 'members_asc') {
        const aNum = typeof a.memberCount === 'number' ? a.memberCount : Infinity;
        const bNum = typeof b.memberCount === 'number' ? b.memberCount : Infinity;
        if (aNum !== bNum) return aNum - bNum;
        return (a.name || a.value).localeCompare(b.name || b.value);
      }
      return (a.name || a.value).localeCompare(b.name || b.value);
    });
  }, [targets, query, selectedCategoryFilter, sortBy]);

  // Targets filtered within the Category Modal
  const modalFilteredTargets = useMemo(() => {
    const q = modalSearch.trim().toLowerCase();
    return targets.filter((t) => {
      if (modalCurrentCatFilter !== 'all') {
        const cat = t.category || 'عام';
        if (cat !== modalCurrentCatFilter) return false;
      }
      if (!q) return true;
      const title = (t.name || t.value).toLowerCase();
      const url = t.value.toLowerCase();
      return title.includes(q) || url.includes(q);
    });
  }, [targets, modalSearch, modalCurrentCatFilter]);

  const syncedCount = useMemo(
    () => targets.filter((t) => typeof t.memberCount === 'number').length,
    [targets]
  );

  const selectedTargets = useMemo(() => targets.filter((t) => t.selected), [targets]);
  const selectedCount = selectedTargets.length;

  const totalReachPotential = useMemo(
    () =>
      targets.reduce(
        (acc, t) => acc + (typeof t.memberCount === 'number' ? t.memberCount : 0),
        0
      ),
    [targets]
  );

  const selectedReachPotential = useMemo(
    () =>
      selectedTargets.reduce(
        (acc, t) => acc + (typeof t.memberCount === 'number' ? t.memberCount : 0),
        0
      ),
    [selectedTargets]
  );

  const handleStartAutoDiscover = async () => {
    if (!onTriggerAutoDiscover || isDiscovering || isCampaignRunning || isBusyOther) return;
    if (discoverMode === 'keyword' && !discoverKeyword.trim()) return;
    await onTriggerAutoDiscover({
      mode: discoverMode,
      keyword: discoverKeyword.trim(),
      autoJoin: discoverAutoJoin,
      maxGroups: discoverMaxGroups,
      autoSelect: true,
      delaySeconds: discoverDelay,
      category: discoverCategory
    });
  };

  // Open modal in 'create' mode
  const handleOpenCreateCategoryModal = (withPreselected = false) => {
    setModalMode('create');
    setEditingOldCatName('');
    setModalCatName('');
    setModalSearch('');
    setModalCurrentCatFilter('all');
    setModalError('');

    if (withPreselected) {
      const checkedIds = new Set(targets.filter((t) => t.selected).map((t) => t.id));
      setModalSelectedIds(checkedIds);
    } else {
      const checkedIds = new Set(targets.filter((t) => t.selected).map((t) => t.id));
      setModalSelectedIds(checkedIds);
    }
    setIsCategoryModalOpen(true);
  };

  // Open modal in 'edit' mode to edit an existing category & its groups
  const handleOpenEditCategoryModal = (catName: string) => {
    setModalMode('edit');
    setEditingOldCatName(catName);
    setModalCatName(catName);
    setModalSearch('');
    setModalCurrentCatFilter('all');
    setModalError('');

    // Pre-select all groups that currently belong to this category
    const catLower = catName.toLowerCase();
    const groupIdsInCat = new Set(
      targets.filter((t) => (t.category || 'عام').toLowerCase() === catLower).map((t) => t.id)
    );
    setModalSelectedIds(groupIdsInCat);
    setIsCategoryModalOpen(true);
  };

  const handleToggleModalGroup = (id: string) => {
    setModalSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleModalSelectAllFiltered = () => {
    setModalSelectedIds((prev) => {
      const next = new Set(prev);
      for (const t of modalFilteredTargets) {
        next.add(t.id);
      }
      return next;
    });
  };

  const handleModalDeselectAll = () => {
    setModalSelectedIds(new Set());
  };

  // 1-Click Send / Publish to a Category
  const handleOneClickSendCategory = (catName: string) => {
    if (isBusyOther || isCampaignRunning) return;
    const catCount = categoryCounts[catName] || 0;
    if (catCount === 0) {
      alert(`Category "${catName}" has no groups (لا توجد مجموعات في هذه الفئة).`);
      return;
    }

    if (onStartCategoryCampaign) {
      onStartCategoryCampaign(catName);
    } else {
      // Fallback: select only this category and start campaign
      if (onSelectByCategories) {
        onSelectByCategories([catName]);
      }
      if (onStartCampaign) {
        onStartCampaign(false);
      }
    }
  };

  // Save Category & Assign Groups (handles both Create and Edit)
  const handleSaveCategoryWithGroups = () => {
    const cleanName = modalCatName.trim();
    if (!cleanName) {
      setModalError('Please enter a category name (يرجى إدخال اسم التصنيف).');
      return;
    }

    if (modalMode === 'create') {
      // 1. Add new category
      if (onAddCategory) {
        onAddCategory(cleanName);
      }
      // 2. Assign checked groups to this new category
      if (modalSelectedIds.size > 0 && onBatchSetCategory) {
        onBatchSetCategory(Array.from(modalSelectedIds), cleanName);
      }
      // 3. Switch active filter to view it
      setSelectedCategoryFilter(cleanName);
    } else {
      // Mode is 'edit'
      // 1. If name changed, rename it
      if (editingOldCatName && editingOldCatName !== cleanName && onRenameCategory) {
        onRenameCategory(editingOldCatName, cleanName);
      }
      // 2. Assign checked groups to this category
      if (modalSelectedIds.size > 0 && onBatchSetCategory) {
        onBatchSetCategory(Array.from(modalSelectedIds), cleanName);
      }
      // 3. Any groups that previously belonged to this category but now unchecked: reassign to 'عام'
      const oldCatLower = editingOldCatName.toLowerCase();
      const removedIds = targets
        .filter((t) => (t.category || 'عام').toLowerCase() === oldCatLower && !modalSelectedIds.has(t.id))
        .map((t) => t.id);
      if (removedIds.length > 0 && onBatchSetCategory) {
        onBatchSetCategory(removedIds, 'عام');
      }
      setSelectedCategoryFilter(cleanName);
    }

    setIsCategoryModalOpen(false);
    setModalCatName('');
    setModalSelectedIds(new Set());
  };

  // Batch delete selected groups
  const handleBatchDeleteSelected = () => {
    if (selectedCount === 0 || !onBatchRemoveTargets) return;
    if (
      window.confirm(
        `Are you sure you want to delete ${selectedCount} selected group(s)? (هل أنت متأكد من حذف ${selectedCount} مجموعة محددة نهائياً؟)`
      )
    ) {
      onBatchRemoveTargets(selectedTargets.map((t) => t.id));
    }
  };

  // Delete all groups in the currently active category filter
  const handleDeleteAllGroupsInActiveCategory = () => {
    if (selectedCategoryFilter === 'all') return;
    const count = categoryCounts[selectedCategoryFilter] || 0;
    if (count === 0) return;
    if (
      window.confirm(
        `Delete all ${count} group(s) in category "${selectedCategoryFilter}"? (هل أنت متأكد من حذف جميع المجموعات في هذه الفئة؟)`
      )
    ) {
      if (onRemoveCategoryGroups) {
        onRemoveCategoryGroups(selectedCategoryFilter);
      } else if (onBatchRemoveTargets) {
        const ids = targets
          .filter((t) => (t.category || 'عام') === selectedCategoryFilter)
          .map((t) => t.id);
        onBatchRemoveTargets(ids);
      }
      setSelectedCategoryFilter('all');
    }
  };

  const handleSelectOnlyCategory = (cat: string) => {
    if (onSelectByCategories) {
      if (cat === 'all') {
        onSelectAll(true);
      } else {
        onSelectByCategories([cat]);
      }
    } else {
      for (const t of targets) {
        const belongs = cat === 'all' || (t.category || 'عام') === cat;
        if (t.selected !== belongs) {
          onToggleTarget(t.id, belongs);
        }
      }
    }
  };

  const handleToggleCategoryForPublish = (cat: string) => {
    let next: string[];
    if (selectedCategoriesForPublish.includes(cat)) {
      next = selectedCategoriesForPublish.filter((c) => c !== cat);
    } else {
      next = [...selectedCategoriesForPublish, cat];
    }
    setSelectedCategoriesForPublish(next);

    if (onSelectByCategories) {
      onSelectByCategories(next);
    } else {
      for (const t of targets) {
        const belongs = next.includes(t.category || 'عام');
        if (t.selected !== belongs) {
          onToggleTarget(t.id, belongs);
        }
      }
    }
  };

  return (
    <div className="tab-page">
      {/* 1. TOP PUBLISHING & CAMPAIGN CONTROLLER CARD (WITH 1-CLICK CATEGORY SEND) */}
      <section className="card">
        <div className="card-header">
          <div className="card-title-group">
            <span className="step-badge">
              <Send size={15} />
            </span>
            <div>
              <h2 className="card-title">Campaign Publishing Controls (نشر الحملة)</h2>
              <p className="card-desc">
                Start live posting directly to your selected groups, or send to an entire category in 1 click.
              </p>
            </div>
          </div>

          <div className="toolbar-group">
            {isCampaignRunning ? (
              <>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={onPauseCampaign}
                >
                  <Pause size={14} />
                  <span>Pause Campaign</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={onStopJob}
                >
                  <Square size={14} />
                  <span>
                    Stop Campaign ({Math.min(runtime.currentIndex + 1, runtime.totalSelected)}/
                    {runtime.totalSelected})
                  </span>
                </button>
              </>
            ) : isCampaignPaused ? (
              <>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={onResumeCampaign}
                >
                  <Play size={14} />
                  <span>Resume Campaign</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={onStopJob}
                >
                  <Square size={14} />
                  <span>Stop Campaign</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={isBusyOther || isDiscovering || isSyncing || selectedCount === 0}
                onClick={() => onStartCampaign && onStartCampaign(false)}
              >
                <Send size={14} />
                <span>Start Campaign on Selected ({selectedCount})</span>
              </button>
            )}
          </div>
        </div>

        <div className="card-body">
          {/* 1-Click Send Category Quick Bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              padding: '10px 14px',
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-surface-subtle)',
              border: '1px solid var(--border-subtle)',
              flexWrap: 'wrap'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--brand-primary)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Send size={14} />
                <span>1-Click Category Send (الارسال حسب الفئة بنقرة واحدة):</span>
              </span>

              <select
                className="input input-sm"
                style={{ minWidth: 160 }}
                value={instantSendCategory || (categoryList[0] || 'عام')}
                onChange={(e) => setInstantSendCategory(e.target.value)}
                disabled={isCampaignRunning || isBusyOther}
              >
                {categoryList.map((cat) => (
                  <option key={`instant-${cat}`} value={cat}>
                    {cat} ({categoryCounts[cat] || 0} groups)
                  </option>
                ))}
              </select>

              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={isCampaignRunning || isBusyOther}
                onClick={() => handleOneClickSendCategory(instantSendCategory || (categoryList[0] || 'عام'))}
                title="Immediately select this category and start campaign in 1 click"
              >
                <Play size={13} />
                <span>Send to This Category in 1-Click (ارسال فوري للفئة)</span>
              </button>
            </div>

            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Selected category will be targeted exclusively.
            </div>
          </div>

          <div className="metrics-grid">
            <div className="metric-box">
              <div className="metric-value">{targets.length}</div>
              <div className="metric-label">Total Groups</div>
            </div>
            <div className="metric-box">
              <div className="metric-value" style={{ color: 'var(--success-text)' }}>
                {selectedCount}
              </div>
              <div className="metric-label">Selected for Posting</div>
            </div>
            <div className="metric-box">
              <div className="metric-value" style={{ color: 'var(--brand-primary)' }}>
                {selectedReachPotential.toLocaleString()}
              </div>
              <div className="metric-label">Selected Total Reach</div>
            </div>
            <div className="metric-box">
              <div className="metric-value">{totalReachPotential.toLocaleString()}</div>
              <div className="metric-label">All Groups Reach</div>
            </div>
            <div className="metric-box">
              <div className="metric-value">{categoryList.length}</div>
              <div className="metric-label">Active Categories</div>
            </div>
            <div className="metric-box">
              <div className="metric-value">{syncedCount}</div>
              <div className="metric-label">Members Synced</div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. AUTO-DISCOVER & JOIN GROUPS PANEL */}
      <section className="card">
        <div className="card-header">
          <div className="card-title-group">
            <span className="step-badge">
              <Compass size={15} />
            </span>
            <div>
              <h2 className="card-title">Auto-Discover &amp; Join Groups (الاضافة التلقائية والانضمام)</h2>
              <p className="card-desc">
                Automatically search for groups by keyword or discover feed on Facebook, extract live member counts, and request to join.
              </p>
            </div>
          </div>

          <div className="toolbar-group">
            {isDiscovering ? (
              <button type="button" className="btn btn-sm btn-danger" onClick={onStopJob}>
                <Square size={14} />
                <span>Stop Auto-Discover</span>
              </button>
            ) : isSyncing ? (
              <button type="button" className="btn btn-sm btn-danger" onClick={onStopJob}>
                <Square size={14} />
                <span>Stop Member Sync</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={isBusyOther || targets.length === 0}
                  onClick={() => onSyncMembers(true)}
                >
                  <RefreshCw size={14} />
                  <span>
                    {syncedCount < targets.length
                      ? `Sync Missing Members (${targets.length - syncedCount})`
                      : 'Re-sync All Members'}
                  </span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={isBusyOther}
                  onClick={onStartImport}
                >
                  <Users size={14} />
                  <span>Import Joined Groups</span>
                </button>
              </>
            )}
          </div>
        </div>

        <div className="card-body">
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              padding: 14,
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--border-subtle)',
              background: 'var(--bg-surface-subtle)'
            }}
          >
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className={`btn btn-sm ${discoverMode === 'keyword' ? 'btn-primary' : ''}`}
                  onClick={() => setDiscoverMode('keyword')}
                  disabled={isDiscovering}
                >
                  <Search size={13} />
                  <span>Keyword Search (بحث بالكلمة)</span>
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${discoverMode === 'discover' ? 'btn-primary' : ''}`}
                  onClick={() => setDiscoverMode('discover')}
                  disabled={isDiscovering}
                >
                  <Compass size={13} />
                  <span>Discover Feed (اقتراحات Discover)</span>
                </button>
              </div>

              {discoverMode === 'keyword' && (
                <div className="input-wrap" style={{ flex: 1, minWidth: 220 }}>
                  <Search size={14} className="input-icon" />
                  <input
                    type="text"
                    className="input has-icon"
                    placeholder="Enter search keywords e.g. عقارات دبي, تجارة, سيارات..."
                    value={discoverKeyword}
                    onChange={(e) => setDiscoverKeyword(e.target.value)}
                    disabled={isDiscovering}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleStartAutoDiscover();
                      }
                    }}
                  />
                </div>
              )}

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <label style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
                  Max Groups:
                </label>
                <input
                  type="number"
                  className="input"
                  style={{ width: 65 }}
                  min={1}
                  max={50}
                  value={discoverMaxGroups}
                  onChange={(e) => setDiscoverMaxGroups(Math.max(1, Math.min(50, Number(e.target.value) || 10)))}
                  disabled={isDiscovering}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <label style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
                  Delay (s):
                </label>
                <input
                  type="number"
                  className="input"
                  style={{ width: 60 }}
                  min={5}
                  max={60}
                  value={discoverDelay}
                  onChange={(e) => setDiscoverDelay(Math.max(5, Math.min(60, Number(e.target.value) || 12)))}
                  disabled={isDiscovering}
                />
              </div>

              {/* Assign discovered groups to category */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <label style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
                  Assign to Category (فئة المكتشفة):
                </label>
                <select
                  className="input input-sm"
                  style={{ minWidth: 120 }}
                  value={discoverCategory}
                  onChange={(e) => setDiscoverCategory(e.target.value)}
                  disabled={isDiscovering}
                >
                  {categoryList.map((cat) => (
                    <option key={`disc-cat-${cat}`} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={discoverAutoJoin}
                  onChange={(e) => setDiscoverAutoJoin(e.target.checked)}
                  disabled={isDiscovering}
                />
                <span>Auto-Join Discovered Groups (طلب الانضمام التلقائي)</span>
              </label>

              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={
                  isDiscovering ||
                  isBusyOther ||
                  isCampaignRunning ||
                  (discoverMode === 'keyword' && !discoverKeyword.trim())
                }
                onClick={() => void handleStartAutoDiscover()}
              >
                {isDiscovering ? (
                  <>
                    <RefreshCw size={13} className="spin" />
                    <span>Discovering &amp; Joining...</span>
                  </>
                ) : (
                  <>
                    <Play size={13} />
                    <span>Start Auto-Discover &amp; Join</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 3. GROUP CATEGORIES (CATEGORIES) MANAGEMENT & 1-CLICK ACTIONS */}
      <section className="card">
        <div className="card-header">
          <div className="card-title-group">
            <span className="step-badge">
              <Tag size={15} />
            </span>
            <div>
              <h2 className="card-title">Group Categories (فئات المجموعات - CATEGORIES)</h2>
              <p className="card-desc">
                Organize groups by niche. Send to any category in 1 click, edit category names, or modify group assignments.
              </p>
            </div>
          </div>

          <div className="toolbar-group">
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => handleOpenCreateCategoryModal(false)}
            >
              <FolderPlus size={14} />
              <span>Add Category &amp; Pick Groups (+ إنشاء تصنيف وتحديد المجموعات)</span>
            </button>
          </div>
        </div>

        <div className="card-body">
          {/* Category filter pills & Quick actions */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-secondary)' }}>
                Filter / Actions by Category:
              </span>

              <button
                type="button"
                className={`btn btn-sm ${selectedCategoryFilter === 'all' ? 'btn-primary' : ''}`}
                style={{ borderRadius: 'var(--radius-pill)', padding: '4px 12px', fontSize: 12.5 }}
                onClick={() => setSelectedCategoryFilter('all')}
              >
                <Layers size={12} />
                <span>All Groups ({targets.length})</span>
              </button>

              {categoryList.map((cat) => {
                const count = categoryCounts[cat] || 0;
                const isActive = selectedCategoryFilter === cat;
                return (
                  <div
                    key={cat}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      borderRadius: 'var(--radius-pill)',
                      border: isActive ? '1px solid var(--brand-primary)' : '1px solid var(--border-subtle)',
                      background: isActive ? 'var(--brand-soft)' : 'var(--bg-surface)',
                      overflow: 'hidden'
                    }}
                  >
                    {/* Click category to filter */}
                    <button
                      type="button"
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: isActive ? 'var(--brand-primary)' : 'var(--text-primary)',
                        padding: '4px 8px 4px 10px',
                        fontSize: 12.5,
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6
                      }}
                      onClick={() => setSelectedCategoryFilter(cat)}
                      title={`Filter by ${cat}`}
                    >
                      <Tag size={12} />
                      <span>{cat}</span>
                      <span
                        style={{
                          fontSize: 11,
                          padding: '1px 6px',
                          borderRadius: 'var(--radius-pill)',
                          background: isActive ? 'var(--brand-primary)' : 'var(--bg-surface-subtle)',
                          color: isActive ? 'var(--text-inverse)' : 'var(--text-secondary)'
                        }}
                      >
                        {count}
                      </span>
                    </button>

                    {/* 1-Click Send Button on Pill */}
                    <button
                      type="button"
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: 'var(--brand-primary)',
                        padding: '4px 6px',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center'
                      }}
                      title={`1-Click Send to "${cat}" (ارسال فوري لهذه الفئة بنقرة واحدة)`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOneClickSendCategory(cat);
                      }}
                    >
                      <Send size={12} />
                    </button>

                    {/* Edit Category Button on Pill */}
                    <button
                      type="button"
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: 'var(--text-muted)',
                        padding: '4px 6px',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center'
                      }}
                      title={`Edit category "${cat}" & change assigned groups (تعديل الفئة ومجموعاتها)`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenEditCategoryModal(cat);
                      }}
                    >
                      <Pencil size={11} />
                    </button>

                    {/* Delete Category Button on Pill */}
                    {cat !== 'عام' && onDeleteCategory && (
                      <button
                        type="button"
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: 'var(--text-muted)',
                          padding: '4px 8px 4px 4px',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center'
                        }}
                        title={`Delete category "${cat}"`}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (window.confirm(`Delete category "${cat}"? Groups in this category will become "عام". (حذف الفئة وتحويل مجموعاتها إلى عام؟)`)) {
                            onDeleteCategory(cat);
                            if (selectedCategoryFilter === cat) setSelectedCategoryFilter('all');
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

            {/* Quick multi-category selector before publishing */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                flexWrap: 'wrap',
                padding: '10px 14px',
                borderRadius: 'var(--radius-sm)',
                border: '1px dashed var(--border-strong)',
                background: 'var(--bg-surface-subtle)'
              }}
            >
              <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                Select by Categories Before Publishing (تحديد حسب الفئات قبل النشر):
              </span>

              {selectedCategoryFilter !== 'all' && (
                <>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => handleSelectOnlyCategory(selectedCategoryFilter)}
                  >
                    <CheckSquare size={13} />
                    <span>Select All in &quot;{selectedCategoryFilter}&quot;</span>
                  </button>

                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={handleDeleteAllGroupsInActiveCategory}
                    title="Delete all groups belonging to this category"
                  >
                    <Trash2 size={13} />
                    <span>Delete All Groups in &quot;{selectedCategoryFilter}&quot; ({categoryCounts[selectedCategoryFilter] || 0})</span>
                  </button>
                </>
              )}

              <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
                {categoryList.map((cat) => {
                  const isChecked = selectedCategoriesForPublish.includes(cat);
                  return (
                    <label
                      key={`pub-${cat}`}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        fontSize: 12,
                        padding: '3px 8px',
                        borderRadius: 'var(--radius-sm)',
                        background: isChecked ? 'var(--brand-soft)' : 'var(--bg-surface)',
                        border: isChecked ? '1px solid var(--brand-primary)' : '1px solid var(--border-subtle)',
                        cursor: 'pointer'
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => handleToggleCategoryForPublish(cat)}
                      />
                      <span>{cat}</span>
                    </label>
                  );
                })}
              </div>

              {selectedCategoriesForPublish.length > 0 && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setSelectedCategoriesForPublish([]);
                    onSelectAll(false);
                  }}
                >
                  <span>Clear Category Selection</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 4. ALL GROUPS DIRECTORY LIST CARD */}
      <section className="card">
        <div className="card-header">
          <div className="card-title-group">
            <span className="step-badge">
              <Users size={15} />
            </span>
            <div>
              <h2 className="card-title">
                Groups Directory ({filteredAndSortedTargets.length} of {targets.length})
              </h2>
              <p className="card-desc">
                Ranked by member counts. Check groups to publish to, or change category directly on each item.
              </p>
            </div>
          </div>

          <div className="toolbar-group">
            <button
              type="button"
              className="btn btn-sm"
              disabled={isBusyOther || targets.length === 0}
              onClick={() => onSelectAll(selectedCount < targets.length)}
            >
              <CheckSquare size={14} />
              <span>{selectedCount < targets.length ? 'Select All Groups' : 'Deselect All'}</span>
            </button>
          </div>
        </div>

        <div className="card-body">
          <div className="toolbar" style={{ gap: 10, flexWrap: 'wrap' }}>
            <div className="input-wrap" style={{ flex: 1, minWidth: 220 }}>
              <Search size={15} className="input-icon" />
              <input
                type="text"
                className="input has-icon"
                placeholder="Search groups by name, category, or URL…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>

            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <ArrowDownUp size={14} style={{ color: 'var(--text-muted)' }} />
              <select
                className="input input-sm"
                style={{ width: 170 }}
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
              >
                <option value="members_desc">Members (Highest First)</option>
                <option value="members_asc">Members (Lowest First)</option>
                <option value="name">Group Name (A-Z)</option>
              </select>
            </div>

            {/* Batch actions when groups are selected in the directory */}
            {selectedCount > 0 && (
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '4px 10px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--brand-soft)',
                  border: '1px solid var(--brand-border)',
                  flexWrap: 'wrap'
                }}
              >
                <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--brand-primary)' }}>
                  {selectedCount} Selected:
                </span>

                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  style={{ padding: '3px 9px', fontSize: 12 }}
                  onClick={() => handleOpenCreateCategoryModal(true)}
                  title="Create a new category and assign these selected groups to it"
                >
                  <FolderPlus size={13} />
                  <span>Create Category from Selected</span>
                </button>

                {onBatchSetCategory && (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Assign to:</span>
                    <select
                      className="input input-sm"
                      style={{ width: 130, padding: '2px 6px', height: 26, fontSize: 11.5 }}
                      defaultValue=""
                      onChange={(e) => {
                        const cat = e.target.value;
                        if (cat) {
                          onBatchSetCategory(selectedTargets.map((t) => t.id), cat);
                          e.target.value = '';
                        }
                      }}
                    >
                      <option value="" disabled>
                        Choose category...
                      </option>
                      {categoryList.map((cat) => (
                        <option key={`batch-move-${cat}`} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Batch Delete Selected Groups */}
                {onBatchRemoveTargets && (
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    style={{ padding: '3px 9px', fontSize: 12 }}
                    onClick={handleBatchDeleteSelected}
                    title="Delete all selected groups from the list"
                  >
                    <Trash2 size={13} />
                    <span>Delete Selected ({selectedCount})</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {filteredAndSortedTargets.length === 0 ? (
            <div className="empty-state">
              <Users size={26} />
              <div style={{ fontSize: 14, fontWeight: 600 }}>No matching groups found</div>
              <span style={{ fontSize: 12.5 }}>
                Try adjusting your search query, choosing &quot;All Groups&quot; filter, or discovering new groups above.
              </span>
            </div>
          ) : (
            <div className="directory-list">
              {filteredAndSortedTargets.map((target, idx) => {
                const currentCategory = target.category || 'عام';
                return (
                  <div key={target.id} className="directory-row">
                    <span className="rank-pill">#{idx + 1}</span>

                    <input
                      type="checkbox"
                      className="group-row-check"
                      checked={target.selected}
                      disabled={isBusyOther || isCampaignRunning}
                      onChange={(e) => onToggleTarget(target.id, e.target.checked)}
                      aria-label={`Select ${target.name || target.value}`}
                    />

                    <div
                      className="group-row-info"
                      style={{ cursor: 'pointer' }}
                      onClick={() => {
                        if (!isBusyOther && !isCampaignRunning) {
                          onToggleTarget(target.id, !target.selected);
                        }
                      }}
                    >
                      <div className="group-row-title">{target.name || target.value}</div>
                      <div className="group-row-sub">
                        {target.value}
                        {target.lastMessage ? ` · ${target.lastMessage}` : ''}
                      </div>
                    </div>

                    <div className="directory-meta">
                      {/* Category selector dropdown */}
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <Tag size={12} style={{ color: 'var(--text-muted)' }} />
                        <select
                          className="input input-sm"
                          style={{
                            fontSize: 11.5,
                            padding: '2px 6px',
                            height: 26,
                            borderRadius: 'var(--radius-sm)',
                            fontWeight: 600
                          }}
                          value={currentCategory}
                          onChange={(e) => {
                            if (onSetTargetCategory) {
                              onSetTargetCategory(target.id, e.target.value);
                            }
                          }}
                          title="Change group category"
                        >
                          {categoryList.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </div>

                      <span
                        className={`badge ${typeof target.memberCount === 'number' ? 'badge-approval' : ''}`}
                        title={target.memberCountText || 'Member count'}
                      >
                        <Users size={12} />
                        <span>
                          {typeof target.memberCount === 'number'
                            ? `${formatMembers(target.memberCount)} عضو`
                            : 'Pending sync'}
                        </span>
                      </span>

                      {target.type === 'url' && (
                        <a
                          href={target.value}
                          target="_blank"
                          rel="noreferrer"
                          className="btn btn-icon"
                          style={{ width: 28, height: 28 }}
                          title="Open group in Facebook"
                        >
                          <ExternalLink size={13} />
                        </a>
                      )}

                      {onRemoveTarget && (
                        <button
                          type="button"
                          className="btn btn-icon btn-danger"
                          style={{ width: 28, height: 28 }}
                          title="Remove group"
                          disabled={isCampaignRunning}
                          onClick={() => {
                            if (window.confirm(`Remove group "${target.name || target.value}"? (حذف هذه المجموعة؟)`)) {
                              onRemoveTarget(target.id);
                            }
                          }}
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 5. INTERACTIVE MODAL: CREATE OR EDIT CATEGORY & DIRECTLY SELECT GROUPS */}
      {isCategoryModalOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={modalMode === 'edit' ? 'Edit Category' : 'Create Category'}
          onClick={() => setIsCategoryModalOpen(false)}
        >
          <div
            className="modal-card"
            style={{ maxWidth: 680, width: '95%', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="card-header" style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)' }}>
              <div className="card-title-group">
                <span className="step-badge">
                  {modalMode === 'edit' ? <Pencil size={15} /> : <FolderPlus size={15} />}
                </span>
                <div>
                  <h3 className="card-title">
                    {modalMode === 'edit'
                      ? `Edit Category: "${editingOldCatName}" (تعديل التصنيف ومجموعاته)`
                      : 'Create Category & Select Groups (إنشاء تصنيف وتحديد المجموعات)'}
                  </h3>
                  <p className="card-desc">
                    {modalMode === 'edit'
                      ? 'Rename this category or update which groups are assigned to it directly from the list below.'
                      : 'Type the category name, then pick groups directly from the list below and save them together.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-icon btn-ghost"
                onClick={() => setIsCategoryModalOpen(false)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <div
              className="card-body"
              style={{
                padding: '18px 20px',
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
                overflowY: 'auto'
              }}
            >
              {/* Category Name Input */}
              <div className="field">
                <label className="field-label" htmlFor="modal-category-name-input" style={{ fontWeight: 700 }}>
                  {modalMode === 'edit' ? 'Category Name (اسم التصنيف بعد التعديل):' : 'Category Name (اسم التصنيف الجديد):'}
                </label>
                <input
                  id="modal-category-name-input"
                  type="text"
                  className="input"
                  placeholder="e.g. عقارات دبي, تجارة ملابس, سيارات مستعملة..."
                  value={modalCatName}
                  onChange={(e) => {
                    setModalCatName(e.target.value);
                    if (modalError) setModalError('');
                  }}
                  autoFocus
                />
                {modalError && (
                  <span className="field-error" style={{ color: 'var(--danger-text)', fontSize: 12, marginTop: 4 }}>
                    {modalError}
                  </span>
                )}
              </div>

              {/* Group Selection Section Header */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  borderTop: '1px solid var(--border-subtle)',
                  paddingTop: 12,
                  flexWrap: 'wrap',
                  gap: 8
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>
                    Pick Groups from List (تحديد المجموعات لهذا التصنيف):
                  </span>
                  <span className="badge badge-pending" style={{ fontWeight: 700 }}>
                    {modalSelectedIds.size} of {targets.length} Selected
                  </span>
                </div>

                <div style={{ display: 'inline-flex', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ padding: '3px 8px', fontSize: 12 }}
                    onClick={handleModalSelectAllFiltered}
                  >
                    Select Filtered ({modalFilteredTargets.length})
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ padding: '3px 8px', fontSize: 12 }}
                    onClick={handleModalDeselectAll}
                    disabled={modalSelectedIds.size === 0}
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
                    type="text"
                    className="input input-sm has-icon"
                    placeholder="Search groups to filter list..."
                    value={modalSearch}
                    onChange={(e) => setModalSearch(e.target.value)}
                  />
                </div>

                <select
                  className="input input-sm"
                  style={{ width: 140 }}
                  value={modalCurrentCatFilter}
                  onChange={(e) => setModalCurrentCatFilter(e.target.value)}
                >
                  <option value="all">All Existing ({targets.length})</option>
                  {categoryList.map((cat) => (
                    <option key={`m-filt-${cat}`} value={cat}>
                      {cat} ({categoryCounts[cat] || 0})
                    </option>
                  ))}
                </select>
              </div>

              {/* Scrollable Groups Picker List */}
              <div
                style={{
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-md)',
                  maxHeight: 280,
                  overflowY: 'auto',
                  background: 'var(--bg-surface-subtle)'
                }}
              >
                {modalFilteredTargets.length === 0 ? (
                  <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                    No groups match the filter.
                  </div>
                ) : (
                  modalFilteredTargets.map((target) => {
                    const isChecked = modalSelectedIds.has(target.id);
                    return (
                      <div
                        key={`modal-t-${target.id}`}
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
                        onClick={() => handleToggleModalGroup(target.id)}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleToggleModalGroup(target.id)}
                          onClick={(e) => e.stopPropagation()}
                          style={{ cursor: 'pointer', width: 16, height: 16 }}
                          aria-label={`Select ${target.name || target.value}`}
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
                            {target.name || target.value}
                          </div>
                          <div
                            style={{
                              fontSize: 11.5,
                              color: 'var(--text-muted)',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis'
                            }}
                          >
                            {target.value}
                          </div>
                        </div>

                        <span className="badge" style={{ fontSize: 11 }}>
                          {target.category || 'عام'}
                        </span>

                        <span
                          className={`badge ${typeof target.memberCount === 'number' ? 'badge-approval' : ''}`}
                          style={{ fontSize: 11 }}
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

            {/* Modal Actions Footer */}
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
                {modalSelectedIds.size} group(s) will belong to this category.
              </span>

              <div style={{ display: 'inline-flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setIsCategoryModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={!modalCatName.trim()}
                  onClick={handleSaveCategoryWithGroups}
                >
                  {modalMode === 'edit' ? <CheckSquare size={14} /> : <Plus size={14} />}
                  <span>
                    {modalMode === 'edit'
                      ? 'Save Changes (حفظ التعديلات)'
                      : 'Save Category & Assign Groups (حفظ التصنيف وتعيين المجموعات)'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
