/**
 * Type declarations for the submodule presence-check script.
 *
 * `scripts/check-submodules.mjs` stays plain JS on purpose: it runs with
 * `node` directly (`npm test` via `pretest`), without a build step. This file
 * gives `tests/check-submodules.test.ts` the shape of the exported helpers.
 */

export const REQUIRED_VENDOR_FILES: string[];

export function findMissingVendorFiles(root?: string): string[];

export function formatMissingMessage(missing: string[]): string;
