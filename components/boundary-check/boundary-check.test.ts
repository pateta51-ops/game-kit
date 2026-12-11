import { describe, expect, it } from 'vitest';
import {
  baselineRatchet,
  boundaryFile,
  castRatchet,
  catalogueCheck,
  cycleCheck,
  printedTextCheck,
  releaseCheck,
  releaseForbidden,
  violationList,
} from './index.ts';

describe('K238 release', () => {  it('a 1.0 game importing motion code or sound is listed; a 1.1 game may use motion but not sound; an unknown release throws', () => {    const files = { 'a.ts': "import { x } from 'kit/motion-frame/index'", 'b.ts': "import('kit/sound-player/index')", 'c.ts': "import { y } from 'kit/theme/index'" };    expect(releaseCheck('1.0', files)).toEqual(['a.ts: imports kit/motion-frame (not before release 1.1)', 'b.ts: imports kit/sound-player (not before release 1.2)']);    expect(releaseCheck('1.1', files)).toEqual(['b.ts: imports kit/sound-player (not before release 1.2)']);    expect(releaseCheck('1.3', files)).toEqual([]);    expect(() => releaseCheck('2', files)).toThrow(/unknown release/);    expect(releaseForbidden('1.2')).toEqual(['voice']);  });});
describe('boundary-check', () => {
  it('writes one expect-error import per path', () => {
    const t = boundaryFile(['a/internal', 'b/x']);
    expect(t.match(/@ts-expect-error/g)?.length).toBe(2);
    expect(t).toContain('import "a/internal";');
  });
  it('lists errors first and drops repeats', () => {
    const l = violationList([{ rule: 'r', text: 'a' }, { rule: 'r', text: 'a' }, { rule: 's', text: 'b', severity: 'error' }]);
    expect(l.map((v) => v.text)).toEqual(['b', 'a']);
  });
  it('checks face against behaviour', () => {
    const cards = [{ id: 'c1', vp: 2, shows: true }, { id: 'c2', vp: 1, shows: false }];
    const r = catalogueCheck(cards, (c) => c.id, [{ name: 'vp shown', fails: (c) => (c.vp > 0 && !c.shows ? 'victory points not on the face' : null) }]);
    expect(r).toEqual(['c2: vp shown: victory points not on the face']);
  });
});

describe('K910 cycleCheck', () => {
  it('detects 2-file and 3-file value cycles including relative extensions and index files', () => {
    const twoFile = {
      'b.ts': "import { a } from './a.ts'; export const b = a;",
      'a.ts': "export { b } from './b';",
    };
    expect(cycleCheck(twoFile)).toEqual(['cycle (2 files): a.ts -> b.ts -> a.ts']);

    const up = '.' + '.';
    const threeFile = {
      'src/a.ts': "import { b } from './sub/b';\nexport const a = b;",
      'src/sub/b.tsx': `import { c } from '${up}/dir';\nexport const b = c;`,
      'src/dir/index.ts': `import { a } from '${up}/a.mjs';\nexport const c = a;`,
    };
    expect(cycleCheck(threeFile)).toEqual([
      'cycle (3 files): src/a.ts -> src/sub/b.tsx -> src/dir/index.ts -> src/a.ts',
    ]);
  });

  it('ignores type-only cycles by default and catches them when includeTypeImports is true', () => {
    const typeCycle = {
      'a.ts': "import type { B } from './b.ts';\nexport type A = B;",
      'b.ts': "import { type A, type Helper } from './a';\nexport type { A as ReA } from './a.ts';\nexport interface B { a: A; }",
    };
    expect(cycleCheck(typeCycle)).toEqual([]);
    expect(cycleCheck(typeCycle, { includeTypeImports: true })).toEqual([
      'cycle (2 files): a.ts -> b.ts -> a.ts',
    ]);
  });

  it('catches mixed type+value imports, self-loops, default import named type, and passes acyclic DAGs and comments/strings', () => {
    const mixed = {
      'a.ts': "import { type B, valB } from './b.ts';\nexport const a = valB;",
      'b.ts': "import { a } from './a.ts';\nexport type B = number;\nexport const valB = a;",
    };
    expect(cycleCheck(mixed)).toEqual(['cycle (2 files): a.ts -> b.ts -> a.ts']);

    const defaultNamedType = {
      'a.ts': "import type from './b.ts';\nexport const x = type;",
      'b.ts': "import { x } from './a.ts';\nexport default x;",
      's.ts': "import { self } from './s.ts';\nexport const self = 1;",
    };
    expect(cycleCheck(defaultNamedType)).toEqual([
      'cycle (2 files): a.ts -> b.ts -> a.ts',
      'cycle (1 file): s.ts -> s.ts',
    ]);

    const dag = {
      'a.ts': "import { b } from './b.ts';\n// import { x } from './c.ts'\nconst s = \"import { c } from './c.ts'\";\nexport const a = b + s.length;",
      'b.ts': "import { c } from './c.ts';\nimport { type A } from './a.ts';\nexport type * from './a.ts';\nexport const b = c;",
      'c.ts': "import { something } from 'external-pkg';\nexport const c = 1;",
    };
    expect(cycleCheck(dag)).toEqual([]);
  });
});

describe('K910 printedTextCheck', () => {
  it('flags runtime regex and substring matching on printed text properties', () => {
    const files = {
      'engine.ts': [
        "const a = card.text.includes('draw');",
        "const b = [...card.printed.matchAll(/gain (\\d+)/g)];",
        "const c = /exhaust/i.test(card.text);",
        "const d = pattern.exec(card?.description ?? '');",
        "const e = card.effectText.toLowerCase().startsWith('when');",
        'const f = `hit ${card.text.includes("x")}`;',
        'const g = /multi/.test(',
        '  card.text,',
        ');',
      ].join('\n'),
    };
    expect(printedTextCheck(files)).toEqual([
      "engine.ts:1: printed-text match: const a = card.text.includes('draw');",
      'engine.ts:2: printed-text match: const b = [...card.printed.matchAll(/gain (\\d+)/g)];',
      'engine.ts:3: printed-text match: const c = /exhaust/i.test(card.text);',
      "engine.ts:4: printed-text match: const d = pattern.exec(card?.description ?? '');",
      "engine.ts:5: printed-text match: const e = card.effectText.toLowerCase().startsWith('when');",
      'engine.ts:6: printed-text match: const f = `hit ${card.text.includes("x")}`;',
      'engine.ts:7: printed-text match: const g = /multi/.test(',
    ]);
  });

  it('respects boundary-allow comments with reasons and ignores clean reads/comments/strings', () => {
    const files = {
      'ui.ts': [
        '// boundary-allow printed-text: search filter in card browser',
        'const ok1 = card.text.includes(query);',
        "const ok2 = card.printed.includes(query); // boundary-allow printed-text: deck filter",
        '// boundary-allow printed-text:',
        "const bad = card.text.includes('secret');",
        'const clean1 = card.text;',
        'const clean2 = card.text.length > 0;',
        "const clean3 = card.tags.includes('fast');",
        "const clean4 = card.textContext.includes('x');",
        "// card.text.includes('in comment')",
        'const clean5 = "card.text.includes(\'in string\')";',
        'const clean6 = `card.text.includes("in template")`;',
        'const clean7 = /ok/.test(card.id)',
        'const clean8 = card.text;',
      ].join('\n'),
    };
    expect(printedTextCheck(files)).toEqual([
      "ui.ts:5: printed-text match: const bad = card.text.includes('secret');",
    ]);
    expect(printedTextCheck({ 'custom.ts': "x.blurb.includes('hi');" }, { properties: ['blurb'] })).toEqual([
      "custom.ts:1: printed-text match: x.blurb.includes('hi');",
    ]);
  });
});

describe('K910 castRatchet', () => {
  it('counts as-casts and non-null assertions while excluding as const, aliases, !=, !==, unary !, comments and strings', () => {
    const files = {
      'a.ts': [
        "import { foo as bar } from './b.ts';",
        "import * as ns from './c.ts';",
        "export { bar as baz } from './b.ts';",
        "export * as reNs from './c.ts';",
        "const tuple = [1, 2] as const;",
        'const obj = { a: 1, as: 2 } as const;',
        'const prop = obj.as;',
        'const x = raw as Foo;',
        'const y = raw as unknown as Bar;',
        'const paren = raw as (string | number);',
        'const z = maybe!.id;',
        'const w = items[0]!;',
        'const q = fn()!;',
        'const t = `${v as Baz}`;',
        'const plain = `v as Fake && v!`;',
        'const eq = a !== b && a != c;',
        'const neg = !flag && !!other;',
        'if (ready) !blocked;',
        'doSomething()',
        '!otherFlag && bail();',
        '// comment as Fake && fake!',
        'const msg = "string as Fake && fake!";',
      ].join('\n'),
    };
    const atLimit = castRatchet(files, 8);
    expect(atLimit).toEqual({ count: 8, asCasts: 5, nonNulls: 3, problems: [] });

    const aboveLimit = castRatchet(files, 7);
    expect(aboveLimit.count).toBe(8);
    expect(aboveLimit.asCasts).toBe(5);
    expect(aboveLimit.nonNulls).toBe(3);
    expect(aboveLimit.problems).toHaveLength(1);
    expect(aboveLimit.problems[0]).toMatch(/8\s*>\s*7/);

    const withoutNonNull = castRatchet(files, 5, { countNonNull: false });
    expect(withoutNonNull).toEqual({ count: 5, asCasts: 5, nonNulls: 0, problems: [] });
  });
});

describe('K910 baselineRatchet', () => {
  it('passes on equal or shrunk baselines and fails on unapproved additions', () => {
    const prev = { lint: ['a', 'b'], casts: ['c'] };

    expect(baselineRatchet(prev, { lint: ['a', 'b'], casts: ['c'] })).toEqual({
      previousCount: 3,
      currentCount: 3,
      added: [],
      removed: [],
      problems: [],
    });

    expect(baselineRatchet(prev, { lint: ['a'], casts: [] })).toEqual({
      previousCount: 3,
      currentCount: 1,
      added: [],
      removed: ['casts:c', 'lint:b'],
      problems: [],
    });

    const shrunkWithSmuggledAddition = baselineRatchet(prev, { lint: ['d'], casts: [] });
    expect(shrunkWithSmuggledAddition.added).toEqual(['lint:d']);
    expect(shrunkWithSmuggledAddition.removed).toEqual(['casts:c', 'lint:a', 'lint:b']);
    expect(shrunkWithSmuggledAddition.problems).toHaveLength(1);
    expect(shrunkWithSmuggledAddition.problems[0]).toContain('lint:d');

    const allowed = baselineRatchet(prev, { lint: ['a', 'b', 'd'], casts: ['c'] }, { allowedAdditions: ['lint:d'] });
    expect(allowed).toEqual({
      previousCount: 3,
      currentCount: 4,
      added: ['lint:d'],
      removed: [],
      problems: [],
    });
  });
});
