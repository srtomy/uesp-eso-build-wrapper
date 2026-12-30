import { beforeAll, describe, expect, it } from 'vitest';
import { calculateBuild, debugBuild, initEsoEngineFromData } from '../src/lib/eso-engine';
import type { BuildInput } from '../src/lib/eso-engine';
import { loadInitData } from '../src/lib/eso-engine/game-data';
import type { EngineStatEntry } from '../src/lib/eso-engine/engine-globals';
import { stopStatTermCapture } from '../src/lib/eso-engine/env-setup';

const BUILD: BuildInput = {
  character: {
    race: 'High Elf',
    class: 'Sorcerer',
    level: 50,
    attributes: { health: 0, magicka: 0, stamina: 64 },
  },
};

const OPERATORS = new Set(['*', '+', '-']);

function engineStats(): Record<string, EngineStatEntry> {
  return (globalThis as unknown as { g_EsoComputedStats: Record<string, EngineStatEntry> })
    .g_EsoComputedStats;
}

beforeAll(() => {
  initEsoEngineFromData({ initData: loadInitData() });
});

describe('debugBuild statDetails', () => {
  it('returns one detail per computed stat with value mirroring raw', () => {
    const regular = calculateBuild(BUILD);
    const debug = debugBuild(BUILD);
    const stats = engineStats();

    expect(Object.keys(debug.statDetails).sort()).toEqual(Object.keys(stats).sort());
    expect(debug.computedStats).toEqual(regular.stats.raw);
    expect('statDetails' in regular).toBe(false);

    for (const [statId, detail] of Object.entries(debug.statDetails)) {
      if (typeof detail.value === 'number') {
        expect(detail.value).toBe(stats[statId].value);
        expect(debug.computedStats[statId]).toBe(detail.value);
        expect(detail.preCapValue).toBeTypeOf('number');
      }
      expect(Array.isArray(detail.terms)).toBe(true);
    }
  });

  it('lists every operand in stat.compute order with the engine-rendered text', () => {
    const debug = debugBuild(BUILD);
    const stats = engineStats();

    for (const [statId, stat] of Object.entries(stats)) {
      const operands = (stat.compute ?? []).filter((token) => !OPERATORS.has(token));
      const terms = debug.statDetails[statId].terms;

      expect(terms.map((term) => term.expression)).toEqual(operands);

      for (const term of terms) {
        expect(['', '+', '-', 'x']).toContain(term.prefix);
        if (term.text === '') {
          expect(term.value).toBeNull();
          continue;
        }
        expect(term.text.startsWith(term.prefix)).toBe(true);

        const numeric = term.text.slice(term.prefix.length);
        expect(term.value).toBe(Number(numeric));

        // Non-integers are rendered by the engine with toFixed(3) (:4636-4639).
        if (term.value !== null && !Number.isInteger(term.value)) {
          expect(numeric).toMatch(/^-?\d+\.\d{3}$/);
        }
      }
    }

    // Regression for the capture hook: a known stat must yield real terms.
    expect(debug.statDetails.Stamina.terms.length).toBeGreaterThan(1);
  });

  it('parses +, - and x prefixes and negative operand values', () => {
    const debug = debugBuild(BUILD);
    const allTerms = Object.values(debug.statDetails).flatMap((detail) => detail.terms);

    const plus = allTerms.find((term) => term.prefix === '+');
    expect(plus).toBeDefined();
    expect(plus?.text.startsWith('+')).toBe(true);
    expect(plus?.value).toBe(Number(plus?.text.slice(1)));

    const minus = allTerms.find((term) => term.prefix === '-');
    expect(minus).toBeDefined();
    expect(minus?.text.startsWith('-')).toBe(true);
    expect(minus?.value).toBe(Number(minus?.text.slice(1)));

    const x = allTerms.find((term) => term.prefix === 'x');
    expect(x).toBeDefined();
    expect(x?.text.startsWith('x')).toBe(true);
    expect(x?.value).toBe(Number(x?.text.slice(1)));

    // Negative operand followed by `*` renders as `x<negative>`.
    const negative = allTerms.find((term) => term.value !== null && term.value < 0);
    expect(negative).toBeDefined();
    expect(negative?.text.slice(negative.prefix.length).startsWith('-')).toBe(true);
  });

  it('keeps a negative operand followed by + unprefixed', () => {
    const stats = engineStats();
    const contributed = stats.Stamina;
    stats.__NegativeTermTest = {
      ...contributed,
      statId: '__NegativeTermTest',
      title: '__NegativeTermTest',
      // RPN: push 10, push -5, then `+` → 5. `-5` is followed by `+` and is
      // rendered as "-5" (no "+" prefix), not as a "-" subtraction prefix.
      compute: ['10', '-5', '+'],
      value: 0,
      preCapValue: 0,
    };
    try {
      const debug = debugBuild(BUILD);
      expect(debug.statDetails.__NegativeTermTest).toEqual({
        value: 5,
        preCapValue: 5,
        terms: [
          { expression: '10', text: '10', prefix: '', value: 10 },
          { expression: '-5', text: '-5', prefix: '', value: -5 },
        ],
      });
    } finally {
      delete stats.__NegativeTermTest;
    }
  });

  it('exposes the engine pre-cap value when min/max caps apply', () => {
    const stats = engineStats();
    const contributed = stats.Stamina;
    // Synthetic stat: the bundled artifact stores minimumValue/maximumValue,
    // not the min/max keys the engine reads, so real stats never hit this branch.
    stats.__CappedTermTest = {
      ...contributed,
      statId: '__CappedTermTest',
      title: '__CappedTermTest',
      compute: ['100'],
      value: 0,
      preCapValue: 0,
      min: 0,
      max: 50,
    } as EngineStatEntry;
    try {
      const debug = debugBuild(BUILD);
      expect(debug.statDetails.__CappedTermTest.value).toBe(50);
      expect(debug.statDetails.__CappedTermTest.preCapValue).toBe(100);
    } finally {
      delete stats.__CappedTermTest;
    }
  });

  it('reports ERR value with preCapValue null when the formula fails', () => {
    const stats = engineStats();
    const originalCompute = stats.Stamina.compute;
    stats.Stamina.compute = ['1', '+', '+'];
    try {
      const debug = debugBuild(BUILD);
      expect(debug.statDetails.Stamina.value).toBe('ERR');
      expect(debug.statDetails.Stamina.preCapValue).toBeNull();
      expect(debug.computedStats.Stamina).toBeUndefined();
    } finally {
      stats.Stamina.compute = originalCompute;
    }
  });

  it('lets a failed dependency cascade NaN into dependent stats', () => {
    const stats = engineStats();
    const originalCompute = stats.PhysicalResist.compute;
    stats.PhysicalResist.compute = ['1', '+', '+'];
    try {
      const debug = debugBuild(BUILD);
      expect(debug.statDetails.PhysicalResist.value).toBe('ERR');
      expect(debug.statDetails.PhysicalResist.preCapValue).toBeNull();
      expect(debug.statDetails.HealthRegen.value).toBeNaN();
      expect(debug.statDetails.HealthRegen.preCapValue).toBeNaN();
      expect(debug.computedStats.HealthRegen).toBeNaN();
    } finally {
      stats.PhysicalResist.compute = originalCompute;
    }
  });

  it('degrades to empty terms when the engine writes no operand text', () => {
    const globalObject = globalThis as unknown as Record<string, unknown>;
    const originalUpdate = globalObject.UpdateEsoComputedStatsList_Real;
    globalObject.UpdateEsoComputedStatsList_Real = () => {};
    try {
      const debug = debugBuild(BUILD);
      expect(debug.statDetails.Stamina.terms).toEqual([]);
      expect(debug.statDetails.Stamina.value).toBe(0);
    } finally {
      globalObject.UpdateEsoComputedStatsList_Real = originalUpdate;
    }

    const restored = debugBuild(BUILD);
    expect(restored.statDetails.Stamina.terms.length).toBeGreaterThan(1);
  });

  it('stopStatTermCapture is safe when no capture is active', () => {
    expect(stopStatTermCapture().size).toBe(0);
  });

  it('handles partial captures, odd prefixes and synthetic stat values', () => {
    type ComputeElementsMock = {
      [index: number]: { text(value?: string): string };
      length?: number;
      [Symbol.toStringTag]?: string;
    };
    const stats = engineStats() as unknown as Record<string, unknown>;
    const g = globalThis as unknown as {
      UpdateEsoComputedStatsList_Real: () => void;
      $: (selector: string) => { find(selector: string): ComputeElementsMock };
    };
    const originalUpdate = g.UpdateEsoComputedStatsList_Real;
    const originalDollar = g.$;

    const makeStat = (statId: string, compute: string[]) => ({
      statId,
      title: statId,
      compute,
      value: 0,
      preCapValue: 0,
    });
    stats.__PartialTest = makeStat('__PartialTest', ['1', '2', '+']);
    stats.__EmptyTextTest = makeStat('__EmptyTextTest', ['1', '1', '+']);
    stats.__MulTest = makeStat('__MulTest', ['2', '3', '*']);
    stats.__SubTest = makeStat('__SubTest', ['10', '5', '-']);
    stats.__WeirdValue = { ...makeStat('__WeirdValue', ['1']), value: 'oops', preCapValue: 'oops' };
    stats.__WeirdPreCap = { ...makeStat('__WeirdPreCap', ['1']), value: 5, preCapValue: 'oops' };
    stats.__NonObject = 'not-an-object';

    g.UpdateEsoComputedStatsList_Real = () => {
      const partial = originalDollar('#esoidStat___PartialTest').find('.esotbStatComputeValue');
      partial[0].text('1');

      const empty = originalDollar('#esoidStat___EmptyTextTest').find('.esotbStatComputeValue');
      empty[0].text('');

      const mul = originalDollar('#esoidStat___MulTest').find('.esotbStatComputeValue');
      mul[0].text('2');
      mul[1].text('3');
      // Second access to the same index reuses the cached element; .text() with
      // no argument takes the getter branch; non-index properties hit the proxy
      // guard and return undefined.
      expect(mul[0].text()).toBe('');
      expect(mul.length).toBeUndefined();
      expect(mul[Symbol.toStringTag]).toBeUndefined();

      const sub = originalDollar('#esoidStat___SubTest').find('.esotbStatComputeValue');
      sub[0].text('10');
      sub[1].text('5');
    };

    try {
      const debug = debugBuild(BUILD);

      expect(debug.statDetails.__PartialTest.terms).toEqual([
        { expression: '1', text: '1', prefix: '', value: 1 },
        { expression: '2', text: '', prefix: '', value: null },
      ]);
      expect(debug.statDetails.__EmptyTextTest.terms[0]).toEqual({
        expression: '1',
        text: '',
        prefix: '',
        value: null,
      });
      expect(debug.statDetails.__MulTest.terms).toEqual([
        { expression: '2', text: '2', prefix: '', value: 2 },
        { expression: '3', text: '3', prefix: '', value: 3 },
      ]);
      expect(debug.statDetails.__SubTest.terms).toEqual([
        { expression: '10', text: '10', prefix: '', value: 10 },
        { expression: '5', text: '5', prefix: '', value: 5 },
      ]);
      expect(debug.statDetails.__WeirdValue).toMatchObject({ value: 'ERR', preCapValue: null });
      expect(debug.statDetails.__WeirdPreCap).toMatchObject({ value: 5, preCapValue: null });
      expect(debug.statDetails.__NonObject).toBeUndefined();
    } finally {
      g.UpdateEsoComputedStatsList_Real = originalUpdate;
      delete stats.__PartialTest;
      delete stats.__EmptyTextTest;
      delete stats.__MulTest;
      delete stats.__SubTest;
      delete stats.__WeirdValue;
      delete stats.__WeirdPreCap;
      delete stats.__NonObject;
    }
  });

  it('resets the capture between calls and restores it after an error', () => {
    const first = debugBuild(BUILD);
    const second = debugBuild(BUILD);
    expect(second.statDetails).toEqual(first.statDetails);

    const zeroStamina = debugBuild({
      character: {
        ...BUILD.character,
        attributes: { health: 0, magicka: 0, stamina: 0 },
      },
    });
    const staminaTerm = first.statDetails.Stamina.terms.find((term) =>
      term.expression.includes('Attribute.Stamina'),
    );
    const zeroTerm = zeroStamina.statDetails.Stamina.terms.find((term) =>
      term.expression.includes('Attribute.Stamina'),
    );
    expect(staminaTerm?.value).toBe(7104);
    expect(zeroTerm?.value).toBe(0);

    const globalObject = globalThis as unknown as Record<string, unknown>;
    const originalUpdate = globalObject.UpdateEsoComputedStatsList_Real;
    globalObject.UpdateEsoComputedStatsList_Real = () => {
      throw new Error('calculation failed');
    };
    try {
      expect(() => debugBuild(BUILD)).toThrow('calculation failed');
    } finally {
      globalObject.UpdateEsoComputedStatsList_Real = originalUpdate;
    }

    const after = debugBuild(BUILD);
    expect(after.statDetails.Stamina.terms.length).toBeGreaterThan(1);
  });
});
