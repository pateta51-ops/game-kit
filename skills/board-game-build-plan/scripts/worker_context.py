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
DOCUMENT = re.compile(r"(?<![\w./\\-])(?:[A-Za-z]:[/\\]|(?<!:)[/\\]{1,2})?(?:\.{1,2}[/\\])?(?:[\w.-]+[/\\])*[\w.-]+\.(?i:md|json|jsonl|tsx?|jsx?|mjs|py|ya?ml|txt|csv|css|html|svg|pdf|png|jpe?g|webp)(?![\w-])"
                      r"(?:#(?P<kind>section|rule|scenario|clause|id):(?P<value>[A-Za-z0-9_.#-]+))?|(?<=[`\x22])(?:[A-Za-z]:[/\\]|[/\\]{1,2})?(?:[\w.-]+[/\\])*[\w.-]+(?: [\w.-]+)+\.(?i:md|json|jsonl|tsx?|jsx?|mjs|py|ya?ml|txt|csv|css|html|svg|pdf|png|jpe?g|webp)(?=[`\x22])|(?<=`)(?:[\w.-]+/)+[\w.-]*(?=`)|\bBRIEF\b")
EXPLICIT_FILE = re.compile(r"(?<![\w./\\-])(?:[A-Za-z]:[/\\]|[/\\])?(?:\.{1,2}[/\\])?(?:[\w.-]+[/\\])+[\w.-]+\.[A-Za-z0-9]+(?![\w/\\-])")

def refused(raw: str) -> bool:
    parts = raw.replace('\\', '/')
    return re.match(r'^(?:[A-Za-z]:|/)', parts) is not None or '..' in parts.split('/')

IDENTIFIER = re.compile(r"\b(?:[A-Z][A-Z0-9]*-)+\d+[a-z]?(?![\w-])|\b[A-Za-z][\w-]*#\d+[a-z]?(?![\w#-])|\bD\d+(?![\w-])")
HISTORICAL = re.compile(r"\b(?:historical|superseded|obsolete|nonoperative|deprecated)\b|\bnot operative\b|\bexamples?\b", re.I)
SUPERSEDED = re.compile(r"\b(?:historical|superseded|obsolete|nonoperative|deprecated)\b|\bnot operative\b", re.I)
EMPTY_READ = re.compile(r':\s*(?:\*\*)?\s*(?:none|not applicable)\.?\s*$', re.I)
MEDIA_TYPES = {'.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg',
               '.jpeg': 'image/jpeg', '.webp': 'image/webp'}


def operative_markdown(lines: list[str], visible: list[str]) -> list[str]:
    out, hidden_level = [], None
    for raw, shown in zip(lines, visible):
        heading = re.match(r'^\s*(#{1,6})\s+(.*)', shown)
        if heading:
            level = len(heading[1])
            if hidden_level is not None and level <= hidden_level:
                hidden_level = None
            if hidden_level is None and HISTORICAL.search(heading[2]):
                hidden_level = level
        out.append(' ' * len(shown) if hidden_level is not None or re.match(r'^\s*>', raw) else shown)
    return out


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


def operative_reads(lines: list[str], start: int, end: int, shared: bool, visible_markdown, projection=None):
    source = lines.copy() if shared else lines
    body = source[start:end]
    if shared:
        # The shared order itself may be a text fence; nested examples remain fenced.
        first = next((i for i, line in enumerate(body[1:], 1) if line.strip()), None)
        if first is not None and (opening := re.match(r"^\s*(`{3,}|~{3,})(?:text|md|markdown)?\s*$", body[first])):
            close = next((i for i in range(first + 1, len(body)) if re.fullmatch(rf"\s*{re.escape(opening[1][0])}{{{len(opening[1])},}}\s*", body[i])), None)
            if close is not None:
                source[start + first] = source[start + close] = ''
    if projection is None:
        links = []
        visible, _, _, _ = visible_markdown(source, source_links=links)
        visible = operative_markdown(source, visible)
    else:
        visible, links = projection
    active, reading_list, sentence_read = False, False, False
    for offset in range(start, end):
        raw, shown = source[offset], visible[offset]
        heading = re.match(r"^\s*(#{1,6})\s+(.*)", shown)
        if heading:
            active = False
        if not shown.strip():
            if not raw.strip():
                active = False
            continue
        begins = re.match(r"^\s*(?:[-*]\s*)?(?:\*\*|__)?Read first\b", shown, re.I)
        single = re.match(r"^\s*(?:[-*]\s*)?(?:\*\*|__)?Read(?![\w-])", shown, re.I)
        inline = re.search(r'(?<![\w"\'])\bRead(?![\w-])', shown) if shared and not single else None
        if begins or single or inline:
            active = True
            reading_list = begins is not None or (not inline and re.search(r'[:;,]\s*(?:\*\*)?\s*$', shown) is not None)
            sentence_read = begins is None
        elif active and (heading or raw.lstrip().startswith('**') or
                         (re.match(r'^\s*(?:[-+*]|\d+[.)])\s+', shown) and not reading_list)):
            active = False
        if active:
            first = inline.start() if inline else 0
            text = shown[first:]
            # An executable code span is an instruction to run, not a file-reading list.
            text = re.sub(r'(`+)([^`]+)\1', lambda m: ' ' * len(m[0]) if
                          re.match(r'\s*(?:python[\d.]*|py|node|npm|npx|pnpm|bash|sh|git)\s', m[2])
                          else m[0], text)
            if sentence_read and not reading_list and (stop := re.search(r'[.!?](?=\s|$)', text)):
                text, active = text[:stop.end()], False
            selected_links = [link for link in links if link['line'] == offset and
                              first <= link['column'] <= first + len(text)]
            yield offset, text, selected_links


def parse_references(text: str, origin: dict, add, problem, id_pattern=None, expand_identifiers=None) -> None:
    docs = list(DOCUMENT.finditer(text))
    for path in EXPLICIT_FILE.finditer(text):
        if not any(doc.start() <= path.start() and path.end() <= doc.end() for doc in docs):
            problem('unsupported-source', f"unsupported required source {path[0]}; name a supported readable source or an explicit separate attachment", origin)
    sections = [m for m in SECTIONS.finditer(text) if not any(d.start() <= m.start() < d.end() for d in docs)]
    expanded = list(id_pattern.finditer(text)) if id_pattern is not None else []
    identifiers = expanded + [m for m in IDENTIFIER.finditer(text)
                              if not any(m.start() < other.end() and m.end() > other.start() for other in expanded)]
    ids = [m for m in identifiers if not any(m.start() < d.end() and m.end() > d.start() for d in docs + sections)]
    tokens = sorted([(m.start(), 'document', m) for m in docs] + [(m.start(), 'section', m) for m in sections] + [(m.start(), 'id', m) for m in ids])
    if not tokens and re.search(r'\bread first\b', text, re.I) and not EMPTY_READ.search(text):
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
        if ((kind == 'document' and (match.group('kind') or text[match.end():].startswith('#')))
                or kind in ('id', 'section')) and re.match(r'[\w/\\#?&=+%@-]|:(?=\S)|\.(?=[\w/\\#])', text[match.end():]):
            problem('ambiguous', f"unsupported selector suffix after {match[0]}; name its exact selector explicitly", here)
            pending = None
            previous_end = match.end()
            continue
        if kind == 'document':
            if pending:
                add(pending, 'file', '', pending_origin)
                if re.search(r"\bor\b", between, re.I):
                    problem('ambiguous', f"ambiguous alternative documents near {match[0]}; name the required source", here)
            if re.search(r'\b(?:sections?|chapters?)\s+(?:of|in|from)\s*[`"]?$', between, re.I):
                problem('unresolved-read', f"name the required sections of {match[0]} explicitly", here)
                current, pending, previous_end = None, None, match.end()
                continue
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
            if match.re is id_pattern and match[5] is not None and (int(match[5]) < int(match[3]) or int(match[5]) - int(match[3]) > 1000):
                problem('ambiguous', f"invalid or oversized identifier range {value}; name its required IDs explicitly", here)
            elif re.match(r'\s*(?:[-–…/]|\b(?:to|through)\b)\s*(?:[A-Za-z][\w-]*[#-])?\d', text[match.end():]):
                problem('ambiguous', f"unsupported identifier range after {value}; name its required IDs explicitly", here)
            else:
                values = (expand_identifiers(value) if expand_identifiers is not None else []) or [value]
                for selected in values:
                    add(current, 'scenario' if selected.startswith('SC-') else 'clause' if '#' in selected else 'rule', selected, here)
            pending = None
        previous_end = match.end()
    if pending:
        add(pending, 'file', '', pending_origin)


def build_context(path: Path, lines: list[str], bid: str, blocks: list[dict], visible_markdown, headings,
                  *, batch_row=None, selection_errors=(), id_pattern=None, expand_identifiers=None,
                  extra_sources=()) -> dict:
    path = path.resolve()
    root = next((parent for parent in path.parents if (parent / '.git').exists() or (parent / 'package.json').is_file() or (parent / 'kit/kit.lock.json').is_file()), path.parent.parent.parent if path.parent.name == 'plan' and path.parent.parent.name == 'docs' else path.parent.parent if path.parent.name == 'docs' else path.parent)
    plan = path.relative_to(root).as_posix()
    diagnostics, references, docs = [], {}, {}
    material, pending_references, notes, attachments, folder_ok = [], [], [], [], set()
    projected, _, unclosed, _ = visible_markdown(lines, source_links=[])
    qualified = {}
    for shown in operative_markdown(lines, projected):
        if not shown.strip():
            continue
        for match in DOCUMENT.finditer(shown):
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
                if file.suffix.lower() in MEDIA_TYPES:
                    docs[label] = {'document': label, 'sha256': digest(raw), 'mediaType': MEDIA_TYPES[file.suffix.lower()]}
                    return docs[label]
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

    read_rows, read_projections = set(), {}

    def read_directives(doc, start, end, origin, shared=False):
        groups = []
        projection = None
        if not shared:
            if doc['document'] not in read_projections:
                links = []
                shown, _, _, _ = visible_markdown(doc['lines'], source_links=links)
                read_projections[doc['document']] = (operative_markdown(doc['lines'], shown), links)
            projection = read_projections[doc['document']]
        for row, text, links in operative_reads(doc['lines'], start, end, shared, visible_markdown, projection):
            for link in links:
                destination = link['destination']
                token = '`' + destination + '`' if destination else ''
                matched = DOCUMENT.search(token)
                if not destination or matched is None or matched.span() != (1, len(token) - 1):
                    problem('unresolved-link', f"required link {link['label']!r} has no supported explicit source destination" +
                            (f": {destination}" if destination else ''), {**origin, 'line': row + 1})
            if doc['document'] == plan:
                read_rows.add(row)
            if groups and row == groups[-1][-1][0] + 1 and not re.search(r'\bread first\b', text, re.I):
                groups[-1].append((row, text))
            else:
                groups.append([(row, text)])
        for group in groups:
            parse_references('\n'.join(text for _, text in group), {**origin, 'line': group[0][0] + 1}, add, problem,
                             id_pattern, expand_identifiers)
        return ['\n'.join(text for _, text in group) for group in groups]

    load(path)
    if unclosed:
        problem('syntax', f"required source {plan} has an unclosed code fence")
    if plan in docs and (extra_sources or docs[plan].get('lines') != lines):
        docs[plan]['lines'] = lines
        docs[plan]['visible'] = projected
        docs[plan]['headings'] = headings(projected, lines)
        docs[plan]['sha256'] = digest('\n'.join(lines).encode('utf-8'))
    for extra in extra_sources:
        src_file = Path(extra).resolve()
        if not src_file.is_relative_to(root) or not src_file.is_file():
            continue
        label = src_file.relative_to(root).as_posix()
        if src_file.suffix.lower() == '.json':
            if label not in docs:
                try:
                    docs[label] = {'document': label, 'sha256': digest(src_file.read_bytes())}
                except OSError:
                    problem('source', f"required source {label} is not readable")
        elif load(src_file) is None:
            problem('source', f"required source {label} is not readable UTF-8")
    for error in selection_errors:
        problem(error['code'], error['message'])
    for block in blocks:
        origin = {'document': plan, 'batch': bid, 'scope': block['kind'], 'name': block['name'], 'line': block['start'] + 1}
        if 'missing' in block:
            problem('missing-phase', block['missing'], origin)
            continue
        material.append({'document': plan, 'startLine': block['start'] + 1, 'endLine': block['end'], 'origins': [origin]})
        found = read_directives(docs[plan], block['start'], block['end'], origin, block['kind'] == 'preamble')
        if (block['kind'] == 'preamble' and found and not all(EMPTY_READ.search(text) for text in found)
                and not any(o['scope'] == 'preamble' and o['name'] == block['name'] for r in references.values() for o in r['origins'])):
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

    def superseded_at(doc, row):
        parents = []
        for line, level, title in doc['headings']:
            if line > row:
                break
            while parents and parents[-1][0] >= level:
                parents.pop()
            parents.append((level, title))
        return next((title for _, title in parents if SUPERSEDED.search(title)), None)

    for ref in pending_references:
        doc = docs.get(ref['document'])
        if doc is None:
            continue
        kind, value = ref['selector']['kind'], ref['selector']['value']
        if 'mediaType' in doc:
            if kind != 'file':
                problem('selector', f"required attachment {ref['document']} has no text selectors", ref['origins'][0])
            else:
                attachments.append({**doc, 'required': True, 'origins': ref['origins']})
            continue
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
            if retired := superseded_at(doc, heads[k][0]):
                problem('superseded', f"required section {ref['document']} §{value} is under historical or superseded heading {retired!r}", ref['origins'][0])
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
                if re.match(rf"^\s*(?:[-*]\s*)?\*\*{escaped}\*\*", shown):
                    rows.add(row)
                if shown.lstrip().startswith('|'):
                    first = shown.strip().strip('|').split('|')[0].strip().strip('`*')
                    if first == value:
                        rows.add(row)
            if len(rows) != 1:
                problem('ambiguous' if rows else 'missing-id', f"{'ambiguous' if rows else 'missing'} required {kind} {value} in {ref['document']}", ref['origins'][0])
                continue
            a = next(iter(rows))
            if retired := superseded_at(doc, a):
                problem('superseded', f"required {kind} {value} in {ref['document']} is under historical or superseded heading {retired!r}", ref['origins'][0])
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
            'batchRow': {'document': plan, **batch_row} if batch_row is not None else None,
            'attachments': attachments,
            'orders': [{'document': plan, 'scope': block['kind'], 'name': block['name'], 'startLine': block['start'] + 1, 'endLine': block['end']} for block in blocks if 'missing' not in block],
            'sources': [{key: doc[key] for key in ('document', 'sha256')} for _, doc in sorted(docs.items())],
            'references': list(references.values()), 'material': merged, 'diagnostics': diagnostics, 'notes': notes,
            'context': {'characters': characters, 'utf8Bytes': sum(len(item['text'].encode('utf-8')) for item in merged),
                        'unmeasuredAttachments': [item['document'] for item in attachments],
                        'estimatedTokens': {'min': math.ceil(characters / 4.5), 'max': math.ceil(characters / 3.5), 'method': 'text only; 3.5–4.5 characters/token; not measured usage'}}}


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
        attachment = next((item for item in context['attachments'] if item['document'] == ref['document']), None)
        if attachment:
            print(f"{ref['document']}: mandatory attachment ({attachment['mediaType']}; SHA-256 {attachment['sha256']}); view separately, context cost unmeasured")
        elif Path(ref['document']).name == 'BRIEF.md' and kind == 'section':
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
    if context['attachments']:
        out.append('## Mandatory attachments\n\nOpen or attach these sources separately. Their fingerprints confirm the selected files; they do not prove viewing, and their context cost is not included in the text estimate.')
        for item in context['attachments']:
            out.append(f"- {item['document']} ({item['mediaType']}; SHA-256 {item['sha256']})")
    for item in context['material']:
        out.extend([f"## Source: {item['document']} lines {item['startLine']}–{item['endLine']}", item['text']])
    return '\n\n'.join(out) + '\n'
