#!/usr/bin/env python3
"""split-feature: leads the split of a feature, one step at a time.

  sf.py init DIR --feature "Approve a batch" [--repo PATH] [--workflow FILE]
  sf.py scan DIR WORD [WORD...]        files of the repository to read
  sf.py next DIR                       check everything, print the one next step
  sf.py approve DIR spec|plan --by "NAME" [--force]

"next" is the whole method: run it, do what it says, run it again.
Python 3.9+, standard library only, no network, no AI.
Exit codes: 0 a step was printed, 1 the command or a file cannot be used.
"""
import argparse
import csv
import hashlib
import io
import json
import os
import re
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import calc  # noqa: E402
import graph  # noqa: E402

DATA = Path(__file__).resolve().parent.parent / "data"
BATCH = 4          # questions asked at a time
SCAN_LIMIT = 20    # files kept by a scan
STATUSES = ("ok", "n/a", "open")
SOURCES = {"business": ("user", "document", "code"),
           "technical": ("user", "document", "code", "assumed"),
           "code": ("code", "user")}
SKIP = {".git", "node_modules", "vendor", "dist", "build", "target", "__pycache__", ".venv", "venv", ".next", "coverage"}


class Unusable(Exception):
    pass


def data(name):
    return json.loads((DATA / name).read_text(encoding="utf-8"))


def load(path):
    try:
        value = json.loads(Path(path).read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise Unusable("%s does not exist. Run init first" % path)
    except (ValueError, OSError) as error:
        raise Unusable("%s cannot be read as JSON: %s" % (path, error))
    if not isinstance(value, dict):
        raise Unusable("%s must hold a JSON object" % path)
    return value


def put(path, text):
    if Path(path).is_symlink():  # a link planted in the specs folder would make the program overwrite a file elsewhere
        raise Unusable("%s is a link: remove it" % path)
    Path(path).write_text(text, encoding="utf-8")


def save(path, value):
    put(path, json.dumps(value, indent=2, ensure_ascii=False) + "\n")


def filled(value):
    return isinstance(value, str) and bool(value.strip())


def digest(*values):
    return hashlib.sha256(json.dumps(values, sort_keys=True, ensure_ascii=False).encode("utf-8")).hexdigest()


def is_number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and 0 <= value < 1e6


def items(container, key, where, problems):
    """A list of objects, or [] with a problem noted."""
    value = container.get(key, [])
    if isinstance(value, list) and all(isinstance(v, dict) for v in value):
        return value
    problems.append("%s: %s must be a list of objects" % (where, key))
    return []


def words(container, key, where, problems):
    """A list of non-empty texts, or [] with a problem noted."""
    value = container.get(key, [])
    if isinstance(value, list) and all(filled(v) for v in value):
        return value
    problems.append("%s: %s must be a list of texts" % (where, key))
    return []


SHAPES = {
    "workflow": {"answers": dict, "history": list, "override": dict, "effort": dict},
    "spec": {"feature": str, "answers": dict, "more_questions": list, "actors": list, "data": list, "rules": list},
    "plan": {"pieces": list, "contracts": dict, "existing": dict, "titles": dict, "fields": dict},
    "state": {"workflow": str, "approvals": dict}, "scan": {"files": dict}, "impact": {"files": dict}}
OPTIONAL = {"history", "override", "effort", "more_questions", "contracts", "existing", "titles", "fields"}


def shaped(value, kind, path):
    """The outer shape of a file, so that the checks can look inside safely."""
    for key, expected in SHAPES[kind].items():
        if key in OPTIONAL and value.get(key) is None:
            value.pop(key, None)
        elif not isinstance(value.get(key), expected):
            raise Unusable("%s: '%s' must be %s" % (path, key, {dict: "an object", list: "a list", str: "a text"}[expected]))
    return value


# ---------------------------------------------------------------- workflow

def asked(question, answers):
    return "only_if" not in question or answers.get(question["only_if"]) is True


def bad_answer(kind, value):
    checks = {
        "text": (filled(value), "a text"),
        "list": (isinstance(value, list) and all(filled(v) for v in value), "a list of texts, [] for none"),
        "positive": (is_number(value) and value > 0, "a number above 0"),
        "zero-or-more": (is_number(value), "a number, 0 or more"),
        "whole": (isinstance(value, int) and not isinstance(value, bool) and value >= 1, "a whole number, 1 or more"),
        "yes-no": (isinstance(value, bool), "true or false"),
        "fields": (isinstance(value, dict) and all(filled(k) and filled(v) for k, v in value.items()),
                   'an object {"Field": "value or ask"}, {} for none')}
    good, expected = checks[kind]
    return None if good else expected


def check_workflow(flow):
    """(questions still to ask, problems)"""
    answers, todo, problems = flow.get("answers", {}), [], []
    if not isinstance(answers, dict):
        raise Unusable("workflow: answers must be an object")
    for q in data("workflow-questions.json"):
        if not asked(q, answers):
            continue
        value = answers.get(q["id"])
        if value is None:
            todo.append(q)
        elif bad_answer(q["type"], value):
            problems.append("answers.%s: expected %s" % (q["id"], bad_answer(q["type"], value)))
    if todo or problems:
        return todo, problems
    if answers["overhead_days"] >= answers["ticket_days"]:
        problems.append("answers.overhead_days must be below ticket_days: a ticket needs time for the work itself")
    for i, h in enumerate(items(flow, "history", "workflow", problems)):
        if not (is_number(h.get("weight")) and h["weight"] > 0 and is_number(h.get("days")) and h["days"] > answers["overhead_days"]):
            problems.append("history[%d]: weight must be above 0, and days above overhead_days" % i)
    over = flow.get("override") or {}
    if not isinstance(over, dict):
        problems.append("override must be an object")
    elif over:
        if not filled(over.get("because")):
            problems.append("override: needs a 'because'")
        if any(k in over and not (is_number(over[k]) and over[k] > 0) for k in ("cap", "min")):
            problems.append("override: cap and min must be above 0")
        if over.get("group", "always") not in ("always", "small-only"):
            problems.append("override: group must be 'always' or 'small-only'")
    for code, points in (flow.get("effort") or {}).items():
        if not is_number(points):
            problems.append("effort.%s: expected a number of points" % code)
    if not problems:
        s = flow_settings(flow)
        if s["min"] > s["cap"]:
            problems.append("override: min is above cap")
    return todo, problems


def flow_settings(flow):
    return calc.settings(flow["answers"], flow.get("history") or [], flow.get("override"))


def flow_effort(flow):
    table = {k: v["points"] for k, v in data("effort.json").items()}
    table.update(flow.get("effort") or {})
    return table


# -------------------------------------------------------------- repository

def inside(repo, name):
    path = (repo / name).resolve()
    return path if path.is_file() and repo.resolve() in path.parents else None


def bad_ref(repo, ref):
    match = re.fullmatch(r"(.+):(\d+)", ref) if isinstance(ref, str) else None
    if not match:
        return "%r is not of the form path/file:line" % (ref,)
    if repo is None:
        return None
    path = inside(repo, match.group(1))
    if path is None:
        return "%s: no such file in the repository" % ref
    lines = len(path.read_text(encoding="utf-8", errors="replace").splitlines())
    if not 1 <= int(match.group(2)) <= lines:
        return "%s: the file has %d lines" % (ref, lines)
    return None


def texts(repo, skip_dir):
    """(name, text) of each readable file of the repository, the specs left out."""
    for path in sorted(repo.rglob("*")):
        rel = path.relative_to(repo)
        if SKIP & set(rel.parts) or path.is_symlink() or not path.is_file() or skip_dir in path.resolve().parents:
            continue
        try:
            if path.stat().st_size <= 1000000:
                yield rel.as_posix(), path.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError):
            continue


def mentions(repo, changed, skip_dir):
    """changed file -> the other files that hold its name."""
    # shortcut: a name is matched as a word, so "index" or "utils" bring files that have nothing to do with it; read imports per language if the notes become a chore
    names = {f: re.compile(r"(?<!\w)%s(?!\w)" % re.escape(Path(f).stem)) for f in changed}
    found = {f: [] for f in changed}
    for name, text in texts(repo, skip_dir):
        for f, pattern in names.items():
            if name != f and pattern.search(text):
                found[f].append(name)
    return {f: others[:SCAN_LIMIT] for f, others in found.items()}


def scan(repo, terms, skip_dir):
    terms = sorted({t.lower() for t in terms if t.strip()})
    found = []
    for name, text in texts(repo, skip_dir):
        text, rel, name = text.lower(), name, name.lower()
        distinct = sum(1 for t in terms if t in text or t in name)
        if distinct:
            hits = sum(text.count(t) for t in terms) + 10 * sum(1 for t in terms if t in name)
            found.append((-distinct, -hits, rel))
    return terms, [name for _, _, name in sorted(found)]


# -------------------------------------------------------------------- spec

def questions(flow):
    extra = flow["answers"].get("extra_questions") or [] if flow["answers"]["regulated"] else []
    return data("spec-questions.json") + [
        {"id": "W%d" % (i + 1), "kind": "business", "en": q, "fr": q} for i, q in enumerate(extra)]


def vague(text, exact_because):
    if filled(exact_because):
        return []
    known = {w for group in data("vague-words.json").values() for w in group}
    low = text.lower()
    return sorted(w for w in known if re.search(r"(?<!\w)%s(?!\w)" % re.escape(w), low))


def check_answers(spec, flow, repo):
    """(questions with no answer, problems, open ones)"""
    given, todo, problems, still_open = spec.get("answers", {}), [], [], []
    if not isinstance(given, dict):
        raise Unusable("spec.json: answers must be an object")
    for q in questions(flow):
        a = given.get(q["id"])
        if a is None:
            todo.append(q)
            continue
        where = "answers.%s" % q["id"]
        if not isinstance(a, dict) or a.get("status") not in STATUSES:
            problems.append('%s: needs a status among "ok", "n/a", "open"' % where)
            continue
        if not filled(a.get("text")):
            problems.append("%s: 'text' is empty (the answer, why it does not apply, or what is missing)" % where)
        if a["status"] == "open":
            if not filled(a.get("who")):
                problems.append("%s: an open question needs 'who' can answer" % where)
            still_open.append((q["id"], q, a))
            continue
        if "refs" in a and not (isinstance(a["refs"], list) and all(filled(x) for x in a["refs"])):
            problems.append("%s: refs must be a list of texts" % where)
            continue
        if a.get("source") not in SOURCES[q["kind"]]:
            problems.append("%s: source must be one of %s for a %s question" % (where, ", ".join(SOURCES[q["kind"]]), q["kind"]))
        elif a["source"] == "code":
            refs = a.get("refs")
            if not isinstance(refs, list) or not refs:
                problems.append("%s: an answer from the code needs 'refs': [\"path/file:line\"]" % where)
            else:
                problems += ["%s: %s" % (where, bad_ref(repo, r)) for r in refs if bad_ref(repo, r)]
    for i, extra in enumerate(items(spec, "more_questions", "spec", problems)):
        name = "Q%d" % (i + 1)
        if not filled(extra.get("question")):
            problems.append("more_questions[%d]: 'question' is empty" % i)
        elif not filled(extra.get("answer")):
            still_open.append((name, {"en": extra["question"], "fr": extra["question"]},
                               {"text": extra.get("why", ""), "who": extra.get("who", "the user")}))
        elif extra.get("source") not in SOURCES["technical"]:
            problems.append("more_questions[%d]: source must be one of %s" % (i, ", ".join(SOURCES["technical"])))
    known = {q["id"] for q in questions(flow)}
    problems += ["answers.%s: unknown question" % k for k in sorted(set(given) - known)]
    return todo, problems, still_open


def check_rules(spec):
    problems, seen = [], set()
    if not words(spec, "actors", "spec", problems):
        problems.append("actors: name at least one person or role who uses the feature")
    names = []
    for i, d in enumerate(items(spec, "data", "spec", problems)):
        if not filled(d.get("name")) or not isinstance(d.get("new"), bool):
            problems.append('data[%d]: needs "name" and "new": true or false' % i)
        else:
            names.append(d["name"])
    problems += ["data: %s is declared twice" % n for n in sorted({n for n in names if names.count(n) > 1})]
    if "message" in names:
        problems.append("data: 'message' is reserved for error and confirmation messages")
    rules = items(spec, "rules", "spec", problems)
    if not rules:
        problems.append("rules: write at least one")
    for r in rules:
        rid = r.get("id")
        if not isinstance(rid, str) or not re.fullmatch(r"R[1-9]\d*", rid):
            problems.append("rules: id %r must look like R1" % (rid,))
            continue
        if rid in seen:
            problems.append("%s: id used twice" % rid)
        seen.add(rid)
        for key in ("title", "text"):
            if not filled(r.get(key)):
                problems.append("%s: '%s' is empty" % (rid, key))
        criteria = items(r, "criteria", rid, problems)
        if not criteria:
            problems.append("%s: needs at least one criterion" % rid)
        for c in criteria:
            cid = c.get("id")
            if not isinstance(cid, str) or not re.fullmatch(r"AC%s\.[1-9]\d*" % rid[1:], cid):
                problems.append("%s: criterion id %r must look like AC%s.1" % (rid, cid, rid[1:]))
                continue
            if cid in seen:
                problems.append("%s: id used twice" % cid)
            seen.add(cid)
            for key in ("given", "when", "then"):
                if not filled(c.get(key)):
                    problems.append("%s: '%s' is empty" % (cid, key))
            found = vague(" ".join(str(c.get(k, "")) for k in ("given", "when", "then")), c.get("exact_because"))
            if found:
                problems.append("%s: vague (%s). Say it so that two testers reach the same verdict, or add 'exact_because'" % (cid, ", ".join(found)))
    return problems


def criteria_of(spec):
    return {c["id"]: (r, c) for r in spec["rules"] for c in r["criteria"]}


# -------------------------------------------------------------------- plan

def check_plan(plan, spec, flow, repo):
    problems, effort = [], flow_effort(flow)
    pieces = items(plan, "pieces", "plan", problems)
    for key, value in plan.get("titles", {}).items():
        if not filled(value):
            problems.append("titles.%s must be a text" % key)
    for key, value in plan.get("fields", {}).items():
        if not isinstance(value, dict) or not all(filled(v) for v in value.values()):
            problems.append("fields.%s must be an object of texts" % key)
    if not pieces:
        return problems + ["pieces: write at least one"]
    contracts = plan.get("contracts", {})
    existing = plan.get("existing", {})
    if not isinstance(contracts, dict) or not isinstance(existing, dict):
        return problems + ["contracts and existing must be objects"]
    problems += ["contracts.%s: say where the contract is written" % k for k, v in contracts.items() if not filled(v)]
    problems += ["existing.%s: %s" % (k, bad_ref(repo, v)) for k, v in existing.items() if bad_ref(repo, v)]
    known_data = {d["name"]: d["new"] for d in spec["data"]}
    known_data["message"] = False
    criteria, covered, makers, ids = criteria_of(spec), set(), {}, set()
    for i, p in enumerate(pieces):
        pid = p.get("id")
        if not isinstance(pid, str) or not re.fullmatch(r"[A-Za-z][A-Za-z0-9]*", pid):
            problems.append("pieces[%d]: id must be letters and digits, starting with a letter" % i)
            continue
        if pid in ids:
            problems.append("%s: id used twice" % pid)
        ids.add(pid)
        if not filled(p.get("title")):
            problems.append("%s: 'title' is empty" % pid)
        covers = words(p, "covers", pid, problems)
        if not covers and "removes" not in p:
            problems.append("%s: covers no criterion. Is it needed?" % pid)
        problems += ["%s: covers unknown criterion %s" % (pid, c) for c in covers if c not in criteria]
        covered |= set(covers)
        moves = items(p, "moves", pid, problems)
        for m in moves:
            if not isinstance(m.get("move"), str) or m["move"] not in calc.MOVES:
                problems.append("%s: move must be E, X, R or W" % pid)
            if not isinstance(m.get("data"), str) or m["data"] not in known_data:
                problems.append("%s: data %r is not declared in spec.json" % (pid, m.get("data")))
        kinds = {str(m.get("move")) for m in moves}
        if moves and not ("E" in kinds and kinds & {"X", "W"}):
            problems.append("%s: needs at least an entry (E), and an exit (X) or a write (W)" % pid)
        codes = words(p, "effort", pid, problems)
        problems += ["%s: unknown effort %s (known: %s)" % (pid, c, ", ".join(sorted(effort))) for c in codes if c not in effort]
        if not moves and not codes:
            problems.append("%s: weighs nothing. Give its moves, or an effort code" % pid)
        for thing in words(p, "creates", pid, problems):
            if thing in makers:
                problems.append("%s: %s is already created by %s" % (pid, thing, makers[thing]))
            makers[thing] = pid
            if thing in existing:
                problems.append("%s: creates %s, declared as existing" % (pid, thing))
        test = p.get("test")
        if not isinstance(test, dict) or test.get("actor") not in spec["actors"] or not filled(test.get("place")):
            problems.append('%s: test needs "actor" (one of: %s) and "place"' % (pid, ", ".join(spec["actors"])))
        touched = []
        for f in words(p, "files", pid, problems):
            if repo is not None and not f.startswith("new:") and inside(repo, f) is None:
                problems.append("%s: file %s does not exist (write new:%s if it is to be created)" % (pid, f, f))
            if not f.startswith("new:"):
                touched.append("file %s" % f)
        touched += sorted({"data %s" % m["data"] for m in moves if m.get("move") == "W" and isinstance(m.get("data"), str) and known_data.get(m["data"]) is False})
        touched += ["%s %s" % (key, p[key]) for key in ("widens", "removes") if key in p]
        for key in ("widens", "removes"):
            if key in p and not filled(p[key]):
                problems.append("%s: '%s' must name what changes form" % (pid, key))
        if not isinstance(p.get("hidden", False), bool):
            problems.append("%s: hidden must be true or false" % pid)
        keeps = p.get("keeps")
        if keeps is None:
            if touched:
                problems.append("%s: changes what exists (%s). Say in 'keeps' what still works once it ships alone, as a fact a tester can check" % (pid, ", ".join(touched)))
        elif not isinstance(keeps, dict) or not filled(keeps.get("what")):
            problems.append("%s: 'keeps' needs 'what', a fact a tester can check, and 'where'" % pid)
        else:
            if vague(keeps["what"], None):
                problems.append("%s: 'keeps' is vague (%s). Name what a tester will see" % (pid, ", ".join(vague(keeps["what"], None))))
            if bad_ref(repo, keeps.get("where")):
                problems.append("%s: 'keeps' needs 'where', the code or the test that shows it today: %s" % (pid, bad_ref(repo, keeps.get("where"))))
    problems += ["%s is covered by no piece" % c for c in criteria if c not in covered]
    for p in pieces:
        for u in words(p, "uses", p.get("id"), problems):
            if u not in makers and u not in existing:
                problems.append("%s: uses %s, which no piece creates. Add it to a 'creates', or to 'existing' with its file:line" % (p.get("id"), u))
    widened = {p["widens"]: p["id"] for p in pieces if filled(p.get("widens"))}
    removed = {p["removes"]: p["id"] for p in pieces if filled(p.get("removes"))}
    problems += ["'%s' is widened by %s and removed by no piece: add the piece that removes the old way" % (k, v)
                 for k, v in widened.items() if k not in removed]
    problems += ["%s removes '%s', which no piece widens" % (v, k) for k, v in removed.items() if k not in widened]
    if problems:
        return problems
    needs = calc.derive_needs(pieces, contracts)
    loop = calc.find_loop(needs)
    if loop:
        return ["loop between pieces: %s. Make them one piece, or write the contract that lets both start" % " -> ".join(loop)]
    before = calc.every_need(needs)
    for p in pieces:
        if p.get("hidden") and not any(p["id"] in before[q["id"]] for q in pieces if not q.get("hidden")):
            problems.append("%s is hidden and no visible piece needs it: nothing opens it" % p["id"])
    writers = {}
    for p in pieces:
        for m in p.get("moves", []):
            if m["move"] == "W":
                writers.setdefault(m["data"], set()).add(p["id"])
    for p in pieces:
        for name in sorted({m["data"] for m in p.get("moves", []) if m["move"] == "R" and known_data[m["data"]]}):
            who = writers.get(name, set())
            if not who:
                problems.append("%s: reads the new data '%s' that no piece writes" % (p["id"], name))
            elif p["id"] not in who and not who & before[p["id"]] and name not in contracts:
                problems.append("%s: reads the new data '%s' written by %s without using anything they create. Link them, or add the contract '%s'" % (
                    p["id"], name, ", ".join(sorted(who)), name))
    return problems


def calculate(plan, flow):
    needs, effort = calc.derive_needs(plan["pieces"], plan.get("contracts", {})), flow_effort(flow)
    pieces = {p["id"]: {"weight": calc.weigh_piece(p, effort), "needs": needs[p["id"]], "files": p.get("files", []),
                        "session": (p["test"]["actor"], p["test"]["place"].strip().lower())} for p in plan["pieces"]}
    result, lab = calc.split(pieces, flow_settings(flow)), labels(flow)
    result["warnings"] = [lab["warn_" + w[0]] % w[1:] for w in result["warnings"]]  # in the language of the tickets, where they are read
    return pieces, result


def after_split(plan, flow, pieces, result):
    problems, cap = [], flow_settings(flow)["cap"]
    for p in plan["pieces"]:
        if pieces[p["id"]]["weight"] > cap and not filled(p.get("cannot_cut")):
            problems.append("%s weighs %g, over the cap of %g. Cut it, or explain in 'cannot_cut'" % (p["id"], pieces[p["id"]]["weight"], cap))
    if problems:
        return problems
    for t in result["tickets"]:
        if len(t["pieces"]) > 1 and not filled((plan.get("titles") or {}).get(t["key"])):
            problems.append('titles."%s" is missing: these pieces ship as one ticket, name what they give together' % t["key"])
        given = (plan.get("fields") or {}).get(t["key"], {})
        for name, value in flow["answers"]["fields"].items():
            if value == "ask" and not filled(given.get(name)):
                problems.append('fields."%s"."%s" is missing: ask the user' % (t["key"], name))
    return problems


# --------------------------------------------------------------- documents

def labels(flow):
    known = data("labels.json")
    return known.get(flow["answers"]["language"].strip().lower()[:2], known["en"])


def cell(text):
    return str(text).replace("\n", " ").replace("|", "\\|")


def table(head, rows):
    return ["| %s |" % " | ".join(map(cell, r)) for r in [head, ["---"] * len(head)] + rows]


def assumptions(spec, flow, still_open):
    lang = flow["answers"]["language"].strip().lower()[:2]
    given = spec["answers"]
    out = [(q["id"], given[q["id"]]["text"]) for q in questions(flow)
           if q["id"] in given and given[q["id"]].get("source") == "assumed" and given[q["id"]]["status"] == "ok"]
    out += [("Q%d" % (i + 1), q["answer"]) for i, q in enumerate(spec.get("more_questions", [])) if q.get("source") == "assumed" and filled(q.get("answer"))]
    return out + [(i, "%s (%s)" % (q.get(lang, q["en"]), a["text"]) if a["text"] else q.get(lang, q["en"])) for i, q, a in still_open]


def render_spec(spec, flow, still_open):
    lab, lang = labels(flow), flow["answers"]["language"].strip().lower()[:2]
    out = ["# %s" % spec["feature"], "", "## %s" % lab["rules"], ""]
    for r in spec["rules"]:
        out += ["### %s %s" % (r["id"], r["title"]), "", r["text"], ""]
        out += ["- **%s** %s %s, %s %s, %s %s" % (c["id"], lab["given"], c["given"], lab["when"], c["when"], lab["then"], c["then"]) for c in r["criteria"]] + [""]
    out += ["## %s" % lab["answers"], ""]
    for q in questions(flow):
        a = spec["answers"][q["id"]]
        if a["status"] == "open":  # listed once, under the open questions
            continue
        source = {"n/a": lab["na"]}.get(a["status"], a.get("source"))
        out.append("- **%s %s** %s (%s)" % (q["id"], q.get(lang, q["en"]), a["text"], ", ".join([source] + a.get("refs", []))))
    for i, q in enumerate(spec.get("more_questions", [])):
        if filled(q.get("answer")):
            out.append("- **Q%d %s** %s (%s)" % (i + 1, q["question"], q["answer"], q.get("source") or "?"))
    for title, rows in ((lab["assumptions"], assumptions(spec, flow, [])),
                        (lab["open"], [(i, "%s (%s)" % (q.get(lang, q["en"]), a.get("who"))) for i, q, a in still_open])):
        if rows:
            out += ["", "## %s" % title, ""] + ["- **%s** %s" % r for r in rows]
    return "\n".join(out) + "\n"


def build(spec, plan, flow, still_open):
    """The finished tickets: (result, list of tickets, markdown, csv, page of the graph)"""
    lab = labels(flow)
    pieces, result = calculate(plan, flow)
    source, criteria, answers = {p["id"]: p for p in plan["pieces"]}, criteria_of(spec), flow["answers"]
    guesses, done = assumptions(spec, flow, still_open), []
    known = len(guesses) - len(still_open)  # the open questions come last
    cap = flow_settings(flow)["cap"]
    result["warnings"] += [lab["warn_cap"] % (
        t["id"], t["weight"], cap, "; ".join(source[p]["cannot_cut"] for p in t["pieces"] if filled(source[p].get("cannot_cut"))) or lab["grouped"])
        for t in result["tickets"] if t["weight"] > cap]
    rank = {c: i for i, c in enumerate(criteria)}
    shown = {t["id"] for t in result["tickets"] if not all(source[p].get("hidden") for p in t["pieces"])}
    after = calc.every_need({t["id"]: set(t["needs"]) for t in result["tickets"]})
    openers = {t["id"]: [o for o in sorted(shown, key=lambda i: int(i[1:])) if t["id"] in after[o]] for t in result["tickets"]}
    for t in result["tickets"]:
        inside_it = [source[p] for p in t["pieces"]]
        main = max(inside_it, key=lambda p: (pieces[p["id"]]["weight"], [-ord(x) for x in p["id"]]))
        title = (plan.get("titles") or {}).get(t["key"]) or main["title"] + (" (+%d)" % (len(inside_it) - 1) if len(inside_it) > 1 else "")
        covers = sorted({c for p in inside_it for c in p.get("covers", [])}, key=rank.get)
        rules = list(dict.fromkeys(criteria[c][0]["id"] for c in covers))
        fields = {k: (plan.get("fields") or {}).get(t["key"], {}).get(k) if v == "ask" else v for k, v in answers["fields"].items()}
        body = ["**%s**" % lab["pieces"], ""]
        body += ["- %s %s (%g)" % (p["id"], p["title"], pieces[p["id"]]["weight"]) for p in inside_it]
        body += ["", "**%s**: %s" % (lab["covers"], ", ".join("%s %s" % (r["id"], r["title"]) for r in spec["rules"] if r["id"] in rules))]
        body += ["", "**%s**: %s" % (lab["needs"], ", ".join(t["needs"]) or lab["none"])]
        body += ["", "**%s**" % lab["criteria"], ""]
        body += ["- %s %s %s, %s %s, %s %s" % (c, lab["given"], criteria[c][1]["given"], lab["when"], criteria[c][1]["when"], lab["then"], criteria[c][1]["then"]) for c in covers]
        kept = [p for p in sorted(inside_it, key=lambda p: p["id"]) if "keeps" in p]
        if kept:
            body += ["", "**%s**" % lab["keeps"], ""] + ["- %s (%s)" % (p["keeps"]["what"], p["keeps"]["where"]) for p in kept]
        hidden = all(p.get("hidden") for p in inside_it)
        if hidden:
            body += ["", "**%s**: %s" % (lab["hidden"], ", ".join(openers[t["id"]]))]
        rows = []
        if answers["manual_tests"]:
            for actor, place in sorted({(p["test"]["actor"], p["test"]["place"].strip()) for p in inside_it}):
                here = sorted({c for p in inside_it if (p["test"]["actor"], p["test"]["place"].strip()) == (actor, place) for c in p.get("covers", [])}, key=rank.get)
                rows += [(actor, place, c, "%s %s, %s" % (lab["given"], criteria[c][1]["given"], criteria[c][1]["when"]), criteria[c][1]["then"], "") for c in here]
            rows += [(p["test"]["actor"], p["test"]["place"].strip(), p["id"], lab["keeps"], p["keeps"]["what"], "") for p in kept]
            body += ["", "**%s**" % lab["protocol"], ""] + table(["#", lab["actor"], lab["place"], lab["criterion"], lab["action"], lab["expected"], lab["result"]],
                                                                [(i + 1,) + r for i, r in enumerate(rows)])
            if hidden:
                body += ["", lab["hidden_tests"] % ", ".join(openers[t["id"]])]
        files = sorted({f for p in inside_it for f in p.get("files", [])})
        for name, values in ((lab["files"], files), (lab["done"], answers["done"]), (lab["assumptions"], ["%s %s" % g for g in guesses])):
            if values:
                body += ["", "**%s**" % name, ""] + ["- %s" % v for v in values]
        if fields:
            body += ["", "**%s**" % lab["fields"], ""] + ["- %s: %s" % kv for kv in fields.items()]
        done.append({"id": t["id"], "key": t["key"], "title": title, "level": t["level"], "points": t["weight"], "blocked_by": t["needs"],
                     "critical": t["critical"], "hidden": hidden, "opened_by": openers[t["id"]] if hidden else [], "rules": rules, "criteria": covers,
                     "pieces": [{"id": p["id"], "title": p["title"], "points": pieces[p["id"]]["weight"]} for p in inside_it],
                     "keeps": [p["keeps"] for p in kept], "files": files, "fields": fields, "done": answers["done"],
                     "steps": [{"actor": r[0], "place": r[1], "action": r[3], "expected": r[4]} for r in rows],
                     "assumed": [g[1] for g in guesses[:known]], "open": [g[1] for g in guesses[known:]], "body": "\n".join(body)})
    path = result["critical"]
    out = ["# %s: %s" % (spec["feature"], lab["tickets"].lower()), ""]
    out += table([lab["level"], lab["ticket"], lab["points"], lab["pieces"], lab["needs"], lab["critical"]],
                 [(t["level"], "%s %s" % (t["id"], t["title"]), "%g" % t["points"], t["key"], ", ".join(t["blocked_by"]) or "-", "x" if t["critical"] else "") for t in done])
    out += ["", "%s: %s, %g / %g" % (lab["critical"], " -> ".join(path["tickets"]), path["weight"], result["total"]), "", "```mermaid", "flowchart LR"]
    out += ['  %s["%s %s"]' % (t["id"], t["id"], re.sub(r'["\[\]<>`]', " ", t["title"])) for t in done]
    out += ["  %s --> %s" % (d, t["id"]) for t in done for d in t["blocked_by"]] + ["```"]
    if result["warnings"]:
        out += ["", "## %s" % lab["warnings"], ""] + ["- %s" % w for w in result["warnings"]]
    out += ["", "## %s" % lab["trace"], ""] + table([lab["criterion"], lab["pieces"], lab["ticket"]], [
        (c, ", ".join(p["id"] for p in sorted(plan["pieces"], key=lambda p: p["id"]) if c in p.get("covers", [])), ", ".join(t["id"] for t in done if c in t["criteria"])) for c in criteria])
    for t in done:
        out += ["", "## %s %s" % (t["id"], t["title"]), "", "%s %d, %g %s" % (lab["level"], t["level"], t["points"], lab["points"].lower()), "", t["body"]]
    sheet = io.StringIO()
    writer = csv.writer(sheet, lineterminator="\n")

    def plain(value):  # a cell that starts like a formula would run in a spreadsheet
        return "'" + value if isinstance(value, str) and value.lstrip()[:1] in tuple("=+-@") else value
    writer.writerow([plain(v) for v in ["id", "title", "level", "points", "blocked_by"] + list(answers["fields"]) + ["body"]])
    for t in done:
        writer.writerow([plain(v) for v in [t["id"], t["title"], t["level"], "%g" % t["points"], " ".join(t["blocked_by"])] + list(t["fields"].values()) + [t["body"]]])
    return result, done, "\n".join(out) + "\n", sheet.getvalue(), graph.render(spec["feature"], done, {c: x for c, (_, x) in criteria.items()}, lab)


# ------------------------------------------------------------------- steps

def step(name, *lines):
    return "\n".join(["STEP: %s" % name] + list(lines))


def ask_lines(todo, show):
    return ["- %s" % show(q) for q in todo[:BATCH]] + (["(%d more after these)" % (len(todo) - BATCH)] if len(todo) > BATCH else [])


def fix(name, where, problems):
    return step(name, "Correct %s, then run next again. Do not invent an answer to make an error disappear." % where, *["- %s" % p for p in problems])


class Work:
    def __init__(self, folder):
        self.dir = Path(folder)
        self.state = shaped(load(self.dir / "state.json"), "state", "state.json")
        self.flow_path = Path(self.state["workflow"])
        if not self.flow_path.is_absolute():
            self.flow_path = self.dir / self.flow_path
        self.flow = shaped(load(self.flow_path), "workflow", self.flow_path)
        self.spec = shaped(load(self.dir / "spec.json"), "spec", "spec.json")
        self.plan = shaped(load(self.dir / "plan.json"), "plan", "plan.json")
        repo = self.state.get("repo")
        self.repo = None if repo is None else (self.dir / repo).resolve()
        if self.repo is not None and not self.repo.is_dir():
            raise Unusable("the repository %s does not exist" % self.repo)

    def approved(self, what):
        seal = digest(self.spec, self.flow) if what == "spec" else digest(self.spec, self.flow, self.plan)
        return self.state["approvals"].get(what, {}).get("seal") == seal, seal

    def forced(self):
        return bool(self.state["approvals"].get("spec", {}).get("forced")) and self.approved("spec")[0]

    def write(self, name, text):
        put(self.dir / name, text)

    def before_spec_approval(self):
        """The step that stands before the approval of the spec, or None. Also returns the open questions."""
        todo, problems = check_workflow(self.flow)
        if problems:
            return fix("workflow", self.flow_path, problems), []
        if todo:
            return step("workflow", "Ask the user, in their language and in this order, then write the values under 'answers' in %s." % self.flow_path,
                        "Propose what you can already see (connected tools, ticket templates, past tickets), but let the user confirm.",
                        *ask_lines(todo, lambda q: "%s (%s): %s / %s" % (q["id"], bad_answer(q["type"], None), q["en"], q["fr"]))), []
        if self.repo is not None:
            seen = shaped(load(self.dir / "scan.json"), "scan", "scan.json") if (self.dir / "scan.json").exists() else None
            if seen is None:
                return step("scan", "Choose 3 to 8 words of the feature: business words, and their names in the code.", "Run: sf.py scan %s WORD WORD..." % self.dir), []
            unread = [f for f, note in seen["files"].items() if not filled(note)]
            if unread:
                return step("read", "Read these files, then write one line on each in %s: what it means for the feature, or why it does not matter." % (self.dir / "scan.json"),
                            *ask_lines(unread, str)), []
        todo, problems, still_open = check_answers(self.spec, self.flow, self.repo)
        if problems:
            return fix("questions", self.dir / "spec.json", problems), still_open
        if todo:
            return step("questions", "For each question: look in the code and documents first. If the answer is not there, ask the user, with 2 to 4 options, what each one changes, and your recommendation.",
                        'Write in %s: "answers": {"T1.1": {"status": "ok | n/a | open", "source": "...", "text": "...", "refs": ["path/file:line"], "who": "if open"}}' % (self.dir / "spec.json"),
                        "Any other doubt met on the way goes in 'more_questions': {\"question\", \"who\", \"answer\", \"source\"}.",
                        *ask_lines(todo, lambda q: "%s [%s, source: %s] %s / %s" % (q["id"], q["kind"], " or ".join(SOURCES[q["kind"]]), q["en"], q["fr"]))), still_open
        problems = check_rules(self.spec)
        if problems:
            return fix("rules", "%s (format: FORMATS.md)" % (self.dir / "spec.json"), problems), still_open
        return None, still_open

    def next(self):
        blocked, still_open = self.before_spec_approval()
        if blocked:
            return blocked
        self.write("spec.md", render_spec(self.spec, self.flow, still_open))
        if still_open and not self.forced():
            return step("open questions", "The split cannot start with these open. Ask whoever can answer, or, only if the user says to go on anyway:",
                        "sf.py approve %s spec --by \"NAME\" --force (they become assumptions, repeated in every ticket)" % self.dir,
                        *["- %s %s (who: %s)" % (i, q["en"], a.get("who")) for i, q, a in still_open])
        if not self.approved("spec")[0]:
            return step("approve spec", "Read the code once more with the answers in mind: a new doubt goes in 'more_questions'.",
                        "Then show %s to the user. A yes given before this version existed does not count: if it changed since, show it again." % (self.dir / "spec.md"),
                        "Only after their explicit yes: sf.py approve %s spec --by \"NAME\"" % self.dir)
        problems = check_plan(self.plan, self.spec, self.flow, self.repo)
        if problems:
            return fix("pieces", "%s (format: FORMATS.md)" % (self.dir / "plan.json"), problems)
        pieces, result = calculate(self.plan, self.flow)
        problems = after_split(self.plan, self.flow, pieces, result)
        if problems:
            return fix("pieces", self.dir / "plan.json", problems)
        unread = self.impact() if self.repo is not None else []
        if unread:
            return step("impact", "These files hold the name of a file the plan changes, and no piece changes them.",
                        "Read each one, then write one line on it in %s: why it keeps working as it is." % (self.dir / "impact.json"),
                        "If it does not, or if what it shows changes (an order, a column, a format), add it to the 'files' of the piece that changes it, with its 'keeps'.", *ask_lines(unread, str))
        result, tickets, text, sheet, page = build(self.spec, self.plan, self.flow, still_open)
        self.write("tickets.md", text)
        self.write("tickets.csv", sheet)
        self.write("tickets.html", page)
        save(self.dir / "tickets.json", {"feature": self.spec["feature"], "tickets": tickets})
        s = flow_settings(self.flow)
        summary = ["%d pieces, %d tickets, %g points. Critical path: %s, %g points (%g without grouping)." % (
            len(pieces), len(tickets), result["total"], " -> ".join(result["critical"]["tickets"]), result["critical"]["weight"], result["critical"]["fine"]),
            "Settings: cap %g, minimum %g, group %s. Speed: %s." % (s["cap"], s["min"], s["group"], s["speed"])]
        summary += ["Warning: %s" % w for w in result["warnings"]]
        if not self.approved("plan")[0]:
            over = [t["id"] for t in result["tickets"] if t["weight"] > s["cap"]]
            return step("approve plan", *summary, "Open %s for the user: it draws the tickets and their links. Then show %s." % (self.dir / "tickets.html", self.dir / "tickets.md"),
                        "To change the split, change plan.json, never the tickets. A yes given before this version existed does not count.",
                        *(["%s over the cap: cut first (a first part can ship 'hidden'). If it truly cannot be cut, name it to the user with its size and its reason." % ", ".join(over)] if over else []),
                        "Only after their explicit yes: sf.py approve %s plan --by \"NAME\"%s" % (self.dir, " --force (only if they chose to keep %s as it is)" % ", ".join(over) if over else ""))
        return step("done", *summary, "Files: tickets.html (the graph, to open), tickets.md (to read), tickets.csv (to import), tickets.json (for a program).",
                    "Creating them in %s is a separate action: ask the user first, and look for tickets that already exist." % self.flow["answers"]["tool"])

    def impact(self):
        """Writes impact.json, and returns the files nobody has looked at yet."""
        mine = {f for p in self.plan["pieces"] for f in p.get("files", []) if not f.startswith("new:")}
        path = self.dir / "impact.json"
        old = shaped(load(path), "impact", "impact.json")["files"] if path.exists() else {}
        files = {}
        for f, others in mentions(self.repo, sorted(mine), self.dir.resolve()).items():
            notes = old.get(f) if isinstance(old.get(f), dict) else {}
            files[f] = {o: notes[o] if filled(notes.get(o)) else "" for o in others if o not in mine}
        save(path, {"files": files})
        return ["%s (mentions %s)" % (o, f) for f, notes in files.items() for o, note in notes.items() if not note]

    def approve(self, what, by, force):
        blocked, still_open = self.before_spec_approval()
        if blocked:
            raise Unusable("too early, the next step is:\n" + blocked)
        if what == "spec" and still_open and not force:
            raise Unusable("%d open questions. Answer them, or use --force if the user decided to go on" % len(still_open))
        if what == "plan":
            current = self.next()
            if not current.startswith(("STEP: approve plan", "STEP: done")):
                raise Unusable("too early, the next step is:\n" + current)
            over = "over the cap" in current  # the step says it when a ticket is
            if over and not force:
                raise Unusable("a ticket is over the cap. Cut it, or use --force if the user decided to keep it")
        if not filled(by):
            raise Unusable("--by needs the name of the person who said yes")
        self.state["approvals"][what] = {"by": by, "on": date.today().isoformat(), "seal": self.approved(what)[1], "forced": bool(force and (over if what == "plan" else still_open))}
        save(self.dir / "state.json", self.state)


def init(folder, feature, repo, workflow):
    folder = Path(folder)
    if (folder / "state.json").exists():
        raise Unusable("%s already holds a feature. Run next to go on" % folder)
    if repo is not None and not Path(repo).is_dir():
        raise Unusable("the repository %s does not exist" % repo)
    if workflow is None:
        shared, own = folder.parent / "workflow.json", sorted((Path.home() / ".split-feature").glob("*.json"))
        if shared.exists():
            workflow = shared
        elif len(own) == 1:
            workflow = own[0]
        elif own:
            raise Unusable("several workflows, choose one with --workflow: " + ", ".join(map(str, own)))
        else:
            workflow = shared
    workflow = Path(workflow)
    folder.mkdir(parents=True, exist_ok=True)
    if not workflow.exists():
        workflow.parent.mkdir(parents=True, exist_ok=True)
        save(workflow, {"answers": {q["id"]: None for q in data("workflow-questions.json")}, "history": [], "override": {}, "effort": {}})

    def link(path):
        path, base = Path(path).resolve(), folder.resolve()
        try:
            return Path(os.path.relpath(path, base)).as_posix()
        except ValueError:
            return str(path)
    save(folder / "spec.json", {"feature": feature, "answers": {}, "more_questions": [], "actors": [], "data": [], "rules": []})
    save(folder / "plan.json", {"pieces": [], "contracts": {}, "existing": {}, "titles": {}, "fields": {}})
    save(folder / "state.json", {"workflow": link(workflow), "repo": link(repo) if repo else None, "approvals": {}})


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="command", required=True)
    p = sub.add_parser("init")
    p.add_argument("dir")
    p.add_argument("--feature", required=True)
    p.add_argument("--repo")
    p.add_argument("--workflow")
    p = sub.add_parser("scan")
    p.add_argument("dir")
    p.add_argument("words", nargs="+")
    p = sub.add_parser("next")
    p.add_argument("dir")
    p = sub.add_parser("approve")
    p.add_argument("dir")
    p.add_argument("what", choices=["spec", "plan"])
    p.add_argument("--by", required=True)
    p.add_argument("--force", action="store_true")
    a = ap.parse_args(argv)
    try:
        if a.command == "init":
            init(a.dir, a.feature, a.repo, a.workflow)
        work = Work(a.dir)
        if a.command == "scan":
            if work.repo is None:
                raise Unusable("this feature has no repository")
            before = load(work.dir / "scan.json") if (work.dir / "scan.json").exists() else {}
            old = before.get("files", {})
            terms, found = scan(work.repo, a.words + before.get("words", []), work.dir.resolve())
            save(work.dir / "scan.json", {"words": terms, "found": len(found), "files": {f: old.get(f, "") for f in found[:SCAN_LIMIT]}})
            print("%d files hold these words, the first %d are to be read." % (len(found), min(len(found), SCAN_LIMIT)))
        if a.command == "approve":
            work.approve(a.what, a.by, a.force)
        print(work.next())
        return 0
    except (Unusable, OSError) as error:
        print("error: %s" % error, file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
