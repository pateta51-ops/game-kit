"""Regression controls from the supplied upstream cardCase API and failure report."""
from pathlib import Path
import json
import subprocess
import tempfile
import unittest

AUDIT = Path(__file__).with_name('depth-audit.mjs')
# Exact upstream source supplied with the failure report; external dependencies are stubbed below.
CARD_CASE = '''// K487: a card test that carries its clause id, the clause's printed text word for word and the ruling id it follows.
// `runInventory` reads these calls from the test files' text (`cardCasesIn`), so keep the three as string literals.
import { it } from 'vitest';
import type { CardCaseInfo } from './inventory.ts';

export { cardCasesIn, type CardCaseInfo } from './inventory.ts';

export const cardCaseLog: CardCaseInfo[] = [];

export function cardCase(c: CardCaseInfo, fn: (c: CardCaseInfo) => unknown): void {
  cardCaseLog.push(c);
  it(c.title === undefined ? c.clause : `${c.clause} ${c.title}`, () => fn(c));
}
'''
FULL = "cardCase({clause: 'sample#1', printed: 'Gain one.', ar: 'AR-1'}, () => { expect(value).toBe(1) });\n"
POOR = "cardCase({clause: 'sample#1', printed: 'Gain one.', ar: 'AR-1', title: 'poor'}, () => { expectNotOffered(turn, 'sample#1') });\n"

class DepthContracts(unittest.TestCase):
    def audit(self, source, poor=True, evidence=None, extra=(), inventory=None):
        with tempfile.TemporaryDirectory() as td:
            root=Path(td)
            (root/'tests').mkdir()
            (root/'tests/cards.test.ts').write_text(source,encoding='utf-8')
            (root/'inventory.md').write_text(inventory if inventory is not None else
                '## clause\n| `sample#1` |\n## poor\n'+('| `sample#1` |\n' if poor else ''),encoding='utf-8')
            if evidence is not None:
                (root/'review.md').write_text(evidence,encoding='utf-8')
            return subprocess.run(['node',str(AUDIT),'--report','inventory.md','--out','audit.md',*extra],cwd=root,capture_output=True,text=True,timeout=15)

    def test_real_top_level_wrapper_full_and_poor_pass(self):
        result=self.audit(FULL+POOR)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)
        self.assertIn('no full-resolve test: 0',result.stdout)
        self.assertIn('card test without a printed quote (no cardCase): 0',result.stdout)

    def test_wrapper_title_uses_clause_prefix_like_real_api(self):
        result=self.audit(FULL.replace("ar: 'AR-1'", "ar: 'AR-1', title: 'gains one'")+POOR)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)

    def test_multiline_quoted_metadata_and_spacing(self):
        source=FULL.replace('cardCase(', 'cardCase (').replace("clause:", "\n'clause':").replace('printed:', '\n"printed":')+POOR
        result=self.audit(source)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)

    def test_disabled_suite_cannot_supply_wrapper_coverage(self):
        for options in ("describe.skip('suite',", "describe('suite', {'skip': true},", "describe('suite', {'fails': true},"):
            with self.subTest(options=options):
                result=self.audit(options+' () => {\n'+FULL+'});\n'+POOR)
                self.assertEqual(result.returncode,1,result.stdout)
                self.assertIn('no full-resolve test: 1',result.stdout)

    def test_wrapper_nested_in_failed_test_cannot_supply_coverage(self):
        result=self.audit("it.fails('unrelated', () => {\n"+FULL+'});\n'+POOR)
        self.assertEqual(result.returncode,1,result.stdout)
        self.assertIn('no full-resolve test: 1',result.stdout)

    def test_comments_dynamic_metadata_and_spread_remain_unproven(self):
        variants=['/*'+FULL+'*/\n', FULL.replace("'sample#1'",'chosenClause',1),
                  FULL.replace("ar: 'AR-1'", "ar: 'AR-1', title: dynamicTitle"),
                  FULL.replace('{clause:', '{...other, clause:')]
        for full in variants:
            with self.subTest(full=full):
                result=self.audit(full+POOR)
                self.assertEqual(result.returncode,1,result.stdout)
                self.assertIn('no full-resolve test: 1',result.stdout)

    def test_wrapper_without_printed_metadata_does_not_prove_quote(self):
        result=self.audit(FULL.replace("printed: 'Gain one.', ",'')+POOR)
        self.assertEqual(result.returncode,1,result.stdout)
        self.assertIn('card test without a printed quote (no cardCase): 1',result.stdout)

    def test_empty_or_comment_only_callback_cannot_supply_full_resolve(self):
        for body in ('', '/* expect(value).toBe(1) */', 'const example = "expect(value).toBe(1)";'):
            with self.subTest(body=body):
                result=self.audit(FULL.replace('expect(value).toBe(1)',body)+POOR)
                self.assertEqual(result.returncode,1,result.stdout)
                self.assertIn('no full-resolve test: 1',result.stdout)
                self.assertIn('no source assertion (not coverage): 1',result.stdout)

    def test_upstream_assertion_predicate_accepts_its_supported_forms(self):
        for assertion in ('expect(value).toBe(1)', 'assert.equal(value, 1)', 'value.should.equal(1)'):
            with self.subTest(assertion=assertion):
                result=self.audit(FULL.replace('expect(value).toBe(1)',assertion)+POOR)
                self.assertEqual(result.returncode,0,result.stdout+result.stderr)

    def test_assertion_in_another_registration_does_not_cover_empty_callback(self):
        source=FULL.replace('expect(value).toBe(1)','')+FULL.replace('sample#1','another#1')+POOR
        result=self.audit(source)
        self.assertEqual(result.returncode,1,result.stdout)
        self.assertIn('no full-resolve test: 1',result.stdout)

    def test_empty_or_whitespace_printed_field_cannot_supply_quote(self):
        for printed in ("''", "'   '", "'\\t\\n'"):
            with self.subTest(printed=printed):
                result=self.audit(FULL.replace("'Gain one.'",printed)+POOR)
                self.assertEqual(result.returncode,1,result.stdout)
                self.assertIn('card test without a printed quote (no cardCase): 1',result.stdout)

    def test_empty_poor_fails_by_default(self):
        result=self.audit(FULL,poor=False)
        self.assertEqual(result.returncode,1,result.stdout)
        self.assertIn('--allow-empty-poor',result.stdout)

    def test_source_reviewed_empty_poor_is_explicit_opt_in(self):
        result=self.audit(FULL,poor=False,evidence='Existing reviewed source: this clause is unconditional; no blocking cost. AR-1.',extra=['--allow-empty-poor','review.md'])
        self.assertEqual(result.returncode,0,result.stdout)
        self.assertIn('does not prove it',result.stdout)

    def test_missing_or_blank_empty_poor_evidence_fails(self):
        for evidence in (None,''):
            with self.subTest(evidence=evidence):
                result=self.audit(FULL,poor=False,evidence=evidence,extra=['--allow-empty-poor','review.md'])
                self.assertEqual(result.returncode,2,result.stdout)

    def test_empty_clause_inventory_still_fails_with_exception(self):
        result=self.audit('',evidence='No blockers.',extra=['--allow-empty-poor','review.md'],inventory='## clause\n## poor\n')
        self.assertEqual(result.returncode,1,result.stdout)

    def test_legacy_inventory_has_exit_one_and_actionable_guidance(self):
        result=self.audit(FULL,inventory='# Older inventory\n## pieces\n| `sample#1` |\n')
        self.assertEqual(result.returncode,1,result.stdout)
        self.assertIn('regenerate',result.stdout)

    def test_supplied_upstream_wrapper_registers_the_titles_audit_counts(self):
        # Execute the supplied wrapper after fixed type-only erasure; capture Vitest registration.
        # This keeps the fixture compatible with Node versions without native TypeScript support.
        with tempfile.TemporaryDirectory() as td:
            root=Path(td); module=root/'node_modules/vitest'; module.mkdir(parents=True)
            (root/'package.json').write_text('{"type":"module"}')
            (module/'package.json').write_text('{"type":"module","exports":"./index.js"}')
            (module/'index.js').write_text('export const it=(title,fn)=>{globalThis.titles.push(title);fn()};')
            (root/'inventory.mjs').write_text('export const cardCasesIn=()=>[];')
            source=CARD_CASE.replace("import type { CardCaseInfo } from './inventory.ts';\n",'')
            source=source.replace("export { cardCasesIn, type CardCaseInfo } from './inventory.ts';", "export { cardCasesIn } from './inventory.mjs';")
            source=source.replace('cardCaseLog: CardCaseInfo[]','cardCaseLog').replace('cardCase(c: CardCaseInfo, fn: (c: CardCaseInfo) => unknown): void','cardCase(c, fn)')
            (root/'cardCase.mjs').write_text(source,encoding='utf-8')
            (root/'run.mjs').write_text("globalThis.titles=[]; const {cardCase}=await import('./cardCase.mjs'); cardCase({clause:'sample#1',printed:'Gain one.',ar:'AR-1'},()=>{}); cardCase({clause:'sample#1',printed:'Gain one.',ar:'AR-1',title:'poor'},()=>{}); console.log(JSON.stringify(globalThis.titles));")
            result=subprocess.run(['node',str(root/'run.mjs')],cwd=root,capture_output=True,text=True,timeout=15)
            self.assertEqual(result.returncode,0,result.stderr)
            self.assertEqual(json.loads(result.stdout),['sample#1','sample#1 poor'])

    def test_k663_same_file_const_printed_resolves(self):
        call=FULL.replace("'Gain one.'",'P')
        variants=[
            "const P = 'Gain one.';\n"+call,
            "const P = 'Gain one.'\n"+call,
            'const P = "Gain one.";\n'+call,
            "export const P: string = `Gain one.`;\n"+call,
            "const P = 'Gain one.' as const\nconst OTHER = 1;\n"+call,
            "const P =\n  'Gain one.';\n"+call,
            "const P = 'Gain one.';\n"+FULL.replace("'Gain one.'",'P /* shared */'),
            "describe('suite', () => {\n  const P = 'Gain one.';\n  "+call+"});\n",
            "const P = 'Gain one.';\ndescribe('suite', (m: Map<string, P>) => {\n  "+call+"});\n",
            "const P = 'Gain one.';\nconst suite = {\n  register(unrelated) {\n    "+call+"  }\n};\n",
            "const P = 'Gain one.';\nif (P) {\n  "+call+"}\n",
            "const P = 'Gain one.';\nconst cb: (P: string) => void = () => {\n  "+call+"};\n",
            "const P = 'Gain one.';\nconst trim = (P: string) => P.trim();\n"+call,
        ]
        for source in variants:
            with self.subTest(source=source):
                result=self.audit(source+POOR)
                self.assertEqual(result.returncode,0,result.stdout+result.stderr)
                self.assertIn('card test without a printed quote (no cardCase): 0',result.stdout)

    def test_k663_invalid_const_printed_forms_do_not_prove_quote(self):
        call=FULL.replace("'Gain one.'",'P')
        variants=[
            "const P = '   ';\n"+call,
            "const P = '\\t\\n';\n"+call,
            "import { P } from './p.ts';\n"+call,
            "const P = 'a' + 'b';\n"+call,
            "const P = 'a'\n  + 'b';\n"+call,
            "const P = 'a'\n  ? 'b' : 'c';\n"+call,
            "const P = 'Gain one.'\n  === String('other') ? 'Alternative wording.' : '';\n"+call,
            "const P = 'Gain one.'\n  !== 'x' ? '' : 'y';\n"+call,
            "const P = 'Gain one.'\n  .slice(0, 0);\n"+call,
            "const P = 'Gain one.'\n  && '';\n"+call,
            "const P = 'Gain one.'\n  || '';\n"+call,
            "const P = 'Gain one.'\n  ?? '';\n"+call,
            "const P = 'Gain one.'\n  in obj;\n"+call,
            "const P = 'Gain one.'\n  instanceof String;\n"+call,
            "const P = 'Gain one.' /* note\n*/ === 'other' ? 'Alt' : '';\n"+call,
            "const P = `Gain ${n}.`;\n"+call,
            "// const P = 'Gain one.'\n"+call,
            "/* const P = 'Gain one.' */\n"+call,
            "const A = 'Gain one.';\nconst P = A;\n"+call,
            FULL.replace("'Gain one.'",'texts.twin'),
        ]
        for source in variants:
            with self.subTest(source=source):
                result=self.audit(source+POOR)
                self.assertEqual(result.returncode,1,result.stdout)
                self.assertIn('card test without a printed quote (no cardCase): 1',result.stdout)

    def test_k663_const_shadowing_scope_and_tdz_do_not_prove_quote(self):
        call=FULL.replace("'Gain one.'",'P')
        variants=[
            "const P = 'Gain one.';\ndescribe('s', () => {\n  const P = g();\n  "+call+"});\n",
            "const P = 'Gain one.';\ndescribe('s', () => {\n  let P = 'other';\n  "+call+"});\n",
            "const P = 'Gain one.';\ndescribe('s', () => {\n  const a = 1, P = g();\n  "+call+"});\n",
            "const P = 'Gain one.';\ndescribe('s', () => {\n  const { P } = obj;\n  "+call+"});\n",
            "const P = 'Gain one.';\nfunction P() {}\n"+call,
            "const P = 'Gain one.';\nconst make = (P: string) => {\n  "+call+"};\n",
            "const P = 'Gain one.';\nconst make = (P: string): void => {\n  "+call+"};\n",
            "const P = 'Gain one.';\nconst make = (P: string): ((x: number) => void) => {\n  "+call+"};\n",
            "const P = 'Gain one.';\nconst make = (P: string): () => void => {\n  "+call+"};\n",
            "const P = 'Gain one.';\nconst make = P => {\n  "+call+"};\n",
            "const P = 'Gain one.';\nconst make = ({ printed: P }: Opts) => {\n  "+call+"};\n",
            "const P = 'Gain one.';\nfunction make(P: string) {\n  "+call+"}\n",
            "const P = 'Gain one.';\nconst suite = {\n  register(P) {\n    "+call+"  }\n};\nsuite.register('');\n",
            "const P = 'Gain one.';\nconst suite = {\n  register: (P: string) => {\n    "+call+"  }\n};\nsuite.register('');\n",
            "const P = 'Gain one.';\nconst suite = {\n  register: (P: string) => "+call+"};\nsuite.register('');\n",
            "const P = 'Gain one.';\nconst suite = {\n  ['register'](P: string) {\n    "+call+"  }\n};\n",
            "const P = 'Gain one.';\nconst suite = {\n  set prop(P: string) {\n    "+call+"  }\n};\n",
            "const P = 'Gain one.';\nclass Suite {\n  async register<T extends string>(P: T): Promise<void> {\n    "+call+"  }\n}\n",
            "const P = 'Gain one.';\nclass Suite {\n  constructor(public P: string) {\n    "+call+"  }\n}\n",
            "const P = 'Gain one.';\nconst reg = (P: string) => "+call,
            "const P = 'Gain one.';\nconst reg = (P: string) =>\n  cond\n    ? "+call.rstrip(';\n')+"\n    : null;\n",
            "const P = 'Gain one.';\nconst reg = cond ? null : (P: string) => "+call,
            "const P = 'Gain one.';\nconst reg = P => "+call,
            "describe('a', () => { const P = 'Gain one.'; });\n"+call,
            call+"const P = 'Gain one.';\n",
        ]
        for source in variants:
            with self.subTest(source=source):
                result=self.audit(source+POOR)
                self.assertEqual(result.returncode,1,result.stdout)
                self.assertIn('card test without a printed quote (no cardCase): 1',result.stdout)

    def test_k663_const_does_not_apply_to_clause_or_title_or_shorthand(self):
        variants=[
            "const C = 'sample#1';\n"+FULL.replace("'sample#1'",'C',1),
            "const T = 'gains one';\n"+FULL.replace("ar: 'AR-1'", "ar: 'AR-1', title: T"),
            "const printed = 'Gain one.';\n"+FULL.replace("printed: 'Gain one.'",'printed'),
        ]
        for source in variants:
            with self.subTest(source=source):
                result=self.audit(source+POOR)
                self.assertEqual(result.returncode,1,result.stdout)
                self.assertIn('no full-resolve test: 1',result.stdout)

if __name__=='__main__': unittest.main(verbosity=2)
