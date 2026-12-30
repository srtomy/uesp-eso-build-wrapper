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
4. Rode `npm run test:fixtures`; se algum fixture divergir depois da mudança de vendor, recapture-o do editor da UESP e atualize `expectedStats` (veja abaixo)

## Validação dos fixtures

`tests/build-fixtures.test.ts` auto-descobre todo `tests/fixtures/*.json` e assere cada valor de `expectedStats` contra o wrapper, sem tolerância. Os fixtures são capturas golden do editor da UESP, commitadas como oráculo do projeto — o pacote público nunca as regera. `npm run test:fixtures` roda só essa suíte.

Para depurar uma build única, `npm run test:build <caminho-do-build.json>` imprime os stats do wrapper para uma build no formato do fixture (`BuildInput` + `expectedStats`).

> Fixtures podem travar a versão de regras da UESP com que foram capturadas em `_meta.rulesVersion` (ex.: `"51"`). Quando ela difere do `vendor/uesp-data/uesp-game-data.json`, a suíte falha com aviso de staleness — regenere o game data ou recapture o build.

### Renovando fixtures golden stale

Quando `npm run test:fixtures` falha, a mensagem de erro lista os stats divergentes e uma dica de triagem. Trate assim:

1. **Vendor mudou?** Se alguma fonte vendored mudou neste patch (`vendor/uesp-esochardata/`, `vendor/uesp-esolog/` ou `vendor/uesp-data/uesp-game-data.json`), o golden provavelmente está stale. Recrie a build do fixture no editor da UESP (mesmo personagem, itens, buffs, CP e skills), capture os stats mostrados pelo site, atualize só as entradas alteradas de `expectedStats` (e `_meta.rulesVersion` / `_meta.gameVersion` quando existirem) e revise o diff.
2. **Vendor não mudou?** Se nem o motor nem os dados do jogo mudaram, a divergência é bug de mapeamento do wrapper — corrija o wrapper, nunca o golden.
3. Rode de novo `npm run test:fixtures` e `npm test`; a atualização do fixture vai no mesmo PR da mudança de vendor.

Não regenere nem afrouxe fixtures só para deixar a suíte verde (D3).

## Pull requests

- Uma feature ou fix por PR
- Todos os testes, lint e format precisam passar — CI é obrigatório para mergear (veja `docs/CI-PIPELINE.md`)
- Adicione ou atualize testes para qualquer mudança de comportamento
- Títulos seguem Conventional Commits (`feat:`, `fix:`, `chore:` …)
