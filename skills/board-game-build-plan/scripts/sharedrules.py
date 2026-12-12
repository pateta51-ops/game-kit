#!/usr/bin/env python3
"""Shared rules check (plan template §4.14).
  matrix <catalogue.json>      icon codes by card family
  owners <plan>                the owner lines for the plan's shared preamble
  check <plan> --catalogue <catalogue.json> | --no-catalogue  [--kit <game-kit folder>] [--pending-ok] [--links-optional]
--no-catalogue: a game with no printed card text. --links-optional: only for a plan whose table was written before 7 Dec 2026."""
import sys, re, json, io, os, collections

FIXED = ['free actions available now', 'once-per limits', 'what counts as a visit or a target', 'modified costs', 'opponent gains',
         'lasting effects', 'triggers and their order', 'final scoring', 'hidden information']
COLS = ['quantity (codes)', 'source kinds', 'owner module: write; read', 'owner phase', 'first user', 'kit part', 'combination test', 'bypass test']
LINKS = ['game sheet line', 'build-own row']
EMPTY = ('', '—', '-', 'none')
ticks = lambda s: re.findall(r"`([^`]+)`", s)

def clauses(o, out):
    if isinstance(o, dict):
        if isinstance(o.get('text'), str) and 'family' in o: out.append(o)
        for v in o.values(): clauses(v, out)
    elif isinstance(o, list):
        for v in o: clauses(v, out)
    return out

def matrix(path):
    j = json.load(io.open(path, encoding='utf-8'))
    cs = clauses(j, [])
    cs = [c for c in cs if '#' in str(c.get('id', ''))] or cs
    m = collections.defaultdict(set)
    for c in cs:
        for code in re.findall(r"\{([a-z0-9:-]+)\}", c['text']): m[code].add(str(c['family']).split(' / ')[0])
    return m, len(cs), j

def tables(text):
    lines, out, fence, i = text.splitlines(), [], 0, 0
    keep = []
    for l in lines:
        f = re.match(r"\s*(`{3,})", l)
        if f:
            if not fence: fence = len(f.group(1))
            elif len(f.group(1)) >= fence and l.strip() == f.group(1): fence = 0
            keep.append('')
        else: keep.append('' if fence else l)
    cells = lambda l: [c.strip() for c in re.split(r"(?<!\\)\|", l.strip().strip('|'))]
    while i < len(keep) - 1:
        if keep[i].startswith('|') and re.match(r"\|\s*:?-", keep[i + 1]):
            hdr, rows, j = [c.lower() for c in cells(keep[i])], [], i + 2
            while j < len(keep) and keep[j].startswith('|'): rows.append(cells(keep[j])); j += 1
            out.append((hdr, rows)); i = j
        else: i += 1
    return out

def find(T, test): return next(((h, r) for h, r in T if h and test(h)), (None, []))

def shared(T): return find(T, lambda h: h[0].startswith('quantity') and 'bypass test' in h)

def batches(T):
    h, rows = find(T, lambda h: h[0] == 'batch' and any('depends on' in c for c in h) and any('phase' in c for c in h))
    order, deps, ph2b = [], {}, {}
    if h:
        pi, di = next(i for i, c in enumerate(h) if 'phase' in c), next(i for i, c in enumerate(h) if 'depends on' in c)
        for r in rows:
            if len(r) <= max(pi, di): continue
            b = r[0].strip('`* ')
            order.append(b)
            deps[b] = set(re.findall(r"\b([A-Z]+\d+[a-z]?)\b", r[di]))
            for p in re.split(r"[,\s]+", r[pi]):
                if p.strip('`*.'): ph2b.setdefault(p.strip('`*.'), b)
    return h, order, deps, ph2b

def chain(b, deps, seen=None):
    seen = seen if seen is not None else set()
    for d in deps.get(b, ()):
        if d not in seen: seen.add(d); chain(d, deps, seen)
    return seen

def block(text, kind, name):
    m = re.search(r"^#### " + kind + " " + re.escape(name) + r"(?!\w).*?(?=^#{1,4} |\Z)", text, re.M | re.S)
    return m.group(0) if m else None

def owner(cell):
    m = re.match(r"(.*?):(.*?);(.*)$", cell, re.S)
    return (ticks(m.group(1)), ticks(m.group(2)), ticks(m.group(3))) if m else ([], [], [])

def kit_components(kit):
    root = os.path.join(kit, 'components') if os.path.isdir(os.path.join(kit, 'components')) else kit
    return {d: os.path.join(root, d) for d in os.listdir(root) if os.path.isdir(os.path.join(root, d)) and (root != kit or os.path.isfile(os.path.join(root, d, 'component.json')))}

def has_export(path, name, cache={}):
    if path not in cache:
        s = []
        for d, _, fs in os.walk(path):
            if 'node_modules' in d: continue
            for f in fs:
                if f.endswith(('.ts', '.tsx', '.mjs', '.js', '.py', '.md')): s.append(io.open(os.path.join(d, f), encoding='utf-8', errors='ignore').read())
        cache[path] = '\n'.join(s)
    return re.search(r"\b" + re.escape(name) + r"\b", cache[path]) is not None

def live(rows):
    return [r for r in rows if not r.get('owner module: write; read', '').lower().startswith(('not in this game', 'pending'))]

def owners(plan):
    t = io.open(plan, encoding='utf-8').read()
    hdr, raw = shared(tables(t))
    for r in live([dict(zip(hdr or [], x)) for x in raw]):
        print('  ' + re.split(r"[`({]", r.get('quantity (codes)', ''))[0].strip() + ': ' + r.get('owner module: write; read', ''))
    return 0

def check(plan, cat, kit, pending_ok, loose, no_cat):
    t = io.open(plan, encoding='utf-8').read()
    T = tables(t)
    probs = []
    P = probs.append
    hdr, raw = shared(T)
    if not hdr:
        P('no Shared rules table (first header cell "Quantity (codes)", with "Bypass test"; template §4.14)')
        raw = []
    for c in COLS + ([] if loose else LINKS):
        if hdr and c not in hdr: P(f'the table has no "{c}" column (template §4.14' + ('; a plan whose table was written before 7 Dec 2026 passes --links-optional)' if c in LINKS else ')'))
    for x in raw:
        if len(x) != len(hdr): P(f'{x[0][:50]}: {len(x)} cells, the header has {len(hdr)}')
    rows = [dict(zip(hdr or [], x)) for x in raw]
    bh, order, deps, ph2b = batches(T)
    if not bh: P('no batch table (header "Batch | Phases | ... | Depends on"; §11.4)')
    sheet = find(T, lambda h: h[0] == 'game sheet line')[1]
    bown = find(T, lambda h: 'what the game builds' in h[0])[1]
    comps = kit_components(kit) if kit else None
    pre = re.search(r"^#{2,4} [^\n]*Shared preamble.*?(?=^#{1,4} |\Z)", t, re.M | re.S)
    if not loose:
        if comps is None: P('pass --kit <game-kit folder>: the kit part cells and the game sheet lines are checked against it')
        if not sheet: P('no game sheet table (first header cell "Game sheet line"; §4.11)')
        if not bown: P('no build-own table (first header cell "What the game builds"; §4.11)')
        if not pre: P('no "Shared preamble" section (§11.2)')
    named = ' '.join(r.get('quantity (codes)', '') for r in rows)
    seen = set()
    for r in rows:
        qf = r.get('quantity (codes)', '?')
        q = qf[:50]
        own = r.get('owner module: write; read', '')
        title = next((f for f in FIXED if qf.lower().lstrip('*` ').startswith(f)), None)
        if title: seen.add(title)
        if own.lower().startswith('not in this game'):
            if not title: P(f'{q}: only the nine fixed rows may say "not in this game"')
            elif len(re.findall(r"\w+", own.partition(':')[2])) < 6: P(f'{q}: "not in this game" gives no reason of six words or more')
            continue
        if own.lower().startswith('pending'):
            if not pending_ok: P(f'{q}: owner pending ({own})')
            continue
        mods, wr, rd = owner(own)
        if not (mods and wr and rd): P(f'{q}: owner needs `module`: `write function`; `read function`')
        ct, by = r.get('combination test', ''), r.get('bypass test', '')
        tfile = [x for x in ticks(ct) if 'test' in x.lower()][:1]
        if not tfile: P(f'{q}: the combination test names no test file in backticks')
        byn = []
        if by.lower() in EMPTY or len(by.split()) < 2: P(f'{q}: no bypass test')
        elif not loose:
            byn = [x for x in ticks(by) if x != 'owners.json']
            if by.lower().startswith('spy'):
                if not [x for x in byn if 'test' in x.lower()]: P(f'{q}: the spy bypass test names no test file in backticks')
            elif 'owners.json' not in by or not byn: P(f'{q}: the bypass test names its entry as `owners.json` `<id>`, or a spy test as spy: `<test file>`')
            byn = byn[:1]
        ph, fu = r.get('owner phase', '').strip('` '), r.get('first user', '').strip('` ')
        ob = ph2b.get(ph)
        if bh and not ob: P(f'{q}: owner phase {ph!r} is in no batch of §11.4')
        if bh and fu not in order: P(f'{q}: first user {fu!r} is not a batch id of §11.4 (the cell holds the id and nothing else)')
        elif ob and ob not in chain(fu, deps): P(f'{q}: owner batch {ob} is not before {fu} in its dependency chain')
        blk = block(t, 'Phase', ph)
        if blk is None: P(f'{q}: no "#### Phase {ph}" block')
        else:
            for n in wr + rd + tfile + byn:
                if n.rstrip('()*') not in blk: P(f'{q}: Phase {ph} does not name {n}')
        kp = r.get('kit part', '')
        parts = [x for x in ticks(kp) if re.fullmatch(r"[a-z0-9-]+:[A-Za-z0-9_]+", x)]
        if kp.lower().strip('` ') not in EMPTY[1:] and (not parts or len(parts) != len(ticks(kp))): P(f'{q}: kit part {kp!r} is not `component:export` parts or none')
        mu = re.search(r"^Must use: (.*)$", block(t, 'Batch', ob) or '', re.M) if ob else None
        for part in parts:
            if ob and part not in (mu.group(1) if mu else ''): P(f'{q}: {part} missing from Batch {ob} Must use')
            c, e = part.split(':')
            if comps is not None and c not in comps: P(f'{q}: the kit has no component {c}')
            elif comps is not None and not has_export(comps[c], e): P(f'{q}: kit component {c} has no {e}')
        if loose: continue
        bor, bol = r.get('build-own row', '').strip('` '), ''
        if bor.lower() in EMPTY:
            if any(not m.startswith('kit/') for m in mods): P(f'{q}: the owner is game code and cites no build-own row (its kit searches and the steward\'s verdict live there)')
        else:
            hit = [x for x in bown if x[0].lower().strip('`* ').startswith(bor.lower())]
            if not hit: P(f'{q}: build-own row {bor!r} is not a first cell of the build-own table')
            else: bol = ' | '.join(hit[0])
        gls = [x.strip() for x in r.get('game sheet line', '').split(';') if x.strip().lower() not in EMPTY]
        if not gls: P(f'{q}: no game sheet line')
        for gl in gls:
            hit = [x for x in sheet if x[0].lower().startswith(gl.lower())]
            if not hit: P(f'{q}: {gl!r} is not a line of the game sheet (§4.11)'); continue
            if comps is None: continue
            if all(len(x) > 1 and x[1].lower().startswith('not in this game') for x in hit): P(f'{q}: game sheet line {gl!r} answers "not in this game"'); continue
            miss = [[c for c in ticks(x[2] if len(x) > 2 else '') if c in comps] for x in hit]
            if all(m and not any(c in kp or c in bol for c in m) for m in miss): P(f'{q}: game sheet line {gl!r} names {", ".join(miss[0])}; the kit part cell and the build-own row name none of them')
        if pre:
            for n in wr + rd:
                if n.rstrip('()*') not in pre.group(0): P(f'{q}: the shared preamble does not name {n} (sharedrules.py owners <plan> prints the lines)')
    if not loose and hdr:
        for f in FIXED:
            if f not in seen: P(f'no row for "{f}" (a row whose Quantity cell starts with it; "not in this game: <reason>" in its owner cell when the game has none)')
    if cat:
        m, n, j = matrix(cat)
        if not n: P(f'{cat}: no clause read (each clause needs "text" and "family": cards:catalogue adds the family; stage 5b)')
        for code, fams in sorted(m.items()):
            if len(fams) > 1 and '{' + code + '}' not in named:
                P(f'{{{code}}} comes from {len(fams)} families ({", ".join(sorted(fams))}) and has no Shared rules row')
        if not loose:
            ix = j.get('interactions') if isinstance(j, dict) else None
            cited = set(re.findall(r"IX-\d+", named))
            for a, b in re.findall(r"IX-(\d+)\s*(?:\.\.|to)\s*IX-(\d+)", named): cited |= {f'IX-{i:0{len(a)}d}' for i in range(int(a), int(b) + 1)}
            if not isinstance(ix, list): P(f'{cat}: no "interactions" list (stage 5b)')
            else:
                bad = [e for e in ix if not (isinstance(e, dict) and re.fullmatch(r"IX-\d+", str(e.get('id', ''))) and (e.get('quantity') or e.get('changes')))]
                if bad: P(f'{cat}: {len(bad)} interaction(s) without id "IX-nn" and "quantity" (one group per quantity; stage 5b)')
                for e in ix:
                    if e not in bad and e['id'] not in cited: P(f'{e["id"]} ({str(e.get("quantity") or e.get("changes"))[:40]}) is cited by no Shared rules row')
    elif not no_cat: P('pass --catalogue docs/cards/catalogue.json, or --no-catalogue for a game with no printed card text')
    for p in probs: print('shared-rules:', p)
    print(f'{len(rows)} rows, {len(probs)} problem(s)')
    return 1 if probs else 0

if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    a = sys.argv[1:]
    opt = lambda n: a[a.index(n) + 1] if n in a and a.index(n) + 1 < len(a) else None
    if a[:1] == ['matrix'] and len(a) > 1:
        for code, fams in sorted(matrix(a[1])[0].items(), key=lambda x: -len(x[1])):
            print(f'{{{code}}}\t{len(fams)}\t{", ".join(sorted(fams))}')
        sys.exit(0)
    if a[:1] == ['owners'] and len(a) > 1: sys.exit(owners(a[1]))
    if a[:1] == ['check'] and len(a) > 1:
        sys.exit(check(a[1], opt('--catalogue'), opt('--kit'), '--pending-ok' in a, '--links-optional' in a, '--no-catalogue' in a))
    print(__doc__); sys.exit(2)
