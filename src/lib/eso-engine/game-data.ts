/**
 * Loads the game-data artifact (`vendor/uesp-data/uesp-game-data.json`).
 *
 * The artifact is committed to this repository and shipped in the npm tarball;
 * this package never fetches it from UESP. Tests and the default
 * `initEsoEngineFromData()` call use this loader; consumers can still pass their
 * own `initData` (a pinned or patched artifact).
 */

import * as fs from 'fs';
import * as path from 'path';
import type { UespInitData } from './types.js';

const JSON_PATH = path.resolve(
  import.meta.dirname,
  '../../../vendor/uesp-data/uesp-game-data.json',
);

export function loadInitData(jsonPath: string = JSON_PATH): UespInitData {
  let raw: string;
  try {
    raw = fs.readFileSync(jsonPath, 'utf-8');
  } catch (err) {
    throw new Error(
      `[eso-engine] Game data artifact not found: ${jsonPath}\n` +
        `The game data ships at vendor/uesp-data/uesp-game-data.json inside the package ` +
        `— reinstall the package, and on bundlers/serverless include vendor/** ` +
        `(see the Troubleshooting docs).\n` +
        `Cause: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  try {
    return JSON.parse(raw) as UespInitData;
  } catch (err) {
    throw new Error(
      `[eso-engine] Game data artifact is not valid JSON: ${jsonPath}\n` +
        `Reinstall the package to restore vendor/uesp-data/uesp-game-data.json.\n` +
        `Cause: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}
