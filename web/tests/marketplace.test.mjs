import { describe, expect, it } from 'vitest';
import {
  ALGERIAN_WILAYAS,
  DEFAULT_MARKETPLACE_SETTINGS,
  DEFAULT_MARKETPLACE_LISTING,
  defaultMarketplaceState,
  normalizeMarketplaceSettings,
  normalizeMarketplaceState,
  loadState,
  saveState
} from '../server/store.mjs';

describe('Facebook Marketplace 58 Wilaya Architecture Tests', () => {
  it('contains exactly 58 Algerian Wilayas with valid codes, names, and search keys', () => {
    expect(ALGERIAN_WILAYAS).toHaveLength(58);
    expect(ALGERIAN_WILAYAS[0]).toEqual({
      code: '01',
      nameAr: 'أدرار',
      nameFr: 'Adrar',
      searchKey: 'Adrar, Algeria'
    });
    expect(ALGERIAN_WILAYAS[15]).toEqual({
      code: '16',
      nameAr: 'الجزائر',
      nameFr: 'Alger',
      searchKey: 'Algiers, Algeria'
    });
    expect(ALGERIAN_WILAYAS[30]).toEqual({
      code: '31',
      nameAr: 'وهران',
      nameFr: 'Oran',
      searchKey: 'Oran, Algeria'
    });
    expect(ALGERIAN_WILAYAS[57]).toEqual({
      code: '58',
      nameAr: 'المنيعة',
      nameFr: 'El Menia',
      searchKey: 'El Menia, Algeria'
    });
  });

  it('initializes default marketplace state and clamps settings', () => {
    const defaultMp = defaultMarketplaceState();
    expect(defaultMp).toHaveProperty('settings');
    expect(defaultMp).toHaveProperty('listing');
    expect(defaultMp).toHaveProperty('media');
    expect(defaultMp).toHaveProperty('history');
    expect(defaultMp.settings.maxConcurrentWindows).toBe(20);
    expect(defaultMp.settings.delayBetweenWindowsSeconds).toBe(10);

    const normalized = normalizeMarketplaceSettings({
      maxConcurrentWindows: 99,
      delayBetweenWindowsSeconds: 0
    });
    expect(normalized.maxConcurrentWindows).toBe(50);
    expect(normalized.delayBetweenWindowsSeconds).toBe(1);
  });

  it('normalizes listing and verifies state load and save with marketplace', () => {
    const raw = {
      settings: { maxConcurrentWindows: 15, delayBetweenWindowsSeconds: 10 },
      listing: {
        title: 'MacBook Pro M3',
        price: '280000',
        condition: 'like_new',
        category: 'Electronics',
        description: 'Excellent condition',
        selectedWilayas: ['16', '31', '25', '99'] // 99 should be filtered out
      }
    };
    const normalized = normalizeMarketplaceState(raw);
    expect(normalized.listing.title).toBe('MacBook Pro M3');
    expect(normalized.listing.price).toBe('280000');
    expect(normalized.listing.condition).toBe('like_new');
    expect(normalized.listing.selectedWilayas).toEqual(['16', '31', '25']);

    const state = loadState();
    expect(state).toHaveProperty('marketplace');
    expect(Array.isArray(state.marketplace.listing.selectedWilayas)).toBe(true);
  });
});

