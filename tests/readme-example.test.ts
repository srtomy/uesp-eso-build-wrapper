/**
 * Locks the numbers printed in the "A complete build" example in README.md
 * (and its pt-BR mirror, "Build completa com itens").
 *
 * If a vendor or game-data bump changes the engine output, this test fails —
 * re-run the README example and update the comments in both files rather than
 * loosening the assertion.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import {
  calculateBuild,
  initEsoEngineFromData,
  listClassMasteryPassives,
  listClassPassives,
  listRacialPassives,
  resetEngine,
  type UespItemApiData,
} from '../src/lib/eso-engine';
import { loadInitData } from '../src/lib/eso-engine/game-data';

// Order's Wrath (5 pieces)
const ordersWrath = {
  setId: '640',
  setName: "Order's Wrath",
  setBonusCount: '5',
  setMaxEquipCount: '5',
  setBonusCount1: '2',
  setBonusDesc1: '(2 items) Adds 657 Critical Chance',
  setBonusCount2: '3',
  setBonusDesc2: '(3 items) Adds 129 Weapon and Spell Damage',
  setBonusCount3: '4',
  setBonusDesc3: '(4 items) Adds 657 Critical Chance',
  setBonusCount4: '5',
  setBonusDesc4: '(5 items) Adds 943 Critical Chance',
  setBonusCount5: '5',
  setBonusDesc5: '(5 items) Increases your Critical Damage and Critical Healing by 8%.',
};

// One light-armor Order's Wrath piece
const owPiece = (equipType: string, armorRating: string, enchantDesc: string): UespItemApiData => ({
  itemId: '0',
  type: '2',
  armorType: '1',
  equipType,
  armorRating,
  trait: '18',
  traitDesc: 'Increases Mundus Stone effects by 9.1%.',
  enchantDesc,
  ...ordersWrath,
});

beforeAll(() => {
  resetEngine();
  initEsoEngineFromData({ initData: loadInitData() });
});

describe('README "A complete build" example', () => {
  it('produces the stats printed in the README', () => {
    const { stats, setToggles } = calculateBuild({
      character: {
        race: 'High Elf',
        class: 'Sorcerer',
        level: 50,
        attributes: { health: 0, magicka: 64, stamina: 0 },
        mundusStone: 'The Thief',
        championPoints: 160,
        classMastery: {
          passives: listClassMasteryPassives('Sorcerer')
            .slice(0, 2)
            .map((p) => p.abilityId),
        },
      },
      items: {
        Head: {
          itemId: '95045',
          name: 'Slimecraw Mask',
          type: '2',
          armorType: '1',
          equipType: '1',
          armorRating: '1221',
          trait: '18',
          traitDesc: 'Increases Mundus Stone effects by 9.1%.',
          enchantDesc: 'Adds 868 Maximum Magicka.',
          setId: '270',
          setName: 'Slimecraw',
          setBonusCount1: '1',
          setBonusDesc1: '(1 item) Adds 657 Critical Chance',
        },
        Shoulders: owPiece('4', '1221', 'Adds 351 Maximum Magicka.'),
        Chest: owPiece('3', '1396', 'Adds 868 Maximum Magicka.'),
        Hands: owPiece('13', '698', 'Adds 351 Maximum Magicka.'),
        Legs: owPiece('9', '1221', 'Adds 868 Maximum Magicka.'),
        Waist: owPiece('8', '523', 'Adds 351 Maximum Magicka.'),
        MainHand1: {
          itemId: '0',
          name: 'Inferno Staff',
          type: '1',
          weaponType: '12',
          equipType: '6',
          weaponPower: '1335',
          trait: '3',
          traitDesc: 'Increases Weapon and Spell Critical by 7.2%.',
        },
        Food: {
          itemId: '23274',
          type: '4',
          abilityDesc:
            'Increase Max Health by 3094 and Max Magicka by 2856 for 2 hours. Magicka Recovery by 315.',
        },
      },
      activeBuffs: ['Major Prophecy', 'Major Sorcery'],
      passiveSkills: [...listRacialPassives('High Elf'), ...listClassPassives('Sorcerer')]
        .filter((p) => p.rank === p.maxRank)
        .map((p) => p.abilityId),
    });

    expect(stats.Health).toBe(19094);
    expect(stats.Magicka).toBe(27617);
    expect(stats.SpellDamage).toBe(3266);
    // The README prints the rounded 0.519; the engine stores the fraction.
    expect(stats.SpellCrit).toBeCloseTo(0.518978824388463, 10);
    expect(stats.SpellCritDamage).toBe(0.58);
    expect(setToggles).toEqual([]);
  });
});
