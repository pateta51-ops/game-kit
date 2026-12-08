import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const cli=path.join(import.meta.dirname,'brief.mjs');
const kit=path.resolve(import.meta.dirname,'../../kit.mjs');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'kit-plan-brief-'));
const source=path.join(tmp,'source');
const put=(file,text)=>{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,text);};
const git=(...args)=>execFileSync('git',['-C',source,'-c','user.name=Kit test','-c','user.email=test@users.noreply.github.com','-c','commit.gpgsign=false',...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
let count=0,commit;
beforeAll(()=>{
  fs.mkdirSync(source);git('init','-q');git('config','core.autocrlf','false');
  fs.copyFileSync(kit,path.join(source,'kit.mjs'));
  put(path.join(source,'components/sample/component.json'),JSON.stringify({name:'sample',needs:[]}));
  put(path.join(source,'components/sample/index.ts'),'export interface Input { count: number }\nexport function move(value: Input): number { return value.count; }\nexport function broken(value: Missing): Missing { return value; }\n');
  put(path.join(source,'components/sample/alternate.ts'),'export interface Alternative { size: number }\nexport function rotate(value: Alternative): number { return value.size; }\n');
  put(path.join(source,'components/sample/internal.ts'),'export const internalOnly = 7;\n');
  put(path.join(source,'docs/catalog-notes.json'),JSON.stringify({sample:{entry:['index.ts','alternate.ts']}}));
  put(path.join(source,'components/sample/README.md'),'# Sample\n\n## Rules for agents\nUse legal input. Read [the guide](guide.md).\n\n## Usage\nCall move with the declared input.\n');
  put(path.join(source,'components/sample/guide.md'),'# Required guide\n\nPreserve the input count.\n');
  put(path.join(source,'docs/worker-rules.md'),'# Worker rules\nUse the kit.\n');
  put(path.join(source,'kit.mjs'),'// Legacy CLI fixture.\n');
  git('add','-A');git('commit','-qm','legacy fixture');git('tag','legacy');
  fs.copyFileSync(kit,path.join(source,'kit.mjs'));
  git('add','-A');git('commit','-qm','fixture');git('tag','v1');commit=git('rev-parse','HEAD');
  put(path.join(source,'components/sample/guide.md'),'# Required guide\n\n'+'Required API instruction.\n'.repeat(4500)+'FINAL API INSTRUCTION.\n');
  git('add','-A');git('commit','-qm','large guide fixture');git('tag','large');
});
afterAll(()=>fs.rmSync(tmp,{recursive:true,force:true}));
const plan=(extra='')=>'# Plan\n\n## Shared preamble\n\nRead first: AGENTS.md.\n\n## Batch B1\n\nRead first: docs/rules.md#rule:PAY-01.\n\nMust use: sample:move\n\n'+extra;
const fixture=(body=plan(),files={},tag='v1')=>{
  const game=path.join(tmp,'game'+ ++count);fs.mkdirSync(game);
  const pull=spawnSync(process.execPath,[kit,'pull',source,tag,'sample'],{cwd:game,encoding:'utf8'});
  expect(pull.status,pull.stderr).toBe(0);
  for(const [file,text] of Object.entries({'docs/PLAN.md':body,'docs/rules.md':'# Rules\n\n**PAY-01** Spend exactly one token.\n\n**PAY-02** Unrelated duty.\n','package.json':JSON.stringify({scripts:{'test:slice':'node -e "process.exit(0)"'}}),...files}))put(path.join(game,file),text);
  const run=(...flags)=>spawnSync(process.execPath,[cli,'docs/PLAN.md','--batch','B1','--game',game,'--source',source,...flags],{encoding:'utf8',maxBuffer:8*1024*1024});
  return {game,run};
};

describe('K904 plan-derived worker briefs',()=>{
  it('composes exact source selections with verified API type, rule and guide closure',()=>{
    const {run}=fixture();
    const result=run();expect(result.status,result.stderr).toBe(0);
    const brief=JSON.parse(result.stdout);
    expect(brief).toMatchObject({scope:'worker-brief',status:'complete',taskReadiness:'not-assessed',completeness:'declared-references',batch:'B1',validationEvidence:[]});
    expect(brief.kit.target.commit).toBe(commit);
    expect(brief.mustUse).toEqual(['sample:move']);
    expect(brief.material.some(row=>row.text.includes('Spend exactly one token.'))).toBe(true);
    expect(brief.material.some(row=>row.text.includes('Unrelated duty.'))).toBe(false);
    const api=brief.apis.find(row=>row.symbol==='move').context;
    expect(api.contracts.map(row=>row.signature).join('\n')).toContain('count: number');
    expect(api.rules.some(row=>row.text.includes('Use legal input.'))).toBe(true);
    expect(api.usage.some(row=>row.file==='guide.md')).toBe(true);
    expect(JSON.parse(run().stdout)).toEqual(brief);
  });

  it('inherits operative preamble and phase orders while ignoring examples and quotations',()=>{
    const body='# Plan\n\n## Shared preamble\n\n````text\nRead first: AGENTS.md.\nMust use: sample:move\n````\n\n## Session plan\n\n| Batch | Phases |\n| --- | --- |\n| B1 | E1 |\n\n## Batch B1\n\nMust use: none\n\n```md\nMust use: absent:example\n```\n\n> Must use: absent:quoted\n\n### Historical example\n\nMust use: absent:past\n\n## Phase E1\n\nRead first: kit/sample/alternate.ts.\n\nMust use: sample:rotate\n';
    const {run}=fixture(body);
    const result=run();expect(result.status,result.stderr).toBe(0);
    expect(JSON.parse(result.stdout).mustUse).toEqual(['sample:move','sample:rotate']);
  });

  it('uses explicit public source files for a required export absent from index',()=>{
    const {run}=fixture(plan().replace('docs/rules.md#rule:PAY-01','kit/sample/alternate.ts').replace('sample:move','sample:rotate'));
    const result=run();expect(result.status,result.stderr).toBe(0);
    const brief=JSON.parse(result.stdout);
    expect(brief.apis.some(row=>row.entry==='alternate.ts'&&row.context.contracts.some(c=>c.signature.includes('size: number')))).toBe(true);
    expect(brief.material.some(row=>row.document==='kit/sample/alternate.ts')).toBe(true);
  });

  it('does not let an implementation-only file read satisfy a mandatory public export',()=>{
    const body=plan().replace('docs/rules.md#rule:PAY-01','kit/sample/internal.ts').replace('sample:move','sample:internalOnly');
    const {run}=fixture(body);
    const result=run();expect(result.status,result.stderr).toBe(2);
    expect(JSON.parse(result.stdout).diagnostics.some(row=>row.code==='api')).toBe(true);
    const reading=fixture(body.replace('sample:internalOnly','none')).run();expect(reading.status,reading.stderr).toBe(0);
    const brief=JSON.parse(reading.stdout);expect(brief.apis).toEqual([]);
    expect(brief.material.some(row=>row.document==='kit/sample/internal.ts'&&row.text.includes('internalOnly'))).toBe(true);
  });

  it('expands a whole-component requirement across its declared public entries',()=>{
    const {run}=fixture(plan().replace('sample:move','sample:*'));
    const result=run();expect(result.status,result.stderr).toBe(2);
    const brief=JSON.parse(result.stdout);
    expect(brief.apis.map(api=>api.entry)).toEqual(['index.ts','alternate.ts']);
    expect(brief.apis.some(api=>api.entry==='alternate.ts'&&api.context.exports.includes('rotate'))).toBe(true);
    expect(brief.requiredReads.length).toBeGreaterThan(0);
  });

  it('keeps a qualified Must use in selected normative reading operative',()=>{
    const {run}=fixture(plan().replace('docs/rules.md#rule:PAY-01','docs/rules.md §1').replace('sample:move','none'),{'docs/rules.md':'## 1 Rules\n\nMust use: sample:absent\n'});
    const result=run();expect(result.status,result.stderr).toBe(2);
    const brief=JSON.parse(result.stdout);
    expect(brief.mustUse).toContain('sample:absent');
    expect(brief.diagnostics.some(row=>row.code==='api')).toBe(true);
  });

  it.each(['docs/missing.md','docs/rules.md#rule:MISSING-01'])('keeps unresolved required source %s incomplete',read=>{
    const {run}=fixture(plan().replace('docs/rules.md#rule:PAY-01',read));
    const result=run();expect(result.status,result.stderr).toBe(2);
    const brief=JSON.parse(result.stdout);
    expect(brief.status).toBe('incomplete');expect(brief.manifest.complete).toBe(false);
    expect(brief.diagnostics.length).toBeGreaterThan(0);
  });

  it.each(['sample','sample:absent','none, sample:move'])('fails an unresolved or malformed Must use declaration %s',required=>{
    const {run}=fixture(plan().replace('sample:move',required));
    const result=run();expect(result.status,result.stderr).toBe(2);
    const brief=JSON.parse(result.stdout);
    expect(brief.status).toBe('incomplete');
    expect(brief.diagnostics.some(row=>row.code==='must-use'||row.code==='api')).toBe(true);
  });

  it('retains every exact mandatory source and API contract when the overall budget is exceeded',()=>{
    const duty='\uFEFF'+'Required source sentence.\n'.repeat(600)+'FINAL REQUIRED DUTY.\n';
    const {run}=fixture(plan().replace('docs/rules.md#rule:PAY-01','docs/large.md'),{'docs/large.md':duty});
    const result=run('--max-chars','2000');expect(result.status,result.stderr).toBe(2);
    const brief=JSON.parse(result.stdout);
    expect(brief.material.find(row=>row.document==='docs/large.md').text).toBe(duty);
    expect(brief.apis[0].context.contracts.length).toBeGreaterThan(0);
    expect(brief.budget).toMatchObject({maxChars:2000,exceeded:true,requiredChars:result.stdout.trimEnd().length});
    expect(brief.diagnostics.some(row=>row.code==='budget'&&row.sources.includes('docs/large.md'))).toBe(true);
    expect(result.stderr).toMatch(/budget.*split/i);
  });

  it('preserves incomplete API requirements and exact source fallback instead of claiming readiness',()=>{
    const {run}=fixture(plan().replace('sample:move','sample:broken'));
    const result=run();expect(result.status,result.stderr).toBe(2);
    const brief=JSON.parse(result.stdout);
    expect(brief.taskReadiness).toBe('not-assessed');
    expect(brief.requiredReads.length).toBeGreaterThan(0);
    expect(brief.apis[0].requiredMaterial.some(row=>row.text.includes('Missing'))).toBe(true);
  });

  it('retains an API guide beyond the existing contract packet cap as explicit source material',()=>{
    const {run}=fixture(plan(),{},'large');
    const result=run('--max-chars','100000');expect(result.status,result.stderr).toBe(2);
    const brief=JSON.parse(result.stdout);
    expect(brief.apis[0].requiredMaterial.some(row=>row.document==='kit/sample/guide.md'&&row.text.endsWith('FINAL API INSTRUCTION.\n'))).toBe(true);
    expect(brief.budget.exceeded).toBe(true);
    expect(brief.status).toBe('incomplete');
  });

  it('marks a saved brief stale after a verified pin change',()=>{
    const {game,run}=fixture();
    const first=run();expect(first.status,first.stderr).toBe(0);
    const saved=path.join(game,'saved.json');put(saved,first.stdout);
    const pull=spawnSync(process.execPath,[kit,'pull',source,'large','sample'],{cwd:game,encoding:'utf8'});expect(pull.status,pull.stderr).toBe(0);
    const changed=run('--compare',saved);expect(changed.status,changed.stderr).toBe(2);
    expect(JSON.parse(changed.stdout)).toMatchObject({status:'stale',changes:expect.arrayContaining(['kit','inputs','inputFingerprint'])});
  });

  it('compares regenerated sources and rejects changed packet claims or producer fingerprints',()=>{
    const {game,run}=fixture();
    const first=run();expect(first.status,first.stderr).toBe(0);
    const saved=path.join(game,'saved.json');put(saved,first.stdout);
    const same=run('--compare',saved);expect(same.status,same.stderr).toBe(0);
    expect(JSON.parse(same.stdout).status).toBe('matching');
    const altered=JSON.parse(first.stdout);altered.generatorFingerprint='0'.repeat(64);altered.taskReadiness='ready';put(saved,JSON.stringify(altered));
    const claims=run('--compare',saved);expect(claims.status,claims.stderr).toBe(2);
    expect(JSON.parse(claims.stdout).changes).toEqual(expect.arrayContaining(['generatorFingerprint','taskReadiness']));
    put(saved,first.stdout);put(path.join(game,'docs/rules.md'),'# Rules\n\n**PAY-01** Spend exactly two tokens.\n');
    const stale=run('--compare',saved);expect(stale.status,stale.stderr).toBe(2);
    expect(JSON.parse(stale.stdout).status).toBe('stale');
  });

  it('retains partial legacy provenance and rejects altered installed code',()=>{
    const {game,run}=fixture(plan(),{},'legacy');
    const partial=run();expect(partial.status,partial.stderr).toBe(2);
    expect(JSON.parse(partial.stdout).kit.status).toBe('partial');
    put(path.join(game,'kit/sample/index.ts'),'export const move = 9;\n');
    const altered=run();expect(altered.status).toBe(1);expect(altered.stderr).toContain('source verification failed');
  });

  it('verifies the installed pin even for an order with no declared API',()=>{
    const {run}=fixture(plan().replace('sample:move','none'));
    const result=run();expect(result.status,result.stderr).toBe(0);
    const brief=JSON.parse(result.stdout);expect(brief.kit.status).toBe('verified');expect(brief.apis).toEqual([]);
  });
});
