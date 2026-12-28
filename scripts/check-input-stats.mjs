#!/usr/bin/env node
/**
 * Drift check for the static input-stats lists.
 *
 * `src/lib/eso-engine/input-stats.ts` ports three arrays from the vendored UESP
 * `vendor/uesp-esochardata/editBuild.class.php`:
 *   - STATS_UNIQUE_LIST
 *   - STATS_TYPE_LIST
 *   - STATS_BASE_LIST
 *
 * PHP comments out entries over time (e.g. `Item.Prosperous` is no longer an
 * input). This script parses both sides, ignores commented-out PHP lines and
 * duplicate entries, and reports any drift in either direction.
 *
 * Usage: `npm run check:input-stats` (exit code 1 when the lists diverge).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

export const LIST_NAMES = ['STATS_UNIQUE_LIST', 'STATS_TYPE_LIST', 'STATS_BASE_LIST'];

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_PHP_PATH = path.join(ROOT, 'vendor/uesp-esochardata/editBuild.class.php');
export const DEFAULT_TS_PATH = path.join(ROOT, 'src/lib/eso-engine/input-stats.ts');

/** Dedupe a list, keeping the first occurrence. */
function dedupe(items) {
  return [...new Set(items)];
}

/** Extract a PHP array property (`public $NAME = array( ... );`). */
export function parsePhpList(phpSource, name) {
  const start = phpSource.indexOf(`public $${name} = array(`);
  if (start === -1) throw new Error(`PHP list ${name} not found`);
  const end = phpSource.indexOf(');', start);
  if (end === -1) throw new Error(`PHP list ${name} is not terminated`);
  const body = phpSource.slice(start + `public $${name} = array(`.length, end);
  const items = [];
  for (const line of body.split('\n')) {
    // Split on `//` to drop commented-out entries (also handles CRLF).
    const withoutComment = line.split('//')[0];
    for (const match of withoutComment.matchAll(/"([^"]+)"/g)) {
      items.push(match[1]);
    }
  }
  return dedupe(items);
}

/** Extract a TypeScript array declaration (`const NAME = [ ... ];`). */
export function parseTsList(tsSource, name) {
  const start = tsSource.indexOf(`const ${name} = [`);
  if (start === -1) throw new Error(`TypeScript list ${name} not found`);
  const end = tsSource.indexOf('];', start);
  if (end === -1) throw new Error(`TypeScript list ${name} is not terminated`);
  const body = tsSource.slice(start + `const ${name} = [`.length, end);
  const items = [];
  for (const line of body.split('\n')) {
    const withoutComment = line.split('//')[0];
    for (const match of withoutComment.matchAll(/'([^']+)'/g)) {
      items.push(match[1]);
    }
  }
  return dedupe(items);
}

/**
 * Compare all three lists between the PHP source of truth and the TS port.
 * Returns a map of list name → { onlyInPhp, onlyInTs }.
 */
export function compareInputStats(phpSource, tsSource) {
  const drift = {};
  for (const name of LIST_NAMES) {
    const phpList = parsePhpList(phpSource, name);
    const tsList = parseTsList(tsSource, name);
    const phpSet = new Set(phpList);
    const tsSet = new Set(tsList);
    const onlyInPhp = phpList.filter((entry) => !tsSet.has(entry));
    const onlyInTs = tsList.filter((entry) => !phpSet.has(entry));
    if (onlyInPhp.length > 0 || onlyInTs.length > 0) {
      drift[name] = { onlyInPhp, onlyInTs };
    }
  }
  return drift;
}

export function formatDrift(drift) {
  const lines = [];
  for (const [name, { onlyInPhp, onlyInTs }] of Object.entries(drift)) {
    lines.push(`${name}:`);
    if (onlyInPhp.length > 0) lines.push(`  missing in input-stats.ts: ${onlyInPhp.join(', ')}`);
    if (onlyInTs.length > 0) lines.push(`  extra in input-stats.ts:   ${onlyInTs.join(', ')}`);
  }
  return lines.join('\n');
}

function isMain() {
  return process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
}

if (isMain()) {
  const phpPath = process.argv[2] ?? DEFAULT_PHP_PATH;
  const tsPath = process.argv[3] ?? DEFAULT_TS_PATH;
  const drift = compareInputStats(readFileSync(phpPath, 'utf8'), readFileSync(tsPath, 'utf8'));

  if (Object.keys(drift).length === 0) {
    process.stdout.write(`input-stats lists are in sync with ${path.relative(ROOT, phpPath)}\n`);
  } else {
    process.stderr.write(`input-stats drift detected:\n${formatDrift(drift)}\n`);
    process.exitCode = 1;
  }
}
