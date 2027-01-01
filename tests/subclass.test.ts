/**
 * Subclassing (Update 44+) — `BuildInput.character.subclasses`.
 *
 * Slots are semantic: slot N is the N-th real class skill line in
 * alphabetical order, EXCLUDING `Class Mastery`. An entry whose `fromClass`
 * is the character's own class is a base (the original line of that position
 * stays); an entry from another class swaps that line. The wrapper
 * translates each swapped slot to the UESP engine field of the replaced
 * line — the alphabetically-last line (UESP index 4, which has no
 * `SubclassN` field upstream) rides the never-filled Class Mastery field
 * ("dead field"; the engine only compares line names in
 * IsEsoSkillSubclassed).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  calculateBuild,
  debugBuild,
  initEsoEngineFromData,
  listClassMasteryPassives,
  listClassSkillLines,
  type BuildInput,
  type ClassMasteryChoice,
  type SubclassSlot,
  type SubclassSlots,
} from '../src/lib/eso-engine';
import { loadInitData } from '../src/lib/eso-engine/game-data';

beforeAll(() => {
  initEsoEngineFromData({ initData: loadInitData() });
});

const ALL_CLASSES = [
  'Arcanist',
  'Dragonknight',
  'Necromancer',
  'Nightblade',
  'Sorcerer',
  'Templar',
  'Warden',
] as const;

function character(className: string): BuildInput['character'] {
  return {
    race: 'Dark Elf',
    class: className,
    level: 50,
    attributes: { health: 0, magicka: 0, stamina: 64 },
  };
}

const DRAGONKNIGHT: BuildInput['character'] = character('Dragonknight');

const EMPTY_SUBCLASS_DATA = {
  Subclass1: '',
  SubclassSkillLine1: '',
  Subclass2: '',
  SubclassSkillLine2: '',
  Subclass3: '',
  SubclassSkillLine3: '',
};

function subclassData(): Record<string, string> {
  return (globalThis as any).g_EsoBuildSubclassData as Record<string, string>;
}

/** Engine data expected when exactly one slot (routed to `field`) is swapped. */
function expectedEngineData(field: number, entry: SubclassSlot) {
  return {
    ...EMPTY_SUBCLASS_DATA,
    [`Subclass${field}`]: entry.fromClass,
    [`SubclassSkillLine${field}`]: entry.skillLine,
  };
}

/**
 * Semantic slot → UESP engine field per class, verified against the vendored
 * data (docs/research/uesp/skills/subclassing.md). Index N-1 = slot N; the
 * third entry is the dead Class Mastery field of that class.
 */
const EXPECTED_FIELDS: Record<string, [number, number, number]> = {
  //                          slot1 slot2 slot3(dead)
  Arcanist: [2, 3, 1], // Curative Runeforms, Herald of the Tome, Soldier of Apocrypha
  Dragonknight: [1, 3, 2], // Ardent Flame, Draconic Power, Earthen Heart
  Necromancer: [1, 3, 2], // Bone Tyrant, Grave Lord, Living Death
  Nightblade: [1, 3, 2], // Assassination, Shadow, Siphoning
  Sorcerer: [2, 3, 1], // Daedric Summoning, Dark Magic, Storm Calling
  Templar: [1, 3, 2], // Aedric Spear, Dawn's Wrath, Restoring Light
  Warden: [1, 3, 2], // Animal Companions, Green Balance, Winter's Embrace
};

/** An incoming line no test class owns (except Sorcerer, which uses SORCERER_INCOMING). */
const INCOMING: SubclassSlot = { fromClass: 'Sorcerer', skillLine: 'Dark Magic' };
const SORCERER_INCOMING: SubclassSlot = { fromClass: 'Nightblade', skillLine: 'Siphoning' };

function incomingFor(className: string): SubclassSlot {
  return className === 'Sorcerer' ? SORCERER_INCOMING : INCOMING;
}

/** Builds a subclasses object with exactly one slot filled. */
function singleSlot(n: 1 | 2 | 3, entry: SubclassSlot): SubclassSlots {
  const subclasses: SubclassSlots = {};
  subclasses[`slot${n}`] = entry;
  return subclasses;
}

describe('subclass translation (semantic slot → UESP field)', () => {
  for (const className of ALL_CLASSES) {
    it(`injects each of ${className}'s 3 semantic slots into the expected UESP field`, () => {
      const incoming = incomingFor(className);
      const fields = EXPECTED_FIELDS[className];
      for (const n of [1, 2, 3] as const) {
        calculateBuild({
          character: { ...character(className), subclasses: singleSlot(n, incoming) },
        });
        expect(subclassData()).toEqual(expectedEngineData(fields[n - 1], incoming));
      }
    });
  }
});

describe('subclass injection', () => {
  it('injects two swapped slots (DK: Ardent Flame → field 1, Draconic Power → field 3)', () => {
    calculateBuild({
      character: {
        ...DRAGONKNIGHT,
        subclasses: {
          slot1: { fromClass: 'Sorcerer', skillLine: 'Dark Magic' },
          slot2: { fromClass: 'Nightblade', skillLine: 'Shadow' },
        },
      },
    });

    expect(subclassData()).toEqual({
      ...expectedEngineData(1, { fromClass: 'Sorcerer', skillLine: 'Dark Magic' }),
      Subclass3: 'Nightblade',
      SubclassSkillLine3: 'Shadow',
    });
  });

  it('accepts the canonical full form: explicit base entries leave the engine fields empty', () => {
    calculateBuild({
      character: {
        ...DRAGONKNIGHT,
        subclasses: {
          slot1: { fromClass: 'Sorcerer', skillLine: 'Dark Magic' },
          slot2: { fromClass: 'Dragonknight', skillLine: 'Draconic Power' },
          slot3: { fromClass: 'Dragonknight', skillLine: 'Earthen Heart' },
        },
      },
    });

    expect(subclassData()).toEqual(expectedEngineData(1, INCOMING));
  });

  it('treats the terse form (null or omitted base slots) identically to explicit bases', () => {
    calculateBuild({
      character: {
        ...DRAGONKNIGHT,
        subclasses: {
          slot1: INCOMING,
          slot2: null,
          slot3: null,
        },
      },
    });

    expect(subclassData()).toEqual(expectedEngineData(1, INCOMING));
  });

  it('treats an all-base explicit form as a clean build (no engine fields set)', () => {
    calculateBuild({
      character: {
        ...DRAGONKNIGHT,
        subclasses: {
          slot1: { fromClass: 'Dragonknight', skillLine: 'Ardent Flame' },
          slot2: { fromClass: 'Dragonknight', skillLine: 'Draconic Power' },
          slot3: { fromClass: 'Dragonknight', skillLine: 'Earthen Heart' },
        },
      },
    });

    expect(subclassData()).toEqual(EMPTY_SUBCLASS_DATA);
  });

  it('clears subclass data between calls (no state bleed)', () => {
    calculateBuild({
      character: {
        ...DRAGONKNIGHT,
        subclasses: { slot1: { fromClass: 'Sorcerer', skillLine: 'Dark Magic' } },
      },
    });
    calculateBuild({ character: DRAGONKNIGHT });

    expect(subclassData()).toEqual(EMPTY_SUBCLASS_DATA);
  });

  it('accepts an empty subclasses object (same as omitted)', () => {
    expect(
      () => calculateBuild({ character: { ...DRAGONKNIGHT, subclasses: {} } }).stats,
    ).not.toThrow();
    expect(subclassData()).toEqual(EMPTY_SUBCLASS_DATA);
  });

  it('builds the third real line through the dead field without changing stats', () => {
    const without = calculateBuild({ character: DRAGONKNIGHT }).stats;
    const withThirdLine = calculateBuild({
      character: {
        ...DRAGONKNIGHT,
        subclasses: { slot3: { fromClass: 'Nightblade', skillLine: 'Siphoning' } },
      },
    }).stats;

    // The engine fields only tag line names for the (cost-only)
    // IsEsoSkillSubclassed check — no stat reads them.
    expect(withThirdLine).toEqual(without);
    // DK full order: Ardent Flame (1), Class Mastery (2), Draconic Power (3),
    // Earthen Heart (4) → slot3 rides the dead Class Mastery field 2.
    expect(subclassData()).toEqual(
      expectedEngineData(2, { fromClass: 'Nightblade', skillLine: 'Siphoning' }),
    );
  });
});

describe('subclass validation', () => {
  const build = (subclasses: NonNullable<BuildInput['character']['subclasses']>) =>
    calculateBuild({ character: { ...DRAGONKNIGHT, subclasses } }).stats;

  it('rejects more than 2 swapped slots', () => {
    expect(
      () =>
        calculateBuild({
          character: {
            ...DRAGONKNIGHT,
            subclasses: {
              slot1: { fromClass: 'Sorcerer', skillLine: 'Dark Magic' },
              slot2: { fromClass: 'Nightblade', skillLine: 'Shadow' },
              slot3: { fromClass: 'Templar', skillLine: "Dawn's Wrath" },
            },
          },
        }).stats,
    ).toThrow(/at most 2/i);
  });

  it('rejects a base entry whose skillLine does not match the slot position', () => {
    expect(() =>
      build({ slot1: { fromClass: 'Dragonknight', skillLine: 'Draconic Power' } }),
    ).toThrow(/base entry must keep "Ardent Flame"/i);
  });

  it('rejects an unknown fromClass', () => {
    expect(() => build({ slot1: { fromClass: 'Wizard', skillLine: 'Fire Magic' } })).toThrow(
      /unknown class/i,
    );
  });

  it('rejects non-class skill groups as fromClass (Weapon, Guild, ...)', () => {
    expect(() => build({ slot1: { fromClass: 'Weapon', skillLine: 'Bow' } })).toThrow(
      /unknown class/i,
    );
    expect(() => build({ slot1: { fromClass: 'Guild', skillLine: 'Mages Guild' } })).toThrow(
      /unknown class/i,
    );
  });

  it('rejects a skill line that does not belong to fromClass', () => {
    expect(() => build({ slot1: { fromClass: 'Sorcerer', skillLine: 'Shadow' } })).toThrow(
      /does not belong/i,
    );
  });

  it('rejects Class Mastery as the chosen skill line', () => {
    expect(() => build({ slot1: { fromClass: 'Sorcerer', skillLine: 'Class Mastery' } })).toThrow(
      /Class Mastery/i,
    );
  });

  it('rejects repeated fromClass across slots', () => {
    expect(() =>
      build({
        slot1: { fromClass: 'Sorcerer', skillLine: 'Dark Magic' },
        slot2: { fromClass: 'Sorcerer', skillLine: 'Storm Calling' },
      }),
    ).toThrow(/already used|duplicate/i);
  });

  it('rejects an unknown character class when subclasses are given', () => {
    expect(
      () =>
        calculateBuild({
          character: {
            ...DRAGONKNIGHT,
            class: 'Adventurer',
            subclasses: { slot1: { fromClass: 'Sorcerer', skillLine: 'Dark Magic' } },
          },
        }).stats,
    ).toThrow(/unknown character class/i);
  });
});

describe('listClassSkillLines', () => {
  it('returns the three real lines with semantic slots 1–3', () => {
    expect(listClassSkillLines('Dragonknight')).toEqual([
      { skillLine: 'Ardent Flame', subclassSlot: 1 },
      { skillLine: 'Draconic Power', subclassSlot: 2 },
      { skillLine: 'Earthen Heart', subclassSlot: 3 },
    ]);
    expect(listClassSkillLines('Sorcerer')).toEqual([
      { skillLine: 'Daedric Summoning', subclassSlot: 1 },
      { skillLine: 'Dark Magic', subclassSlot: 2 },
      { skillLine: 'Storm Calling', subclassSlot: 3 },
    ]);
  });

  it('every class has exactly three real lines with slots 1, 2, 3', () => {
    for (const className of ALL_CLASSES) {
      const lines = listClassSkillLines(className);
      expect(lines).toHaveLength(3);
      expect(lines.map((l) => l.subclassSlot)).toEqual([1, 2, 3]);
      expect(lines.map((l) => l.skillLine)).not.toContain('Class Mastery');
    }
  });

  it('returns an empty list for an unknown class', () => {
    expect(listClassSkillLines('Adventurer')).toEqual([]);
  });

  it('only accepts class skill groups, not Weapon/Armor/World/Guild/...', () => {
    for (const group of ['Weapon', 'Armor', 'World', 'Guild', 'Alliance War', 'Racial', 'Craft']) {
      expect(listClassSkillLines(group)).toEqual([]);
    }
  });
});

describe('classMastery validation', () => {
  // DK fixtures verified against the vendored data
  // (docs/research/uesp/skills/subclassing.md): Inexorable Descent, Booming Voice.
  const DK_MASTERY = [238232, 240268];

  const masteryIds = (className: string) =>
    listClassMasteryPassives(className).map((p) => p.abilityId);

  it('rejects classMastery alongside a swapped subclass slot (any content)', () => {
    const withSubclass: BuildInput['character'] = {
      ...DRAGONKNIGHT,
      subclasses: { slot1: { fromClass: 'Sorcerer', skillLine: 'Dark Magic' } },
    };
    expect(
      () =>
        calculateBuild({
          character: { ...withSubclass, classMastery: { passives: DK_MASTERY } },
        }).stats,
    ).toThrow(/requires no subclassing/i);
    // Even with no picks at all — declaring the system conflicts.
    expect(
      () =>
        calculateBuild({ character: { ...withSubclass, classMastery: { passives: [] } } }).stats,
    ).toThrow(/requires no subclassing/i);
  });

  it('accepts classMastery with an all-base subclasses object (clean build)', () => {
    expect(
      () =>
        calculateBuild({
          character: {
            ...DRAGONKNIGHT,
            subclasses: {
              slot1: { fromClass: 'Dragonknight', skillLine: 'Ardent Flame' },
              slot2: { fromClass: 'Dragonknight', skillLine: 'Draconic Power' },
              slot3: { fromClass: 'Dragonknight', skillLine: 'Earthen Heart' },
            },
            classMastery: { passives: DK_MASTERY },
          },
        }).stats,
    ).not.toThrow();
  });

  it('rejects more than 2 picks', () => {
    const ids = masteryIds('Dragonknight');
    expect(ids.length).toBeGreaterThanOrEqual(3);
    expect(
      () =>
        calculateBuild({
          character: { ...DRAGONKNIGHT, classMastery: { passives: ids.slice(0, 3) } },
        }).stats,
    ).toThrow(/at most 2/i);
  });

  it('rejects a pick that is not a Class Mastery passive of the class', () => {
    expect(
      () =>
        calculateBuild({
          character: { ...DRAGONKNIGHT, classMastery: { passives: [12345] } },
        }).stats,
    ).toThrow(/is not a Dragonknight Class Mastery passive/i);
    // Another class's Class Mastery passive is not valid either.
    const sorcererPick = masteryIds('Sorcerer')[0];
    expect(
      () =>
        calculateBuild({
          character: { ...DRAGONKNIGHT, classMastery: { passives: [sorcererPick] } },
        }).stats,
    ).toThrow(/is not a Dragonknight Class Mastery passive/i);
  });

  it('rejects a duplicate pick', () => {
    expect(
      () =>
        calculateBuild({
          character: {
            ...DRAGONKNIGHT,
            classMastery: { passives: [DK_MASTERY[0], DK_MASTERY[0]] },
          },
        }).stats,
    ).toThrow(/more than once/i);
  });

  it('rejects a Class Mastery passive id declared in passiveSkills (contract)', () => {
    expect(
      () => calculateBuild({ character: DRAGONKNIGHT, passiveSkills: [DK_MASTERY[0]] }).stats,
    ).toThrow(/declare Class Mastery picks in character\.classMastery/i);
  });

  it("rejects another class's Class Mastery passive id in passiveSkills too", () => {
    // 263605 is Nightblade's "Above and Beyond" — a Dragonknight must not be
    // able to smuggle a foreign mastery pick through the passive channel.
    expect(
      () => calculateBuild({ character: DRAGONKNIGHT, passiveSkills: [263605] }).stats,
    ).toThrow(/is a Class Mastery passive of Nightblade/i);
  });

  it('treats a malformed classMastery without passives as no picks (no TypeError)', () => {
    // A runtime caller ignoring the types must not get a bare TypeError.
    expect(
      () =>
        calculateBuild({
          character: { ...DRAGONKNIGHT, classMastery: {} as ClassMasteryChoice },
        }).stats,
    ).not.toThrow();
  });

  it('applies a direct-effect pick on a clean build (injected through the passive path)', () => {
    // Nightblade 263605 "Above and Beyond": Increases your Critical Damage
    // and Healing by 25% — verified against the engine (relative to the same
    // build without the pick).
    const nightblade = character('Nightblade');
    const without = calculateBuild({ character: nightblade }).stats;
    const withPick = calculateBuild({
      character: { ...nightblade, classMastery: { passives: [263605] } },
    }).stats;
    expect(withPick.SpellCritDamage).toBe(without.SpellCritDamage + 0.25);
    expect(withPick.WeaponCritDamage).toBe(without.WeaponCritDamage + 0.25);
  });
});

describe('listClassMasteryPassives', () => {
  it('returns the 5 Class Mastery passives of each class', () => {
    for (const className of ALL_CLASSES) {
      const passives = listClassMasteryPassives(className);
      expect(passives).toHaveLength(5);
      expect(passives.every((p) => p.skillLine === 'Class Mastery')).toBe(true);
    }
  });

  it('returns an empty list for an unknown class', () => {
    expect(listClassMasteryPassives('Adventurer')).toEqual([]);
  });
});

describe('replaced class skill line validation', () => {
  // In game, swapping a line un-purchases its skills (the UESP editor runs
  // EsoResetSkillLine on the swap); the engine has no guard against owning
  // them, so the wrapper rejects the build naming the skill and the line.
  function findSkillId(filter: (s: any) => boolean): number {
    const skills = (globalThis as any).g_SkillsData as Record<string, any>;
    for (const [id, s] of Object.entries(skills)) {
      if (s && filter(s)) return Number(id);
    }
    throw new Error('no skill matched the filter');
  }

  const dkSlot1Swapped: BuildInput['character'] = {
    ...DRAGONKNIGHT,
    subclasses: { slot1: { fromClass: 'Sorcerer', skillLine: 'Dark Magic' } },
  };

  it('rejects a passive of a replaced line, naming the skill and the line', () => {
    const ardentFlamePassive = findSkillId(
      (s) =>
        s.classType === 'Dragonknight' && s.skillLine === 'Ardent Flame' && s.isPassive === '1',
    );
    expect(
      () =>
        calculateBuild({
          character: dkSlot1Swapped,
          passiveSkills: [ardentFlamePassive],
        }).stats,
    ).toThrow(/belongs to "Ardent Flame", replaced by slot1/i);
  });

  it('rejects a bar skill of a replaced line', () => {
    // Searing Strike (20657) → Burning Embers morph (20660), Ardent Flame.
    expect(
      () =>
        calculateBuild({
          character: dkSlot1Swapped,
          skillBars: { bar1: [{ skillId: 20657, morphSkillId: 20660, morphIndex: 1 }] },
        }).stats,
    ).toThrow(/skillBars\.bar1\[0\].*belongs to "Ardent Flame", replaced by slot1/i);
  });

  it('rejects a toggle skill of a replaced line', () => {
    // Grim Focus (61902) is an Assassination active delivered through the
    // toggle path — Nightblade slot1 swaps Assassination.
    const nightblade: BuildInput['character'] = {
      ...character('Nightblade'),
      subclasses: { slot1: { fromClass: 'Sorcerer', skillLine: 'Dark Magic' } },
    };
    expect(
      () =>
        calculateBuild({
          character: nightblade,
          toggleSkills: ['Grim Focus'],
        }).stats,
    ).toThrow(/toggleSkills: "Grim Focus".*belongs to "Assassination", replaced by slot1/i);
  });

  it('allows toggles of non-class lines alongside a subclass', () => {
    const nightblade: BuildInput['character'] = {
      ...character('Nightblade'),
      subclasses: { slot1: { fromClass: 'Sorcerer', skillLine: 'Dark Magic' } },
    };
    expect(
      () =>
        calculateBuild({
          character: nightblade,
          toggleSkills: ['War Horn'],
        }).stats,
    ).not.toThrow();
  });

  it('allows skills of the lines that stay and of the incoming line', () => {
    const draconicPowerPassive = findSkillId(
      (s) =>
        s.classType === 'Dragonknight' && s.skillLine === 'Draconic Power' && s.isPassive === '1',
    );
    const darkMagicPassive = findSkillId(
      (s) => s.classType === 'Sorcerer' && s.skillLine === 'Dark Magic' && s.isPassive === '1',
    );
    expect(
      () =>
        calculateBuild({
          character: dkSlot1Swapped,
          passiveSkills: [draconicPowerPassive, darkMagicPassive],
        }).stats,
    ).not.toThrow();
  });
});

describe('debugBuild subclass info', () => {
  it('returns the full three-slot picture (swapped slot + explicit bases)', () => {
    const info = debugBuild({
      character: {
        ...DRAGONKNIGHT,
        subclasses: {
          slot1: null,
          slot2: { fromClass: 'Nightblade', skillLine: 'Shadow' },
          slot3: null,
        },
      },
    });
    expect(info.subclasses).toEqual({
      slot1: { fromClass: 'Dragonknight', skillLine: 'Ardent Flame' },
      slot2: { fromClass: 'Nightblade', skillLine: 'Shadow' },
      slot3: { fromClass: 'Dragonknight', skillLine: 'Earthen Heart' },
    });
  });

  it('reads a swapped third slot back from the dead Class Mastery field', () => {
    const info = debugBuild({
      character: {
        ...DRAGONKNIGHT,
        subclasses: { slot3: { fromClass: 'Nightblade', skillLine: 'Siphoning' } },
      },
    });
    expect(info.subclasses).toEqual({
      slot1: { fromClass: 'Dragonknight', skillLine: 'Ardent Flame' },
      slot2: { fromClass: 'Dragonknight', skillLine: 'Draconic Power' },
      slot3: { fromClass: 'Nightblade', skillLine: 'Siphoning' },
    });
  });

  it('returns the all-base picture when no subclass is set', () => {
    const info = debugBuild({ character: DRAGONKNIGHT });
    expect(info.subclasses).toEqual({
      slot1: { fromClass: 'Dragonknight', skillLine: 'Ardent Flame' },
      slot2: { fromClass: 'Dragonknight', skillLine: 'Draconic Power' },
      slot3: { fromClass: 'Dragonknight', skillLine: 'Earthen Heart' },
    });
  });
});
