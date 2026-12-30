---
title: Skills & Passives
---

# Skills & Passives

## Skill bars

Slotted skills matter even though this library computes stats, not damage rotations: the engine uses the active bar to decide **conditional effects** — skill-line passives (e.g. Destruction Staff passives only apply with a staff skill slotted) and conditional set bonuses.

```ts
const { stats } = calculateBuild({
  character: { /* ... */ },
  skillBars: {
    bar1: [
      { skillId: 28807, morphIndex: 2 }, // Crystal Fragments (second morph)
      { skillId: 24322 },                // Mages' Fury (no morph)
    ],
    bar2: [
      { skillId: 29073, morphIndex: 1 }, // Boundless Storm (first morph)
    ],
  },
  activeWeaponBar: 1, // default — which bar is active
});
```

Each [SkillSlot](/api/interfaces/SkillSlot) takes:

| Field | Description |
| --- | --- |
| `skillId` | Base (unmorphed) skill ID — the engine's lookup key. |
| `morphSkillId` | Optional ability ID of the equipped morph; used to resolve the correct description text. |
| `morphIndex` | `0` base (default), `1` first morph, `2` second morph. |

Up to 6 skills per bar. `activeWeaponBar` also selects which weapon items (`MainHand1/OffHand1` vs `MainHand2/OffHand2`) count for enchants and set bonuses.

## Passives

Passives are unlocked by **ability ID**. The catalog functions give you the IDs — each passive appears once per rank, so pick the rank you want (usually the last):

```ts
import {
  listRacialPassives,      // race passives, e.g. listRacialPassives('High Elf')
  listClassPassives,       // class passives (3 skill lines)
  listPassivesBySkillLine, // any line: 'Heavy Armor', 'Undaunted', 'Destruction Staff', ...
  listAvailableSkillLines, // all valid skill line names
} from 'uesp-eso-build-wrapper';

const passiveIds = [
  ...listRacialPassives('High Elf'),
  ...listClassPassives('Sorcerer'),
  ...listPassivesBySkillLine('Light Armor'),
  ...listPassivesBySkillLine('Undaunted'),
]
  .filter((p) => p.rank === p.maxRank) // the catalog lists every rank — keep the highest
  .map((p) => p.abilityId);

const { stats } = calculateBuild({
  character: { /* ... */ },
  passiveSkills: passiveIds,
});
```

Each passive's effect is applied by the engine by matching its description text — the same mechanism the UESP editor uses.

## Auto racial passives

`autoPassives: true` mirrors the UESP "Auto Purchase Racial Passives" checkbox: it injects the **highest-rank passives for the selected race** automatically.

```ts
const { stats } = calculateBuild({
  character: { race: 'High Elf', /* ... */ },
  autoPassives: true,
});
```

It only covers **racial** passives — class and skill-line passives must be passed explicitly via `passiveSkills`.

## Inherent passives (armor bonuses/penalties)

The UESP Build Editor loads its own `ESO_FREE_PASSIVES` baseline by itself — the inherent
Light/Medium/Heavy Armor Bonuses and Penalties, racial, craft, and a few free actives.
`autoInherentPassives: true` mirrors that: the engine applies them on top of `passiveSkills`.

```ts
const { stats } = calculateBuild({
  character: { /* ... */ },
  items: equippedItems,
  autoInherentPassives: true,
});
```

The armor entries are gated per equipped piece, so with no armor of that weight they contribute
nothing. Use `listInherentPassives()` to enumerate them — for example to mark them as owned in a UI.

## Subclassing (Update 44+)

A character can replace up to **2 of its 3** class skill lines with lines from other classes. Pass the subclassed lines in `character.subclasses`, keyed by the UESP subclass slot (`slot1`–`slot3` — the same `SubclassN`/`SubclassSkillLineN` fields the UESP editor saves):

```ts
import { calculateBuild } from 'uesp-eso-build-wrapper';

const { stats } = calculateBuild({
  character: {
    race: 'Dark Elf',
    class: 'Dragonknight',
    level: 50,
    attributes: { health: 0, magicka: 0, stamina: 64 },
    subclasses: {
      slot1: { fromClass: 'Sorcerer', skillLine: 'Dark Magic' },
      slot3: { fromClass: 'Nightblade', skillLine: 'Shadow' },
    },
  },
});
```

What the slots mean:

- `slotN` is the UESP `skilllineindex`: the position of a class skill line in the class's **alphabetically sorted** line list, including `Class Mastery`. One of slots 1–3 is always occupied by `Class Mastery` (slot 1 for Arcanist/Sorcerer, slot 2 for the other classes) and cannot be subclassed — so each class has two usable slots, and the alphabetically-last line (index 4) has no `SubclassN` field.
- `fromClass` cannot be the character's own class, must not repeat across slots, and `skillLine` must belong to `fromClass` (never `Class Mastery`). Violations throw a descriptive `Error` before the calculation runs.

Use `listClassSkillLines(className)` to see each class line's slot:

```ts
import { listClassSkillLines } from 'uesp-eso-build-wrapper';

listClassSkillLines('Dragonknight');
// [
//   { skillLine: 'Ardent Flame', subclassSlot: 1 },
//   { skillLine: 'Draconic Power', subclassSlot: 3 },
//   { skillLine: 'Earthen Heart', subclassSlot: null }, // no SubclassN field (UESP index 4)
// ]
```

The injected data maps 1:1 to the engine's `g_EsoBuildSubclassData` (and to the UESP saved-build `SubclassN`/`SubclassSkillLineN` fields). `debugBuild()` exposes the injected slots under `subclasses`.
