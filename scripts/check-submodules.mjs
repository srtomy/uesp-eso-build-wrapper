#!/usr/bin/env node
/**
 * Submodule / vendored-file presence check.
 *
 * A fresh `git clone` without `--recurse-submodules` leaves the
 * `vendor/uesp-esochardata` and `vendor/uesp-esolog` submodules empty. Without
 * them the loader cannot bootstrap the engine: a missing `esoskills.js` makes
 * passives/actives silently lose their stats (the loader only warns), and a
 * missing `esoEditBuild.js` throws deep inside engine init.
 *
 * This check turns that confusing failure into a clear, actionable message
 * right before the test suite runs (npm `pretest` hook).
 *
 * Usage: `npm test` (via `pretest`) or `npm run check:submodules`.
 */
import { existsSync, statSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Files the engine cannot boot without. Paths relative to the repo root. */
export const REQUIRED_VENDOR_FILES = [
  'vendor/uesp-esochardata/resources/esoEditBuild.js',
  'vendor/uesp-esochardata/resources/esobuilddata.js',
  'vendor/uesp-esolog/resources/esoskills.js',
];

/** Return the required files that are missing or empty. */
export function findMissingVendorFiles(root = ROOT) {
  return REQUIRED_VENDOR_FILES.filter((rel) => {
    const full = path.join(root, rel);
    if (!existsSync(full)) return true;
    try {
      return statSync(full).size === 0;
    } catch {
      return true;
    }
  });
}

/** Human-readable, actionable failure message. */
export function formatMissingMessage(missing) {
  return [
    'Missing vendored UESP files (submodules not initialized?):',
    ...missing.map((rel) => `  - ${rel}`),
    '',
    'Run: git submodule update --init --recursive',
    'See CONTRIBUTING.md ("Development setup") for details.',
  ].join('\n');
}

function isMain() {
  return process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
}

if (isMain()) {
  const missing = findMissingVendorFiles();
  if (missing.length === 0) {
    process.stdout.write('vendor submodules are initialized\n');
  } else {
    process.stderr.write(`${formatMissingMessage(missing)}\n`);
    process.exitCode = 1;
  }
}
