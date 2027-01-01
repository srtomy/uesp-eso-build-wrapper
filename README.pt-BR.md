# uesp-eso-build-wrapper

[![CI](https://github.com/srtomy/uesp-eso-build-wrapper/actions/workflows/ci.yml/badge.svg)](https://github.com/srtomy/uesp-eso-build-wrapper/actions/workflows/ci.yml)
[![codecov](https://codecov.io/gh/srtomy/uesp-eso-build-wrapper/graph/badge.svg)](https://codecov.io/gh/srtomy/uesp-eso-build-wrapper)
[![npm](https://img.shields.io/npm/v/uesp-eso-build-wrapper.svg)](https://www.npmjs.com/package/uesp-eso-build-wrapper)
[![Docs](https://img.shields.io/badge/docs-online-2564eb)](https://srtomy.github.io/uesp-eso-build-wrapper/pt/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node >=26](https://img.shields.io/badge/node-%3E%3D26-brightgreen)](https://nodejs.org/en/download/)

> **Read in [English](README.md).**

Um wrapper Node.js/TypeScript em torno do motor de cálculo do [UESP ESO Build Editor](https://github.com/uesp/uesp-esochardata).

Calcule as **Computed Character Statistics** de Elder Scrolls Online — Health, Magicka, Stamina, mitigação, chance de crítico, regeneração e mais de 200 — usando as fórmulas da própria UESP. Sem reimplementar nenhuma fórmula.

## O que é?

Isto **não é um cliente HTTP da UESP**. A biblioteca executa o motor de cálculo da UESP **localmente, dentro do seu processo Node.js**, e expõe os resultados numa API tipada:

```text
Aplicação
    ↓
uesp-eso-build-wrapper (API TypeScript)
    ↓
Camada de compatibilidade Node.js (globals de browser + DOM mínimo)
    ↓
UESP esoEditBuild.js (executado in-process via vm.runInThisContext)
    ↓
Funções de cálculo UESP → ComputedStats
```

Você injeta os inputs, o próprio código da UESP calcula cada stat, você lê de volta um objeto tipado.

## Por que esta biblioteca?

- **Precisão de referência** — o mesmo motor `esoEditBuild.js` do [esobuilds.uesp.net](https://esobuilds.uesp.net), mantido pela UESP e atualizado a cada patch.
- **Sem reimplementar fórmulas** — o wrapper contém zero matemática de ESO. Quando um stat parece errado depois de um patch, a correção está sempre nos *dados* do jogo alimentados ao motor, nunca no código do wrapper. É isso que mantém a precisão entre patches.
- **Local e síncrono** — `calculateBuild()` não faz nenhuma requisição de rede. O motor roda in-process; os dados do jogo vêm no pacote e os itens são fornecidos pela sua aplicação.
- **Aceita payloads de item diretamente** — equipamentos no shape `UespItemApiData` plugam direto em `BuildInput.items`.
- **Nativo TypeScript** — inputs/outputs tipados, [API Reference](https://srtomy.github.io/uesp-eso-build-wrapper/api/) documentada com TSDoc, além de funções de catálogo em runtime (`listAvailableBuffs`, `listRacialPassives`, …) para descobrir nomes válidos.

## Propriedades principais

- Executa o motor de cálculo UESP vendored localmente (`vendor/uesp-esochardata`)
- **Sem rede para calcular builds** — ver [Precisa de internet?](https://srtomy.github.io/uesp-eso-build-wrapper/pt/architecture#precisa-de-conexao-com-a-internet)
- Não reimplementa as fórmulas de stats do ESO
- API síncrona; o motor inicializa uma vez por processo (singleton, chamadas seguintes são no-op)
- Zero dependências de runtime — Node.js puro
- 204 computed stats por build

## Instalação

```bash
npm install uesp-eso-build-wrapper
```

## Quick Start

Os dados do jogo vêm junto com o pacote — nenhum arquivo extra para copiar.

```ts
import { initEsoEngineFromData, calculateBuild } from 'uesp-eso-build-wrapper';

initEsoEngineFromData(); // uma vez por processo — usa os dados embarcados

const { stats, setToggles } = calculateBuild({
  character: {
    race: 'High Elf',
    class: 'Sorcerer',
    level: 50,
    attributes: { health: 0, magicka: 64, stamina: 0 },
  },
});

console.log(stats.Health);       // 16000
console.log(stats.Magicka);      // 19104
console.log(stats.SpellDamage);  // 1000
console.log(setToggles);         // [] — set toggles que se aplicam a este build
```

Para fixar ou patchear os dados, passe o seu próprio artefato — `loadInitData()` devolve o JSON embarcado (útil para conferir o `_meta` antes), ou forneça um `UespInitData` já parseado de onde quiser:

```ts
import { initEsoEngineFromData, loadInitData } from 'uesp-eso-build-wrapper';

initEsoEngineFromData({ initData: loadInitData() });
```

## Build completa com itens

O Quick Start deixa `items` vazio. Aqui vai um Sorcerer de magicka com armadura leve — set de 5 peças, elmo de monstro, cajado de inferno, comida, buffs e passivas raciais/de classe:

```ts
import {
  calculateBuild,
  initEsoEngineFromData,
  listClassMasteryPassives,
  listClassPassives,
  listRacialPassives,
  type UespItemApiData,
} from 'uesp-eso-build-wrapper';

initEsoEngineFromData(); // uma vez por processo — usa os dados embarcados

// Order's Wrath (5 peças): os campos de set bonus definem os bônus de 2 a 5 peças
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

// Uma peça de Order's Wrath de armadura leve — só os campos que o motor lê são necessários
const owPiece = (
  equipType: string,
  armorRating: string,
  enchantDesc: string,
): UespItemApiData => ({
  itemId: '0', // o id da variante vem da sua fonte de itens
  type: '2', // armadura
  armorType: '1', // leve
  equipType, // 4=Shoulders, 3=Chest, 13=Hands, 9=Legs, 8=Waist
  armorRating,
  trait: '18', // Divines
  traitDesc: 'Increases Mundus Stone effects by 9.1%.',
  enchantDesc,
  ...ordersWrath,
});

const { stats, setToggles } = calculateBuild({
  character: {
    race: 'High Elf',
    class: 'Sorcerer',
    level: 50,
    attributes: { health: 0, magicka: 64, stamina: 0 },
    mundusStone: 'The Thief',
    championPoints: 160,
    // Class Mastery: escolha 2 das 5 da classe (exige não usar subclassing)
    classMastery: {
      passives: listClassMasteryPassives('Sorcerer').slice(0, 2).map((p) => p.abilityId),
    },
  },
  items: {
    Head: {
      itemId: '95045',
      name: 'Slimecraw Mask',
      type: '2', // armadura
      armorType: '1', // leve
      equipType: '1',
      armorRating: '1221',
      trait: '18', // Divines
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
      itemId: '0', // o id da variante vem da sua fonte de itens
      name: 'Inferno Staff',
      type: '1', // arma
      weaponType: '12', // cajado de inferno
      equipType: '6',
      weaponPower: '1335',
      trait: '3', // Precise
      traitDesc: 'Increases Weapon and Spell Critical by 7.2%.',
    },
    Food: {
      itemId: '23274',
      type: '4', // comida
      abilityDesc:
        'Increase Max Health by 3094 and Max Magicka by 2856 for 2 hours. Magicka Recovery by 315.',
    },
  },
  activeBuffs: ['Major Prophecy', 'Major Sorcery'],
  passiveSkills: [
    ...listRacialPassives('High Elf'),
    ...listClassPassives('Sorcerer'),
  ]
    .filter((p) => p.rank === p.maxRank) // o catálogo lista todos os ranks — fique com o mais alto
    .map((p) => p.abilityId),
});

console.log(stats.Health);          // 19094  (16000 base + 3094 da comida)
console.log(stats.Magicka);         // 27617
console.log(stats.SpellDamage);     // 3266
console.log(stats.SpellCrit);       // 0.519  (fração — ×100 = 51,9%)
console.log(stats.SpellCritDamage); // 0.58   (fração — 58%; 5 peças de Order's Wrath dão +8%)
console.log(setToggles);            // []
```

Os payloads de item são `UespItemApiData` — o mesmo shape usado pelo UESP Build Editor. Só importam os campos que o motor lê: os campos de texto numéricos (`traitDesc`, `enchantDesc`, `setBonusDesc*` e o `abilityDesc` da comida) são interpretados e definem o resultado; campos cosméticos (`name`, `icon`, texto do item) são ignorados. Veja [Itens e Equipamentos](https://srtomy.github.io/uesp-eso-build-wrapper/pt/guides/items) para os slots, `enchantOverrides` e poções.

Para Champion Point nodes, barras de skill, toggle skills e set toggles, veja os [Guias](https://srtomy.github.io/uesp-eso-build-wrapper/pt/guides/character).

## Como funciona

1. `initEsoEngineFromData()` prepara globals de browser, semeia o motor com os dados do jogo (embarcados por padrão) e executa os scripts vendored da UESP via `vm.runInThisContext` — uma vez por processo.
2. `calculateBuild(input)` escreve sua build no estado do motor, roda o próprio `UpdateEsoComputedStatsList_Real()` do motor e devolve um envelope tipado `BuildCalculationResult`: `{ stats, setToggles }` (`stats` é `ComputedStats`, com chaves nomeadas e `raw`).

Detalhes: [Arquitetura](https://srtomy.github.io/uesp-eso-build-wrapper/pt/architecture) · [Primeiros Passos](https://srtomy.github.io/uesp-eso-build-wrapper/pt/getting-started) · [Lendo o Resultado](https://srtomy.github.io/uesp-eso-build-wrapper/pt/output).

## Documentação

Documentação completa em **Português (BR)** e **English** em
[**srtomy.github.io/uesp-eso-build-wrapper**](https://srtomy.github.io/uesp-eso-build-wrapper/pt/):

| Seção | Descrição |
| --- | --- |
| [Introdução](https://srtomy.github.io/uesp-eso-build-wrapper/pt/) | O que é, por que existe, propriedades principais |
| [Arquitetura](https://srtomy.github.io/uesp-eso-build-wrapper/pt/architecture) | Motor local, política de rede, fluxo de dados |
| [Primeiros Passos](https://srtomy.github.io/uesp-eso-build-wrapper/pt/getting-started) | Instalação, game data, primeiro cálculo |
| [Guias](https://srtomy.github.io/uesp-eso-build-wrapper/pt/guides/character) | Personagem, itens, Champion Points, buffs, skills |
| [Lendo o Resultado](https://srtomy.github.io/uesp-eso-build-wrapper/pt/output) | Os 204 computed stats, `debugBuild()` |
| [API Reference](https://srtomy.github.io/uesp-eso-build-wrapper/api/) | Gerada a partir do TSDoc (em inglês) |
| [Solução de Problemas](https://srtomy.github.io/uesp-eso-build-wrapper/pt/troubleshooting) | Problemas comuns (Next.js/serverless, stats errados...) |
| [Contribuindo](https://srtomy.github.io/uesp-eso-build-wrapper/pt/contributing) | Setup dev, testes, atualização após patch do ESO |

## Limitações

- O comportamento segue a versão vendored do motor UESP — suportar um patch novo do ESO significa atualizar os scripts vendored + game data e rodar os testes.
- O motor foi escrito para browsers em torno de estado global; o wrapper adapta isso para Node.js (init singleton, chamadas síncronas). Sem garantias de concorrência além das que o próprio motor oferece — ver [Solução de Problemas](https://srtomy.github.io/uesp-eso-build-wrapper/pt/troubleshooting).
- Requer Node.js >= 26. Bundlers/serverless precisam incluir `vendor/**` explicitamente (documentado em Solução de Problemas).

## Licença

MIT © srtomy

Este pacote inclui arquivos de [uesp/uesp-esochardata](https://github.com/uesp/uesp-esochardata) (MIT).  
Ver [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES) para detalhes.

Elder Scrolls Online é marca registrada de ZeniMax Media Inc. Este projeto não é afiliado nem endossado pela ZeniMax Media Inc.
