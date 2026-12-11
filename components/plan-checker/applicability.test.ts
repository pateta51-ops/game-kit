import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { candidates } from './plancheck.ts';

const script = fileURLToPath(new URL('./plancheck.py', import.meta.url));
const wrapper = fileURLToPath(new URL('./plancheck.ts', import.meta.url));
const python = candidates(process.env, process.platform).find(cmd => spawnSync(cmd[0]!, [...cmd.slice(1), '--version']).status === 0);
if (python === undefined) throw new Error('Python 3 is required for applicability acceptance');
const made: string[] = [];
afterAll(() => made.forEach(dir => rmSync(dir, { recursive: true, force: true })));
const names = JSON.parse(readFileSync(script, 'utf8').match(/SHEET_QUESTIONS = (\[[\s\S]*?\]\])/u)![1]!) as [string, string][];
const sheet = names.map(([id, name]) => `| ${name} | ${['player', 'positions', 'objectives'].includes(id) ? 'One piece reaches the goal' : 'not in this game'} | ${id === 'positions' ? '`grid-map`' : '`engine-core`'} |`).join('\n');
const PLAN = `# Original movement fixture

## 1. Rules

- **MOVE-01** A move enters an adjacent unblocked space.
- **WALL-01** A wall-crossing move is refused without changing state.

## 2. Scenario catalogue

| ID | Rules | Expected |
|---|---|---|
| SC-01 | MOVE-01 | Enter the adjacent open space. |
| SC-02 | WALL-01 | Refuse the wall crossing and preserve the state. |

## 3. Implementation phases

### Phase 1 — movement

SC-01, SC-02. Implement the movement contract and its refusal control.

## 4. Session plan

| Batch | Phases | Model | Confidence | Worker | Touches | Gate | Owner |
|---|---|---|---|---|---|---|---|
| S1 | 1 | test model | 90% | codex | src/engine | npm run check | architect |

## 5. Definition of Done

The declared movement and refusal cases pass. Exercise default-off paths when present.

## 6. Layers

Unit rules, refusal and invariants, then browser acceptance of actual movement.

## 7. Shared preamble

Send every changed flow through e2e with the heavy run queue.

## 8. Reuse map

Kit pin: tag v0.276.1.

| Layer | Kind | Source |
|---|---|---|
| Kernel | Pull | \`engine-core\` |
| Board | Pull | \`grid-map\` |
| Movement policy | New | game code |

| Game sheet line | Answer | Kit part or build-own row |
|---|---|---|
${sheet}

| What the game builds | Words searched in the kit | Nearest kit part | Verdict | Register id or refusal |
|---|---|---|---|---|
| Movement policy | legal movement; wall refusal | \`grid-map\` | game code | The authored fixture owns movement meaning and refusal expectations; steward not asked |
`;
const LEGACY = { version: 1, cards: { mode: 'none', reason: 'This original movement fixture has no cards.' }, llmPlaytest: { mode: 'none', reason: 'The acceptance is deterministic and uses no model player.' } };
const NONE = { ...LEGACY, sharedRules: { mode: 'none', reason: 'Only the movement rule owns the position and no rule modifies it.' } };
interface FixtureOptions { text?: string; profile?: unknown; rawProfile?: string; catalogue?: unknown; scripts?: Record<string, string>; rawPackage?: string; fit?: string; flags?: string[]; noProfile?: boolean }
function fixture(options: FixtureOptions = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'plan-applicability-'));
  made.push(dir);
  mkdirSync(join(dir, 'docs', 'plan-review'), { recursive: true });
  mkdirSync(join(dir, 'kit'));
  writeFileSync(join(dir, 'kit', 'kit.lock.json'), JSON.stringify({ ref: 'v0.276.1', components: { 'engine-core': { files: {} }, 'grid-map': { files: {} } } }));
  writeFileSync(join(dir, 'docs', 'PLAN.md'), options.text ?? PLAN);
  writeFileSync(join(dir, 'docs', 'plan-review', 'kit-fit.md'), options.fit ?? 'Movement policy: original fixture rules over the existing grid and engine.');
  writeFileSync(join(dir, 'docs', 'check-applicability.json'), options.rawProfile ?? JSON.stringify(options.profile ?? NONE));
  writeFileSync(join(dir, 'package.json'), options.rawPackage ?? JSON.stringify({ scripts: options.scripts ?? { check: 'node fixture-check.mjs' } }));
  if (options.catalogue !== undefined) {
    mkdirSync(join(dir, 'docs', 'cards'));
    writeFileSync(join(dir, 'docs', 'cards', 'catalogue.json'), JSON.stringify(options.catalogue));
  }
  const args = ['docs/PLAN.md', '--kit', join(dir, 'no-checkout'), ...(options.noProfile === true ? ['--shared-optional'] : ['--applicability', 'docs/check-applicability.json']), ...(options.flags ?? [])];
  return { dir, args };
}
function run(options: FixtureOptions = {}) {
  const { dir, args } = fixture(options);
  const result = spawnSync(python![0]!, [...python!.slice(1), script, ...args], { cwd: dir, encoding: 'utf8' });
  return { code: result.status, output: result.stdout + result.stderr, dir, args };
}
function fails(options: FixtureOptions, expected: string) {
  const result = run(options);
  expect(result.code, result.output).toBe(1);
  expect(result.output).toContain(expected);
}

const CARD_PLAN = PLAN
  .replace('- **WALL-01**', '- **AR-01** Apply the declared modifier once.\n- **WALL-01**')
  .replace('| SC-02 | WALL-01 |', '| SC-03 | AR-01 | Apply one modifier. |\n| SC-02 | WALL-01 |')
  .replace('SC-01, SC-02. Implement', 'SC-01, SC-02, SC-03. Build llm-playtester; run cards:whole-game. Implement')
  .replace('| Gate | Owner |', '| Gate | Owner | Clauses | Patterns |')
  .replace('|---|---|---|---|---|---|---|---|', '|---|---|---|---|---|---|---|---|---|---|')
  .replace('| npm run check | architect |', '| npm run check | architect | 1 | P-01 |')
  .replace('Exercise default-off paths when present.', 'Exercise default-off paths when present; expectNotOffered; LLM playtest; cards:check, cards:screen, cards:whole-game.')
  .replace('Unit rules, refusal and invariants, then browser acceptance of actual movement.', 'Unit rules, refusal and invariants, then browser acceptance and LLM playtest.') + `
## 9. Card-language test programme

Use cardCase for every clause and interaction; expectNotOffered covers poor setups. The mapping is ar-map.md.

| Family | Full resolve | Poor setup |
|---|---|---|
| Example | one independent check per clause | expectNotOffered |

## 10. Modifier order

| Quantity | Kit function | Ruling |
|---|---|---|
| Value | \`sumEffects\` | AR-01 |

## 11. Screen-text scan

Compare the authored text with the visible text.
`;
const CATALOGUE = { summary: { clauses: 1 }, patterns: [{ id: 'P-01' }] };

describe('explicit plan applicability', () => {
  it('checks a real non-card rule/scenario plan without any legacy optional flags', () => {
    const result = run();
    expect(result.code, result.output).toBe(0);
    expect(result.output).toContain('applicability: cards none');
    expect(result.output).not.toContain('NOTE cards:');
    expect(result.output).not.toContain('NOTE depth:');
    expect(result.output).not.toMatch(/^(PROBLEM|NOTE) shared:/m);
  });

  it.each([
    ['required', { ...LEGACY, sharedRules: { mode: 'required' } }],
    ['omitted', LEGACY],
  ])('requires a Shared rules table when sharedRules is %s', (_label, profile) => {
    fails({ profile }, 'PROBLEM shared: no Shared rules table');
  });

  it.each([
    ['a blank reason', { mode: 'none', reason: '  ' }, 'needs a nonblank reason'],
    ['an unknown mode', { mode: 'optional' }, 'needs mode required or none'],
  ])('rejects sharedRules with %s', (_label, sharedRules, expected) => {
    fails({ profile: { ...LEGACY, sharedRules } }, `PROBLEM applicability: sharedRules ${expected}`);
  });

  it.each(['cards', 'llmPlaytest'] as const)('requires %s even when sharedRules is declared', key => {
    const profile: Partial<typeof NONE> = { ...NONE };
    delete profile[key];
    fails({ profile }, 'PROBLEM applicability: expected version 1 with cards and llmPlaytest');
  });

  it('counts SC-10 and SC-10b separately with an applicability profile', () => {
    const text = PLAN.replaceAll('SC-01', 'SC-10').replaceAll('SC-02', 'SC-10b');
    const result = run({ text });
    expect(result.code, result.output).toBe(0);
    expect(result.output).toContain('2 scenarios');
  });

  it('keeps default card behavior and supports an explicitly required card and LLM profile', () => {
    const normal = run({ text: CARD_PLAN, catalogue: CATALOGUE, noProfile: true });
    expect(normal.code, normal.output).toBe(0);
    const required = { ...NONE, cards: { mode: 'required' }, llmPlaytest: { mode: 'required' } };
    const explicit = run({ text: CARD_PLAN, catalogue: CATALOGUE, profile: required });
    expect(explicit.code, explicit.output).toBe(0);
    fails({ text: CARD_PLAN.replace('expectNotOffered', 'missing-helper'), catalogue: CATALOGUE, profile: required }, 'expectNotOffered');
    fails({ noProfile: true }, 'PROBLEM cards:');
  });

  it('checks cards and LLM independently in both mixed profiles', () => {
    const cardOnly = run({
      text: CARD_PLAN.replace('Build llm-playtester; run', 'Run').replace('; LLM playtest;', ';').replace(' and LLM playtest.', '.'),
      catalogue: CATALOGUE, profile: { ...NONE, cards: { mode: 'required' } },
    });
    expect(cardOnly.code, cardOnly.output).toBe(0);
    const llmOnly = run({
      text: PLAN.replace('Implement the movement', 'Build llm-playtester. Implement the movement')
        .replace('Exercise default-off paths when present.', 'Exercise default-off paths when present; LLM playtest.')
        .replace('Unit rules, refusal', 'LLM playtest, unit rules, refusal'),
      profile: { ...NONE, llmPlaytest: { mode: 'required' } },
    });
    expect(llmOnly.code, llmOnly.output).toBe(0);
  });

  it('allows an explicitly excluded empty catalogue without using it to infer applicability', () => {
    const result = run({ catalogue: { summary: { clauses: 0 }, patterns: [], oneOffs: [] } });
    expect(result.code, result.output).toBe(0);
  });

  it('preserves legacy opt-in behavior only when no strict applicability is supplied', () => {
    const result = run({ noProfile: true, flags: ['--cards-optional', '--depth-optional'] });
    expect(result.code, result.output).toBe(0);
    expect(result.output).toContain('NOTE cards:');
  });

  it.each(['--cards-optional', '--depth-optional', '--kit-optional', '--sessions-optional', '--sheet-optional', '--cover-skip'])('refuses %s with explicit strict applicability', flag => {
    fails({ flags: [flag, ...(flag === '--cover-skip' ? ['MOVE'] : [])] }, 'cannot combine');
  });

  it.each(['--shared-optional', '--links-optional'])('refuses %s with explicit strict applicability', flag => {
    fails({ flags: [flag] }, `cannot combine --applicability with ${flag}`);
  });

  it.each([
    ['unknown top key', { ...NONE, skipAll: { mode: 'required' } }],
    ['missing cards', { version: 1, llmPlaytest: NONE.llmPlaytest }],
    ['missing LLM', { version: 1, cards: NONE.cards }],
    ['unknown mode', { ...NONE, cards: { mode: 'optional', reason: 'no' } }],
    ['missing reason', { ...NONE, cards: { mode: 'none' } }],
    ['blank reason', { ...NONE, llmPlaytest: { mode: 'none', reason: '  ' } }],
    ['unknown section key', { ...NONE, cards: { ...NONE.cards, ignore: true } }],
    ['wrong version', { ...NONE, version: 2 }],
    ['boolean version', { ...NONE, version: true }],
  ])('rejects malformed applicability: %s', (_label, profile) => fails({ profile }, 'applicability:'));

  it('rejects malformed JSON and a missing applicability file', () => {
    fails({ rawProfile: '{' }, 'applicability:');
    fails({ noProfile: true, flags: ['--applicability', 'missing.json'] }, 'applicability:');
  });

  it.each([
    ['an empty rule inventory', PLAN.replace(/- \*\*(MOVE|WALL)-01\*\*[^\n]*\n/gu, ''), 'rule inventory'],
    ['an empty scenario inventory', PLAN.replace(/^\| SC-0[12] \|[^\n]*\n/gmu, ''), 'scenario inventory'],
    ['a rule mentioned outside the citation column', PLAN.replace('| SC-02 | WALL-01 | Refuse', '| SC-02 | MOVE-01 | WALL-01 Refuse'), 'WALL-01 is not covered'],
    ['a missing expected outcome', PLAN.replace('Enter the adjacent open space.', ''), 'expected outcome'],
    ['a scenario absent from phases', PLAN.replace('SC-01, SC-02. Implement', 'SC-01. Implement'), 'SC-02 is not assigned'],
    ['a phase with no session', PLAN.replace('| S1 | 1 |', '| S1 | 2 |'), 'Phase 1 is in no batch'],
    ['missing default-off depth', PLAN.replace('default-off', 'alternate'), 'default-off'],
    ['missing e2e queue instruction', PLAN.replace('e2e with the heavy', 'unit with the local'), 'e2e'],
    ['missing reuse table', PLAN.replace('## 8. Reuse map', '## 8. Other'), 'Reuse map'],
  ])('retains generic strict checks: %s', (_label, text, expected) => fails({ text }, expected));

  it.each(['deleted', 'commented', 'fenced'])('rejects a %s scenario still referenced by a phase even when its rule is covered', (mode) => {
    const row = '| SC-01 | MOVE-01 | Enter the adjacent open space. |';
    const text = PLAN.replace(row, `${row}\n| SC-03 | MOVE-01 | Enter a different adjacent open space. |`)
      .replace('SC-01, SC-02. Implement', 'SC-01, SC-02, SC-03. Implement');
    const valid = run({ text });
    expect(valid.code, valid.output).toBe(0);
    const removed = mode === 'deleted' ? '' : mode === 'commented' ? `<!--\n${row}\n-->` : `\`\`\`md\n${row}\n\`\`\``;
    fails({ text: text.replace(row, removed) }, 'phase references SC-01 but that scenario is not defined');
  });

  it('ignores example scenario definitions and phase references outside strict prose', () => {
    const text = PLAN.replace('## 3. Implementation phases', '<!--\n| SC-97 | UNKNOWN-01 | Example only. |\n-->\n\n## 3. Implementation phases')
      .replace('Implement the movement contract', '<!-- SC-98 -->\n```md\nSC-99\n```\nImplement the movement contract');
    const result = run({ text });
    expect(result.code, result.output).toBe(0);
  });

  it('does not assign a real scenario from a commented phase reference', () => {
    fails({ text: PLAN.replace('SC-01, SC-02. Implement', 'SC-01. <!-- SC-02 --> Implement') }, 'SC-02 is not assigned');
  });

  it.each([
    ['outside a phase', PLAN.replace('### Phase 1', 'Overview: SC-02.\n\n### Phase 1').replace('SC-01, SC-02. Implement', 'SC-01. Implement'), 'SC-02 is not assigned'],
    ['in a commented heading', PLAN.replace('### Phase 1 — movement', '<!--\n### Phase 1 — movement\n-->'), 'no implementation phase headings'],
    ['in a fenced heading', PLAN.replace('### Phase 1 — movement', '~~~~md\n### Phase 1 — movement\n~~~~'), 'no implementation phase headings'],
    ['in duplicate phase headings', PLAN.replace('## 4. Session plan', '### Phase 1 — duplicate\n\n## 4. Session plan'), 'Phase 1 is defined more than once'],
  ])('rejects an invalid phase assignment %s', (_label, text, expected) => {
    fails({ text }, expected);
  });

  it('ignores a duplicate phase example and accepts scenarios in real phase subsections', () => {
    const text = PLAN.replace('### Phase 1 — movement', '### Phase 1 — movement\n\n<!--\n### Phase 1 — example\n-->\n\n#### Acceptance');
    const result = run({ text });
    expect(result.code, result.output).toBe(0);
  });

  it('does not let a fenced literal comment opener swallow live phases', () => {
    const text = PLAN.replace('## 3. Implementation phases', '```html\n<!--\n```\n\n## 3. Implementation phases');
    const result = run({ text });
    expect(result.code, result.output).toBe(0);
  });

  it.each([
    ['quoted code', PLAN.replace('SC-01, SC-02. Implement', '> ```text\n> SC-02\n> ```\n\nSC-01. Implement'), 'SC-02 is not assigned'],
    ['indented code', PLAN.replace('SC-01, SC-02. Implement', '    SC-02.\n\nSC-01. Implement'), 'SC-02 is not assigned'],
    ['Rules heading', PLAN.replace('## 1. Rules', '<!--\n## 1. Rules\n-->'), 'rule inventory'],
    ['Scenario catalogue heading', PLAN.replace('## 2. Scenario catalogue', '<!--\n## 2. Scenario catalogue\n-->'), 'scenario inventory'],
    ['Reuse map', PLAN.replace('## 8. Reuse map', '<!--\n## 8. Reuse map') + '\n-->', "no heading contains 'Reuse map'"],
    ['default-off requirement', PLAN.replace('Exercise default-off paths when present.', 'Exercise alternate paths. <!-- default-off -->'), 'lacks the default-off paths'],
    ['preamble evidence', PLAN.replace('Send every changed flow through e2e with the heavy run queue.', '<!-- e2e heavy -->'), 'does not send a changed flow through the e2e suites'],
  ])('rejects hidden Markdown evidence for %s', (_label, text, expected) => {
    fails({ text }, expected);
  });

  it.each([
    ['inline literal comment opener', PLAN.replace('SC-01, SC-02. Implement', '`<!--` is a marker. SC-01, SC-02. Implement')],
    ['indented fence-like example', PLAN.replace('## 3. Implementation phases', '    ~~~\n\n## 3. Implementation phases')],
    ['list continuations', PLAN.replace('SC-01, SC-02. Implement', '1. Use SC-01.\n    Then use `SC-02`. Implement')],
  ])('accepts visible plan evidence with %s', (_label, text) => {
    const result = run({ text });
    expect(result.code, result.output).toBe(0);
  });

  it('validates real JSON fences without parsing fences inside comments', () => {
    const invalid = '\n```json\n{\n```\n';
    const hidden = run({ text: PLAN + '<!--' + invalid + '-->\n' });
    expect(hidden.code, hidden.output).toBe(0);
    fails({ text: PLAN + invalid }, 'json block 1');
  });

  it('does not count a commented kit-fit review', () => {
    fails({ fit: '<!-- Movement policy: Original rules over the existing grid. -->' }, 'no kit-fit review');
  });

  it('does not manufacture headings by masking adjacent comments', () => {
    fails({ text: PLAN.replace('### Phase 1', '###<!-- annotation --> Phase 1') }, 'no implementation phase headings');
  });

  it.each([1, 2, 3, 4])('recognizes HTML comment escapes after %s backslashes', (slashes) => {
    const text = PLAN.replace('SC-01, SC-02. Implement', 'SC-01. ' + '\\'.repeat(slashes) + '<!-- SC-02 --> Implement');
    if (slashes % 2 === 0) fails({ text }, 'SC-02 is not assigned');
    else {
      const result = run({ text });
      expect(result.code, result.output).toBe(0);
    }
  });

  it.each(['`example <!--\ncontinued`', '`example\ncontinued <!--`'])('keeps the comment marker inside a multiline span: %s', (span) => {
    const text = PLAN.replace('SC-01, SC-02. Implement', 'The marker ' + span + ' is literal. SC-01, SC-02. Implement');
    const result = run({ text });
    expect(result.code, result.output).toBe(0);
  });

  it('does not join an inline span across an interrupting HTML comment block', () => {
    const text = PLAN.replace('SC-01, SC-02. Implement', 'SC-01. Unclosed ` marker.\n<!-- SC-02 -->`');
    fails({ text }, 'SC-02 is not assigned');
  });

  it('does not join an inline span across ordered list items', () => {
    const text = PLAN.replace('SC-01, SC-02. Implement', '1. SC-01. Unclosed ` marker.\n2. <!-- SC-02 -->`');
    fails({ text }, 'SC-02 is not assigned');
  });

  it('validates the complete scenario citation cell when it contains an escaped pipe', () => {
    const text = PLAN.replace('| SC-01 | MOVE-01 |', '| SC-01 | MOVE-01 \\| UNKNOWN-01 |');
    fails({ text }, 'SC-01: UNKNOWN-01 is not defined');
  });

  it.each(['> ', '- ', '1. ', '- > ', '- > - ', '- - '])('ends an unclosed HTML block comment with its %s container', (prefix) => {
    const text = PLAN.replace('## 3. Implementation phases', prefix + '<!-- example\n\n## 3. Implementation phases');
    const result = run({ text });
    expect(result.code, result.output).toBe(0);
  });

  it('keeps an unclosed top-level HTML block comment across blank lines', () => {
    const text = PLAN.replace('## 3. Implementation phases', '<!-- example\n\n## 3. Implementation phases');
    fails({ text }, 'no implementation phase headings');
  });

  it.each([
    ['quote', '> <!-- example\n> SC-02.'],
    ['list', '- <!-- example\n  SC-02.'],
    ['nested quote', '- > <!-- example\n  > SC-02.'],
    ['mixed nesting', '- > - <!-- example\n  >   SC-02.'],
  ])('keeps an HTML comment hidden until its %s ends', (_label, comment) => {
    const text = PLAN.replace('SC-01, SC-02. Implement', comment + '\n\nSC-01. Implement');
    fails({ text }, 'SC-02 is not assigned');
  });

  it('keeps an unpaired inline comment opener literal across a paragraph boundary', () => {
    const text = PLAN.replace('SC-01, SC-02. Implement', 'The delimiter is <!--. SC-01, SC-02. Implement\n\nMarker ends --> afterwards.');
    const result = run({ text });
    expect(result.code, result.output).toBe(0);
  });

  it('masks a paired inline comment within a multiline paragraph', () => {
    const text = PLAN.replace('SC-01, SC-02. Implement', 'SC-01. Marker <!-- begins\nSC-02 --> and ends. Implement');
    fails({ text }, 'SC-02 is not assigned');
  });

  it.each([
    ['raw pipe rows', ''],
    ['a mismatched delimiter', '| ID | Rules | Expected |\n|---|---|\n'],
  ])('requires a real scenario table instead of %s', (_label, header) => {
    const text = PLAN.replace('| ID | Rules | Expected |\n|---|---|---|\n', header);
    fails({ text }, 'scenario inventory is empty');
  });

  it('accepts aligned GFM scenario tables without outer pipes', () => {
    const text = PLAN.replace('| ID | Rules | Expected |\n|---|---|---|', 'ID | Rules | Expected\n:--- | ---: | :---:')
      .replace('| SC-01 | MOVE-01 | Enter the adjacent open space. |', 'SC-01 | MOVE-01 | Enter the adjacent open space.');
    const result = run({ text });
    expect(result.code, result.output).toBe(0);
  });

  it.each([
    ['a delimiter suffix', '| ID | Rules | Expected |\n|---|---|---| <!-- separator comment -->'],
    ['an inline delimiter comment', '| ID | Rules | Expected |\n|---|---<!-- cell comment -->|---|'],
    ['a delimiter prefix', '| ID | Rules | Expected |\n<!-- separator comment --> |---|---|---|'],
    ['a raw extra header pipe', '| ID <!-- extra | separator --> | Rules | Expected |\n|---|---|---|'],
  ])('does not turn %s into a GFM scenario table by masking comments', (_label, table) => {
    const text = PLAN.replace('| ID | Rules | Expected |\n|---|---|---|', table);
    fails({ text }, 'scenario inventory is empty');
  });

  it('keeps comments out of the evidence in a syntactically valid table', () => {
    const text = PLAN.replace('| ID | Rules | Expected |', '| ID <!-- heading note --> | Rules | Expected |')
      .replace('| SC-01 | MOVE-01 | Enter', '| SC-01 | MOVE-01 \\| <!-- UNKNOWN-01 --> | Enter');
    const result = run({ text });
    expect(result.code, result.output).toBe(0);
  });

  it.each([
    ['<pre>', '</pre>'],
    ['<textarea>\n', '</textarea>'],
    ['<div>', '</div>'],
    ['<markup-example role="table">', '</markup-example>'],
    ['<?example', '?>'],
    ['<!EXAMPLE', '>'],
    ['<![CDATA[', ']]>'],
  ])('ignores scenario tables inside a raw HTML block starting with %s', (open, close) => {
    const text = PLAN.replace('| ID | Rules | Expected |', open + '\n| ID | Rules | Expected |')
      .replace('\n\n## 3. Implementation phases', '\n' + close + '\n\n## 3. Implementation phases');
    fails({ text }, 'scenario inventory is empty');
  });

  it.each([
    ['an explicit terminator', '<PRE>\n\nmarkdown example\n</PRE>\n'],
    ['a blank line', '<div>\nexample</div>\n\n'],
    ['the end of its quote', '> <pre>\n> example\n'],
  ])('accepts the real scenario table after an HTML block ending at %s', (_label, html) => {
    const text = PLAN.replace('| ID | Rules | Expected |', html + '| ID | Rules | Expected |');
    const result = run({ text });
    expect(result.code, result.output).toBe(0);
  });

  it.each([
    ['phase citations', PLAN.replace('SC-01, SC-02. Implement', 'Use <span title="SC-01, SC-02">examples</span>. Implement'), 'SC-01 is not assigned to any phase'],
    ['multiline phase citations', PLAN.replace('SC-01, SC-02. Implement', 'Use <span\n title="SC-01, SC-02">examples</span>. Implement'), 'SC-01 is not assigned to any phase'],
    ['rule text', PLAN.replace('A move enters an adjacent unblocked space.', '<span title="never visible"></span>'), 'rule MOVE-01 has no text'],
  ])('does not count inline HTML attributes as %s', (_label, text, expected) => {
    fails({ text }, expected);
  });

  it('preserves visible references beside inline HTML tags', () => {
    const text = PLAN.replace('SC-01, SC-02. Implement', 'Use <span>SC-01</span>.\n<note>\nThen use <em>SC-02</em>. Implement');
    const result = run({ text });
    expect(result.code, result.output).toBe(0);
  });

  it.each([
    ['destinations', 'Use [one](/SC-01) and [two](/SC-02). Implement'],
    ['titles', 'Use [examples](/reference "SC-01, SC-02"). Implement'],
    ['reference definitions', '[one]: /SC-01\n[two]: /SC-02\n\nImplement'],
    ['reference labels', 'Use [examples][SC-01, SC-02]. Implement\n\n[SC-01, SC-02]: /reference\n\nImplement'],
    ['multiline reference labels', 'Use [examples][SC-01,\nSC-02]. Implement\n\n[SC-01,\nSC-02]: /reference\n\nImplement'],
    ['a multiline reference use', 'Use [examples][SC-01,\nSC-02]. Implement\n\n[SC-01, SC-02]: /reference\n\nImplement'],
    ['a multiline reference definition', 'Use [examples][SC-01, SC-02]. Implement\n\n[SC-01,\nSC-02]: /reference\n\nImplement'],
  ])('does not count Markdown link %s as phase citations', (_label, body) => {
    fails({ text: PLAN.replace('SC-01, SC-02. Implement', body) }, 'SC-01 is not assigned to any phase');
  });

  it('requires a visible rule citation and rule text even with Markdown links', () => {
    fails({ text: PLAN.replace('| SC-01 | MOVE-01 |', '| SC-01 | [example](/MOVE-01) |') }, 'SC-01 cites no defined rule');
    fails({ text: PLAN.replace('A move enters an adjacent unblocked space.', '[](/never-visible)') }, 'rule MOVE-01 has no text');
  });

  it.each([
    '[SC-01, SC-02](/chapter(one) "Introduction")',
    '[SC-01, SC-02][guide]\n\n[guide]: /chapter\n\nImplement',
    '[SC-01, SC-02]',
    '[description][SC-01, SC-02]',
    '[description][SC-01,\nSC-02]',
    '[SC-01,\nSC-02][guide]\n\n[guide]: /chapter\n\nImplement',
    '<https://example.invalid/SC-01/SC-02>',
    '`[description](/SC-01/SC-02)`',
  ])('preserves visible Markdown plan references in %s', (body) => {
    const result = run({ text: PLAN.replace('SC-01, SC-02. Implement', body + ' Implement') });
    expect(result.code, result.output).toBe(0);
  });

  it.each([
    '![](/image.png)',
    '![Illustration](/image.png)',
    '![Illustration][art]\n\n[art]: /image.png\n',
  ])('requires visible rule text alongside an image: %s', (image) => {
    fails({ text: PLAN.replace('A move enters an adjacent unblocked space.', image) }, 'rule MOVE-01 has no text');
  });

  it.each([
    '![SC-01, SC-02](/image.png). Implement',
    '![SC-01, SC-02][art]. Implement\n\n[art]: /image.png\n\nImplement',
    '![SC-01, SC-02][]. Implement\n\n[SC-01, SC-02]: /image.png\n\nImplement',
    '![SC-01, SC-02]. Implement\n\n[SC-01, SC-02]: /image.png\n\nImplement',
    '![illustration [SC-01, SC-02](/guide)](/image.png). Implement',
  ])('does not count image descriptions as phase citations: %s', (body) => {
    fails({ text: PLAN.replace('SC-01, SC-02. Implement', body) }, 'SC-01 is not assigned to any phase');
  });

  it.each([
    '![Illustration](/image.png) [SC-01, SC-02](/guide). Implement',
    '[![Illustration](/image.png) SC-01, SC-02](/guide). Implement',
    '\\![SC-01, SC-02](/image.png). Implement',
    '![SC-01, SC-02][unknown]. Implement',
  ])('preserves visible prose and unresolved image syntax: %s', (body) => {
    const result = run({ text: PLAN.replace('SC-01, SC-02. Implement', body) });
    expect(result.code, result.output).toBe(0);
  });

  it.each(['**[](/guide)**', '_![](/image.png)_', '***![](/image.png)***', '**_![](/image.png)_**'])(
    'excludes formatting around hidden evidence: %s', (body) => {
      fails({ text: PLAN.replace('A move enters an adjacent unblocked space.', body) }, 'rule MOVE-01 has no text');
      fails({ text: PLAN.replace('Enter the adjacent open space.', body) }, 'SC-01 has no expected outcome');
    },
  );

  it('does not count multiline emphasis surrounding only images as rule text', () => {
    fails({ text: PLAN.replace('A move enters an adjacent unblocked space.', '*![](/one.png)\n  ![](/two.png)*') }, 'rule MOVE-01 has no text');
  });

  it.each(['*Ordinary text\n  ![](/two.png)*', '*![](/one.png)\n\n  ![](/two.png)*'])(
    'preserves visible text or literal punctuation in %s', (body) => {
      const result = run({ text: PLAN.replace('A move enters an adjacent unblocked space.', body) });
      expect(result.code, result.output).toBe(0);
    },
  );

  it.each(['|---|', '|||||||||'])('requires a structured session table delimiter: %s', (delimiter) => {
    const text = PLAN.replace('|---|---|---|---|---|---|---|---|', delimiter);
    fails({ text }, 'session plan has no batch table');
    const legacy = run({ text, noProfile: true, flags: ['--cards-optional', '--depth-optional'] });
    expect(legacy.code, legacy.output).toBe(0);
  });

  it('accepts a structured session table without outer pipes', () => {
    const text = PLAN.replace(/\| Batch \|[^\n]+(?=\n)/u, row => row.slice(1, -1).trim())
      .replace('|---|---|---|---|---|---|---|---|', '---|---|---|---|---|---|---|---')
      .replace(/\| S1 \|[^\n]+(?=\n)/u, row => row.slice(1, -1).trim());
    const result = run({ text });
    expect(result.code, result.output).toBe(0);
  });

  it.each(['style', 'script'])('does not count inline %s contents as phase citations', (tag) => {
    fails({ text: PLAN.replace('SC-01, SC-02. Implement', 'Use <' + tag + '>/* SC-01, SC-02 */</' + tag + '>. Implement') }, 'SC-01 is not assigned to any phase');
  });

  it('retains visible punctuation and visible prose beside inline styling', () => {
    const text = PLAN.replace('A move enters an adjacent unblocked space.', '**[](/guide)** ?')
      .replace('Enter the adjacent open space.', '*[](/guide)**')
      .replace('SC-01, SC-02. Implement', 'Use <style>/* NOT-99 */</style> <span>SC-01, SC-02</span>. Implement');
    const result = run({ text });
    expect(result.code, result.output).toBe(0);
  });

  it('still reports broken anchor links in strict mode', () => {
    fails({ text: PLAN.replace('SC-01, SC-02. Implement', 'SC-01, SC-02. [guide](#missing). Implement') }, 'broken anchor #missing');
  });

  it('preserves legacy scenario references around raw HTML', () => {
    const text = PLAN.replace('| ID | Rules | Expected |', '<pre>\n| ID | Rules | Expected |')
      .replace('\n\n## 3. Implementation phases', '\n</pre>\n\n## 3. Implementation phases');
    const result = run({ text, noProfile: true, flags: ['--cards-optional', '--depth-optional'] });
    expect(result.code, result.output).toBe(0);
  });

  it('preserves the legacy handling of raw scenario rows', () => {
    const text = PLAN.replace('| ID | Rules | Expected |\n|---|---|---|\n', '');
    const result = run({ text, noProfile: true, flags: ['--cards-optional', '--depth-optional'] });
    expect(result.code, result.output).toBe(0);
  });

  it('preserves legacy scenario mentions outside phase blocks', () => {
    const text = PLAN.replace('### Phase 1', 'Overview: SC-02.\n\n### Phase 1').replace('SC-01, SC-02. Implement', 'SC-01. Implement');
    const result = run({ text, noProfile: true, flags: ['--cards-optional', '--depth-optional'] });
    expect(result.code, result.output).toBe(0);
  });

  it('preserves legacy handling of dangling phase references without an explicit profile', () => {
    const result = run({ text: PLAN.replace('SC-01, SC-02. Implement', 'SC-01, SC-02, SC-99. Implement'), noProfile: true, flags: ['--cards-optional', '--depth-optional'] });
    expect(result.code, result.output).toBe(0);
  });

  it.each(['commented', 'fenced'])('rejects a %s rule definition when another real rule remains', (mode) => {
    const rule = '- **WALL-01** A wall-crossing move is refused without changing state.';
    const example = mode === 'commented' ? `<!--\n${rule}\n-->` : `\`\`\`md\n${rule}\n\`\`\``;
    fails({ text: PLAN.replace(rule, example) }, 'SC-02: WALL-01 is not defined');
  });

  it.each(['commented', 'fenced'])('allows a live rule with a duplicate only in a %s example', (mode) => {
    const rule = '- **WALL-01** A wall-crossing move is refused without changing state.';
    const example = mode === 'commented' ? `<!--\n${rule}\n-->` : `\`\`\`md\n${rule}\n\`\`\``;
    const result = run({ text: PLAN.replace(rule, `${rule}\n${example}`) });
    expect(result.code, result.output).toBe(0);
  });

  it('checks real decision table definitions while ignoring their commented or fenced examples', () => {
    const decision = '| ID | Decision |\n|---|---|\n| D1 | Use adjacent unblocked moves. |';
    const plan = PLAN.replace('## 2. Scenario catalogue', `## 1.1 Decisions\n\n${decision}\n\n## 2. Scenario catalogue`)
      .replace('| SC-02 | WALL-01 |', '| SC-02 | WALL-01, D1 |');
    const valid = run({ text: plan });
    expect(valid.code, valid.output).toBe(0);
    for (const example of [`<!--\n${decision}\n-->`, `\`\`\`md\n${decision}\n\`\`\``]) {
      fails({ text: plan.replace(decision, example) }, 'SC-02: D1 is not a defined decision');
    }
  });

  it('retains the kit-fit check', () => fails({ fit: '' }, 'no kit-fit review'));

  it.each([
    ['nonempty catalogue', { catalogue: CATALOGUE }],
    ['invalid catalogue', { catalogue: {} }],
    ['card programme', { text: PLAN + '\n## Card-language test programme\nA family.\n' }],
    ['cardCase', { text: PLAN + '\nUse cardCase for clauses.\n' }],
    ['card-language reuse', { text: PLAN.replace('`grid-map` |', '`grid-map`, `card-language` |') }],
    ['Cards as data answer', { text: PLAN.replace('Cards as data | not in this game', 'Cards as data | An authored deck with thirty cards') }],
    ['card script', { scripts: { 'cards:check': 'node check-cards.mjs' } }],
  ])('rejects cards:none contradicting %s', (_label, options) => fails(options, 'cards none contradicts'));

  it('does not hide a known catalogue behind an alternate missing path', () => {
    fails({ catalogue: CATALOGUE, flags: ['--catalogue', 'missing.json'] }, 'cards none contradicts');
  });

  it.each([
    ['LLM phase', { text: PLAN.replace('Implement the movement', 'Build llm-playtester. Implement the movement') }],
    ['LLM layer', { text: PLAN.replace('Unit rules, refusal', 'LLM playtest, unit rules, refusal') }],
    ['LLM script', { scripts: { 'playtest:llm': 'node kit/llm-playtester/run.ts' } }],
  ])('rejects llmPlaytest:none contradicting %s', (_label, options) => fails(options, 'llmPlaytest none contradicts'));

  it('distinguishes LLM utility script names from declared LLM playtest scripts', () => {
    const result = run({ scripts: { 'llm:lint': 'node lint-config.mjs' } });
    expect(result.code, result.output).toBe(0);
    for (const name of ['playtest:llm', 'llm:playtest', 'llm-playtest']) {
      fails({ scripts: { [name]: 'node run-game.mjs' } }, 'LLM playtest script');
    }
  });

  it('requires LLM declarations when explicitly required', () => {
    fails({ profile: { ...NONE, llmPlaytest: { mode: 'required' } } }, 'LLM playtest');
  });

  it('does not use a fenced example as the strict rule inventory', () => {
    const text = PLAN.replace('- **MOVE-01** A move enters an adjacent unblocked space.\n- **WALL-01** A wall-crossing move is refused without changing state.', '```md\n- **MOVE-01** A sample only.\n- **WALL-01** A sample only.\n```');
    fails({ text }, 'rule inventory');
  });

  it.each(['Rules', 'Scenario catalogue'])('does not count an HTML-commented %s inventory', (name) => {
    const next = name === 'Rules' ? '2. Scenario catalogue' : '3. Implementation phases';
    const start = name === 'Rules' ? '1. Rules' : '2. Scenario catalogue';
    const text = PLAN.replace(`## ${start}\n`, `## ${start}\n<!--`).replace(`## ${next}`, `-->\n## ${next}`);
    fails({ text }, name === 'Rules' ? 'rule inventory' : 'scenario inventory');
  });

  it.each(['`', '~'])('keeps shorter %s fences inside longer example blocks', (mark) => {
    const rules = '- **MOVE-01** A move enters an adjacent unblocked space.\n- **WALL-01** A wall-crossing move is refused without changing state.';
    fails({ text: PLAN.replace(rules, `${mark.repeat(4)}md\n${mark.repeat(3)}md\n${rules}\n${mark.repeat(3)}\n${mark.repeat(4)}`) }, 'rule inventory');
    const scenarios = '| SC-01 | MOVE-01 | Enter the adjacent open space. |\n| SC-02 | WALL-01 | Refuse the wall crossing and preserve the state. |';
    fails({ text: PLAN.replace(scenarios, `${mark.repeat(4)}md\n${mark.repeat(3)}md\n${scenarios}\n${mark.repeat(3)}\n${mark.repeat(4)}`) }, 'scenario inventory');
  });

  it('requires real text in Layers even when no LLM layer applies', () => {
    fails({ text: PLAN.replace('Unit rules, refusal and invariants, then browser acceptance of actual movement.', '<!-- a future layer -->') }, 'nonempty test Layers');
  });

  it('rejects duplicate applicability keys and unreadable package declarations', () => {
    fails({ rawProfile: JSON.stringify(NONE).replace('"version":1', '"version":1,"version":1') }, 'duplicate key version');
    fails({ rawProfile: 'null' }, 'expected version 1');
    fails({ rawPackage: '{' }, 'cannot inspect');
    fails({ rawPackage: '{"scripts":{"cards:check":null}}' }, 'script commands must be strings');
  });

  it('rejects extraction as a substitute for explicit strict validation', () => fails({ flags: ['--section', '1'] }, 'cannot combine'));

  it('does not let the Node wrapper skip strict applicability when Python is absent', () => {
    const { dir } = fixture();
    const result = spawnSync(process.execPath, [wrapper, '--plan', 'docs/PLAN.md', '--applicability', 'docs/check-applicability.json', '--skip-without-python'], {
      cwd: dir, encoding: 'utf8', env: { ...process.env, PYTHON: '', PATH: join(dir, 'no-python'), Path: join(dir, 'no-python'), CI: '' },
    });
    expect(result.status, result.stdout + result.stderr).not.toBe(0);
    expect(result.stdout + result.stderr).toContain('cannot combine');
  });
});

// K890: a game with no cards pulls card-language's verb table and card-harness's Scenario under cards none.
const VERB_ROW = '| Section effects | Pull | `card-language` (`VerbTable`, `verbHandler`, `effectTasks`; no `cardPack`) |';
const HARNESS_ROW = '| Test positions | Pull | `card-harness` (`Scenario` over a `ScenarioGame`: `rules`, `content`, `start()`, `put`) |';
const OWN_ROW = '| Game verbs | section effects; verb table without cards | `card-language` | game code | The game writes its own verbs, no standard pack; steward not asked |';
const noCards = (verbRow = VERB_ROW, harnessRow = HARNESS_ROW) => PLAN
  .replace('| Movement policy | New | game code |', `| Movement policy | New | game code |\n${verbRow}\n${harnessRow}`)
  .replace('steward not asked |', `steward not asked |\n${OWN_ROW}`);
function runNoCards(text: string) {
  const { dir, args } = fixture({ text, fit: 'Movement policy: original fixture rules over the existing grid and engine.\nGame verbs: the game writes its own verbs over the kit verb table.' });
  writeFileSync(join(dir, 'kit', 'kit.lock.json'), JSON.stringify({ ref: 'v0.276.1', components: Object.fromEntries(['engine-core', 'grid-map', 'card-language', 'card-harness'].map(c => [c, { files: {} }])) }));
  const result = spawnSync(python![0]!, [...python!.slice(1), script, ...args], { cwd: dir, encoding: 'utf8' });
  return { code: result.status, output: result.stdout + result.stderr };
}
describe('K890 cards none accepts a reuse map naming the verb-table exports', () => {
  it('K890 passes the three rows of a game with no cards', () => {
    const result = runNoCards(noCards());
    expect(result.code, result.output).toBe(0);
    expect(result.output).not.toContain('cards none contradicts');
  });

  it.each([
    ['bare cardPack', '`card-language` (`VerbTable`, `cardPack`)', 'names cardPack'],
    ['cardTriggers', '`card-language` (`VerbTable`, `cardTriggers`)', 'names cardTriggers'],
    ['backticked when', '`card-language` (`VerbTable`, `when`)', 'names when'],
    ['cardCase', '`card-language` (`VerbTable`; tests with cardCase)', 'names cardCase'],
    ['inventory', '`card-language` (`VerbTable`, `inventory`)', 'names inventory'],
    ['mutations', '`card-language` (`VerbTable`, `mutations`)', 'names mutations'],
    ['no allowed export', '`card-language`', 'names no verb-table export'],
    ['plain-word optional', '`card-language`, optional later', 'names no verb-table export'],
    ['plain-word Verb', '`card-language`: Verb words come later', 'names no verb-table export'],
    ['plain-word str, int and bool', '`card-language` for str and int and bool things', 'names no verb-table export'],
    ['contentGate', '`card-language` (`VerbTable`, `contentGate`)', 'names contentGate'],
    ['cardsCheck', '`card-language` (`VerbTable`, `cardsCheck`)', 'names cardsCheck'],
    ['backticked offer', '`card-language` (`VerbTable`, `offer`)', 'names offer'],
    ['card-language:when', '`card-language` (`VerbTable`, card-language:when)', 'names when'],
    ['card-language:offer', '`card-language` (`VerbTable`, card-language:offer)', 'names offer'],
    ['card-language:inventory', '`card-language` (`VerbTable`, card-language:inventory)', 'names inventory'],
    ['card-language:mutations', '`card-language` (`VerbTable`, card-language:mutations)', 'names mutations'],
  ])('K890 fails a card-language row naming %s', (_label, cell, why) => {
    const result = runNoCards(noCards(`| Section effects | Pull | ${cell} |`));
    expect(result.code, result.output).toBe(1);
    expect(result.output).toContain(`cards none contradicts card-language in the reuse map (row 'Section effects': ${why}`);
    expect(result.output).toContain('at least one of VerbTable, Verb, VerbTask');
    expect(result.output).toContain('(Verb, int, str, bool, optional only in backticks or as card-language:<name>)');
  });

  it('K890 a card-harness row naming cardCase fails as on main, and the reuse-map rule does not read it', () => {
    const result = runNoCards(noCards(VERB_ROW, '| Test positions | Pull | `card-harness` (`Scenario`, `cardCase`) |'));
    expect(result.code, result.output).toBe(1);
    expect(result.output).toContain('cards none contradicts cardCase in the plan');
    expect(result.output).not.toContain('card-language in the reuse map');
    const alone = runNoCards(noCards('| Section effects | New | game code |', '| Test positions | Pull | `card-harness` (`Scenario`, `cardCase`) |'));
    expect(alone.code, alone.output).toBe(1);
    expect(alone.output.split(/\r?\n/u).filter(l => l.includes('cards none contradicts'))).toEqual(['PROBLEM applicability: cards none contradicts cardCase in the plan']);
  });

  it('K890 "without cardPack" and a plain-word when pass', () => {
    const result = runNoCards(noCards('| Section effects | Pull | `card-language` (`VerbTable` without cardPack; run when a section is read) |'));
    expect(result.code, result.output).toBe(0);
    for (const cell of ['`card-language` (`str`, optional later)', '`card-language` (card-language:optional)', "`card-language` (`VerbTable`, `verbHandler`; the hero's inventory stays game code)", '`card-language` (`VerbTable`; sheet mutations are game code)']) {
      const ok = runNoCards(noCards(`| Section effects | Pull | ${cell} |`));
      expect(ok.code, ok.output).toBe(0);
    }
  });
});

// K890 fix 3: an independent model of the reading (code names, card-programme names, allowed exports) against noncard_language.
describe('K890 noncard_language agrees with an independent model of its reading', () => {
  const PROG_ANY = ['cardPack', 'cardTriggers', 'cardCase', 'contentGate', 'cardsCheck'];
  const PROG_CODE = ['when', 'offer', 'inventory', 'mutations'];
  const EXP_ANY = ['VerbTable', 'VerbTask', 'AnyVerbTable', 'StepOf', 'verbHandler', 'effectTasks', 'askVerb', 'validateEffect', 'validateStep', 'describeEffect', 'expectVerbs', 'verbProblems', 'grammarOf', 'posInt', 'oneOf', 'listOf', 'effectOf'];
  const EXP_CODE = ['Verb', 'int', 'str', 'bool', 'optional'];
  const word = (c: string) => /[A-Za-z0-9_]/u.test(c);
  const model = (cell: string): string => {
    const code = new Set<string>();
    for (let i = 0; i < cell.length;) {
      if (cell[i] !== '`') { i++; continue; }
      let n = 0; while (cell[i + n] === '`') n++;
      let j = i + n, close = -1;
      while (j < cell.length && close < 0) {
        if (cell[j] !== '`') { j++; continue; }
        let m = 0; while (cell[j + m] === '`') m++;
        if (m === n) close = j; else j += m;
      }
      if (close < 0) { i += n; continue; }
      let w = '';
      for (const c of cell.slice(i + n, close) + ' ') { if (word(c)) w += c; else { if (w) code.add(w); w = ''; } }
      i = close + n;
    }
    for (let i = 0; i < cell.length; i++) {
      if (cell[i] !== ':') continue;
      let a = i; while (a > 0 && (word(cell[a - 1]!) || cell[a - 1] === '-')) a--;
      let b = i + 1; while (b < cell.length && word(cell[b]!)) b++;
      if (a < i && b > i + 1) code.add(cell.slice(i + 1, b));
    }
    const plain = [...cell.matchAll(/[A-Za-z0-9_]+/gu)].map((m) => ({ w: m[0], at: m.index }));
    const anywhere = (n: string) => plain.some((p) => p.w === n && (n !== 'cardPack' || !/(^|[^A-Za-z0-9_])(no|without)$/iu.test(cell.slice(0, p.at).replace(/`$/u, '').replace(/\s+$/u, ''))));
    const bad = [...PROG_ANY.filter(anywhere), ...PROG_CODE.filter((n) => code.has(n))];
    if (bad.length) return [...bad].sort().join(',');
    return [...EXP_ANY.filter(anywhere), ...EXP_CODE.filter((n) => code.has(n))].length ? '' : 'noexport';
  };
  const callPy = (cells: string[]) => {
    const py = "import sys,json,importlib.util as u\ns=u.spec_from_file_location('pc',sys.argv[1]);m=u.module_from_spec(s);s.loader.exec_module(m)\nprint(json.dumps([m.noncard_language(c) for c in json.load(sys.stdin)]))";
    const run = spawnSync(python[0]!, [...python.slice(1), '-c', py, script], { input: JSON.stringify(cells), encoding: 'utf8', maxBuffer: 1 << 26, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
    expect(run.status, run.stderr).toBe(0);
    return JSON.parse(run.stdout) as string[];
  };
  it('K890 chained colons and multi-backtick spans', () => {
    const cases: [string, string][] = [
      ['`card-language` (`VerbTable`, a:b:inventory)', 'names inventory'],
      ['`card-language` (card-language:VerbTable:offer)', 'names offer'],
      ['`card-language` (a:b:str)', ''],
      ['`card-language` (``inventory``)', 'names inventory'],
      ['`card-language` (``str``)', ''],
      ['`card-language` (`VerbTable`, é:inventory)', ''],
      ['`card-language` (`VerbTable`, card-language:inventoryé)', 'names inventory'],
    ];
    expect(callPy(cases.map(([c]) => c))).toEqual(cases.map(([, r]) => r));
  });
  it('K890 every generated cell agrees', () => {
    const forms = (x: string) => [x, `\`${x}\``, `\`${x}()\``, `\`${x}: y\``, `\`a.${x}\``, `\` ${x} \``, `card-language:${x}`, `card-harness:${x}`, `${x}Items`, `[${x}](README.md#${x})`, `no ${x}`, `without ${x}`, `no \`${x}\``, `without \`${x}\``, `WITHOUT ${x}`,
      `a:b:${x}`, `é:${x}`, `card-language:VerbTable:${x}`, `\`\`${x}\`\``, `\`\` ${x} \`\``, `\`\`\`${x}\`\`\``, `\`${x}\`\``, `\`\`${x}\``, `\`a\`\`${x}\``, `other-part:${x}`, `\`${x}: [...]\``, `Source: ${x}`, `12:30 ${x}`, `https://example.com/${x}`, `\`${x}`,
      x[0]!.toUpperCase() + x.slice(1), `\`${x[0]!.toUpperCase() + x.slice(1)}\``, `no card-language:${x}`];
    const cells = [...PROG_ANY, ...PROG_CODE, ...EXP_ANY, ...EXP_CODE].flatMap((x) => forms(x).flatMap((f) => [`\`card-language\` (${f})`, `\`card-language\` (\`VerbTable\`, ${f})`, `\`card-language\` (\`str\`; ${f})`]));
    const got = callPy(cells).map((r) => (r === '' ? '' : r === 'names no verb-table export' ? 'noexport' : r.slice(6).split(', ').sort().join(',')));
    const diff = cells.map((c, i) => [c, got[i], model(c)] as const).filter(([, g, m]) => g !== m);
    expect(diff.slice(0, 8)).toEqual([]);
  });
});

// K914: the kit map is part of the reuse map of every kit.rules >= 3 game. A plan that is not a game's build plan (the scaffold's
// starter plan, which the game's own build plan replaces) may declare kitMap none with a reason; a build plan may not.
describe('K914 kitMap applicability', () => {
  const RULES3 = JSON.stringify({ scripts: { check: 'node fixture-check.mjs' }, kit: { rules: 3 } });
  const STARTER = { ...NONE, kitMap: { mode: 'none', reason: 'The starter plan only: the game\'s own build plan replaces it and carries the kit map.' } };
  const NO_MAP = "PROBLEM kit: the reuse map has no kit map table (a header cell names 'Kit map')";
  const MAP = PLAN + '\n| Kit map | Answer | Order | Brings | Core action | Checked |\n|---|---|---|---|---|---|\n';

  it.each([
    ['omitted', NONE],
    ['required', { ...NONE, kitMap: { mode: 'required' } }],
  ])('requires the kit map under kit.rules 3 when kitMap is %s', (_label, profile) => {
    fails({ profile, rawPackage: RULES3 }, NO_MAP);
  });

  it('accepts kitMap none with a reason on a plan that is not a build plan, and says so', () => {
    const result = run({ profile: STARTER, rawPackage: RULES3 });
    expect(result.code, result.output).toBe(0);
    expect(result.output).toContain('NOTE applicability: kitMap none — The starter plan only');
    expect(result.output).not.toContain('kit map table');
  });

  it.each([
    ['a blank reason', { mode: 'none', reason: ' ' }, 'needs a nonblank reason'],
    ['no reason', { mode: 'none' }, 'needs a nonblank reason'],
    ['an unknown mode', { mode: 'later' }, 'needs mode required or none'],
  ])('rejects kitMap with %s', (_label, kitMap, expected) => {
    fails({ profile: { ...NONE, kitMap }, rawPackage: RULES3 }, `PROBLEM applicability: kitMap ${expected}`);
  });

  it('refuses kitMap none on a build plan, whatever the reason', () => {
    const { dir, args } = fixture({ profile: STARTER, rawPackage: RULES3 });
    writeFileSync(join(dir, 'docs', 'BUILD_PLAN.md'), PLAN);
    const result = spawnSync(python[0]!, [...python.slice(1), script, 'docs/BUILD_PLAN.md', ...args.slice(1)], { cwd: dir, encoding: 'utf8' });
    expect(result.status, result.stdout + result.stderr).toBe(1);
    expect(result.stdout).toContain('PROBLEM applicability: kitMap none contradicts the plan file BUILD_PLAN.md: a game\'s build plan carries the kit map');
  });

  it('refuses kitMap none on a plan that carries a kit map table', () => {
    fails({ profile: STARTER, rawPackage: RULES3, text: MAP }, 'PROBLEM applicability: kitMap none contradicts the plan\'s own kit map table');
  });
});
