import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const code = /\.(?:[cm]?[jt]s|tsx|jsx)$/;
const test = /(?:^|\/)(?:tests?|__tests__)(?:\/|$)|\.(?:test|spec)\./;
const partName = /^[a-z][a-z0-9-]*$/;
const relative = (root, file) => path.relative(root, file).split(path.sep).join('/');
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const git = (root, ...args) => execFileSync('git', ['-C', root, ...args], {
  encoding: 'utf8', maxBuffer: 32 << 20, stdio: ['ignore', 'pipe', 'pipe'],
});

function snapshot(root, ref) {
  if (!/^v\d+\.\d+\.\d+$/.test(ref)) throw new Error('a release tag is required');
  let commit;
  try { commit = git(root, 'rev-parse', '--verify', `refs/tags/${ref}^{commit}`).trim(); }
  catch { throw new Error(`tag ${ref} is unavailable; fetch the required tags`); }
  const files = new Set(git(root, 'ls-tree', '-r', '-z', commit, '--', 'components').split('\0').flatMap(line => {
    const match = /^100(?:644|755) blob [a-f0-9]+\t(.+)$/.exec(line);
    return match ? [match[1]] : [];
  }));
  const cache = new Map();
  const read = name => {
    if (!cache.has(name)) cache.set(name, git(root, 'show', `${commit}:${name}`));
    return cache.get(name);
  };
  let metadata;
  try { metadata = JSON.parse(read('docs/catalog-notes.json')); }
  catch { throw new Error(`public entry metadata is unreadable at ${ref}`); }
  if (!object(metadata)) throw new Error(`invalid public entry metadata at ${ref}`);
  return { commit, files, read, metadata };
}

function entryPaths(data, component) {
  if (!partName.test(component)) throw new Error('invalid component name');
  const entry = data.metadata[component]?.entry ?? ['index.ts'];
  if (!Array.isArray(entry) || !entry.length || entry.some(name => typeof name !== 'string' ||
    !code.test(name) || test.test(name) || name.split('/').some(p => !p || /^\.{1,2}$/.test(p)) ||
    /[\\:]/.test(name) || path.isAbsolute(name))) throw new Error(`invalid public entry for ${component}`);
  return [...new Set(entry)];
}

function publicSymbols(data, component, entries, installed) {
  const allowed = new Set(), pending = [component];
  while (pending.length) {
    const name = pending.pop();
    if (allowed.has(name)) continue;
    if (!partName.test(name)) throw new Error('invalid component dependency');
    let manifest;
    try { manifest = JSON.parse(data.read(`components/${name}/component.json`)); }
    catch { throw new Error(`component ${name} is unavailable at the required tag`); }
    if (manifest.name !== name || !Array.isArray(manifest.needs) || manifest.needs.some(n => !partName.test(n))) {
      throw new Error(`invalid component manifest for ${name}`);
    }
    allowed.add(name);
    pending.push(...manifest.needs);
  }
  const root = path.resolve(installed ?? '.', `.public-exports-${data.commit}`);
  const options = { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
    allowJs: true, allowImportingTsExtensions: true, strict: true, skipLibCheck: true, types: [] };
  const host = ts.createCompilerHost(options), lib = path.dirname(host.getDefaultLibFileName(options));
  const localName = file => {
    const name = relative(root, path.resolve(file));
    return /^components\//.test(name) && allowed.has(name.split('/')[1]) && !test.test(name) && data.files.has(name) ? name : null;
  };
  const standardLib = file => path.dirname(path.resolve(file)) === lib && /^lib(?:\.[\w.-]+)?\.d\.ts$/.test(path.basename(file));
  const installedFile = name => {
    const file = path.resolve(installed, name.slice('components/'.length));
    const real = fs.realpathSync(file);
    if (/^\.\.\//.test(relative(installed, real)) || path.isAbsolute(relative(installed, real))) throw new Error('installed source escapes kit');
    return real;
  };
  host.fileExists = file => {
    const name = localName(file);
    if (name && installed) { try { return fs.statSync(installedFile(name)).isFile(); } catch { return false; } }
    return name !== null || (standardLib(file) && ts.sys.fileExists(file));
  };
  host.readFile = file => {
    const name = localName(file);
    if (name) {
      try { return installed ? fs.readFileSync(installedFile(name), 'utf8') : data.read(name); }
      catch { return undefined; }
    }
    return standardLib(file) ? ts.sys.readFile(file) : undefined;
  };
  host.getSourceFile = (file, languageVersion) => {
    const text = host.readFile(file);
    return text === undefined ? undefined : ts.createSourceFile(file, text, languageVersion, true);
  };
  host.directoryExists = file => path.resolve(file) === lib || [...data.files].some(name =>
    allowed.has(name.split('/')[1]) && path.join(root, name).startsWith(path.resolve(file) + path.sep));
  host.getDirectories = () => [];
  host.readDirectory = () => [];
  host.realpath = file => file;
  const roots = entries.map(name => path.join(root, 'components', component, name));
  if (roots.some(file => !host.fileExists(file))) throw new Error('a declared public entry is missing or unreadable');
  const program = ts.createProgram(roots, options, host), checker = program.getTypeChecker();
  if (program.getSyntacticDiagnostics().length) throw new Error('public module syntax is invalid');
  const names = new Set(), unresolved = new Set();
  for (const file of roots) {
    const source = program.getSourceFile(file), module = source && checker.getSymbolAtLocation(source);
    if (!module) continue;
    for (const symbol of checker.getExportsOfModule(module)) {
      let target = symbol;
      const seen = new Set();
      while (target.flags & ts.SymbolFlags.Alias && !seen.has(target)) {
        seen.add(target);
        target = checker.getAliasedSymbol(target);
      }
      if (target.declarations?.length && target.declarations.every(d => localName(d.getSourceFile().fileName))) names.add(symbol.name);
      else unresolved.add(symbol.name);
    }
  }
  const diagnostics = program.getSemanticDiagnostics();
  if (diagnostics.some(d => d.code === 2308)) throw new Error('ambiguous public star reexports');
  return { names, unresolved, incomplete: diagnostics.some(d => [2307, 2792].includes(d.code)) };
}

function check(input) {
  const snapshots = new Map(), symbols = new Map();
  const get = ref => {
    if (!snapshots.has(ref)) snapshots.set(ref, snapshot(input.source, ref));
    return snapshots.get(ref);
  };
  let initialError, lock;
  try {
    if (input.installed) {
      lock = JSON.parse(fs.readFileSync(path.join(input.installed, 'kit.lock.json'), 'utf8'));
      if (!object(lock) || !/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(lock.commit ?? '') || !object(lock.components)) throw new Error('invalid installed lock');
    }
    if (!input.source || !fs.existsSync(path.join(input.source, 'components')) ||
      path.resolve(git(input.source, 'rev-parse', '--show-toplevel').trim()) !== path.resolve(input.source)) throw new Error('--kit must name a Git checkout');
    get(input.base);
    if (lock && get(lock.ref).commit !== lock.commit) throw new Error('installed lock commit does not match tag');
  } catch (error) { initialError = error.message; }
  const actual = lock ? `installed ${lock.ref}@${lock.commit}` : input.installed ? 'installed lock unreadable' : 'not installed';
  return input.requests.map(request => {
    const result = { actual, ref: request.ref, component: request.component, export: request.export };
    try {
      if (initialError) throw new Error(initialError);
      const data = get(request.ref), entries = entryPaths(data, request.component);
      const key = `${request.ref}:${request.component}`;
      if (!symbols.has(key)) symbols.set(key, publicSymbols(data, request.component, entries));
      const api = symbols.get(key);
      if (!api.names.has(request.export)) {
        if (api.unresolved.has(request.export) || api.incomplete) throw new Error('public reexport cannot be resolved');
        return { ...result, ok: false, message: `no public export ${request.export} from declared entries ${entries.join(', ')} at ${request.ref}; an unlisted documented sibling needs entry metadata in a new release, not a private-path override` };
      }
      if (lock && lock.ref === request.ref) {
        if (!Object.hasOwn(lock.components, request.component)) return { ...result, ok: false, message: 'component is not installed' };
        const installedKey = `installed:${key}`;
        if (!symbols.has(installedKey)) symbols.set(installedKey, publicSymbols(data, request.component, entries, input.installed));
        const current = symbols.get(installedKey);
        if (!current.names.has(request.export)) {
          if (current.unresolved.has(request.export) || current.incomplete) throw new Error('installed public reexport cannot be resolved');
          return { ...result, ok: false, message: `installed modules have no public export ${request.export}` };
        }
        return { ...result, ok: true, message: 'public export verified in installed modules; source authentication still requires kit check --source' };
      }
      if (lock && !request.planned) return { ...result, ok: false, message: 'installed pin differs without an eligible predecessor upgrade' };
      return { ...result, ok: true, message: request.planned ? 'planned public export verified; upgrade not installed' : 'public export verified at declared tag; installed kit unavailable' };
    } catch (error) { return { ...result, ok: false, message: `unable to verify: ${error.message}` }; }
  });
}

try { process.stdout.write(JSON.stringify(check(JSON.parse(fs.readFileSync(0, 'utf8')))) + '\n'); }
catch { process.stderr.write('public export checker failed\n'); process.exitCode = 1; }
