# uesp-eso-build-wrapper

[![CI](https://github.com/srtomy/uesp-eso-build-wrapper/actions/workflows/ci.yml/badge.svg)](https://github.com/srtomy/uesp-eso-build-wrapper/actions/workflows/ci.yml)
[![codecov](https://codecov.io/gh/srtomy/uesp-eso-build-wrapper/graph/badge.svg)](https://codecov.io/gh/srtomy/uesp-eso-build-wrapper)
[![npm](https://img.shields.io/npm/v/uesp-eso-build-wrapper.svg)](https://www.npmjs.com/package/uesp-eso-build-wrapper)
[![Docs](https://img.shields.io/badge/docs-online-2564eb)](https://srtomy.github.io/uesp-eso-build-wrapper/)
[![Bundlephobia](https://img.shields.io/bundlephobia/minzip/uesp-eso-build-wrapper)](https://bundlephobia.com/package/uesp-eso-build-wrapper)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node >=26](https://img.shields.io/badge/node-%3E%3D26-brightgreen)](https://nodejs.org/en/download/)

> **Leia em [Português (BR)](README.pt-BR.md).**

A Node.js/TypeScript wrapper around the [UESP ESO Build Editor](https://github.com/uesp/uesp-esochardata) math engine.

Calculate Elder Scrolls Online **Computed Character Statistics** — Health, Magicka, Stamina, mitigation, crit chance, regeneration, and 200+ more — using UESP's own formulas. No formula reimplementation.

## What is this?

This is **not an HTTP client for UESP**. It runs the vendored UESP build calculation engine **locally, inside your Node.js process**, and exposes the results through a typed API:

```text
Application
    ↓
uesp-eso-build-wrapper (TypeScript API)
    ↓
Node.js compatibility layer (browser-like globals + minimal DOM)
    ↓
UESP esoEditBuild.js (executed in-process via vm.runInThisContext)
    ↓
UESP calculation functions → ComputedStats
```

You inject the inputs, UESP's own code computes every stat, you read back one typed object.

## Why this library?

- **Reference accuracy** — same `esoEditBuild.js` engine that powers [esobuilds.uesp.net](https://esobuilds.uesp.net), kept up to date by UESP every patch.
- **No formula reimplementation** — the wrapper contains zero ESO math. When a stat looks wrong after a patch, the fix is always in the game *data* fed to the engine, never in wrapper code. That is what keeps it correct across patches.
- **Local and synchronous** — `calculateBuild()` performs no network requests. The engine runs in-process; the game data ships with the package and items are supplied by your application.
- **Accepts item payloads directly** — gear objects in the `UespItemApiData` shape plug straight into `BuildInput.items`.
- **TypeScript-native** — typed inputs/outputs, TSDoc-documented [API Reference](https://srtomy.github.io/uesp-eso-build-wrapper/api/), plus runtime catalog functions (`listAvailableBuffs`, `listRacialPassives`, …) to discover valid names.

## Key properties

- Runs the vendored UESP calculation engine locally (`vendor/uesp-esochardata`)
- **No network required for build calculations** — see [Does it require an internet connection?](https://srtomy.github.io/uesp-eso-build-wrapper/architecture#does-it-require-an-internet-connection)
- Does not reimplement ESO stat formulas
- Synchronous API; engine initializes once per process (singleton, subsequent calls are no-ops)
- Zero runtime dependencies — pure Node.js
- 204 computed stats per build

## Installation

```bash
npm install uesp-eso-build-wrapper
```

## Quick Start

Game data ships with the package — no extra files to copy.

```ts
import { initEsoEngineFromData, calculateBuild } from 'uesp-eso-build-wrapper';

initEsoEngineFromData(); // once per process — uses the bundled game data

const { stats, setToggles } = calculateBuild({
  character: {
    race: 'High Elf',
    class: 'Sorcerer',
    level: 50,
    attributes: { health: 0, magicka: 64, stamina: 0 },
  },
});

console.log(stats.Health);       // 16000
console.log(stats.Magicka);      // 19104
console.log(stats.SpellDamage);  // 1000
console.log(setToggles);         // [] — set toggles that apply to this build
```

To pin or patch the data, pass your own artifact instead — `loadInitData()` returns the bundled JSON (handy to inspect its `_meta` first), or provide a parsed `UespInitData` from anywhere:

```ts
import { initEsoEngineFromData, loadInitData } from 'uesp-eso-build-wrapper';

initEsoEngineFromData({ initData: loadInitData() });
```

## A complete build

The Quick Start leaves `items` empty. Here is a light-armor magicka Sorcerer — a 5-piece set, a monster helmet, an inferno staff, food, buffs and racial/class passives:

```ts
import {
  calculateBuild,
  initEsoEngineFromData,
  listClassMasteryPassives,
  listClassPassives,
  listRacialPassives,
  type UespItemApiData,
} from 'uesp-eso-build-wrapper';

initEsoEngineFromData(); // once per process — bundled game data

// Order's Wrath (5 pieces): the set bonus fields drive the 2–5 piece bonuses
const ordersWrath = {
  setId: '640',
  setName: "Order's Wrath",
  setBonusCount: '5',
  setMaxEquipCount: '5',
  setBonusCount1: '2',
  setBonusDesc1: '(2 items) Adds 657 Critical Chance',
  setBonusCount2: '3',
  setBonusDesc2: '(3 items) Adds 129 Weapon and Spell Damage',
  setBonusCount3: '4',
  setBonusDesc3: '(4 items) Adds 657 Critical Chance',
  setBonusCount4: '5',
  setBonusDesc4: '(5 items) Adds 943 Critical Chance',
  setBonusCount5: '5',
  setBonusDesc5: '(5 items) Increases your Critical Damage and Critical Healing by 8%.',
};

// One light-armor Order's Wrath piece — only the fields the engine reads are required
const owPiece = (
  equipType: string,
  armorRating: string,
  enchantDesc: string,
): UespItemApiData => ({
  itemId: '0', // the variant id comes from your item source
  type: '2', // armor
  armorType: '1', // light
  equipType, // 4=Shoulders, 3=Chest, 13=Hands, 9=Legs, 8=Waist
  armorRating,
  trait: '18', // Divines
  traitDesc: 'Increases Mundus Stone effects by 9.1%.',
  enchantDesc,
  ...ordersWrath,
});

const { stats, setToggles } = calculateBuild({
  character: {
    race: 'High Elf',
    class: 'Sorcerer',
    level: 50,
    attributes: { health: 0, magicka: 64, stamina: 0 },
    mundusStone: 'The Thief',
    championPoints: 160,
    // Class Mastery: pick 2 of the class's 5 (requires no subclassing)
    classMastery: {
      passives: listClassMasteryPassives('Sorcerer').slice(0, 2).map((p) => p.abilityId),
    },
  },
  items: {
    Head: {
      itemId: '95045',
      name: 'Slimecraw Mask',
      type: '2', // armor
      armorType: '1', // light
      equipType: '1',
      armorRating: '1221',
      trait: '18', // Divines
      traitDesc: 'Increases Mundus Stone effects by 9.1%.',
      enchantDesc: 'Adds 868 Maximum Magicka.',
      setId: '270',
      setName: 'Slimecraw',
      setBonusCount1: '1',
      setBonusDesc1: '(1 item) Adds 657 Critical Chance',
    },
    Shoulders: owPiece('4', '1221', 'Adds 351 Maximum Magicka.'),
    Chest: owPiece('3', '1396', 'Adds 868 Maximum Magicka.'),
    Hands: owPiece('13', '698', 'Adds 351 Maximum Magicka.'),
    Legs: owPiece('9', '1221', 'Adds 868 Maximum Magicka.'),
    Waist: owPiece('8', '523', 'Adds 351 Maximum Magicka.'),
    MainHand1: {
      itemId: '0', // the variant id comes from your item source
      name: 'Inferno Staff',
      type: '1', // weapon
      weaponType: '12', // inferno staff
      equipType: '6',
      weaponPower: '1335',
      trait: '3', // Precise
      traitDesc: 'Increases Weapon and Spell Critical by 7.2%.',
    },
    Food: {
      itemId: '23274',
      type: '4', // food
      abilityDesc:
        'Increase Max Health by 3094 and Max Magicka by 2856 for 2 hours. Magicka Recovery by 315.',
    },
  },
  activeBuffs: ['Major Prophecy', 'Major Sorcery'],
  passiveSkills: [
    ...listRacialPassives('High Elf'),
    ...listClassPassives('Sorcerer'),
  ]
    .filter((p) => p.rank === p.maxRank) // the catalog lists every rank — keep the highest
    .map((p) => p.abilityId),
});

console.log(stats.Health);          // 19094  (16000 base + 3094 food)
console.log(stats.Magicka);         // 27617
console.log(stats.SpellDamage);     // 3266
console.log(stats.SpellCrit);       // 0.519  (fraction — ×100 = 51.9%)
console.log(stats.SpellCritDamage); // 0.58   (fraction — 58%; Order's Wrath 5pc adds 8%)
console.log(setToggles);            // []
```

Item payloads are `UespItemApiData` — the same shape the UESP Build Editor uses. Only the fields the engine reads matter: the numeric text fields (`traitDesc`, `enchantDesc`, `setBonusDesc*`, and the Food `abilityDesc`) are parsed and drive the result; cosmetic fields (`name`, `icon`, item text) are ignored. See [Items & Equipment](https://srtomy.github.io/uesp-eso-build-wrapper/guides/items) for slots, `enchantOverrides` and potions.

For Champion Point nodes, skill bars, toggle skills and set toggles, see the [Guides](https://srtomy.github.io/uesp-eso-build-wrapper/guides/character).

## How it works

1. `initEsoEngineFromData()` prepares browser-like globals, seeds the engine with the game data (bundled by default, or the `initData` you pass), and executes the vendored UESP scripts via `vm.runInThisContext` — once per process.
2. `calculateBuild(input)` writes your build into the engine state, runs the engine's own `UpdateEsoComputedStatsList_Real()`, and returns a typed `BuildCalculationResult` envelope: `{ stats, setToggles }` (`stats` is `ComputedStats`, with named keys plus `raw`).

Details: [Architecture](https://srtomy.github.io/uesp-eso-build-wrapper/architecture) · [Getting Started](https://srtomy.github.io/uesp-eso-build-wrapper/getting-started) · [Reading the Output](https://srtomy.github.io/uesp-eso-build-wrapper/output).

## Documentation

Full documentation is available in **English** and **Português (BR)** at
[**srtomy.github.io/uesp-eso-build-wrapper**](https://srtomy.github.io/uesp-eso-build-wrapper/):

| Section | Description |
| --- | --- |
| [Introduction](https://srtomy.github.io/uesp-eso-build-wrapper/) | What it is, why it exists, key properties |
| [Architecture](https://srtomy.github.io/uesp-eso-build-wrapper/architecture) | Local engine, network policy, data flow |
| [Getting Started](https://srtomy.github.io/uesp-eso-build-wrapper/getting-started) | Install, game data, first calculation |
| [Guides](https://srtomy.github.io/uesp-eso-build-wrapper/guides/character) | Character, items, Champion Points, buffs, skills |
| [Reading the Output](https://srtomy.github.io/uesp-eso-build-wrapper/output) | All 204 computed stats, `debugBuild()` |
| [API Reference](https://srtomy.github.io/uesp-eso-build-wrapper/api/) | Generated from source TSDoc |
| [Troubleshooting](https://srtomy.github.io/uesp-eso-build-wrapper/troubleshooting) | Common integration issues (Next.js/serverless, wrong stats...) |
| [Contributing](https://srtomy.github.io/uesp-eso-build-wrapper/contributing) | Dev setup, tests, updating after an ESO patch |

## Limitations

- Behavior follows the vendored UESP engine version — updating ESO patch support means updating the vendored scripts + game data and running the tests.
- The engine was written for browsers around global state; the wrapper adapts it to Node.js (singleton init, synchronous calls). No concurrency guarantees beyond what the engine itself provides — see [Troubleshooting](https://srtomy.github.io/uesp-eso-build-wrapper/troubleshooting).
- Requires Node.js >= 26. Bundlers/serverless need explicit `vendor/**` inclusion (documented in Troubleshooting).

## License

MIT © srtomy

This package bundles files from [uesp/uesp-esochardata](https://github.com/uesp/uesp-esochardata) (MIT).  
See [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES) for details.

Elder Scrolls Online is a trademark of ZeniMax Media Inc. This project is not affiliated with or endorsed by ZeniMax Media Inc.
