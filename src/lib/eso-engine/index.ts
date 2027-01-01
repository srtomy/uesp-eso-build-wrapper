/**
 * uesp-eso-build-wrapper — Public API
 *
 * A Node.js wrapper around the UESP ESO Build Editor math engine.
 * Calculates Elder Scrolls Online Computed Character Statistics
 * (Health, Magicka, Stamina, mitigation, crit, regeneration, etc.)
 * using UESP's own formulas — no reimplementation needed.
 *
 * QUICK START:
 * ```ts
 * import { initEsoEngineFromData, calculateBuild } from 'uesp-eso-build-wrapper';
 *
 * // The game data ships with the package — no setup needed
 * initEsoEngineFromData();
 *
 * const { stats, setToggles } = calculateBuild({
 *   character: {
 *     race: 'High Elf',
 *     class: 'Sorcerer',
 *     level: 50,
 *     attributes: { health: 0, magicka: 64, stamina: 0 },
 *   },
 *   items: {
 *     // Any object matching UespItemApiData (itemId, type, trait, quality, …)
 *     Chest: myItemPayload,
 *   },
 * });
 *
 * console.log(stats.Magicka, stats.SpellDamage, setToggles);
 * ```
 *
 * UPDATING FORMULAS after a new ESO patch:
 *   1. In vendor/uesp-esochardata/, run: git fetch origin && git merge origin/master
 *   2. Refresh vendor/uesp-data/uesp-game-data.json for the new patch
 *      (this repo never fetches from UESP — the file is a committed artifact)
 *   3. Commit vendor/uesp-data/uesp-game-data.json
 *   4. Run tests: npm test
 */

import * as path from 'path';
import { setupNodeEnvironment } from './env-setup.js';
import { loadUespEngine, resetEngineLoader } from './loader.js';
import { calculateBuild, cacheStatObjects } from './calculator.js';
import { loadInitData } from './game-data.js';
import type { UespInitData } from './types.js';

export type {
  BuildInput,
  BuffInfo,
  BuffEffect,
  BuffGroup,
  PassiveSkillInfo,
  ToggleSkillInfo,
  ToggleSkillInput,
  ComputedStats,
  ComputedStatMeta,
  BuildCalculationResult,
  SetToggle,
  SubclassSlot,
  SubclassSlots,
  ClassMasteryChoice,
  ClassSkillLineInfo,
  UespItemApiData,
  EquipSlot,
  UespInitData,
  ChampionPointNode,
  SkillSlot,
  CpDiscipline,
  CpNode,
  CpLink,
  CpCluster,
  CpTree,
} from './types.js';
export {
  calculateBuild,
  listAvailableBuffs,
  listRacialPassives,
  listClassPassives,
  listInherentPassives,
  listPassivesBySkillLine,
  listAvailableSkillLines,
  listAvailableToggleSkills,
  listClassSkillLines,
  listClassMasteryPassives,
  listComputedStatMeta,
} from './calculator.js';
export { getCpTree, buildCpTree, resetCpTreeCache } from './cp-tree.js';
export type { CpTreeSource } from './cp-tree.js';
export {
  buildCpLinks,
  buildCpParentMap,
  computePurchaseableNodes,
  isCpNodePurchaseable,
  createCpGate,
} from './cp-gate.js';
export type { CpGate, CpGateNode, CpRawLink } from './cp-gate.js';
export { debugBuild } from './debug.js';
export type {
  BuildDebugInfo,
  BuildDebugInputValues,
  BuildDebugCpNode,
  BuildDebugStatSource,
  StatDetail,
  StatTermDetail,
} from './debug.js';
export { loadInitData };

let initialized = false;

/** Options for {@link initEsoEngineFromData}. */
export interface EsoEngineFromDataOptions {
  /**
   * Parsed UESP game data (formulas, buffs, CP rules, skills...).
   * When omitted, the bundled artifact is loaded via {@link loadInitData}.
   */
  initData?: UespInitData;
}

/**
 * Initializes the UESP math engine.
 *
 * **Must be called once** before `calculateBuild()` or `debugBuild()`.
 * Subsequent calls are no-ops — the engine loads exactly once per process.
 *
 * With no arguments it uses the game data that ships with the package
 * (`vendor/uesp-data/uesp-game-data.json`, loaded via {@link loadInitData}).
 * Pass `initData` to initialize from your own artifact instead — a pinned or
 * patched version, or data from a database.
 *
 * @param options - Optional {@link EsoEngineFromDataOptions}. Omit it to use the bundled game data.
 * @throws If the vendor UESP scripts or the bundled game-data artifact cannot be read from the package.
 *
 * @example
 * ```ts
 * import { initEsoEngineFromData } from 'uesp-eso-build-wrapper';
 *
 * initEsoEngineFromData(); // bundled game data
 * ```
 *
 * @example
 * ```ts
 * import { initEsoEngineFromData, loadInitData } from 'uesp-eso-build-wrapper';
 *
 * // Explicit: pass the bundled artifact yourself (e.g. to inspect `_meta`)
 * initEsoEngineFromData({ initData: loadInitData() });
 * ```
 */
export function initEsoEngineFromData({ initData }: EsoEngineFromDataOptions = {}): void {
  if (initialized) return;
  const resolvedInitData = initData ?? loadInitData();
  const pkgRoot = path.resolve(import.meta.dirname, '../../..');
  const resourcesPath = path.join(pkgRoot, 'vendor/uesp-esochardata/resources');
  setupNodeEnvironment();
  loadUespEngine(resourcesPath, resolvedInitData);
  cacheStatObjects();
  initialized = true;
}

/**
 * Resets initialization state.
 * @internal For testing only — not part of the public API.
 */
export function resetEngine(): void {
  initialized = false;
  resetEngineLoader();
}

export { calculateBuild as default };
