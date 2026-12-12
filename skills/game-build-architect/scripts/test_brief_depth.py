#!/usr/bin/env python3
"""Local regressions; no git remote, installed hook, workflow or game runtime is invoked."""
import contextlib, hashlib, io, json, os, runpy, subprocess, sys, tempfile, unittest
from pathlib import Path
from unittest.mock import patch

HERE = Path(__file__).resolve().parent
SCRIPTS = Path(os.environ.get('ARCHITECT_CANDIDATE_SCRIPTS', str(HERE))).resolve()
BRIEF = 'Batch T1.\nMust use: none | search: records; data | nearest: none | why: only existing game data is being edited\nadvisor: required\nKeep NOTES.md current.\n'
PLAN = '# Plan\n\n| Batch | Touches | Confidence | Gate | Model |\n| T1 | `src/action.ts` | 90% | full | Opus |\n\n## Batch T1\nRead first: docs/contract.md\nMust use: none\n'


class BriefCheck(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.calls = []
        self.plan_error = self.hook_error = False
        self.bad_hash = self.incomplete = False
        self.no_row = self.visual = False
        self.hook_output = ''
        self.malformed = False
        self.real_plan = False
        self.real_hook = False
        self.touch_text = '`src/action.ts`'
        self.write('docs/BUILD_PLAN.md', PLAN)
        self.write('docs/contract.md', 'The authoritative public contract.\n')
        self.write('src/action.ts', 'export const action = 1;\n')
        self.write('brief.md', BRIEF)
        self.write('worker.md', 'Read the plan contracts. Follow the assigned branch and acceptance.\n')
        self.write('CLAUDE.md', 'Use repository rules.\n')
        self.write('docs/SESSION_HANDOFF.md', 'Current state.\n')
        self.write('scripts/plancheck.py', '# supported --packet-manifest --packet-check\n')
        self.write('stub-hook/batch-orders.mjs', '// never executed\n')

    def tearDown(self):
        self.tmp.cleanup()

    def write(self, name, text):
        p = self.root / name
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding='utf-8')
        return p

    def manifest(self):
        sources = ['docs/BUILD_PLAN.md', 'docs/contract.md']
        if self.visual:
            self.write('docs/mock.png', 'mock image bytes')
            sources.append('docs/mock.png')
        m = {'schemaVersion': 1, 'batch': 'T1', 'plan': 'docs/BUILD_PLAN.md', 'complete': not self.incomplete,
             'diagnostics': [{'message': 'missing required input'}] if self.incomplete else [], 'notes': [],
             'sources': [{'document': f, 'sha256': hashlib.sha256((self.root / f).read_bytes()).hexdigest()} for f in sources],
             'material': [{'document': f, 'startLine': 1, 'endLine': len((self.root / f).read_text().split('\n'))} for f in sources if not f.endswith('.png')],
             'orders': [{'document': 'docs/BUILD_PLAN.md', 'scope': 'batch', 'name': 'T1', 'startLine': 6, 'endLine': 8}],
             'context': {'unmeasuredAttachments': ['docs/mock.png'] if self.visual else []},
             'attachments': [{'document': 'docs/mock.png'}] if self.visual else []}
        if not self.no_row:
            m['batchRow'] = {'document': 'docs/BUILD_PLAN.md', 'line': 4, 'cells': {'Batch': 'T1', 'Touches': self.touch_text, 'Confidence': '90%', 'Gate': 'full', 'Model': 'Opus'}}
        if self.bad_hash: m['sources'][0]['sha256'] = '0' * 64
        return m

    def run_brief(self, *args, batch='T1', packet=True):
        original_cwd = Path.cwd()
        original_expanduser = Path.expanduser
        real_run = subprocess.run
        def expanduser(path):
            return self.root / 'stub-hook/batch-orders.mjs' if path.as_posix() == '~/.claude/hooks/batch-orders.mjs' else original_expanduser(path)
        env_patch = {'BATCH_ORDERS_MJS': str(self.root / 'stub-hook/batch-orders.mjs')}
        def run(argv, **kw):
            self.calls.append(tuple(argv))
            if argv[0] == 'git':
                return subprocess.CompletedProcess(argv, 0 if argv[1] == 'branch' else 1, 'main\n' if argv[1] == 'branch' else '', '')
            if argv[0] == 'node':
                if self.real_hook:
                    return real_run(argv, **kw)
                if '--input-type=module' in argv:
                    return subprocess.CompletedProcess(argv, 2 if self.hook_error else 0, '{"legacy":true}', 'hook failed' if self.hook_error else '')
                return subprocess.CompletedProcess(argv, 2 if self.hook_error else 0, self.hook_output, 'hook failed' if self.hook_error else '')
            if argv[0] == sys.executable:
                if self.real_plan:
                    return real_run(argv, **kw, env={**os.environ, 'PYTHONDONTWRITEBYTECODE': '1'})
                if self.plan_error: return subprocess.CompletedProcess(argv, 2, '', 'extractor failed')
                if '--packet-manifest' not in argv:
                    return subprocess.CompletedProcess(argv, 0, 'Legacy full batch order\n', '')
                m = self.manifest()
                if '--packet-check' in argv:
                    old = Path(argv[argv.index('--packet-check') + 1])
                    if json.loads(old.read_text()) != m:
                        return subprocess.CompletedProcess(argv, 1, '', 'stale packet')
                return subprocess.CompletedProcess(argv, 0, 'not-json' if self.malformed else json.dumps(m), '')
            raise AssertionError('unexpected command: ' + repr(argv))
        out = io.StringIO()
        try:
            os.chdir(self.root)
            # Existing strict-manifest cases explicitly select the optional packet mode.
            with patch.dict(os.environ, env_patch), patch.object(sys, 'argv', [str(SCRIPTS / 'brief-check.py'), batch, 'brief.md', *(['--packet'] if packet else []), *args]), patch('subprocess.run', run), patch.object(Path, 'expanduser', expanduser), contextlib.redirect_stdout(out):
                try: runpy.run_path(str(SCRIPTS / 'brief-check.py'), run_name='__main__')
                except SystemExit as e: code = e.code
            return code, out.getvalue()
        finally:
            os.chdir(original_cwd)

    def test_nested_or_informational_fences_cannot_supply_dispatch_order(self):
        self.hook_output = 'Must use: harness:cardCase\n'
        self.write('docs/BUILD_PLAN.md', PLAN.replace('Must use: none', 'Must use: harness:cardCase'))
        for opener, inner in (('````markdown', '```text'), ('```markdown', '```text'), ('~~~~markdown', '~~~text')):
            with self.subTest(opener=opener, inner=inner):
                hidden = opener + '\n' + inner + '\n' + self.hook_output + '\nadvisor: required\nKeep NOTES.md current.\n'
                self.write('brief.md', hidden)
                code, output = self.run_brief()
                self.assertEqual(code, 1, output)
        for closer in ('````', '`````   '):
            self.write('brief.md', '````markdown\n```text\nExample\n' + closer + '\n' + BRIEF.replace(BRIEF.splitlines()[1], self.hook_output.strip()))
            code, output = self.run_brief()
            self.assertEqual(code, 0, output)

    def test_complete_manifest_with_actual_agent_passes(self):
        code, output = self.run_brief('--window', '64000', '--agent', 'worker.md')
        self.assertEqual(code, 0, output)
        self.assertIn('estimate, not measured usage', output)

    def test_required_extractors_fail_closed(self):
        self.plan_error = True
        for modern in (True, False):
            if not modern: self.write('scripts/plancheck.py', '# legacy\n')
            code, output = self.run_brief(packet=modern)
            self.assertEqual(code, 1, output)
            self.assertIn('exited 2', output)

    def test_required_orders_failure_blocks(self):
        self.hook_error = True
        code, output = self.run_brief()
        self.assertEqual(code, 1, output)
        self.assertIn('hook failed', output)

    def test_order_only_in_prose_is_not_an_order(self):
        self.hook_output = 'Must use: harness:cardCase\n'
        self.write('brief.md', BRIEF + 'The text mentions harness:cardCase.\n')
        code, output = self.run_brief()
        self.assertEqual(code, 1, output)
        self.assertIn('verbatim', output)
        self.write('brief.md', BRIEF.replace(BRIEF.splitlines()[1], self.hook_output.strip()))
        code, output = self.run_brief()
        self.assertEqual(code, 0, output)

    def test_empty_successful_helper_cannot_clear_non_none_plan_orders(self):
        self.write('docs/BUILD_PLAN.md', PLAN.replace('Must use: none', 'Must use: harness:cardCase'))
        for empty in ('', '  \n\t ', 'Must use:', 'Must use: none'):
            with self.subTest(output=repr(empty)):
                self.hook_output = empty
                code, output = self.run_brief('--window', '64000', '--agent', 'worker.md')
                self.assertEqual(code, 1, output)
                self.assertIn('no approved order', output)
        self.hook_output = 'Must use: harness:cardCase\n'
        self.write('brief.md', BRIEF.replace(BRIEF.splitlines()[1], self.hook_output.strip()))
        code, output = self.run_brief()
        self.assertEqual(code, 0, output)
        self.hook_output = 'Must use: other:part\n'
        code, output = self.run_brief()
        self.assertEqual(code, 1, output)

    def test_empty_helper_is_allowed_for_explicit_none_or_no_orders(self):
        code, output = self.run_brief()
        self.assertEqual(code, 0, output)
        self.write('docs/BUILD_PLAN.md', PLAN.replace('Must use: none\n', ''))
        self.calls = []
        code, output = self.run_brief()
        self.assertEqual(code, 0, output)

    def test_none_batch_needs_no_order_hook_but_real_exports_do(self):
        (self.root / 'stub-hook/batch-orders.mjs').unlink()
        for packet in (False, True):
            code, output = self.run_brief(packet=packet)
            self.assertEqual(code, 0, output)
        self.write('docs/BUILD_PLAN.md', PLAN.replace('Must use: none', 'Must use: harness:cardCase'))
        for packet in (False, True):
            code, output = self.run_brief(packet=packet)
            self.assertEqual(code, 1, output)
            self.assertIn('batch-orders.mjs is missing', output)

    def test_legacy_window_does_not_gain_implicit_required_files(self):
        self.write('src/action.ts', 'x' * 70000)
        self.write('AGENTS.md', 'a' * 12000)
        code, output = self.run_brief('--window', '64000', packet=False)
        self.assertEqual(code, 0, output)
        code, output = self.run_brief('--window', '64000', '--read', 'AGENTS.md', packet=False)
        self.assertEqual(code, 1, output)
        self.assertIn('over a third', output)

    def test_comment_or_fenced_example_cannot_supply_dispatch_order(self):
        self.write('docs/BUILD_PLAN.md', PLAN.replace('Must use: none', 'Must use: harness:cardCase'))
        self.hook_output = 'Must use: harness:cardCase\n'
        for hidden in ('<!-- retired\nMust use: harness:cardCase\n-->\n', '```text\nMust use: harness:cardCase\n```\n'):
            with self.subTest(hidden=hidden):
                self.write('brief.md', 'Batch T1.\n' + hidden + 'advisor: required\nKeep NOTES.md current.\n')
                code, output = self.run_brief()
                self.assertEqual(code, 1, output)
                self.assertIn('exactly one Must use', output)

    def test_referenced_reading_controls_window(self):
        self.write('docs/contract.md', 'required contract ' * 4000)
        code, output = self.run_brief('--window', '3000', '--agent', 'worker.md')
        self.assertEqual(code, 1, output)
        self.assertIn('over a third', output)

    def test_extra_read_and_actual_agent_are_counted(self):
        for name, flag in (('extra.md', '--read'), ('worker.md', '--agent')):
            with self.subTest(name=name):
                self.write(name, 'mandatory instruction ' * 1000)
                args = ['--window', '3000', '--agent', 'worker.md']
                if flag == '--read': args += [flag, name]
                code, output = self.run_brief(*args)
                self.assertEqual(code, 1, output)
                self.assertIn('over a third', output)

    def test_window_requires_actual_agent(self):
        code, output = self.run_brief('--window', '64000')
        self.assertEqual(code, 1, output)
        self.assertIn('needs --agent', output)

    def test_touched_directory_is_not_mandatory_reading(self):
        self.write('src/big/implementation.ts', 'required code ' * 2000)
        code, output = self.run_brief('--touches', 'src/big/', '--window', '3000', '--agent', 'worker.md')
        self.assertEqual(code, 0, output)
        self.assertIn('write scope', output)
        code, output = self.run_brief('--touches', 'src/big/', '--read', 'src/big/implementation.ts', '--window', '3000', '--agent', 'worker.md')
        self.assertEqual(code, 1, output)

    def test_touches_prose_does_not_create_a_required_read(self):
        self.touch_text = 'src/action.ts'
        self.write('src/action.ts', 'implementation ' * 2000)
        code, output = self.run_brief('--window', '3000', '--agent', 'worker.md')
        self.assertEqual(code, 0, output)
        for scope in ('all gameplay internals', '`src/action.ts` (scripts only)', 'repo root', 'kit/ (ordered parts and generated kit support files)'):
            with self.subTest(scope=scope):
                self.touch_text = scope
                code, output = self.run_brief('--window', '64000', '--agent', 'worker.md')
                self.assertEqual(code, 0, output)
                self.assertIn('write scope', output)

    def test_invalid_manifest_and_stale_source_block(self):
        for attr in ('incomplete', 'malformed', 'bad_hash'):
            with self.subTest(attr=attr):
                setattr(self, attr, True)
                code, output = self.run_brief()
                self.assertEqual(code, 1, output)
                setattr(self, attr, False)

    def test_saved_manifest_uses_current_packet_check(self):
        self.write('packet.json', json.dumps(self.manifest()))
        code, output = self.run_brief('--packet-manifest', 'packet.json')
        self.assertEqual(code, 0, output)
        self.assertTrue(any('--packet-check' in c for c in self.calls))
        self.write('packet.json', '{}')
        code, output = self.run_brief('--packet-manifest', 'packet.json')
        self.assertEqual(code, 1, output)
        self.assertIn('stale packet', output)

    def test_legacy_and_manual_estimates_remain_compatible_and_limited(self):
        self.write('scripts/plancheck.py', '# legacy\n')
        code, output = self.run_brief(packet=False)
        self.assertEqual(code, 0, output)
        self.assertIn('not fully measured', output)
        code, output = self.run_brief('--window', '64000', packet=False)
        self.assertEqual(code, 0, output)
        code, output = self.run_brief('--touches', 'src/action.ts', batch='FIX1', packet=False)
        self.assertEqual(code, 0, output)
        self.assertIn('manual/legacy', output)
        code, output = self.run_brief('--touches', 'src/action.ts', '--window', '64000', batch='FIX1', packet=False)
        self.assertEqual(code, 0, output)

    def test_old_complete_manifest_can_use_existing_table_row(self):
        self.no_row = True
        code, output = self.run_brief()
        self.assertEqual(code, 0, output)
        self.assertIn('no resolved live batch row', output)
        code, output = self.run_brief('--window', '64000', '--agent', 'worker.md')
        self.assertEqual(code, 0, output)

    def test_packet_support_does_not_opt_legacy_caller_in(self):
        self.incomplete = True
        code, output = self.run_brief('--window', '64000', packet=False)
        self.assertEqual(code, 0, output)
        self.assertFalse(any('--packet-manifest' in c for c in self.calls))
        self.assertIn('not fully measured', output)
        code, output = self.run_brief('--packet', packet=False)
        self.assertEqual(code, 1, output)
        self.assertIn('incomplete', output)

    def test_binary_write_scope_does_not_get_decoded(self):
        path = self.root / 'public/fonts/title.woff2'
        path.parent.mkdir(parents=True)
        path.write_bytes(b'wOF2\x00\xff\xfe\xb3\x80')
        for scope in ('`public/fonts/`', '`public/fonts/title.woff2`'):
            for packet in (False, True):
                with self.subTest(scope=scope, packet=packet):
                    code, output = self.run_brief('--touches', scope, '--window', '64000', '--agent', 'worker.md', packet=packet)
                    self.assertEqual(code, 0, output)
        code, output = self.run_brief('--read', str(path))
        self.assertEqual(code, 0, output)
        self.assertIn('unmeasured required attachments', output)
        code, output = self.run_brief('--read', str(path), '--window', '64000', '--agent', 'worker.md')
        self.assertEqual(code, 1, output)

    def test_backticked_game_kit_scope_is_exempt(self):
        self.write('brief.md', 'This is a kit batch.\nadvisor: required\nKeep NOTES.md current.\n')
        code, output = self.run_brief('--touches', '`game-kit: components/turn-flow`')
        self.assertEqual(code, 0, output)
        self.assertFalse(any(c[0] == 'node' for c in self.calls))

    def test_phase_orders_are_not_batch_orders(self):
        self.write('docs/BUILD_PLAN.md', PLAN.replace('Must use: none\n', '') + '\n## Phase 1\nMust use: harness:cardCase\n')
        code, output = self.run_brief()
        self.assertEqual(code, 0, output)

    def test_wildcard_order_from_legacy_hook_is_valid(self):
        self.write('docs/BUILD_PLAN.md', PLAN.replace('Must use: none', 'Must use: tutorial:*'))
        self.hook_output = 'Must use: tutorial:*\n'
        self.write('brief.md', BRIEF.replace(BRIEF.splitlines()[1], self.hook_output.strip()))
        code, output = self.run_brief()
        self.assertEqual(code, 0, output)

    def test_exported_hook_parser_runs_without_triggering_its_cli_main(self):
        # Same exported-entry/main-guard protocol as the supplied actual batch-orders hook.
        self.write('stub-hook/batch-orders.mjs', "import path from 'node:path';\nimport {pathToFileURL} from 'node:url';\nexport function checkoutOrders(repo, batch) { if (batch !== 'T1') throw new Error('wrong batch'); return ['tutorial:*']; }\nif (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) { console.error('CLI unexpectedly executed'); process.exitCode = 2; }\n")
        self.real_hook = True
        self.write('docs/BUILD_PLAN.md', PLAN.replace('Must use: none', 'Must use: tutorial:*'))
        self.write('brief.md', BRIEF.replace(BRIEF.splitlines()[1], 'Must use: tutorial:*'))
        code, output = self.run_brief()
        self.assertEqual(code, 0, output)
        self.write('brief.md', BRIEF)
        code, output = self.run_brief()
        self.assertEqual(code, 1, output)
        self.assertIn('verbatim', output)

    def test_visual_attachment_remains_required_and_unmeasured(self):
        self.visual = True
        code, output = self.run_brief()
        self.assertEqual(code, 0, output)
        self.assertIn('unmeasured required attachments: docs/mock.png', output)
        code, output = self.run_brief('--window', '64000', '--agent', 'worker.md')
        self.assertEqual(code, 1, output)

    def test_real_candidate_manifest_and_stale_packet_integration(self):
        planner = Path(os.environ.get('PLANNER_TEST_SCRIPTS', str(SCRIPTS.parents[1] / 'board-game-build-plan/scripts')))
        for name in ('plancheck.py', 'worker_context.py'):
            self.write('scripts/' + name, (planner / name).read_text(encoding='utf-8'))
        self.write('docs/BUILD_PLAN.md', '# Synthetic plan\n\n## 3 Rules\n\n### 3.1 Current contract\n\nRequired contract: ALPHA.\n\n## 11 Implementation phases\n\n### 11.2 Shared preamble\n\nKeep the branch isolated.\n\n### 11.3 Work\n\n#### Phase 1 — Current implementation\n\n**Read first:** §3.1\n\n**Deliverables**\n- Build `src/action.ts`.\n\n### 11.4 Session plan\n\n| Batch | Phases | Model | Confidence | Touches | Gate | Depends on |\n|---|---|---|---|---|---|---|\n| T1 | 1 | Model | 90% | `src/action.ts` | full | — |\n\n#### Batch T1 — Current work\n\n**Phases, in order:** 1.\nMust use: none\n')
        self.real_plan = True
        code, output = self.run_brief('--window', '64000', '--agent', 'worker.md')
        self.assertEqual(code, 0, output)
        receipt = subprocess.run([sys.executable, 'scripts/plancheck.py', 'docs/BUILD_PLAN.md', '--batch', 'T1', '--packet-manifest'], cwd=self.root, capture_output=True, text=True, env={**os.environ, 'PYTHONDONTWRITEBYTECODE': '1'})
        self.assertEqual(receipt.returncode, 0, receipt.stdout + receipt.stderr)
        self.write('packet.json', receipt.stdout)
        code, output = self.run_brief('--packet-manifest', 'packet.json')
        self.assertEqual(code, 0, output)
        self.write('docs/BUILD_PLAN.md', (self.root / 'docs/BUILD_PLAN.md').read_text().replace('ALPHA', 'CHANGED'))
        code, output = self.run_brief('--packet-manifest', 'packet.json')
        self.assertEqual(code, 1, output)
        self.assertIn('stale', output)

    def test_packet_mode_counts_explicit_existing_touched_text_files_without_binary_or_escape(self):
        self.touch_text = '`src/action.ts`'
        self.write('src/action.ts', 'x' * 20000)
        code, output = self.run_brief('--window', '3000', '--agent', 'worker.md')
        self.assertEqual(code, 1, output)
        self.assertIn('over a third', output)
        # Same file supplied via --read must not double-count over a comfortable window.
        self.write('src/action.ts', 'x' * 4000)
        code_once, out_once = self.run_brief('--window', '6000', '--agent', 'worker.md')
        code_read, out_read = self.run_brief('--window', '6000', '--agent', 'worker.md', '--read', 'src/action.ts')
        self.assertEqual(code_once, 0, out_once)
        self.assertEqual(code_read, 0, out_read)
        # Large binary asset in Touches write scope must not inflate text tokens in either mode.
        font = self.root / 'public/fonts/large.woff2'
        font.parent.mkdir(parents=True, exist_ok=True)
        font.write_bytes(b'wOF2\x00' + b'\xff' * 100000)
        for packet in (False, True):
            with self.subTest(packet=packet):
                code, output = self.run_brief('--touches', '`public/fonts/large.woff2`', '--window', '3000', '--agent', 'worker.md', packet=packet)
                self.assertEqual(code, 0, output)
        # Out-of-repo path traversal in Touches is ignored.
        outside = self.root.parent / f'outside-{self.root.name}.ts'
        try:
            outside.write_text('y' * 50000, encoding='utf-8')
            code, output = self.run_brief('--touches', f'`../{outside.name}`', '--window', '3000', '--agent', 'worker.md')
            self.assertEqual(code, 0, output)
        finally:
            outside.unlink(missing_ok=True)

    def test_packet_mode_does_not_prefix_glob_missing_exact_touches_path(self):
        self.write('src/new.tsx', 'export const big = 1;\n' * 10000)
        # Missing exact src/new.ts must not match unrelated src/new.tsx in packet mode.
        self.touch_text = '`src/new.ts`'
        code, output = self.run_brief('--window', '50000', '--agent', 'worker.md')
        self.assertEqual(code, 0, output)
        # Explicit src/new.ts* glob does match src/new.tsx and trips the window.
        self.touch_text = '`src/new.ts*`'
        code, output = self.run_brief('--window', '50000', '--agent', 'worker.md')
        self.assertEqual(code, 1, output)
        self.assertIn('over a third', output)
        # Small existing src/new.ts alongside large src/new.tsx counts only src/new.ts.
        self.write('src/new.ts', 'export const small = 1;\n')
        self.touch_text = '`src/new.ts`'
        code, output = self.run_brief('--window', '50000', '--agent', 'worker.md')
        self.assertEqual(code, 0, output)
        # Legacy non-packet mode preserves its historical prefix fallback for absent exact paths.
        (self.root / 'src/new.ts').unlink()
        self.write('docs/BUILD_PLAN.md', PLAN.replace('`src/action.ts`', '`src/new.ts`'))
        code, output = self.run_brief('--window', '50000', packet=False)
        self.assertEqual(code, 1, output)
        self.assertIn('over a third', output)

    def test_exported_hook_bridge_failure_invalid_json_and_empty_orders_fail_closed(self):
        self.real_hook = True
        self.write('stub-hook/batch-orders.mjs', "export function checkoutOrders() { throw new Error('boom from hook'); }\n")
        self.write('brief.md', 'Batch T1.\nMust use: none\n')
        code, output = self.run_brief()
        self.assertEqual(code, 1, output)
        self.assertIn('boom from hook', output)
        self.assertNotIn('Expecting value', output)
        self.assertIn('brief has no advisor line', output)
        # Invalid JSON from bridge fails closed without aborting later checks.
        self.write('stub-hook/batch-orders.mjs', "export function checkoutOrders() { console.log('not-json'); return []; }\n")
        code, output = self.run_brief()
        self.assertEqual(code, 1, output)
        self.assertIn('invalid JSON', output)
        self.assertIn('brief has no advisor line', output)
        # Exported hook returning empty orders for a non-none plan requirement fails closed.
        self.write('docs/BUILD_PLAN.md', PLAN.replace('Must use: none', 'Must use: harness:cardCase'))
        self.write('brief.md', BRIEF)
        self.write('stub-hook/batch-orders.mjs', "export function checkoutOrders() { return []; }\n")
        code, output = self.run_brief()
        self.assertEqual(code, 1, output)
        self.assertIn('no approved order', output)


FULL = "it('set-a#1', () => {\n  cardCase({ clause: 'set-a#1', printed: 'Gain one.' }, () => {\n    expect(result).toBe(1)\n  })\n})\n"
POOR = "it('set-a#1 poor', () => {\n  expectNotOffered(state)\n})\n"


class DepthAudit(unittest.TestCase):
    def audit(self, tests, poor=True, inventory=None):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / 'docs/testing').mkdir(parents=True)
            (root / 'tests').mkdir()
            (root / 'docs/testing/inventory.md').write_text(inventory if inventory is not None else '## clause\n| `set-a#1` |\n## poor\n' + ('| `set-a#1` |\n' if poor else ''), encoding='utf-8')
            (root / 'tests/cards.test.ts').write_text(tests, encoding='utf-8')
            r = subprocess.run(['node', str(SCRIPTS / 'depth-audit.mjs'), '--out', str(root / 'report.md')], cwd=root, capture_output=True, text=True)
            return r.returncode, r.stdout + r.stderr

    def test_ordinary_full_and_poor_pass(self):
        code, output = self.audit(FULL + POOR)
        self.assertEqual(code, 0, output)

    def test_expected_failure_is_not_positive_or_negative_coverage(self):
        for tests in (FULL.replace('it(', 'it.fails(', 1) + POOR, FULL + POOR.replace('it(', 'it.fails(', 1)):
            code, output = self.audit(tests)
            self.assertEqual(code, 1, output)

    def test_known_skips_and_conditional_declarations_are_not_coverage(self):
        cases = [FULL.replace('it(', 'it.skip(', 1), FULL.replace('it(', 'it.skipIf(flag)(', 1), FULL.replace("'set-a#1', ()", "'set-a#1', { skip: true }, ()"), FULL.replace("'set-a#1', ()", "'set-a#1', {\n fails: true\n}, ()"), "describe.skip('hidden', () => {\n" + FULL + '})\n']
        for tests in cases:
            with self.subTest(tests=tests):
                code, output = self.audit(tests + POOR)
                self.assertEqual(code, 1, output)

    def test_closed_skipped_suite_does_not_hide_following_live_test(self):
        tests = "describe.skip('hidden', () => {\n  it('another', () => {})\n})\n" + FULL + POOR
        code, output = self.audit(tests)
        self.assertEqual(code, 0, output)

    def test_false_skip_option_remains_live(self):
        code, output = self.audit(FULL.replace("'set-a#1', ()", "'set-a#1', { skip: false }, ()") + POOR)
        self.assertEqual(code, 0, output)

    def test_quoted_option_keys_match_unquoted_keys_with_false_controls(self):
        for quote in ("'", '"'):
            for key in ('skip', 'todo', 'fails'):
                for value in ('true', 'false'):
                    with self.subTest(quote=quote, key=key, value=value):
                        options = '{ ' + quote + key + quote + ': ' + value + ' } '
                        code, output = self.audit(FULL.replace("'set-a#1', ()", "'set-a#1', " + options + ', ()') + POOR)
                        self.assertEqual(code, 1 if value == 'true' else 0, output)

    def test_suite_quoted_skip_key_is_applied_and_false_remains_live(self):
        for value in ('true', 'false'):
            code, output = self.audit("describe('suite', { 'skip': " + value + " }, () => {\n" + FULL + '})\n' + POOR)
            self.assertEqual(code, 1 if value == 'true' else 0, output)

    def test_option_strings_comments_and_nested_properties_are_not_flags(self):
        options = '''{ note: "'skip': true", nested: { skip: true }, /* 'fails': true */ 'skip' /* name */ : false } '''
        code, output = self.audit(FULL.replace("'set-a#1', ()", "'set-a#1', " + options + ', ()') + POOR)
        self.assertEqual(code, 0, output)

    def test_clause_id_must_be_in_literal_title_not_comment_or_body(self):
        cases = ["it('unrelated', () => { // set-a#1\n  cardCase({ clause: 'other#1' }, () => expect(result).toBe(1))\n})\n", "it('unrelated', () => { cardCase({ clause: 'set-a#1' }, () => expect(result).toBe(1)) })\n"]
        for source in cases:
            with self.subTest(source=source):
                code, output = self.audit(source + POOR)
                self.assertEqual(code, 1, output)
                self.assertIn('no full-resolve test: 1', output)

    def test_clause_id_prefixes_and_continuations_do_not_count(self):
        for title in ('set-a#1/x', 'set-a#1.1', 'set-a#1#2', 'set-a#10', 'set-a#1_more', 'prefix-set-a#1', 'prefix/set-a#1', 'longerset-a#1'):
            with self.subTest(title=title):
                code, output = self.audit(FULL.replace("it('set-a#1'", "it('" + title + "'") + POOR)
                self.assertEqual(code, 1, output)
                self.assertIn('no full-resolve test: 1', output)

    def test_exact_title_ids_and_sentence_punctuation_remain_valid(self):
        for title in ('set-a#1', 'set-a#1.', '(set-a#1)', 'Clause set-a#1: result', 'set-a#1, complete'):
            with self.subTest(title=title):
                code, output = self.audit(FULL.replace("it('set-a#1'", "it('" + title + "'") + POOR)
                self.assertEqual(code, 0, output)

    def test_inventory_can_define_longer_ids_exactly(self):
        for clause in ('set-a#1/x', 'set-a#1.1', 'set-a#1#2'):
            with self.subTest(clause=clause):
                inventory = '## clause\n| `' + clause + '` |\n## poor\n| `' + clause + '` |\n'
                code, output = self.audit((FULL + POOR).replace('set-a#1', clause), inventory=inventory)
                self.assertEqual(code, 0, output)

    def test_supported_literal_titles_and_each_stay_live(self):
        cases = [FULL.replace("it('set-a#1'", 'it("set-a#1"'), FULL.replace("it('set-a#1'", 'it(`set-a#1`'), FULL.replace('it(', 'it.each([1, 2])(', 1), FULL.replace("it('set-a#1'", "it('set-a#1 \\'quoted\\''")]
        for source in cases:
            with self.subTest(source=source):
                code, output = self.audit(source + POOR)
                self.assertEqual(code, 0, output)

    def test_dynamic_and_interpolated_titles_are_unproven(self):
        for title in ('`set-a#1 ${label}`', "'set-a#1' + suffix", "title || 'set-a#1'"):
            with self.subTest(title=title):
                code, output = self.audit(FULL.replace("'set-a#1', ()", title + ', ()') + POOR)
                self.assertEqual(code, 1, output)
                self.assertIn('dynamic or unsupported titles (not coverage): 1', output)

    def test_helpers_in_comments_strings_or_later_test_do_not_count(self):
        missing = "it('set-a#1', () => {\n  expect(result).toBe(1)\n})\n"
        cases = [missing + '/*\n' + FULL.replace('set-a#1', 'other#1') + '*/\n' + POOR,
                 missing.replace('  expect', '  // cardCase({clause: "set-a#1"}, () => {})\n  expect') + POOR,
                 missing.replace('  expect', '  const example = "cardCase("\n  expect') + POOR,
                 FULL + "it('set-a#1 poor', () => {\n  // expectNotOffered(state)\n  expect(result).toBe(1)\n})\n",
                 missing + FULL.replace('set-a#1', 'other#1') + POOR]
        for source in cases:
            with self.subTest(source=source):
                code, output = self.audit(source)
                self.assertEqual(code, 1, output)

    def test_real_helpers_with_whitespace_remain_evidence(self):
        code, output = self.audit((FULL + POOR).replace('cardCase(', 'cardCase (').replace('expectNotOffered(', 'expectNotOffered ('))
        self.assertEqual(code, 0, output)

    def test_literal_enabled_conditionals_remain_live(self):
        for modifier in ('skipIf(false)', 'runIf(true)'):
            with self.subTest(modifier=modifier):
                code, output = self.audit(FULL.replace('it(', f'it.{modifier}(', 1) + POOR)
                self.assertEqual(code, 0, output)

    def test_commented_test_does_not_satisfy_coverage(self):
        code, output = self.audit('/*\n' + FULL + '*/\n' + POOR)
        self.assertEqual(code, 1, output)

    def test_explicit_zero_poor_inventory_needs_source_review_evidence(self):
        code, output = self.audit(FULL, poor=False)
        self.assertEqual(code, 1, output)
        self.assertIn('--allow-empty-poor', output)
        self.assertNotIn('not wired', output)

    def test_missing_poor_section_is_not_the_same_as_explicit_zero(self):
        code, output = self.audit(FULL, inventory='## clause\n| `set-a#1` |\n')
        self.assertEqual(code, 1, output)
        self.assertIn('regenerate', output)

    def test_poor_ids_must_belong_to_declared_clauses(self):
        code, output = self.audit(FULL, inventory='## clause\n| `set-a#1` |\n## poor\n| `other#1` |\n')
        self.assertEqual(code, 2, output)


if __name__ == '__main__':
    unittest.main(verbosity=2)
