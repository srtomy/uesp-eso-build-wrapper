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
