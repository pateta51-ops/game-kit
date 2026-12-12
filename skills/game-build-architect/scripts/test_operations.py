import io
import json
import os
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT=Path(os.environ.get('SKILL_TEST_ROOT',str(Path(__file__).resolve().parents[1])))

def path_in_wsl(path):
 result=subprocess.run(['wsl.exe','--exec','wslpath','-a',str(path)],capture_output=True,text=True,encoding='utf-8',timeout=15)
 if result.returncode or not result.stdout.strip():
  raise RuntimeError('WSL could not translate the test path: '+result.stderr.strip())
 return result.stdout.strip()

def windows_command():
 """Run the POSIX fixture inside WSL, including its Python, temp paths and executable shims."""
 return ['wsl.exe','--exec','env','SKILL_TEST_ROOT='+path_in_wsl(ROOT),
         'python3',path_in_wsl(Path(__file__).resolve()),*sys.argv[1:]]

def _run_bash(args, cwd=None, env=None, timeout=15):
 if os.name!='nt':
  return subprocess.run(['bash',*args],cwd=cwd,env=env,capture_output=True,text=True,timeout=timeout)
 wsl_args=[path_in_wsl(a) if (isinstance(a,Path) or (isinstance(a,str) and (':' in a or '\\' in a))) else a for a in args]
 cmd=['wsl.exe','--exec']
 if cwd is not None:
  cmd+=['bash','-lc',f'cd "{path_in_wsl(cwd)}" && exec bash "$@"','_']
  cmd+=wsl_args
 else:
  cmd+=['bash',*wsl_args]
 return subprocess.run(cmd,env=env,capture_output=True,text=True,timeout=timeout)

class ShellSyntax(unittest.TestCase):
 def test_shell_scripts_parse(self):
  for name in ('checkpoint-all.sh', 'land.sh', 'resume.sh'):
   with self.subTest(script=name):
    result=_run_bash(['-n',str(ROOT/'scripts'/name)])
    self.assertEqual(result.returncode,0,result.stderr)

class Checkpoints(unittest.TestCase):
 def run_case(self, status='clean', pr='OPEN true', ahead='1', upstream='origin/batch', push_fails=False, work_count=1, ticks=1, recover=False, wt_dir='.worktrees'):
  if os.name=='nt':
   helper='''
import json, os, subprocess, sys, tempfile
from pathlib import Path
root=Path(sys.argv[1]); opts=json.loads(sys.argv[2])
with tempfile.TemporaryDirectory() as td:
 p=Path(td); main=p/'game'; work=main/opts['wt_dir']/'batch'; gitdir=main/'.git'; shims=p/'bin'
 for d in (work,gitdir,shims): d.mkdir(parents=True)
 works=[work]
 for i in range(1,opts['work_count']):
  other=main/opts['wt_dir']/('batch'+str(i)); other.mkdir(parents=True); works.append(other)
 config={'main':str(main),'work':str(work),'works':[str(w) for w in works],'gitdir':str(gitdir),'status':opts['status'],'pr':opts['pr'],'ahead':opts['ahead'],'upstream':opts['upstream'],'push_fails':opts['push_fails'],'recover':opts['recover'],'ticks':opts['ticks'],'log':str(p/'calls.jsonl')}
 (p/'case.json').write_text(json.dumps(config))
 shim=opts['shim']
 for name in ('git','gh','sleep'):
  (shims/name).write_text(shim); (shims/name).chmod(0o755)
 env={**os.environ,'PATH':str(shims)+os.pathsep+os.environ['PATH'],'CHECKPOINT_TEST_CONFIG':str(p/'case.json'),'CHECKPOINT_SECS':'1','CHECKPOINT_STALL_SECS':'999999','CHECKPOINT_STALL_DRAFT':'','CHECKPOINT_LONG_SECS':''}
 r=subprocess.run(['bash',str(root/'scripts/checkpoint-all.sh')],cwd=main,env=env,capture_output=True,text=True,timeout=15)
 calls=[json.loads(x) for x in (p/'calls.jsonl').read_text().splitlines()] if (p/'calls.jsonl').exists() else None
 print(json.dumps({'returncode':r.returncode,'stdout':r.stdout,'stderr':r.stderr,'calls':calls}))
'''
   shim=self._shim_source()
   opts={'status':status,'pr':pr,'ahead':ahead,'upstream':upstream,'push_fails':push_fails,'work_count':work_count,'ticks':ticks,'recover':recover,'wt_dir':wt_dir,'shim':shim}
   res=subprocess.run(['wsl.exe','--exec','python3','-B','-c',helper,path_in_wsl(ROOT),json.dumps(opts)],capture_output=True,text=True,timeout=30)
   self.assertEqual(res.returncode,0,'WSL runner failed: '+res.stderr)
   data=json.loads(res.stdout)
   self.assertIsNotNone(data['calls'],'POSIX fixture did not start: '+data['stderr'])
   r=subprocess.CompletedProcess([],data['returncode'],data['stdout'],data['stderr'])
   pushes=[a for tool,a in data['calls'] if tool=='git' and 'push' in a]
   return r,pushes
  with tempfile.TemporaryDirectory() as td:
   p=Path(td); main=p/'game'; work=main/wt_dir/'batch'; gitdir=main/'.git'; shims=p/'bin'
   for d in (work,gitdir,shims): d.mkdir(parents=True)
   works=[work]
   for i in range(1,work_count):
    other=main/wt_dir/('batch'+str(i)); other.mkdir(parents=True); works.append(other)
   config={'main':str(main),'work':str(work),'works':[str(w) for w in works],'gitdir':str(gitdir),'status':status,'pr':pr,'ahead':ahead,'upstream':upstream,'push_fails':push_fails,'recover':recover,'ticks':ticks,'log':str(p/'calls.jsonl')}
   (p/'case.json').write_text(json.dumps(config))
   shim=self._shim_source()
   for name in ('git','gh','sleep'):
    (shims/name).write_text(shim); (shims/name).chmod(0o755)
   env={**os.environ,'PATH':str(shims)+os.pathsep+os.environ['PATH'],'CHECKPOINT_TEST_CONFIG':str(p/'case.json'),'CHECKPOINT_SECS':'1','CHECKPOINT_STALL_SECS':'999999','CHECKPOINT_STALL_DRAFT':'','CHECKPOINT_LONG_SECS':''}
   r=subprocess.run(['bash',str(ROOT/'scripts/checkpoint-all.sh')],cwd=main,env=env,capture_output=True,text=True,timeout=15)
   self.assertTrue((p/'calls.jsonl').exists(), 'POSIX fixture did not start: '+r.stderr)
   calls=[json.loads(x) for x in (p/'calls.jsonl').read_text().splitlines()]
   pushes=[a for tool,a in calls if tool=='git' and 'push' in a]
   return r,pushes
 def _shim_source(self):
  return '''#!/usr/bin/env python3
import json, os, sys, time
from pathlib import Path
c=json.loads(Path(os.environ['CHECKPOINT_TEST_CONFIG']).read_text()); tool=Path(sys.argv[0]).name; args=sys.argv[1:]
with open(c['log'],'a') as f: f.write(json.dumps([tool,args])+'\\n')
if tool=='sleep': time.sleep(0.02); sys.exit(0)
if tool=='gh':
 count=sum(1 for l in Path(c['log']).read_text().splitlines() if json.loads(l)[0]=='gh')
 if count>=len(c['works'])*c['ticks']: Path(c['gitdir'],'checkpoint-stop').touch()
 print(c['pr']); sys.exit(0)
work=args[1] if args[:1]==['-C'] else c['main']
if args[:1]==['-C']: args=args[2:]
if args==['worktree','list','--porcelain']: print('worktree '+c['main']+'\\n\\n'+'\\n\\n'.join('worktree '+w for w in c['works']))
elif args==['rev-parse','--absolute-git-dir']: print(c['gitdir'])
elif args==['branch','--show-current']: print(Path(work).name)
elif args==['rev-parse','HEAD']: print('b'*40)
elif args[:2]==['status','--porcelain']: print(' M file.txt' if c['status']=='dirty' else '',end='')
elif args[:2]==['rev-parse','--abbrev-ref']:
 if not c['upstream']: sys.exit(1)
 print(c['upstream'])
elif args[:2]==['rev-parse','--verify']: sys.exit(0 if c['upstream'] else 1)
elif args[:2]==['rev-list','--count']: print(c['ahead'])
elif args[:1]==['push']:
 count=sum(1 for l in Path(c['log']).read_text().splitlines() if json.loads(l)[0]=='git' and 'push' in json.loads(l)[1] and work in json.loads(l)[1])
 sys.exit(1 if c['push_fails'] and work==c['work'] and (not c['recover'] or count==1) else 0)
elif args[:2]==['diff','--cached'] and '--quiet' in args: sys.exit(1 if c['status']=='dirty' else 0)
'''
 def test_clean_unpushed_milestone(self):
  r,p=self.run_case(); self.assertEqual(r.returncode,0,r.stderr); self.assertEqual(len(p),1)
 def test_clean_initial_branch(self):
  r,p=self.run_case(upstream=''); self.assertEqual(r.returncode,0,r.stderr); self.assertEqual(len(p),1)
 def test_empty_initial_branch_not_published(self):
  r,p=self.run_case(upstream='',ahead='0'); self.assertEqual(r.returncode,0,r.stderr); self.assertEqual(p,[])
 def test_synced_clean_branch(self):
  r,p=self.run_case(ahead='0'); self.assertEqual(r.returncode,0,r.stderr); self.assertEqual(p,[])
 def test_dirty_checkpoint_still_pushed(self):
  r,p=self.run_case(status='dirty'); self.assertEqual(r.returncode,0,r.stderr); self.assertEqual(len(p),1)
 def test_ready_branch_not_pushed(self):
  r,p=self.run_case(pr='OPEN false'); self.assertEqual(r.returncode,0,r.stderr); self.assertEqual(p,[])
 def test_merged_branch_not_pushed(self):
  r,p=self.run_case(pr='MERGED false'); self.assertEqual(r.returncode,0,r.stderr); self.assertEqual(p,[])
 def test_failed_push_does_not_stop_other_worktrees(self):
  r,p=self.run_case(push_fails=True,work_count=2); self.assertEqual(r.returncode,0,r.stderr); self.assertEqual(len(p),2); self.assertIn('CHECKPOINT WARNING',r.stdout)
 def test_persistent_push_failure_warns_once_and_retries(self):
  r,p=self.run_case(push_fails=True,ticks=2); self.assertEqual(r.returncode,0,r.stderr); self.assertEqual(len(p),2); self.assertEqual(r.stdout.count('CHECKPOINT WARNING'),1)
 def test_legacy_claude_worktree_dir_still_supported(self):
  r,p=self.run_case(wt_dir='.claude/worktrees'); self.assertEqual(r.returncode,0,r.stderr); self.assertEqual(len(p),1)
 def test_transient_push_recovers_on_next_tick(self):
  r,p=self.run_case(push_fails=True,ticks=2,recover=True); self.assertEqual(r.returncode,0,r.stderr); self.assertEqual(len(p),2); self.assertIn('CHECKPOINT RECOVERED',r.stdout)

class WindowsBridge(unittest.TestCase):
 def test_windows_routes_all_posix_fixtures_through_wsl_python(self):
  result=subprocess.CompletedProcess([],0,'/mnt/c/review/test_operations.py\n','')
  with patch('subprocess.run',return_value=result) as run, patch.object(sys,'argv',['test_operations.py']):
   command=windows_command()
  self.assertEqual(command[:3],['wsl.exe','--exec','env'])
  self.assertIn('python3',command)
  self.assertEqual(run.call_count,2)
  self.assertTrue(all(call.args[0][:4]==['wsl.exe','--exec','wslpath','-a'] for call in run.call_args_list))
 def test_path_translation_failure_is_explicit(self):
  result=subprocess.CompletedProcess([],1,'','WSL unavailable')
  with patch('subprocess.run',return_value=result):
   with self.assertRaisesRegex(RuntimeError,'WSL could not translate'): windows_command()

class ContextMeasurement(unittest.TestCase):
 def run_case(self,content,limit='300',settings=None):
  # settings: files under a throwaway home folder, so the developer's own Claude Code settings never reach a test
  with tempfile.TemporaryDirectory() as td:
   f=Path(td)/'session.jsonl'; f.write_text(content); output=io.StringIO(); code=0
   repo=Path(td)/'repo'; (repo/'.git').mkdir(parents=True)
   for name,value in (settings or {}).items():
    p=Path(td)/name; p.parent.mkdir(parents=True,exist_ok=True); p.write_text(value if isinstance(value,str) else json.dumps(value))
   env={'CLAUDE_CODE_SESSION_ID':'test','ANTIGRAVITY_CONVERSATION_ID':'','HOME':td,'USERPROFILE':td}
   with patch.dict(os.environ,env), patch('os.getcwd',return_value=str(repo)), patch('glob.glob',return_value=[str(f)]), patch.object(sys,'argv',['ctx.py',limit]), patch('sys.stdout',output):
    try: runpy.run_path(str(ROOT/'scripts/ctx.py'),run_name='__main__')
    except SystemExit as error: code=error.code
   return code,output.getvalue()
 def run_agy_case(self,content):
  with tempfile.TemporaryDirectory() as td:
   cid='11111111-2222-3333-4444-555555555555'
   f=Path(td)/'brain'/cid/'.system_generated'/'logs'/'transcript.jsonl'
   f.parent.mkdir(parents=True); f.write_text(content); output=io.StringIO(); code=0
   env={'ANTIGRAVITY_CONVERSATION_ID':cid,'ANTIGRAVITY_APP_DATA_DIR':td,'CLAUDE_CODE_SESSION_ID':''}
   with patch.dict(os.environ,env), patch.object(sys,'argv',['ctx.py','300']), patch('sys.stdout',output):
    try: runpy.run_path(str(ROOT/'scripts/ctx.py'),run_name='__main__')
    except SystemExit as error: code=error.code
   return code,output.getvalue()
 def test_missing_usage_not_reported_as_zero_ok(self):
  code,out=self.run_case('{}\n'); self.assertIsInstance(code,str); self.assertIn('cannot measure',code); self.assertNotIn(': ok',out)
 def test_real_usage_measured(self):
  line=json.dumps({'message':{'id':'x','usage':{'input_tokens':5000,'cache_read_input_tokens':1000}}})
  code,out=self.run_case(line+'\n'); self.assertEqual(code,0); self.assertIn('context 6k',out)
 def test_antigravity_usage_measured(self):
  line=json.dumps({'step_index':1,'type':'PLANNER_RESPONSE','input_tokens':12000,'cache_read_tokens':8000})
  code,out=self.run_agy_case(line+'\n'); self.assertEqual(code,0); self.assertIn('context 20k',out); self.assertIn(': ok',out)
 def test_antigravity_handover_triggered(self):
  line=json.dumps({'step_index':2,'type':'PLANNER_RESPONSE','input_tokens':50000,'cache_read_tokens':260000})
  code,out=self.run_agy_case(line+'\n'); self.assertEqual(code,0); self.assertIn('context 310k',out); self.assertIn(': HAND OVER',out)
 def claude_lines(self,sizes,sidechain=()):
  return ''.join(json.dumps({'isSidechain':i in sidechain,'message':{'id':'m%d'%i,'usage':{'input_tokens':size}}})+'\n' for i,size in enumerate(sizes))
 def test_no_compaction_line_while_context_only_grows(self):
  code,out=self.run_case(self.claude_lines([20000,120000,260000])); self.assertEqual(code,0); self.assertIn(': ok',out); self.assertNotIn('COMPACTED',out)
 def test_compaction_reported_after_large_drop(self):
  code,out=self.run_case(self.claude_lines([20000,412000,38000,45000])); self.assertEqual(code,0)
  self.assertIn('context 45k (started 20k, 4 calls), limit 300k: ok',out); self.assertIn('COMPACTED 1 time: last drop 412k -> 38k, 1 call(s) ago',out)
 def test_small_drop_is_not_a_compaction(self):
  code,out=self.run_case(self.claude_lines([200000,150000,160000])); self.assertEqual(code,0); self.assertNotIn('COMPACTED',out)
  code,out=self.run_case(self.claude_lines([60000,20000,30000])); self.assertEqual(code,0); self.assertNotIn('COMPACTED',out)
 def test_two_compactions_counted(self):
  code,out=self.run_case(self.claude_lines([300000,40000,280000,30000])); self.assertEqual(code,0); self.assertIn('COMPACTED 2 times: last drop 280k -> 30k, 0 call(s) ago',out)
 def test_subagent_calls_in_the_same_file_are_not_a_compaction(self):
  code,out=self.run_case(self.claude_lines([300000,15000,310000],sidechain={1})); self.assertEqual(code,0); self.assertIn('context 310k',out); self.assertNotIn('COMPACTED',out)
 def test_limit_zero_prints_the_size_without_a_hand_over_verdict(self):
  code,out=self.run_case(self.claude_lines([20000,640000]),limit='0'); self.assertEqual(code,0)
  self.assertEqual(out,'context 640k (started 20k, 2 calls)\n')
  code,out=self.run_case(self.claude_lines([640000,30000]),limit='0'); self.assertIn('context 30k (started 640k, 2 calls)\nCOMPACTED 1 time',out); self.assertNotIn('HAND OVER',out)
 def test_auto_compact_switched_off_in_a_settings_file_is_reported(self):
  lines=self.claude_lines([20000,640000])
  code,out=self.run_case(lines,limit='0',settings={'.claude/settings.json':{'autoCompactEnabled':False}}); self.assertEqual(code,0)
  self.assertIn('context 640k (started 20k, 2 calls)\nAUTO-COMPACT OFF in ~/.claude/settings.json: with it off, a full context stops this session',out)
  code,out=self.run_case(lines,settings={'repo/.claude/settings.local.json':{'autoCompactEnabled':False},'.claude.json':{'autoCompactEnabled':False}})
  self.assertIn('AUTO-COMPACT OFF in ~/.claude.json, .claude/settings.local.json:',out)
 def test_no_auto_compact_warning_when_no_settings_file_switches_it_off(self):
  lines=self.claude_lines([20000,640000])
  for settings in (None,{'.claude/settings.json':{'autoCompactEnabled':True}},{'.claude/settings.json':{'theme':'dark'}},{'.claude/settings.json':'not json'},{'repo/.claude/settings.json':[1,2]},{'repo/.claude/arbiter.settings.json':{'autoCompactEnabled':False}}):
   code,out=self.run_case(lines,settings=settings); self.assertEqual(code,0); self.assertNotIn('AUTO-COMPACT',out)
 def test_antigravity_compaction_reported(self):
  lines=''.join(json.dumps({'step_index':i,'type':'PLANNER_RESPONSE','input_tokens':size})+'\n' for i,size in enumerate([250000,30000]))
  code,out=self.run_agy_case(lines); self.assertEqual(code,0); self.assertIn('COMPACTED 1 time: last drop 250k -> 30k, 0 call(s) ago',out)

if __name__=='__main__':
 if os.name=='nt':
  try:
   result=subprocess.run(windows_command(),timeout=90)
  except (OSError,RuntimeError,subprocess.TimeoutExpired) as error:
   print('Operations verification requires WSL with Python 3, Bash and coreutils; no shell checks ran. '+str(error),file=sys.stderr)
   sys.exit(2)
  sys.exit(result.returncode)
 unittest.main()
