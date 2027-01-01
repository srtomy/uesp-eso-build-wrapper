/**
 * Typed view of the globals installed by the vendored UESP engine scripts.
 *
 * The UESP engine (`esoEditBuild.js`, `esobuilddata.js`) is untyped browser
 * JavaScript: it declares `var g_Eso*` / `window.function`s that, thanks to the
 * loader's `vm.runInThisContext`, end up on Node's global scope. Accessing them
 * through this interface replaces the `(global as any)` casts used across the
 * wrapper.
 *
 * Field shapes are derived from (a) how the wrapper reads/writes each global and
 * (b) the vendored engine sources. Properties the engine reads but the wrapper
 * does not touch are deliberately absent or typed `unknown`.
 *
 * This module is internal — it is not part of the public API.
 */

import type { UespItemApiData } from './types.js';

/** One stat object in `g_EsoComputedStats`. */
export interface EngineStatEntry {
  /** Final value; the engine sets `"ERR"` when the formula fails. */
  value: number | 'ERR';
  /** Pre-cap value (after rounding, before min/max); left `0`/stale on the error path. */
  preCapValue?: number;
  /** RPN formula tokens — operands plus `*`/`+`/`-` operators (upstream, patch-volatile). */
  compute?: string[];
  /** Stat ID — mirrors the `g_EsoComputedStats` key. */
  statId: string;
  /** UESP display label. Ex: "Damage Done" */
  title: string;
  /** UESP display format. Ex: "%", "%2", "round2", "resist", "" */
  display: string;
  /** Engine category. Ex: "basic", "damagedone" */
  category: string;
  /** Position within the category's display list (stored as a string in the JSON). */
  idx: string | number;
  /** Display suffix, when present. Ex: " secs" */
  suffix: string;
}

/** One effect entry in a buff's `effects` array. */
export interface EngineBuffEffect {
  statId?: string;
  value?: number;
  display?: string;
}

/**
 * One buff entry in `g_EsoBuildBuffData`.
 * The UESP engine creates entries and reads the flags in
 * `IsEsoBuffEnabled()` (`enabled || skillEnabled || buffEnabled || combatEnabled`).
 */
export interface EngineBuffEntry {
  enabled?: boolean;
  skillEnabled?: boolean;
  buffEnabled?: boolean;
  combatEnabled?: boolean;
  count?: number;
  maxTimes?: number;
  name?: string;
  group?: string;
  groupName?: string;
  icon?: string;
  effects?: EngineBuffEffect[];
  isToggle?: boolean;
  visible?: boolean;
  isVisible?: boolean;
}

/** `matchData` of a toggle skill entry. */
export interface EngineToggleMatch {
  displayName?: string;
  statRequireId?: string;
  baseSkillId?: unknown;
  effects?: EngineBuffEffect[];
}

/** One toggle skill entry in `g_EsoBuildToggledSkillData`. */
export interface EngineToggleEntry {
  enabled?: boolean;
  combatEnabled?: boolean;
  valid?: boolean;
  isPassive?: boolean | number;
  count?: number;
  maxTimes?: unknown;
  matchData?: EngineToggleMatch;
}

/**
 * One toggle set entry in `g_EsoBuildToggledSetData`, keyed by the rule's
 * `nameId`. `valid` is set per calculation when the set is equipped with
 * enough pieces (and any rule requirement is met).
 */
export interface EngineToggledSetEntry {
  id?: string;
  setId?: string;
  displayName?: string;
  /** Set bonus text the toggle belongs to (the full bonus line). */
  desc?: string;
  /** The rule behind the toggle; `match` is the regex it matches in the desc. */
  matchData?: { match?: RegExp | null };
  valid?: boolean;
  enabled?: boolean;
  /** Stack count. Read from the UESP number input (a DOM mock returns 0 here). */
  count?: number;
  minTimes?: number;
  maxTimes?: number | null;
}

/** One slot of a weapon/skill bar in `g_EsoSkillBarData`. */
export interface EngineBarSlot {
  skillId: number;
  origSkillId: number;
  morphIndex: number;
  slotIndex: number;
}

/**
 * One passive skill record in `g_EsoPassiveSkillSnapshot` (written by
 * loader.ts at engine init from `g_SkillsData`).
 */
export interface EnginePassiveRecord {
  abilityId: number | string;
  name: string;
  baseName: string;
  rank: number;
  maxRank: number;
  skillLine: string;
  description: string;
  icon: string;
  raceType?: string;
  classType?: string;
  nextSkill?: number | string;
}

/** One Champion Point node entry written into `g_EsoCpData`. */
export interface EngineCpEntry {
  type?: string;
  id?: number;
  isUnlocked?: boolean;
  description?: string;
  name?: string;
}

/**
 * One contribution to an input stat, recorded by the engine in
 * `g_EsoInputStatSources` via `AddEsoInputStatSource`.
 */
export interface EngineStatSource {
  cp?: string;
  passive?: string;
  buff?: string;
  set?: string;
  item?: string;
  source?: string;
  abilityId?: number | string;
  value: number | string;
}

/**
 * Per-category input values returned by `GetEsoInputValues()`.
 * Field names match the engine's `inputValues` object.
 */
export interface EngineInputValues {
  Skill2?: Record<string, number>;
  CP?: Record<string, number>;
  Buff?: Record<string, number>;
  Skill?: Record<string, number>;
  Item?: Record<string, number>;
  Set?: Record<string, number>;
  Mundus?: Record<string, number>;
  Food?: Record<string, number>;
  SkillBonusSpellDmg?: Record<string, number>;
  SkillBonusWeaponDmg?: Record<string, number>;
  SkillLineSpellDmg?: Record<string, number>;
  SkillLineWeaponDmg?: Record<string, number>;
}

/** All engine globals the wrapper reads or writes. */
export interface UespEngineGlobals {
  g_EsoComputedStats?: Record<string, EngineStatEntry>;
  g_EsoBuildItemData: Record<string, Partial<UespItemApiData>>;
  g_EsoBuildEnchantData?: Record<string, { enchantDesc?: string; enchantName?: string }>;
  g_EsoBuildBuffData?: Record<string, EngineBuffEntry>;
  g_EsoBuildToggledSkillData?: Record<string, EngineToggleEntry>;
  g_EsoCpData: Record<string, EngineCpEntry>;
  g_EsoSkillBarData: [EngineBarSlot[], EngineBarSlot[]];
  g_EsoSkillPassiveData?: Record<string, { abilityId: number }>;
  g_EsoSkillActiveData?: Record<string, { abilityId: number }>;
  /** `window.g_EsoBuildSubclassData` — `Subclass1..3` / `SubclassSkillLine1..3`. */
  g_EsoBuildSubclassData?: Record<string, string>;
  _esoWrapperTwiceBornOverride?: boolean;
  g_EsoBuildRules?: { cp?: unknown };
  g_EsoCpSkills?: Record<
    string,
    { name?: string; skillType?: number | string; jumpPointDelta?: number | string }
  >;
  g_EsoCpSkillDesc?: Record<string, Record<string, string>>;
  g_EsoCpDisciplines?: Record<string, unknown>[];
  g_EsoCpClusterRoots?: Record<string, unknown>[];
  g_EsoCpLinks?: Record<string, number[]>;
  g_EsoPassiveSkillSnapshot?: Record<string, EnginePassiveRecord>;
  /** `window.g_SkillsData` — all skills, keyed by abilityId. */
  g_SkillsData?: Record<
    string,
    {
      abilityId?: string | number;
      name?: string;
      raceType?: string;
      isPassive?: string;
      /** Class name for class skills; empty string for every other skill group. */
      classType: string;
      skillLine: string;
      skillTypeName?: string;
    }
  >;
  /** `window.ESO_FREE_PASSIVES` — UESP's zero-skill-point list (armor bonuses/penalties, racial, craft, free actives). */
  ESO_FREE_PASSIVES?: Record<string, number>;
  g_EsoBuildActiveWeapon?: number;
  g_EsoBuildActiveAbilityBar?: number;
  UpdateEsoComputedStatsList_Real?: (keepSaveResults: null, noUpdate: boolean) => void;
  IsEsoBuildToggledSetEnabled: (setId: unknown) => boolean;
  UpdateEsoBuildToggledSetData?: (inputValues: EngineInputValues) => void;
  /** Initialized to `{}` when the UESP scripts load, so it is always present. */
  g_EsoBuildToggledSetData: Record<string, EngineToggledSetEntry>;
  GetEsoInputValues?: (mergeComputedStats: unknown) => EngineInputValues;
  g_EsoInputStatSources?: Record<string, EngineStatSource[]>;
}

/**
 * Returns the typed view of the engine globals on the current global scope.
 * Property lookups are lazy, so this is safe to call before or after the
 * engine scripts have been loaded.
 */
export function engineGlobals(): UespEngineGlobals {
  return globalThis as unknown as UespEngineGlobals;
}
