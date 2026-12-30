---
title: Introduction
---

# uesp-eso-build-wrapper

A Node.js/TypeScript wrapper around the [UESP ESO Build Editor](https://github.com/uesp/uesp-esochardata) math engine.

Calculate Elder Scrolls Online **Computed Character Statistics** — Health, Magicka, Stamina, mitigation, crit chance, regeneration and [200+ more](/output) — using UESP's own formulas. **No formula reimplementation.**

## Why this library?

The [UESP Build Editor](https://esobuilds.uesp.net) has the most accurate ESO stat calculation available: it is powered by the same `esoEditBuild.js` engine that UESP maintains and keeps up to date with every patch. But that engine is browser-only JavaScript, written against `window` globals, jQuery and the DOM.

This library loads that **vendored, unmodified engine** into Node.js and acts as a bridge:

- **You inject inputs** — character sheet, items (item payloads), Champion Points, buffs, skills.
- **UESP's engine computes** every stat with its own formulas.
- **You read back outputs** — one typed object with all computed stats.

The wrapper never implements a single game formula. When a stat looks wrong after a patch, the fix is always in the game *data* fed to the engine — never in wrapper math. That is what makes it stay correct across ESO patches.

## Key properties

- **Runs locally, no network for calculations** — `calculateBuild()` is synchronous and performs no HTTP requests; the vendored engine runs in-process. See [Architecture](/architecture).
- **100% UESP formulas** — same engine powering [esobuilds.uesp.net](https://esobuilds.uesp.net), zero ESO math in the wrapper
- **204 computed stats** — every Computed Character Statistic from the build editor
- **Item payloads plug in directly** — objects in the `UespItemApiData` shape go straight into `BuildInput.items`
- **Zero runtime dependencies** — pure Node.js
- **Full TypeScript types** — typed inputs and outputs, TSDoc-documented [API Reference](/api/)
- **Singleton loader** — engine loads once per process, subsequent builds are cheap
- **Catalog functions** — discover valid buffs, passives and toggle skills at runtime

## When to use it

Good fit:

- Build planners / stat calculators for ESO (web or Node backends)
- Tools that need to know "what will my stats be with this gear, CP and buffs?"
- Validating your own ESO math against UESP's golden reference

Not a fit:

- Game client modifications — this is a calculator, not an addon
- Damage logs or combat parsing — see [UESP Logs](https://esolog.uesp.net) instead

## How it works, in one paragraph

On `initEsoEngineFromData()`, the wrapper loads the vendored UESP scripts into Node's global scope, seeds them with the game data (bundled by default, or the `initData` you pass: formulas, buffs, CP rules, skills), and stubs the minimal DOM surface the engine expects. On each `calculateBuild()`, it writes your inputs into the engine's state, runs the engine's own `UpdateEsoComputedStatsList_Real()`, and returns a typed `BuildCalculationResult` envelope: `{ stats, setToggles }` (`stats` is `ComputedStats`).

## Next steps

- [Architecture](/architecture) — local engine, network policy, data flow
- [Getting Started](/getting-started) — install, init, first calculation
- [Guides](/guides/character) — every input in depth: items, CP, buffs, skills
- [Reading the Output](/output) — what comes back and how to use it
- [API Reference](/api/) — generated from the source TSDoc
