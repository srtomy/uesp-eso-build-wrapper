---
title: Reading the Output
---

# Reading the Output

`calculateBuild()` returns a [`BuildCalculationResult`](/api/interfaces/BuildCalculationResult) envelope — `{ stats, setToggles }`. `stats` is the [`ComputedStats`](/api/interfaces/ComputedStats) object (named stats plus `raw`).

```ts
const { stats, setToggles } = calculateBuild({ character: { /* ... */ } });
```

## Named stats

The most-used stats are typed properties:

| Property | Description |
| --- | --- |
| `Health` / `Magicka` / `Stamina` | Maximum resource pools |
| `HealthRegen` / `MagickaRegen` / `StaminaRegen` | Regeneration |
| `WeaponDamage` / `SpellDamage` | Base damage |
| `WeaponCrit` / `SpellCrit` | Critical chance |
| `SpellCritDamage` / `WeaponCritDamage` | Critical damage bonus |
| `PhysicalResist` / `SpellResist` / `CritResist` | Resistances |
| `PhysicalPenetration` / `SpellPenetration` | Armor penetration |
| `DefensePhysicalMitigation` / `DefenseSpellMitigation` | Effective mitigation vs. enemy attacks |
| `EffectivePower` / `EffectiveSpellPower` / `EffectiveWeaponPower` | Effective power |
| `HealingDone` / `HealingTaken` | Healing modifiers |
| `RunSpeed` / `SprintSpeed` | Movement speed |

Percent-style stats come out in percent units as the engine displays them (e.g. `12.5` = 12.5%).

## All 204 stats: `stats.raw`

`raw` is the complete `g_EsoComputedStats` record from the engine — every stat the UESP build editor shows, including the less common ones (BashDamage, GroupHealing, ...):

```ts
for (const [statId, value] of Object.entries(stats.raw)) {
  console.log(statId, value);
}
```

::: tip
Stat IDs are stable — they are the engine's own `g_EsoComputedStats` keys (UESP version 49+). If you need a stat not in the named list, access it via `stats.raw.<StatId>`.
:::

## Stats catalog: `listComputedStatMeta()`

The engine also carries the metadata for every stat: UESP display label, unit format, category and display order. `listComputedStatMeta()` exposes that catalog so you can render any stat without hardcoding a label or unit table:

```ts
import { listComputedStatMeta } from 'uesp-eso-build-wrapper';

const meta = listComputedStatMeta(); // 204 entries, UESP display order

meta.find((m) => m.statId === 'DamageDone');
// { statId: 'DamageDone', title: 'Damage Done', display: '%', category: 'damagedone', idx: 14, suffix: '' }
```

Each entry is a [`ComputedStatMeta`](/api/interfaces/ComputedStatMeta):

| Field | Meaning |
| --- | --- |
| `statId` | Key into `stats.raw` |
| `title` | UESP display label (e.g. `"Damage Done"`) |
| `display` | Value format — `"%"` / `"%2"` means the raw value is a **fraction** (0.12 = 12%: multiply by 100 for display); `""` is an absolute value; `"round2"`, `"resist"`, `"elementresist"`, `"critresist"` have engine-specific formatting |
| `category` | Engine group (e.g. `"basic"`, `"damagedone"`, `"statuseffect"`) |
| `idx` | Position within the category in the UESP display list (per-category) |
| `suffix` | Display suffix when present (e.g. `" secs"`, `" m/s"`) |

Entries come in the engine's display order: category by category, then ascending `idx` within each category. Requires `initEsoEngineFromData()`.

## Applicable set toggles: `setToggles`

Some set bonuses are conditional in a way the engine cannot infer (e.g. "after interrupting an enemy", "out of combat"). The UESP Build Editor exposes them as manual checkboxes. `calculateBuild()` reports which of them apply to the current build:

```ts
const { setToggles } = calculateBuild(input);

setToggles;
// [
//   { id: "Ansuul's Torment",                setId: "Ansuul's Torment", label: "Ansuul's Torment" },
//   { id: "Ansuul's Torment (Bonus Damage)", setId: "Ansuul's Torment", label: "Ansuul's Torment (Bonus Damage)" },
// ]
```

This is the list of **applicable** toggles (the set is equipped with enough pieces and any rule requirement is met) — not the enabled ones. To enable one, pass its `id` in [`BuildInput.toggledSetBonuses`](/api/interfaces/BuildInput):

```ts
calculateBuild({
  ...input,
  toggledSetBonuses: ["Ansuul's Torment"],
});
```

Empty when the build equips no set with a conditional toggle.

Stacking toggles (e.g. Sergeant's Mail) only contribute when a count is given via [`BuildInput.toggledSetBonusCounts`](/api/interfaces/BuildInput); each `SetToggle` exposes `minTimes`/`maxTimes`/`count`. See [Buffs & Toggle Skills](/guides/buffs-and-toggles).

## Debugging a discrepancy

When a stat doesn't match what you expect, [debugBuild()](/api/functions/debugBuild) returns the full picture: every input value per category (item, set, buff, CP, mundus, food, skill) and **which source contributed each value**:

```ts
import { debugBuild } from 'uesp-eso-build-wrapper';

const info = debugBuild(input);
console.log(info.inputValues.Set);     // what each set bonus contributed
console.log(info.statSources.SpellDamage); // who set SpellDamage, in order
```

It runs the same calculation — use it in tests or local debugging, not in production paths.

### Stat breakdown (`statDetails`)

`debugBuild()` also returns `statDetails`: for every computed stat, the same formula decomposition the UESP "Detalhes" panel shows — the final `value`, `preCapValue` (after rounding, before min/max caps) and the ordered `terms` (one per formula operand, operators omitted):

```ts
const stamina = info.statDetails.Stamina;
// {
//   value: 19104,
//   preCapValue: 19104,
//   terms: [
//     { expression: "220 * Level + 1000", text: "12000", prefix: "", value: 12000 },
//     { expression: "111 * Attribute.Stamina", text: "+7104", prefix: "+", value: 7104 },
//     // ...
//     { expression: "1 + Skill.Stamina + Buff.Stamina", text: "x1", prefix: "x", value: 1 },
//   ],
// }
```

- **Diagnostic and patch-volatile** — `expression` tokens come from the engine's own `stat.compute` and can change between ESO patches; do not build stable features on them.
- **Terms are operands, not a step-by-step fold** — products, rounding after `*` and min/max caps happen inside the engine; summing the terms does not reproduce `value`.
- **Display precision** — non-integer operands are captured from the engine-rendered text (`toFixed(3)`), so `value` carries at most 3 decimals. `text` is the ready-to-display label (`+7104`, `x1`, `-1`); `prefix` and `value` are its structured parse.
- On formula failure `value` is `"ERR"` and `preCapValue` is `null`; a failed dependency can cascade `NaN` into dependent stats (the same `NaN` shown in `computedStats`); when no operand text was captured for a stat, `terms` is `[]`.
- `preCapValue` is the engine value after rounding and before min/max caps; with the currently bundled game data the caps are inert, so it equals `value` today.
- Final display formatting (`%`, suffix, rounding, title) still comes from [`listComputedStatMeta()`](/api/functions/listComputedStatMeta) — same as `stats.raw`.
