# Stat breakdown (UESP "Detalhes" panel) — analysis

**Status:** analysis complete — recommendation **go** (diagnostic-only, see [Recommendation](#recommendation)).
**Date:** 2026-12-30
**Scope:** decide whether/how the wrapper can expose, per computed stat, the same
decomposition the UESP "Detalhes" panel shows. Analysis only: no feature code and
no formula reimplementation (D1).

## Question

Can `uesp-eso-build-wrapper` return, for each computed stat, the list of
formula operands and their values as the UESP editor displays them? For example:

```
Stamina                19104
  12000    220 * Level + 1000
  +7104    111 * Attribute.Stamina
  +0       Item.Stamina
  ...
  x1       1 + Skill.Stamina + Buff.Stamina
```

## What the engine already has

- `g_EsoComputedStats[statId].compute` is the engine's own **RPN array** of
  operands and operators (`*`, `+`, `-`).
- `UpdateEsoComputedStat` (`vendor/uesp-esochardata/resources/esoEditBuild.js:4556-4677`)
  evaluates that array with `eval` in the `inputValues` scope and folds the stack.
  Along the way it:
  - applies `stat.round` after each `*` (`:4587-4596`);
  - records `stat.preCapValue = result` before capping (`:4664`);
  - applies `stat.min` / `stat.max` to `stat.value` (`:4666-4667`);
  - on failure sets `stat.value = "ERR"` (`:4649-4660`);
  - writes each operand's rendered value (`prefix + value`) to the static DOM
    element `.esotbStatComputeValue` (`:4641-4644`).
- `CreateEsoComputedStatItems` (`:4884-4920`) builds those
  `.esotbStatComputeValue` / `.esotbStatComputeItem` elements once (with a
  `computeindex` attribute). `DisplayEsoComputedStat` (`:4693-4748`) only formats
  the **final** value (`%`, `%2`, `round2`, resist variants, suffix).
- The interactive UESP popup (`ShowEsoFormulaPopup` `:6064` /
  `MakeEsoFormulaInputs` `:6094`) is a **different** path: it renders
  `ConvertEsoFormulaToPrefix(stat.compute)` (`:6070`) and builds editable inputs
  from the variable names in `stat.compute`, reading values from
  `g_EsoBuildLastInputValues` / `g_EsoInputStatDetails` (`:6103`, `:6129-6130`);
  tweaking an input re-evaluates with `UpdateEsoComputedStat(..., false, true)`
  (`:5990`). It does **not** read `.esotbStatComputeValue` — those rendered
  per-term texts exist only on the stat element (`:4572` read, `:4908` creation,
  `:4641-4644` write).
- The wrapper calls `UpdateEsoComputedStatsList_Real(null, true)`
  (`src/lib/eso-engine/calculator.ts:706`). `noUpdate = true` only skips
  `DisplayEsoAllComputedStats`; the compute loop (`esoEditBuild.js:4377-4447`)
  still calls `UpdateEsoComputedStat` with default `saveResult = true`, so the
  `.esotbStatComputeValue` text writes already execute in Node.

## Gap in the wrapper today

- `calculateBuild()` returns `raw` as `Record<string, number>` (only
  `stat.value`); `EngineStatEntry` (`src/lib/eso-engine/engine-globals.ts:20-35`)
  does not even type `compute`.
- The mock DOM (`src/lib/eso-engine/env-setup.ts:98-101`) accepts `.text(...)`
  and discards it, so the per-term values are lost.
- `debugBuild()` exposes `computedStats`, `inputValues`, `cpNodes`, `statSources`
  and `subclasses`, but no per-term decomposition.

## Prototype: capture from the engine, no math

**Approach.** Wrap the engine's own `UpdateEsoComputedStat` only while a
calculation runs (same monkey-patch + `finally` restore pattern `debugBuild()`
already uses for `GetEsoInputValues`, `src/lib/eso-engine/debug.ts:101-120`).
During the call, intercept the jQuery mock for `#esoidStat_<statId>` and the
compute-value writes, record the text the engine itself produced for each
operand, and pair it with the operand tokens from `stat.compute`. The wrapper
evaluates **no** expression; prefix splitting mirrors the engine's own display
rule (`esoEditBuild.js:4631-4634`), not formula math.

**Reproduce:** `npx tsx scripts/spike-stat-details.ts` (committed prototype;
not shipped in the package).

**Observed** (build: High Elf Sorcerer level 50, stamina 64 attributes):

```json
{
  "iterations": 20,
  "cleanAvgMs": 28.717,
  "captureAvgMs": 17.919,
  "statsIdentical": true,
  "capturedStats": 204,
  "nonEmptyTermStats": 204,
  "stamina": {
    "value": 19104,
    "preCapValue": 19104,
    "terms": [
      { "expression": "220 * Level + 1000", "text": "12000", "prefix": "", "value": 12000 },
      { "expression": "111 * Attribute.Stamina", "text": "+7104", "prefix": "+", "value": 7104 },
      { "expression": "Item.Stamina", "text": "+0", "prefix": "+", "value": 0 },
      { "expression": "Set.Stamina", "text": "+0", "prefix": "+", "value": 0 },
      { "expression": "Food.Stamina", "text": "+0", "prefix": "+", "value": 0 },
      { "expression": "Mundus.Stamina", "text": "+0", "prefix": "+", "value": 0 },
      { "expression": "Skill2.Stamina", "text": "+0", "prefix": "+", "value": 0 },
      {
        "expression": "1 + Skill.Stamina + Buff.Stamina",
        "text": "x1",
        "prefix": "x",
        "value": 1
      }
    ]
  }
}
```

Evidence summary:

- **No math in the wrapper:** terms are exactly the text written by
  `UpdateEsoComputedStat`; expression strings come from `stat.compute`.
- **Same results:** `statsIdentical: true` — `raw` has the same key set (both
  directions) and identical values between a clean run and a captured run.
- **Complete:** 204 stats captured in one `calculateBuild()` pass, all 204 with
  at least one term (`nonEmptyTermStats`); Stamina terms verified non-empty.
- **Timing:** 20 interleaved runs after 8 warm-up iterations — clean 28.717 ms vs
  capture 17.919 ms average (single machine, Node + tsx). Capture is not slower
  here because the interception path avoids the mock's per-operand generic
  chain allocation; the honest takeaway is **no measurable overhead**, not a
  claimed speedup. Re-measure with the real implementation on the normal runner.

## Proposed contract

### Shape (in `BuildDebugInfo`, see surface decision below)

```ts
/** One operand of a computed stat formula, as evaluated/rendered by the engine. */
export interface StatTermDetail {
  /** Operand token from `stat.compute` (opaque, patch-volatile). Ex: "220 * Level + 1000" */
  expression: string;
  /** Engine-rendered term: prefix + formatted value, exactly as the panel shows. Ex: "+7104", "x1" */
  text: string;
  /** Leading operator the engine renders before the value. */
  prefix: '' | '+' | '-' | 'x';
  /** Numeric value parsed from `text`; `null` when not a finite number. */
  value: number | null;
}

/** Decomposition of one computed stat. */
export interface StatDetail {
  /** Final stat value — mirrors `stats.raw[statId]`; the engine uses "ERR" on formula failure. */
  value: number | 'ERR';
  /**
   * Pre-cap value (after rounding, before min/max); `null` when `value === 'ERR'`.
   * Derived per call by the wrapper — the engine never assigns `preCapValue`
   * on its error path, so the global holds `0`/stale data instead of `null`.
   */
  preCapValue: number | null;
  /** Operands in `stat.compute` order (operators are not listed). */
  terms: StatTermDetail[];
}

// BuildDebugInfo gains:
statDetails: Record<string, StatDetail>;
```

- Terms are listed in `compute` operand order; RPN operators are not exposed as
  terms (the engine panel shows the same operand list). `expression` is the raw
  engine token; `text` is the ready-to-display label; `prefix`, `value` are the
  structured parse of that label. Expose both text and structured fields so
  consumers don't have to render or parse the panel string themselves.
- `value` is repeated from `computedStats` on purpose: a detail entry is
  self-contained with its `preCapValue` and terms. `computedStats` stays as is.
- Keyed by the same `statId` used in `stats.raw` and
  `listComputedStatMeta()`.

### Surface: `debugBuild()` only

**Decision:** add `statDetails` to `BuildDebugInfo` (diagnostic API). Do **not**
change `calculateBuild()`'s return or `BuildInput`.

Why:

- `stat.compute` tokens are upstream formula internals that can change every
  patch. They are an unstable diagnostic contract, not a stable public result;
  putting them in `calculateBuild()` would promise stability the wrapper cannot
  keep.
- Zero cost in the hot path: `calculateBuild()` shape, types and runtime stay
  unchanged; capture runs only when `debugBuild()` is called.
- `debugBuild()` already wraps engine functions per call and returns deep
  diagnostics (`inputValues`, `statSources`, `cpNodes`, `subclasses`); one more
  capture fits that role and reuses the same restore-in-`finally` pattern.
- A `calculateBuild({ details: true })` flag would mix an output option into
  `BuildInput`, require conditional result typing or an always-present optional
  payload, and still expose an unstable diagnostic contract on the main surface.
- A `getStatDetails(statId | 'all')` reading the last calculation's globals
  would be stale/stateful (what if no build was calculated, or another one ran
  after?). If a thin public accessor is ever needed, prefer
  `getStatDetails(input, statId?)` over hidden last-run state — not needed now.

If a consumer (e.g. the editor UI) later proves `debugBuild()` too heavy or
awkward, a dedicated typed accessor can be promoted from it; `statDetails` is
the contract to reuse.

### Formatting (`%`, suffix, round, min/max, `ERR`)

- **Final display stays out of the wrapper.** `listComputedStatMeta()` already
  exposes `title`, `display` (`%`, `%2`, `round2`, resist variants, …), `suffix`,
  `category` and `idx`. Consumers format `value` with that metadata, same as
  today for `raw`.
- **Terms are engine-rendered operands** (`text`): the engine formats
  non-integer operands with three decimals (`toFixed(3)`, `:4636-4639`) before
  writing the DOM; `value` is parsed from that displayed text, so it inherits
  that 3-decimal display precision. Percent stats are raw fractions in both
  `value` and terms (the `%` formatting happens in `DisplayEsoComputedStat`).
- **`round`** (`floor`, `round`, `ceil`, `floor2`, `floor10`) is applied by the
  engine after `*` while folding (`:4587-4596`); terms show operands before that
  fold, and `value`/`preCapValue` reflect the rounding.
- **`min`/`max`** cap the final `value` only; `preCapValue` is the value after
  rounding and before caps (`:4664-4667`). Terms are unaffected.
- **`ERR`**: on formula error the engine sets `stat.value = "ERR"` and returns
  before assigning `preCapValue` (`:4649-4661`). `g_EsoComputedStats` is a
  singleton that persists across `calculateBuild()` calls (D4); the wrapper's
  reset block zeroes `value`/`preCapValue` before computing
  (`calculator.ts:188-200`), so after an error the global keeps `0` (stale in
  the raw engine, `undefined` on a first run) — never `null`. The wrapper must
  derive the contract per call: `value === 'ERR'` → `preCapValue: null`,
  ignoring the global's leftover. Current `raw` omits non-numeric stats;
  `statDetails` reports them explicitly.
- **Negative operands:** the engine's prefix rule (`:4631-4634`) depends on the
  next RPN operator (`+` yields `+` only for non-negative values; `-` always
  prefixes `-`; `*` prefixes `x`). Capture derives prefix/value from the next
  operator + rendered text, so a negative operand following `+` (`text: "-5"`)
  stays `value: -5` with `prefix: ""`, instead of being misparsed as `-` + `5`.

## Risks and limitations

- **Patch volatility (main risk):** `stat.compute` and even operand token names
  change upstream between patches. Document `statDetails` as diagnostic-only,
  not a stable API; tests should assert structural invariants (terms cover
  every operand in order, `value` mirrors `raw`, non-empty terms for a known
  stat) rather than freezing formula strings as golden. If a patch changes
  expressions, diagnostic tests should fail loudly and be reviewed (D3 spirit),
  not silently drop terms.
- **Display precision:** captured values come from the engine's 3-decimal
  rendered text; the underlying double is not exposed by the engine. Do not
  re-evaluate `compute` in the wrapper to recover precision (would be D1
  reimplementation).
- **Terms are operands, not a step-by-step fold:** products, rounding after `*`,
  and caps happen in the engine; the sum/product of terms alone does not
  reproduce `value`. Document this in the API docs.
- **Engine hook dependency:** relies on `UpdateEsoComputedStat` writing
  `.esotbStatComputeValue` and `$` remaining the interception seam. If a future
  engine stops writing those elements, `terms` degrades to `[]` (no throw) when
  **no** operand text was captured for that stat; partial captures keep the
  operand entries with `text: ''`, `value: null`. The prototype implements this
  rule (no writes → `[]`). Add a regression test that a known stat yields
  non-empty terms.
- **Deferred/multiple evaluations:** deferred stats are computed in the
  `j=0..10` loop; capture keyed by `statId` keeps the last write, which is the
  final evaluation (prototype: 204/204 stats captured, values identical).
  Implementation must still reset the capture per `debugBuild()` call and avoid
  leaking state between calls.
- **Performance/memory:** only in `debugBuild()`; all 204 stats with a handful
  of terms each is a small object graph. No measurable overhead in the
  prototype; no effect on `calculateBuild()`.
- **Global interception hygiene:** restore `$`/`UpdateEsoComputedStat` in
  `finally` (including exceptions), as `debugBuild()` already does for
  `GetEsoInputValues`.

## Recommendation

**Go** — implement as a **diagnostic addition to `debugBuild()`**
(`BuildDebugInfo.statDetails`), additive, no changes to `calculateBuild()` and
no math. Prototype proves the capture from the engine with identical stats and
no measurable overhead.

Implementation card (derived, to be opened if accepted):

- Add `StatTermDetail` / `StatDetail` (in `debug.ts`, alongside the other debug
  types) and `statDetails: Record<string, StatDetail>` to `BuildDebugInfo`.
- Capture per-operand text during `debugBuild()`'s calculation, restoring the
  interception in `finally`. Implementation may record in the env mock attached
  to the `#esoidStat_<statId>` element (cleaner than swapping `$`) or keep the
  prototype's wrapper — decide in the card; no formula code either way.
- Fill `value`/`preCapValue` from `g_EsoComputedStats[statId]` with the `ERR`
  handling above — normalize `preCapValue` to `null` whenever `value === 'ERR'`
  (do not trust the singleton's leftover on the error path); expose `terms`,
  `text`, `prefix`, `value`; no captured operand text → `terms: []`.
- Tests: identical `raw`; every operand mapped in order; non-empty terms for a
  known stat; negative operand and `x` multiplier parsing; `ERR` path;
  `debugBuild` repeated calls don't leak capture; `calculateBuild` unchanged.
- Docs: `BuildDebugInfo` API reference (TypeDoc), `docs/output.md` /
  `docs/reference.md` note that `statDetails` is diagnostic and patch-volatile,
  and that terms are operands, not a fold.

## References

- `vendor/uesp-esochardata/resources/esoEditBuild.js`:
  `UpdateEsoComputedStat` `:4556`, compute write `:4641-4644`, round
  `:4587-4596`, `preCapValue` `:4664`, caps `:4666-4667`, `ERR` `:4649-4660`,
  `CreateEsoComputedStatItems` `:4884`, `DisplayEsoComputedStat` `:4693`,
  `UpdateEsoComputedStatsList_Real` `:4377`, `ShowEsoFormulaPopup` `:6064`,
  `MakeEsoFormulaInputs` `:6094`.
- `src/lib/eso-engine/calculator.ts`: engine call `:706`, STEP 5 read `:717-727`.
- `src/lib/eso-engine/env-setup.ts`: mock `.text` `:98-101`.
- `src/lib/eso-engine/engine-globals.ts`: `EngineStatEntry` `:20-35`.
- `src/lib/eso-engine/debug.ts`: `BuildDebugInfo` / `debugBuild` `:101-175`.
- `src/lib/eso-engine/types.ts`: `ComputedStatMeta` `:666-696`.
- Prototype: `scripts/spike-stat-details.ts`.
