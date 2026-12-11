// the Full gate's steps that need logic, in Node so they run the same on the owner's Windows runner
// and on ubuntu-latest (full-gate.yml). Run from the gate's checkout (working directory full-gate/).
//   node .github/scripts/full-gate.mjs prepare   check PR and SHA, check the PR head is in this repository, merge it
//                                                 into main, or check out a release REF reachable from main
//   node .github/scripts/full-gate.mjs browsers  install Playwright's Chromium and WebKit (with system libraries where
//                                                 sudo works)
//   node .github/scripts/full-gate.mjs e2e       run each npm script of E2E_SCRIPTS (default test:e2e) on a free port, in order, within an overall
//                                                 cap (E2E_CAP_MS, default 10 min; playwright-caps.ts reads E2E_GLOBAL_TIMEOUT_MS and E2E_RUNNING_FILE); a capped run prints the tests that were running
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';

const isWindows = process.platform === 'win32';
const fail = (message) => {
  console.error(`::error::${message}`);
  process.exit(1);
};
// As pulled (run from kit/ci-templates/), the slug and the e2e scripts come from ci.config.json in the repository root.
const cfg = existsSync('ci.config.json') ? JSON.parse(readFileSync('ci.config.json', 'utf8')) : {};
const SLUG = '{{REPO_SLUG}}';
const REPO_SLUG = SLUG.startsWith('{{') ? cfg.repo : SLUG;
// The e2e npm scripts, run one after the other on the same free port; the gate fails if any fails (E2E_SCRIPTS, comma list; else e2eScripts of ci.config.json).
const E2E_SCRIPTS = process.env.E2E_SCRIPTS?.split(',') ?? cfg.e2eScripts ?? ['test:e2e'];
const git = (...args) => execFileSync('git', args, { encoding: 'utf-8' }).trim();
const run = (cmd, args, env = process.env) => {
  const r = spawnSync(cmd, args, { stdio: 'inherit', env, shell: isWindows });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

function prFromEvent() {
  const { GITHUB_EVENT_PATH, GITHUB_REPOSITORY } = process.env;
  if (!GITHUB_EVENT_PATH || !existsSync(GITHUB_EVENT_PATH)) fail('missing GITHUB_EVENT_PATH for pull_request');
  let ev;
  try {
    ev = JSON.parse(readFileSync(GITHUB_EVENT_PATH, 'utf8'));
  } catch {
    fail('invalid GITHUB_EVENT_PATH JSON');
  }
  const evPr = ev?.pull_request;
  if (!evPr) fail('missing pull_request in GITHUB_EVENT_PATH');
  if (evPr.head && 'repo' in evPr.head && evPr.head.repo?.full_name !== GITHUB_REPOSITORY) {
    fail(`the head of PR #${evPr.number} is not in ${GITHUB_REPOSITORY}: refused`);
  }
  return { pr: evPr.number == null ? '' : String(evPr.number), sha: evPr.head?.sha ?? '' };
}

async function preparePR(PR = process.env.PR, SHA = process.env.SHA) {
  const { GH_TOKEN, GITHUB_REPOSITORY } = process.env;
  if (!/^[0-9]+$/.test(PR ?? '') || !/^[0-9a-f]{40}$/.test(SHA ?? '')) fail('bad inputs: pr must be a number, sha 40 hex');
  const res = await fetch(`https://api.github.com/repos/${GITHUB_REPOSITORY}/pulls/${PR}`, {
    headers: { Authorization: `Bearer ${GH_TOKEN}`, Accept: 'application/vnd.github+json' },
  });
  if (!res.ok) fail(`could not read PR #${PR}: HTTP ${res.status}`);
  const pr = await res.json();
  if (pr.head?.repo?.full_name !== GITHUB_REPOSITORY) fail(`the head of PR #${PR} is not in ${GITHUB_REPOSITORY}: refused`);
  if (pr.head.sha !== SHA) fail(`PR #${PR} head is ${pr.head.sha}, expected ${SHA}`);
  git('fetch', '-q', 'origin', `+pull/${PR}/head:pr-head`); // + : the runner keeps the last PR's pr-head
  const head = git('rev-parse', 'pr-head');
  if (head !== SHA) fail(`PR #${PR} head is ${head}, expected ${SHA}`);
  git('-c', 'user.name=full-gate', '-c', 'user.email=full-gate@invalid', 'merge', '-q', '--no-edit', 'pr-head');
  return `Tested ${git('rev-parse', '--short', 'HEAD')} = main ${git('rev-parse', '--short', 'origin/main')} + PR #${PR} head ${SHA.slice(0, 7)}`;
}

function prepareRelease(ref) {
  const startedAt = new Date().toISOString();
  if (process.env.SHA) fail('sha is only for a PR');
  if (ref.startsWith('-')) fail('invalid release ref: expected a tag or 40-hex commit');
  const tag = /^[0-9a-f]{40}$/i.test(ref) ? '' : `refs/tags/${ref.replace(/^refs\/tags\//, '')}`;
  if (tag && spawnSync('git', ['check-ref-format', tag]).status !== 0) fail('invalid release ref: expected a tag or 40-hex commit');
  const depth = git('rev-parse', '--is-shallow-repository') === 'true' ? ['--unshallow'] : [];
  let sha;
  try {
    git('fetch', '-q', '--tags', '--force', ...depth, 'origin', '+refs/heads/main:refs/remotes/origin/main', ...(tag ? [tag] : []));
    sha = git('rev-parse', '--verify', `${tag || ref}^{commit}`);
  } catch {
    fail(`invalid release ref or fetch failed: ${ref}`);
  }
  if (spawnSync('git', ['merge-base', '--is-ancestor', sha, 'origin/main']).status !== 0) fail(`release ref ${ref} is not reachable from origin/main`);
  git('checkout', '-q', '--detach', sha);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `sha=${sha}\nsha7=${sha.slice(0, 7)}\nstartedAt=${startedAt}\n`);
  return `Tested ${sha} = release ref ${ref}`;
}

async function prepare() {
  const { PR, SHA, REF, GITHUB_REPOSITORY, GITHUB_STEP_SUMMARY, GITHUB_EVENT_NAME } = process.env;
  if (GITHUB_REPOSITORY !== REPO_SLUG) fail(`this gate is for ${REPO_SLUG}, not ${GITHUB_REPOSITORY}`);
  let line;
  if (!PR && !SHA && !REF && GITHUB_EVENT_NAME === 'pull_request') {
    const ev = prFromEvent();
    line = await preparePR(ev.pr, ev.sha);
  } else {
    if (Boolean(PR) === Boolean(REF)) fail('supply exactly one of pr or ref');
    line = REF ? prepareRelease(REF) : await preparePR(PR, SHA);
  }
  console.log(line);
  if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, `${line}\n`);
}

function browsers() {
  // System libraries need root once; this never waits for a sudo password.
  const sudo = !isWindows && spawnSync('sudo', ['-n', 'true']).status === 0;
  const cli = existsSync('node_modules/playwright-core/cli.js') && !existsSync('node_modules/playwright/cli.js') ? 'playwright-core' : 'playwright';
  run('npx', [cli, 'install', ...(sudo ? ['--with-deps'] : []), 'chromium', 'webkit']);
}

async function e2e() {
  // A free port picked at run time: the owner's PC runs other projects' runners and preview servers.
  const port = await new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port: p } = server.address();
      server.close(() => resolve(p));
    });
  });
  console.log(`e2e port: ${port}`);
  const cap = Number(process.env.E2E_CAP_MS) || 600_000;
  const runningFile = join(tmpdir(), `e2e-running-${String(process.pid)}.txt`);
  const start = Date.now();
  // every suite always runs, in order, so a later failure never hides an earlier one; the cap is shared by all of them
  const codes = [];
  for (const script of E2E_SCRIPTS) {
    const left = Math.max(cap - (Date.now() - start), 1000);
    const env = { ...process.env, E2E_PORT: String(port), E2E_RUNNING_FILE: runningFile, E2E_GLOBAL_TIMEOUT_MS: String(left) };
    // Playwright's own globalTimeout fires first; the kill of the whole process tree later is for a hung runner
    const child = spawn('npm', ['run', script], { stdio: 'inherit', env, shell: isWindows, detached: !isWindows });
    let capped = false;
    const timer = setTimeout(() => {
      capped = true;
      if (isWindows) spawnSync('taskkill', ['/T', '/F', '/PID', String(child.pid)]);
      else
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {
          child.kill('SIGKILL');
        }
    }, left + (Number(process.env.E2E_KILL_GRACE_MS) || 30_000));
    const status = await new Promise((resolve) => {
      child.once('error', () => resolve(1));
      child.once('close', (code) => resolve(code));
    });
    clearTimeout(timer);
    if (capped) {
      const running = existsSync(runningFile) ? readFileSync(runningFile, 'utf8').split('\n').filter(Boolean) : [];
      console.error(`::error::e2e ${script} capped after ${String(Math.round((Date.now() - start) / 1000))} s; running: ${running.join('; ') || 'unknown'}`);
      codes.push(124);
    } else codes.push(status);
  }
  rmSync(runningFile, { force: true });
  if (codes.some((c) => c !== 0)) fail(`e2e: ${E2E_SCRIPTS.map((s, i) => `${s} exit ${String(codes[i])}`).join(', ')}`);
}

const step = process.argv[2];
if (step === 'prepare') await prepare();
else if (step === 'browsers') browsers();
else if (step === 'e2e') await e2e();
else fail(`unknown step ${String(step)}: prepare | browsers | e2e`);
