#!/usr/bin/env python3
"""Where development time goes: reads the Claude Code session logs and writes step > lane > activity minutes as JSON.

usage: python3 -I scripts/dev/dev_time.py LOG_DIR SESSION_ID OUT.json [--since 2026-12-23T07:00:00Z] [--page OUT.html]

Only timestamps, tool names, command *kinds* and agent titles are read into the output, never command text or replies.
Rules: a tool call runs from its call to its result; time before the next model message with no tool running is model
time; time before a user or system message is waiting and is not counted; a gap over 20 minutes in which no log moved
is a pause (usage limit, reboot, or nothing to do) and is cut out of every lane.
"""
import argparse, collections, datetime as dt, glob, json, os, re

ap = argparse.ArgumentParser()
ap.add_argument("logs"); ap.add_argument("session"); ap.add_argument("out"); ap.add_argument("--since", default="2026-12-23T07:00:00Z"); ap.add_argument("--page")
a = ap.parse_args()
P = lambda s: dt.datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp()
SINCE, PAUSE, LONE = P(a.since), 1200, 900
KINDS = [
    ("Builds and test stacks", r"next build|stack\.sh|round-setup|npm ci|npm install|flow-seed|docker build|build\.sh"),
    ("Browser checks", r"playwright|chromium|\bnode\s+\S+\.(c|m)?js|run\.sh"),
    ("Unit tests", r"pytest|vitest"),
    ("Type and lint checks", r"\btsc\b|eslint|\bruff\b|\bmypy\b|check-design|check:design"),
    ("Waiting on a job", r"\bsleep\s+\d{2,}|tail --pid|\buntil\b|while .*sleep"),
    ("Git and GitHub", r"\bgit\b|\bgh api\b"),
]
FINE = {"tsc (type check)": r"\btsc\b", "eslint": r"eslint", "vitest": r"vitest", "pytest": r"pytest", "next build / stack up": r"next build|stack\.sh",
        "playwright scripts": r"playwright|chromium", "mypy / ruff": r"\bmypy\b|\bruff\b"}

def kind(name, inp):
    if name != "Bash":
        return "Reading and editing files" if name in ("Read", "Edit", "Write", "Grep", "Glob", "NotebookEdit") else "Waiting on a job" if name == "Monitor" else "Other tools"
    c = inp.get("command", "")
    return next((k for k, r in KINDS if re.search(r, c)), "Reading and editing files")

def step(title):
    t = title.lower()
    for s, r in [("Design", r"sprint|ia |ia-|glisse|glass|simplif|r05 builder ds"), ("Fixing CI and browser suites", r"ci-fix|e2e"), ("Performance", r"perf"),
                 ("Testing with personas", r"tester|case bank|last check|re-test"), ("Triage into issues", r"suggester|audit part|file tickets"), ("Roadmap features", r"roadmap (lane|leftover)|^holidays|merge double|link imported"), ("Private data and names", r"real names|invented names"), ("Fixing findings", r"builder|follow-ups|strings|fix|round|leftover|wording"),
                 ("AI setup and upgrades", r"ai chat|next\.js")]:
        if re.search(r, t): return s
    return "Other"

def load(path):
    ev, calls, res, use = [], {}, {}, {}
    for l in open(path, encoding="utf-8"):
        try: o = json.loads(l)
        except ValueError: continue
        if o.get("type") not in ("assistant", "user") or not o.get("timestamp"): continue
        t = P(o["timestamp"]); body = (o.get("message") or {}).get("content"); isres = False
        u = (o.get("message") or {}).get("usage") if o["type"] == "assistant" else None
        if u: use[o["message"].get("id")] = (t, (u.get("input_tokens") or 0) + (u.get("cache_creation_input_tokens") or 0) + (u.get("output_tokens") or 0))
        for b in body if isinstance(body, list) else []:
            if b.get("type") == "tool_use": calls[b["id"]] = (t, b["name"], b.get("input") or {})
            elif b.get("type") == "tool_result": res[b["tool_use_id"]] = t; isres = True
        ev.append((t, "a" if o["type"] == "assistant" else "r" if isres else "u"))
    ev.sort(); return ev, calls, res, use

root = os.path.join(a.logs, a.session)
lanes, stamps = [], []
main = load(root + ".jsonl")
starts = {k: v[0] for k, v in main[1].items()}
lanes.append(("Coordination", "Coordinator (this chat)", main, SINCE))
for m in sorted(glob.glob(root + "/subagents/*.meta.json")):
    d = json.load(open(m)); L = load(m.replace(".meta.json", ".jsonl"))
    lanes.append((step(d["description"]), d["description"], L, starts.get(d.get("toolUseId"), 0)))
for _, _, L, s in lanes: stamps += [t for t, _ in L[0] if t >= max(s, SINCE)]
stamps.sort()
pauses = [(x, y) for x, y in zip(stamps, stamps[1:]) if y - x > PAUSE]
limits = []  # (hit, reset, model-only) from the "You've hit your ... limit, resets ..." errors
for f in [root + ".jsonl"] + glob.glob(root + "/subagents/*.jsonl"):
    for l in open(f, encoding="utf-8"):
        if '"isApiErrorMessage":true' not in l: continue
        g = re.search(r"hit your ([\w-]+) limit · resets (?:(\w{3} \d+), )?(\d+)(?::(\d+))?(am|pm)", l)
        if not g: continue
        t = P(json.loads(l)["timestamp"]); d0 = dt.datetime.fromtimestamp(t, dt.timezone.utc)
        r = d0.replace(hour=int(g[3]) % 12 + 12 * (g[5] == "pm"), minute=int(g[4] or 0), second=0)
        if g[2]:
            q = dt.datetime.strptime(f"{g[2]} {d0.year}", "%b %d %Y"); r = r.replace(month=q.month, day=q.day)
        elif r.timestamp() < t: r += dt.timedelta(days=1)
        limits.append((t, r.timestamp(), g[1] != "5-hour"))
def split(x, y):
    """A pause cut at limit hits and resets: locked (account limit), model (one model's limit), idle (nothing in the way)."""
    cut = sorted({x, y} | {min(y, max(x, v)) for h, r, _ in limits for v in (h, r)}); o = []
    for p, q in zip(cut, cut[1:]):
        on = [m for h, r, m in limits if h - 600 <= p and r >= q]
        k = "idle" if not on else "model" if all(on) else "locked"
        if o and o[-1][2] == k: o[-1][1] = q
        else: o.append([p, q, k])
    return o
def live(x, y):
    return max(0.0, y - x - sum(max(0, min(y, q) - max(x, p)) for p, q in pauses))

tree = collections.defaultdict(lambda: collections.defaultdict(lambda: collections.Counter()))
tokens = collections.Counter()
fine, slow, spans = collections.defaultdict(lambda: [0, 0.0]), [], []
for st, title, (ev, calls, res, use), s0 in lanes:
    s0 = max(s0, SINCE); tokens[st] += sum(n for t, n in use.values() if t >= s0); ev = [e for e in ev if e[0] >= s0]
    if len(ev) < 2: continue
    iv = []
    for i, (t, n, inp) in calls.items():
        if t < s0 or i not in res or n in ("Agent", "AskUserQuestion"): continue
        iv.append((t, res[i], kind(n, inp))); d = live(t, res[i])
        if n == "Bash":
            c = inp.get("command", "")
            for k, r in FINE.items():
                if re.search(r, c): fine[k][0] += 1; fine[k][1] += d / 60
            slow.append((d / 60, st, title, inp.get("description", "")[:90]))
    cuts = sorted({t for t, _ in ev} | {x for i in iv for x in i[:2]}); nxt = {}
    for t, k in reversed(ev): nxt[t] = k
    for x, y in zip(cuts, cuts[1:]):
        d = live(x, y)
        if d <= 0: continue
        on = [k for p, q, k in iv if p <= x and q >= y]
        if on:
            for k in on: tree[st][title][k] += d / len(on) / 60
        elif nxt.get(y) == "a" and d < LONE: tree[st][title]["Model thinking and writing"] += d / 60
        else: continue
        spans.append((x, y))
bg, done = [], {}
for l in open(root + ".jsonl", encoding="utf-8"):  # background commands of the coordinator: call -> notice
    if "<tool-use-id>" not in l: continue
    o = json.loads(l)
    if o.get("timestamp"):
        for i in re.findall(r"<tool-use-id>(\w+)</tool-use-id>", l): done.setdefault(i, P(o["timestamp"]))
for i, (t, n, inp) in main[1].items():
    if n == "Bash" and inp.get("run_in_background") and i in done and t >= SINCE:
        m = live(t, done[i]) / 60; k = kind(n, inp)
        tree["Background jobs"][k if k in ("Builds and test stacks", "Unit tests", "Type and lint checks") else "Other jobs"][inp.get("description", "job")[:70]] += m
        slow.append((m, "Background jobs", "Coordinator (this chat)", inp.get("description", "")[:90])); spans.append((t, done[i]))
spans.sort(); act, end = 0.0, 0
for x, y in spans:
    if y > end: act += live(max(x, end), y); end = y
T0, T1 = stamps[0], stamps[-1]
out = {"since": T0, "until": T1, "wall_h": (T1 - T0) / 3600, "paused_h": sum(y - x for x, y in pauses) / 3600, "active_h": act / 3600,
       "pauses": [z for x, y in pauses for z in split(x, y)], "agents": len(lanes) - 1, "tokens": dict(tokens),
       "tree": {s: {l: {k: round(v, 2) for k, v in c.items()} for l, c in ls.items()} for s, ls in tree.items()},
       "commands": {k: {"runs": n, "min": round(m, 1)} for k, (n, m) in fine.items()},
       "slowest": [dict(zip(("min", "step", "lane", "what"), (round(r[0], 1), *r[1:]))) for r in sorted(slow, reverse=True)[:25]]}
json.dump(out, open(a.out, "w"), ensure_ascii=False, indent=1)
if a.page:
    tpl = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "dev_time.html"), encoding="utf-8").read()
    open(a.page, "w", encoding="utf-8").write(tpl.replace("__DATA__", json.dumps(out, ensure_ascii=False).replace("<", "\\u003c")))
