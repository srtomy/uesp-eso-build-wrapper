/**
 * `listComputedStatMeta()` — catalog of computed stats with UESP metadata
 * (title, display format, category, index, suffix).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { initEsoEngineFromData, listComputedStatMeta } from '../src/lib/eso-engine';
import { loadInitData } from '../src/lib/eso-engine/game-data';

beforeAll(() => {
  initEsoEngineFromData({ initData: loadInitData() });
});

describe('listComputedStatMeta', () => {
  it('returns all 204 computed stats', () => {
    const meta = listComputedStatMeta();
    expect(meta).toHaveLength(204);
    expect(new Set(meta.map((m) => m.statId)).size).toBe(204);
  });

  it('describes DamageDone as a percent-display stat in the damagedone category', () => {
    const meta = listComputedStatMeta().find((m) => m.statId === 'DamageDone');
    expect(meta).toMatchObject({
      statId: 'DamageDone',
      title: 'Damage Done',
      display: '%',
      category: 'damagedone',
      idx: 14,
      suffix: '',
    });
  });

  it('carries the UESP title instead of the raw statId', () => {
    const meta = listComputedStatMeta();
    expect(meta.find((m) => m.statId === 'Health')?.title).toBe('Health');
    expect(meta.find((m) => m.statId === 'HealthRegen')?.title).toBe('Health Recovery');
    expect(meta.find((m) => m.statId === 'SpellCrit')?.title).toBe('Spell Critical');
  });

  it('exposes percent-display stats for the stats the editor scales by 100', () => {
    const byId = new Map(listComputedStatMeta().map((m) => [m.statId, m]));
    // Editor's PERCENT_STAT_IDS today: every one must carry a fractional display format.
    for (const statId of [
      'WeaponCrit',
      'SpellCrit',
      'WeaponCritDamage',
      'SpellCritDamage',
      'DefensePhysicalMitigation',
      'DefenseSpellMitigation',
      'HealingDone',
      'HealingTaken',
    ]) {
      expect(['%', '%2']).toContain(byId.get(statId)?.display);
    }
  });

  it('keeps the engine display order: category groups, then ascending idx', () => {
    const meta = listComputedStatMeta();
    const categories: string[] = [];
    for (const entry of meta) {
      if (categories[categories.length - 1] !== entry.category) categories.push(entry.category);
    }
    // Each category appears as a single contiguous block, in the engine's order.
    expect(new Set(categories).size).toBe(categories.length);
    expect(categories).toEqual([
      'basic',
      'elementresist',
      'healing',
      'statrestore',
      'movement',
      'combat',
      'damageshield',
      'damagetaken',
      'damagedone',
      'harestore',
      'statuseffect',
      'lightattack',
      'heavyattack',
      'mitigation',
      'abilitycost',
      'trait',
      'other',
    ]);

    let previous: { category: string; idx: number } | null = null;
    for (const entry of meta) {
      if (previous && previous.category === entry.category) {
        expect(entry.idx).toBeGreaterThanOrEqual(previous.idx);
      }
      previous = entry;
    }
  });

  it('exposes display suffixes when the UESP data has them', () => {
    const meta = listComputedStatMeta();
    expect(meta.find((m) => m.statId === 'ResurrectTime')?.suffix).toBe(' secs');
    expect(meta.find((m) => m.statId === 'RunSpeed')?.suffix).toBe(' m/s');
  });

  it('returns an empty list before the engine is initialized', () => {
    const g = globalThis as any;
    const original = g.g_EsoComputedStats;
    g.g_EsoComputedStats = undefined;
    try {
      expect(listComputedStatMeta()).toEqual([]);
    } finally {
      g.g_EsoComputedStats = original;
    }
  });
});
