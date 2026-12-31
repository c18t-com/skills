"""The calculation: weights, dependencies, grouping, levels, critical path.

Pure functions, no file access. Same input = same output, whatever the order
in which the pieces are written.
"""
import statistics
from itertools import combinations

MOVES = {"E": "entry", "X": "exit", "R": "read", "W": "write"}
GUESSED_SPEED = 3.0   # points per day of work, until the user has a history
HEAVY_SHARE = 0.25    # fixed cost / duration of a ticket, from which grouping pays off
MIN_HISTORY = 5


def weigh_piece(piece, effort):
    """1 point per distinct (movement, data group), plus the points of each effort code."""
    moves = {(m["move"], m["data"]) for m in piece.get("moves", [])}
    return len(moves) + sum(effort[code] for code in sorted(set(piece.get("effort", []))))


def derive_needs(pieces, contracts=()):
    """A piece needs the pieces that create what it uses, unless a contract is agreed, and those that widen what it removes."""
    maker = {thing: p["id"] for p in pieces for thing in p.get("creates", [])}
    needs = {p["id"]: {maker[u] for u in p.get("uses", [])
                       if u in maker and maker[u] != p["id"] and u not in contracts} for p in pieces}
    for p in pieces:  # the old way is removed after the piece that made the new one work beside it
        needs[p["id"]] |= {w["id"] for w in pieces if "removes" in p and w.get("widens") == p["removes"]} - {p["id"]}
    return needs


def settings(answers, history=(), override=None):
    """cap, min and group, from the size of a good ticket and its fixed cost in days."""
    days, fixed = answers["ticket_days"], answers["overhead_days"]
    if len(history) >= MIN_HISTORY:
        speeds = [h["weight"] / (h["days"] - fixed) for h in history]
        speed = statistics.median(speeds)
        source = "median of %d shipped tickets, from %.1f to %.1f" % (len(speeds), min(speeds), max(speeds))
        if max(speeds) > 3 * min(speeds):
            source += ". WIDE: the weight predicts the duration poorly here"
    else:
        speed, source = GUESSED_SPEED, "a guess: fewer than %d shipped tickets given" % MIN_HISTORY
    cap = max(1.0, round(speed * (days - fixed), 1))
    low = round(min(cap / 2, max(1.0, speed * fixed)), 1)
    heavy = fixed >= HEAVY_SHARE * days
    together = heavy and answers["manual_tests"] and bool(answers.get("shared_tests"))
    result = {"cap": cap, "min": low, "group": "always" if together else "small-only",
              "parallel": answers["parallel"], "speed": "%.1f points per day of work (%s)" % (speed, source)}
    if override:
        result.update({k: override[k] for k in ("cap", "min", "group") if k in override})
    return result


def graph(pieces, groups):
    """group index -> indexes of the groups it needs"""
    owner = {pid: i for i, group in enumerate(groups) for pid in group}
    return {i: {owner[d] for pid in group for d in pieces[pid]["needs"]} - {i}
            for i, group in enumerate(groups)}


def order(needs):
    """index -> level, 1 = needs nothing. None if there is a loop."""
    level, left = {}, dict(needs)
    while left:
        ready = [i for i, deps in left.items() if all(d in level for d in deps)]
        if not ready:
            return None
        level.update({i: 1 + max((level[d] for d in needs[i]), default=0) for i in ready})
        for i in ready:
            del left[i]
    return level


def find_loop(needs):
    """One loop as a list of ids whose first and last are the same, or None."""
    left = {p: set(d) for p, d in needs.items()}
    while True:
        ready = [p for p, deps in left.items() if not deps & set(left)]
        if not ready:
            break
        for p in ready:
            del left[p]
    if not left:
        return None
    path, node = [], min(left)
    while node not in path:
        path.append(node)
        node = min(left[node] & set(left))
    return path[path.index(node):] + [node]


def every_need(needs):
    """id -> everything it needs, directly or not (no loop allowed)"""
    found = {}
    for i in sorted(order(needs), key=order(needs).get):
        found[i] = set(needs[i]).union(*[found[d] for d in needs[i]])
    return found


def weigh(pieces, group):
    return sum(pieces[p]["weight"] for p in group)


def critical(pieces, groups):
    """(weight, indexes) of the heaviest chain of dependent groups"""
    needs = graph(pieces, groups)
    level, best = order(needs), {}
    for i in sorted(level, key=lambda i: (level[i], groups[i])):
        before = max((best[d] for d in sorted(needs[i])), key=lambda b: b[0], default=(0, []))
        best[i] = (before[0] + weigh(pieces, groups[i]), before[1] + [i])
    return max((best[i] for i in sorted(best)), key=lambda b: b[0])


def regroup(pieces, flow):
    groups = [(p,) for p in sorted(pieces)]
    while True:
        best = None
        for a, b in combinations(groups, 2):
            merged = tuple(sorted(a + b))
            weight = weigh(pieces, merged)
            if weight > flow["cap"]:
                continue
            same = len({pieces[p]["session"] for p in merged}) == 1
            small = min(weigh(pieces, a), weigh(pieces, b)) < flow["min"]
            linked = any(d in b for p in a for d in pieces[p]["needs"]) or \
                any(d in a for p in b for d in pieces[p]["needs"])
            if not ((same and flow["group"] == "always") or (small and (same or linked))):
                continue
            after = sorted([g for g in groups if g not in (a, b)] + [merged])
            if order(graph(pieces, after)) is None:
                continue
            key = (not same, critical(pieces, after)[0], weight, merged)
            if best is None or key < best[0]:
                best = (key, after)
        if best is None:
            return groups
        groups = best[1]


def split(pieces, flow):
    """pieces: id -> {title, weight, needs, session, files}. No loop allowed."""
    fine = [(p,) for p in sorted(pieces)]
    groups = regroup(pieces, flow)
    level = order(graph(pieces, groups))
    groups = [groups[i] for i in sorted(level, key=lambda i: (level[i], groups[i]))]
    needs = graph(pieces, groups)
    level = order(needs)
    weight, chain = critical(pieces, groups)
    tickets = [{"id": "T%d" % (i + 1), "key": "+".join(g), "pieces": list(g), "level": level[i],
                "weight": weigh(pieces, g), "needs": ["T%d" % (d + 1) for d in sorted(needs[i])],
                "critical": i in chain} for i, g in enumerate(groups)]
    warnings = []
    for t in tickets:
        if t["weight"] < flow["min"]:
            warnings.append("%s weighs %g, under the minimum of %g, and nothing could take it" % (t["id"], t["weight"], flow["min"]))
    before = every_need(needs)
    for i, j in combinations(range(len(groups)), 2):
        shared = {f for p in groups[i] for f in pieces[p]["files"]} & {f for p in groups[j] for f in pieces[p]["files"]}
        if shared and i not in before[j] and j not in before[i]:
            warnings.append("T%d and T%d can run in parallel but change the same files: %s" % (i + 1, j + 1, ", ".join(sorted(shared))))
    for n in range(1, max(level.values()) + 1):
        width = sum(1 for v in level.values() if v == n)
        if width > flow["parallel"]:
            warnings.append("level %d has %d tickets for %d at a time: start with the critical path" % (n, width, flow["parallel"]))
    return {"tickets": tickets, "warnings": warnings, "total": sum(p["weight"] for p in pieces.values()),
            "critical": {"weight": weight, "tickets": ["T%d" % (i + 1) for i in chain], "fine": critical(pieces, fine)[0]}}
