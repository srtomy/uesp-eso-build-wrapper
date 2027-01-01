import { calculateBuild, classSubclassData } from './calculator.js';
import { stopStatTermCapture, startStatTermCapture } from './env-setup.js';
import { engineGlobals } from './engine-globals.js';
import type { EngineInputValues, EngineStatEntry } from './engine-globals.js';
import type { BuildInput, ComputedStats, SubclassSlots } from './types.js';

// ---------------------------------------------------------------------------
// Debug types — they live here (not in types.ts) because they are internal to
// the diagnostic tool, not part of the lib's main surface.
// ---------------------------------------------------------------------------

/** One contribution to an input stat: which source (passive, CP, buff, set...) set it. */
export interface BuildDebugStatSource {
  name: string;
  abilityId?: number | string;
  value: number | string;
}

/** State of a single Champion Point node during the calculation. */
export interface BuildDebugCpNode {
  name: string;
  points: number;
  isUnlocked: boolean;
}

/** Per-category input values captured during the calculation (non-zero only). */
export interface BuildDebugInputValues {
  Skill2: Record<string, number>;
  CP: Record<string, number>;
  Buff: Record<string, number>;
  Skill: Record<string, number>;
  Item: Record<string, number>;
  Set: Record<string, number>;
  Mundus: Record<string, number>;
  Food: Record<string, number>;
  SkillBonusSpellDmg: Record<string, number>;
  SkillBonusWeaponDmg: Record<string, number>;
  SkillLineSpellDmg: Record<string, number>;
  SkillLineWeaponDmg: Record<string, number>;
}

/** One operand of a computed stat formula, as evaluated and rendered by the engine. */
export interface StatTermDetail {
  /**
   * Operand token from `stat.compute` (opaque, patch-volatile formula text).
   * Ex: `"220 * Level + 1000"`.
   */
  expression: string;
  /**
   * Engine-rendered term: prefix + formatted value, exactly as the UESP
   * "Detalhes" panel shows it. Ex: `"+7104"`, `"x1"`, `"-1"`.
   */
  text: string;
  /** Leading operator the engine renders before the value. */
  prefix: '' | '+' | '-' | 'x';
  /**
   * Numeric value parsed from `text`; `null` when not a finite number.
   * Inherits the engine's 3-decimal display precision (non-integers are
   * rendered with `toFixed(3)` before reaching the panel text).
   */
  value: number | null;
}

/**
 * Decomposition of one computed stat, mirroring the UESP "Detalhes" panel.
 *
 * Diagnostic only: the terms are the formula's operands **in order**, not a
 * step-by-step fold — products, rounding after `*` and min/max caps happen
 * inside the engine, so summing the terms does not reproduce `value`.
 */
export interface StatDetail {
  /**
   * Final stat value — mirrors `computedStats[statId]` when the engine value
   * is numeric (including `NaN` from a failed dependency cascading through
   * `eval`); the engine uses `"ERR"` when the formula itself fails (that key
   * is omitted from `computedStats`). Other non-numeric leftovers normalize
   * to `"ERR"`.
   */
  value: number | 'ERR';
  /**
   * Pre-cap value (after rounding, before min/max); `null` when
   * `value === 'ERR'`. The engine never assigns `preCapValue` on its error
   * path, so the wrapper derives this per call instead of trusting the
   * global's leftover `0`/stale value. May be `NaN` on a cascaded failure.
   */
  preCapValue: number | null;
  /** Operands in `stat.compute` order (operators are not listed). */
  terms: StatTermDetail[];
}

export interface BuildDebugInfo {
  /** All computed stats (same as raw in ComputedStats). */
  computedStats: Record<string, number>;
  /** Input values by category, filtered to non-zero (except SkillBonus/SkillLine). */
  inputValues: BuildDebugInputValues;
  /** CP node state: which were active (isUnlocked) and with how many points. */
  cpNodes: Record<string, BuildDebugCpNode>;
  /**
   * Sources of each input stat: recorded by the engine during GetEsoInputValues.
   * Useful for tracing where an unexpected value comes from (e.g. which passive set SkillBonusSpellDmg.Flame).
   */
  statSources: Record<string, BuildDebugStatSource[]>;
  /**
   * The character's three class skill lines by semantic slot, read back from
   * `g_EsoBuildSubclassData`: swapped entries as injected (including one
   * routed through the never-filled Class Mastery field), base entries
   * carrying the original line of each position.
   */
  subclasses: SubclassSlots;
  /**
   * Per-stat formula breakdown captured from the engine — one entry per
   * `g_EsoComputedStats` stat, keyed by the same `statId` used in
   * `computedStats` and `listComputedStatMeta()`.
   *
   * Diagnostic and **patch-volatile**: `stat.compute` tokens are upstream
   * formula internals that change between ESO patches. When no operand text
   * was captured for a stat, `terms` degrades to `[]`.
   */
  statDetails: Record<string, StatDetail>;
}

/**
 * Reads the injected subclass state from `g_EsoBuildSubclassData` and
 * converts it back to the semantic slots: the full three-slot picture of the
 * character's class lines. A slot whose engine field is empty (a base slot)
 * maps back to the original line of that position as an explicit base entry.
 */
function readSubclasses(characterClass: string): SubclassSlots {
  const data = engineGlobals().g_EsoBuildSubclassData ?? {};
  const own = classSubclassData(characterClass);
  const result: SubclassSlots = {};
  if (!own) return result;
  for (let i = 0; i < own.realLines.length; i++) {
    const slot = `slot${i + 1}` as 'slot1' | 'slot2' | 'slot3';
    const ownLine = own.realLines[i];
    const fullIndex = own.fullLines.indexOf(ownLine) + 1;
    const field = fullIndex <= 3 ? fullIndex : own.classMasteryIndex;
    const fromClass = data[`Subclass${field}`];
    const skillLine = data[`SubclassSkillLine${field}`];
    result[slot] =
      fromClass && skillLine
        ? { fromClass, skillLine }
        : { fromClass: characterClass, skillLine: ownLine };
  }
  return result;
}

function pickNonZero(obj: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  if (!obj || typeof obj !== 'object') return out;
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === 'number' && v !== 0) out[k] = v;
  }
  return out;
}

/** RPN operators in `stat.compute`; every other token is an operand. */
const COMPUTE_OPERATORS = new Set(['*', '+', '-']);

/**
 * Splits an engine-rendered term into its display prefix and numeric part,
 * mirroring UpdateEsoComputedStat's prefix rule (esoEditBuild.js:4631-4634):
 * the prefix rendered by the engine depends on the next token in `compute` —
 * `+` only for non-negative operands followed by `+`, `-` for subtraction
 * terms, `x` for multiplier operands. A negative operand followed by `+` keeps
 * `prefix: ''` and a negative numeric string (e.g. text `"-5"` → value `-5`).
 */
function splitTermPrefix(
  text: string,
  nextToken: string | undefined,
): { prefix: StatTermDetail['prefix']; numeric: string } {
  if (nextToken === '*') {
    return text.startsWith('x')
      ? { prefix: 'x', numeric: text.slice(1) }
      : { prefix: '', numeric: text };
  }
  if (nextToken === '-') {
    return text.startsWith('-')
      ? { prefix: '-', numeric: text.slice(1) }
      : { prefix: '', numeric: text };
  }
  if (nextToken === '+' && text.startsWith('+')) {
    return { prefix: '+', numeric: text.slice(1) };
  }
  return { prefix: '', numeric: text };
}

/**
 * Pairs each operand of `stat.compute` with the text the engine rendered for
 * it (capture map is keyed by operand ordinal, as UpdateEsoComputedStat only
 * increments its compute index for non-operator tokens). Returns `[]` when no
 * operand text was captured at all; partial captures keep the missing
 * operands with `text: ''` and `value: null`.
 */
function buildStatTerms(
  compute: string[] | undefined,
  captured: Map<number, string> | undefined,
): StatTermDetail[] {
  if (!Array.isArray(compute) || !captured || captured.size === 0) return [];

  const terms: StatTermDetail[] = [];
  let operandOrdinal = 0;
  for (let i = 0; i < compute.length; i++) {
    const expression = compute[i];
    if (COMPUTE_OPERATORS.has(expression)) continue;

    const rawText = captured.get(operandOrdinal);
    operandOrdinal++;
    if (rawText === undefined) {
      terms.push({ expression, text: '', prefix: '', value: null });
      continue;
    }

    const { prefix, numeric } = splitTermPrefix(rawText, compute[i + 1]);
    const parsed = numeric === '' ? Number.NaN : Number(numeric);
    terms.push({
      expression,
      text: rawText,
      prefix,
      value: Number.isFinite(parsed) ? parsed : null,
    });
  }
  return terms;
}

/** Builds `BuildDebugInfo.statDetails` from the engine stats and captured texts. */
function buildStatDetails(
  stats: Record<string, EngineStatEntry>,
  capturedTerms: Map<string, Map<number, string>>,
): Record<string, StatDetail> {
  const details: Record<string, StatDetail> = {};
  for (const [statId, stat] of Object.entries(stats)) {
    if (!stat || typeof stat !== 'object') continue;
    const rawValue = stat.value;
    const value: StatDetail['value'] =
      typeof rawValue === 'number' || rawValue === 'ERR' ? rawValue : 'ERR';
    const preCapValue =
      value === 'ERR' ? null : typeof stat.preCapValue === 'number' ? stat.preCapValue : null;
    details[statId] = {
      value,
      preCapValue,
      terms: buildStatTerms(stat.compute, capturedTerms.get(statId)),
    };
  }
  return details;
}

/**
 * Runs calculateBuild and returns detailed diagnostic information about the engine state.
 * Useful for debugging discrepancies between expected and computed stats.
 *
 * Captures:
 * - `computedStats`: all computed stat values (same as `result.raw`)
 * - `inputValues`: per-category input values used during computation (non-zero only,
 *   except SkillBonus/SkillLine which are always included for easier inspection)
 * - `cpNodes`: CP node state (name, points, isUnlocked)
 * - `statSources`: per-stat source log — which passive/CP/buff set each value;
 *   useful for tracing where an unexpected value comes from
 * - `statDetails`: per-stat formula breakdown (operands as the engine renders them)
 *
 * Why the monkey-patch on GetEsoInputValues:
 * Calling GetEsoInputValues() a second time after calculateBuild() gives incorrect
 * results because g_EsoComputedStats already holds the first round's values, and some
 * passive rules read them indirectly. The patch captures the exact inputValues used
 * in the calculation, without re-running it.
 *
 * Must be called after initEsoEngineFromData().
 */
export function debugBuild(input: BuildInput): BuildDebugInfo {
  const g = engineGlobals();

  let capturedIv: EngineInputValues | null = null;
  const origGetInputValues = g.GetEsoInputValues;

  if (typeof origGetInputValues === 'function') {
    g.GetEsoInputValues = function (mergeComputedStats: unknown) {
      const iv = origGetInputValues.call(this, mergeComputedStats);
      capturedIv = iv;
      return iv;
    };
  }

  // Capture the per-operand texts UpdateEsoComputedStat writes to the stat
  // elements during the calculation (no formula evaluation in the wrapper).
  let capturedTerms: Map<string, Map<number, string>> = new Map();
  startStatTermCapture();

  let stats: ComputedStats;
  try {
    stats = calculateBuild(input).stats;
  } finally {
    capturedTerms = stopStatTermCapture();
    if (typeof origGetInputValues === 'function') g.GetEsoInputValues = origGetInputValues;
  }

  const iv: EngineInputValues = capturedIv ?? {};

  // CP node states — read g_EsoCpData which is still populated from calculateBuild
  const cpNodes: Record<string, BuildDebugCpNode> = {};
  const cpDataGlobal = g.g_EsoCpData ?? {};
  const cpSkills = g.g_EsoCpSkills ?? {};
  for (const [nodeId, cpData] of Object.entries(cpDataGlobal)) {
    if (!cpData || cpData.type !== 'skill') continue;
    // Skip the name aliases created for engine lookups (esocp_simple.js:63
    // parity in calculator.ts): they point to the same entry as the numeric key.
    if (!/^\d+$/.test(nodeId)) continue;
    // g_EsoCpData does not store points — read from the original input, which
    // may key the node by abilityId or by name.
    const inputNode =
      input.championPointNodes?.[nodeId] ?? input.championPointNodes?.[cpData.name ?? ''];
    cpNodes[nodeId] = {
      name: cpData.name ?? cpSkills[nodeId]?.name ?? `CP_${nodeId}`,
      points: Number(inputNode?.points ?? 0),
      isUnlocked: cpData.isUnlocked === true,
    };
  }

  // Stat sources — populated by the engine in AddEsoInputStatSource during GetEsoInputValues
  const statSources: Record<string, BuildDebugStatSource[]> = {};
  const rawSources = g.g_EsoInputStatSources ?? {};
  for (const [statId, sources] of Object.entries(rawSources)) {
    statSources[statId] = sources.map((s) => ({
      name: s.cp ?? s.passive ?? s.buff ?? s.source ?? 'unknown',
      abilityId: s.abilityId,
      value: s.value,
    }));
  }

  // calculateBuild() succeeded, so g_EsoComputedStats was initialized by it.
  const statDetails = buildStatDetails(g.g_EsoComputedStats!, capturedTerms);

  return {
    computedStats: stats.raw,
    statDetails,
    inputValues: {
      Skill2: pickNonZero(iv.Skill2 ?? {}),
      CP: pickNonZero(iv.CP ?? {}),
      Buff: pickNonZero(iv.Buff ?? {}),
      Skill: pickNonZero(iv.Skill ?? {}),
      Item: pickNonZero(iv.Item ?? {}),
      Set: pickNonZero(iv.Set ?? {}),
      Mundus: pickNonZero(iv.Mundus ?? {}),
      Food: pickNonZero(iv.Food ?? {}),
      SkillBonusSpellDmg: { ...(iv.SkillBonusSpellDmg ?? {}) },
      SkillBonusWeaponDmg: { ...(iv.SkillBonusWeaponDmg ?? {}) },
      SkillLineSpellDmg: { ...(iv.SkillLineSpellDmg ?? {}) },
      SkillLineWeaponDmg: { ...(iv.SkillLineWeaponDmg ?? {}) },
    },
    cpNodes,
    statSources,
    subclasses: readSubclasses(input.character.class),
  };
}
