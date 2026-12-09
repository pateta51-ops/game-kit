"""Source-qualified, exact-text worker reading selections. No inferred rule summaries."""
from __future__ import annotations

import hashlib
import json
import math
import re
from pathlib import Path


NUMBER = r"\d+(?:\.\d+)*"
RANGE = r"(?:[-–…]|\b(?:to|through)\b)"
TERM = rf"{NUMBER}(?:\s*{RANGE}\s*§?\s*{NUMBER})?"
SECTIONS = re.compile(rf"§{{1,2}}\s*{TERM}(?:\s*(?:,\s*(?:and\s+)?|and\s+)§*\s*{TERM})*")
DOCUMENT = re.compile(r"(?<![\w./\\-])(?:[A-Za-z]:[/\\]|(?<!:)[/\\]{1,2})?(?:\.{1,2}[/\\])?(?:[\w.-]+[/\\])*[\w.-]+\.(?i:md|json|jsonl|tsx?|jsx?|mjs|py|ya?ml|txt|csv|css|html|svg|pdf|png|jpe?g|webp)"
                      r"(?:#(?P<kind>section|rule|scenario|clause|id):(?P<value>[A-Za-z0-9_.#-]+))?|(?<=[`\x22])(?:[A-Za-z]:[/\\]|[/\\]{1,2})?(?:[\w.-]+[/\\])*[\w.-]+(?: [\w.-]+)+\.(?i:md|json|jsonl|tsx?|jsx?|mjs|py|ya?ml|txt|csv|css|html|svg|pdf|png|jpe?g|webp)(?=[`\x22])|(?<=`)(?:[\w.-]+/)+[\w.-]*(?=`)|\bBRIEF\b")

def refused(raw: str) -> bool:
    parts = raw.replace('\\', '/')
    return re.match(r'^(?:[A-Za-z]:|/)', parts) is not None or '..' in parts.split('/')

IDENTIFIER = re.compile(r"\b(?:[A-Z][A-Z0-9]*-)+\d+[a-z]?(?![\w-])|\b[A-Za-z][\w-]*#\d+[a-z]?(?![\w#-])")
HISTORICAL = re.compile(r"\b(?:historical|superseded|obsolete|nonoperative|deprecated)\b|\bnot operative\b|\bexamples?\b", re.I)
SUPERSEDED = re.compile(r"\b(?:historical|superseded|obsolete|nonoperative|deprecated)\b|\bnot operative\b", re.I)


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def section_number(text: str) -> str | None:
    match = re.match(r"§?\s*(\d+(?:\.\d+)*)(?:\.)?(?=\s|$|[—–:-])", text)
    return match[1] if match else None


def section_values(text: str) -> list[str]:
    out = []
    for match in re.finditer(rf"({NUMBER})(?:\s*{RANGE}\s*§?\s*({NUMBER}))?", text):
        start, end = match[1], match[2]
        if end is None:
            out.append(start)
            continue
        a, b = start.split('.'), end.split('.')
        if len(b) == 1 and len(a) > 1:
            b = a[:-1] + b
        if a[:-1] != b[:-1] or int(a[-1]) > int(b[-1]) or int(b[-1]) - int(a[-1]) > 1000:
            raise ValueError(f"ambiguous or invalid section range {start}–{end}; name each section explicitly")
        out.extend('.'.join(a[:-1] + [str(n)]) for n in range(int(a[-1]), int(b[-1]) + 1))
    return out


def operative_reads(lines: list[str], start: int, end: int, shared: bool, visible_markdown):
    body = lines[start:end].copy()
    if shared:
        # The shared order itself may be a text fence; nested examples remain fenced.
        first = next((i for i, line in enumerate(body[1:], 1) if line.strip()), None)
        if first is not None and (opening := re.match(r"^\s*(`{3,}|~{3,})(?:text|md|markdown)?\s*$", body[first])):
            close = next((i for i in range(first + 1, len(body)) if re.fullmatch(rf"\s*{re.escape(opening[1][0])}{{{len(opening[1])},}}\s*", body[i])), None)
            if close is not None:
                body[first] = body[close] = ''
    visible, _, _, _ = visible_markdown(body)
    active, hidden_level = False, None
    for offset, (raw, shown) in enumerate(zip(body, visible)):
        heading = re.match(r"^\s*(#{1,6})\s+(.*)", shown)
        if heading:
            level = len(heading[1])
            if hidden_level is not None and level <= hidden_level:
                hidden_level = None
            if HISTORICAL.search(heading[2]):
                hidden_level = level
            active = False
        if hidden_level is not None or not shown.strip() or re.match(r"^\s*>", raw):
            if not raw.strip():
                active = False
            continue
        begins = re.match(r"^\s*(?:[-*]\s*)?(?:\*\*|__)?Read first\b", shown, re.I)
        single = re.match(r"^\s*(?:[-*]\s*)?(?:\*\*|__)?Read\b", shown)
        if begins:
            active = True
        elif active and (heading or raw.lstrip().startswith('**')):
            active = False
        if active or single:
            yield start + offset, raw
        elif shared and (inline := re.search(r"\bRead\b", shown)):
            yield start + offset, raw[inline.start():]


def parse_references(text: str, origin: dict, add, problem) -> None:
    docs = list(DOCUMENT.finditer(text))
    sections = [m for m in SECTIONS.finditer(text) if not any(d.start() <= m.start() < d.end() for d in docs)]
    ids = [m for m in IDENTIFIER.finditer(text) if not any(m.start() < d.end() and m.end() > d.start() for d in docs + sections)]
    tokens = sorted([(m.start(), 'document', m) for m in docs] + [(m.start(), 'section', m) for m in sections] + [(m.start(), 'id', m) for m in ids])
    if not tokens and re.search(r'\bread first\b', text, re.I) and not re.search(r':\s*(?:\*\*)?\s*(?:none|not applicable)\.?\s*$', text, re.I):
        problem('unresolved-read', 'Read first has no explicit document, section or identifier; name its required sources', origin)
    current, pending, pending_origin, previous_end, skipped = None, None, origin, 0, set()
    for index, (_, kind, match) in enumerate(tokens):
        if index in skipped:
            continue
        here = {**origin, 'line': origin['line'] + text[:match.start()].count('\n')}
        between = text[previous_end:match.start()]
        if re.search(r"[.;!?](?:\s|$)", between):
            if pending:
                add(pending, 'file', '', pending_origin)
                pending = None
            current = None
        if kind == 'document' and refused(match[0].split('#', 1)[0]):
            if pending:
                add(pending, 'file', '', pending_origin)
            problem('source', f"source {match[0].split('#', 1)[0]} must be repository-relative", here)
            current, pending, previous_end = None, None, match.end()
            continue
        if kind == 'document':
            if pending:
                add(pending, 'file', '', pending_origin)
                if re.search(r"\bor\b", between, re.I):
                    problem('ambiguous', f"ambiguous alternative documents near {match[0]}; name the required source", here)
            token = match[0]
            current = 'BRIEF.md' if token == 'BRIEF' else token.split('#', 1)[0].replace('\\', '/')
            pending, pending_origin = current, here
            if match.group('kind'):
                add(current, match['kind'], match['value'].rstrip('.'), here)
                pending = None
        else:
            if pending and not re.fullmatch(r'[\s`*_:\-]*(?:(?:sections?|chapters?|rules?|scenarios?|clauses?)\s*)?', between, re.I):
                add(pending, 'file', '', pending_origin)
                if not re.search(r'[A-Za-z]', between):
                    problem('ambiguous', f"ambiguous document scope before {match[0]}; place a qualified document directly before its selector", here)
                current, pending = None, None
        if kind == 'section':
            if index + 1 < len(tokens) and tokens[index + 1][1] == 'document':
                after = tokens[index + 1][2]
                if text[match.end():after.start()].strip(' \t\n(`') in ('of', 'in', 'from'):
                    current = 'BRIEF.md' if after[0] == 'BRIEF' else after[0].split('#', 1)[0]
                    skipped.add(index + 1)
            try:
                for value in section_values(match[0]):
                    add(current, 'section', value, here)
            except ValueError as error:
                problem('ambiguous', str(error), here)
            pending = None
        elif kind == 'id':
            value = match[0]
            add(current, 'scenario' if value.startswith('SC-') else 'clause' if '#' in value else 'rule', value, here)
            pending = None
        previous_end = match.end()
    if pending:
        add(pending, 'file', '', pending_origin)


def build_context(path: Path, lines: list[str], bid: str, blocks: list[dict], visible_markdown, headings) -> dict:
    path = path.resolve()
    root = next((parent for parent in path.parents if (parent / '.git').exists() or (parent / 'package.json').is_file() or (parent / 'kit/kit.lock.json').is_file()), path.parent.parent if path.parent.name == 'docs' else path.parent)
    plan = path.relative_to(root).as_posix()
    diagnostics, references, docs = [], {}, {}
    material, pending_references, notes, folder_ok = [], [], [], set()
    projected, _, _, _ = visible_markdown(lines)
    qualified = {}
    hidden_level = None
    for raw, shown in zip(lines, projected):
        heading = re.match(r'^\s*(#{1,6})\s+(.*)', shown)
        if heading:
            level = len(heading[1])
            if hidden_level is not None and level <= hidden_level:
                hidden_level = None
            if HISTORICAL.search(heading[2]):
                hidden_level = level
        if hidden_level is not None or not shown.strip() or re.match(r'^\s*>', raw):
            continue
        for match in DOCUMENT.finditer(raw):
            name = match[0].split('#', 1)[0].replace('\\', '/')
            if '/' in name and not refused(name):
                qualified.setdefault(Path(name).name, set()).add(name)

    def problem(code: str, message: str, origin: dict | None = None) -> None:
        item = {'code': code, 'message': message}
        if origin:
            item['origin'] = origin
        if item not in diagnostics:
            diagnostics.append(item)

    def load(file: Path):
        label = file.relative_to(root).as_posix()
        if label not in docs:
            try:
                raw = file.read_bytes()
                source = raw.decode('utf-8').replace('\r\n', '\n').replace('\r', '\n').split('\n')
            except (OSError, UnicodeError):
                return None
            shown, _, unclosed, _ = visible_markdown(source)
            if unclosed:
                problem('syntax', f"required source {label} has an unclosed code fence")
            docs[label] = {'document': label, 'sha256': digest(raw), 'lines': source, 'visible': shown, 'headings': headings(shown, source)}
        return docs[label]

    def resolve_document(name: str | None, origin: dict):
        if name is None:
            return origin['document'], root / origin['document']
        candidate = Path(name)
        if name.endswith('/') and not candidate.is_absolute() and '..' not in candidate.parts:
            if (root / candidate).is_dir():
                folder_ok.add(name)
                return name, None
            problem('missing-source', f"required folder {name} is missing", origin)
            return name, None
        if candidate.is_absolute() or '..' in candidate.parts:
            problem('source', f"source {name} must be repository-relative", origin)
            return name, None
        declared_names = sorted(qualified.get(name, [])) if len(candidate.parts) == 1 else []
        if len(declared_names) > 1:
            problem('ambiguous', f"ambiguous source {name}: " + ', '.join(declared_names), origin)
            return name, None
        declared = [root / name for name in declared_names]
        paths = list(dict.fromkeys(p.resolve() for p in [root / candidate, (root / origin['document']).parent / candidate, *declared]))
        paths = [p for p in paths if p.is_relative_to(root)]
        found = [p for p in paths if p.is_file()]
        if len(found) > 1:
            problem('ambiguous', f"ambiguous source {name}: " + ', '.join(p.relative_to(root).as_posix() for p in found), origin)
            return name, None
        if not found and len(candidate.parts) > 1 and any(p.is_dir() for p in paths):
            folder_ok.add(name + '/')
            return name + '/', None
        if not found:
            label = paths[0].relative_to(root).as_posix() if paths else name
            problem('missing-source', f"required source {label} is missing or unreadable", origin)
            return label, None
        return found[0].relative_to(root).as_posix(), found[0]

    def add(name: str | None, kind: str, value: str, origin: dict) -> None:
        label, file = resolve_document(name, origin)
        key = label, kind, value
        if key not in references:
            references[key] = {'document': label, 'selector': {'kind': kind, 'value': value}, 'required': True, 'origins': [], 'ranges': []}
            pending_references.append(references[key])
        ref = references[key]
        if origin not in ref['origins']:
            ref['origins'].append(origin)
        if label in folder_ok and not any(n.get('folder') == label for n in notes):
            notes.append({'folder': label, 'incomplete': True, 'message': f"folder {label} is required reading but is not expanded into the packet; name the files to read", 'origin': origin})
        if file is not None and load(file) is None:
            problem('source', f"required source {label} is not readable UTF-8", origin)

    read_rows = set()

    def read_directives(doc, start, end, origin, shared=False):
        groups = []
        for row, text in operative_reads(doc['lines'], start, end, shared, visible_markdown):
            if doc['document'] == plan:
                read_rows.add(row)
            if groups and row == groups[-1][-1][0] + 1 and not re.search(r'\bread first\b', text, re.I):
                groups[-1].append((row, text))
            else:
                groups.append([(row, text)])
        for group in groups:
            parse_references('\n'.join(text for _, text in group), {**origin, 'line': group[0][0] + 1}, add, problem)
        return len(groups)

    load(path)
    for block in blocks:
        origin = {'document': plan, 'batch': bid, 'scope': block['kind'], 'name': block['name'], 'line': block['start'] + 1}
        if 'missing' in block:
            problem('missing-phase', block['missing'], origin)
            continue
        material.append({'document': plan, 'startLine': block['start'] + 1, 'endLine': block['end'], 'origins': [origin]})
        found = read_directives(docs[plan], block['start'], block['end'], origin, block['kind'] == 'preamble')
        if block['kind'] == 'preamble' and found and not any(o['scope'] == 'preamble' and o['name'] == block['name'] for r in references.values() for o in r['origins']):
            problem('unresolved-read', 'the shared preamble has a Read instruction that names no document, section or identifier; name its required sources', origin)

    for block in blocks:
        if 'missing' in block:
            continue
        for row in range(block['start'], block['end']):
            text = docs[plan]['lines'][row]
            if row in read_rows or not text.strip() or text.lstrip().startswith(('#', '>')):
                continue
            documents = list(DOCUMENT.finditer(text))
            for found in SECTIONS.finditer(text):
                if any(0 <= found.start() - d.end() <= 3 or d.start() <= found.start() < d.end() for d in documents) or re.search(r'BRIEF\s*$', text[:found.start()]):
                    continue
                try:
                    values = section_values(found[0])
                except ValueError:
                    continue
                for value in values:
                    if (plan, 'section', value) not in references and value not in {n.get('section') for n in notes}:
                        notes.append({'section': value, 'message': f"§{value} cited outside a Read instruction, not included", 'origin': {'document': plan, 'batch': bid, 'scope': block['kind'], 'name': block['name'], 'line': row + 1}})

    def span(doc, k):
        heads = doc['headings']
        row, level, _ = heads[k]
        return row, next((line for line, depth, _ in heads[k + 1:] if depth <= level), len(doc['lines']))

    for ref in pending_references:
        doc = docs.get(ref['document'])
        if doc is None:
            continue
        kind, value = ref['selector']['kind'], ref['selector']['value']
        heads, source = doc['headings'], doc['lines']
        spans = []
        if kind == 'file':
            spans.append((0, len(source), 'file', ref['document']))
        elif kind == 'section':
            matches = [k for k, (_, _, text) in enumerate(heads) if section_number(text) == value]
            if len(matches) != 1:
                problem('ambiguous' if matches else 'missing-section', f"{'ambiguous' if matches else 'missing'} required section {ref['document']} §{value}", ref['origins'][0])
                continue
            k = matches[0]
            if SUPERSEDED.search(heads[k][2]):
                problem('superseded', f"required section {ref['document']} §{value} is marked historical or superseded", ref['origins'][0])
            parts = value.split('.')
            for n in range(1, len(parts)):
                parent = '.'.join(parts[:n])
                if (ref['document'], 'section', parent) in references:
                    continue
                parents = [i for i, (_, _, text) in enumerate(heads) if section_number(text) == parent]
                if len(parents) > 1:
                    problem('ambiguous', f"ambiguous parent section {ref['document']} §{parent}", ref['origins'][0])
                elif parents:
                    p = parents[0]
                    if p + 1 < len(heads) and heads[p + 1][1] > heads[p][1]:
                        a, b = heads[p][0], heads[p + 1][0]
                        while b > a + 1 and not source[b - 1].strip():
                            b -= 1
                        if b > a + 1:
                            spans.append((a, b, 'lead', heads[p][2]))
            a, b = span(doc, k)
            spans.append((a, b, 'section', heads[k][2]))
        else:
            escaped = re.escape(value)
            matching_heads = [k for k, (_, _, text) in enumerate(heads) if re.match(rf"(?:\*\*)?{escaped}(?![\w#-])", text)]
            rows = set(heads[k][0] for k in matching_heads)
            for row, shown in enumerate(doc['visible']):
                if re.match(rf"^\s*(?:[-*]\s*)?\*\*{escaped}\*\*", source[row]) and shown.strip():
                    rows.add(row)
                if shown.lstrip().startswith('|'):
                    first = source[row].strip().strip('|').split('|')[0].strip().strip('`*')
                    if first == value:
                        rows.add(row)
            if len(rows) != 1:
                problem('ambiguous' if rows else 'missing-id', f"{'ambiguous' if rows else 'missing'} required {kind} {value} in {ref['document']}", ref['origins'][0])
                continue
            a = next(iter(rows))
            if matching_heads:
                a, b = span(doc, matching_heads[0])
            elif source[a].lstrip().startswith('|'):
                b = a + 1
                top = a
                while top > 0 and source[top - 1].lstrip().startswith('|'):
                    top -= 1
                if top + 1 < a and re.match(r'^\s*\|[\s|:-]+\|\s*$', source[top + 1]):
                    spans.append((top, top + 2, 'table-header', value))
            else:
                b = a + 1
                while b < len(source) and not re.match(r'^\s*(?:#{1,6}\s|(?:[-*]\s*)?\*\*[A-Za-z0-9#-]+\*\*|\|)', source[b]):
                    b += 1
            spans.append((a, b, kind, value))
        for a, b, role, title in spans:
            item = {'startLine': a + 1, 'endLine': b, 'role': role, 'title': title}
            ref['ranges'].append(item)
            material.append({'document': ref['document'], 'startLine': a + 1, 'endLine': b, 'origins': ref['origins']})
            if Path(ref['document']).suffix.lower() in ('.md', '.txt'):
                read_directives(doc, a, b, {'document': ref['document'], 'batch': bid, 'scope': 'reference', 'name': kind + (' ' + value if value else '')})

    merged = []
    for item in sorted(material, key=lambda item: (item['document'], item['startLine'], item['endLine'])):
        if merged and merged[-1]['document'] == item['document'] and item['startLine'] <= merged[-1]['endLine'] + 1:
            merged[-1]['endLine'] = max(merged[-1]['endLine'], item['endLine'])
            for origin in item['origins']:
                if origin not in merged[-1]['origins']:
                    merged[-1]['origins'].append(origin)
        else:
            merged.append({**item, 'origins': list(item['origins'])})
    for item in merged:
        item['text'] = '\n'.join(docs[item['document']]['lines'][item['startLine'] - 1:item['endLine']])
    lock_path = root / 'kit/kit.lock.json'
    kit = None
    if lock_path.is_file():
        lock = load(lock_path)
        try:
            data = json.loads('\n'.join(lock['lines'])) if lock else None
            kit = {'ref': data.get('ref'), 'document': 'kit/kit.lock.json', 'sha256': lock['sha256']} if isinstance(data, dict) else None
            if kit is None:
                raise ValueError()
        except (ValueError, TypeError):
            problem('kit-lock', 'kit/kit.lock.json is not a valid lock object')
    characters = sum(len(item['text']) for item in merged)
    return {'schemaVersion': 1, 'batch': bid, 'plan': plan,
            'generator': {'name': 'plan-checker', 'sha256': digest(Path(__file__).read_bytes() + Path(__file__).with_name('plancheck.py').read_bytes())},
            'kit': kit, 'complete': not diagnostics and not any(n.get('incomplete') for n in notes),
            'orders': [{'document': plan, 'scope': block['kind'], 'name': block['name'], 'startLine': block['start'] + 1, 'endLine': block['end']} for block in blocks if 'missing' not in block],
            'sources': [{key: doc[key] for key in ('document', 'sha256')} for _, doc in sorted(docs.items())],
            'references': list(references.values()), 'material': merged, 'diagnostics': diagnostics, 'notes': notes,
            'context': {'characters': characters, 'utf8Bytes': sum(len(item['text'].encode('utf-8')) for item in merged),
                        'estimatedTokens': {'min': math.ceil(characters / 4.5), 'max': math.ceil(characters / 3.5), 'method': '3.5–4.5 characters/token; not measured usage'}}}


def manifest(context: dict) -> dict:
    return {**context, 'material': [{key: value for key, value in item.items() if key != 'text'} for item in context['material']]}


def validate_packet(context: dict, old: Path) -> None:
    try:
        prior = json.loads(old.read_text(encoding='utf-8'))
        if prior != manifest(context):
            raise ValueError('stale packet: selections, generator or source fingerprints differ; regenerate it')
    except (OSError, ValueError) as error:
        context['diagnostics'].append({'code': 'stale', 'message': str(error)})
        context['complete'] = False


def navigation(context: dict, path: Path) -> None:
    for ref in context['references']:
        if ref['document'] == context['plan']:
            continue
        kind, value = ref['selector']['kind'], ref['selector']['value']
        if Path(ref['document']).name == 'BRIEF.md' and kind == 'section':
            print(f"BRIEF §{value}: section {value} of {ref['document']}")
        elif ref['document'].endswith('/') and any(n.get('folder') == ref['document'] for n in context['notes']):
            print(f"{ref['document']} folder, not expanded")
        else:
            print(f"{ref['document']} {('§' if kind == 'section' else kind + ' ') + value}: " + (', '.join(f"lines {r['startLine']}-{r['endLine']}" for r in ref['ranges']) or 'not resolved'))
    for item in context['diagnostics']:
        origin = item.get('origin', {})
        print(f"NOTE context: {item['message']}" + (f" ({origin['document']}:{origin['line']})" if origin else ''))
    for item in context['notes']:
        print(f"NOTE context: {item['message']} ({item['origin']['document']}:{item['origin']['line']})")
    reads = [ref for ref in context['references'] if ref['document'] == context['plan'] and ref['selector']['kind'] == 'section']
    if reads:
        print(f'"Read first" sections in {path} (Read with these line ranges, or --section N.N):')
        led = set()
        for ref in reads:
            if not ref['ranges']:
                print(f"  §{ref['selector']['value']}: not found or ambiguous")
            for span in ref['ranges']:
                number = section_number(span['title'])
                key = number, span['role']
                if key in led:
                    continue
                led.add(key)
                lead = ' (lead text)' if span['role'] == 'lead' else ''
                print(f"  §{number}{lead}: lines {span['startLine']}-{span['endLine']}  {span['title']}")


def packet_text(context: dict) -> str:
    out = [f"# Worker packet — {context['batch']}", f"Explicit references: {'complete' if context['complete'] else 'INCOMPLETE'}; source excerpts are exact, LF-normalized text."]
    if context['kit']:
        out.append(f"Installed kit: {context['kit']['ref']} ({context['kit']['sha256']}).")
    for item in context['diagnostics']:
        out.append(f"CONTEXT ERROR: {item['message']}")
    for item in context['notes']:
        out.append(f"NOTE context: {item['message']}")
    for item in context['material']:
        out.extend([f"## Source: {item['document']} lines {item['startLine']}–{item['endLine']}", item['text']])
    return '\n\n'.join(out) + '\n'
