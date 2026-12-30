---
title: Skills & Passivas
---

# Skills & Passivas

## Barras de skill

Skills slotados importam mesmo que esta biblioteca calcule stats, não rotações de dano: o motor usa a barra ativa para decidir **efeitos condicionais** — passivas de skill line (ex.: passivas de Destruction Staff só se aplicam com uma skill de staff na barra) e bônus de set condicionais.

```ts
const { stats } = calculateBuild({
  character: { /* ... */ },
  skillBars: {
    bar1: [
      { skillId: 28807, morphIndex: 2 }, // Crystal Fragments (segundo morph)
      { skillId: 24322 },                // Mages' Fury (sem morph)
    ],
    bar2: [
      { skillId: 29073, morphIndex: 1 }, // Boundless Storm (primeiro morph)
    ],
  },
  activeWeaponBar: 1, // padrão — qual barra está ativa
});
```

Cada [SkillSlot](/api/interfaces/SkillSlot) aceita:

| Campo | Descrição |
| --- | --- |
| `skillId` | ID do skill base (sem morph) — chave de lookup do motor. |
| `morphSkillId` | Ability ID opcional do morph equipado; usado para resolver o texto correto da descrição. |
| `morphIndex` | `0` base (padrão), `1` primeiro morph, `2` segundo morph. |

Até 6 skills por barra. `activeWeaponBar` também seleciona quais itens de arma (`MainHand1/OffHand1` vs `MainHand2/OffHand2`) contam para encantamentos e bônus de set.

## Passivas

Passivas são desbloqueadas por **ability ID**. As funções de catálogo dão os IDs — cada passiva aparece uma vez por rank, então escolha o rank desejado (normalmente o último):

```ts
import {
  listRacialPassives,      // passivas de raça, ex.: listRacialPassives('High Elf')
  listClassPassives,       // passivas de classe (3 skill lines)
  listPassivesBySkillLine, // qualquer linha: 'Heavy Armor', 'Undaunted', 'Destruction Staff', ...
  listAvailableSkillLines, // todos os nomes válidos de skill line
} from 'uesp-eso-build-wrapper';

const idsPassivas = [
  ...listRacialPassives('High Elf'),
  ...listClassPassives('Sorcerer'),
  ...listPassivesBySkillLine('Light Armor'),
  ...listPassivesBySkillLine('Undaunted'),
]
  .filter((p) => p.rank === p.maxRank) // o catálogo lista todos os ranks — fique com o mais alto
  .map((p) => p.abilityId);

const { stats } = calculateBuild({
  character: { /* ... */ },
  passiveSkills: idsPassivas,
});
```

O efeito de cada passiva é aplicado pelo motor casando o texto da descrição — o mesmo mecanismo que o editor da UESP usa.

## Passivas de raça automáticas

`autoPassives: true` espelha o checkbox "Auto Purchase Racial Passives" da UESP: injeta automaticamente as **passivas de rank máximo da raça selecionada**.

```ts
const { stats } = calculateBuild({
  character: { race: 'High Elf', /* ... */ },
  autoPassives: true,
});
```

Cobre apenas passivas **de raça** — passivas de classe e de skill line devem ser passadas explicitamente via `passiveSkills`.

## Passivas inerentes (bônus/penalidades de armadura)

O editor da UESP carrega sozinho o baseline `ESO_FREE_PASSIVES` — os Light/Medium/Heavy Armor Bonuses
e Penalties inerentes, raciais, craft e algumas ativas grátis. `autoInherentPassives: true` espelha
isso: o motor aplica essas passivas além de `passiveSkills`.

```ts
const { stats } = calculateBuild({
  character: { /* ... */ },
  items: itensEquipados,
  autoInherentPassives: true,
});
```

As entradas de armadura são gated por peça equipada, então sem armadura daquele peso elas não
contribuem em nada. Use `listInherentPassives()` para enumerá-las — por exemplo, para marcá-las como
adquiridas numa UI.

## Subclass (Update 44+)

Um personagem pode substituir até **2 das suas 3** linhas de classe por linhas de outras classes. Passe as linhas subclassadas em `character.subclasses`, com chave pelo slot de subclass da UESP (`slot1`–`slot3` — os mesmos campos `SubclassN`/`SubclassSkillLineN` que o editor da UESP salva):

```ts
import { calculateBuild } from 'uesp-eso-build-wrapper';

const { stats } = calculateBuild({
  character: {
    race: 'Dark Elf',
    class: 'Dragonknight',
    level: 50,
    attributes: { health: 0, magicka: 0, stamina: 64 },
    subclasses: {
      slot1: { fromClass: 'Sorcerer', skillLine: 'Dark Magic' },
      slot3: { fromClass: 'Nightblade', skillLine: 'Shadow' },
    },
  },
});
```

O que os slots significam:

- `slotN` é o `skilllineindex` da UESP: a posição da linha de classe na lista de linhas da classe ordenada **alfabeticamente**, incluindo `Class Mastery`. Um dos slots 1–3 é sempre ocupado por `Class Mastery` (slot 1 para Arcanist/Sorcerer, slot 2 para as demais classes) e não pode ser subclassado — então cada classe tem dois slots utilizáveis, e a linha alfabeticamente última (índice 4) não tem campo `SubclassN`.
- `fromClass` não pode ser a classe do personagem, não pode repetir entre slots, e `skillLine` tem de pertencer a `fromClass` (nunca `Class Mastery`). Violações lançam um `Error` descritivo antes do cálculo rodar.

Use `listClassSkillLines(className)` para ver o slot de cada linha da classe:

```ts
import { listClassSkillLines } from 'uesp-eso-build-wrapper';

listClassSkillLines('Dragonknight');
// [
//   { skillLine: 'Ardent Flame', subclassSlot: 1 },
//   { skillLine: 'Draconic Power', subclassSlot: 3 },
//   { skillLine: 'Earthen Heart', subclassSlot: null }, // sem campo SubclassN (índice 4 da UESP)
// ]
```

Os dados injetados mapeiam 1:1 para o `g_EsoBuildSubclassData` do engine (e para os campos `SubclassN`/`SubclassSkillLineN` do save da UESP). O `debugBuild()` expõe os slots injetados em `subclasses`.
