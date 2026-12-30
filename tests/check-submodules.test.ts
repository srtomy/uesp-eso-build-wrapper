/**
 * `scripts/check-submodules.mjs` — pre-test guard that fails with a clear
 * message when the vendored UESP submodules were not initialized.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  REQUIRED_VENDOR_FILES,
  findMissingVendorFiles,
  formatMissingMessage,
} from '../scripts/check-submodules.mjs';

const tempDirs: string[] = [];

function makeRoot(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'submodules-check-'));
  tempDirs.push(dir);
  return dir;
}

function touch(root: string, rel: string, content = '// vendored'): void {
  const full = path.join(root, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('check-submodules', () => {
  it('the repository itself has every vendored file initialized', () => {
    expect(findMissingVendorFiles()).toEqual([]);
  });

  it('flags every required file when the root is empty', () => {
    const root = makeRoot();
    expect(findMissingVendorFiles(root)).toEqual(REQUIRED_VENDOR_FILES);
  });

  it('treats empty files (uninitialized submodule) as missing', () => {
    const root = makeRoot();
    for (const rel of REQUIRED_VENDOR_FILES) touch(root, rel, '');
    expect(findMissingVendorFiles(root)).toEqual(REQUIRED_VENDOR_FILES);
  });

  it('passes when every required file is present and non-empty', () => {
    const root = makeRoot();
    for (const rel of REQUIRED_VENDOR_FILES) touch(root, rel);
    expect(findMissingVendorFiles(root)).toEqual([]);
  });

  it('reports only the files that are missing', () => {
    const root = makeRoot();
    touch(root, REQUIRED_VENDOR_FILES[0]);
    expect(findMissingVendorFiles(root)).toEqual(REQUIRED_VENDOR_FILES.slice(1));
  });

  it('the failure message tells how to initialize the submodules', () => {
    const message = formatMissingMessage(['vendor/uesp-esolog/resources/esoskills.js']);
    expect(message).toContain('vendor/uesp-esolog/resources/esoskills.js');
    expect(message).toContain('git submodule update --init --recursive');
  });
});
