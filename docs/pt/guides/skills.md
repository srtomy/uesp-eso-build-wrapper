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

Um personagem pode substituir até **2 das suas 3** linhas de classe por linhas de outras classes — a escolha de quais é dele. Passe o quadro das linhas de classe em `character.subclasses`, com chave por **slot semântico**: `slotN` é a N-ésima linha real da classe em ordem alfabética, `Class Mastery` excluída (Dragonknight: slot1 = Ardent Flame, slot2 = Draconic Power, slot3 = Earthen Heart).

```ts
import { calculateBuild } from 'uesp-eso-build-wrapper';

const { stats } = calculateBuild({
  character: {
    race: 'Dark Elf',
    class: 'Dragonknight',
    level: 50,
    attributes: { health: 0, magicka: 0, stamina: 64 },
    subclasses: {
      // forma canônica: os três slots, bases explícitas
      slot1: { fromClass: 'Sorcerer', skillLine: 'Dark Magic' }, // troca Ardent Flame
      slot2: { fromClass: 'Dragonknight', skillLine: 'Draconic Power' }, // base — original fica
      slot3: { fromClass: 'Dragonknight', skillLine: 'Earthen Heart' }, // base
    },
  },
});
```

O que os slots significam:

- Uma entrada com `fromClass` = a **própria** classe do personagem é uma **base**: a linha original daquela posição fica, e `skillLine` tem de corresponder a ela. Omitir o slot ou passar `null` é a mesma coisa (forma tersa) — a forma canônica acima apenas deixa o quadro completo explícito.
- Uma entrada de **outra** classe troca aquela linha: `skillLine` tem de pertencer a `fromClass` e nunca pode ser `Class Mastery`. No máximo 2 slots podem ser trocados (uma linha original tem de ficar), e a mesma classe de origem não pode ser usada duas vezes.
- Skills de uma linha **trocada** são desaprendidas no jogo — passivas ou skills de barra de uma linha trocada lançam um `Error` descritivo antes do cálculo rodar. Skills das linhas que ficam e das linhas de entrada são permitidas.

Use `listClassSkillLines(className)` para ver o slot de cada linha da classe:

```ts
import { listClassSkillLines } from 'uesp-eso-build-wrapper';

listClassSkillLines('Dragonknight');
// [
//   { skillLine: 'Ardent Flame', subclassSlot: 1 },
//   { skillLine: 'Draconic Power', subclassSlot: 2 },
//   { skillLine: 'Earthen Heart', subclassSlot: 3 },
// ]
```

Os números dos slots são uma semântica do wrapper — **não** mapeiam 1:1 para os campos do save da UESP. Internamente, cada slot trocado é traduzido para o campo da UESP da linha substituída; a linha alfabeticamente última (índice 4 da UESP, sem campo `SubclassN` lá) viaja pelo campo de `Class Mastery` que o editor da UESP nunca preenche — seguro porque o motor só compara nomes de linhas (`IsEsoSkillSubclassed`, apenas custo). O `debugBuild().subclasses` lê de volta o quadro completo dos três slots do engine, para você conferir o que foi injetado.

## Class Mastery (Update 44+)

A Class Mastery é um sistema **paralelo** ao subclass: escolha no máximo **2 das 5** passivas de Class Mastery da classe. O jogo exige *não estar usando o sistema de subclass* — declarar `classMastery` junto com qualquer slot trocado de subclass lança erro.

```ts
import { listClassMasteryPassives } from 'uesp-eso-build-wrapper';

const { stats } = calculateBuild({
  character: {
    race: 'Dark Elf',
    class: 'Dragonknight',
    level: 50,
    attributes: { health: 0, magicka: 0, stamina: 64 },
    classMastery: {
      passives: listClassMasteryPassives('Dragonknight').slice(0, 2).map((p) => p.abilityId),
    },
  },
});
```

- `listClassMasteryPassives(class)` lista as 5 opções da classe. A `listClassPassives` não as inclui — são escolhas separadas, não passivas comuns de classe.
- As escolhas são declaradas via `classMastery.passives` **apenas**; um id de passiva de Class Mastery em `passiveSkills` lança um erro de contrato (burlaria a exclusividade e o limite de 2-de-5).
- O pré-requisito de level 50 nas linhas de classe é sempre atendido num editor de builds (CP160) e não é validado.
