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

A character can replace up to **2 of its 3** class skill lines with lines from other classes — its own choice which ones. Pass the class-line picture in `character.subclasses`, keyed by **semantic slot**: `slotN` is the N-th real class line in alphabetical order, `Class Mastery` excluded (Dragonknight: slot1 = Ardent Flame, slot2 = Draconic Power, slot3 = Earthen Heart).

```ts
import { calculateBuild } from 'uesp-eso-build-wrapper';

const { stats } = calculateBuild({
  character: {
    race: 'Dark Elf',
    class: 'Dragonknight',
    level: 50,
    attributes: { health: 0, magicka: 0, stamina: 64 },
    subclasses: {
      // canonical form: all three slots, bases explicit
      slot1: { fromClass: 'Sorcerer', skillLine: 'Dark Magic' }, // swaps Ardent Flame
      slot2: { fromClass: 'Dragonknight', skillLine: 'Draconic Power' }, // base — original stays
      slot3: { fromClass: 'Dragonknight', skillLine: 'Earthen Heart' }, // base
    },
  },
});
```

What the slots mean:

- A slot entry with `fromClass` = the character's **own** class is a **base**: the original line of that position stays, and `skillLine` must match it. Omitting the slot or passing `null` is the same thing (terse form) — the canonical form above just makes the whole picture explicit.
- A slot entry from **another** class swaps that line: `skillLine` must belong to `fromClass` and can never be `Class Mastery`. At most 2 slots may be swapped (one original line must remain), and the same source class cannot be used twice.
- Skills of a **replaced** line are unlearned in game — passives or bar skills of a replaced line throw a descriptive `Error` before the calculation runs. Skills of the lines that stay and of the incoming lines are unaffected.

Use `listClassSkillLines(className)` to see each class line's slot:

```ts
import { listClassSkillLines } from 'uesp-eso-build-wrapper';

listClassSkillLines('Dragonknight');
// [
//   { skillLine: 'Ardent Flame', subclassSlot: 1 },
//   { skillLine: 'Draconic Power', subclassSlot: 2 },
//   { skillLine: 'Earthen Heart', subclassSlot: 3 },
// ]
```

The slot numbers are a wrapper-side semantic — they do **not** map 1:1 to the UESP saved-build fields. Internally each swapped slot is translated to the UESP field of the replaced line; the alphabetically-last line (UESP index 4, no `SubclassN` field upstream) rides the never-filled Class Mastery field — safe because the engine only compares line names (`IsEsoSkillSubclassed`, cost-only). `debugBuild().subclasses` reads the full three-slot picture back from the engine, so you can verify what was injected.

## Class Mastery (Update 44+)

Class Mastery is a system **parallel** to subclassing: pick at most **2 of the class's 5** Class Mastery passives. The game requires *not using the Subclassing system* — declaring `classMastery` alongside any swapped subclass slot throws.

```ts
import { listClassMasteryPassives } from 'uesp-eso-build-wrapper';

const { stats } = calculateBuild({
  character: {
    race: 'Dark Elf',
    class: 'Dragonknight',
    level: 50,
    attributes: { health: 0, magicka: 0, stamina: 64 },
    classMastery: {
      passives: listClassMasteryPassives('Dragonknight').slice(0, 2).map((p) => p.abilityId),
    },
  },
});
```

- `listClassMasteryPassives(class)` lists the class's 5 options. `listClassPassives` excludes them — they are separate picks, not regular class passives.
- The picks are declared via `classMastery.passives` **only**; a Class Mastery passive id in `passiveSkills` throws a contract error (it would bypass the exclusivity and the 2-of-5 limit).
- The level-50 prerequisite on the class lines is always satisfied in a build editor (CP160) and is not validated.
