# Contributing

## Development setup

```bash
git clone --recurse-submodules https://github.com/srtomy/uesp-eso-build-wrapper.git
cd uesp-eso-build-wrapper
npm ci
npm test
```

If you cloned without `--recurse-submodules`:

```bash
git submodule update --init --recursive
npm ci
```

`npm test` (and `test:coverage` / `test:fixtures`) runs `scripts/check-submodules.mjs` first (`pretest` hook): if `vendor/uesp-esochardata` or `vendor/uesp-esolog` is empty it fails immediately with the command to fix it, instead of silently running the engine without `esoskills.js`. You can also run it directly with `npm run check:submodules`.

## Running tests

```bash
npm test                          # all tests
npx vitest run tests/engine.test.ts        # single file
npx vitest run --reporter=verbose -t "baseline"  # by name pattern
```

Tests run in a **single fork** (`singleFork: true`) because the UESP engine writes to `process` globals and is not concurrency-safe.

## Updating game formulas after an ESO patch

The UESP engine scripts and formula data come from two sources:

**1. Engine scripts** (`vendor/uesp-esochardata/`):

```bash
cd vendor/uesp-esochardata
git fetch origin && git merge origin/master
cd ../..
```

**2. Formula data** (`vendor/uesp-data/uesp-game-data.json`):

The file is an **artifact** committed to the repo: its `_meta` field records which
patch and source it came from. This repo never fetches from UESP — acquisition is
out of the public surface. Refresh the artifact for the new patch and commit it.

After updating either source, run `npm test`. Update golden values in `tests/engine.test.ts` if they changed intentionally (formula patch).

The static input-stats lists live in `src/lib/eso-engine/input-stats.ts` and are ported from `vendor/uesp-esochardata/editBuild.class.php`. After a submodule update, run:

```bash
npm run check:input-stats
```

It compares the three lists (`STATS_UNIQUE_LIST`, `STATS_TYPE_LIST`, `STATS_BASE_LIST`) against the PHP source of truth, ignoring commented-out entries and duplicates, and exits non-zero when they drift.

## Core principle

**Never implement game formulas.** All stat calculations are the exclusive responsibility of the UESP engine (`esoEditBuild.js`). This wrapper's only job is to inject inputs into that engine and read back outputs. If a stat value seems wrong, the fix is always in the data fed to the engine — never in adding math to wrapper code.

## Project structure

```
src/lib/eso-engine/
  loader.ts       — bootstraps UESP scripts into Node's global scope
  env-setup.ts    — minimal DOM mock (jQuery stubs, element registry)
  calculator.ts   — calculateBuild() + catalog functions
  game-data.ts    — loadInitData(): reads the bundled artifact (tests + init default)
  index.ts        — public API exports
  types.ts        — TypeScript types for all inputs and outputs

vendor/
  uesp-esochardata/   — git submodule: UESP engine JS (esoEditBuild.js, esobuilddata.js)
  uesp-esolog/        — git submodule: UESP skill data (esoskills.js)
  uesp-data/
    uesp-game-data.json   — game formulas (see "Updating" above)
```

## Pull requests

- One feature or fix per PR
- All tests must pass (`npm test`)
- Lint and format must pass (`npm run lint && npm run format:check`)
- Add or update tests for any behaviour change
- Title follows Conventional Commits (`feat:`, `fix:`, `chore:`, …) — it feeds the CHANGELOG
- CI runs on every PR and is required to merge into `main` — see `docs/CI-PIPELINE.md` for the full pipeline (jobs, coverage, package validation)
- Changelog hygiene:
  - `feat:`, `fix:`, `perf:` and `feat!`/`BREAKING CHANGE` appear in the changelog; `chore:`, `ci:`, `test:`, `docs:` are omitted unless the commit body contains `[release-note]`
  - To exclude a PR from the changelog, add `[skip changelog]` to the PR body or the `skip changelog` label

### Automated AI review (CodeRabbit)

[CodeRabbit](https://coderabbit.ai) reviews pull requests on GitHub as a **complementary** layer on top of the local `wrapper-code-reviewer` gate — it does not replace it. It covers external contributions (where the local gate cannot run) and provides an independent second read with a different model. Configuration lives in `.coderabbit.yaml`: English reviews, excludes `vendor/`, `dist/`, `docs/research/` and `package-lock.json`, and instructs the reviewer to flag any game math added to `src/` and to treat `vendor/` as read-only.

- On the Open Source plan, repositories with fewer than 10 stars need a manual trigger: comment `@coderabbitai review` (current changes) or `@coderabbitai full review` (all changes).
- Mechanical release PRs (`chore: release vX.Y.Z`, label `prepare-release`) are skipped via `reviews.auto_review.ignore_title_keywords` / `labels` in the config.
- To skip the review on any other PR, add `@coderabbitai ignore` to the PR description.

## Release

Releases are **manual** — you decide when. Two GitHub Actions (both `workflow_dispatch`):

1. **Prepare release:** Actions → `Prepare release` → Run workflow (`version: auto` bumps from Conventional Commits, or `vX.Y.Z` explicit). It runs `scripts/prepare-release.mjs` and opens a PR `release/vX.Y.Z` with `package.json` + `CHANGELOG.md`.
2. **Publish release:** after the release PR is merged to `main`, Actions → `Publish release` → Run workflow (`ref: main`, leave `version` **empty** so it reads `package.json`). It validates that `package.json` matches the release version, that the CHANGELOG entry exists and that the version is not yet on npm, stages the npm package with provenance (`npm stage publish`, authenticated via npm trusted publishing/OIDC), creates the git tag, GitHub Release (from `CHANGELOG.md`), and deploys the docs. The package stays staged (not installable) until you approve it locally with 2FA: `npm stage approve <stage-id>` (the stage id is in the workflow summary; `npm stage reject <stage-id>` discards it).

Notes:

- Dispatch **Publish release** right after merging the release PR — the tag points at the current `main` HEAD, so a PR merged in between would ship unreleased.
- The tag, GitHub Release and docs deploy are created before npm approval; if you reject a stage, remove the tag/GitHub Release manually. See `docs/releasing.md` § Staged publishing for details.
- Pre-releases (`X.Y.Z-rc.1`) must use an `npm_tag` other than `latest` (e.g. `rc`); the workflow blocks `latest` for them and skips the docs deploy.

Local alternative (without Actions): `node scripts/prepare-release.mjs auto --dry-run` to preview, then `node scripts/prepare-release.mjs auto` + `git commit -m "chore: release vX.Y.Z"` + `gh pr create`.

See `docs/CI-PIPELINE.md §8` for the full design and `scripts/prepare-release.mjs` for the filter implementation. Internal release tracking details are not part of the public contributor flow.
