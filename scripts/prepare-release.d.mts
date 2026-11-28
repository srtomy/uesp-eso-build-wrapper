/**
 * Type declarations for the standalone release script.
 *
 * `scripts/prepare-release.mjs` stays plain JS on purpose: CI runs it with
 * `node` directly (`prepare-release.yml`), without a build step. This file
 * gives `tests/prepare-release.test.ts` the shape of the exported helpers.
 */

export interface ParsedVersion {
  major: number;
  minor: number;
  patch: number;
  prerelease: string | null;
  raw: string;
}

export type Bump = 'major' | 'minor' | 'patch';

/** Minimal Conventional Commit shape consumed by the classifier. */
export interface ReleaseCommit {
  subject: string;
  body?: string;
}

export function parseVersion(v: string): ParsedVersion;

export function bumpVersion(current: ParsedVersion, bump: Bump): string;

export function determineBump(commits: ReleaseCommit[], currentVersion: ParsedVersion): Bump;
