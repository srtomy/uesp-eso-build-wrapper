/**
 * `scripts/prepare-release.mjs` — SemVer bump calculation.
 *
 * The auto bump is driven by Conventional Commits: `feat!` (or a
 * `BREAKING CHANGE:` footer) → major, `feat` → minor, `fix`/`perf` → patch.
 *
 * While the package is still 0.x the public API is explicitly unstable, so a
 * breaking change follows the SemVer pre-1.0 convention and bumps the minor
 * component (0.8.0 → 0.9.0) instead of jumping straight to 1.0.0. At 1.x and
 * above, breaking changes bump the major as usual.
 *
 * The script is plain `.mjs` because CI runs it with `node` before/without
 * bundling (`prepare-release.yml`).
 */
import { describe, expect, it } from 'vitest';
import { bumpVersion, determineBump, parseVersion } from '../scripts/prepare-release.mjs';

const commit = (subject: string, body = '') => ({ subject, body });

describe('prepare-release: determineBump', () => {
  it('bumps the minor for a breaking change while on 0.x (pre-1.0 convention)', () => {
    const current = parseVersion('0.8.0');
    const bump = determineBump([commit('feat!: remove the data-acquisition pipeline')], current);
    expect(bump).toBe('minor');
    expect(bumpVersion(current, bump)).toBe('0.9.0');
  });

  it('bumps the major for a breaking change at 1.x and above', () => {
    const current = parseVersion('1.2.3');
    const bump = determineBump([commit('feat(core)!: drop the legacy entry')], current);
    expect(bump).toBe('major');
    expect(bumpVersion(current, bump)).toBe('2.0.0');
  });

  it('treats a BREAKING CHANGE footer as breaking on 0.x too', () => {
    const bump = determineBump(
      [
        commit(
          'fix: make cp entries name-keyed',
          'BREAKING CHANGE: CP entries are now keyed by name',
        ),
      ],
      parseVersion('0.8.0'),
    );
    expect(bump).toBe('minor');
  });

  it('keeps feat → minor and fix/perf → patch on 0.x', () => {
    expect(determineBump([commit('feat: add a catalog helper')], parseVersion('0.8.0'))).toBe(
      'minor',
    );
    expect(determineBump([commit('fix: correct the cp mirror')], parseVersion('0.8.0'))).toBe(
      'patch',
    );
    expect(determineBump([commit('perf: speed up the loader')], parseVersion('0.8.0'))).toBe(
      'patch',
    );
  });

  it('ignores filtered chore/test commits', () => {
    const bump = determineBump(
      [commit('chore: bump the actions group'), commit('test: pin the fixture rules version')],
      parseVersion('0.8.0'),
    );
    expect(bump).toBe('patch');
  });

  it('lets a downgraded breaking change win over a fix on 0.x', () => {
    const bump = determineBump(
      [commit('fix: a fix'), commit('feat!: a break')],
      parseVersion('0.8.0'),
    );
    expect(bump).toBe('minor');
  });

  it('does not leak the 0.x downgrade into 1.x non-breaking bumps', () => {
    expect(determineBump([commit('feat: add a catalog helper')], parseVersion('1.2.3'))).toBe(
      'minor',
    );
    expect(determineBump([commit('fix: correct the cp mirror')], parseVersion('1.2.3'))).toBe(
      'patch',
    );
  });

  it('defaults to patch when there is nothing releasable', () => {
    expect(determineBump([], parseVersion('0.8.0'))).toBe('patch');
  });

  it('preserves the prerelease channel for explicit versions', () => {
    expect(parseVersion('0.8.0-rc.1').raw).toBe('0.8.0-rc.1');
  });
});
