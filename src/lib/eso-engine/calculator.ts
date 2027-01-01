/**
 * ESO build calculation engine.
 *
 * Implements the core architecture idea:
 *
 *   1. Inject character data into the mock DOM elements
 *      (jQuery will read via $("#esotbRace").val(), etc.)
 *
 *   2. Inject item data DIRECTLY into g_EsoBuildItemData[slot]
 *      — no need to mock jQuery for each item field.
 *      Fields follow the UespItemApiData payload shape (all strings).
 *
 *   3. Call UpdateEsoComputedStatsList_Real(null, true)
 *      — the `noUpdate=true` parameter makes the engine compute everything but skip
 *      the DOM updates (DisplayEsoAllComputedStats, UpdateReadOnlyStats, etc.)
 *
 *   4. Read the results from g_EsoComputedStats[statId].value
 */

import { resetDomValues, setDomAttr, setDomTextContent, setDomValue } from './env-setup.js';
import { engineGlobals } from './engine-globals.js';
import { collectSetToggles } from './set-toggles.js';
import type { EngineCpEntry, EnginePassiveRecord, EngineStatEntry } from './engine-globals.js';
import type {
  BuffInfo,
  BuildInput,
  BuildCalculationResult,
  ChampionPointNode,
  ClassSkillLineInfo,
  ComputedStatMeta,
  ComputedStats,
  EquipSlot,
  PassiveSkillInfo,
  SkillSlot,
  SubclassSlot,
  ToggleSkillInfo,
  ToggleSkillInput,
  UespItemApiData,
} from './types.js';

// Stat object cache — populated once after initEsoEngineFromData.
// Avoids Object.keys/values on every calculateBuild; ~200 objects.
let _statObjects: EngineStatEntry[] | null = null;

export function cacheStatObjects(): void {
  const stats = engineGlobals().g_EsoComputedStats;
  if (stats && typeof stats === 'object') {
    _statObjects = Object.values(stats);
  }
  // Fresh engine state (init/re-init) → drop the per-class subclassing cache.
  _classSubclassCache.clear();
}

const ALL_SLOTS: EquipSlot[] = [
  'Head',
  'Shoulders',
  'Chest',
  'Hands',
  'Legs',
  'Waist',
  'Feet',
  'Neck',
  'Ring1',
  'Ring2',
  'MainHand1',
  'OffHand1',
  'MainHand2',
  'OffHand2',
  'Poison1',
  'Poison2',
  'Food',
  'Potion',
];

/**
 * Normalizes an item's data ensuring all optional fields
 * exist with safe defaults. Without this, the engine throws a TypeError when trying
 * to call .includes() on undefined set bonus fields (setBonusDesc5..12).
 */
function normalizeItemData(item: UespItemApiData): UespItemApiData {
  const defaults: Record<string, string> = {};
  for (let i = 1; i <= 12; i++) {
    defaults[`setBonusCount${i}`] = item[`setBonusCount${i}`] ?? '-1';
    defaults[`setBonusDesc${i}`] = item[`setBonusDesc${i}`] ?? '';
  }
  return { ...defaults, ...item };
}

/**
 * Strips HTML tags and ESO color codes (|cHHHHHH...|r) from a CP node
 * description so the engine's regex matching works on plain text.
 *
 * The tag pattern is applied repeatedly until stable to rule out the
 * incomplete multi-character sanitization class (a single pass could leave
 * a tag re-exposed from inside another match). Each pass only removes
 * characters, so the loop always terminates.
 */
function stripDescriptionFormats(desc: string): string {
  let plainDesc = desc;
  let previousDesc: string;
  do {
    previousDesc = plainDesc;
    plainDesc = plainDesc.replace(/<[^>]+>/g, '');
  } while (plainDesc !== previousDesc);
  return plainDesc.replace(/\|c[0-9a-fA-F]{6}|\|r/g, '');
}

/**
 * Normalizes a toggle stack count the way the UESP UI does
 * (`OnEsoBuildToggleSkillNumber`, esoEditBuild.js:8104): non-negative integer,
 * clamped to the toggle's `maxTimes` when it has one.
 */
function normalizeToggleCount(count: number, maxTimes: unknown): number {
  const value = Math.max(0, Math.trunc(count));
  const max = typeof maxTimes === 'number' ? maxTimes : Number(maxTimes);
  if (Number.isFinite(max) && max > 0) return Math.min(value, max);
  return value;
}

/**
 * Clamps a stacking toggle's count to the rule's range, mirroring the UESP
 * editor's number input (`OnEsoBuildToggleSetNumber`): negatives become 0, and
 * the value is capped at `maxTimes` / raised to `minTimes` when those are set.
 * Input validation only — the engine still decides how the count scales the
 * effect.
 */
function clampSetToggleCount(
  count: number,
  minTimes: number | null | undefined,
  maxTimes: number | null | undefined,
): number {
  let value = count < 0 ? 0 : count;
  if (maxTimes != null && value > maxTimes) value = maxTimes;
  if (minTimes != null && value < minTimes) value = minTimes;
  return value;
}

/**
 * Calculates the Computed Character Statistics for the given build.
 *
 * Each call starts from a clean engine state (previous items, buffs, CP nodes
 * and skill bars are reset), so builds never bleed into each other.
 *
 * @param input - The build to calculate: character sheet, items, champion
 *   point nodes, buffs, toggle skills, skill bars and passives.
 * @returns A `{ stats, setToggles }` result: `stats` holds the named keys
 *   (Health, Magicka, SpellDamage, ...) plus `raw` with the full 204-stat
 *   `g_EsoComputedStats` record; `setToggles` carries the set toggles that
 *   apply to this build.
 * @throws If the engine has not been initialized with
 *   `initEsoEngineFromData()` first.
 *
 * @example
 * ```ts
 * import { calculateBuild } from 'uesp-eso-build-wrapper';
 *
 * const { stats, setToggles } = calculateBuild({
 *   character: { race: 'High Elf', class: 'Sorcerer', level: 50,
 *                attributes: { health: 0, magicka: 64, stamina: 0 } },
 *   items: {
 *     Chest: chestItem,  // UespItemApiData payload
 *   },
 * });
 * console.log(stats.Magicka, stats.SpellDamage);
 * console.log(setToggles); // [{ id, setId, label }, ...]
 * ```
 */
export function calculateBuild(input: BuildInput): BuildCalculationResult {
  const {
    character,
    items,
    championPointNodes,
    activeBuffs,
    toggleSkills,
    skillBars,
    activeWeaponBar,
    enchantOverrides,
    toggledSetBonuses,
    toggledSetBonusCounts,
  } = input;

  // Effective passives (pure read over engine globals): the explicit
  // passiveSkills list plus the free/inherent passives when enabled.
  // Collected once — the validation below needs it and the injection step
  // reuses it (no double work).
  const declaredPassiveIds = collectPassiveIds(input);
  // Validate subclass/Class Mastery input before touching any engine state
  // (throws on invalid) and resolve the swapped slots for the injection
  // step below.
  const subclassValidation = validateSubclasses(input, declaredPassiveIds);

  // ─── GLOBAL STATE RESET ───────────────────────────────────────────────────
  // All resets in one place — makes leaks between calls easier to spot.

  // g_EsoComputedStats: zero value/preCapValue before computing.
  // In the browser they all start at 0 on every load; in the wrapper the object persists
  // across calls and stats from a previous build contaminate the next one. The deferred loop
  // (esoEditBuild.js:4397) copies g_EsoComputedStats[name].value back into
  // inputValues[name] at each step j, so a leftover value corrupts early-computed
  // stats (e.g. BashDamage). _statObjects is populated once at init,
  // avoiding Object.keys on every call.
  if (_statObjects) {
    for (const stat of _statObjects) {
      stat.value = 0;
      stat.preCapValue = 0;
    }
  }

  const g = engineGlobals();

  const itemData = g.g_EsoBuildItemData;
  const enchantData = g.g_EsoBuildEnchantData;
  const buffData = g.g_EsoBuildBuffData;
  const toggleSkillData = g.g_EsoBuildToggledSkillData;

  const emptyBar = () =>
    Array.from({ length: 6 }, (_, i) => ({
      skillId: 0,
      origSkillId: 0,
      morphIndex: 0,
      slotIndex: i,
    }));

  // Items and enchantments
  for (const slot of ALL_SLOTS) {
    itemData[slot] = {};
    if (enchantData) enchantData[slot] = {};
  }

  // Champion Points
  g.g_EsoCpData = {};

  // Buffs: zero activation flags and counters (avoids stack bleed like Arcanist Crux)
  if (buffData && typeof buffData === 'object') {
    for (const key of Object.keys(buffData)) {
      const b = buffData[key];
      if (b && typeof b === 'object') {
        b.enabled = false;
        b.skillEnabled = false;
        b.buffEnabled = false;
        b.combatEnabled = false;
        if (b.maxTimes != null && b.count == null) b.count = 0;
      }
    }
  }

  // Toggle skills: zero enabled, valid and count (all stayed set from previous calls)
  if (toggleSkillData && typeof toggleSkillData === 'object') {
    for (const key of Object.keys(toggleSkillData)) {
      const s = toggleSkillData[key];
      if (s && typeof s === 'object') {
        s.enabled = false;
        s.combatEnabled = false;
        s.valid = false;
        s.count = 0;
      }
    }
  }

  // Skill bars and passives/actives
  g.g_EsoSkillBarData = [emptyBar(), emptyBar()];
  g.g_EsoSkillPassiveData = {};
  g.g_EsoSkillActiveData = {};

  // Subclass data (Update 44+): reset all six engine fields, then fill the
  // swapped slots via the semantic→UESP field translation. Base slots (null,
  // omitted or an explicit own-class base entry) leave the field empty —
  // exactly how the UESP editor represents an original (non-subclassed) line.
  // The engine copies the fields to inputValues in GetEsoInputStatsValues and
  // IsEsoSkillSubclassed() compares the skillLine NAMES only (esoskills.js),
  // so a swapped line whose UESP position is 4 (the alphabetically-last line,
  // which has no SubclassN field upstream) rides the Class Mastery field —
  // the "dead field" the UESP editor never fills.
  const subclassData = (g.g_EsoBuildSubclassData ??= {});
  for (const n of [1, 2, 3] as const) {
    subclassData[`Subclass${n}`] = '';
    subclassData[`SubclassSkillLine${n}`] = '';
  }
  if (subclassValidation) {
    const { data, swapped } = subclassValidation;
    for (const { n, entry } of swapped) {
      const ownLine = data.realLines[n - 1];
      const fullIndex = data.fullLines.indexOf(ownLine) + 1;
      const field = fullIndex <= 3 ? fullIndex : data.classMasteryIndex;
      subclassData[`Subclass${field}`] = entry.fromClass;
      subclassData[`SubclassSkillLine${field}`] = entry.skillLine;
    }
  }

  // ─── DATA INJECTION ───────────────────────────────────────────────────────

  // -------------------------------------------------------------------------
  // STEP 1: Inject character stats into the mock DOM elements.
  // The engine reads these values via jQuery: $("#esotbRace").val(), etc.
  // -------------------------------------------------------------------------
  resetDomValues();

  setDomValue('esotbRace', character.race);
  setDomValue('esotbClass', character.class);
  setDomValue('esotbLevel', String(Math.min(character.level, 50)));
  setDomValue('esotbAttrHea', String(character.attributes.health ?? 0));
  setDomValue('esotbAttrMag', String(character.attributes.magicka ?? 0));
  setDomValue('esotbAttrSta', String(character.attributes.stamina ?? 0));

  // Mundus Stone
  if (character.mundusStone) {
    setDomValue('esotbMundus', character.mundusStone);
  }
  // Second Mundus Stone (requires the Twice-Born Star set or it is enabled directly).
  // IsTwiceBornStarEnabled() reads the _esoWrapperTwiceBornOverride flag (patch in loader.ts)
  // when the set is not equipped but mundusStone2 is provided explicitly.
  g._esoWrapperTwiceBornOverride = !!character.mundusStone2;
  if (character.mundusStone2) {
    setDomValue('esotbMundus2', character.mundusStone2);
  }

  // PvP Cyrodiil (Battle Spirit)
  if (character.cyrodiil) {
    setDomValue('esotbCyrodiil', 'true'); // prop("checked") returns true when the value is "true"
  }

  // Vampire / Werewolf
  if (character.vampireStage != null)
    setDomValue('esotbVampireStage', String(character.vampireStage));
  if (character.werewolfStage != null)
    setDomValue('esotbWerewolfStage', String(character.werewolfStage));

  // Champion Points (default 0 — ensures SpellCrit and WeaponCrit stay numeric)
  setDomValue('esotbCPTotalPoints', String(character.championPoints ?? 0));

  // Rules version (default: Live)
  setDomValue('esotbRulesVersion', character.rulesVersion ?? 'Live');

  // Required fields with safe defaults
  setDomValue('esotbMountSpeedBonus', '0');
  setDomValue('esotbBaseWalkSpeed', '3.0');
  setDomValue('esotbBuildDescription', '');
  setDomValue('esotbUsePtsRules', 'false');
  setDomValue('esotbEnableRaceAutoPurchase', 'false');

  // Target configuration — required for AttackSpellMitigation and EffectivePower.
  // Target.EffectiveLevel = 0 causes a division by zero in the formula; 50 is the max level default.
  setDomValue('esotbTargetResistance', '18200'); // UESP default: CP160 enemy base resistance
  setDomValue('esotbTargetEffectiveLevel', '66'); // UESP default: 66 = CP160 (endgame content)
  setDomValue('esotbTargetCritResistFlat', '0');
  setDomValue('esotbTargetPenetrationFlat', '0');
  setDomValue('esotbTargetPenetrationFactor', '0');
  setDomValue('esotbTargetDefenseBonus', '0');
  setDomValue('esotbTargetAttackBonus', '0');
  // UESP default target crit damage: 50% (base). Feeds DefenseCritDmg; with 0 the stat went
  // negative (-0.1848) instead of the UESP's 0.3152 (exact -0.5 delta).
  setDomValue('esotbTargetCritDamage', '50');
  setDomValue('esotbTargetCritChance', '0');
  setDomValue('esotbTargetPercentHealth', '100');

  // -------------------------------------------------------------------------
  // STEP 2: Inject item data DIRECTLY into g_EsoBuildItemData[slot].
  //
  // This is the core idea: instead of mocking jQuery for each item field,
  // we populate the global variable the engine reads natively.
  // Data comes exactly in the UESP public API format — no adaptation.
  // -------------------------------------------------------------------------

  // Custom enchantments: make GetEsoEnchantData() take the isDefaultEnchant=false path,
  // applying the 0.4044 factor for small slots (Hands/Waist/Feet/Shoulders).
  if (enchantData && enchantOverrides) {
    for (const slot of ALL_SLOTS) {
      const override = enchantOverrides[slot];
      if (override) enchantData[slot] = { ...override };
    }
  }

  const cpDataGlobal = g.g_EsoCpData;

  // Inject the provided items (normalized with safe defaults)
  if (items) {
    for (const [slot, item] of Object.entries(items) as [
      EquipSlot,
      UespItemApiData | undefined,
    ][]) {
      if (item && item.itemId) {
        itemData[slot] = normalizeItemData(item);
      }
    }
  }

  // -------------------------------------------------------------------------
  // STEP 3a: Inject Champion Points 2 nodes.
  //
  // Two paths depending on whether buildRules.cp is loaded:
  //
  // New (preferred): when g_EsoBuildRules['cp'] exists, the engine uses the
  //   GetEsoBuildCpRuleValues path which reads cpData.description and matches against
  //   ESO_CPEFFECT_MATCHES. We populate g_EsoCpData[nodeId] with the full description.
  //
  // Legacy: without cp rules, the engine uses ParseEsoCP2Value with DOM injection via
  //   $("#skill_<id>").attr("unlocked") and $("#descskill_<id>").text().
  // -------------------------------------------------------------------------
  if (championPointNodes && Object.keys(championPointNodes).length > 0) {
    setDomValue('esotbEnableCP', 'true');
    const hasCpRules = !!g.g_EsoBuildRules?.cp;
    const cpSkills = g.g_EsoCpSkills ?? {};
    const cpSkillDesc = g.g_EsoCpSkillDesc ?? {};

    // Build reverse map: name → numeric nodeId (for named-string keys in the input)
    const cpNameToId: Record<string, string> = {};
    for (const [id, meta] of Object.entries(cpSkills)) {
      const n = meta.name;
      if (n) cpNameToId[n] = id;
    }

    // Deduplicate: if the same node appears as both numeric ID and name, keep one entry.
    // We process using the resolved numeric ID so g_EsoCpData has consistent keys.
    const resolvedNodes = new Map<string, ChampionPointNode>();
    for (const [nodeId, nodeData] of Object.entries(championPointNodes)) {
      const isNumeric = /^\d+$/.test(nodeId);
      const numericId = isNumeric ? nodeId : (cpNameToId[nodeId] ?? nodeId);
      // Later entries (e.g. named key after numeric) overwrite — numeric is preferred
      if (!resolvedNodes.has(numericId) || isNumeric) {
        resolvedNodes.set(numericId, nodeData);
      }
    }

    for (const [nodeId, nodeData] of resolvedNodes) {
      if (hasCpRules) {
        // Resolve the name from the metadata captured from the browser.
        const name = cpSkills[nodeId]?.name ?? `CP_${nodeId}`;

        // Resolve the description dynamically:
        //   1. Explicit caller override
        //   2. Exact lookup by nodeData.points in g_EsoCpSkillDesc[nodeId]
        //   3. Floor lookup: largest available key ≤ points
        //   4. Fallback: key 0 or first available
        let desc: string | undefined = nodeData.description;
        if (!desc && cpSkillDesc[nodeId]) {
          const nodeDescMap: Record<string, string> = cpSkillDesc[nodeId];
          const points = nodeData.points;
          if (points !== undefined) {
            desc = nodeDescMap[String(points)];
            if (!desc) {
              // floor lookup: largest key ≤ points
              const floorKey = Object.keys(nodeDescMap)
                .map(Number)
                .filter((p) => p <= points)
                .sort((a, b) => b - a)[0];
              if (floorKey !== undefined) desc = nodeDescMap[String(floorKey)];
            }
          }
          if (!desc) {
            desc = nodeDescMap[0] ?? nodeDescMap['0'] ?? (Object.values(nodeDescMap)[0] as string);
          }
        }

        if (desc) {
          // Strip HTML tags and ESO color codes (|cHHHHHH...|r) so the engine's regex matching works on plain text
          const plainDesc = stripDescriptionFormats(desc);
          // isUnlocked: explicit value wins. Otherwise derive from the node
          // metadata: passives (skillType 0) are active from jumpPointDelta up;
          // slottable nodes (skillType 1/2) default to false because the wrapper
          // cannot know whether they are on the Champion bar.
          let isUnlocked: boolean;
          if (nodeData.isUnlocked !== undefined) {
            isUnlocked = nodeData.isUnlocked;
          } else {
            const meta = cpSkills[nodeId];
            const points = nodeData.points ?? 0;
            const delta = Number(meta?.jumpPointDelta ?? 0);
            const skillType = Number(meta?.skillType ?? 0);
            isUnlocked = points >= delta && skillType === 0;
          }
          const entry: EngineCpEntry = {
            type: 'skill',
            id: Number(nodeId),
            isUnlocked,
            description: plainDesc,
            name,
          };
          cpDataGlobal[nodeId] = entry;
          // Mirror the browser bootstrap: esocp_simple.js:63 stores every CP node
          // under its name as well (`g_EsoCpData[skillName] = g_EsoCpData[skillId]`).
          // Some engine checks read the name key directly — Bulwark at
          // esoEditBuild.js:3806 and the legacy Shield Expert block at :2227 — so
          // without the alias those nodes silently apply no effect. The rule loops
          // skip non-numeric keys (`isNaN(id) continue`), so the alias never
          // double-counts. Alias only real node names, never the `CP_<id>` fallback.
          if (cpSkills[nodeId]?.name) cpDataGlobal[name] = entry;
        }
        // no resolvable description → node ignored (no engine effect)
      } else {
        // legacy path: DOM injection for ParseEsoCP2Value
        const bonus = nodeData.currentBonus;
        const bonusStr =
          typeof bonus === 'string' && bonus.endsWith('%')
            ? `Current value: ${bonus}`
            : `Current bonus: ${bonus}`;
        setDomAttr(`skill_${nodeId}`, 'unlocked', '1');
        setDomTextContent(`descskill_${nodeId}`, bonusStr);
        setDomTextContent(`descskill_${nodeId}_prev`, `CP Node ${nodeId}`);
      }
    }
  }

  // -------------------------------------------------------------------------
  // STEP 3b: Enable active buffs.
  //
  // g_EsoBuildBuffData is a Proxy that auto-creates entries.
  // Setting .enabled = true is enough for IsEsoBuffEnabled() to return true.
  // (reset already done in the global reset block above)
  // -------------------------------------------------------------------------
  if (activeBuffs) {
    for (const buffName of activeBuffs) {
      if (buffData) {
        buffData[buffName].enabled = true;
        // CountEsoMajorMinorBuffs reads .name — set it here since
        // CreateEsoBuildBuffHtml (browser-only) normally does this.
        if (!buffData[buffName].name) {
          buffData[buffName].name = buffName;
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // STEP 3c: Enable toggle skills.
  //
  // IsEsoBuildToggledSkillEnabled() checks: skillData.valid && skillData.enabled
  // (reset of enabled, combatEnabled, valid and count already done in the global
  // reset block above)
  //
  // Toggles with `maxTimes` need `count > 0`: the engine multiplies the effect
  // by toggleData.count (esoEditBuild.js:14657) and discards it when the result
  // is 0 (:14714). Accepting `{ name, count }` is what makes them work.
  // -------------------------------------------------------------------------
  if (toggleSkills) {
    for (const toggle of toggleSkills) {
      if (toggleSkillData) {
        const name = typeof toggle === 'string' ? toggle : toggle.name;
        const count: ToggleSkillInput['count'] =
          typeof toggle === 'string' ? undefined : toggle.count;
        if (!toggleSkillData[name]) toggleSkillData[name] = {};
        toggleSkillData[name].valid = true;
        toggleSkillData[name].enabled = true;
        if (count != null) {
          toggleSkillData[name].count = normalizeToggleCount(count, toggleSkillData[name].maxTimes);
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // STEP 3d: Inject skill bars into g_EsoSkillBarData.
  //
  // The engine uses g_EsoSkillBarData to detect active skill lines and apply
  // conditional passives (e.g. Destruction Staff passives, set bonuses affecting
  // "Class abilities", etc.).
  //
  // CURRENT LIMITATION: without g_SkillsData in uesp-game-data.json, skill IDs are
  // injected but skill line passives produce no stats. It becomes functional
  // once g_SkillsData is added to the extraction JSON.
  // (g_EsoSkillBarData already initialized with empty bars in the reset block above)
  // -------------------------------------------------------------------------
  if (skillBars) {
    const barMap: [SkillSlot[] | undefined, 0 | 1][] = [
      [skillBars.bar1, 0],
      [skillBars.bar2, 1],
    ];
    for (const [slots, barIndex] of barMap) {
      if (!slots) continue;
      slots.slice(0, 6).forEach((slot, slotIndex) => {
        g.g_EsoSkillBarData[barIndex][slotIndex] = {
          skillId: slot.skillId,
          origSkillId: slot.skillId,
          morphIndex: slot.morphIndex ?? 0,
          slotIndex,
        };
      });
    }
  }

  // -------------------------------------------------------------------------
  // STEP 3d-2: Populate g_EsoSkillPassiveData with the character's passives.
  //
  // The engine iterates g_EsoSkillPassiveData in GetEsoInputSkillPassives and applies
  // each passive via regex on the description text (ESO_PASSIVEEFFECT_MATCHES).
  // Requires g_SkillsData + GetEsoSkillDescription (from esoskills.js).
  //
  // Each entry: { abilityId } — the engine looks up g_SkillsData[abilityId] to
  // get coefficients and generate the passive description.
  // (g_EsoSkillPassiveData already zeroed in the reset block above)
  //
  // declaredPassiveIds (passiveSkills + free passives) was collected before
  // the state reset for validation; the Class Mastery picks join here —
  // they flow through the same engine path as any other passive.
  // -------------------------------------------------------------------------
  const allPassiveIds = new Set(declaredPassiveIds);
  for (const id of character.classMastery?.passives ?? []) allPassiveIds.add(id);
  if (allPassiveIds.size > 0) {
    const passiveData: Record<string, { abilityId: number }> = {};
    for (const abilityId of allPassiveIds) {
      passiveData[String(abilityId)] = { abilityId };
    }
    g.g_EsoSkillPassiveData = passiveData;
  }

  // -------------------------------------------------------------------------
  // STEP 3d-3: Populate g_EsoSkillActiveData from the skill bars.
  //
  // GetEsoInputSkillActiveBar reads g_EsoSkillBarData[bar][slot].origSkillId and
  // looks up g_EsoSkillActiveData[origSkillId].abilityId for the description.
  // We populate automatically for every non-empty bar slot.
  // (g_EsoSkillActiveData already zeroed in the reset block above)
  // -------------------------------------------------------------------------
  if (skillBars) {
    const activeData: Record<string, { abilityId: number }> = {};
    const bars = [skillBars.bar1, skillBars.bar2];
    for (const bar of bars) {
      if (!bar) continue;
      for (const slot of bar) {
        if (slot.skillId) {
          // skillId = origSkillId (base key used by GetEsoInputSkillActiveBar)
          // morphSkillId = current morph id → abilityId for GetEsoSkillDescription
          activeData[slot.skillId] = { abilityId: slot.morphSkillId ?? slot.skillId };
        }
      }
    }
    g.g_EsoSkillActiveData = activeData;
  }

  // -------------------------------------------------------------------------
  // STEP 3e: Set which weapon/skill bar is active.
  //
  // g_EsoBuildActiveWeapon  — active MainHand/OffHand slots for set bonuses.
  // g_EsoBuildActiveAbilityBar — 1-based index read by CountEsoBarSkillsWithSkillLine/Type
  //   for passives scaling with slotted skills (Expert Mage, Magicka Controller, etc.).
  // Both must be kept in sync; distinct values produce wrong passives.
  // -------------------------------------------------------------------------
  const activeBar = activeWeaponBar ?? 1;
  g.g_EsoBuildActiveWeapon = activeBar;
  g.g_EsoBuildActiveAbilityBar = activeBar;

  // -------------------------------------------------------------------------
  // STEP 4: Run the calculation.
  //
  // UpdateEsoComputedStatsList_Real(keepSaveResults, noUpdate)
  //   - keepSaveResults = null  → resets saved results (default behavior)
  //   - noUpdate = true         → skips DisplayEsoAllComputedStats and UpdateReadOnlyStats
  //                               (DOM operations we don't need)
  // -------------------------------------------------------------------------
  const updateFn = g.UpdateEsoComputedStatsList_Real;
  if (typeof updateFn !== 'function') {
    throw new Error(
      '[eso-engine] UpdateEsoComputedStatsList_Real is not available. ' +
        'Make sure to call initEsoEngineFromData() before calculateBuild().',
    );
  }

  // Patch IsEsoBuildToggledSetEnabled to honour toggledSetBonuses.
  // The UESP engine reads this inside GetEsoInputSetValues (called after UpdateEsoItemSets
  // sets valid=true for equipped sets). Without this patch, toggle set bonuses are never
  // enabled in Node because the DOM checkboxes used by UpdateEsoBuildToggledSetData are empty.
  const toggledSetIds = new Set(toggledSetBonuses ?? []);
  const origIsEnabled = g.IsEsoBuildToggledSetEnabled;
  if (toggledSetIds.size > 0) {
    g.IsEsoBuildToggledSetEnabled = function (setId: unknown) {
      if (toggledSetIds.has(String(setId))) {
        const td = g.g_EsoBuildToggledSetData?.[String(setId)];
        if (td?.valid) return true;
      }
      return origIsEnabled.call(this, setId);
    };
  }

  // Stacking toggles (Sergeant's Mail, Rallying Cry, ...) read their count from
  // a UESP number input. The Node DOM mock returns 0, and
  // UpdateEsoBuildToggledSetData overwrites the count right at the start of the
  // calculation — so re-apply the counts from the input just after it runs,
  // before the effects read `toggleData.count`. Same spirit as the toggle-skill
  // patch in loader.ts.
  const setToggleCounts = toggledSetBonusCounts ?? {};
  const origUpdateToggledSetData = g.UpdateEsoBuildToggledSetData;
  const hasSetToggleCounts =
    Object.keys(setToggleCounts).length > 0 && origUpdateToggledSetData !== undefined;
  if (hasSetToggleCounts && origUpdateToggledSetData) {
    const origUpdate = origUpdateToggledSetData;
    g.UpdateEsoBuildToggledSetData = function (inputValues) {
      origUpdate(inputValues);
      const toggleData = g.g_EsoBuildToggledSetData;
      for (const [id, count] of Object.entries(setToggleCounts)) {
        const entry = toggleData[id];
        if (entry?.valid) entry.count = clampSetToggleCount(count, entry.minTimes, entry.maxTimes);
      }
    };
  }

  try {
    updateFn(null, true);
  } finally {
    if (toggledSetIds.size > 0) {
      g.IsEsoBuildToggledSetEnabled = origIsEnabled;
    }
    if (hasSetToggleCounts) {
      g.UpdateEsoBuildToggledSetData = origUpdateToggledSetData;
    }
  }

  // -------------------------------------------------------------------------
  // STEP 5: Read the results from g_EsoComputedStats[statId].value
  // -------------------------------------------------------------------------
  const computedStats = g.g_EsoComputedStats ?? {};
  const raw: Record<string, number> = {};

  for (const statId of Object.keys(computedStats)) {
    const stat = computedStats[statId];
    if (stat && typeof stat === 'object' && typeof stat.value === 'number') {
      raw[statId] = stat.value;
    }
  }

  // Set toggles that apply to this build. The engine recomputes `valid` on
  // every call (UpdateEsoBuildToggledSetData), regardless of whether a toggle
  // is enabled, so reading it right after the synchronous update captures a
  // consistent snapshot.
  const setToggles = collectSetToggles(g.g_EsoBuildToggledSetData);

  const stats: ComputedStats = {
    // Max attributes
    Health: raw['Health'] ?? 0,
    Magicka: raw['Magicka'] ?? 0,
    Stamina: raw['Stamina'] ?? 0,

    // Regeneration
    HealthRegen: raw['HealthRegen'] ?? 0,
    MagickaRegen: raw['MagickaRegen'] ?? 0,
    StaminaRegen: raw['StaminaRegen'] ?? 0,

    // Damage
    WeaponDamage: raw['WeaponDamage'] ?? 0,
    SpellDamage: raw['SpellDamage'] ?? 0,

    // Critical
    WeaponCrit: raw['WeaponCrit'] ?? 0,
    SpellCrit: raw['SpellCrit'] ?? 0,
    SpellCritDamage: raw['SpellCritDamage'] ?? 0,
    WeaponCritDamage: raw['WeaponCritDamage'] ?? 0,

    // Resistances
    PhysicalResist: raw['PhysicalResist'] ?? 0,
    SpellResist: raw['SpellResist'] ?? 0,
    CritResist: raw['CritResist'] ?? 0,

    // Penetration
    PhysicalPenetration: raw['PhysicalPenetration'] ?? 0,
    SpellPenetration: raw['SpellPenetration'] ?? 0,

    // Effective power
    EffectiveSpellPower: raw['EffectiveSpellPower'] ?? 0,
    EffectiveWeaponPower: raw['EffectiveWeaponPower'] ?? 0,
    EffectivePower: raw['EffectivePower'] ?? 0,

    // Healing
    HealingDone: raw['HealingDone'] ?? 0,
    HealingTaken: raw['HealingTaken'] ?? 0,

    // Speed
    RunSpeed: raw['RunSpeed'] ?? 0,
    SprintSpeed: raw['SprintSpeed'] ?? 0,

    // Mitigation
    AttackSpellMitigation: raw['AttackSpellMitigation'] ?? 0,
    AttackPhysicalMitigation: raw['AttackPhysicalMitigation'] ?? 0,
    DefenseSpellMitigation: raw['DefenseSpellMitigation'] ?? 0,
    DefensePhysicalMitigation: raw['DefensePhysicalMitigation'] ?? 0,

    raw,
  };

  return { stats, setToggles };
}

/**
 * Returns the catalog of buffs available in the loaded UESP engine.
 *
 * Each entry maps to one row in the UESP buff tab. Pass `entry.name` to
 * `BuildInput.activeBuffs` to enable that buff in a calculation.
 *
 * Must be called after `initEsoEngineFromData()`.
 *
 * @param group - Optional filter. Ex: "Major", "Minor", "Set", "Target",
 *   "Skill", "Potion", "Poison", "Cyrodiil", "Other".
 *   Omit to return all 164 buffs.
 */
export function listAvailableBuffs(group?: string): BuffInfo[] {
  const buffData = engineGlobals().g_EsoBuildBuffData;
  if (!buffData || typeof buffData !== 'object') return [];

  const result: BuffInfo[] = [];

  for (const [name, entry] of Object.entries(buffData)) {
    if (!entry || typeof entry !== 'object') continue;

    const entryGroup: string = entry.group ?? entry.groupName ?? '';
    if (group !== undefined && entryGroup !== group) continue;

    const effects = (Array.isArray(entry.effects) ? entry.effects : []).map((fx) => ({
      statId: fx.statId ?? '',
      value: Number(fx.value ?? 0),
      display: fx.display ?? '',
    }));

    result.push({
      name,
      group: entryGroup,
      icon: entry.icon ?? '',
      effects,
      isToggle: entry.isToggle ?? false,
      isVisible: entry.visible ?? entry.isVisible ?? true,
    });
  }

  return result;
}

// Helper used by calculateBuild (autoPassives) and listRacialPassives/listClassPassives.
// Uses g_EsoPassiveSkillSnapshot (written by loader.ts at engine init time) to avoid
// the engine's mutation of g_SkillsData.raceType during calculations.
function buildPassiveSkillInfos(
  filter: (v: EnginePassiveRecord) => boolean,
  sortKey: (v: EnginePassiveRecord) => string,
): PassiveSkillInfo[] {
  const snapshot = engineGlobals().g_EsoPassiveSkillSnapshot;
  if (!snapshot || typeof snapshot !== 'object') return [];

  return Object.values(snapshot)
    .filter((v) => v && filter(v))
    .map((v) => ({
      abilityId: Number(v.abilityId),
      name: v.name,
      baseName: v.baseName,
      rank: v.rank,
      maxRank: v.maxRank,
      skillLine: v.skillLine,
      description: v.description,
      icon: v.icon,
    }))
    .sort((a, b) => sortKey(a).localeCompare(sortKey(b)) || a.rank - b.rank);
}

/**
 * Returns all racial passive skills for the given race.
 * Each passive may appear in multiple ranks (rank 1, 2, 3).
 * Pass the abilityId of the desired rank to BuildInput.passiveSkills.
 *
 * Must be called after initEsoEngineFromData().
 *
 * @param race - Race name as passed to BuildInput.character.race.
 *   Ex: "High Elf", "Nord", "Khajiit"
 */
export function listRacialPassives(race: string): PassiveSkillInfo[] {
  return buildPassiveSkillInfos(
    (v) => v.raceType === race,
    (v) => v.baseName,
  );
}

/**
 * Returns the game's inherent passives — the entries of the UESP
 * `ESO_FREE_PASSIVES` list that are passives (Light/Medium/Heavy Armor Bonuses
 * and Penalties, racial, craft). The UESP Build Editor loads them by itself;
 * pass `BuildInput.autoInherentPassives: true` to apply them here, or use this
 * list to mark them as owned in a UI.
 *
 * The list carries one racial passive per race. Pass `race` to keep only the
 * character's own race (non-racial entries are always kept); omitting it returns
 * every race's entries.
 *
 * Free-list entries that are actives/ultimates (Soul Trap, Werewolf
 * Transformation, Scribing/Volendrung skills) are not passives and are omitted.
 *
 * Must be called after initEsoEngineFromData().
 *
 * @param race - Race name as passed to BuildInput.character.race. Ex: "High Elf".
 */
export function listInherentPassives(race?: string): PassiveSkillInfo[] {
  const g = engineGlobals();
  const freePassives = g.ESO_FREE_PASSIVES;
  if (!freePassives || typeof freePassives !== 'object') return [];
  const skillsData = g.g_SkillsData;
  const freeIds = new Set<number>();
  for (const id of Object.keys(freePassives)) {
    const abilityId = Number(id);
    if (!Number.isFinite(abilityId) || abilityId <= 0) continue;
    const raceType = skillsData?.[abilityId]?.raceType;
    if (race && raceType && raceType !== race) continue;
    freeIds.add(abilityId);
  }
  return buildPassiveSkillInfos(
    (v) => freeIds.has(Number(v.abilityId)),
    (v) => (v.skillLine ?? '') + v.baseName,
  );
}

/**
 * Returns all class passive skills for the given class.
 * Each passive may appear in multiple ranks (rank 1, 2, 3).
 * Pass the abilityId of the desired rank to BuildInput.passiveSkills.
 *
 * Must be called after initEsoEngineFromData().
 *
 * @param className - Class name as passed to BuildInput.character.class.
 *   Ex: "Sorcerer", "Nightblade", "Dragonknight"
 */
export function listClassPassives(className: string): PassiveSkillInfo[] {
  return buildPassiveSkillInfos(
    // Class Mastery passives are a separate pick-2 system (see
    // listClassMasteryPassives and BuildInput.character.classMastery) —
    // excluded so spreading this catalog cannot buy an invalid set.
    (v) => v.classType === className && v.skillLine !== 'Class Mastery',
    (v) => (v.skillLine ?? '') + v.baseName,
  );
}

/**
 * Returns all passive skills for the given skill line.
 * Each passive may appear in multiple ranks (rank 1, 2, 3).
 * Pass the abilityId of the desired rank to BuildInput.passiveSkills.
 *
 * Must be called after initEsoEngineFromData().
 *
 * @param skillLine - Skill line name as it appears in g_SkillsData.
 *   Use listAvailableSkillLines() to discover valid names.
 *   Examples: "Light Armor", "Heavy Armor", "Undaunted", "Destruction Staff",
 *   "Fighters Guild", "Mages Guild", "Psijic Order", "Assault", "Support",
 *   "Vampire", "Werewolf"
 */
export function listPassivesBySkillLine(skillLine: string): PassiveSkillInfo[] {
  return buildPassiveSkillInfos(
    (v) => v.skillLine === skillLine,
    (v) => v.baseName,
  );
}

/**
 * Returns all skill line names that have passive skills available.
 * Use the returned names with listPassivesBySkillLine().
 *
 * Must be called after initEsoEngineFromData().
 */
export function listAvailableSkillLines(): string[] {
  const snapshot = engineGlobals().g_EsoPassiveSkillSnapshot;
  if (!snapshot || typeof snapshot !== 'object') return [];

  const lines = new Set<string>();
  for (const v of Object.values(snapshot)) {
    if (v?.skillLine) lines.add(v.skillLine);
  }
  return Array.from(lines).sort();
}

/**
 * Returns all available toggle skills from the loaded UESP engine.
 * Pass entry.name to BuildInput.toggleSkills to enable it.
 *
 * Note: toggle skills with requiresCyrodiil=true also need character.cyrodiil=true.
 * Toggle skills backed by a passive (isPassive=true) need the associated skill
 * in passiveSkills/skillBars for the engine to process the description match.
 *
 * Must be called after initEsoEngineFromData().
 */
export function listAvailableToggleSkills(): ToggleSkillInfo[] {
  const toggleData = engineGlobals().g_EsoBuildToggledSkillData;
  if (!toggleData || typeof toggleData !== 'object') return [];

  const result: ToggleSkillInfo[] = [];

  for (const [name, entry] of Object.entries(toggleData)) {
    if (!entry || typeof entry !== 'object') continue;
    if (!name) continue; // skip anonymous entries (no nameId in the rule)

    const matchData = entry.matchData ?? {};
    const effects = (Array.isArray(matchData.effects) ? matchData.effects : []).map((fx) => ({
      statId: fx.statId ?? '',
      value: Number(fx.value ?? 0),
      display: fx.display ?? '',
    }));

    result.push({
      name,
      displayName: matchData.displayName ?? name,
      isPassive: entry.isPassive === true || entry.isPassive === 1,
      requiresCyrodiil: matchData.statRequireId === 'Cyrodiil',
      baseSkillId: String(matchData.baseSkillId ?? ''),
      maxTimes: entry.maxTimes != null ? Number(entry.maxTimes) : null,
      effects,
    });
  }

  return result.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Returns the catalog of computed stats with their UESP metadata: display label
 * (`title`), value format (`display`), `category`, per-category index (`idx`)
 * and display `suffix`.
 *
 * Use it to render stats without keeping a hardcoded label/unit table:
 * `stats.raw[meta.statId]` holds the value the engine computed. A `display` of
 * `"%"` or `"%2"` means the raw value is a fraction (0.12 = 12%) and must be
 * multiplied by 100 for display.
 *
 * Entries are returned in the UESP display order: category by category (in the
 * engine's category order), then by `idx` within the category.
 *
 * Must be called after `initEsoEngineFromData()`.
 */
export function listComputedStatMeta(): ComputedStatMeta[] {
  const stats = engineGlobals().g_EsoComputedStats;
  if (!stats) return [];

  // The engine data lists stats in UESP display order: category by category,
  // ascending `idx` inside each category. Keep that order explicitly (stable
  // sort) so the catalog stays deterministic even if the data is shuffled.
  const categoryOrder = new Map<string, number>();
  const entries = Object.entries(stats);
  for (const [, entry] of entries) {
    if (!categoryOrder.has(entry.category)) categoryOrder.set(entry.category, categoryOrder.size);
  }

  return entries
    .map(([statId, entry]) => ({
      statId,
      title: entry.title,
      display: entry.display,
      category: entry.category,
      idx: Number(entry.idx),
      suffix: entry.suffix,
    }))
    .sort((a, b) => {
      // Every category came from `entries` above, so both lookups are defined.
      const byCategory =
        (categoryOrder.get(a.category) as number) - (categoryOrder.get(b.category) as number);
      return byCategory !== 0 ? byCategory : a.idx - b.idx;
    });
}

// ─── Subclassing (Update 44+) ────────────────────────────────────────────────

/**
 * Subclassing data of one class, derived from the bundled `g_SkillsData` and
 * cached per class (see `classSubclassData()`).
 */
interface ClassSubclassData {
  /**
   * The class's skill lines in UESP `skilllineindex` order — sorted
   * alphabetically INCLUDING `Class Mastery` (the UESP editor sorts class
   * lines with PHP strcmp, `CompareEsoSkillLineName_Priv` in
   * viewSkills.class.php). `Class Mastery` sits at index 1 (Arcanist,
   * Sorcerer) or 2 (other classes); the alphabetically-last line sits at
   * index 4 and has no `SubclassN` field upstream.
   */
  fullLines: string[];
  /** The 3 real class lines (`Class Mastery` excluded), same order. */
  realLines: string[];
  /**
   * 1-based index of `Class Mastery` in `fullLines` (0 when absent). The UESP
   * editor never writes this `SubclassN` field (the subclass popup offers no
   * Class Mastery), so the wrapper uses it as the "dead field" that carries
   * the name of a swapped line whose fullLines position is 4.
   */
  classMasteryIndex: number;
  /**
   * Ability IDs of the class's 5 Class Mastery passives (`skillLine`
   * 'Class Mastery'; the vendored data marks exactly these 35 entries with
   * `isMastery === '1'`). Validates `character.classMastery` picks and
   * rejects Class Mastery ids that come through `passiveSkills`.
   */
  classMasteryPassiveIds: Set<number>;
}

/** class → derived subclassing data. Cleared on engine (re)load. */
const _classSubclassCache = new Map<string, ClassSubclassData>();

/**
 * One semantic slot with a swapped (subclassed) line, resolved during
 * validation and reused by the injection step.
 */
interface SwappedSlot {
  slot: 'slot1' | 'slot2' | 'slot3';
  n: 1 | 2 | 3;
  entry: SubclassSlot;
}

/**
 * Returns the cached subclassing data of `className`, deriving it from the
 * bundled class skill data on first use. `undefined` for unknown classes
 * (no skill carries that `classType`).
 *
 * Internal: also consumed by debug.ts for the reverse (engine → semantic)
 * read. Not re-exported from the package index.
 */
export function classSubclassData(className: string): ClassSubclassData | undefined {
  const cached = _classSubclassCache.get(className);
  if (cached) return cached;

  const skills = engineGlobals().g_SkillsData;
  if (!skills || typeof skills !== 'object') return undefined;

  const lines = new Set<string>();
  const classMasteryPassiveIds = new Set<number>();
  for (const [id, skill] of Object.entries(skills)) {
    // Only class skill entries carry `classType`; non-class categories (Weapon,
    // Armor, World, Guild, Alliance War, Racial, Craft) have it empty — matching
    // `skillTypeName` instead would accept 'Weapon::Bow' etc. as a class.
    if (skill.classType !== className) continue;
    lines.add(skill.skillLine);
    if (skill.skillLine === 'Class Mastery' && skill.isPassive === '1') {
      classMasteryPassiveIds.add(Number(skill.abilityId ?? id));
    }
  }
  if (lines.size === 0) return undefined;

  // Default sort compares UTF-16 code units (same order as strcmp for ASCII) —
  // do NOT use localeCompare here.
  const fullLines = Array.from(lines).sort();
  const data: ClassSubclassData = {
    fullLines,
    realLines: fullLines.filter((line) => line !== 'Class Mastery'),
    classMasteryIndex: fullLines.indexOf('Class Mastery') + 1,
    classMasteryPassiveIds,
  };
  _classSubclassCache.set(className, data);
  return data;
}

/**
 * Collects the passives the build declares through `passiveSkills` and the
 * free/inherent lists (`autoPassives`, `autoInherentPassives`) — everything
 * EXCEPT the Class Mastery picks, which are declared via
 * `character.classMastery` and validated separately. Pure: reads engine
 * globals, writes nothing. Used by the subclass/Class Mastery validation
 * (before any engine state is touched) and reused by the injection step.
 */
function collectPassiveIds(input: BuildInput): Set<number> {
  const { character, passiveSkills, autoPassives, autoInherentPassives } = input;
  const ids = new Set<number>(passiveSkills ?? []);
  if (autoPassives) {
    // Use the loader snapshot (written before any calculations) to avoid raceType mutation.
    const snapshot = engineGlobals().g_EsoPassiveSkillSnapshot;
    if (snapshot) {
      for (const v of Object.values(snapshot)) {
        if (!v) continue;
        if (v.raceType === character.race && (v.nextSkill === -1 || String(v.nextSkill) === '-1')) {
          ids.add(Number(v.abilityId));
        }
      }
    }
  }
  if (autoInherentPassives) {
    // The UESP page loads its own ESO_FREE_PASSIVES baseline (armor bonuses/
    // penalties, racial, craft, a few free actives). Mirror it. The list carries
    // one racial passive per race, so keep only the character's own race; IDs
    // missing from g_SkillsData are ignored downstream and armor effects are
    // gated per equipped piece.
    const freePassives = engineGlobals().ESO_FREE_PASSIVES;
    const skillsData = engineGlobals().g_SkillsData;
    if (freePassives) {
      for (const id of Object.keys(freePassives)) {
        const abilityId = Number(id);
        if (!Number.isFinite(abilityId) || abilityId <= 0) continue;
        const raceType = skillsData?.[abilityId]?.raceType;
        if (raceType && raceType !== character.race) continue;
        ids.add(abilityId);
      }
    }
  }
  return ids;
}

/**
 * Validates `character.subclasses` and `character.classMastery` against the
 * game's subclassing rules and the bundled class skill data. Throws a
 * descriptive Error on the first violation. Returns the resolved per-class
 * data plus the swapped slots so the injection step can translate them
 * without re-deriving anything.
 *
 * Slot semantics: slot N is the N-th real class line (alphabetical order,
 * `Class Mastery` excluded). An entry with `fromClass` = the character's
 * own class is a base (the original line of that position stays) — its
 * `skillLine` must match the position; an entry from another class swaps
 * that line and counts toward the "at most 2 swaps" game rule. Any swapped
 * slot disables the Class Mastery system (game rule: Class Mastery
 * requires "Not using the Subclassing system").
 */
function validateSubclasses(
  input: BuildInput,
  passiveIds: Set<number>,
): { data: ClassSubclassData; swapped: SwappedSlot[] } | undefined {
  const { character, skillBars, toggleSkills } = input;
  const data = classSubclassData(character.class);

  // Class Mastery picks are declared in character.classMastery only — an id
  // coming through passiveSkills would silently bypass the no-subclassing
  // rule and the 2-of-5 limit. ANY Class Mastery passive is invalid on this
  // path (own or another class): the line is never subclassable, and the
  // picks have their own channel. Checked against the skill metadata, not a
  // class-scoped set, so a foreign class's mastery id cannot slip through.
  {
    const skills = engineGlobals().g_SkillsData ?? {};
    for (const id of passiveIds) {
      const skill = skills[id];
      if (skill?.skillLine === 'Class Mastery') {
        throw new Error(
          `[eso-engine] passiveSkills: "${skill.name ?? id}" (${id}) is a Class Mastery ` +
            `passive${skill.classType ? ` of ${skill.classType}` : ''} — declare ` +
            'Class Mastery picks in character.classMastery',
        );
      }
    }
  }

  const subclasses = character.subclasses;
  const classMastery = character.classMastery;
  if (!subclasses && !classMastery) return undefined;

  if (!data) {
    throw new Error(`[eso-engine] unknown character class "${character.class}"`);
  }

  const entries: { slot: 'slot1' | 'slot2' | 'slot3'; n: 1 | 2 | 3; entry: SubclassSlot }[] = [];
  for (const n of [1, 2, 3] as const) {
    const slot = `slot${n}` as const;
    const entry = subclasses?.[slot];
    if (entry) entries.push({ slot, n, entry });
  }
  if (entries.length === 0 && !classMastery) return undefined;

  const swapped: SwappedSlot[] = [];
  const usedFromClasses = new Map<string, string>();
  for (const { slot, n, entry } of entries) {
    const path = `character.subclasses.${slot}`;

    if (entry.fromClass === character.class) {
      // Base entry: the original line of this slot position stays.
      const expectedLine = data.realLines[n - 1];
      if (entry.skillLine !== expectedLine) {
        throw new Error(
          `[eso-engine] ${path}: base entry must keep "${expectedLine}" ` +
            `(the original line of slot ${n}), got "${entry.skillLine}"`,
        );
      }
      continue;
    }

    // Swapped entry: a line from another class.
    const fromData = classSubclassData(entry.fromClass);
    if (!fromData) {
      throw new Error(`[eso-engine] ${path}.fromClass: unknown class "${entry.fromClass}"`);
    }
    if (entry.skillLine === 'Class Mastery') {
      throw new Error(`[eso-engine] ${path}.skillLine: "Class Mastery" cannot be subclassed`);
    }
    if (!fromData.realLines.includes(entry.skillLine)) {
      throw new Error(
        `[eso-engine] ${path}.skillLine: "${entry.skillLine}" does not belong to ${entry.fromClass}`,
      );
    }
    const previousSlot = usedFromClasses.get(entry.fromClass);
    if (previousSlot) {
      throw new Error(
        `[eso-engine] ${path}.fromClass: "${entry.fromClass}" is already used in ${previousSlot} ` +
          '(each subclass must come from a different class)',
      );
    }
    usedFromClasses.set(entry.fromClass, slot);
    swapped.push({ slot, n, entry });
  }

  if (swapped.length > 2) {
    throw new Error(
      '[eso-engine] character.subclasses: at most 2 class skill lines can be subclassed ' +
        '(at least one original class skill line must remain)',
    );
  }

  // ── Replaced lines are unlearned ─────────────────────────────────────────
  // In game, swapping a line un-purchases its skills (EsoResetSkillLine in
  // esoskills.js deletes them from the engine's passive/active data). The
  // engine itself has no guard against owning skills of a replaced line, so
  // the wrapper rejects them here — across all three injection paths
  // (passiveSkills, skillBars and toggleSkills, which carries class actives
  // like Grim Focus) — naming the skill and the line.
  if (swapped.length > 0) {
    const skills = engineGlobals().g_SkillsData ?? {};
    const replacedLines = new Map<number, SubclassSlot>();
    for (const { n, entry } of swapped) replacedLines.set(n, entry);
    const replacedLineNames = new Set([...replacedLines.keys()].map((n) => data.realLines[n - 1]));

    const checkSkill = (abilityId: number, path: string): void => {
      const skill = skills[abilityId];
      if (!skill) return;
      if (skill.classType !== character.class) return;
      if (!replacedLineNames.has(skill.skillLine)) return;
      const slot = swapped.find(({ n }) => data.realLines[n - 1] === skill.skillLine);
      throw new Error(
        `[eso-engine] ${path}: "${skill.name ?? abilityId}" (${abilityId}) belongs to ` +
          `"${skill.skillLine}", replaced by slot${slot?.n} ` +
          `(${slot?.entry.fromClass} / ${slot?.entry.skillLine}) — a replaced line's ` +
          'skills are unlearned',
      );
    };

    for (const id of passiveIds) checkSkill(id, 'passiveSkills');
    for (const [barName, bar] of Object.entries(skillBars ?? {})) {
      for (let i = 0; i < (bar?.length ?? 0); i++) {
        const barSlot = bar[i];
        if (!barSlot?.skillId) continue;
        checkSkill(barSlot.morphSkillId ?? barSlot.skillId, `skillBars.${barName}[${i}]`);
      }
    }
    // Toggles carry class actives too: resolve each enabled toggle's base
    // skill and apply the same rule. Toggles without a resolvable base skill
    // (non-class lines, unknown names) are skipped.
    for (const toggle of toggleSkills ?? []) {
      const name = typeof toggle === 'string' ? toggle : toggle.name;
      const base = engineGlobals().g_EsoBuildToggledSkillData?.[name]?.matchData?.baseSkillId;
      const baseSkillId = typeof base === 'number' || typeof base === 'string' ? Number(base) : NaN;
      if (Number.isFinite(baseSkillId) && baseSkillId > 0) {
        checkSkill(baseSkillId, 'toggleSkills');
      }
    }
  }

  // ── Class Mastery (a system parallel to subclassing) ─────────────────────
  if (classMastery) {
    // Guard malformed runtime input (a bare `classMastery: {}`): an absent
    // pick list behaves as no picks rather than throwing a bare TypeError.
    const picks = classMastery.passives ?? [];
    // Exclusive with subclassing — even with no picks, declaring the system
    // alongside a swapped slot is a contradictory build.
    if (swapped.length > 0) {
      const swappedDesc = swapped
        .map(({ n, entry }) => `slot${n} (${entry.fromClass} / ${entry.skillLine})`)
        .join(', ');
      throw new Error(
        '[eso-engine] character.classMastery: Class Mastery requires no subclassing — ' +
          `this build replaced ${swappedDesc}. Remove the Class Mastery picks or clear ` +
          'the subclass slots',
      );
    }
    if (picks.length > 2) {
      throw new Error(
        `[eso-engine] character.classMastery.passives: choose at most 2 of the 5 ` +
          `${character.class} Class Mastery passives, got ${picks.length}`,
      );
    }
    const seen = new Set<number>();
    for (const id of picks) {
      if (!data.classMasteryPassiveIds.has(id)) {
        throw new Error(
          `[eso-engine] character.classMastery.passives: ${id} is not a ${character.class} ` +
            'Class Mastery passive',
        );
      }
      if (seen.has(id)) {
        throw new Error(
          `[eso-engine] character.classMastery.passives: ${id} is picked more than once`,
        );
      }
      seen.add(id);
    }
  }

  return { data, swapped };
}

/**
 * Returns the class's three real skill lines with the semantic subclass slot
 * each one occupies, in alphabetical order (`Class Mastery` excluded).
 *
 * Slot N replaces the N-th line of this list in
 * `BuildInput.character.subclasses`. Every class has exactly three real lines
 * and every line has a slot (1, 2 or 3) — unlike the UESP editor, where the
 * alphabetically-last line has no `SubclassN` field and cannot be subclassed
 * (an upstream limitation the wrapper works around internally).
 *
 * Must be called after `initEsoEngineFromData()`.
 *
 * @param className - Class name as passed to `BuildInput.character.class`.
 *   Ex: "Sorcerer", "Dragonknight"
 */
export function listClassSkillLines(className: string): ClassSkillLineInfo[] {
  const data = classSubclassData(className);
  if (!data) return [];
  return data.realLines.map((skillLine, i) => ({
    skillLine,
    subclassSlot: (i + 1) as 1 | 2 | 3,
  }));
}

/**
 * Returns the five Class Mastery passives of `className` — the pick-2 system
 * parallel to subclassing. Pass the abilityIds of the chosen two (at most)
 * to `BuildInput.character.classMastery.passives`.
 *
 * Class Mastery requires no subclassing: with any swapped slot in
 * `character.subclasses` the wrapper rejects `character.classMastery`
 * entirely. The level-50 prerequisite on the class lines is always
 * satisfied in a build editor (CP160) and is not validated.
 *
 * Must be called after `initEsoEngineFromData()`.
 *
 * @param className - Class name as passed to `BuildInput.character.class`.
 *   Ex: "Sorcerer", "Dragonknight"
 */
export function listClassMasteryPassives(className: string): PassiveSkillInfo[] {
  if (!classSubclassData(className)) return [];
  return buildPassiveSkillInfos(
    (v) => v.classType === className && v.skillLine === 'Class Mastery',
    (v) => v.baseName,
  );
}
