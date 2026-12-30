/**
 * Subclassing (Update 44+) — `BuildInput.character.subclasses`.
 *
 * Slots map 1:1 to the engine's `g_EsoBuildSubclassData` fields
 * (`SubclassN` / `SubclassSkillLineN`) and to the UESP saved-build values.
 * The slot number is the UESP `skilllineindex`: the position of a class skill
 * line in the class's alphabetically sorted line list, **including**
 * `Class Mastery`. Each class therefore has two usable slots (the slot taken by
 * `Class Mastery` cannot be subclassed) — see `listClassSkillLines()`.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  calculateBuild,
  debugBuild,
  initEsoEngineFromData,
  listClassSkillLines,
  type BuildInput,
} from '../src/lib/eso-engine';
import { loadInitData } from '../src/lib/eso-engine/game-data';

beforeAll(() => {
  initEsoEngineFromData({ initData: loadInitData() });
});

const DRAGONKNIGHT: BuildInput['character'] = {
  race: 'Dark Elf',
  class: 'Dragonknight',
  level: 50,
  attributes: { health: 0, magicka: 0, stamina: 64 },
};

const TEMPLAR: BuildInput['character'] = {
  race: 'High Elf',
  class: 'Templar',
  level: 50,
  attributes: { health: 0, magicka: 64, stamina: 0 },
};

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

describe('subclass injection', () => {
  it('injects slot1 and slot3 into g_EsoBuildSubclassData (DK: 2 lines from other classes)', () => {
    calculateBuild({
      character: {
        ...DRAGONKNIGHT,
        subclasses: {
          slot1: { fromClass: 'Sorcerer', skillLine: 'Dark Magic' },
          slot3: { fromClass: 'Nightblade', skillLine: 'Shadow' },
        },
      },
    });

    expect(subclassData()).toEqual({
      Subclass1: 'Sorcerer',
      SubclassSkillLine1: 'Dark Magic',
      Subclass2: '',
      SubclassSkillLine2: '',
      Subclass3: 'Nightblade',
      SubclassSkillLine3: 'Shadow',
    });
  });

  it('injects a single slot (Templar slot1 = Arcanist/Herald of the Tome)', () => {
    calculateBuild({
      character: {
        ...TEMPLAR,
        subclasses: {
          slot1: { fromClass: 'Arcanist', skillLine: 'Herald of the Tome' },
        },
      },
    });

    expect(subclassData()).toEqual({
      ...EMPTY_SUBCLASS_DATA,
      Subclass1: 'Arcanist',
      SubclassSkillLine1: 'Herald of the Tome',
    });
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
});

describe('subclass validation', () => {
  const build = (subclasses: NonNullable<BuildInput['character']['subclasses']>) =>
    calculateBuild({ character: { ...DRAGONKNIGHT, subclasses } }).stats;

  it('rejects more than 2 subclassed slots', () => {
    expect(
      () =>
        calculateBuild({
          character: {
            ...DRAGONKNIGHT,
            subclasses: {
              slot1: { fromClass: 'Sorcerer', skillLine: 'Dark Magic' },
              slot3: { fromClass: 'Nightblade', skillLine: 'Shadow' },
              slot2: { fromClass: 'Templar', skillLine: "Dawn's Wrath" },
            },
          },
        }).stats,
    ).toThrow(/at most 2/i);
  });

  it('rejects the slot occupied by Class Mastery (DK slot2)', () => {
    expect(() => build({ slot2: { fromClass: 'Sorcerer', skillLine: 'Dark Magic' } })).toThrow(
      /slot 2.*Class Mastery|Class Mastery.*slot 2/i,
    );
  });

  it('rejects the slot occupied by Class Mastery (Sorcerer slot1)', () => {
    expect(
      () =>
        calculateBuild({
          character: {
            race: 'High Elf',
            class: 'Sorcerer',
            level: 50,
            attributes: { health: 0, magicka: 64, stamina: 0 },
            subclasses: { slot1: { fromClass: 'Templar', skillLine: "Dawn's Wrath" } },
          },
        }).stats,
    ).toThrow(/slot 1.*Class Mastery|Class Mastery.*slot 1/i);
  });

  it('rejects fromClass equal to the character class', () => {
    expect(() =>
      build({ slot1: { fromClass: 'Dragonknight', skillLine: 'Ardent Flame' } }),
    ).toThrow(/own class/i);
  });

  it('rejects an unknown fromClass', () => {
    expect(() => build({ slot1: { fromClass: 'Wizard', skillLine: 'Fire Magic' } })).toThrow(
      /unknown class|not a class/i,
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
        slot3: { fromClass: 'Sorcerer', skillLine: 'Storm Calling' },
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
    ).toThrow(/class/i);
  });
});

describe('listClassSkillLines', () => {
  it('returns the class lines in UESP skilllineindex order with their subclass slot', () => {
    expect(listClassSkillLines('Dragonknight')).toEqual([
      { skillLine: 'Ardent Flame', subclassSlot: 1 },
      { skillLine: 'Draconic Power', subclassSlot: 3 },
      { skillLine: 'Earthen Heart', subclassSlot: null },
    ]);
    expect(listClassSkillLines('Sorcerer')).toEqual([
      { skillLine: 'Daedric Summoning', subclassSlot: 2 },
      { skillLine: 'Dark Magic', subclassSlot: 3 },
      { skillLine: 'Storm Calling', subclassSlot: null },
    ]);
  });

  it('every class has three lines: two usable slots (1–3) and one line without a slot', () => {
    for (const className of [
      'Arcanist',
      'Dragonknight',
      'Necromancer',
      'Nightblade',
      'Sorcerer',
      'Templar',
      'Warden',
    ]) {
      const lines = listClassSkillLines(className);
      expect(lines).toHaveLength(3);
      const slots = lines.map((l) => l.subclassSlot).filter((s): s is 1 | 2 | 3 => s !== null);
      expect(slots).toHaveLength(2);
      expect(new Set(slots).size).toBe(2);
      for (const slot of slots) expect([1, 2, 3]).toContain(slot);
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

describe('debugBuild subclass info', () => {
  it('exposes the injected subclasses', () => {
    const info = debugBuild({
      character: {
        ...DRAGONKNIGHT,
        subclasses: {
          slot3: { fromClass: 'Nightblade', skillLine: 'Shadow' },
        },
      },
    });
    expect(info.subclasses).toEqual({
      slot3: { fromClass: 'Nightblade', skillLine: 'Shadow' },
    });
  });

  it('exposes an empty object when no subclass is set', () => {
    const info = debugBuild({ character: DRAGONKNIGHT });
    expect(info.subclasses).toEqual({});
  });
});
