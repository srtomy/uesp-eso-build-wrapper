/**
 * D11 — rules whose `matchRegex` matches no resolved skill description
 * (`docs/research/uesp/DIVERGENCIAS.md`).
 *
 * Audit through the engine's real path: descriptions resolved by
 * `GetEsoSkillDescription(id, g_LastSkillInputValues, false, true)` and
 * normalized the same way `ComputeEsoInputSkillValue` normalizes them before
 * matching. `g_LastSkillInputValues` is populated by a real `calculateBuild()`
 * call — scanning with empty inputs gives false positives (e.g. the Alliance
 * War campaign toggles).
 *
 * The lists below are the upstream gap snapshot: these UESP rules refer to
 * older descriptions and never fire with the bundled data. Regenerating the
 * data from live UESP does not change them (checked 2026-12-28: same 1066
 * rules and 4397 skills). If a patch fixes them — or new orphans appear — this
 * test fails so the documented list is updated together with the artifact.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { calculateBuild, initEsoEngineFromData } from '../src/lib/eso-engine';
import { loadInitData } from '../src/lib/eso-engine/game-data';

/** Passive rules whose regex matches no skill description. */
const ORPHAN_PASSIVE_RULES = [
  '42749', // Werewolf form movement speed (no linked skill)
  '42773', // Exploitation — current description no longer grants Minor Prophecy
  '42774', // Illuminate — current description grants Armor, not Minor Sorcery
  '42781', // Hemorrhage — description reworded ("Critically striking", Critical Chance)
  '42789', // Shadow ability duration (no linked skill)
  '42808', // Combustion — Burning/Poisoned status effects (no linked skill)
  '42825', // Dragonknight DoT damage + duration (no linked skill)
  '42826', // Dragonknight Fiery Breath/Searing Strike duration (no linked skill)
  '42856', // Burning Heart — id now points at World in Ruin
  '42864', // Expert Summoner — description says "summoned combat pet"
  '42870', // Draconic Power Health Recovery (no linked skill)
  '42885', // Magicka Recovery (no linked skill)
  '42901', // Warmth — id now points at Traumatic Burns
  '42914', // Snare effectiveness (no linked skill)
  '42925', // Assassination Critical Chance (no linked skill)
  '42930', // Weapon/Spell Damage and Armor (no linked skill)
  '42953', // Sneak stun duration (no linked skill)
  '43453', // Harnessed Quintessence — description grants flat damage, not %
  '43567', // Erudite's Rigor — description reworked
  '43578', // Erudite's Rigor (duplicate rule, same regex)
  '43583', // Cycle Unending — "increasing the potency of your damage done"
  '43589', // Font of Power — description carries a "?%" placeholder
  '43591', // Sphere of Influence — description reworked (shield + recovery)
];

/** Active rules whose regex matches no skill description. */
const ORPHAN_ACTIVE_RULES = [
  '42678', // While slotted: Major Prophecy (no linked skill)
  '42680', // While slotted: Major Prophecy and Savagery (no linked skill)
  '42681', // While slotted: Major Prophecy and Savagery (no linked skill)
  '42683', // While slotted: Major Savagery and Prophecy (no linked skill)
  '42684', // While slotted: Minor Fortitude (no linked skill)
  '42685', // While slotted: Minor Fortitude + Minor Endurance (no linked skill)
  '42686', // While slotted: Minor Fortitude/Endurance/Intellect (no linked skill)
  '42688', // While slotted: Major Brutality and Sorcery (no linked skill)
  '42696', // Northern Storm — description reworked (Sleet Storm), no "damage done increases"
  '42704', // Molten Weapons — description reworked ("Major Brutality, increasing…")
  '42705', // Hircine's Rage — id now points at Hircine's Bounty
  '42715', // Standard of Might — Dragonknight Standard description reworked
  '42724', // Ferocious Roar — id now points at Roar
  '42725', // While slotted: Max Magicka (no linked skill)
  '42730', // Crystal Fragments — id now points at Crystal Shard
  '42732', // Molten Whip — id now points at Lava Whip
  '42735', // Protective Scale — id now points at Wing Buffet
  '42736', // Protective Scale (duplicate regex, "damage taken" vs "damage taken from")
  '42737', // Concealed Weapon — id now points at Veiled Strike
  '42738', // While slotted: Minor Expedition (no linked skill)
  '42740', // Grim Focus — description reworked (no Weapon/Spell Damage stacks)
  '42742', // While slotted: Max Stamina (no linked skill)
  '42746', // Brutal Pounce — id now points at Pounce
  '43443', // Evil Hunter — id now points at Expert Hunter
  '43459', // Arcanist's Domain — "Entering this vortex" vs "Standing in this vortex"
  '43462', // While slotted: Major Brutality and Major Sorcery (no linked skill)
  '43477', // While slotted: Major Berserk (no linked skill)
  '43500', // While slotted: Major Prophecy and Savagery (no linked skill)
  '43540', // While transformed: Max Stamina (no linked skill)
  '43547', // Smash Class Mastery (DK) — description reworked
  '43548', // Smash Class Mastery (DK) generic rule — description reworked
  '43549', // Grants Minor Expedition (no linked skill)
  '43550', // Druid's Resurgence — description reworked
  '43551', // Assassin's Misery — description reworked
  '43552', // Warrior's Opportunity — description reworked
  '43553', // Link block amount/cost (no linked skill)
  '43554', // Smash Class Mastery (NB) — description reworked
  '43555', // Smash Class Mastery (TE) — description reworked
  '43556', // Smash Class Mastery Sacred Ground (TE) — description reworked
  '43557', // Smash Class Mastery (NE) — description reworked
];

/** Parse a UESP raw regex literal (`/pattern/flags`). */
function parseRegex(raw: string | null | undefined): RegExp | null {
  if (raw == null || raw === '') return null;
  const match = raw.trim().match(/^([/~@;%#'])(.*?)\1([gimsuy]*)$/);
  return match ? new RegExp(match[2], match[3]) : null;
}

/** Same normalization `ComputeEsoInputSkillValue` applies before matching. */
function normalizeDescription(rawDesc: string): string {
  return rawDesc
    .replace(/ {2}/g, ' ')
    .replace(/ {2}/g, ' ')
    .replace(/\n/g, ' ')
    .replace(/\r/g, ' ');
}

/** Rules (`passive` or `active`) whose regex matches no resolved description. */
function findZeroMatchRules(category: 'passive' | 'active'): string[] {
  const g = globalThis as any;
  const skills = g.g_SkillsData as Record<string, unknown>;
  const inputValues = g.g_LastSkillInputValues;

  const descriptions: string[] = [];
  for (const id of Object.keys(skills)) {
    let desc = '';
    try {
      desc = g.GetEsoSkillDescription(Number(id), inputValues, false, true) ?? '';
    } catch {
      /* skill with no description */
    }
    const raw = normalizeDescription(g.RemoveEsoDescriptionFormats(desc));
    if (raw !== '') descriptions.push(raw);
  }

  const rules = (g.g_EsoBuildRules?.[category] ?? {}) as Record<
    string,
    { matchRegex?: string | null }
  >;
  const zero: string[] = [];
  for (const [key, rule] of Object.entries(rules)) {
    const regex = parseRegex(rule.matchRegex);
    if (!regex) continue;
    let matches = 0;
    for (const desc of descriptions) {
      regex.lastIndex = 0;
      if (regex.test(desc)) {
        matches++;
        break;
      }
    }
    if (matches === 0) zero.push(key);
  }
  return zero.sort();
}

describe('D11 — orphan rules (matchRegex matches no skill description)', () => {
  beforeAll(() => {
    initEsoEngineFromData({ initData: loadInitData() });
    // Populate g_LastSkillInputValues through the real engine path; without it the
    // campaign toggles (Emperor, Authority, Domination, Tactician) are false positives.
    calculateBuild({
      character: {
        race: 'High Elf',
        class: 'Sorcerer',
        level: 50,
        attributes: { health: 0, magicka: 64, stamina: 0 },
      },
    });
  });

  it('matches the snapshot of orphan passive rules', () => {
    expect(findZeroMatchRules('passive')).toEqual(ORPHAN_PASSIVE_RULES);
  });

  it('matches the snapshot of orphan active rules', () => {
    expect(findZeroMatchRules('active')).toEqual(ORPHAN_ACTIVE_RULES);
  });

  it('the campaign toggles are NOT orphans once g_LastSkillInputValues is populated', () => {
    const zero = [...findZeroMatchRules('passive'), ...findZeroMatchRules('active')];
    // Emperor / Authority / Domination / Tactician only look orphan with empty input values.
    for (const key of ['43437', '43439', '43440', '43441']) {
      expect(zero).not.toContain(key);
    }
  });
});
