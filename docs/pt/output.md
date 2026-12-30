---
title: Lendo o Resultado
---

# Lendo o Resultado

`calculateBuild()` retorna um envelope [`BuildCalculationResult`](/api/interfaces/BuildCalculationResult) — `{ stats, setToggles }`. `stats` é o objeto [`ComputedStats`](/api/interfaces/ComputedStats) (stats nomeados mais `raw`).

```ts
const { stats, setToggles } = calculateBuild({ character: { /* ... */ } });
```

## Stats nomeados

Os stats mais usados são propriedades tipadas:

| Propriedade | Descrição |
| --- | --- |
| `Health` / `Magicka` / `Stamina` | Pools máximos de recurso |
| `HealthRegen` / `MagickaRegen` / `StaminaRegen` | Regeneração |
| `WeaponDamage` / `SpellDamage` | Dano base |
| `WeaponCrit` / `SpellCrit` | Chance de crítico |
| `SpellCritDamage` / `WeaponCritDamage` | Bônus de dano crítico |
| `PhysicalResist` / `SpellResist` / `CritResist` | Resistências |
| `PhysicalPenetration` / `SpellPenetration` | Penetração de armadura |
| `DefensePhysicalMitigation` / `DefenseSpellMitigation` | Mitigação efetiva vs. ataques inimigos |
| `EffectivePower` / `EffectiveSpellPower` / `EffectiveWeaponPower` | Poder efetivo |
| `HealingDone` / `HealingTaken` | Modificadores de cura |
| `RunSpeed` / `SprintSpeed` | Velocidade de movimento |

Stats em percentual saem em unidades de percentual como o motor exibe (ex.: `12.5` = 12,5%).

## Todos os 204 stats: `stats.raw`

`raw` é o record completo de `g_EsoComputedStats` do motor — todo stat que o build editor da UESP mostra, incluindo os menos comuns (BashDamage, GroupHealing, ...):

```ts
for (const [statId, value] of Object.entries(stats.raw)) {
  console.log(statId, value);
}
```

::: tip
Os stat IDs são estáveis — são as próprias chaves de `g_EsoComputedStats` do motor (UESP versão 49+). Se precisar de um stat que não está na lista nomeada, acesse via `stats.raw.<StatId>`.
:::

## Catálogo de stats: `listComputedStatMeta()`

O motor também carrega os metadados de cada stat: label da UESP, formato da unidade, categoria e ordem de exibição. `listComputedStatMeta()` expõe esse catálogo para renderizar qualquer stat sem tabela hardcoded de label/unidade:

```ts
import { listComputedStatMeta } from 'uesp-eso-build-wrapper';

const meta = listComputedStatMeta(); // 204 entradas, ordem de exibição da UESP

meta.find((m) => m.statId === 'DamageDone');
// { statId: 'DamageDone', title: 'Damage Done', display: '%', category: 'damagedone', idx: 14, suffix: '' }
```

Cada entrada é um [`ComputedStatMeta`](/pt/api/interfaces/ComputedStatMeta):

| Campo | Significado |
| --- | --- |
| `statId` | Chave em `stats.raw` |
| `title` | Label de exibição da UESP (ex. `"Damage Done"`) |
| `display` | Formato do valor — `"%"` / `"%2"` significa que o valor cru é uma **fração** (0.12 = 12%: multiplique por 100 para exibir); `""` é valor absoluto; `"round2"`, `"resist"`, `"elementresist"`, `"critresist"` têm formatação própria do motor |
| `category` | Grupo do motor (ex. `"basic"`, `"damagedone"`, `"statuseffect"`) |
| `idx` | Posição dentro da categoria na lista de exibição da UESP (por categoria) |
| `suffix` | Sufixo de exibição quando houver (ex. `" secs"`, `" m/s"`) |

As entradas vêm na ordem de exibição do motor: categoria por categoria, depois `idx` crescente dentro de cada categoria. Requer `initEsoEngineFromData()`.

## Toggles de set aplicáveis: `setToggles`

Alguns bônus de set têm condição que o motor não consegue inferir (ex. "após interromper um inimigo", "fora de combate"). A UESP Build Editor os expõe como checkboxes manuais. O `calculateBuild()` informa quais se aplicam à build atual:

```ts
const { setToggles } = calculateBuild(input);

setToggles;
// [
//   { id: "Ansuul's Torment",                setId: "Ansuul's Torment", label: "Ansuul's Torment" },
//   { id: "Ansuul's Torment (Bonus Damage)", setId: "Ansuul's Torment", label: "Ansuul's Torment (Bonus Damage)" },
// ]
```

É a lista dos toggles **aplicáveis** (o set está equipado com peças suficientes e qualquer requisito da rule é atendido) — não dos ligados. Para ligar um, passe o `id` dele em [`BuildInput.toggledSetBonuses`](/api/interfaces/BuildInput):

```ts
calculateBuild({
  ...input,
  toggledSetBonuses: ["Ansuul's Torment"],
});
```

Vazia quando a build não equipa nenhum set com toggle condicional.

Toggles com stack (ex.: Sergeant's Mail) só contribuem quando um count é informado via [`BuildInput.toggledSetBonusCounts`](/api/interfaces/BuildInput); cada `SetToggle` expõe `minTimes`/`maxTimes`/`count`. Veja [Buffs & Toggle Skills](/pt/guides/buffs-and-toggles).

## Depurando uma discrepância

Quando um stat não bate com o esperado, o [debugBuild()](/api/functions/debugBuild) devolve o quadro completo: todo valor de input por categoria (item, set, buff, CP, mundus, food, skill) e **qual fonte contribuiu cada valor**:

```ts
import { debugBuild } from 'uesp-eso-build-wrapper';

const info = debugBuild(input);
console.log(info.inputValues.Set);     // o que cada bônus de set contribuiu
console.log(info.statSources.SpellDamage); // quem setou SpellDamage, em ordem
```

Ele roda o mesmo cálculo — use em testes ou debug local, não em caminhos de produção.

### Breakdown por stat (`statDetails`)

O `debugBuild()` também devolve `statDetails`: para cada stat computado, a mesma decomposição de fórmula que o painel "Detalhes" da UESP mostra — o `value` final, o `preCapValue` (após arredondamento, antes dos caps de min/max) e os `terms` em ordem (um por operando da fórmula, sem os operadores):

```ts
const stamina = info.statDetails.Stamina;
// {
//   value: 19104,
//   preCapValue: 19104,
//   terms: [
//     { expression: "220 * Level + 1000", text: "12000", prefix: "", value: 12000 },
//     { expression: "111 * Attribute.Stamina", text: "+7104", prefix: "+", value: 7104 },
//     // ...
//     { expression: "1 + Skill.Stamina + Buff.Stamina", text: "x1", prefix: "x", value: 1 },
//   ],
// }
```

- **Diagnóstico e volátil entre patches** — os tokens de `expression` vêm do `stat.compute` do próprio engine e podem mudar entre patches do ESO; não construa recursos estáveis em cima deles.
- **Os termos são operandos, não uma conta passo a passo** — produtos, arredondamento após `*` e caps de min/max acontecem dentro do engine; somar os termos não reproduz o `value`.
- **Precisão de exibição** — operandos não inteiros são capturados do texto renderizado pelo engine (`toFixed(3)`), então `value` tem no máximo 3 casas decimais. `text` é o rótulo pronto para exibir (`+7104`, `x1`, `-1`); `prefix` e `value` são sua leitura estruturada.
- Em falha de fórmula `value` é `"ERR"` e `preCapValue` é `null`; uma dependência com falha pode cascatear `NaN` nos stats dependentes (o mesmo `NaN` exibido em `computedStats`); quando nenhum texto de operando foi capturado para o stat, `terms` é `[]`.
- `preCapValue` é o valor do engine após arredondamento e antes dos caps de min/max; com os dados de jogo atualmente empacotados os caps são inertes, então hoje ele é igual a `value`.
- A formatação final de exibição (`%`, sufixo, arredondamento, título) continua vindo de [`listComputedStatMeta()`](/api/functions/listComputedStatMeta) — igual ao `stats.raw`.
