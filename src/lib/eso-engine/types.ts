/**
 * Public types for uesp-eso-build-wrapper.
 *
 * DATA FLOW:
 * 1. Your application supplies item payloads in the UespItemApiData shape
 *    (plain data; any source — your database, cached exports, fixtures).
 * 2. Pass the object directly to BuildInput.items[slot].
 * 3. Call calculateBuild(input) — the library injects everything into the UESP engine
 *    and returns the computed stats.
 *
 * UPDATING AFTER A NEW PATCH (when ZeniMax releases a new DLC):
 *   1. In vendor/uesp-esochardata/, run:
 *      git fetch origin && git merge origin/master
 *   2. Refresh vendor/uesp-data/uesp-game-data.json for the new patch
 *      (this repo never fetches from UESP — the file is a committed artifact)
 *   3. Commit vendor/uesp-data/uesp-game-data.json
 *   4. Run tests: npm test
 */

// ---------------------------------------------------------------------------
// Buff catalog — returned by listAvailableBuffs()
// ---------------------------------------------------------------------------

/** Buff group, matching the UESP UI tabs. */
export type BuffGroup =
  | 'Major'
  | 'Minor'
  | 'Set'
  | 'Target'
  | 'Skill'
  | 'Potion'
  | 'Poison'
  | 'Cyrodiil'
  | 'Other'
  | (string & {});

/** A single buff effect on a stat. */
export interface BuffEffect {
  /** Affected stat ID. Ex: "SpellCrit", "WeaponDamage", "CritDamage" */
  statId: string;
  /** Numeric effect value (already in the stat's unit). */
  value: number;
  /**
   * UESP display type.
   * "%" → value is in percentage points (e.g. 20 = 20%, i.e. 0.2 on the final stat).
   * "" → absolute value in the same unit system as the stat.
   */
  display: string;
}

/** Info about a buff available in the engine catalog. */
export interface BuffInfo {
  /** Exact name to pass in `activeBuffs`. Ex: "Major Prophecy" */
  name: string;
  /** Buff group — matches the UESP interface tabs. */
  group: BuffGroup;
  /** Relative icon URL on UESP. Ex: "/esoui/art/icons/ability_debuff_major_cowardice.png" */
  icon: string;
  /** Effects on stats when enabled. */
  effects: BuffEffect[];
  /** True if this buff is a toggle (can be switched on/off in the tab). */
  isToggle: boolean;
  /** True if this buff is visible in the UESP buff tab. */
  isVisible: boolean;
}

/** One passive skill at a specific rank, as returned by the `list*Passives()` catalog functions. */
export interface PassiveSkillInfo {
  abilityId: number;
  name: string;
  baseName: string;
  rank: number;
  maxRank: number;
  skillLine: string;
  description: string;
  icon: string;
}

/** One toggle skill from the UESP toggle tab, as returned by listAvailableToggleSkills(). */
export interface ToggleSkillInfo {
  name: string;
  displayName: string;
  isPassive: boolean;
  requiresCyrodiil: boolean;
  baseSkillId: string;
  maxTimes: number | null;
  effects: BuffEffect[];
}

/**
 * A toggle skill to enable, with an optional stack count.
 * Use this form in BuildInput.toggleSkills for toggles with `maxTimes`
 * (e.g. Grim Focus, Amplitude, Undeath).
 */
export interface ToggleSkillInput {
  /** Toggle name, as returned by listAvailableToggleSkills(). */
  name: string;
  /**
   * Stack count fed to the engine (`toggleData.count`).
   * Only meaningful for toggles with `maxTimes`; for those without it the
   * value is ignored by the engine. Defaults to 0 when omitted (the engine's
   * own default). Values above `maxTimes` are clamped, matching the UESP UI.
   */
  count?: number;
}

/**
 * Item data in the UESP editor's item payload shape.
 * Pass the object straight into BuildInput.items[slot] — no transformation needed.
 * Every field is a string, exactly as the editor's item payloads carry them.
 */
export interface UespItemApiData {
  itemId: string;
  name?: string;
  armorRating?: string; // Armor value (e.g. "1234")
  weaponPower?: string; // Weapon damage
  armorType?: string; // 0=none, 1=light, 2=medium, 3=heavy
  weaponType?: string; // 0=none, 1=axe1h, 4=sword2h, 8=bow, 12=flamestaf, etc.
  type?: string;
  equipType?: string;
  trait?: string;
  traitDesc?: string; // "Increases Critical Resistance by 47..."
  enchantId?: string;
  enchantName?: string;
  enchantDesc?: string; // "Adds 70 Maximum Stamina."
  internalLevel?: string;
  internalSubtype?: string;
  setId?: string;
  setName?: string;
  setBonusCount?: string;
  setMaxEquipCount?: string;
  setBonusCount1?: string;
  setBonusCount2?: string;
  setBonusCount3?: string;
  setBonusCount4?: string;
  setBonusCount5?: string;
  setBonusCount6?: string;
  setBonusCount7?: string;
  setBonusCount8?: string;
  setBonusCount9?: string;
  setBonusCount10?: string;
  setBonusCount11?: string;
  setBonusCount12?: string;
  setBonusDesc1?: string;
  setBonusDesc2?: string;
  setBonusDesc3?: string;
  setBonusDesc4?: string;
  setBonusDesc5?: string;
  setBonusDesc6?: string;
  setBonusDesc7?: string;
  setBonusDesc8?: string;
  setBonusDesc9?: string;
  setBonusDesc10?: string;
  setBonusDesc11?: string;
  setBonusDesc12?: string;
  abilityDesc?: string;
  link?: string;
  [key: string]: string | undefined; // extra API fields
}

// ---------------------------------------------------------------------------
// Valid equipment slots in the UESP engine
// ---------------------------------------------------------------------------
// Food slot: use `abilityDesc` to apply food/drink buffs.
// The engine matches the text against buildRules.abilitydesc (17 rules) — see examples:
//   { itemId: '23274', type: '4', abilityDesc: 'Increase Max Health by 3094 and Max Magicka by 2856. Magicka Recovery by 315.' }
// Rules match "Max Health by N", "Max Magicka by N", "Magicka Recovery by N", etc.

/** Equipment slots accepted by BuildInput.items. */
export type EquipSlot =
  | 'Head'
  | 'Shoulders'
  | 'Chest'
  | 'Hands'
  | 'Legs'
  | 'Waist'
  | 'Feet'
  | 'Neck'
  | 'Ring1'
  | 'Ring2'
  | 'MainHand1'
  | 'OffHand1'
  | 'MainHand2'
  | 'OffHand2'
  | 'Poison1'
  | 'Poison2'
  | 'Food'
  | 'Potion';

// ---------------------------------------------------------------------------
// Skill bar
// ---------------------------------------------------------------------------
/** One skill slotted on an action bar (BuildInput.skillBars). */
export interface SkillSlot {
  /**
   * Lookup key in g_EsoSkillActiveData — matches origSkillId in the Build Editor DOM
   * (base/unmorphed skill ID). For morph-less skills it equals morphSkillId.
   */
  skillId: number;
  /**
   * Ability ID of the current morph (specific rank). Used as a key into g_SkillsData and in
   * GetEsoSkillDescription to get the correct description with the slotted morph's bonuses.
   * If absent, the engine uses skillId (for morph-less skills).
   */
  morphSkillId?: number;
  /**
   * Morph index: 0 = base, 1 = first morph, 2 = second morph.
   * @default 0
   */
  morphIndex?: 0 | 1 | 2;
}

// ---------------------------------------------------------------------------
// Champion Points node
// ---------------------------------------------------------------------------
/** One Champion Point node in BuildInput.championPointNodes. */
export interface ChampionPointNode {
  /**
   * Points invested in this node.
   * Used to auto-resolve the description via g_EsoCpSkillDesc[nodeId][points].
   * Required on the new path (when buildRules.cp is loaded).
   */
  points?: number;
  /**
   * Node description override (optional).
   * If not provided, the description is auto-resolved via g_EsoCpSkillDesc.
   * Ex: "Grants 1 Max Magicka per stage. Current bonus: 1000"
   */
  description?: string;
  /**
   * Numeric or percentage value of the current bonus.
   * Legacy format for when buildRules.cp is unavailable.
   * Ex: 1000  or  "10%"
   */
  currentBonus?: number | string;
  /**
   * Whether the node's effect applies.
   * `false` = node has points but is not active (unslotted slottable nodes,
   * or below the first stage).
   *
   * When absent, it is derived from the node metadata and its points:
   * `points >= jumpPointDelta` for passives (`skillType === 0`); for slottable
   * nodes (`skillType 1/2`) it defaults to `false`, since the wrapper cannot
   * know whether the node is on the Champion bar. Pass it explicitly when the
   * node is slotted.
   */
  isUnlocked?: boolean;
}

// ---------------------------------------------------------------------------
// Champion Points tree (cp2* tables)
// ---------------------------------------------------------------------------
/** One CP discipline (cp2Disciplines). */
export interface CpDiscipline {
  disciplineIndex: number;
  disciplineId: number;
  name: string;
  discType: number;
  numSkills: number;
}

/** One CP node (cp2Skills) with the directed parent relationship resolved. */
export interface CpNode {
  abilityId: number;
  skillId: number;
  name: string;
  disciplineIndex: number;
  skillType: number;
  maxPoints: number;
  jumpPoints: number[];
  jumpPointDelta: number;
  isRoot: boolean;
  isClusterRoot: boolean;
  /** Parent abilityIds, derived by BFS from the roots over the link graph. */
  parentIds: number[];
  /** Distance from the nearest root in the link graph. */
  depth: number;
  x: number;
  y: number;
}

/** One CP link (cp2SkillLinks), in `skillId` space, for rendering the tree. */
export interface CpLink {
  parentSkillId: number;
  skillId: number;
}

/** One CP cluster root (cp2ClusterRoots). */
export interface CpCluster {
  skillId: number;
  name: string;
  skills: number[];
  disciplineIndex: number;
  texture: string;
}

/**
 * Full Champion Points tree consumed by the editor UI and the CP gate.
 * Returned by {@link getCpTree} and derived from `cpSkillsData` +
 * `cpSkillDescData` + `cpDisciplinesData` + `cpClusterRootsData` + `cpLinksData`.
 */
export interface CpTree {
  disciplines: CpDiscipline[];
  nodes: CpNode[];
  links: CpLink[];
  clusters: CpCluster[];
  /** abilityId → description indexed by invested points. */
  descriptions: Record<number, string[]>;
}

// ---------------------------------------------------------------------------
// Subclassing (Update 44+) — input types
// ---------------------------------------------------------------------------

/**
 * One of the character's three class skill lines (Update 44+) as declared in
 * `BuildInput.character.subclasses`.
 *
 * The entry is a **base** (the original line of that slot position stays)
 * when `fromClass` is the character's own class, or a **swapped** line (a
 * subclass) when `fromClass` is any other class.
 */
export interface SubclassSlot {
  /**
   * Class the slot's skill line comes from: the character's own class for a
   * base entry, or a different class for a subclassed line. Ex: "Sorcerer"
   */
  fromClass: string;
  /**
   * Skill line now occupying the slot. For a base entry: must be the original
   * line at this slot position (see {@link SubclassSlots}). For a swapped
   * entry: must belong to `fromClass` and cannot be `Class Mastery`.
   * Ex: "Dark Magic"
   */
  skillLine: string;
}

/**
 * The character's three class skill lines by semantic subclass slot (1–3).
 *
 * Slot N is the N-th **real** class skill line in alphabetical order,
 * **excluding `Class Mastery`** — e.g. Dragonknight: slot1 = Ardent Flame,
 * slot2 = Draconic Power, slot3 = Earthen Heart. `Class Mastery` is a
 * separate system (`BuildInput.character.classMastery`): it never occupies a
 * slot and can never be a subclass target.
 *
 * The canonical form (used by the build editor) fills all three slots: each
 * is either a base entry (`fromClass` = the character's own class, carrying
 * the original line of that position) or a swapped entry with a line from
 * another class. Omitting a slot or passing `null` also means the original
 * line stays (terse form — the engine sees the same thing).
 *
 * Rules: at most **2** of the 3 slots may be swapped (at least one original
 * line must remain); the same source class cannot be swapped in twice; and
 * **at least one swapped slot disables the Class Mastery system** (game
 * rule: Class Mastery requires "Not using the Subclassing system").
 *
 * The slot numbers are a wrapper-side semantic — they do NOT map 1:1 to the
 * UESP `SubclassN` fields. Internally the wrapper translates each swapped
 * slot to the UESP field of the replaced line; when the replaced line is the
 * alphabetically-last class line (UESP index 4 — a line with no
 * `SubclassN` field upstream), its name rides the never-filled Class Mastery
 * field. Use `listClassSkillLines(className)` to see the line of each slot.
 */
export interface SubclassSlots {
  slot1?: SubclassSlot | null;
  slot2?: SubclassSlot | null;
  slot3?: SubclassSlot | null;
}

/**
 * One class skill line and the semantic subclass slot it occupies — returned
 * by `listClassSkillLines()`.
 */
export interface ClassSkillLineInfo {
  /** Class skill line name. Ex: "Ardent Flame" */
  skillLine: string;
  /**
   * Semantic subclass slot (1–3): the `slotN` key of
   * `BuildInput.character.subclasses` that replaces this line. Slots number
   * the three real class lines in alphabetical order, excluding
   * `Class Mastery` — every line of every class has a slot.
   */
  subclassSlot: 1 | 2 | 3;
}

/**
 * The character's Class Mastery picks (Update 44+) — a system parallel to
 * subclassing, declared via `BuildInput.character.classMastery`.
 *
 * Game rules enforced by the wrapper: Class Mastery **requires no
 * subclassing** — declaring it alongside any swapped slot in
 * `character.subclasses` is rejected (with any content, even no picks); the
 * picks are declared here only (a Class Mastery passive id in
 * `passiveSkills` is a contract error); and at most **2 of the class's 5**
 * Class Mastery passives can be picked. The level-50 prerequisite on the
 * three class lines is always satisfied in a build editor (CP160) and is not
 * validated.
 */
export interface ClassMasteryChoice {
  /**
   * Ability IDs of the chosen Class Mastery passives — at most 2, without
   * repetition, all from the character's own class. See
   * `listClassMasteryPassives(class)` for the five options.
   */
  passives: number[];
}

// ---------------------------------------------------------------------------
// Input for the calculateBuild() function
// ---------------------------------------------------------------------------
/**
 * Complete input for calculateBuild(): character sheet plus everything the
 * character "has" — items, Champion Points, buffs, toggle skills, skill bars
 * and passives.
 *
 * Only `character` is required; everything else is optional and starts empty.
 * Each calculateBuild() call starts from a clean state — inputs never bleed
 * between calls.
 */
export interface BuildInput {
  character: {
    /** Race. Ex: "High Elf", "Nord", "Breton", "Khajiit", "Dark Elf" */
    race: string;
    /** Class. Ex: "Sorcerer", "Dragonknight", "Nightblade", "Templar" */
    class: string;
    /** Character level: 1–50 */
    level: number;
    /** Distributed attribute points (max 64 each, 64 total) */
    attributes: {
      health: number;
      magicka: number;
      stamina: number;
    };
    /** Active Mundus Stone. Ex: "The Thief", "The Apprentice" */
    mundusStone?: string;
    /**
     * Second active Mundus Stone.
     * Requires the "Twice-Born Star" set (5 pieces equipped).
     * Ex: "The Apprentice"
     */
    mundusStone2?: string;
    /** Enables Battle Spirit (Cyrodiil PvP mode) */
    cyrodiil?: boolean;
    /** Vampire stage: 0–4 */
    vampireStage?: number;
    /** Werewolf stage: 0 or 1 */
    werewolfStage?: number;
    /** Total Champion Points (0–3600). Detailed distribution via cpData. */
    championPoints?: number;
    /** Rules version: "Live" (default) or "PTS" */
    rulesVersion?: string;
    /**
     * The character's three class skill lines by semantic subclass slot
     * (Update 44+). At most 2 swapped entries (a swap is any entry whose
     * `fromClass` is not the character's own class); the other slots keep
     * their original lines. See {@link SubclassSlots} for the slot semantics
     * and `listClassSkillLines()` for the line of each slot.
     */
    subclasses?: SubclassSlots;
    /**
     * Class Mastery picks (Update 44+): at most 2 of the class's 5 Class
     * Mastery passives. Mutually exclusive with any swapped subclass slot
     * (game rule: Class Mastery requires "Not using the Subclassing system").
     * See {@link ClassMasteryChoice} and `listClassMasteryPassives(class)`.
     */
    classMastery?: ClassMasteryChoice;
  };
  /**
   * Equipped items. Pass a `UespItemApiData` payload per slot.
   * One payload exists per level/quality variant — pass the variant that
   * matches your build.
   */
  items?: Partial<Record<EquipSlot, UespItemApiData>>;
  /**
   * Unlocked Champion Points 2 nodes.
   * Key: numeric node ID (ESO_CPEFFECT_MATCHES rule ID or legacy abilityId).
   *
   * Preferred format (when buildRules.cp is loaded):
   *   description: full node text matching the CP rule regex.
   *   Ex: { 38750: { description: "Grants 1 Max Magicka per stage. Current bonus: 1000" } }
   *
   * Legacy format (when buildRules.cp is unavailable):
   *   currentBonus: value of "Current bonus: X" or "Current value: X%"
   *   Ex: { 141744: { currentBonus: 1000 } }
   *
   * Requires character.championPoints > 0.
   */
  championPointNodes?: Record<string | number, ChampionPointNode>;
  /**
   * Exact names of active buffs (enabled for the calculation).
   * Ex: ["Minor Slayer", "Major Prophecy", "Major Savagery"]
   * Uses the same name as in UESP's g_EsoBuildBuffData.
   */
  activeBuffs?: string[];
  /**
   * Toggle skills to enable, optionally with a stack count.
   * Ex: ["Emperor", { name: "Grim Focus", count: 5 }]
   * Uses the same name as in UESP's g_EsoBuildToggledSkillData.
   *
   * Toggles with `maxTimes` need `count > 0` to apply their effect; passing the
   * plain name leaves the count at 0 and the engine discards the effect.
   * See listAvailableToggleSkills() for the names and their `maxTimes`.
   */
  toggleSkills?: (string | ToggleSkillInput)[];
  /**
   * Skills slotted on the character's action bars (max 6 per bar).
   *
   * Slotted skills enable skill line passives (e.g. Destruction Staff passives
   * only apply if a skill from that line is on the bar).
   * Also affects conditional set bonuses like "Adds N damage to your Class abilities".
   *
   * @example
   * ```ts
   * skillBars: {
   *   bar1: [
   *     { skillId: 28807, morphIndex: 2 }, // Crystal Fragments (morph 2)
   *     { skillId: 24322 },                 // Mages' Fury (base)
   *   ],
   *   bar2: [
   *     { skillId: 29073, morphIndex: 1 }, // Boundless Storm (morph 1)
   *   ],
   * }
   * ```
   */
  skillBars?: {
    bar1?: SkillSlot[];
    bar2?: SkillSlot[];
  };
  /**
   * Which weapon bar is active for the calculation.
   * Affects which MainHand/OffHand items count for set bonuses and enchants.
   * - `1` = main bar (MainHand1 / OffHand1) — default
   * - `2` = secondary bar (MainHand2 / OffHand2)
   *
   * @default 1
   */
  activeWeaponBar?: 1 | 2;
  /**
   * Ability IDs of the passive skills the character has unlocked.
   * The engine automatically applies each passive's effect via regex on the
   * description text (ESO_PASSIVEEFFECT_MATCHES).
   *
   * Requires g_SkillsData to contain the skill data (present in the committed
   * uesp-game-data.json artifact).
   *
   * IDs match the `abilityId` column in the UESP database.
   * Example: High Elf's "Highborn" passive has abilityId 45284.
   */
  passiveSkills?: number[];
  /**
   * When true, automatically injects the highest-rank racial passives for
   * character.race (in addition to any explicit passiveSkills).
   *
   * Mirrors the UESP "Auto Purchase Racial Passives" checkbox — class passives
   * must be passed explicitly via passiveSkills or listClassPassives().
   *
   * @default false
   */
  autoPassives?: boolean;
  /**
   * When true, automatically injects the game's inherent passives — the
   * `ESO_FREE_PASSIVES` list (Light/Medium/Heavy Armor Bonuses and Penalties,
   * racial, craft, and a few free actives) — in addition to any explicit
   * `passiveSkills` and `autoPassives`.
   *
   * Mirrors the UESP Build Editor, which loads this baseline by itself. The
   * armor entries are gated per equipped piece (`factorStatId`
   * ArmorLight/ArmorMedium/ArmorHeavy), so with no armor of that weight they
   * contribute nothing. Use `listInherentPassives()` to enumerate them.
   *
   * @default false
   */
  autoInherentPassives?: boolean;
  /**
   * Custom enchantments per slot — override the item's default enchantDesc.
   * Carried by a build exported from the UESP Build Editor when the user swaps
   * the enchantment. The calculator injects this data into
   * g_EsoBuildEnchantData[slot] (isDefaultEnchant=false), making the engine apply
   * the correct scale factor for small slots (Hands/Waist/Feet/Shoulders: ×0.4044).
   *
   * @example
   * ```ts
   * enchantOverrides: {
   *   Head:  { enchantDesc: 'Adds up to 868 Maximum Magicka.', enchantName: 'Maximum Magicka Enchantment' },
   *   Hands: { enchantDesc: 'Adds up to 868 Maximum Magicka.', enchantName: 'Maximum Magicka Enchantment' },
   * }
   * ```
   */
  enchantOverrides?: Partial<Record<string, { enchantDesc: string; enchantName?: string }>>;
  /**
   * Keys of enabled toggle set bonuses (matching g_EsoBuildToggledSetData).
   * Carried by a build exported from the UESP Build Editor when the user
   * enables a toggle.
   *
   * Keys are the rule's `nameId` (string), e.g.:
   *   - "Ansuul's Torment"         → +7% damage done against monsters (base)
   *   - "Ansuul's Torment (Bonus Damage)" → +14% additional (on interrupt)
   *   - "Spectral Cloak"           → +6% damage done (via Blade Cloak proc)
   *
   * Unknown ids (or ids whose set is not equipped) are ignored silently.
   */
  toggledSetBonuses?: string[];
  /**
   * Stack count per enabled toggle id. Only relevant for toggles whose
   * {@link SetToggle.maxTimes} is not null (e.g. "Sergeant's Mail",
   * "Rallying Cry") — the engine multiplies the effect by this count.
   *
   * Defaults to 0, which makes such a toggle contribute nothing — the same as
   * the UESP editor, whose number input starts at 0. Values are clamped to the
   * toggle's `minTimes`/`maxTimes` range, mirroring that input.
   *
   * @example
   * ```ts
   * toggledSetBonuses: ["Sergeant's Mail"],
   * toggledSetBonusCounts: { "Sergeant's Mail": 4 },
   * ```
   */
  toggledSetBonusCounts?: Record<string, number>;
}

// ---------------------------------------------------------------------------
// Result computed by the UESP engine
// Stat IDs match g_EsoComputedStats exactly (version 49+).
// ---------------------------------------------------------------------------
/**
 * The key stats as named properties, plus `raw` with all 204 computed stats
 * from the UESP engine.
 *
 * Returned as `stats` inside the {@link BuildCalculationResult} envelope
 * returned by `calculateBuild()`.
 *
 * Stat IDs match `g_EsoComputedStats` exactly (UESP version 49+). Percent
 * values are returned as the engine stores them (e.g. 12.5 = 12.5%).
 */
export interface ComputedStats {
  // Max attributes
  Health: number;
  Magicka: number;
  Stamina: number;

  // Regeneration
  HealthRegen: number;
  MagickaRegen: number;
  StaminaRegen: number;

  // Damage
  WeaponDamage: number;
  SpellDamage: number;

  // Critical
  WeaponCrit: number;
  SpellCrit: number;
  SpellCritDamage: number;
  WeaponCritDamage: number;

  // Resistances
  PhysicalResist: number;
  SpellResist: number;
  CritResist: number;

  // Penetration
  PhysicalPenetration: number;
  SpellPenetration: number;

  // Effective power
  EffectiveSpellPower: number;
  EffectiveWeaponPower: number;
  EffectivePower: number;

  // Healing
  HealingDone: number;
  HealingTaken: number;

  // Speed
  RunSpeed: number;
  SprintSpeed: number;

  // Mitigation (computed internally as AttackSpellMitigation etc.)
  AttackSpellMitigation: number;
  AttackPhysicalMitigation: number;
  DefenseSpellMitigation: number;
  DefensePhysicalMitigation: number;

  /** Raw object with ALL g_EsoComputedStats values after the calculation */
  raw: Record<string, number>;
}

/**
 * A set toggle that applies to the calculated build.
 *
 * Set bonuses whose condition the engine cannot infer on its own (e.g.
 * "after interrupting an enemy", "out of combat") are exposed by the UESP
 * Build Editor as manual checkboxes. `calculateBuild` reports which of them
 * apply to the current build via `setToggles`; enabling one is a separate
 * step, done by passing its {@link SetToggle.id} in
 * `BuildInput.toggledSetBonuses`.
 *
 * Note: `setToggles` is the list of *applicable* toggles, not the enabled
 * ones. A toggle only takes effect when it is both applicable and enabled.
 */
export interface SetToggle {
  /** Rule `nameId` — the key accepted in `BuildInput.toggledSetBonuses`. */
  id: string;
  /**
   * Set the toggle belongs to. Variant rules (e.g. "Ansuul's Torment (Bonus
   * Damage)") resolve to their base set via the rule's `setId` (the engine maps
   * the rule's source `originalId` field to `setId` at load time).
   */
  setId: string;
  /** Human-readable label for UI (`displayName` when present, else `id`). */
  label: string;
  /**
   * Set bonus text the toggle belongs to: the slice of the bonus line the
   * rule's regex matches (falls back to the full line when the rule has no
   * regex or it doesn't match). Empty when the equipped items carry no set
   * bonus descriptions.
   */
  description: string;
  /** Minimum stacks for a stacking toggle (0 when the rule has no `minTimes`). */
  minTimes: number;
  /** Maximum stacks the toggle can reach; null for toggles without a count. */
  maxTimes: number | null;
  /**
   * Stack count used in this calculation (from `BuildInput.toggledSetBonusCounts`).
   * Always 0 for toggles without `maxTimes`; for stacking toggles it is 0 when
   * no count is provided, which makes the toggle contribute nothing.
   */
  count: number;
}

/**
 * Metadata for one computed stat, as returned by `listComputedStatMeta()`.
 * Mirrors the fields the UESP engine keeps alongside each
 * `g_EsoComputedStats` entry.
 */
export interface ComputedStatMeta {
  /** Stat ID — the key used in `stats.raw`. Ex: "DamageDone" */
  statId: string;
  /** UESP display label. Ex: "Damage Done" */
  title: string;
  /**
   * UESP display format, as the engine stores it:
   * - `"%"` and `"%2"` → the raw value is a **fraction** (0.12 = 12%); multiply by 100
   *   for display (`%` shows one decimal, `%2` rounds to an integer);
   * - `"round2"` → round to two decimals;
   * - `"resist"`, `"elementresist"`, `"critresist"` → flat resistance shown with its
   *   converted percentage;
   * - `""` → plain absolute value.
   */
  display: string;
  /** Engine category. Ex: "basic", "damagedone", "statuseffect". */
  category: string;
  /**
   * Position within the stat's category in the UESP display list — per-category,
   * not global (the same `idx` repeats across categories). Together with
   * `category` it gives the engine display order.
   */
  idx: number;
  /** Display suffix appended to the value, when present (ex: " secs", " m/s"). */
  suffix: string;
}

/**
 * Result of `calculateBuild()`: the computed stats plus metadata about the
 * same calculation.
 */
export interface BuildCalculationResult {
  /** Computed character statistics (`Health`, `Magicka`, …, plus `raw`). */
  stats: ComputedStats;
  /**
   * Set toggles that apply to this build: the set is equipped with enough
   * pieces and any skill/stat requirement of the rule is met.
   *
   * Empty when the build equips no set with a conditional toggle.
   */
  setToggles: SetToggle[];
}

// ---------------------------------------------------------------------------
// Engine init data
// ---------------------------------------------------------------------------

export interface UespInitData {
  /** Stat calculation formulas (the engine's "brains") */
  computedStats: Record<string, unknown>;
  /** Initial buff data */
  buffData?: Record<string, unknown>;
  /** Initial Champion Points data */
  cpData?: Record<string, unknown>;
  /** General build rules */
  buildRules?: Record<string, unknown>;
  /**
   * Complete UESP skill database (race/class passives, actives, set skills).
   * Captured from the build editor's `window.g_SkillsData`.
   * Required for GetEsoSkillDescription to interpolate coefficients into texts.
   */
  skillsData?: Record<string, unknown>;
  /** Set skill data */
  setSkillsData?: Record<string, unknown>;
  /** CP2 node metadata: name, discipline, cluster, graph position */
  cpSkillsData?: Record<string, unknown>;
  /** CP2 node descriptions by points level: cpSkillDescData[nodeId][points] */
  cpSkillDescData?: Record<string, Record<string, string>>;
  /** CP2 disciplines (cp2Disciplines). */
  cpDisciplinesData?: Record<string, unknown>[];
  /** CP2 cluster roots (cp2ClusterRoots). */
  cpClusterRootsData?: Record<string, unknown>[];
  /**
   * CP2 adjacency graph in abilityId space — the equivalent of the UESP
   * `g_EsoCpLinks` global. Symmetric (each edge appears in both directions).
   * Derivation: `cp2SkillLinks` rows mapped from skillId to abilityId
   * (UESP `CreateCp2LinksData`).
   */
  cpLinksData?: Record<string, number[]>;
}
