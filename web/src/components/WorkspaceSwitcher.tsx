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
    <div className="tk-1d5e50" ref={dropdownRef}>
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
        <span className="tk-60c0f3">
          {switching ? 'جاري التبديل…' : activeWs.name}
        </span>
        <ChevronDown size={14} className="tk-a94124" />
      </button>

      {open && (
        <div
          className="tk-47f872"
        >
          <div
            className="tk-c11a78"
          >
            Workspaces / Brands
          </div>

          <div className="tk-db12b1">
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
                  <div className="tk-d396b9">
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
                      className="tk-1264ae"
                    >
                      {ws.name}
                    </span>
                  </div>
                  {isActive && <Check size={14} className="tk-de7050" />}
                </button>
              );
            })}
          </div>

          <div className="tk-2c52e5" />

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onOpenManageModal();
            }}
            className="tk-9d0424"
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
            className="tk-692b17"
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
