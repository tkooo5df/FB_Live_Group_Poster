import { describe, expect, it } from 'vitest';
import {
  createWorkspace,
  deleteWorkspace,
  getActiveWorkspaceId,
  getWorkspaceProfileDir,
  getWorkspaceStoreFile,
  loadState,
  loadWorkspacesIndex,
  saveState,
  setActiveWorkspaceId,
  updateWorkspace
} from '../server/store.mjs';

describe('Workspaces Architecture & Isolation Tests', () => {
  it('loads workspaces index with default workspace', () => {
    const index = loadWorkspacesIndex();
    expect(index).toHaveProperty('activeWorkspaceId');
    expect(Array.isArray(index.workspaces)).toBe(true);
    expect(index.workspaces.some((w) => w.id === 'default')).toBe(true);
  });

  it('creates an isolated new workspace and verifies separate store file and profile directory', () => {
    const newWs = createWorkspace({
      name: 'Brand Real Estate',
      color: '#10b981',
      description: 'Real estate marketing account'
    });

    expect(newWs).toHaveProperty('id');
    expect(newWs.name).toBe('Brand Real Estate');
    expect(newWs.color).toBe('#10b981');

    // Profile dir is isolated
    const defaultProfile = getWorkspaceProfileDir('default');
    const newProfile = getWorkspaceProfileDir(newWs.id);
    expect(newProfile).not.toBe(defaultProfile);
    expect(newProfile).toContain(newWs.id);

    // Store file is isolated
    const defaultStore = getWorkspaceStoreFile('default');
    const newStore = getWorkspaceStoreFile(newWs.id);
    expect(newStore).not.toBe(defaultStore);
    expect(newStore).toContain(newWs.id);

    // Initial state in new workspace has default empty targets
    const wsState = loadState(newWs.id);
    expect(Array.isArray(wsState.targets)).toBe(true);
    expect(wsState.targets.length).toBe(0);

    // Saving a target into new workspace does not affect default workspace
    wsState.targets.push({
      id: 'test-group-realestate-1',
      type: 'url',
      value: 'https://m.facebook.com/groups/realestate',
      name: 'Real Estate Group',
      selected: true,
      category: 'عقارات'
    });
    saveState(wsState, newWs.id);

    // Check that new workspace has 1 target and default workspace has its own targets
    const reloadedWsState = loadState(newWs.id);
    expect(reloadedWsState.targets.length).toBe(1);

    const defaultState = loadState('default');
    expect(defaultState.targets.some((t) => t.id === 'test-group-realestate-1')).toBe(false);

    // Clean up created test workspace
    deleteWorkspace(newWs.id);
  });

  it('updates workspace metadata', () => {
    const tempWs = createWorkspace({ name: 'Temp Brand', color: '#ef4444' });
    const updated = updateWorkspace(tempWs.id, {
      name: 'Renamed Brand',
      color: '#8b5cf6',
      description: 'Updated description'
    });
    expect(updated.name).toBe('Renamed Brand');
    expect(updated.color).toBe('#8b5cf6');
    expect(updated.description).toBe('Updated description');

    deleteWorkspace(tempWs.id);
  });

  it('prevents deleting the default workspace', () => {
    expect(() => deleteWorkspace('default')).toThrow(/Cannot delete/i);
  });
});

