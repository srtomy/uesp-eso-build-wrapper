# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Self-sufficient package**: the npm tarball now ships `vendor/uesp-data/uesp-game-data.json` (~11 MB raw, ~0.65 MB gzip) and exposes it at the `./vendor/uesp-data/uesp-game-data.json` subpath, so consumers no longer copy the file out of the repository.
- **`loadInitData()` is public**: exported from the package entry; it reads the bundled artifact.
- **`initData` is optional in `initEsoEngineFromData()`**: with no arguments it loads the bundled game data; pass `initData` to use a pinned or patched artifact.
- The ESM/CJS package smoke test now proves self-sufficiency: it initializes from the installed tarball with zero arguments and asserts 204 computed stats plus a golden build.

### Changed

- **BREAKING:** `calculateBuild()` now returns a `BuildCalculationResult` envelope `{ stats, setToggles }` — the computed stats live on `result.stats` (with `raw` inside) instead of the top-level return; the `CalculatedBuild` type was replaced by `BuildCalculationResult`.
- **BREAKING:** requires Node.js >= 26 (Lithium LTS); `engines`, CI workflows, test matrix and EN/PT docs moved from Node 24 to Node 26.

## [0.12.0-canary.1] — 2027-01-01

### Changed
- **BREAKING:** subclassing matches the game — semantic slots and the Class Mastery system (#137) (1d89e14)

## [0.11.0] — 2026-12-30

### Added
- **types:** type set bonus tiers 6-12 on UespItemApiData (#124) (1f7668c)

### Changed
- **BREAKING:** return calculateBuild result as { stats, setToggles } envelope (#133) (51f2fcf)
- **BREAKING:** require Node.js 26 LTS across the project (#126) (8d49176)

## [0.10.0] — 2026-12-27

### Added
- bundle the game-data artifact and export loadInitData() (#112) (47352fb)

## [0.9.0] — 2026-11-28

### Changed
- **BREAKING:** remove the in-repo UESP data-acquisition pipeline (#99) (8a8768b)

### Removed
- **Data acquisition left the public repo (BREAKING)**: `npm run fetch-http`, `npm run db:seed`, `npm run generate-data`, `npm run test:db-init`, `scripts/browser-export-build.js` and the `./uesp-data` subpath were removed. `vendor/uesp-data/uesp-game-data.json` is now committed as an **artifact** — the public package never contacts UESP. `loadInitData()` moved to `src/lib/eso-engine/game-data.ts` (internal to the engine; not exported from the package entry). The `_meta` contract (source, patch, payload sizes) is unchanged.
- Bug reports no longer ask for the removed DevTools exporter — a minimal `BuildInput` reproduces an issue just as well.

### Fixed
- **cp:** mirror name-keyed CP entries so Bulwark applies (#94) (7cfcee7)

## [0.8.0] — 2026-11-26

ESO update 51 support, previously validated as the `0.8.0-canary.1` pre-release.

### Added
- **data:** `npm run fetch-http` rebuilds `uesp-game-data.json` from the live UESP endpoints (build editor rules payload + `exportJson.php`), so a patch can be tracked without the MariaDB dumps (#79) (988c1db)
- **engine:** `STATS_UNIQUE_LIST` synced with the update-51 PHP (`Item.Prosperous`, `SkillLineFlatDamage.Placeholder`)

### Changed
- **data:** game data regenerated for ESO update 51 — 1.066 rules, 1.727 effects, 204 computed stats, 4.397 skills
- **vendor:** UESP engine (`esoEditBuild.js`) and `esoskills.js` bumped to update 51

### Known issues
- UESP's update-51 rules still match the update-50 wording of Magelight / Inner Light / Inferno / Exploitation / Tome-Bearer's Inspiration, so those slotted buffs and passives contribute no stats until the rules are fixed upstream (the live editor behaves the same way). Tracked in `docs/ENGINE-QUIRKS.md`.

## [0.7.0] — 2026-10-03

### Added
- **engine:** return applicable set toggles from calculateBuild (#64) (9f04fc9)

### Fixed
- **deps:** bump brace-expansion to 5.0.12 (audit high) (#70) (c16305f)
- **engine:** apply toggle skill stack count (maxTimes) (#61) (bae7412)

## [0.6.0] — 2026-09-20

### Added
- **engine:** apply inherent passives via autoInherentPassives (#56) (e0f8f07)

### Fixed
- **engine:** default target crit damage to 50% (DefenseCritDmg) (#59) (8f79d2b)

## [0.5.0] — 2026-09-17

### Added
- **cp:** own the Champion Points tree and purchaseability gate (#52) (fc95e2f)

### Fixed
- strip nested HTML tags in CP descriptions until stable (#53) (4d62a38)
- **ci:** migrate to sonarqube-scan-action and skip scan without token (#49) (c24a86c)

## [0.4.0] — 2026-09-05

### Added
- Self-contained `db:seed` pipeline: regenerate `uesp-game-data.json` from UESP SQL dumps with zero dependencies, no longer requiring `eso-build-editor`
- Bilingual documentation site (English + pt-BR, VitePress) with consumer guides and TypeDoc API reference, deployed to GitHub Pages
- `test:esm` smoke test: packs the tarball and exercises the package from both ESM `import` and CJS `require(esm)`
- `typecheck`, `publint` and `attw` package-validation scripts, with branch protection on `main`

### Changed
- **ESM-only package** — single `tsc` build emitting real ESM (`"type": "module"`, `module: nodenext`); CJS consumers on supported Node versions keep working via native `require(esm)`
- **Node.js requirement is now >= 24** (Node 20 reached EOL; CI tests 24.x only)
- Codebase translated to English (comments and TSDoc in `src/`, `tests/`, `scripts/`) for international contributors
- Automated changelog generation for releases (B+ manual dispatch: deterministic `prepare-release` + `publish-release` workflows, no AI in CI)
- Dev scripts run through `tsx` instead of unmaintained CJS-only `ts-node`
- CI hardening: `npm ci --ignore-scripts`, lockfile-pinned validation binaries, third-party actions pinned by commit SHA

### Fixed
- `prepare-release` script: new section now lands before the latest version, footer compare link is added, tag ranges predating their release content are truncated, and the user-facing heuristic no longer matches `test:`/`ci:` subjects

## [0.3.0] — 2026-08-29

### Added
- Per-node `isUnlocked` for Champion Points — unlock individual CP stars instead of whole nodes
- `toggledSetBonuses` input: toggle-keyed set bonuses (e.g. Ansuul's Torment)
- `debugBuild()`: diagnostic snapshot of engine state without re-running
- `docs/ENGINE-QUIRKS.md` — catalog of known UESP engine quirks and calculation divergences
- Framework Integration guide and improved vendor-not-found error message
- `SECURITY.md` — security policy and trust-boundary documentation
- GitHub issue templates (bug report, feature request) and PR template
- Golden build fixtures for ESO v50 (5× High Elf Sorcerer, Khajiit Nightblade, Dark Elf Arcanist) with `.disabled.json` skip suffix support
- `tsconfig.build.json` — dedicated emit config; `tsconfig.json` is now the broad editor config (fixes TS6059 for `tests/` files)
- CI matrix now includes Node 20.x alongside 22.x
- `test:coverage` script (uses `@vitest/coverage-v8`, already a devDependency)

### Changed
- ESO patch 50 data (`uesp-game-data.json` regenerated)
- Browser exporter bumped to v1.2.0 (filename prompt, per-node `isUnlocked`, toggled set bonuses)
- Calculator perf: consolidated global state resets and cached stat objects

### Fixed
- Computed stats preserve JSON order — fixes `BashDamage` mapping divergence
- TS6059 error in editors for files under `tests/` and `scripts/` (tsconfig restructure)
- Type error in `scripts/generate-data.ts` (`reduce<number>`)
- `autoPassives` JSDoc incorrectly claimed class passives were injected; it mirrors the UESP "Auto Purchase Racial Passives" checkbox (racial only)

### Removed
- **BREAKING**: `initEsoEngine()` (deprecated since 0.2.0) — use `initEsoEngineFromData({ initData })` instead; `uesp-init-data.json` no longer exists

## [0.2.0] — 2026-06-06

### Added
- `initEsoEngineFromData()` — init from pre-parsed `UespInitData` object (avoids FS reads at runtime)
- `autoPassives` option: auto-inject racial passives at highest rank
- `enchantOverrides`: per-slot custom enchant glyphs
- `skillBars.bar2` + `activeWeaponBar` support
- Full CP node support via `championPointNodes`

### Fixed
- `SneakCost`, `SprintCost`, `RollDodgeCost` overcalculated: removed monkey-patch on
  `RemoveEsoDescriptionFormats` that collapsed `\n\n → " "` before `ComputeEsoInputSkillValue`
  could process it (broke Medium Armor passive regexes)

### Changed
- `initEsoEngine()` (path-based) deprecated in favour of `initEsoEngineFromData()`

## [0.1.0] — 2026-05-01

### Added
- Initial release
- `calculateBuild()` wrapping the UESP engine via `vm.runInThisContext`
- `listAvailableBuffs()`, `listRacialPassives()`, `listClassPassives()`,
  `listPassivesBySkillLine()`, `listAvailableSkillLines()`, `listAvailableToggleSkills()`
- `browser-export-build.js` DevTools exporter
- Golden build-fixture test suite (`build-fixtures.test.ts`)
- Zero runtime dependencies

[0.12.0-canary.1]: https://github.com/srtomy/uesp-eso-build-wrapper/compare/v0.11.0...v0.12.0-canary.1
[0.11.0]: https://github.com/srtomy/uesp-eso-build-wrapper/compare/v0.10.0...v0.11.0
[0.10.0]: https://github.com/srtomy/uesp-eso-build-wrapper/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/srtomy/uesp-eso-build-wrapper/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/srtomy/uesp-eso-build-wrapper/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/srtomy/uesp-eso-build-wrapper/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/srtomy/uesp-eso-build-wrapper/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/srtomy/uesp-eso-build-wrapper/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/srtomy/uesp-eso-build-wrapper/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/srtomy/uesp-eso-build-wrapper/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/srtomy/uesp-eso-build-wrapper/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/srtomy/uesp-eso-build-wrapper/releases/tag/v0.1.0
