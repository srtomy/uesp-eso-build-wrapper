/**
 * Type declarations for the input-stats drift-check script.
 *
 * `scripts/check-input-stats.mjs` stays plain JS on purpose: it runs with
 * `node` directly (`npm run check:input-stats`), without a build step. This
 * file gives `tests/check-input-stats.test.ts` the shape of the exported
 * helpers.
 */

export const LIST_NAMES: string[];
export const DEFAULT_PHP_PATH: string;
export const DEFAULT_TS_PATH: string;

export interface ListDrift {
  onlyInPhp: string[];
  onlyInTs: string[];
}

export function parsePhpList(phpSource: string, name: string): string[];

export function parseTsList(tsSource: string, name: string): string[];

export function compareInputStats(phpSource: string, tsSource: string): Record<string, ListDrift>;

export function formatDrift(drift: Record<string, ListDrift>): string;
