/**
 * `scripts/check-input-stats.mjs` — drift check between the vendored UESP
 * `editBuild.class.php` arrays and the TS port in `input-stats.ts`.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PHP_PATH,
  DEFAULT_TS_PATH,
  LIST_NAMES,
  compareInputStats,
  formatDrift,
  parsePhpList,
  parseTsList,
} from '../scripts/check-input-stats.mjs';

const phpFixture = `
	public $STATS_UNIQUE_LIST = array(
			"Alpha",
			//"Commented",
			"Beta",
			"Alpha",
	);

	public $STATS_TYPE_LIST = array(
			"Item",
	);

	public $STATS_BASE_LIST = array(
			"Health",
			"Magicka",
	);
`;

const tsFixture = `
const STATS_UNIQUE_LIST = [
  'Alpha',
  'Beta',
];

const STATS_TYPE_LIST = [
  'Item',
];

const STATS_BASE_LIST = [
  'Health',
  'Magicka',
];
`;

describe('check-input-stats: parsers', () => {
  it('ignores commented-out PHP entries and dedupes', () => {
    expect(parsePhpList(phpFixture, 'STATS_UNIQUE_LIST')).toEqual(['Alpha', 'Beta']);
  });

  it('parses TS entries and dedupes', () => {
    expect(parseTsList(tsFixture, 'STATS_UNIQUE_LIST')).toEqual(['Alpha', 'Beta']);
  });

  it('throws when a list is missing', () => {
    expect(() => parsePhpList(phpFixture, 'STATS_NOPE')).toThrow(/not found/);
    expect(() => parseTsList(tsFixture, 'STATS_NOPE')).toThrow(/not found/);
  });
});

describe('check-input-stats: compare', () => {
  it('reports no drift for identical sources', () => {
    expect(compareInputStats(phpFixture, tsFixture)).toEqual({});
  });

  it('reports drift in both directions', () => {
    const driftingTs = tsFixture
      .replace(
        "const STATS_UNIQUE_LIST = [\n  'Alpha',\n  'Beta',\n];",
        "const STATS_UNIQUE_LIST = [\n  'Alpha',\n  'Gamma',\n];",
      )
      .replace("  'Health',\n  'Magicka',\n];", "  'Health',\n];");

    const drift = compareInputStats(phpFixture, driftingTs);
    expect(drift.STATS_UNIQUE_LIST).toEqual({ onlyInPhp: ['Beta'], onlyInTs: ['Gamma'] });
    expect(drift.STATS_BASE_LIST).toEqual({ onlyInPhp: ['Magicka'], onlyInTs: [] });
    expect(drift.STATS_TYPE_LIST).toBeUndefined();

    const formatted = formatDrift(drift);
    expect(formatted).toContain('missing in input-stats.ts: Beta');
    expect(formatted).toContain('extra in input-stats.ts:   Gamma');
    expect(formatted).toContain('missing in input-stats.ts: Magicka');
  });
});

describe('check-input-stats: repository state', () => {
  it('keeps the TS lists in sync with the vendored editBuild.class.php', () => {
    const phpSource = readFileSync(DEFAULT_PHP_PATH, 'utf8');
    const tsSource = readFileSync(DEFAULT_TS_PATH, 'utf8');

    // Exact lengths of the vendored PHP lists (patch 51) — both parsers must agree.
    const expectedLengths: Record<string, number> = {
      STATS_UNIQUE_LIST: 279,
      STATS_TYPE_LIST: 10,
      STATS_BASE_LIST: 161,
    };
    for (const name of LIST_NAMES) {
      expect(parsePhpList(phpSource, name)).toHaveLength(expectedLengths[name]);
      expect(parseTsList(tsSource, name)).toHaveLength(expectedLengths[name]);
    }

    const drift = compareInputStats(phpSource, tsSource);
    expect(drift, driftText(drift)).toEqual({});
  });
});

function driftText(drift: Record<string, { onlyInPhp: string[]; onlyInTs: string[] }>) {
  return Object.keys(drift).length === 0
    ? 'input-stats lists are in sync'
    : `input-stats drift detected:\n${formatDrift(drift)}`;
}
