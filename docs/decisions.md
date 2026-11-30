# Registro de decisões — uesp-eso-build-wrapper

Decisões travadas do wrapper, no formato do `reviewd` (DESIGN.md, Contrato
"Registro de decisões"). Mudar uma decisão `settled` exige atualizar este
arquivo na mesma PR — contornar sem tocar o registro é finding crítico.

Registro inicial (card 3), extraído da documentação existente; cada entrada
cita a origem.

---

## D1 — Zero reimplementação de fórmula ESO

- **Decisão:** o wrapper não contém matemática de ESO. Ele executa o engine
  UESP vendorado in-process; quando uma stat não bate após um patch, o conserto
  é no dado de jogo entregue ao engine, nunca em código do wrapper.
- **Alternativas descartadas:** reimplementar as fórmulas em TypeScript — deriva
  da referência a cada patch e deixa de ser "same engine as UESP".
- **Origem:** README.md ("No formula reimplementation") + docs/architecture.md
- **Status:** settled
- **Data:** 2026-11-30

## D2 — Dado de jogo é artefato versionado; o repo nunca busca na UESP

- **Decisão:** `vendor/uesp-data/uesp-game-data.json` é commitado e o `_meta`
  registra patch e origem. A regeneração sai de dumps SQL da UESP, fora do
  build/runtime; `calculateBuild()` não faz rede.
- **Alternativas descartadas:** buscar da API/SQL da UESP em runtime — quebra
  uso offline, determinismo do build e o contrato síncrono.
- **Origem:** docs/architecture.md (Vendor data)
- **Status:** settled
- **Data:** 2026-11-30

## D3 — Golden values travados nas fórmulas vendoradas

- **Decisão:** os testes travam valores golden do engine vendorado. Mudança
  intencional do upstream exige atualizar as expectativas na mesma PR, com
  vistoria; mudar o esperado para "ficar verde" é adulterar a prova.
- **Alternativas descartadas:** asserções frouxas (`toBeGreaterThan(0)`) — passam
  mesmo com fórmula errada.
- **Origem:** docs/architecture.md (pós-patch: "run the tests") + AGENTS.md
- **Status:** settled
- **Data:** 2026-11-30

## D4 — Engine roda via `vm.runInThisContext`, com DOM mockado

- **Decisão:** o engine vendorado é carregado por `vm.runInThisContext` (não
  `require()`), com `env-setup.ts` provendo o DOM/jQuery mínimo. Entradas vão
  para o DOM mockado; itens são injetados direto em `g_EsoBuildItemData`.
- **Alternativas descartadas:** importar o engine como módulo — ele assume
  `window`, jQuery e DOM de browser.
- **Origem:** AGENTS.md ("How it works") + docs/architecture.md
- **Status:** settled
- **Data:** 2026-11-30

## D5 — `input-stats.ts` é a fonte única das listas `STATS_*`

- **Decisão:** `STATS_UNIQUE_LIST`, `STATS_BASE_LIST` e `STATS_TYPE_LIST` moram
  em `input-stats.ts` e são atualizadas ali quando o PHP upstream mudar entre
  patches. `buildInputStats` é interno ao loader, não é reexportado.
- **Alternativas descartadas:** manter cópias no loader — divergência silenciosa
  entre o que o engine recebe e o que o pacote declara.
- **Origem:** AGENTS.md ("How it works", item 5)
- **Status:** settled
- **Data:** 2026-11-30

## D6 — Fator ×0.5 de arma de uma mão incide no encantamento, não no poder

- **Decisão:** o `enchantFactor *= 0.5` para `weaponType` 1/2/3/11 vale para o
  encantamento da arma. O `weaponPower` de uma arma de uma mão entra integral em
  `WeaponDamage`.
- **Alternativas descartadas:** aplicar o fator ao poder da arma — subestima o
  dano de builds com uma arma de uma mão.
- **Origem:** tests/one-hand-enchant-factor.test.ts (card #124)
- **Status:** settled
- **Data:** 2026-11-30
