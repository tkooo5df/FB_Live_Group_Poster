import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Plus, Settings } from 'lucide-react';
import type { WorkspaceItem } from '../types';

export interface WorkspaceSwitcherProps {
  workspaces: WorkspaceItem[];
  activeWorkspaceId: string;
  onSwitchWorkspace: (id: string) => Promise<void> | void;
  onOpenManageModal: () => void;
  onOpenCreateModal?: () => void;
  switching?: boolean;
}

export function WorkspaceSwitcher({
  workspaces,
  activeWorkspaceId,
  onSwitchWorkspace,
  onOpenManageModal,
  switching = false
}: WorkspaceSwitcherProps) {
  const [open, setOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const activeWs = workspaces.find((w) => w.id === activeWorkspaceId) || workspaces[0] || {
    id: 'default',
    name: 'Main Brand',
    color: '#2563eb'
  };

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [open]);

  return (
    <div style={{ position: 'relative' }} ref={dropdownRef}>
      <button
        type="button"
        disabled={switching}
        onClick={() => setOpen((prev) => !prev)}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          padding: '5px 12px',
          background: 'var(--bg-surface-subtle)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 20,
          cursor: switching ? 'wait' : 'pointer',
          opacity: switching ? 0.75 : 1,
          color: 'var(--text-primary)',
          fontSize: 13,
          fontWeight: 600,
          transition: 'all 0.15s ease'
        }}
        title="Switch Workspace / Brand Account"
        aria-haspopup="true"
        aria-expanded={open}
      >
        <span
          style={{
            width: 10,
            height: 10,
            borderRadius: '50%',
            background: activeWs.color || '#2563eb',
            boxShadow: `0 0 6px ${activeWs.color || '#2563eb'}`
          }}
        />
        <span style={{ maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {switching ? 'جاري التبديل…' : activeWs.name}
        </span>
        <ChevronDown size={14} style={{ color: 'var(--text-secondary)' }} />
      </button>

      {open && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            left: 0,
            zIndex: 10000,
            minWidth: 230,
            background: 'var(--bg-card)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-md)',
            boxShadow: '0 12px 30px rgba(0, 0, 0, 0.45)',
            padding: '6px 0',
            display: 'flex',
            flexDirection: 'column'
          }}
        >
          <div
            style={{
              padding: '6px 12px 4px',
              fontSize: 11,
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              color: 'var(--text-muted)'
            }}
          >
            Workspaces / Brands
          </div>

          <div style={{ maxHeight: 220, overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
            {workspaces.map((ws) => {
              const isActive = ws.id === activeWorkspaceId;
              return (
                <button
                  key={ws.id}
                  type="button"
                  onClick={async () => {
                    setOpen(false);
                    if (!isActive) {
                      await onSwitchWorkspace(ws.id);
                    }
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 12px',
                    border: 'none',
                    background: isActive ? 'var(--brand-soft)' : 'transparent',
                    color: isActive ? 'var(--brand-primary)' : 'var(--text-primary)',
                    fontSize: 12.5,
                    fontWeight: isActive ? 700 : 500,
                    cursor: 'pointer',
                    textAlign: 'left',
                    transition: 'background 0.1s ease'
                  }}
                  onMouseEnter={(e) => {
                    if (!isActive) e.currentTarget.style.background = 'var(--bg-surface-subtle)';
                  }}
                  onMouseLeave={(e) => {
                    if (!isActive) e.currentTarget.style.background = 'transparent';
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <span
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        background: ws.color || '#2563eb',
                        flexShrink: 0
                      }}
                    />
                    <span
                      style={{
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        maxWidth: 160
                      }}
                    >
                      {ws.name}
                    </span>
                  </div>
                  {isActive && <Check size={14} style={{ color: 'var(--brand-primary)' }} />}
                </button>
              );
            })}
          </div>

          <div style={{ height: 1, background: 'var(--border-subtle)', margin: '4px 0' }} />

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onOpenManageModal();
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '7px 12px',
              border: 'none',
              background: 'transparent',
              color: 'var(--brand-primary)',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
              textAlign: 'left'
            }}
            onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-surface-subtle)')}
            onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
          >
            <Plus size={13} />
            <span>New Workspace (إنشاء مساحة جديدة)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onOpenManageModal();
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '7px 12px',
              border: 'none',
              background: 'transparent',
              color: 'var(--text-secondary)',
              fontSize: 12,
              cursor: 'pointer',
              textAlign: 'left'
            }}
            onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-surface-subtle)')}
            onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
          >
            <Settings size={13} />
            <span>Manage Workspaces (إدارة المساحات)</span>
          </button>
        </div>
      )}
    </div>
  );
}
