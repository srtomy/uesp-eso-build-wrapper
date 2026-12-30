---
title: Getting Started
---

# Getting Started

## Requirements

- **Node.js >= 26** (see `engines` in package.json)

## Installation

```bash
npm install uesp-eso-build-wrapper
```

## Game data

Game data (`UespInitData`) **ships with the package** — the tarball carries `vendor/uesp-data/uesp-game-data.json`, the same artifact committed to the repository and refreshed after each ESO patch. Its `_meta` field records which patch it was generated from — pin or update deliberately so your numbers always match a known game version.

The wrapper does not ship a data-acquisition pipeline: the artifact is committed to the repo, shipped in the package, and never fetched from UESP at runtime.

## Initialize the engine

Call `initEsoEngineFromData()` **once per process**, before any calculation. With no arguments it loads the bundled game data. Subsequent calls are no-ops.

```ts
import { initEsoEngineFromData } from 'uesp-eso-build-wrapper';

initEsoEngineFromData(); // bundled game data
```

To use a pinned or patched artifact instead, pass `initData` — `loadInitData()` returns the bundled JSON (handy to inspect `_meta` first), or you can provide your own parsed `UespInitData`:

```ts
import { initEsoEngineFromData, loadInitData } from 'uesp-eso-build-wrapper';

initEsoEngineFromData({ initData: loadInitData() });
```

The raw artifact is also exported as the `./vendor/uesp-data/uesp-game-data.json` subpath — `require('uesp-eso-build-wrapper/vendor/uesp-data/uesp-game-data.json')` in CJS, or `import … with { type: 'json' }` in ESM.

## Your first calculation

```ts
import { calculateBuild } from 'uesp-eso-build-wrapper';

const { stats } = calculateBuild({
  character: {
    race: 'High Elf',
    class: 'Sorcerer',
    level: 50,
    attributes: { health: 0, magicka: 64, stamina: 0 },
  },
});

console.log(stats.Health);       // 16000
console.log(stats.Magicka);      // 19104
console.log(stats.MagickaRegen); // 514
console.log(stats.SpellDamage);  // 1000
```

`calculateBuild()` returns `{ stats, setToggles }`; `stats.raw` carries all 204 stats as a plain record. See [Reading the Output](/output).

## Next steps

- [Character](/guides/character) — every character-sheet field
- [Items & Equipment](/guides/items) — gear payloads
- [Champion Points](/guides/champion-points) — CP nodes
- [Buffs & Toggle Skills](/guides/buffs-and-toggles) — named buffs and toggles
- [Skills & Passives](/guides/skills) — skill bars, morphs, passives
