/**
 * Prototype evidence for docs/plans/stat-details.md: capture the per-term
 * values the UESP engine writes to `.esotbStatComputeValue` elements, without
 * reimplementing any formula.
 *
 * The engine evaluates `g_EsoComputedStats[statId].compute` (RPN) itself and
 * renders each operand as `prefix + value` through `$(computeElements[i]).text(...)`
 * (esoEditBuild.js UpdateEsoComputedStat). This spike intercepts that write only.
 *
 * USAGE:
 *   npx tsx scripts/spike-stat-details.ts
 *
 * Not shipped in the package. Remove once the feature lands.
 */

import { calculateBuild, initEsoEngineFromData } from '../src/lib/eso-engine/index.js';
import type { BuildInput } from '../src/lib/eso-engine/index.js';

// Suppress the engine's verbose profile logging during init and calculation.
const realLog = console.log;
console.log = () => {};
initEsoEngineFromData();
console.log = realLog;

const g = globalThis as unknown as Record<string, any>;
g.EsoBuildLog = () => {};

const BUILD: BuildInput = {
  character: {
    race: 'High Elf',
    class: 'Sorcerer',
    level: 50,
    attributes: { health: 0, magicka: 0, stamina: 64 },
  },
};

interface CapturedTerm {
  expression: string;
  text: string;
  prefix: '+' | '-' | 'x' | '';
  value: number | null;
}

const OPERATORS = new Set(['*', '+', '-']);
const originalUpdate: (...args: any[]) => any = g.UpdateEsoComputedStat;
const captured = new Map<string, CapturedTerm[]>();

/** Minimal interpreter of the engine's own prefix rule (esoEditBuild.js:4631-4634). */
function splitPrefix(text: string, nextOperator: string | undefined): {
  prefix: CapturedTerm['prefix'];
  numeric: string;
} {
  if (nextOperator === '*') return { prefix: text.startsWith('x') ? 'x' : '', numeric: text.slice(1) };
  if (nextOperator === '-') return { prefix: '-', numeric: text.slice(1) };
  if (nextOperator === '+' && text.startsWith('+')) return { prefix: '+', numeric: text.slice(1) };
  return { prefix: '', numeric: text };
}

const captureUpdate = function (
  this: unknown,
  statId: string,
  stat: any,
  inputValues: any,
  saveResult?: any,
  updateDisplay?: any,
) {
  if (stat == null || typeof stat === 'string' || !Array.isArray(stat.compute)) {
    return originalUpdate.call(this, statId, stat, inputValues, saveResult, updateDisplay);
  }

  const computeItems: string[] = stat.compute;
  const operandIndexes: number[] = [];
  for (let i = 0; i < computeItems.length; i++) {
    if (!OPERATORS.has(computeItems[i])) operandIndexes.push(i);
  }

  const texts: string[] = [];
  const tokens = operandIndexes.map((computeIndex, tokenIndex) => ({
    __captureToken: true,
    tokenIndex,
  }));

  const origDollar = g.$;
  const recordingDollar = function (arg: any) {
    if (typeof arg === 'string' && arg === `#esoidStat_${statId}`) {
      const base = origDollar(arg);
      return new Proxy(base, {
        get(target, prop) {
          if (prop === 'find') {
            return (sel: string) =>
              sel === '.esotbStatComputeValue' ? tokens : target[prop](sel);
          }
          return target[prop];
        },
      });
    }
    if (arg && arg.__captureToken) {
      return {
        text(v?: any) {
          if (v !== undefined) texts[arg.tokenIndex] = String(v);
          return this;
        },
      };
    }
    return origDollar(arg);
  };

  g.$ = recordingDollar;
  let result: any;
  try {
    result = originalUpdate.call(this, statId, stat, inputValues, saveResult, updateDisplay);
  } finally {
    g.$ = origDollar;
  }

  if (saveResult !== false) {
    const hasAnyWrite = texts.some((t) => t !== undefined);
    const terms = !hasAnyWrite
      ? []
      : operandIndexes.map((computeIndex, tokenIndex) => {
          const text = texts[tokenIndex] ?? '';
          const { prefix, numeric } = splitPrefix(text, computeItems[computeIndex + 1]);
          const parsed = numeric === '' ? Number.NaN : Number(numeric);
          return {
            expression: computeItems[computeIndex],
            text,
            prefix,
            value: Number.isFinite(parsed) ? parsed : null,
          };
        });
    captured.set(statId, terms);
  }

  return result;
};

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const round = (x: number) => Number(x.toFixed(3));

// Warm-up (JIT + lazily built engine structures) before measuring.
for (let i = 0; i < 8; i++) calculateBuild(BUILD);

// Interleaved timing: alternates clean vs capture after warm-up.
const cleanRuns: number[] = [];
const captureRuns: number[] = [];
let cleanOutput;
let captureOutput;
const ITERATIONS = 20;
for (let i = 0; i < ITERATIONS; i++) {
  g.UpdateEsoComputedStat = originalUpdate;
  let t0 = performance.now();
  cleanOutput = calculateBuild(BUILD);
  cleanRuns.push(performance.now() - t0);

  g.UpdateEsoComputedStat = captureUpdate;
  t0 = performance.now();
  captureOutput = calculateBuild(BUILD);
  captureRuns.push(performance.now() - t0);
}
g.UpdateEsoComputedStat = originalUpdate;

const cleanKeys = Object.keys(cleanOutput!.raw).sort();
const captureKeys = Object.keys(captureOutput!.raw).sort();
const statsIdentical =
  cleanKeys.length === captureKeys.length &&
  cleanKeys.every(
    (key, i) => key === captureKeys[i] && cleanOutput!.raw[key] === captureOutput!.raw[key],
  );
const nonEmptyTermStats = [...captured.values()].filter((terms) => terms.length > 0).length;

const staminaStat = g.g_EsoComputedStats['Stamina'];
const report = {
  iterations: ITERATIONS,
  cleanAvgMs: round(avg(cleanRuns)),
  captureAvgMs: round(avg(captureRuns)),
  statsIdentical,
  capturedStats: captured.size,
  nonEmptyTermStats,
  stamina: {
    value: staminaStat?.value,
    preCapValue: staminaStat?.preCapValue,
    terms: captured.get('Stamina'),
  },
};

process.stdout.write(JSON.stringify(report, null, 2) + '\n');
