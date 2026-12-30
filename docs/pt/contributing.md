---
title: Contribuindo
---

# Contribuindo

Este guia cobre o desenvolvimento da biblioteca. Para docs de consumo, comece na [Introdução](/pt/).

## Setup de desenvolvimento

```bash
git clone --recurse-submodules https://github.com/srtomy/uesp-eso-build-wrapper.git
cd uesp-eso-build-wrapper
npm ci
npm test
```

Se clonou sem `--recurse-submodules`:

```bash
git submodule update --init --recursive
npm ci
```

`npm test` (e `test:coverage` / `test:fixtures`) roda `scripts/check-submodules.mjs` primeiro (hook `pretest`): se `vendor/uesp-esochardata` ou `vendor/uesp-esolog` estiver vazio, falha na hora com o comando para corrigir, em vez de rodar o engine silenciosamente sem o `esoskills.js`. Também dá para rodar direto com `npm run check:submodules`.

## Rodando os testes

```bash
npm test                                   # todos os testes
npx vitest run tests/engine.test.ts        # arquivo único
npx vitest run --reporter=verbose -t "baseline"  # por padrão de nome
```

Os testes rodam em **fork único** (`singleFork: true`): o motor UESP escreve em globals do `process` e não é concurrency-safe.

## Princípio central

**Nunca implemente fórmulas do jogo.** Todo cálculo de stats é responsabilidade exclusiva do motor UESP vendored (`esoEditBuild.js`). O único trabalho do wrapper é injetar inputs nesse motor e ler os outputs. Se um valor de stat parece errado, a correção está sempre nos dados alimentados ao motor — nunca em matemática do wrapper.

## Atualizando depois de um novo patch de ESO

Duas fontes mudam a cada patch:

**1. Scripts do motor** (submódulo `vendor/uesp-esochardata/`):

```bash
cd vendor/uesp-esochardata
git fetch origin && git merge origin/master
cd ../..
```

**2. Dados do jogo** (`vendor/uesp-data/uesp-game-data.json`):

O arquivo é um **artefato** commitado no repo: o campo `_meta` registra de qual
patch e fonte ele veio. Este repo nunca busca da UESP — a aquisição fica fora da
superfície pública. Atualize o artefato para o novo patch e commite.

Depois:

1. Commite os dados do jogo atualizados (incluindo o marcador `_meta` de patch)
2. Rode `npm test`
3. Atualize os golden values em `tests/engine.test.ts` se mudaram **intencionalmente** (patch de fórmula)

## Validação dos fixtures

`tests/build-fixtures.test.ts` auto-descobre todo `tests/fixtures/*.json` e assere cada valor de `expectedStats` contra o wrapper, sem tolerância. Os fixtures são capturas golden do editor da UESP, commitadas como oráculo do projeto — o pacote público nunca as regera. `npm run test:fixtures` roda só essa suíte.

Para depurar uma build única, `npm run test:build <caminho-do-build.json>` imprime os stats do wrapper para uma build no formato do fixture (`BuildInput` + `expectedStats`).

> Fixtures podem travar a versão de regras da UESP com que foram capturadas em `_meta.rulesVersion` (ex.: `"51"`). Quando ela difere do `vendor/uesp-data/uesp-game-data.json`, a suíte falha com aviso de staleness — regenere o game data ou recapture o build.

## Pull requests

- Uma feature ou fix por PR
- Todos os testes, lint e format precisam passar — CI é obrigatório para mergear (veja `docs/CI-PIPELINE.md`)
- Adicione ou atualize testes para qualquer mudança de comportamento
- Títulos seguem Conventional Commits (`feat:`, `fix:`, `chore:` …)
