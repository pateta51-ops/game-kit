# Context size of the calling Antigravity (or Claude Code) session, read from its transcript.
# python ctx.py [limit_k]      -> "context 212k (started 20k, 14 calls), limit 300k: ok" or "...: HAND OVER"
# python ctx.py 0              -> "context 212k (started 20k, 14 calls)": the size alone, for a session with no hand-over mark
#                                 When the context once fell far below its earlier peak (a compaction), a second line follows:
#                                 "COMPACTED 1 time: last drop 412k -> 38k, 9 call(s) ago. ..."
# python ctx.py --subagents    -> starting and current context of this session's subagents
# A Claude Code session also gets an "AUTO-COMPACT OFF in <file>" line when a settings file in reach switches auto-compact off.
import glob, json, os, re, sys

# A compaction replaces the context with a summary, so the next call is far smaller than the peak before it.
# Read from the token counts alone, so it works the same on every harness and needs no hook.
COMPACT_RATIO = 0.6
COMPACT_MIN_DROP = 50_000


def compactions(series):
    """Each (peak, after, index) where the context fell under 60% of its peak so far and by 50k tokens or more."""
    events = []
    peak = 0
    for i, c in enumerate(series):
        if peak and c < peak * COMPACT_RATIO and peak - c >= COMPACT_MIN_DROP:
            events.append((peak, c, i))
            peak = c
        else:
            peak = max(peak, c)
    return events


def compacted_line(series):
    events = compactions(series)
    if not events:
        return ""
    peak, after, i = events[-1]
    times = "1 time" if len(events) == 1 else f"{len(events)} times"
    return (
        f"COMPACTED {times}: last drop {peak // 1000}k -> {after // 1000}k, {len(series) - 1 - i} call(s) ago. "
        'If you have not re-read your start list (SKILL.md, "Read at session start") since then, do it before any action.'
    )


def autocompact_off():
    # Settings files in reach that switch auto-compact off for a Claude Code session started here.
    # A file passed with --settings at launch leaves no trace this script can read.
    home = os.path.abspath(os.path.expanduser("~"))
    files = [("~/.claude.json", os.path.join(home, ".claude.json")), ("~/.claude/settings.json", os.path.join(home, ".claude", "settings.json"))]
    d = os.path.abspath(os.getcwd())
    while True:
        if os.path.normcase(d) != os.path.normcase(home):
            for name in ("settings.json", "settings.local.json"):
                files.append((".claude/" + name, os.path.join(d, ".claude", name)))
        parent = os.path.dirname(d)
        if parent == d or os.path.exists(os.path.join(d, ".git")):
            break
        d = parent
    off = []
    for label, p in files:
        try:
            with open(p, encoding="utf-8", errors="replace") as f:
                data = json.load(f)
        except Exception:
            continue
        if isinstance(data, dict) and data.get("autoCompactEnabled") is False and label not in off:
            off.append(label)
    return off


def autocompact_line():
    off = autocompact_off()
    if not off:
        return ""
    return (
        f"AUTO-COMPACT OFF in {', '.join(off)}: with it off, a full context stops this session instead of summarising it. "
        'Your playbook says what that means for your role.'
    )


def summary(series):
    return (series[0], series[-1], len(series)) if series else (0, 0, 0)


def agy_roots():
    roots = []
    app_dir = os.environ.get("ANTIGRAVITY_APP_DATA_DIR", "").strip()
    if app_dir:
        roots.append(app_dir)
    for rel in (".gemini/antigravity", ".gemini/antigravity-cli", ".gemini/antigravity-ide"):
        p = os.path.expanduser(os.path.join("~", rel))
        if p not in roots:
            roots.append(p)
    return roots


def find_agy_transcript(cid):
    for root in agy_roots():
        p = os.path.join(root, "brain", cid, ".system_generated", "logs", "transcript.jsonl")
        if os.path.isfile(p):
            return p, root
    return None, None


def series_agy(path):
    series = []
    seen = set()
    with open(path, encoding="utf-8", errors="replace") as transcript:
        for line in transcript:
            if '"PLANNER_RESPONSE"' not in line or '"input_tokens"' not in line:
                continue
            try:
                entry = json.loads(line)
            except Exception:
                continue
            if entry.get("type") != "PLANNER_RESPONSE":
                continue
            c = (entry.get("input_tokens") or 0) + (entry.get("cache_read_tokens") or 0)
            key = entry.get("step_index", len(series))
            if c and key not in seen:
                seen.add(key)
                series.append(c)
    return series


def ctxs_agy(path):
    return summary(series_agy(path))


def agy_subagent_ids(path, self_cid):
    ids = []
    seen = {self_cid}
    pat = re.compile(r'\\?"conversationId\\?"\s*:\s*\\?"([0-9a-fA-F-]{36})\\?"')
    with open(path, encoding="utf-8", errors="replace") as transcript:
        for line in transcript:
            if "conversationId" not in line:
                continue
            for m in pat.finditer(line):
                cid = m.group(1)
                if cid not in seen:
                    seen.add(cid)
                    ids.append(cid)
    return ids


def series_claude(path, main_only=False):
    # main_only leaves out a subagent's calls logged in the same file (isSidechain): they are small and would read as a drop.
    series = []
    seen = set()
    with open(path, encoding="utf-8", errors="replace") as transcript:
        for line in transcript:
            if '"usage"' not in line:
                continue
            try:
                entry = json.loads(line)
                m = entry.get("message") or {}
            except Exception:
                continue
            u = m.get("usage") or {}
            c = (u.get("input_tokens") or 0) + (u.get("cache_read_input_tokens") or 0) + (u.get("cache_creation_input_tokens") or 0)
            if c and m.get("id") not in seen:
                seen.add(m.get("id"))
                if not (main_only and entry.get("isSidechain")):
                    series.append(c)
    return series


def ctxs_claude(path):
    return summary(series_claude(path))


def report(series, lim, main_series=None, settings=False):
    a, b, n = summary(series)
    if not n:
        sys.exit("cannot measure: transcript contains no recognized usage entries")
    verdict = f", limit {lim}k: {'HAND OVER' if b >= lim * 1000 else 'ok'}" if lim > 0 else ""
    print(f"context {b // 1000}k (started {a // 1000}k, {n} calls){verdict}")
    note = compacted_line(series if main_series is None else main_series)
    if note:
        print(note)
    if settings:
        warning = autocompact_line()
        if warning:
            print(warning)


def main():
    agy_cid = os.environ.get("ANTIGRAVITY_CONVERSATION_ID", "").strip()
    if agy_cid:
        tpath, root = find_agy_transcript(agy_cid)
        if not tpath:
            sys.exit("cannot measure: ANTIGRAVITY_CONVERSATION_ID is set but its transcript is missing")
        if "--subagents" in sys.argv:
            sub_ids = agy_subagent_ids(tpath, agy_cid)
            sub_files = []
            unreadable = 0
            for sub_id in sub_ids:
                sp = os.path.join(root, "brain", sub_id, ".system_generated", "logs", "transcript.jsonl")
                if os.path.isfile(sp):
                    sub_files.append((sub_id, sp))
                else:
                    unreadable += 1
            sub_files.sort(key=lambda item: os.path.getmtime(item[1]))
            for sub_id, sp in sub_files[-12:]:
                a, b, n = ctxs_agy(sp)
                print(f"{sub_id[:22]} start {a // 1000}k now {b // 1000}k calls {n}")
            if unreadable and not sub_files:
                print(f"found {unreadable} subagent(s) in transcript, but sibling brain logs are not readable in this sandbox (run outside sandbox if needed)")
            return
        lim = int(sys.argv[1]) if len(sys.argv) > 1 else 300
        report(series_agy(tpath), lim)
        return

    claude_sid = os.environ.get("CLAUDE_CODE_SESSION_ID", "").strip()
    root = os.path.expanduser("~/.claude/projects")
    fs = glob.glob(os.path.join(root, "*", claude_sid + ".jsonl")) if claude_sid else []
    if not fs:
        sys.exit("cannot measure: neither ANTIGRAVITY_CONVERSATION_ID nor CLAUDE_CODE_SESSION_ID has a readable transcript")
    if "--subagents" in sys.argv:
        for f in sorted(glob.glob(os.path.join(fs[0][:-6], "subagents", "*.jsonl")), key=os.path.getmtime)[-12:]:
            a, b, n = ctxs_claude(f)
            print(f"{os.path.basename(f)[:22]} start {a // 1000}k now {b // 1000}k calls {n}")
    else:
        lim = int(sys.argv[1]) if len(sys.argv) > 1 else 300
        report(series_claude(fs[0]), lim, series_claude(fs[0], main_only=True), settings=True)


if __name__ == "__main__":
    main()
