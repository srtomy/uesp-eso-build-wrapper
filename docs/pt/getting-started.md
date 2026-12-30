---
title: Primeiros Passos
---

# Primeiros Passos

## Requisitos

- **Node.js >= 26** (veja `engines` no package.json)

## Instalação

```bash
npm install uesp-eso-build-wrapper
```

## Dados do jogo

Os dados do jogo (`UespInitData`) **vêm junto com o pacote** — o tarball carrega o `vendor/uesp-data/uesp-game-data.json`, o mesmo artefato commitado no repositório e atualizado a cada patch de ESO. O campo `_meta` registra de qual patch foi gerado — fixe ou atualize deliberadamente para que seus números correspondam a uma versão conhecida do jogo.

O wrapper não traz pipeline de aquisição de dados: o artefato é commitado no repo, embarcado no pacote e nunca é buscado da UESP em runtime.

## Inicialize o motor

Chame `initEsoEngineFromData()` **uma vez por processo**, antes de qualquer cálculo. Sem argumentos, ele carrega os dados embarcados. Chamadas seguintes são no-op.

```ts
import { initEsoEngineFromData } from 'uesp-eso-build-wrapper';

initEsoEngineFromData(); // dados do jogo embarcados
```

Para usar um artefato fixado ou patcheado, passe `initData` — `loadInitData()` devolve o JSON embarcado (útil para conferir o `_meta` antes), ou forneça um `UespInitData` já parseado:

```ts
import { initEsoEngineFromData, loadInitData } from 'uesp-eso-build-wrapper';

initEsoEngineFromData({ initData: loadInitData() });
```

O artefato cru também é exportado no subpath `./vendor/uesp-data/uesp-game-data.json` — `require('uesp-eso-build-wrapper/vendor/uesp-data/uesp-game-data.json')` em CJS, ou `import … with { type: 'json' }` em ESM.

## Seu primeiro cálculo

```ts
import { calculateBuild } from 'uesp-eso-build-wrapper';

const { stats } = calculateBuild({
  character: {
    race: 'High Elf',
    class: 'Sorcerer',
    level: 50,
    attributes: { health: 0, magicka: 64, stamina: 0 },
  },
});

console.log(stats.Health);       // 16000
console.log(stats.Magicka);      // 19104
console.log(stats.MagickaRegen); // 514
console.log(stats.SpellDamage);  // 1000
```

`calculateBuild()` retorna `{ stats, setToggles }`; `stats.raw` traz todos os 204 stats num record simples. Veja [Lendo o Resultado](/pt/output).

## Próximos passos

- [Personagem](/pt/guides/character) — cada campo da ficha
- [Itens & Equipamentos](/pt/guides/items) — gear da API de itens da UESP
- [Champion Points](/pt/guides/champion-points) — nodes de CP
- [Buffs & Toggle Skills](/pt/guides/buffs-and-toggles) — buffs nomeados e toggles
- [Skills & Passivas](/pt/guides/skills) — barras de skill, morphs, passivas
