# UESP Engine Quirks & Calculation Divergences

Known bugs, quirks, and non-obvious behaviors of the UESP engine as seen through this
wrapper. Start here before debugging a wrong stat.

---

## 1. Deferred-loop ordering: BashDamage and Status damage

**Status:** known divergence vs. UESP browser (fixtures affected: sorcerer-3, 4, 6 need re-export)

**Root cause:** `UpdateEsoComputedStatsList_Real` (`esoEditBuild.js:4393`) runs a loop
`j=0..10` that:
1. Merges all stats: `inputValues[name] = g_EsoComputedStats[name].value`
2. Processes each deferred stat **in insertion order** of `g_EsoComputedStats`
3. Updates `inputValues[statId]` inline (`esoEditBuild.js:4649`) as each stat is computed

Consequence: if stat A comes before stat B in `g_EsoComputedStats` and both are deferred
at the same level, A uses B's value from the **previous round's merge**, while B uses A's
**already-updated** value.

**Key indices in `g_EsoComputedStats`:**

| Stat | Index | DB id |
|---|---|---|
| `BashDamage` | 51 | 6781 |
| `DirectDamageDone` (DDD) | 71 | 6801 |
| `StatusFlameSpellDamage` | 95+ | — |
| `HAOverload` | 177 | — |

`DirectDamageDone` has `depends=[""]` in the DB — an artifact of `NULL` stored as a
JSON array with an empty string. The engine treats this as deferred level 0.

**Effects:**
- `BashDamage` (idx 51) < DDD (idx 71): runs before DDD → uses DDD=0 from merge → result is lower than expected on first page load
- Status stats (idx 95+) > DDD (idx 71): run after DDD is already updated inline → use DDD=0.06 → correct
- On the **second engine call** (after any user interaction in the browser): merge sees DDD=0.06 from `g_EsoComputedStats[DDD].value` → BashDamage now uses 0.06 → different result

**Fix attempted and reverted:** treating `depends=[""]` as non-deferred fixed sorcerer-6
but broke sorcerer-1 (whose fixture was captured on first load). The correct fix is to
re-export sorcerer-3/4/6 fixtures from a fresh UESP page load.

**File references:**
- `vendor/uesp-esochardata/resources/esoEditBuild.js:4393` — deferred loop
- `vendor/uesp-esochardata/resources/esoEditBuild.js:4649` — inline inputValues update
- `src/lib/eso-engine/loader.ts` — `g_EsoComputedStats` insertion-order preservation

---

## 1b. Update 51 rule lag: slotted-buff actives and two passives

**Status:** known divergence vs the game — the wrapper matches the **live UESP editor** (same rules, same data). Affects `tests/fixtures/v50-high-elf-sorcerer-*` and `v50-dark-elf-arcanist`.

**Symptom:** after the update-51 data refresh, slotted-buff actives grant nothing and two passives lose their buff.

**Root cause:** update 51 reworded the tooltips; UESP's `active` / `passive` rules still match the update-50 wording, so `matchRegex` finds nothing and the effect is silently dropped.

| Skill (abilityId) | Update 50 tooltip | Update 51 tooltip | Rule still expecting U50 |
| --- | --- | --- | --- |
| Magelight / Inner Light (42418 / 42430) | "While slotted **you** gain Major Savagery and Prophecy, increasing your … **Critical rating** by X" | "While slotted gain …, increasing **Critical Chance** by X%" | 40527 / 40528 / 42682 / 42683: `/While slotted you gain Major Savagery( and Prophecy)?/i` |
| Inferno (28967) | "While slotted on either bar, **you** gain Major Prophecy and Savagery …" | "While slotted on either bar, gain Major Savagery, increasing Critical Chance by 12%" | same rules → no match |
| Exploitation (45181) | "… you grant **Minor Prophecy** …" | "… grants … **Offensive Penetration** …" | 42773: `/When you cast a Dark Magic ability you grant Minor Prophecy/i` |
| Tome-Bearer's Inspiration / Inspired Scholarship (186452 / 185842) | "gain **Major Brutality and Major Sorcery**" | "gain **Major Brutality**" | 43462: `/While slotted on either ability bar, gain Major Brutality and Major Sorcery/i` |

**Measured impact** (wrapper vs the update-50 fixture values): −0.12 SpellCrit **and** WeaponCrit on the five High Elf Sorcerer fixtures; −20% Weapon/Spell Damage on the Dark Elf Arcanist fixture; Argonian Dragonknight and Khajiit Nightblade unaffected (they do not slot those skills).

**Why it is not "fixed" here:** these are UESP data (rules), not wrapper formulas. Editing them would diverge from the live editor and violates the "never implement game formulas" rule. The fix belongs upstream (UESP): update the regexes above to the update-51 wording and, for 43462, keep a separate rule for Major Sorcery if the effect still exists on the tooltip.

**Detection when UESP catches up:** `tests/engine.test.ts` asserts the current behaviour with a `KNOWN UESP GAP` comment (Inferno grants no crit). That test fails as soon as the rules are fixed, which is the signal to re-export the fixtures and delete the note.

---

## 2. `RemoveEsoDescriptionFormats` monkey-patch: SneakCost / SprintCost / RollDodgeCost

**Status:** fixed (removed in commit `22b0a0f`, June 2026)

`loader.ts` previously monkey-patched `RemoveEsoDescriptionFormats` to replace `\n → " "`
(single space). This broke Medium Armor passives that use `[\r\n ]{2,}` regex to detect
line endings.

**Why it broke:** `ComputeEsoInputSkillValue` already does `replaceAll("\n", " ")`
internally, so `\n\n → "  "` (two spaces). The regex `[\r\n ]{2,}` matched that. The
patch collapsed `\n\n → " "` (one space) before that internal pass, making `{2,}` fail.

**Stats affected:**

| Stat | Before fix | After fix |
|---|---|---|
| `SneakCost` | 114 (+14) | 100 ✓ |
| `SprintCost` | 408 (+10) | 398 ✓ |
| `RollDodgeCost` | 3716 (+606) | 3110 ✓ |

**Rule of thumb:** if a movement-cost stat diverges, check for any preprocessing of
`\n` before `ComputeEsoInputSkillValue` runs.

---

## 3. LA/HA damage: item contribution lower than UESP (under investigation)

**Status:** under investigation as of 2026-06-18; not yet fixed

**Symptom:** LA/HA damage is consistently lower than UESP by a fixed delta regardless
of passives. Example with Dark Elf Arcanist, CP160, Dual Dagger + 2H:

| Stat | UESP | Wrapper | Diff |
|---|---|---|---|
| `LAOneHand` | 1848 | 809 | −1039 |
| `LADualWield` | 1848 | 809 | −1039 |
| `LAFlameStaff` | 1663 | 728 | −935 |
| `HADualWield` | 2083 | 911 | −1172 |

The delta is fixed (independent of passives), pointing to an item/base path issue.

**Suspected cause:** `SkillBonusWeaponDmg.Physical` or `Skill2.LAWeaponDamage` not
being populated correctly — possibly a set bonus (Spectral Cloak, Nerien'eth) that
affects LA is failing its rule regex.

**Next step:** compare `g_EsoComputedStats['LAPhysicalWeaponDamage']` at runtime against
the UESP browser value for the same build.

---

## 4. Regen excess from passives (under investigation)

**Status:** under investigation as of 2026-06-18; not yet fixed

**Symptom:** with passives enabled, wrapper applies too much regen:

| | Without passives | With passives |
|---|---|---|
| `MagickaRegen` | wrapper −24 vs UESP | wrapper **+108** vs UESP |
| `StaminaRegen` | wrapper −270 vs UESP | wrapper **+203** vs UESP |

Build: Dark Elf Arcanist, CP160.

**Suspected cause:** Arcanist (IDs ~45500–45574) or Dark Elf racial (IDs ~45165–45200)
passive descriptions in `skillsData` still match a regen regex from a previous patch.
In v50 those passives may have changed effect.

**Next step:** pull the passive ability IDs from the build export, look up their
`description` in `uesp-game-data.json`, and compare against what the UESP website
shows for those abilities in v50.

---

## 5. Set bonus quantization `/86` never runs (accepted limitation)

**Status:** known limitation, documented 2026-09-22 (D2)

The UESP engine snaps set-bonus averages to steps of `delta = maxNumber / 86`
(`esoEditBuild.js:7106-7114`). This quantization **never executes in the wrapper**, because
`g_EsoBuildSetMaxData` / `g_EsoInitialSetMaxData` are declared empty (`loader.ts:141,169`) and
never populated — the AJAX that fills them is stubbed out (`env-setup.ts:173` mocks `$.ajax` as a
no-op), so `GetEsoSetMaxData` (`esoEditBuild.js:5766`) never runs. With
`maxParsedNumbers == null`, `:7106` does `continue` and the average stays at
`floor(sum / pieceCount)`.

**This is not cosmetic.** The averaged number is injected into the description text and becomes a
real input:

```
ComputeEsoBuildSetDataAverages   :7104  averageNumbers[i][j] = floor(sum/counts)   (quantization skipped :7106)
UpdateEsoBuildSetDesc            :7042  numbers embedded into averageDesc[i]
GetEsoInputSetValues             :1085  reads setData.averageDesc[i]
  → GetEsoInputSetDescValues     regex → matchResults[regexVar]
ApplyEsoBuildRuleEffects         :14615 newStatValue = parseFloat(matchResults[regexVar])
                                :14717 inputValues['Set'][statId] = ...
```

**When it matters:** only when the numbers **vary** between pieces of the same set
(`numbersVary`, `:7083`) — i.e. pieces mixed across **level or quality**. A homogeneous build
(all CP160/gold) takes the `:7116` branch that uses the first piece's value directly; the
quantization is skipped on the real UESP site too, so results match exactly.

**Magnitude:** at most `delta = maxNumber/86` ≈ **1.2% of the bonus value**. Example —
"(5 items) Adds 6572 Health" with 3× CP160 + 2× CP140:

| | Value |
|---|---|
| Wrapper (`floor(31116/5)`) | **6223** |
| UESP site (quantized, delta=76.4) | **6190** |
| Diff | 33 Health (0.5%) |

**Stats affected:** whatever stat the set bonus grants, in `inputValues['Set'][statId]` — the
universe of `Set.*` keys in `uesp-game-data.json` (74 entries). In practice the level/quality-scaled
ones: `Health`/`Magicka`/`Stamina`, `WeaponDamage`/`SpellDamage`, `WeaponCrit`/`SpellCrit`,
`PhysicalPenetration`/`SpellPenetration`, `PhysicalResist`/`SpellResist`, `*Regen`. Flat `%`
bonuses (`DamageDone`, `CritDamage`, ...) don't scale with level/quality, never vary, and are
never affected. Dependent derived stats shift by the same amount.

**Decision:** accepted as-is. Reproducing it would mean populating `g_EsoInitialSetMaxData` from
CP160/gold item descriptions — not worth it for a ≤1.2% delta in a rare mixed-level scenario, and
the UESP author himself marks `86` as *"Best estimate so far"* (a heuristic, not a game constant).

**File references:**
- `vendor/uesp-esochardata/resources/esoEditBuild.js:7104-7114` — average + skipped quantization
- `vendor/uesp-esochardata/resources/esoEditBuild.js:14615,14717` — number → `inputValues`
- `src/lib/eso-engine/env-setup.ts:173` — `$.ajax` no-op
- `src/lib/eso-engine/loader.ts:141,169` — empty `*SetMaxData` declarations

---

## 6. Stat breakdown (`statDetails`): operands, not a fold

`debugBuild().statDetails` exposes the engine's own per-stat formula breakdown (the
UESP "Detalhes" panel) without re-evaluating any formula in the wrapper. Each
`g_EsoComputedStats[statId].compute` is an RPN token array: operands plus the
operators `*`, `+`, `-`. `UpdateEsoComputedStat` (`esoEditBuild.js:4556-4677`)
evaluates it with `eval` and writes each **operand** to `.esotbStatComputeValue`
as `prefix + value` (`:4641-4644`). The wrapper records those writes through the
DOM mock (`env-setup.ts`, `startStatTermCapture`) and pairs them with the operand
tokens in `compute` order, omitting the operators.

Things that trip readers up:

- **Prefixes follow the next token, not the value's sign.**
  `UpdateEsoComputedStat` picks the prefix from `compute[i+1]` (`:4631-4634`):
  `+` before `+` only when the value is non-negative, `-` before `-` (even if the
  value is negative → text `--5`), `x` before `*`. A negative operand followed by
  `+` renders as `"-5"` with `prefix: ""` and `value: -5` — not `-` + `5`.
- **Terms are operands, not a step-by-step fold.** Products, rounding after `*`
  (`:4587-4596`) and min/max caps (`:4666-4667`) happen inside the engine while
  folding the RPN stack. Summing the terms does not reproduce `value`;
  `preCapValue` is the engine's value after rounding and before caps.
- **Min/max caps are inert with the bundled artifact.** The engine clamps with
  `stat.min` / `stat.max` (`:4666-4667`), but `vendor/uesp-data/uesp-game-data.json`
  stores `minimumValue` / `maximumValue` and `loader.ts:60` injects the artifact
  as-is — so `stat.min`/`stat.max` are `undefined` for every real stat and
  `preCapValue` currently always equals `value`. `tests/stat-details.test.ts`'s
  `__CappedTermTest` exercises the engine cap branch only by setting `min`/`max`
  on a synthetic stat. This is a pre-existing data-shape gap (`wrapper/game-data`);
  if the artifact/loader ever populates `min`/`max`, caps start firing and golden
  values may shift (D3 — update with justification).
- **3-decimal display precision on terms.** Non-integer operands are rendered with
  `toFixed(3)` (`:4636-4639`) before the DOM write; a term's `value` is parsed from
  that text, so the underlying double is not exposed for terms. The stat-level
  `value`/`preCapValue` are the engine's own full-precision numbers, not parsed
  from text. Re-evaluating `compute` in the wrapper to recover term precision
  would violate D1.
- **`ERR` leaves `preCapValue` stale and can cascade `NaN`.** On formula failure
  the engine sets `stat.value = "ERR"` and returns before assigning `preCapValue`
  (`:4649-4661`). `g_EsoComputedStats` is a singleton across calls (D4), and the
  reset block zeroes both fields (`calculator.ts:188-200`), so the global holds
  `0`/leftover data — never `null`. `statDetails` normalizes `value === "ERR"` to
  `preCapValue: null`; `computedStats`/`raw` omit `"ERR"` stats, `statDetails`
  reports them explicitly. The same error string is fed back into dependent stats'
  `eval` (`inputValues[statId] = error` at `:4655`), so a dependent formula can
  evaluate to `NaN` (e.g. `PhysicalResist` → `"ERR"` makes `HealthRegen`'s
  `PhysicalResist + SpellResist` operand `NaN`); those keep the same `NaN` in
  `value`/`preCapValue` and in `computedStats`/`raw`. Any non-numeric engine
  leftover other than `"ERR"` normalizes to `"ERR"`.
- **Hook dependency degrades softly.** Capture relies on `UpdateEsoComputedStat`
  finding `#esoidStat_<statId> .esotbStatComputeValue` and writing `.text(...)`.
  If a future engine stops writing those elements, `terms` becomes `[]` (no
  throw); a partial capture keeps the operands with `text: ""`, `value: null`.
  Every stat (deferred or not) is evaluated once per pass; the `statId`-keyed map
  keeps the captured text regardless of evaluation order. State is reset per
  `debugBuild()` call and restored in `finally`.

**Decision:** `statDetails` lives on `debugBuild()` only (`BuildDebugInfo`), not
on `calculateBuild()`. `compute` tokens are upstream, patch-volatile formula
internals — an unstable diagnostic contract; the normal path stays untouched.

**File references:**
- `vendor/uesp-esochardata/resources/esoEditBuild.js:4556-4677` — `UpdateEsoComputedStat`
- `vendor/uesp-esochardata/resources/esoEditBuild.js:4631-4639` — prefix + `toFixed(3)`
- `vendor/uesp-esochardata/resources/esoEditBuild.js:4641-4644` — `.esotbStatComputeValue` writes
- `vendor/uesp-esochardata/resources/esoEditBuild.js:4649-4667` — `ERR` path, `preCapValue`, caps
- `vendor/uesp-esochardata/resources/esoEditBuild.js:4412` — `inputValues[name]` merge feeding `ERR` to dependents
- `src/lib/eso-engine/env-setup.ts` — `.esotbStatComputeValue` capture mock
- `src/lib/eso-engine/debug.ts` — `StatDetail` / `StatTermDetail` / `statDetails`
- `src/lib/eso-engine/loader.ts:60` — artifact injected as-is (`minimumValue` not `min`)

---

## 7. Subclassing: the index-4 line has no field — the dead Class Mastery field

**Upstream behavior (verified live, 2026-12-31 — see
`docs/research/uesp/skills/subclassing.md`).** The UESP editor numbers a
class's skill lines by alphabetical position **including `Class Mastery`**
(PHP `strcmp` sort in `viewSkills.class.php`), giving 4 positions — but the
client only reads/writes `Subclass1..3` (`esoEditBuild.js:14899-15069`,
`:10225-10230`; no `Subclass4` exists anywhere upstream). `Class Mastery`
consumes one of the three positions (index 1 for Arcanist/Sorcerer, 2 for
the other classes), and the alphabetically-last line falls at index 4: its
subclass button opens the popup and repaints the DOM, but nothing persists
— not in `g_EsoBuildSubclassData`, not in the save. The game allows
replacing **any 2 of the 3** class lines, so the editor can only
represent a subset of legal builds (it also forces the alphabetically-last
line to stay).

**What the wrapper does.** The public contract speaks the game's language —
semantic slots 1–3 over the three real lines (`Class Mastery` excluded).
Internally each swapped slot is translated to the UESP field of the
replaced line; when the replaced line sits at UESP index 4, its name rides
the field of the `Class Mastery` position — the "dead field" the UESP
editor never writes. This is safe: the engine never branches on slot
numbers, and `IsEsoSkillSubclassed` (`esoskills.js:4973-4987`) compares the
skill's `skillLine` **name** against `SubclassSkillLine1..3` only, for the
2-point cost (`skillFactor=2`, `esoskills.js:5031/:5123`) — no stat reads
`Subclass*`.

**Consequences:**
- All three real lines are subclassable in the wrapper; stats are identical
  to the UESP editor for the two lines it can represent, and correct for
  the third (the engine only needs the line name).
- A build that swaps the index-4 line stores out-of-contract data from
  UESP's perspective (the dead field). Exporting it to the UESP save
  format and loading it in the UESP editor would not round-trip that line;
  the wrapper's own calculation is unaffected. Skills of a line carried in
  the dead field cost 2 skill points in the UESP point counter — matching
  the game's subclass cost, irrelevant to the stats output.
- If UESP ever adds `Subclass4` (no signal upstream as of 2026-12-31:
  code search and issues both empty), only this internal translation needs
  revisiting — the public contract does not change.

**File references:**
- `vendor/uesp-esolog/viewSkills.class.php:843-902` — `$index++` per line (incl. `Class Mastery`), subclass button, `charStats["Subclass".$index]`
- `vendor/uesp-esochardata/resources/esoEditBuild.js:14899-15069` — click/reset/reload handlers, only `index == 1/2/3`
- `vendor/uesp-esochardata/resources/esoEditBuild.js:1025-1030,10225-10230` — copy to `inputValues`, save `Stats.Subclass1..3`
- `vendor/uesp-esolog/resources/esoskills.js:4973-4987,5031,5123` — name-only comparison, 2-point cost
- `src/lib/eso-engine/calculator.ts` — semantic translation + dead-field routing
- `tests/subclass.test.ts` — per-class slot→field table (locked, verified against the vendored data)

---

## Debugging workflow

```ts
import { debugBuild } from 'uesp-eso-build-wrapper';

const snap = debugBuild(input);
// snap.inputValues       — all inputValues at time of call
// snap.cpNodes           — CP node state
// snap.statSources       — per-stat breakdown
// snap.statDetails       — per-stat formula terms (operands as the engine renders them)
```

See `src/lib/eso-engine/debug.ts` for the full snapshot shape.
