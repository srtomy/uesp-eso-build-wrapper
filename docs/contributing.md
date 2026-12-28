---
title: Contributing
---

# Contributing

This guide covers developing the library itself. For consumer docs, start at [Introduction](/).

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
npm test                                   # all tests
npx vitest run tests/engine.test.ts        # single file
npx vitest run --reporter=verbose -t "baseline"  # by name pattern
```

Tests run in a **single fork** (`singleFork: true`): the UESP engine writes to `process` globals and is not concurrency-safe.

## Core principle

**Never implement game formulas.** All stat calculations are the exclusive responsibility of the vendored UESP engine (`esoEditBuild.js`). The wrapper's only job is to inject inputs into that engine and read back outputs. If a stat value seems wrong, the fix is always in the data fed to the engine — never in wrapper math.

## Updating after a new ESO patch

Two sources change with each patch:

**1. Engine scripts** (`vendor/uesp-esochardata/` submodule):

```bash
cd vendor/uesp-esochardata
git fetch origin && git merge origin/master
cd ../..
```

**2. Game data** (`vendor/uesp-data/uesp-game-data.json`):

The file is an **artifact** committed to the repo: its `_meta` field records which
patch and source it came from. This repo never fetches from UESP — acquisition is
out of the public surface. Refresh the artifact for the new patch and commit it.

Then:

1. Commit the updated game data (including the `_meta` patch marker)
2. Run `npm test`
3. Update golden values in `tests/engine.test.ts` if they changed **intentionally** (formula patch)

## Fixture validation

`tests/build-fixtures.test.ts` auto-discovers every `tests/fixtures/*.json` and asserts each `expectedStats` value against the wrapper with no tolerance. Fixtures are golden captures from the UESP editor, committed as the project's oracle — the public package never regenerates them. `npm run test:fixtures` runs just that suite.

To debug a single build, `npm run test:build <path-to-build.json>` prints the wrapper's stats for a build in the fixture shape (`BuildInput` + `expectedStats`).

> Fixtures may pin the UESP rules version they were captured with in `_meta.rulesVersion` (e.g. `"51"`). When it differs from `vendor/uesp-data/uesp-game-data.json`, the suite fails with a staleness message — regenerate the game data or recapture the build.

## Releasing

Branch model, release channels (`canary` / `rc` / `latest`) and the hotfix flow are documented in [Releasing](/releasing).

## Pull requests

- One feature or fix per PR
- All tests, lint and format must pass — CI is required to merge (see `docs/CI-PIPELINE.md`)
- Add or update tests for any behavior change
- Titles follow Conventional Commits (`feat:`, `fix:`, `chore:` …)
