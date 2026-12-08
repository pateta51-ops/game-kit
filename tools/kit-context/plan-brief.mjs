import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { Parser } from 'commonmark';
import { contextPacket } from './context.mjs';
import { contextTool, sourceProvenance } from './provenance.mjs';

const checkout=path.resolve(import.meta.dirname,'../..');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const normalize=text=>text.replace(/\r\n?|\n/g,'\n');
const sourceCode=/^kit\/([a-z][a-z0-9-]*)\/(.+\.(?:ts|tsx|mts|js|mjs))$/;
const inside=(root,file)=>{const rel=path.relative(root,file);return rel!=='..'&&!rel.startsWith('..'+path.sep)&&!path.isAbsolute(rel);};
function gameFile(root,name) {
  if(typeof name!=='string'||!name||path.isAbsolute(name)||/[:\\\0]/.test(name)||name.split('/').some(part=>!part||['.','..','.git','node_modules'].includes(part.toLowerCase())))throw new Error('invalid game-relative source: '+name);
  const file=fs.realpathSync(path.join(root,name));
  if(!inside(root,file)||!fs.statSync(file).isFile()||path.relative(root,file).split(path.sep).some(part=>['.git','node_modules'].includes(part.toLowerCase())))throw new Error('source escapes game or is not a file: '+name);
  return file;
}
function inlineText(node) {
  let text='';const walker=node.walker();
  for(let event;(event=walker.next());)if(event.entering) {
    if(['text','code'].includes(event.node.type))text+=event.node.literal;
    else if(['softbreak','linebreak'].includes(event.node.type))text+='\n';
  }
  return text;
}
function mustUseOrders(manifest,documents,problem) {
  const required=new Map(),ranges=[...manifest.orders],seenRanges=new Set();
  for(const ref of manifest.references)if(/\.(?:md|txt)$/i.test(ref.document))for(const range of ref.ranges)ranges.push({...range,document:ref.document,scope:'reference',name:ref.selector.kind+' '+ref.selector.value});
  for(const order of ranges) {
    const key=JSON.stringify([order.document,order.startLine,order.endLine]);
    if(seenRanges.has(key))continue;
    seenRanges.add(key);
    const lines=documents.get(order.document).lines.slice(order.startLine-1,order.endLine);
    if(order.scope==='preamble') {
      const first=lines.findIndex((line,index)=>index>0&&line.trim());
      const opening=first<0?null:/^\s*(`{3,}|~{3,})(?:text|md|markdown)?\s*$/.exec(lines[first]);
      if(opening) {
        const close=lines.findIndex((line,index)=>index>first&&new RegExp('^\\s*'+opening[1][0]+'{'+opening[1].length+',}\\s*$').test(line));
        if(close>=0)lines[first]=lines[close]='';
      }
    }
    const document=new Parser().parse(lines.join('\n')),walker=document.walker();
    let hidden=null,seen=false;
    for(let event;(event=walker.next());) {
      if(!event.entering)continue;
      const node=event.node;
      if(node.type==='heading') {
        if(hidden!==null&&node.level<=hidden)hidden=null;
        if(/\b(?:historical|superseded|obsolete|nonoperative|deprecated|examples?)\b|\bnot operative\b/i.test(inlineText(node)))hidden=node.level;
      }
      if(hidden!==null||node.type!=='paragraph')continue;
      let quoted=false;for(let parent=node.parent;parent;parent=parent.parent)if(parent.type==='block_quote')quoted=true;
      if(quoted)continue;
      const text=inlineText(node).split('\n');
      for(let index=0;index<text.length;index++) {
        const match=/^\s*(?:[-*]\s*)?Must use\s*:\s*(.*)$/i.exec(text[index]);
        if(!match)continue;
        const origin={document:order.document,scope:order.scope,name:order.name,line:order.startLine+node.sourcepos[0][0]-1+index};
        if(seen&&order.scope!=='reference')problem('must-use','multiple Must use lines in one order; keep one qualified list',origin);
        seen=true;
        if(/^none$/i.test(match[1].trim()))continue;
        const entries=match[1].split(',').map(item=>item.trim());
        for(const entry of entries) {
          if(!/^[a-z][a-z0-9-]*:(?:\*|[A-Za-z_$][\w$]*)$/.test(entry))problem('must-use','unresolved Must use declaration '+JSON.stringify(entry)+'; name component:export, component:* or the whole value none',origin);
          else if(!required.has(entry))required.set(entry,origin);
        }
      }
    }
  }
  return required;
}

export function planBrief({game,source,plan,batch,maxChars=24000}) {
  if(typeof game!=='string'||!game.trim()||typeof source!=='string'||!source.trim())throw new Error('plan brief requires --game and --source');
  if(typeof batch!=='string'||!batch.trim())throw new Error('plan brief requires --batch');
  if(!Number.isSafeInteger(maxChars)||maxChars<2000||maxChars>100000)throw new Error('maxChars must be 2000..100000');
  const root=fs.realpathSync(game),planFile=gameFile(root,plan);
  const extracted=spawnSync(process.execPath,[path.join(checkout,'components/plan-checker/plancheck.ts'),'--plan',planFile,'--batch',batch,'--packet-manifest'],{cwd:root,encoding:'utf8',maxBuffer:16*1024*1024});
  if(extracted.error||![0,1].includes(extracted.status))throw new Error('plan extraction failed: '+(extracted.error?.message||extracted.stderr.trim()||extracted.stdout.trim()));
  let manifest;
  try{manifest=JSON.parse(extracted.stdout);}catch{throw new Error('plan extraction did not produce a manifest: '+(extracted.stderr.trim()||extracted.stdout.trim()));}
  if(manifest.schemaVersion!==1||!Array.isArray(manifest.orders)||manifest.batch!==batch||manifest.plan!==plan)throw new Error('unsupported plan manifest or mismatched project root; use a current extractor and the game-relative plan path');
  const producerFiles=['worker_context.py','plancheck.py'];
  const producerBytes=producerFiles.map(file=>fs.readFileSync(path.join(checkout,'components/plan-checker',file)));
  if(manifest.generator?.sha256!==sha(Buffer.concat(producerBytes)))throw new Error('plan extractor changed while generating the manifest; retry');
  const documents=new Map(),diagnostics=[...manifest.diagnostics];
  const problem=(code,message,origin)=>diagnostics.push({code,message,...(origin?{origin}:{})});
  const read=(name,expected)=>{
    const bytes=fs.readFileSync(gameFile(root,name));
    const hash=sha(bytes);
    if(expected!==undefined&&hash!==expected)throw new Error('source changed during plan extraction: '+name);
    const text=normalize(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes));
    return {document:name,sha256:hash,text,lines:text.split('\n')};
  };
  for(const item of manifest.sources)documents.set(item.document,read(item.document,item.sha256));
  const material=manifest.material.map(item=>{
    const doc=documents.get(item.document);
    if(!doc||!Number.isSafeInteger(item.startLine)||!Number.isSafeInteger(item.endLine)||item.startLine<1||item.endLine<item.startLine||item.endLine>doc.lines.length)throw new Error('invalid generated source range: '+item.document);
    return {...item,text:doc.lines.slice(item.startLine-1,item.endLine).join('\n')};
  });
  const lock=JSON.parse(fs.readFileSync(gameFile(root,'kit/kit.lock.json'),'utf8'));
  const components=Object.keys(lock.components??{}).sort();
  if(!components.length)throw new Error('a plan brief needs an installed kit with recorded components for source verification');
  const provenance=sourceProvenance({root:path.join(root,'kit'),source,component:components[0]});
  if(manifest.kit?.sha256!==provenance.lock.sha256)throw new Error('plan manifest and verified kit lock differ; regenerate');
  if(provenance.status!=='verified')problem('provenance','installed kit verification is '+provenance.status+'; legacy coverage remains partial');
  let publicMetadata,publicMetadataInput=null;
  function publicEntries(component) {
    if(publicMetadata===undefined) {
      let bytes;
      try{bytes=execFileSync('git',['-C',fs.realpathSync(source),'show',provenance.target.commit+':docs/catalog-notes.json'],{stdio:['ignore','pipe','pipe'],maxBuffer:4*1024*1024});publicMetadata=JSON.parse(bytes.toString('utf8'));}
      catch{throw new Error('public entry authority unavailable at installed pin '+provenance.target.commit);}
      publicMetadataInput={commit:provenance.target.commit,file:'docs/catalog-notes.json',sha256:sha(bytes)};
    }
    if(!publicMetadata||typeof publicMetadata!=='object'||Array.isArray(publicMetadata))throw new Error('invalid public entry authority at installed pin');
    const entry=publicMetadata[component]?.entry??['index.ts'];
    if(!Array.isArray(entry)||!entry.length||entry.some(name=>typeof name!=='string'||!/\.(?:[cm]?[jt]s|tsx|jsx)$/.test(name)||/(?:^|\/)(?:tests?|__tests__)(?:\/|$)|\.(?:test|spec)\./.test(name)||name.split('/').some(part=>!part||/^\.{1,2}$/.test(part))||/[\\:]/.test(name)||path.isAbsolute(name)))throw new Error('invalid declared public entries for '+component);
    return [...new Set(entry)];
  }
  const required=mustUseOrders(manifest,documents,problem),apis=[],cache=new Map(),entries=new Map();
  const requiredReads=[];
  function query(component,entry,symbol) {
    const key=JSON.stringify([component,entry,symbol??null]);
    if(cache.has(key))return cache.get(key);
    let result;
    try {
      const context=contextPacket({root:path.join(root,'kit'),source,component,entry,symbol,maxChars:100000});
      if(context.provenance.lock.sha256!==provenance.lock.sha256)throw new Error('kit lock changed during API generation; retry');
      result={component,entry,symbol:symbol??null,context,requiredMaterial:[]};
    } catch(error){result={component,entry,symbol:symbol??null,error:error.message};}
    cache.set(key,result);return result;
  }
  function include(result,origin) {
    if(result.error){problem('api',result.component+'/'+result.entry+': '+result.error,origin);return;}
    if(!apis.includes(result)) {
      apis.push(result);
      for(const name of result.context.requiredReads) {
        const document=path.posix.normalize('kit/'+result.component+'/'+name);
        requiredReads.push({component:result.component,entry:result.entry,symbol:result.symbol,file:name});
        if(!document.startsWith('kit/'))continue;
        try {
          const doc=read(document);documents.set(document,doc);
          result.requiredMaterial.push({document,sha256:doc.sha256,text:doc.text});
        } catch { /* The unresolved read remains explicit; unavailable text is never declared complete. */ }
      }
      if(result.context.status!=='complete')problem('api','required API contract is incomplete: '+result.component+':'+(result.symbol??'*')+'; resolve every required read',origin);
    }
  }
  for(const ref of manifest.references) {
    const match=sourceCode.exec(ref.document);
    if(!match)continue;
    const [,component,entry]=match;
    if(!entries.has(component))entries.set(component,new Set());
    entries.get(component).add(entry);
    let declared;
    try{declared=publicEntries(component);}catch(error){problem('public-entry',error.message,ref.origins[0]);continue;}
    if(!declared.includes(entry))continue;
    include(query(component,entry,undefined),ref.origins[0]);
  }
  for(const [qualified,origin] of required) {
    const [component,selection]=qualified.split(':'),symbol=selection==='*'?undefined:selection;
    let candidates;
    try{candidates=publicEntries(component);}catch(error){problem('public-entry',error.message,origin);continue;}
    if(symbol===undefined){for(const entry of candidates)include(query(component,entry,undefined),origin);continue;}
    const existing=apis.filter(api=>api.component===component&&(symbol===undefined||api.context.exports.includes(symbol)));
    const found=existing.find(api=>api.entry==='index.ts')??(existing.length===1?existing[0]:undefined);
    if(found)continue;
    if(candidates.includes('index.ts')) {
      const primary=query(component,'index.ts',symbol);
      if(!primary.error){include(primary,origin);continue;}
    }
    const tried=candidates.map(entry=>query(component,entry,symbol));
    const matching=tried.filter(result=>!result.error),preferred=matching.find(result=>result.entry==='index.ts');
    if(preferred||matching.length===1)include(preferred??matching[0],origin);
    else if(matching.length>1)problem('api','ambiguous entrypoint for '+qualified+': '+matching.map(result=>result.entry).join(', ')+'; narrow its explicit source references',origin);
    else {
      const unlisted=[...(entries.get(component)??[])].filter(entry=>!candidates.includes(entry));
      if(unlisted.length)problem('public-entry','read source '+component+'/'+unlisted.join(', '+component+'/')+' is unlisted as a public entry at installed pin '+provenance.target.commit,origin);
      problem('api','required public export '+qualified+' was not resolved from declared entries: '+tried.map(result=>result.entry+': '+result.error).join('; '),origin);
    }
  }
  const sources=[...documents.values()].map(({document,sha256})=>({document,sha256})).sort((a,b)=>a.document<b.document?-1:a.document>b.document?1:0);
  for(const doc of sources)read(doc.document,doc.sha256);
  if(sha(fs.readFileSync(gameFile(root,'kit/kit.lock.json')))!==provenance.lock.sha256)throw new Error('kit lock changed during brief generation; retry');
  const generatorFingerprint=sha(JSON.stringify({tool:contextTool().sourceSha256,extractor:manifest.generator,launcher:sha(fs.readFileSync(path.join(checkout,'components/plan-checker/plancheck.ts')))}));
  const inputs={plan:manifest.plan,batch,manifest:sha(JSON.stringify(manifest)),sources,publicEntries:publicMetadataInput,kitLock:provenance.lock.sha256,maxChars};
  const brief={schemaVersion:1,tool:{...contextTool(),mode:'plan-brief'},generatorFingerprint,scope:'worker-brief',status:diagnostics.length?'incomplete':'complete',taskReadiness:'not-assessed',completeness:'declared-references',
    game:root,plan:manifest.plan,batch,kit:Object.fromEntries(['status','method','scope','target','lock',...(provenance.warnings?['warnings']:[])].map(key=>[key,provenance[key]])),
    inputs,inputFingerprint:sha(JSON.stringify(inputs)),manifest,material,mustUse:[...required.keys()],apis,requiredReads,diagnostics,validationEvidence:[],
    budget:{maxChars,requiredChars:0,exceeded:false,unit:'serialized JSON characters'},
  };
  const size=()=>JSON.stringify(brief).length;
  const measure=()=>{
    for(let count=0;count<5;count++) {
      const length=size();
      if(brief.budget.requiredChars===length)break;
      brief.budget.requiredChars=length;
      for(const diagnostic of diagnostics)if(diagnostic.code==='budget')diagnostic.requiredChars=length;
    }
  };
  measure();
  if(size()>maxChars) {
    brief.status='incomplete';brief.budget.exceeded=true;
    diagnostics.push({code:'budget',message:'Mandatory text retained; split the batch or narrow its declared reading scope before dispatch.',maxChars,requiredChars:0,sources:sources.map(item=>item.document)});
  }
  measure();
  return brief;
}
