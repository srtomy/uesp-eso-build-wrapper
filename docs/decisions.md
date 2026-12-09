# Decision registry — uesp-eso-build-wrapper

Settled decisions for the wrapper, in the `reviewd` format (DESIGN.md, "Decision
registry" contract). Changing a `settled` decision requires updating this file in
the same PR — working around the registry is a critical finding.

Initial registry, extracted from the existing documentation; each entry cites its
origin.

---

## D1 — Zero ESO formula reimplementation

- **Decision:** the wrapper contains no ESO math. It runs the vendored UESP
  engine in-process; when a stat is off after a patch, the fix goes into the game
  data fed to the engine, never into wrapper code.
- **Discarded alternatives:** reimplementing the formulas in TypeScript — drifts
  from the reference every patch and loses the "same engine as UESP" property.
- **Origin:** README.md ("No formula reimplementation") + docs/architecture.md
- **Status:** settled
- **Date:** 2026-11-30

## D2 — Game data is a versioned artifact; the repo never queries UESP

- **Decision:** `vendor/uesp-data/uesp-game-data.json` is committed and `_meta`
  records the patch and provenance. Regeneration comes from UESP SQL dumps,
  outside build/runtime; `calculateBuild()` performs no network access.
- **Discarded alternatives:** querying the UESP API/SQL at runtime — breaks
  offline use, build determinism and the synchronous contract.
- **Origin:** docs/architecture.md (Vendor data)
- **Status:** settled
- **Date:** 2026-11-30

## D3 — Golden values locked to the vendored formulas

- **Decision:** tests lock golden values from the vendored engine. An intentional
  upstream change requires updating the expectations in the same PR, with review;
  changing the expected value just to "go green" is tampering with the proof.
- **Discarded alternatives:** loose assertions (`toBeGreaterThan(0)`) — they pass
  even when the formula is wrong.
- **Origin:** docs/architecture.md (post-patch: "run the tests") + AGENTS.md
- **Status:** settled
- **Date:** 2026-11-30

## D4 — The engine runs via `vm.runInThisContext`, with a mocked DOM

- **Decision:** the vendored engine is loaded through `vm.runInThisContext` (not
  `require()`), with `env-setup.ts` providing the minimal DOM/jQuery surface.
  Inputs go into the mocked DOM; items are injected straight into
  `g_EsoBuildItemData`.
- **Discarded alternatives:** importing the engine as a module — it assumes
  `window`, jQuery and a browser DOM.
- **Origin:** AGENTS.md ("How it works") + docs/architecture.md
- **Status:** settled
- **Date:** 2026-11-30

## D5 — `input-stats.ts` is the single source for the `STATS_*` lists

- **Decision:** `STATS_UNIQUE_LIST`, `STATS_BASE_LIST` and `STATS_TYPE_LIST` live
  in `input-stats.ts` and are updated there when the upstream PHP changes between
  patches. `buildInputStats` is internal to the loader and is not re-exported.
- **Discarded alternatives:** keeping copies in the loader — silent divergence
  between what the engine receives and what the package declares.
- **Origin:** AGENTS.md ("How it works", item 5)
- **Status:** settled
- **Date:** 2026-11-30

## D6 — The ×0.5 one-hand weapon factor applies to the enchant, not the power

- **Decision:** `enchantFactor *= 0.5` for `weaponType` 1/2/3/11 applies to the
  weapon enchant. The `weaponPower` of a one-handed weapon counts in full toward
  `WeaponDamage`.
- **Discarded alternatives:** applying the factor to the weapon power —
  underestimates the damage of one-handed builds.
- **Origin:** tests/one-hand-enchant-factor.test.ts
- **Status:** settled
- **Date:** 2026-11-30

## D7 — The npm package is self-sufficient (game data bundled)

- **Decision:** the npm tarball ships `vendor/uesp-data/uesp-game-data.json` and
  exposes it at the `./vendor/uesp-data/uesp-game-data.json` subpath. The public
  entry exports `loadInitData()`, and `initEsoEngineFromData()` with no arguments
  loads the bundled artifact. Passing `initData` stays supported for pinned or
  patched data. D2 is unchanged: the artifact stays committed and versioned with
  its `_meta`; only the distribution changes — regeneration still happens outside
  the public repo (see D8).
- **Discarded alternatives:** requiring consumers to copy the JSON out of the
  repository — `initEsoEngineFromData()` cannot run without the data, so the
  package would ship broken by default; fetching from UESP at runtime — breaks
  the synchronous/offline contract (D2).
- **Accepted cost:** ~11 MB raw / ~0.65 MB gzip per install.
- **Origin:** maintainer-approved self-sufficiency change; locked by
  `tests/api-contract.test.ts`, `tests/init-engine-with.test.ts` and
  `scripts/test-esm-import.mjs`.
- **Status:** settled
- **Date:** 2026-11-30

## D8 — Regeneration of the bundled artifact lives outside the public repo

- **Status:** open
- **Origin:** registry review of the self-sufficient-package change (D7)
- **Context:** D7 ships the committed `uesp-game-data.json` in every install, but
  the refresh procedure still pointed at `npm run db:seed` / `generate-data` /
  `test:db-init`, which were removed with the data-acquisition pipeline in 0.9.0.
  D2 says regeneration comes from UESP SQL dumps "outside build/runtime" without
  naming the executor. Open question: where the canonical pipeline lives and who
  runs it before a patch bump. Until this is settled, `docs/reference.md` states
  that the artifact is refreshed outside the public repo and committed here as an
  artifact.
