/**
 * Smoke tests for the CP rules structure loaded by the UESP engine.
 *
 * Verifies that ESO_CPEFFECT_MATCHES contains the 84 expected rules and that
 * some key rules have the correct fields (matchRegex, effects).
 * Also confirms that g_EsoCpData starts empty after initialization.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { calculateBuild, initEsoEngineFromData } from '../src/lib/eso-engine';
import { loadInitData } from '../src/lib/eso-engine/game-data';

beforeAll(() => {
  initEsoEngineFromData({ initData: loadInitData() });
});

describe('CP rules — structure loaded by the engine', () => {
  it('ESO_CPEFFECT_MATCHES contains at least 84 rules', () => {
    const matches = (global as any).ESO_CPEFFECT_MATCHES;
    expect(Array.isArray(matches)).toBe(true);
    expect(matches.length).toBeGreaterThanOrEqual(84);
  });

  it('each rule has matchRegex and at least one effect', () => {
    const matches = (global as any).ESO_CPEFFECT_MATCHES;
    for (const rule of matches) {
      expect(rule).toHaveProperty('matchRegex');
      expect(rule.matchRegex).toBeTruthy();
      expect(Array.isArray(rule.effects)).toBe(true);
      expect(rule.effects.length).toBeGreaterThan(0);
    }
  });

  // Rule ids change every patch, so match on the rule's shape instead.
  it('a CP rule grants Magicka in the Item category', () => {
    const matches = (global as any).ESO_CPEFFECT_MATCHES as any[];
    const rule = matches.find((r: any) =>
      r.effects.some((e: any) => e.statId === 'Magicka' && e.category === 'Item'),
    );
    expect(rule).toBeDefined();
    expect(rule.matchRegex).toMatch(/Max Magicka per stage/i);
  });

  it('a CP rule grants CritDamage and CritHealing with display="%"', () => {
    const matches = (global as any).ESO_CPEFFECT_MATCHES as any[];
    const rule = matches.find(
      (r: any) =>
        r.effects.some((e: any) => e.statId === 'CritDamage') &&
        r.effects.some((e: any) => e.statId === 'CritHealing'),
    );
    expect(rule).toBeDefined();
    const crit = rule.effects.find((e: any) => e.statId === 'CritDamage');
    expect(crit.display).toBe('%');
  });

  it('g_EsoBuildRules.cp is loaded', () => {
    const rules = (global as any).g_EsoBuildRules;
    expect(rules).toBeDefined();
    expect(rules.cp).toBeDefined();
    expect(Object.keys(rules.cp).length).toBeGreaterThanOrEqual(84);
  });

  it('g_EsoCpSkills is an object after initEsoEngineFromData()', () => {
    const cpSkills = (global as any).g_EsoCpSkills;
    expect(cpSkills).toBeDefined();
    expect(typeof cpSkills).toBe('object');
  });

  it('g_EsoCpSkillDesc is an object after initEsoEngineFromData()', () => {
    const cpSkillDesc = (global as any).g_EsoCpSkillDesc;
    expect(cpSkillDesc).toBeDefined();
    expect(typeof cpSkillDesc).toBe('object');
  });

  it('g_EsoCpDisciplines / g_EsoCpClusterRoots / g_EsoCpLinks are loaded', () => {
    expect((global as any).g_EsoCpDisciplines).toHaveLength(3);
    expect((global as any).g_EsoCpClusterRoots).toHaveLength(6);
    const links = (global as any).g_EsoCpLinks;
    expect(Object.keys(links)).toHaveLength(108);
    expect(Object.values(links as Record<string, number[]>).reduce((n, v) => n + v.length, 0)).toBe(
      260,
    );
  });

  it('g_EsoCpSkills has node 141744 with name "Arcane Supremacy"', () => {
    const cpSkills = (global as any).g_EsoCpSkills;
    expect(cpSkills?.['141744']).toBeDefined();
    expect(cpSkills['141744'].name).toBe('Arcane Supremacy');
  });

  it('g_EsoCpSkillDesc[141744][50] contains "Current bonus:" (data loaded from JSON)', () => {
    const cpSkillDesc = (global as any).g_EsoCpSkillDesc;
    const desc50: string = cpSkillDesc?.['141744']?.['50'] ?? '';
    expect(desc50).toMatch(/Current bonus:/i);
  });

  it('g_EsoCpData starts empty (populated only during calculateBuild)', () => {
    const cpData = (global as any).g_EsoCpData;
    expect(Object.keys(cpData ?? {})).toHaveLength(0);
  });
});

// ── Regression: node 156008 (Enlivening Overflow) ────────────────────────────
//
// UpdateEsoCp2SpecialDescriptions() (esoEditBuild.js, called from
// UpdateEsoComputedStatsList_Real) calls UpdateEsoCPSkillDesc(156008,
// cpData.points), a browser-only helper defined in esolog's esocp_simple.js.
// That script is not part of the Node bundle, so before loader.ts stubbed it,
// any build with points in node 156008 crashed calculateBuild with
// "ReferenceError: UpdateEsoCPSkillDesc is not defined".
//
// The stub is a no-op on purpose: in the browser, UpdateEsoCPSkillDesc only
// renders the point-scaled tooltip into the DOM and copies it to
// g_EsoCpData[skillId].description; calculator.ts already resolves a
// description from g_EsoCpSkillDesc[156008][points] before injection. The two
// texts are NOT identical, though: esovcpGetTooltipDescription (esocp_simple.js)
// rewrites 156008's "Current bonus" dynamically (floor(0.5% * Magicka) capped
// at 150, and 0 unless points == maxPoints), while the extracted JSON says
// "Current bonus: 60" at every level. That divergence is unreachable today:
// the matching rule is toggle+manual gated (GetEsoBuildCpRuleValues only runs
// for unlocked nodes with a toggled-CP entry) and slottable nodes (skillType 1)
// stay locked by default, so the injected description never reaches rule
// matching. If CP toggle support is ever added, re-check the dynamic
// Current-bonus rewrite.

describe('CP special descriptions — node 156008 (Enlivening Overflow)', () => {
  const CHAR = {
    race: 'High Elf',
    class: 'Sorcerer',
    level: 50,
    attributes: { health: 0, magicka: 64, stamina: 0 },
  } as const;

  it('loader registers the UpdateEsoCPSkillDesc stub', () => {
    expect(typeof (global as any).UpdateEsoCPSkillDesc).toBe('function');
  });

  it('calculateBuild with points in node 156008 does not throw', () => {
    expect(
      () =>
        calculateBuild({
          character: CHAR,
          championPointNodes: { '156008': { points: 10 } },
        }).stats,
    ).not.toThrow();
  });

  it('node 156008 is injected with its real name and a plain-text description', () => {
    calculateBuild({
      character: CHAR,
      championPointNodes: { '156008': { points: 10 } },
    });

    const node = (global as any).g_EsoCpData?.['156008'];
    expect(node).toBeDefined();
    expect(node.name).toBe('Enlivening Overflow');
    // calculator.ts mirrors the browser bootstrap by also keying the node
    // under its name, so the toggle lookups that key by name find the same
    // entry (the alias is part of the injection contract).
    expect((global as any).g_EsoCpData?.['Enlivening Overflow']).toBe(node);
    expect(node.description).toContain('Overhealing yourself or an ally');
    // Descriptions are stripped of ESO color codes and HTML before injection,
    // so the engine's ESO_CPEFFECT_MATCHES regexes match plain text.
    expect(node.description).not.toMatch(/\|c[0-9a-f]{6}|\|r|<[^>]+>/i);
    // skillType 1 (slottable) without an explicit isUnlocked stays locked:
    // the wrapper cannot know whether the node is on the Champion bar.
    expect(node.isUnlocked).toBe(false);
  });
});
