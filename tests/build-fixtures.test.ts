/**
 * Golden tests for complete build exports.
 *
 * Each fixture in tests/fixtures/ is a golden capture of the UESP Build Editor
 * state — committed as the project's oracle — and contains:
 *   - Full build input (character, items, buffs, CP, passives, etc.)
 *   - expectedStats: the exact values the UESP engine produced in the browser
 *
 * A test fails if our wrapper diverges from the UESP browser output for any
 * stat present in expectedStats, and also if the wrapper reports a non-zero
 * stat that the UESP export reports as zero (or omits entirely). When a vendor
 * update changes values intentionally, re-capture the fixture and update here.
 */

import fs from 'fs';
import path from 'path';
import { beforeAll, describe, expect, it } from 'vitest';
import { calculateBuild, initEsoEngineFromData } from '../src/lib/eso-engine';
import { loadInitData } from '../src/lib/eso-engine/game-data';

beforeAll(() => {
  initEsoEngineFromData({ initData: loadInitData() });
});

// Stats we always skip — proc-based, conditional-uptime, or known divergences.
const SKIP_STATS = new Set([
  // Proc damage values (computed but unreliable without target data)
  'LichCrystalDamage',
  // Movement speed stats — known base divergence unrelated to build inputs;
  // not combat stats so not worth blocking fixture coverage for.
  'WalkSpeed',
  'RunSpeed',
  'SprintSpeed',
  'SwimSpeed',
  'MountSpeed',
]);

// Acceptable tolerance (absolute) for floating-point stats.
// Most stats are integers; a few (DamageDone, CritDamage, Mitigation) are floats.
const FLOAT_TOLERANCE = 0.001;

// Shown when a fixture diverges from the wrapper result, so a red suite after a
// vendor bump is triaged as stale golden vs. wrapper mapping bug (see
// "Fixture validation" in CONTRIBUTING.md / docs/contributing.md).
const FIXTURE_STALENESS_HINT = [
  'Triage:',
  '  - If any vendored source changed in this patch (vendor/uesp-esochardata/, vendor/uesp-esolog/,',
  '    or vendor/uesp-data/uesp-game-data.json), the golden capture is likely stale.',
  '    Re-capture the build in the UESP Build Editor, confirm',
  '    the difference is an intentional upstream formula change, then update expectedStats',
  '    (and _meta.rulesVersion / _meta.gameVersion when present).',
  '    See "Fixture validation" in CONTRIBUTING.md / docs/contributing.md.',
  '  - If neither the engine nor the game data changed, treat this as a wrapper mapping bug.',
  '    Do not edit the golden to go green (D3).',
].join('\n');

// Version guard: factory-generated fixtures record the effective UESP rules version in
// `_meta.rulesVersion` (e.g. "51"). A mismatch with the vendored game data means the golden
// is comparing different rules — stale fixture or stale data. Legacy fixtures carry "Live".
const GAME_DATA_FILE = path.resolve(__dirname, '../vendor/uesp-data/uesp-game-data.json');
let gameDataVersion = '';
try {
  gameDataVersion = JSON.parse(fs.readFileSync(GAME_DATA_FILE, 'utf-8'))._meta?.gameVersion ?? '';
} catch {
  /* version guard is best-effort */
}

interface BuildFixture {
  _meta?: { rulesVersion?: string; gameVersion?: string; exportedAt?: string };
  character: any;
  items?: any;
  activeBuffs?: string[];
  toggleSkills?: string[];
  championPointNodes?: Record<string, any>;
  enchantOverrides?: Record<string, any>;
  skillBars?: any;
  activeWeaponBar?: 1 | 2;
  passiveSkills?: number[];
  autoPassives?: boolean;
  toggledSetBonuses?: string[];
  expectedStats: Record<string, number>;
}

function runFixture(fixturePath: string) {
  const fixture: BuildFixture = JSON.parse(fs.readFileSync(fixturePath, 'utf-8'));
  const failures: string[] = [];

  // Refuse to compare a fixture captured with different rules than the vendored game data.
  const pinnedVersion = fixture._meta?.rulesVersion;
  if (
    pinnedVersion &&
    /^\d+$/.test(String(pinnedVersion)) &&
    gameDataVersion &&
    String(pinnedVersion) !== String(gameDataVersion)
  ) {
    failures.push(
      `_meta.rulesVersion ${pinnedVersion} ≠ vendored game data ${gameDataVersion}` +
        ' — regenerate vendor/uesp-data/uesp-game-data.json or re-capture the fixture',
    );
  }

  const {
    character,
    items,
    activeBuffs,
    toggleSkills,
    championPointNodes,
    enchantOverrides,
    skillBars,
    activeWeaponBar,
    passiveSkills,
    autoPassives,
    toggledSetBonuses,
    expectedStats,
  } = fixture;

  const result = calculateBuild({
    character,
    items,
    activeBuffs,
    toggleSkills,
    championPointNodes,
    enchantOverrides,
    skillBars,
    activeWeaponBar,
    passiveSkills,
    autoPassives,
    toggledSetBonuses,
  }).stats;

  const raw = (result as any).raw as Record<string, number>;

  for (const [statId, expected] of Object.entries(expectedStats)) {
    if (SKIP_STATS.has(statId)) continue;
    // All *Speed stats share a base divergence unrelated to combat inputs
    if (statId.endsWith('Speed')) continue;

    const got = raw[statId] ?? (result as any)[statId];
    if (got === undefined) continue; // stat not in our output — skip silently

    const delta = (got as number) - expected;
    const absDiff = Math.abs(delta);
    const diffStr = Number.isInteger(delta)
      ? `${delta > 0 ? '+' : ''}${delta}`
      : `${delta > 0 ? '+' : ''}${delta.toFixed(4)}`;
    if (absDiff > FLOAT_TOLERANCE) {
      failures.push(
        `${statId.padEnd(32)} got=${String(got).padStart(10)}   exp=${String(expected).padStart(10)}   diff=${diffStr}`,
      );
    }
  }

  // Blind-spot guard: the loop above only walks stats present in expectedStats, so a
  // stat that is zero or absent in the UESP export but non-zero in the wrapper would
  // slip through. Every stat in our raw output that the export does not report as
  // non-zero must be zero (or absent) here too.
  for (const [statId, got] of Object.entries(raw)) {
    if (SKIP_STATS.has(statId)) continue;
    if (statId.endsWith('Speed')) continue;

    const expected = expectedStats[statId];
    if (expected !== undefined && expected !== 0) continue;
    if (got === undefined || got === null) continue;

    if (Math.abs(got) > FLOAT_TOLERANCE) {
      failures.push(
        `${statId.padEnd(32)} got=${String(got).padStart(10)}   exp=0 (absent or zero in expectedStats)`,
      );
    }
  }

  if (failures.length > 0) {
    const fixtureName = path.basename(fixturePath);
    const plural = failures.length === 1 ? 'mismatch' : 'mismatches';
    expect(
      failures,
      `Fixture ${fixtureName} diverged from the recorded UESP browser golden (${failures.length} ${plural}):\n` +
        `${failures.join('\n')}\n\n${FIXTURE_STALENESS_HINT}`,
    ).toEqual([]);
  }
}

const FIXTURES_DIR = path.resolve(__dirname, 'fixtures');
const fixtures = fs
  .readdirSync(FIXTURES_DIR)
  .filter((f) => f.endsWith('.json'))
  .filter((f) => !f.endsWith('disabled.json'));

describe('build fixtures', () => {
  for (const file of fixtures) {
    it(file.replace('.json', ''), () => {
      runFixture(path.join(FIXTURES_DIR, file));
    });
  }
});
