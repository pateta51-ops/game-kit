#!/usr/bin/env python3
"""Regression checks for source selection, using only synthetic local files."""
import hashlib
import importlib.util
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
SCRIPTS = Path(os.environ.get('AUDIT_CONTEXT_SCRIPTS', HERE))
PC = SCRIPTS / 'plancheck.py'
spec = importlib.util.spec_from_file_location('candidate_plancheck', PC)
pc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pc)
BASE = '''# Synthetic plan

## 3 Rules

### 3.1 Current contract

Required contract text: ALPHA.

### 3.2 Other contract

Unrelated contract text: BETA.

### 3.3 Rule list

| Rule | Text |
|---|---|
| RULE-01 | First obligation. |
| RULE-02 | Second obligation. |
| RULE-03 | Third obligation. |

## 11 Implementation phases

### 11.2 Shared preamble

Apply the current owners and keep the branch isolated.

### 11.3 Work

#### Phase 1 — Current implementation

**Read first:** §3.1

**Deliverables**
- Build the current implementation in `src/engine/alpha.ts`.

#### Phase 2 — Other implementation

**Read first:** §3.2

**Deliverables**
- Build the other implementation.

### 11.4 Session plan

| Batch | Phases | Model | Confidence | Touches | Gate | Depends on |
|---|---|---|---|---|---|---|
| S1 | 1 | Model | 90% | `src/engine/alpha.ts` | full | — |
| S2 | 2 | Model | 90% | `src/other.ts` | full | S1 |

#### Batch S1 — Current work

**Phases, in order:** 1.
Must use: none

#### Batch S2 — Other work

**Phases, in order:** 2.
Must use: none
'''
ROW = '| S1 | 1 | Model | 90% | `src/engine/alpha.ts` | full | — |'
EXAMPLE_TABLE = '''
```markdown
| Batch | Phases | Model | Confidence | Touches | Gate | Depends on |
|---|---|---|---|---|---|---|
| S1 | 2 | Model | 90% | `src/other.ts` | full | — |
```

'''
TEMPLATE_READ = '''You are a coding session. Read, in
this order: AGENTS.md, docs/SESSION_HANDOFF.md, then the sections of docs/BUILD_PLAN.md that your phases list
under "Read first". The plan is the specification.
'''
FIXTURES = {
    'fenced_table_override': BASE.replace('#### Batch S1', EXAMPLE_TABLE + '#### Batch S1'),
    'tilde_phase_override': BASE.replace('#### Phase 1', '~~~markdown\n#### Phase 1 — Example only\n\n**Read first:** §3.2\n\nEXAMPLE ORDER\n~~~\n\n#### Phase 1', 1),
    'historical_phase_override': BASE.replace('### 11.3 Work', '### Historical\n\n#### Phase 1 — Old work\n\n**Read first:** §3.2\n\nOLD ORDER\n\n### 11.3 Work'),
    'hidden_inline_reference': BASE.replace('**Read first:** §3.1', '**Read first:** §3.1 <!-- old §3.2 -->'),
    'superseded_parent': BASE.replace('## 3 Rules', '## 3 Superseded rules\n\nDo not implement this retired contract.'),
    'preamble_explicit_none': BASE.replace('Apply the current owners and keep the branch isolated.', 'Read first: none'),
    'template_multiline_read': BASE.replace('Apply the current owners and keep the branch isolated.', TEMPLATE_READ),
}
# Exact full shared preamble from references/plan-template.md; fallback for standalone evidence copies.
FULL_TEMPLATE_PREAMBLE = '''### 11.2 Shared preamble

````text
You are a coding session for the <Game> digital prototype (private repository pateta51-ops/<repo>).
Read first: AGENTS.md; docs/SESSION_HANDOFF.md; §15.5.

Use the required sources selected for your batch and phases. The plan is the specification; the dossier under
<folder>/ is the rules source; do not edit the dossier.

Rules for this session:
- Work on branch batch/<id>-<slug> from current main. Your worktree is committed and pushed for you every 15 minutes; also commit
  at every milestone. One PR at the end, body in the template of BUILD_PLAN §15.5. Report once, at
  the end; no timed reports.
- Build exactly what your phases list. Offer extras in one line in the report; do not build them.
- Obtain your exact work order with `python kit/plan-checker/plancheck.py docs/BUILD_PLAN.md --batch <id> --packet`.
  It includes selected mandatory sources; do not open the plan whole. `--section <n.n>` prints one section.
- UI work uses only the theme kit's components and tokens (§9.0) and matches the accepted wireframe; a look or
  layout question goes to the director (<slug>-director), never guessed.
- Every rule you implement cites its rule ID in a code comment; every scenario test is titled
  "SC-nn RULE-IDs: ..."; remove the IDs you finished from scripts/traceability-pending.json.
- The engine never branches on a component name or id (D9): behaviour comes from content data and registered
  handlers.
- A shared quantity is written and read only through its owner's functions, listed here (§4.14). A card batch adds
  its source as data plus one row in the owner's combination test; if you would compute such a quantity yourself,
  stop: plan gap.
  <one line per §4.14 row, as `sharedrules.py owners` prints them: Quantity: `module`: `write`; `read`>
- Real content only (D6). Small synthetic fixtures only where a rule needs isolating.
- The UI shows printed words as printed, with their icons; a human chooser with one legal answer is asked, unless the prompt-kind table of §9 says the kernel takes it.
- Shared code: kit/ is a locked copy of game-kit. Read a component's README before using it. Never edit kit/,
  copy it into src/ or rebuild what it holds. A bug or a missing feature there goes in the PR body under
  "Kit gap", with the case that fails. Port from an earlier build only where §4.11 says so; read it, never edit it.
- A kit phase (GK…) is built in the game-kit repository, in your own worktree of it, as its README says
  ("Changing the kit"). Nothing of this game's rules, names, zones, texts or look goes into it.
- Before reporting that something works, run it: npm run check, plus a 3840x2160 screenshot for any UI change
  (390x664 too when the phone layout changed). Say plainly what you could not check.
- A change to a flow (a set-up step, a prompt, a screen) also runs the e2e suites, desktop and phone, before you
  report: through the machine queue (heavy run -- <command>, or the npm scripts that wrap it), never on local Windows.
- Card tests follow §10.7: a full-resolve test per clause, titled with its clause id; for each source-defined blocking
  condition or cost also "<clause id> poor", which calls expectNotOffered or expectNotFired for that blocked effect/branch. Build each with cardCase (the printed clause, its AR id); write no card test before the reading judge's file for your batch is on your branch. A test that cannot fail
  (a bound that always holds, an assertion inside an if, a pattern that also matches the opposite) is rejected
  in review.
- When a rule is unclear, do not guess and do not message the arbiter: follow §3 or the AR map if either covers it; otherwise write the question in docs/questions/<batch>.md, leave that item unbuilt and listed, and go on.
- Escalation: if the batch's escalation rule (BUILD_PLAN §11.4) triggers, stop, push the branch, write in the
  PR body where you stopped and why, and end the session.
- At your first context compaction: commit, push, report where you are, and stop.
````

'''
ENV = {**os.environ, 'PYTHONDONTWRITEBYTECODE': '1'}
SHARED = '''# Synthetic plan
### Shared rules
| Quantity (codes) | Source kinds | Owner module: write; read | Owner phase | First user | Kit part | Combination test | Bypass test |
|---|---|---|---|---|---|---|---|
| Resource | cards; board | `resource.ts`: `grant`; `read` | 1 | S2 | none | `tests/resource.test.ts` | spy: `tests/resource-bypass.test.ts` |

#### Phase 1 — Owner
`grant`, `read`, `tests/resource.test.ts`, `tests/resource-bypass.test.ts`.

#### Phase 2 — User
Use the owner.

### Session plan
| Batch | Phases | Model | Depends on |
|---|---|---|---|
| S1 | 1 | Model | — |
| S2 | 2 | Model | S1 |
'''


class ContextTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='context-regression-', dir=HERE)
        self.root = Path(self.temp.name)
        self.write('package.json', '{}\n')

    def tearDown(self):
        self.temp.cleanup()

    def write(self, name, text):
        file = self.root / name
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_bytes(text if isinstance(text, bytes) else text.encode('utf-8'))

    def check(self, plan=BASE, extra=(), expect=0, batch='S1'):
        self.write('docs/BUILD_PLAN.md', plan)
        result = subprocess.run([sys.executable, str(PC), 'docs/BUILD_PLAN.md', '--batch', batch, '--packet-manifest', *extra],
                                cwd=self.root, env=ENV, capture_output=True, text=True)
        self.assertEqual(result.returncode, expect, result.stdout + result.stderr)
        self.assertFalse(result.stderr, result.stderr)
        data = json.loads(result.stdout)
        self.assertEqual(data['complete'], expect == 0, data['diagnostics'])
        return data

    def selects(self, data):
        return [(ref['document'], ref['selector']['kind'], ref['selector']['value']) for ref in data['references']]

    def fixture(self, name):
        return FIXTURES[name]

    def test_live_row_receipt_and_baseline(self):
        data = self.check()
        self.assertEqual(self.selects(data), [('docs/BUILD_PLAN.md', 'section', '3.1')])
        self.assertEqual(data['batchRow']['cells']['Touches'], '`src/engine/alpha.ts`')
        self.assertEqual(BASE.splitlines()[data['batchRow']['line'] - 1], ROW)
        self.assertEqual(data['attachments'], [])

    def test_missing_row_is_incomplete(self):
        data = self.check(BASE.replace(ROW + '\n', ''), expect=1)
        self.assertEqual(data['diagnostics'][0]['code'], 'missing-batch-row')
        self.assertIsNone(data['batchRow'])

    def test_duplicate_live_rows_are_incomplete(self):
        data = self.check(BASE.replace(ROW, ROW + '\n' + ROW), expect=1)
        self.assertIn('ambiguous-batch-row', [d['code'] for d in data['diagnostics']])

    def test_malformed_matching_row_is_incomplete(self):
        self.check(BASE.replace(ROW, ROW.rstrip('|') + ' extra | extra |'), expect=1)

    def test_empty_phase_mapping_is_incomplete(self):
        self.check(BASE.replace('| S1 | 1 |', '| S1 | — |'), expect=1)

    def test_repeated_phase_mapping_is_incomplete(self):
        self.check(BASE.replace('| S1 | 1 |', '| S1 | 1, 1 |'), expect=1)

    def test_missing_or_duplicate_batch_heading_is_incomplete(self):
        self.check(BASE.replace('#### Batch S1', '#### Batch OTHER'), expect=1)
        self.check(BASE + '\n#### Batch S1 — Duplicate\n\nMust use: none\n', expect=1)

    def test_missing_or_duplicate_phase_heading_is_incomplete(self):
        self.check(BASE.replace('#### Phase 1', '#### Phase OTHER'), expect=1)
        self.check(BASE + '\n#### Phase 1 — Duplicate\n\nRead first: §3.2\n', expect=1)

    def test_optional_preamble_and_duplicate_preamble(self):
        self.check(BASE.replace('### 11.2 Shared preamble', '### 11.2 Notes'))
        self.check(BASE + '\n### 12 Shared preamble\n\nDuplicate order.\n', expect=1)

    def test_upstream_single_batch_contract_needs_no_session_or_preamble(self):
        self.write('AGENTS.md', 'Required worker duty.\n')
        plan = '# Plan\n\n## Batch S1\n\nRead first: AGENTS.md\n\nBuild.\n'
        for extra in ((), ('--sessions-optional',)):
            data = self.check(plan, extra=extra)
            self.assertEqual(self.selects(data), [('AGENTS.md', 'file', '')])
            self.assertIsNone(data['batchRow'])

    def test_singular_phase_header_remains_supported(self):
        data = self.check(BASE.replace('| Batch | Phases |', '| Batch | Phase |'))
        self.assertEqual(self.selects(data), [('docs/BUILD_PLAN.md', 'section', '3.1')])

    def test_duplicate_session_sections_are_incomplete(self):
        self.check(BASE + '\n### 12 Session plan\n\n' + EXAMPLE_TABLE, expect=1)

    def test_fenced_table_does_not_override_live_row(self):
        data = self.check(self.fixture('fenced_table_override'))
        self.assertEqual(data['batchRow']['cells']['Phases'], '1')
        self.assertEqual(self.selects(data), [('docs/BUILD_PLAN.md', 'section', '3.1')])

    def test_tilde_example_phase_is_not_executable(self):
        data = self.check(self.fixture('tilde_phase_override'))
        self.assertEqual(self.selects(data), [('docs/BUILD_PLAN.md', 'section', '3.1')])

    def test_historical_phase_is_not_executable(self):
        data = self.check(self.fixture('historical_phase_override'))
        self.assertEqual(self.selects(data), [('docs/BUILD_PLAN.md', 'section', '3.1')])

    def test_nested_historical_heading_does_not_reopen_old_subtree(self):
        old = '### Historical\n\n#### Examples\n\nOld example.\n\n#### Phase 1 — Old work\n\nRead first: §3.2\n\n'
        data = self.check(BASE.replace('### 11.3 Work', old + '### 11.3 Work'))
        self.assertEqual(self.selects(data), [('docs/BUILD_PLAN.md', 'section', '3.1')])

    def test_commented_batch_and_phase_are_not_executable(self):
        prefix = '<!--\n#### Batch S1 — Old\n\n#### Phase 1 — Old\nRead first: §3.2\n-->\n\n'
        data = self.check(prefix + BASE)
        self.assertEqual(self.selects(data), [('docs/BUILD_PLAN.md', 'section', '3.1')])

    def test_quoted_table_is_not_executable(self):
        quoted = '\n> | Batch | Phases |\n> |---|---|\n> | S1 | 2 |\n\n'
        data = self.check(BASE.replace('#### Batch S1', quoted + '#### Batch S1'))
        self.assertEqual(data['batchRow']['cells']['Phases'], '1')

    def test_rule_ranges_and_slash_lists(self):
        for token in ('RULE-01–03', 'RULE-01…RULE-03', 'RULE-01-03', 'RULE-01/02/03'):
            with self.subTest(token=token):
                data = self.check(BASE.replace('**Read first:** §3.1', '**Read first:** ' + token))
                self.assertEqual([value for _, _, value in self.selects(data)], ['RULE-01', 'RULE-02', 'RULE-03'])

    def test_scenario_range_and_lettered_id(self):
        plan = BASE.replace('RULE-', 'SC-').replace('**Read first:** §3.1', '**Read first:** SC-01–03, SC-03b')
        plan = plan.replace('| SC-03 | Third obligation. |', '| SC-03 | Third obligation. |\n| SC-03b | Lettered obligation. |')
        data = self.check(plan)
        self.assertEqual([value for _, _, value in self.selects(data)], ['SC-01', 'SC-02', 'SC-03', 'SC-03b'])

    def test_required_decision_id_is_not_silently_dropped(self):
        plan = BASE.replace('| RULE-03 | Third obligation. |', '| RULE-03 | Third obligation. |\n| D1 | Locked decision. |')
        plan = plan.replace('**Read first:** §3.1', '**Read first:** §3.1; D1')
        data = self.check(plan)
        self.assertIn(('docs/BUILD_PLAN.md', 'rule', 'D1'), self.selects(data))

    def test_invalid_or_unsupported_id_range_does_not_claim_complete(self):
        for token in ('RULE-03–01', 'RULE-01–99999999', 'RULE-01 through RULE-03', 'RULE-01–OTHER-03'):
            with self.subTest(token=token):
                self.check(BASE.replace('**Read first:** §3.1', '**Read first:** ' + token), expect=1)

    def test_unsupported_selector_suffix_is_not_a_valid_prefix(self):
        self.write('docs/rules.md', '# Rules\n\n| Clause | Text |\n|---|---|\n| card-a#1 | Required words. |\n')
        for token in ('docs/rules.md#clause:card-a#1/main', 'docs/rules.md#unsupported:card-a#1', 'docs/rules.md card-a#1/main'):
            with self.subTest(token=token):
                self.check(BASE.replace('**Read first:** §3.1', '**Read first:** ' + token), expect=1)
        self.check(BASE.replace('**Read first:** §3.1', '**Read first:** docs/rules.md#clause:card-a#1'))

    def test_section_and_rule_suffixes_fail_with_punctuation_controls(self):
        for token in ('§3.1/main', 'RULE-01.2', '§3.1; RULE-01.2'):
            with self.subTest(token=token):
                data = self.check(BASE.replace('**Read first:** §3.1', '**Read first:** ' + token), expect=1)
                self.assertIn('ambiguous', [item['code'] for item in data['diagnostics']])
        for token in ('§3.1.', 'RULE-01.', '§3.1, RULE-01;', '(§3.1)', '§3.1: overview.', 'RULE-01: obligation.'):
            with self.subTest(token=token):
                self.check(BASE.replace('**Read first:** §3.1', '**Read first:** ' + token))

    def test_source_extension_is_not_a_valid_prefix(self):
        self.write('docs/catalogue.json', '{"wrong": true}\n')
        self.write('docs/catalogue.jsonl', '{"required": true}\n')
        data = self.check(BASE.replace('**Read first:** §3.1', '**Read first:** docs/catalogue.jsonl'))
        self.assertEqual(self.selects(data), [('docs/catalogue.jsonl', 'file', '')])

    def test_inline_comment_does_not_add_reference(self):
        data = self.check(self.fixture('hidden_inline_reference'))
        self.assertEqual(self.selects(data), [('docs/BUILD_PLAN.md', 'section', '3.1')])

    def test_inline_link_required_source_is_counted(self):
        source = '# Public receiver contract\n\n' + 'Required contract text. ' * 12000
        self.write('docs/contract.md', source)
        plan = BASE.replace('**Read first:** §3.1', '**Read first:** §3.1; [the public receiver contract](docs/contract.md "Contract")')
        data = self.check(plan)
        self.assertIn(('docs/contract.md', 'file', ''), self.selects(data))
        self.assertGreater(data['context']['characters'], 270000)
        self.assertIn(hashlib.sha256(source.encode()).hexdigest(), [item['sha256'] for item in data['sources']])
        self.check(plan, extra=('--context-budget', '10000'), expect=1)

    def test_reference_style_links_resolve_definitions_outside_selected_block(self):
        self.write('docs/contract.md', '# Public contract\nRequired receiver words.\n')
        for link in ('[the receiver][contract]', '[contract][]', '[contract]', '[the receiver][CONTRACT]'):
            with self.subTest(link=link):
                plan = BASE.replace('**Read first:** §3.1', '**Read first:** §3.1; ' + link)
                plan += '\n[contract]: <docs/contract.md> "Public contract"\n'
                data = self.check(plan)
                self.assertIn(('docs/contract.md', 'file', ''), self.selects(data))

    def test_link_labels_do_not_create_unqualified_selectors(self):
        self.write('docs/contract.md', '# Contract\n\n## 1 Public receiver\nRequired receiver words.\n')
        for link in ('[§3.2](docs/contract.md#section:1)', '[§3.2](\n  docs/contract.md#section:1\n)', '[receiver](docs/contract.md) §1'):
            with self.subTest(link=link):
                plan = BASE.replace('**Read first:** §3.1', '**Read first:** ' + link)
                data = self.check(plan)
                self.assertEqual(self.selects(data), [('docs/contract.md', 'section', '1')])

    def test_hidden_link_destinations_stay_hidden(self):
        plan = BASE.replace('**Read first:** §3.1', '**Read first:** §3.1 <!-- [retired](docs/missing.md) -->')
        plan = plan.replace('**Deliverables**', '```markdown\nRead first: [example](docs/missing.md)\n```\n\n**Deliverables**', 1)
        data = self.check(plan)
        self.assertEqual(self.selects(data), [('docs/BUILD_PLAN.md', 'section', '3.1')])
        plan = BASE.replace('**Read first:** §3.1', '**Read first:** §3.1; [the receiver][contract]')
        for hidden in ('<!--\n[contract]: docs/missing.md\n-->', '```markdown\n[contract]: docs/missing.md\n```'):
            with self.subTest(hidden=hidden):
                data = self.check(plan + '\n' + hidden + '\n', expect=1)
                self.assertIn('unresolved-link', [item['code'] for item in data['diagnostics']])
                self.assertNotIn(('docs/missing.md', 'file', ''), self.selects(data))

    def test_unsupported_or_missing_link_destinations_are_explicit(self):
        for link in ('[receiver][missing]', '[receiver][]', '[receiver]()', '[receiver](https://example.invalid/contract)', '[receiver](#unknown-anchor)'):
            with self.subTest(link=link):
                data = self.check(BASE.replace('**Read first:** §3.1', '**Read first:** §3.1; ' + link), expect=1)
                self.assertIn('unresolved-link', [item['code'] for item in data['diagnostics']])

    def test_unsupported_required_path_is_not_silently_omitted(self):
        for path in ('docs/layout.gif', 'docs/contract.md.backup'):
            with self.subTest(path=path):
                data = self.check(BASE.replace('**Read first:** §3.1', '**Read first:** §3.1; ' + path), expect=1)
                self.assertIn('unsupported-source', [item['code'] for item in data['diagnostics']])

    def test_source_link_projection_is_opt_in(self):
        lines = ['Read first: [public contract](docs/contract.md).', '', '[definition]: docs/other.md']
        ordinary = pc.visible_markdown(lines)[0]
        links = []
        projected = pc.visible_markdown(lines, source_links=links)[0]
        self.assertNotIn('docs/contract.md', ordinary[0])
        self.assertIn('docs/contract.md', projected[0])
        self.assertEqual(links[0]['destination'], 'docs/contract.md')
        self.assertEqual(pc.visible_markdown(lines)[0], ordinary)

    def test_read_projection_cache_is_scoped_to_one_context(self):
        spec = importlib.util.spec_from_file_location('context_cache_check', SCRIPTS / 'worker_context.py')
        context = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(context)
        self.write('docs/first.md', '# First receiver contract\n')
        self.write('docs/second.md', '# Updated receiver contract\n')
        plan = BASE.replace('Required contract text: ALPHA.', 'Read first: [receiver][contract]')
        plan = plan.replace('**Read first:** §3.1', '**Read first:** §3.1–3.2')
        plan += '\n[contract]: docs/first.md\n'
        def build(text):
            self.write('docs/BUILD_PLAN.md', text)
            lines = text.splitlines()
            start = next(i for i, line in enumerate(lines) if line.startswith('#### Phase 1'))
            end = next(i for i, line in enumerate(lines) if line.startswith('#### Phase 2'))
            return context.build_context(self.root / 'docs/BUILD_PLAN.md', lines, 'S1',
                                         [{'kind': 'phase', 'name': '1', 'start': start, 'end': end}],
                                         pc.visible_markdown, pc.headings, id_pattern=pc.ID_REFERENCE,
                                         expand_identifiers=pc.expand_ids)
        first = build(plan)
        second = build(plan.replace('docs/first.md', 'docs/second.md'))
        self.assertTrue(first['complete'], first['diagnostics'])
        self.assertTrue(second['complete'], second['diagnostics'])
        self.assertIn(('docs/first.md', 'file', ''), self.selects(first))
        self.assertIn(('docs/second.md', 'file', ''), self.selects(second))
        self.assertNotIn(('docs/first.md', 'file', ''), self.selects(second))

    def test_hidden_file_cannot_create_basename_ambiguity(self):
        self.write('docs/live/README.md', '# Live source\n')
        plan = BASE.replace('Required contract text: ALPHA.', 'Use docs/live/README.md. <!-- superseded docs/old/README.md -->')
        plan = plan.replace('**Read first:** §3.1', '**Read first:** README.md')
        data = self.check(plan)
        self.assertEqual(self.selects(data), [('docs/live/README.md', 'file', '')])

    def test_multiline_read_first_is_one_directive(self):
        self.write('docs/contract.md', '# Contract\nComplete required contract.\n')
        plan = BASE.replace('**Read first:** §3.1', '**Read first:**\n- §3.1;\n- docs/contract.md')
        data = self.check(plan)
        self.assertEqual(set(self.selects(data)), {('docs/BUILD_PLAN.md', 'section', '3.1'), ('docs/contract.md', 'file', '')})

    def test_qualified_document_continues_across_bulleted_sections(self):
        self.write('docs/contract.md', '## 1 First\nFirst duty.\n\n## 2 Second\nSecond duty.\n')
        plan = BASE.replace('**Read first:** §3.1', '**Read first:** docs/contract.md\n- §1\n- §2')
        self.assertEqual(self.selects(self.check(plan)), [('docs/contract.md', 'section', '1'), ('docs/contract.md', 'section', '2')])

    def test_read_sentence_and_list_boundaries(self):
        self.write('docs/contract.md', '# Contract\nComplete required contract.\n')
        plan = BASE.replace('Apply the current owners and keep the branch isolated.', 'For this work, Read §3.1. Process guidance may cite §3.2.\n- Another policy cites §3.3.')
        self.assertEqual(self.selects(self.check(plan)), [('docs/BUILD_PLAN.md', 'section', '3.1')])
        for read in ('**Read first:**\n- §3.1.\n- docs/contract.md.', '**Read first:** §3.1;\n- docs/contract.md.', '**Read first:** §3.1.\nAlso docs/contract.md.'):
            with self.subTest(read=read):
                plan = BASE.replace('**Read first:** §3.1', read)
                self.assertEqual(set(self.selects(self.check(plan))), {('docs/BUILD_PLAN.md', 'section', '3.1'), ('docs/contract.md', 'file', '')})

    def test_full_template_preamble_does_not_import_other_batches(self):
        template_path = HERE.parent / 'references' / 'plan-template.md'
        if template_path.is_file():
            template = template_path.read_text(encoding='utf-8')
            preamble = re.search(r'(?ms)^### 11\.2 Shared preamble\n.*?(?=^### Phase format)', template)[0]
        else:
            preamble = FULL_TEMPLATE_PREAMBLE
        self.assertIn("Read a component's README before using it.", preamble)
        self.write('AGENTS.md', '# Worker instructions\n')
        self.write('docs/SESSION_HANDOFF.md', '# Current session\n')
        plan = BASE.replace('### 11.2 Shared preamble\n\nApply the current owners and keep the branch isolated.\n\n', preamble)
        plan = plan.replace('**Read first:** §3.2', '**Read first:** docs/future-engine-contract.md')
        plan += '\n## 15 Appendices\n\n### 15.5 PR template\n\nUse the required PR body.\n'
        data = self.check(plan)
        self.assertEqual(set(self.selects(data)), {('AGENTS.md', 'file', ''), ('docs/SESSION_HANDOFF.md', 'file', ''),
                                                   ('docs/BUILD_PLAN.md', 'section', '3.1'), ('docs/BUILD_PLAN.md', 'section', '15.5')})
        selected_plan = '\n'.join('\n'.join(plan.splitlines()[item['startLine'] - 1:item['endLine']]) for item in data['material'] if item['document'] == 'docs/BUILD_PLAN.md')
        self.assertNotIn('docs/future-engine-contract.md', selected_plan)

    def test_multiline_shared_read_and_explicit_none(self):
        self.write('AGENTS.md', '# Agent contract\n')
        self.write('docs/SESSION_HANDOFF.md', '# Current handoff\n')
        read = 'Read, in\nthis order: AGENTS.md;\ndocs/SESSION_HANDOFF.md.'
        data = self.check(BASE.replace('Apply the current owners and keep the branch isolated.', read))
        self.assertEqual({document for document, _, _ in self.selects(data)}, {'AGENTS.md', 'docs/SESSION_HANDOFF.md', 'docs/BUILD_PLAN.md'})
        self.check(self.fixture('preamble_explicit_none'))

    def test_wrapped_inline_code_read_remains_a_directive(self):
        self.write('AGENTS.md', '# Agent duty\n')
        self.write('docs/SESSION_HANDOFF.md', '# Handoff\n')
        read = 'Start every session with `Read, in this order: AGENTS.md, docs/SESSION_HANDOFF.md`.'
        data = self.check(BASE.replace('Apply the current owners and keep the branch isolated.', read))
        self.assertEqual({document for document, _, _ in self.selects(data)}, {'AGENTS.md', 'docs/SESSION_HANDOFF.md', 'docs/BUILD_PLAN.md'})

    def test_seti_wrapped_command_does_not_select_whole_plan(self):
        self.write('AGENTS.md', '# Agent duty\n')
        self.write('docs/SESSION_HANDOFF.md', '# Handoff\n')
        read = ('You are a worker. Read, in\nthis order: AGENTS.md, docs/SESSION_HANDOFF.md, '
                'then run `python kit/plan-checker/plancheck.py docs/BUILD_PLAN.md --batch <id>` and read\n'
                'the line ranges it prints, §3.1.\n')
        plan = BASE.replace('Apply the current owners and keep the branch isolated.', read)
        plan = plan.replace('**Read first:** §3.2', '**Read first:** docs/future-missing.md')
        data = self.check(plan)
        self.assertNotIn(('docs/BUILD_PLAN.md', 'file', ''), self.selects(data))
        self.assertNotIn(('docs/future-missing.md', 'file', ''), self.selects(data))
        self.assertLess(data['context']['characters'], 2000)

    def test_exact_supplied_seti_repro_distinguishes_commands_from_section_scope(self):
        self.write('AGENTS.md', 'Agents.\n')
        self.write('docs/SESSION_HANDOFF.md', 'Handoff.\n')
        self.write('docs/unrelated-audit.md', 'X' * 50000 + '\n')
        self.write('kit/plan-checker/plancheck.py', '# stub\n')
        plan = (
            "# Plan\n\n## 4.12 Gates\n\nGates.\n\n## 10.4 Scenarios\n\nScenarios.\n\n"
            "### 11.2 Shared preamble\n\n```text\n"
            "You are a worker. Read, in\n"
            "this order: AGENTS.md, docs/SESSION_HANDOFF.md, then run `python kit/plan-checker/plancheck.py docs/BUILD_PLAN.md --batch <id>` and read\n"
            "the line ranges it prints, §4.12, §15.5\n"
            "and §10.4.\n```\n\n"
            "### 11.4 Session plan\n\n| Batch | Phases |\n|---|---|\n| S02 | 2 |\n| S99 | 99 |\n\n"
            "#### Phase 2\n\nBuild phase 2.\n\n#### Phase 99\n\nRead first: docs/unrelated-audit.md\n\n"
            "#### Batch S02\n\nDo S02.\n\n#### Batch S99\n\nDo S99.\n\n"
            "## 15.5 PR body\n\nTemplate.\n"
        )
        data = self.check(plan, batch='S02')
        self.assertNotIn(('docs/BUILD_PLAN.md', 'file', ''), self.selects(data))
        self.assertNotIn(('kit/plan-checker/plancheck.py', 'file', ''), self.selects(data))
        audit = next(ref for ref in data['references'] if ref['document'] == 'docs/unrelated-audit.md')
        self.assertEqual({origin['name'] for origin in audit['origins']}, {'section 10.4'})
        # The supplied fixture puts all sessions underneath the requested ## 10.4.
        # Correcting only that heading hierarchy separates the unrelated batch.
        data = self.check(plan.replace('### 11.2 Shared preamble', '## 11 Sessions\n\n### 11.2 Shared preamble'), batch='S02')
        self.assertNotIn(('docs/unrelated-audit.md', 'file', ''), self.selects(data))
        self.assertLess(data['context']['characters'], 1000)

    def test_nonspecific_sections_do_not_pull_whole_plan(self):
        self.write('AGENTS.md', '# Agent contract\n')
        self.write('docs/SESSION_HANDOFF.md', '# Current handoff\n')
        data = self.check(self.fixture('template_multiline_read'), expect=1)
        self.assertNotIn(('docs/BUILD_PLAN.md', 'file', ''), self.selects(data))

    def test_superseded_parent_rejects_child_section_and_id(self):
        self.check(self.fixture('superseded_parent'), expect=1)
        plan = BASE.replace('## 3 Rules', '## 3 Superseded rules').replace('**Read first:** §3.1', '**Read first:** RULE-01')
        self.check(plan, expect=1)

    def test_recursive_sources_remain_source_qualified(self):
        self.write('docs/contract.md', '# Contract\n\n## 1 Owner\nRead first: rules.md §1\n')
        self.write('docs/rules.md', '# Rules\n\n## 1 Current\nDo not bypass the owner.\n')
        plan = BASE.replace('**Read first:** §3.1', '**Read first:** docs/contract.md §1')
        data = self.check(plan)
        self.assertEqual(self.selects(data), [('docs/contract.md', 'section', '1'), ('docs/rules.md', 'section', '1')])

    def test_attachment_receipts_do_not_claim_text_cost(self):
        raw = b'\x89PNG\r\n\x1a\n\xffsynthetic fixture'
        self.write('docs/layout.png', raw)
        plan = BASE.replace('**Read first:** §3.1', '**Read first:** docs/layout.png')
        data = self.check(plan)
        self.assertEqual(data['attachments'][0]['sha256'], hashlib.sha256(raw).hexdigest())
        self.assertEqual(data['attachments'][0]['mediaType'], 'image/png')
        self.assertEqual(data['context']['unmeasuredAttachments'], ['docs/layout.png'])
        self.assertIn('text only', data['context']['estimatedTokens']['method'])
        navigation = subprocess.run([sys.executable, str(PC), 'docs/BUILD_PLAN.md', '--batch', 'S1', '--context'],
                                    cwd=self.root, env=ENV, capture_output=True, text=True)
        self.assertEqual(navigation.returncode, 0, navigation.stdout + navigation.stderr)
        self.assertIn('mandatory attachment', navigation.stdout)
        self.assertNotIn('not resolved', navigation.stdout)
        self.check(plan, extra=('--context-budget', '100000'), expect=1)
        self.check(plan.replace('docs/layout.png', 'docs/layout.png#section:1'), expect=1)

    def test_missing_and_outside_sources_fail(self):
        for source in ('docs/missing.md', '../outside.md', '/tmp/outside.md'):
            with self.subTest(source=source):
                self.check(BASE.replace('**Read first:** §3.1', '**Read first:** ' + source), expect=1)

    def test_budget_fails_without_truncating_required_material(self):
        large = BASE.replace('Required contract text: ALPHA.', 'EXACT REQUIRED TEXT ' * 10000)
        data = self.check(large, extra=('--context-budget', '1000'), expect=1)
        self.assertGreater(data['context']['characters'], 100000)
        self.assertEqual(self.selects(data), [('docs/BUILD_PLAN.md', 'section', '3.1')])

    def test_raw_fingerprint_and_stale_manifest(self):
        plan = BASE.replace('\n', '\r\n').encode('utf-8')
        data = self.check(plan)
        self.assertEqual(data['sources'][0]['sha256'], hashlib.sha256(plan).hexdigest())
        self.write('saved.json', json.dumps(data))
        self.check(plan, extra=('--packet-check', 'saved.json'))
        self.check(plan.replace(b'ALPHA', b'CHANGED'), extra=('--packet-check', 'saved.json'), expect=1)


class DependencyTests(unittest.TestCase):
    def test_declared_batch_names_and_phase_ranges(self):
        for owner, user in (('ENGINE', 'CARDS'), ('E-01', 'C-01'), ('S1', 'S2'), ('OWNER1-A', 'CARDS2-A')):
            text = f'| Batch | Phases | Depends on |\n|---|---|---|\n| {owner} | 2–4 | — |\n| {user} | 5 | {owner} merged |\n'
            _, deps, phases = pc.shared_dependencies(list(pc.shared_tables(text)), explicit=True)
            self.assertEqual(deps[user], {owner})
            self.assertEqual({phases[p] for p in ('2', '3', '4')}, {owner})

    def test_owner_cycle_is_not_a_strict_precedence_proof(self):
        baseline = pc.shared_rules(SHARED, None, None, False, True, True)
        self.assertEqual(baseline, [])
        cycle = SHARED.replace('| S1 | 1 | Model | — |', '| S1 | 1 | Model | S2 |')
        self.assertEqual(pc.shared_rules(cycle, None, None, False, True, True), [])
        _, deps, _ = pc.shared_dependencies(list(pc.shared_tables(cycle)), explicit=True)
        with tempfile.TemporaryDirectory() as temporary:
            problems = pc.shared_public_exports('## Reuse map\n\npin v1.0.0\n', None, Path(temporary) / 'PLAN.md',
                                                [('Resource', 'S1', 'component', 'export')], deps, set())
        self.assertTrue(any('cyclic' in message for message in problems), problems)

    def test_strict_dependencies_ignore_parenthetical_and_direction_prose(self):
        text = ('| Batch | Phases | Depends on |\n|---|---|---|\n'
                '| S15 | 1 | — |\n| S16 | 2 | S15 (writes files S16 touches) |\n'
                '| S24 | 3 | — |\n| S24b | 4 | S24 |\n'
                '| S25a | 5 | S24 (runs beside S24b; S24b lands first and S25a merges main) |\n'
                '| S57 | 6 | The director file; before S36 (never at the same time) |\n'
                '| S36 | 7 | S16, S25a and S57 |\n')
        _, strict, _ = pc.shared_dependencies(list(pc.shared_tables(text)), explicit=True)
        self.assertEqual(strict['S16'], {'S15'})
        self.assertEqual(strict['S25a'], {'S24'})
        self.assertEqual(strict['S57'], set())
        self.assertEqual(strict['S36'], {'S16', 'S25a', 'S57'})
        _, legacy, _ = pc.shared_dependencies(list(pc.shared_tables(text)))
        self.assertEqual(legacy['S16'], {'S15', 'S16'})


if __name__ == '__main__':
    unittest.main(verbosity=2)
