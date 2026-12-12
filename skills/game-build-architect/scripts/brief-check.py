#!/usr/bin/env python3
# Read-only preflight. The brief is the complete dispatch text; --agent names its actual definition.
# Usage: brief-check.py BATCH BRIEF [--window TOKENS] [--touches PATHS] [--agent FILE]
#        [--read FILE ...] [--packet] [--packet-manifest FILE]
# --read adds required local reading. A saved manifest is checked by plancheck's existing --packet-check.
# Packet validation is opt-in. Legacy estimates keep their original limited scope.
import argparse, glob, hashlib, json, math, os, re, subprocess, sys
from pathlib import Path

p = argparse.ArgumentParser(description=__doc__)
p.add_argument('batch')
p.add_argument('brief', type=Path)
p.add_argument('--window', type=int, default=0)
p.add_argument('--touches')
p.add_argument('--agent', type=Path)
p.add_argument('--read', type=Path, action='append', default=[])
p.add_argument('--packet', action='store_true', help='opt in to complete packet references and fingerprints')
p.add_argument('--packet-manifest', type=Path)
a = p.parse_args()
fails, notes, unmeasured = [], [], set()
selected, contents = {}, {}
root = Path.cwd().resolve()
plan_path = Path('docs/BUILD_PLAN.md')


def command(*args, allowed=(0,)):
    try:
        r = subprocess.run(args, capture_output=True, text=True, encoding='utf-8', errors='replace')
    except OSError as e:
        fails.append(f'{args[0]} could not run: {e}')
        return ''
    if r.returncode not in allowed:
        detail = [line for line in (r.stderr or r.stdout).strip().splitlines() if line.strip() and not re.match(r'^Node\.js v\d', line.strip())]
        summary = [line for line in detail if not line.startswith('    at ')]
        if summary: detail = summary
        try:
            diagnostics = json.loads(r.stdout).get('diagnostics', [])
            if diagnostics: detail = [d.get('message', '') for d in diagnostics]
        except (ValueError, AttributeError): pass
        fails.append(f'{Path(args[0]).name} {" ".join(str(x) for x in args[1:3])} exited {r.returncode}: ' + ' | '.join(detail[-3:]))
    return r.stdout


def read(path):
    path = path.resolve()
    if path not in contents:
        contents[path] = path.read_text(encoding='utf-8').replace('\r\n', '\n').replace('\r', '\n').split('\n')
    return contents[path]


def add(path, start=1, end=None):
    path = path.resolve()
    lines = read(path)
    end = len(lines) if end is None else end
    if type(start) is not int or type(end) is not int or not 1 <= start <= end <= len(lines):
        raise ValueError(f'invalid reading range {path}:{start}-{end}')
    selected.setdefault(path, []).append((start, end))


BINARY_SUFFIXES = {'.pdf', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.avif', '.svg', '.otf', '.ttf', '.woff', '.woff2', '.mp3', '.ogg', '.wav', '.ico', '.zip'}


def is_binary(path):
    if path.suffix.lower() in BINARY_SUFFIXES:
        return True
    with path.open('rb') as source:
        return b'\0' in source.read(4096)


def extra(path):
    if not path.is_file():
        raise ValueError(f'required file is missing: {path}')
    if is_binary(path):
        unmeasured.add(str(path))
    else:
        try: add(path)
        except UnicodeError: unmeasured.add(str(path))


def legacy_rows(lines):
    # Only for old generators and manual fixes; strict manifests supply the authoritative live row.
    rows, headers, fence = [], [], None
    for line in lines:
        marker = re.match(r'^\s*(`{3,}|~{3,})', line)
        if marker:
            if fence is None: fence = marker[1][0]
            elif marker[1][0] == fence: fence = None
            continue
        if fence or not line.startswith('|'): continue
        cells = [c.strip() for c in line.strip().strip('|').split('|')]
        if cells and cells[0].casefold() == 'batch' and any(c.casefold() == 'touches' for c in cells):
            headers = cells
        elif headers and cells and cells[0].strip('`* ') == a.batch:
            rows.append(dict(zip(headers, cells)))
    return rows


def cell(row, key, default=''):
    return next((v for k, v in row.items() if k.casefold() == key.casefold()), default)


def operative_lines(text):
    # Orders in comments, quotations or fenced examples are not dispatch instructions.
    text = re.sub(r'<!--.*?(?:-->|$)', '', text, flags=re.S)
    fence = None
    for line in text.splitlines():
        marker = re.match(r'^\s*(`{3,}|~{3,})(.*)$', line)
        if marker:
            if fence is None: fence = (marker[1][0], len(marker[1]))
            elif marker[1][0] == fence[0] and len(marker[1]) >= fence[1] and not marker[2].strip(): fence = None
            continue
        if not fence and not line.lstrip().startswith('>'): yield line


def batch_declarations(lines):
    # Presence-only fallback for old/missing hooks; current hooks own the entry grammar.
    block, level = [], None
    for line in operative_lines('\n'.join(lines)):
        heading = re.match(r'^(#{1,6})\s+', line)
        if level is None:
            title = re.match(r'^(#{1,6})\s+Batch\s+' + re.escape(a.batch) + r'(?![\w.])', line, re.I)
            if title: level = len(title[1])
        elif heading and len(heading[1]) <= level: break
        else: block.append(line)
    return [m[1].replace('`', '').strip() for line in block if (m := re.match(r'^\s*(?:[-*]\s+)?(?:\*\*)?Must use\s*(?:\*\*)?:\s*(?:\*\*)?(.*?)\s*(?:\*\*)?\s*$', line, re.I))]


try:
    if a.window < 0: raise ValueError('--window must be positive when supplied')
    brief = '\n'.join(read(a.brief))
    lines = read(plan_path)
    rows = legacy_rows(lines)
    manual = not rows and a.touches is not None
    row, text, complete = (rows[0] if len(rows) == 1 else {}), '', False
    if command('git', 'branch', '--show-current').strip() != 'main':
        fails.append('main checkout is not on main')
    pc = next((q for q in (Path('kit/plan-checker/plancheck.py'), Path('scripts/plancheck.py')) if q.is_file()), None)
    supports_manifest = pc is not None and '--packet-manifest' in pc.read_text(encoding='utf-8')
    packet = a.packet or a.packet_manifest is not None
    if packet and not supports_manifest:
        raise ValueError('--packet/--packet-manifest requires a checker with packet support')
    if packet:
        args = [sys.executable, str(pc), str(plan_path), '--batch', a.batch, '--packet-manifest']
        if a.packet_manifest: args += ['--packet-check', str(a.packet_manifest)]
        raw = command(*args)
        try:
            m = json.loads(raw)
        except ValueError:
            raise ValueError('plan checker did not return a valid packet manifest')
        if not isinstance(m, dict) or m.get('schemaVersion') != 1 or m.get('batch') != a.batch or m.get('plan') != plan_path.as_posix():
            raise ValueError('packet manifest has the wrong schema, batch or plan')
        if m.get('complete') is not True or m.get('diagnostics') or any(n.get('incomplete') for n in m.get('notes', [])):
            details = [d.get('message', '') for d in m.get('diagnostics', [])]
            raise ValueError('required context is incomplete: ' + '; '.join(details[:3]))
        if not isinstance(m.get('sources'), list) or not isinstance(m.get('material'), list) or not m['material']:
            raise ValueError('packet manifest has no valid source/range inventory')
        sources = {}
        for source in m['sources']:
            name = source['document']
            path = (root / name).resolve()
            if Path(name).is_absolute() or not path.is_relative_to(root):
                raise ValueError(f'packet source is not repository-relative: {name}')
            if hashlib.sha256(path.read_bytes()).hexdigest() != source['sha256']:
                raise ValueError(f'packet source changed: {name}; regenerate it')
            sources[name] = path
        for item in m['material']:
            if item['document'] not in sources: raise ValueError('packet range has no source fingerprint')
            add(sources[item['document']], item['startLine'], item['endLine'])
        for order in m.get('orders', []):
            if order['document'] not in sources: raise ValueError('packet order has no source fingerprint')
            order_lines = read(sources[order['document']])
            text += '\n'.join(order_lines[order['startLine'] - 1:order['endLine']]) + '\n'
        complete = True
        current = m.get('batchRow')
        if isinstance(current, dict) and isinstance(current.get('cells'), dict):
            row = current['cells']
        else:
            notes.append('legacy manifest has no resolved live batch row; scope uses the old table fallback')
        unmeasured.update(m.get('context', {}).get('unmeasuredAttachments', []))
        unmeasured.update(item['document'] for item in m.get('attachments', []))
    elif not manual and pc:
        text = command(sys.executable, str(pc), str(plan_path), '--batch', a.batch)
        notes.append('legacy estimate: required external reading is not fully measured; use --packet only after validating this batch for packet extraction')
    else:
        notes.append('manual/legacy brief: no complete generated reading manifest; use the complete order and supplied reads')
    if not row and not manual:
        fails.append(f'no unique batch row for {a.batch}: use --touches only for a split/fix task')
    touches = a.touches if a.touches is not None else cell(row, 'Touches')
    if not touches or touches.strip() in ('—', '-'):
        fails.append('the batch has no Touches: resolve scope before launch')
    print(f"== {a.batch}: Confidence {cell(row, 'Confidence', '?')} | Gate {cell(row, 'Gate', '?')} | Model {cell(row, 'Model', '?')}")
    print('Touches:', (touches or 'NONE')[:600])
    kit_batch = cell(row, 'Gate').casefold() == 'kit check' or (touches or '').lstrip('`* ').startswith('game-kit:')
    must = [line.strip() for line in operative_lines(brief) if line.strip().startswith('Must use:')]
    if not kit_batch and len(must) != 1:
        fails.append('brief needs exactly one Must use: line')
    if os.environ.get('BATCH_ORDERS_MJS'):
        hook = Path(os.environ['BATCH_ORDERS_MJS']).expanduser()
    else:
        plugin_hook = Path(__file__).resolve().parents[3] / 'hooks' / 'batch-orders.mjs'
        claude_hook = Path('~/.claude/hooks/batch-orders.mjs').expanduser()
        hook = plugin_hook if plugin_hook.is_file() else claude_hook
    declared = batch_declarations(lines)
    if not kit_batch and not manual:
        if not hook.is_file() and any(value.casefold() != 'none' for value in declared):
            fails.append('batch has approved kit orders but batch-orders.mjs is missing')
        elif hook.is_file():
            # Use the supplied hook's exported parser, including wildcard entries and
            # Batch-only scope. Older CLI-only hooks must not be imported for side effects.
            exported = re.search(r'export\s+(?:async\s+)?function\s+checkoutOrders\b|export\s+(?:const|let)\s+checkoutOrders\b', hook.read_text(encoding='utf-8'))
            result, orders = {'legacy': True}, ''
            if exported:
                bridge = "import {pathToFileURL} from 'node:url'; const m=await import(pathToFileURL(process.argv[2]).href); console.log(JSON.stringify({entries:m.checkoutOrders(process.cwd(),process.argv[3])}));"
                before = len(fails)
                raw_orders = command('node', '--input-type=module', '-e', bridge, 'brief-check-bridge', str(hook), a.batch)
                if len(fails) > before:
                    result = {'failed': True}
                else:
                    try:
                        result = json.loads(raw_orders)
                        if not isinstance(result, dict):
                            raise ValueError('not a JSON object')
                    except ValueError:
                        fails.append('batch-orders checkoutOrders bridge returned invalid JSON')
                        result = {'failed': True}
            if result.get('legacy'):
                orders = command('node', str(hook), 'brief', a.batch).strip()
                if any(value.casefold() != 'none' for value in declared) and (not orders or orders.casefold() in ('must use:', 'must use: none')):
                    fails.append('batch-orders brief returned no approved order for a non-none plan requirement')
            elif not result.get('failed'):
                entries = result.get('entries')
                if entries is not None and (not isinstance(entries, list) or any(not isinstance(x, str) for x in entries)):
                    raise ValueError('batch-orders checkoutOrders returned invalid entries')
                orders = 'Must use: ' + ', '.join(entries) if entries else ''
                if any(value.casefold() != 'none' for value in declared) and not orders:
                    fails.append('batch-orders checkoutOrders returned no approved order for a non-none plan requirement')
            if orders and must != [orders]:
                fails.append('Must use: must equal the generated approved order line verbatim')
    if not re.search(r'\b(advisor|second-opinion|review-check)\b', brief, re.I): fails.append('brief has no advisor line')
    if a.window and 'NOTES' not in brief: fails.append('a small-window worker needs a NOTES.md it keeps current')
    if a.window and packet and not a.agent: fails.append('--packet --window needs --agent pointing to the actual worker definition')
    add(a.brief)
    if not complete and text:
        # Legacy extractor text still counts, but cannot establish a full reading bound.
        notes.append(f'legacy extractor adds {len(text)} characters beyond the counted files')
    for path in [a.agent, *a.read, *(q for q in (Path('AGENTS.md'), Path('GEMINI.md'), Path('CLAUDE.md'), Path('docs/SESSION_HANDOFF.md')) if packet and q.is_file())]:
        if path is not None: extra(path)
    # Touches is write scope, not a recursive required-reading list. Count explicitly
    # backticked existing repo text files/globs (exact paths or explicit * globs in
    # packet mode; legacy mode retains its prefix fallback). Skip directories, prose,
    # binary assets and out-of-repo paths.
    touched = set()
    for pattern in re.findall(r'`([\w./*-]+\.\w+|[\w./-]+\*)`', touches or ''):
        for base in ('', 'src/engine/', 'src/'):
            found = glob.glob(base + pattern)
            if not found and not packet and '*' not in pattern:
                found = glob.glob(base + pattern + '*')
            if found:
                for name in found:
                    candidate = Path(name)
                    if not candidate.is_file():
                        continue
                    resolved = candidate.resolve()
                    if resolved.is_relative_to(root) and not is_binary(resolved):
                        touched.add(resolved)
                break
    notes.append('Touches is write scope; directories, binary assets and prose are not expanded into required reading. Supply mandatory files with Read first or --read.')
    selected_sizes = {}
    for path, ranges in selected.items():
        merged = []
        for start, end in sorted(ranges):
            if merged and start <= merged[-1][1] + 1: merged[-1] = (merged[-1][0], max(end, merged[-1][1]))
            else: merged.append((start, end))
        selected_sizes[path] = sum(len('\n'.join(read(path)[start - 1:end])) for start, end in merged)
    for path in touched:
        selected_sizes[path] = max(selected_sizes.get(path, 0), path.stat().st_size)
    size = sum(selected_sizes.values()) + (0 if complete else len(text))
    tok = math.ceil(size / 3.5)
    print(f'== reading: {len(selected_sizes)} text files/ranges, {size} characters, about {tok} tokens (estimate, not measured usage)')
    if unmeasured: notes.append('unmeasured required attachments: ' + ', '.join(sorted(unmeasured)))
    if a.window and unmeasured: fails.append('--window cannot bound unmeasured explicitly required attachments')
    if a.window and tok > a.window / 3: fails.append(f'reading is about {tok} tokens, over a third of a {a.window} window: split the task or use a bigger worker')
    ids = sorted(set(re.findall(r'`(?:[\w./-]+\s)?([A-Za-z_]\w{3,})(?:\(|`)', text + brief)) - {'none', 'true', 'false'})
    print('== code map (definitions today)' + (f'; showing first 40 of {len(ids)} identifiers' if len(ids) > 40 else ''))
    for name in ids[:40]:
        hits = command('git', 'grep', '-n', '-E', rf'(function|const|let|class|type|interface)\s+{name}\b|^\s+{name}(\(|: *\()', '--', 'src', allowed=(0, 1)).strip().splitlines()
        if hits: print(f'{name}: ' + ' ; '.join(h[:110] for h in hits[:3]) + (f' (+{len(hits) - 3})' if len(hits) > 3 else ''))
    for file, n in re.findall(r'`?([\w/]+\.(?:ts|tsx|mjs|js)):(\d+)', brief):
        print(f'check line ref {file}:{n} against the current source (line numbers can be stale)')
except (OSError, UnicodeError, ValueError, KeyError, TypeError, AttributeError) as error:
    fails.append(str(error))
for note in notes: print('NOTE:', note)
print('FAIL: ' + '; '.join(fails) if fails else 'PASS (now run a quick game-reviewer second-opinion / advisor check on the brief file)')
sys.exit(1 if fails else 0)
