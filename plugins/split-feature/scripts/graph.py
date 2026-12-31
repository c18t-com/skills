"""The page that shows the split: tickets as boxes, level by level, with their links.

One pure function, no file access. The page is whole: no network, no library, no script.
A hidden radio button per ticket holds which one is selected; the style sheet does the rest.
"""
import html

MAX_WIDTH = 880  # a level wider than this goes on several lines
HEIGHT, GAP_X, LINE_GAP, BAND_GAP, PAD, LABEL = 124, 28, 28, 60, 20, 112

# The colours of docs/palette.css, copied: the page must be readable alone.
CSS = """
:root{color-scheme:light dark;
--bg:light-dark(oklch(0.985 0 0),oklch(0.145 0 0));--band:light-dark(oklch(0.955 0 0),oklch(0.18 0 0));
--raise:light-dark(oklch(1 0 0),oklch(0.225 0 0));--line:light-dark(oklch(0.89 0 0),oklch(0.3 0 0));
--edge:light-dark(oklch(0.62 0 0),oklch(0.54 0 0));--text:light-dark(oklch(0.15 0 0),oklch(0.97 0 0));
--muted:light-dark(oklch(0.44 0 0),oklch(0.74 0 0));
--accent:light-dark(oklch(0.546 0.245 262.881),oklch(0.707 0.165 254.624));
--accent-bg:light-dark(oklch(0.96 0.02 254.604),color-mix(in oklab,oklch(0.707 0.165 254.624) 20%,oklch(0.225 0 0)));
--warn:light-dark(color-mix(in oklab,oklch(0.82 0.14 80) 28%,oklch(1 0 0)),color-mix(in oklab,oklch(0.82 0.14 80) 15%,oklch(0.225 0 0)));
--warn-ink:light-dark(oklch(0.46 0.11 68),oklch(0.84 0.13 80));
--ok-ink:light-dark(oklch(0.45 0.12 150),oklch(0.8 0.15 150));
--sans:system-ui,-apple-system,'Segoe UI',sans-serif;--mono:ui-monospace,'SF Mono',Menlo,Consolas,monospace;--ease:cubic-bezier(0.16,1,0.3,1)}
*{box-sizing:border-box}
html{scrollbar-color:var(--edge) transparent}
body{margin:0;background:var(--bg);color:var(--text);font:400 0.875rem/1.5 var(--sans);font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased}
::selection{background:var(--accent);color:var(--bg)}
h1,h2,h3,p,dl,dd,ul{margin:0;padding:0}
ul{list-style:none}
.pick{position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none}
.page{max-width:96rem;margin:0 auto;padding:2.25rem 2rem 4rem}
h1{font-size:1.75rem;line-height:1.2;font-weight:700;letter-spacing:-0.02em;text-wrap:balance;max-width:28ch}
.head{display:flex;flex-wrap:wrap;align-items:end;justify-content:space-between;gap:1.5rem 3rem;margin-bottom:1.75rem}
.stats{display:flex;flex-wrap:wrap;gap:1rem 0}
.stats div{padding:0 1.5rem;border-left:1px solid var(--line)}
.stats div:first-child{padding-left:0;border-left:0}
.stats dd{font-size:1.375rem;line-height:1.2;font-weight:650;letter-spacing:-0.01em}
.stats dt{color:var(--muted);font-size:.8125rem}
.stats small{display:block;font-size:.75rem}
.cols{display:grid;grid-template-columns:minmax(0,1fr) 21rem;gap:1.5rem;align-items:start}
.canvas{border:1px solid var(--line);border-radius:14px;background:var(--bg);min-width:0}
.scroll{overflow-x:auto;padding:1rem}
.graph{position:relative;margin:0 auto}
.graph svg{position:absolute;inset:0;overflow:visible;pointer-events:none}
.band{position:absolute;left:0;right:0;background:var(--band);border-radius:12px}
.lvl{position:absolute;left:1rem;top:1.1rem;color:var(--muted);font-size:.75rem;line-height:1.45}
.lvl b{display:block;color:var(--text);font-size:.875rem;font-weight:650}
.link{fill:none;stroke:var(--edge);stroke-width:1.5;transition:opacity .2s var(--ease),stroke .2s var(--ease)}
.link.crit{stroke:var(--accent);stroke-width:2.25}
.tk{position:absolute;background:var(--raise);border:1px solid var(--line);border-radius:10px;padding:.6rem .75rem .55rem;cursor:pointer;
display:flex;flex-direction:column;gap:.15rem;box-shadow:0 1px 2px oklch(0 0 0/.05),0 8px 18px -10px oklch(0 0 0/.22);
transition:opacity .2s var(--ease),transform .2s var(--ease),box-shadow .2s var(--ease)}
.tk:hover{transform:translateY(-2px);box-shadow:0 1px 2px oklch(0 0 0/.06),0 14px 24px -12px oklch(0 0 0/.32)}
.tk.crit{border-color:var(--accent);background:var(--accent-bg)}
.tk.hid{border-style:dashed;border-color:var(--edge)}
.tk.crit.hid{border-color:var(--accent)}
.top{display:flex;align-items:baseline;gap:.5rem}
.id{font-weight:700;letter-spacing:.01em}
.pts{margin-left:auto;color:var(--muted);font-size:.8125rem;white-space:nowrap}
.ttl{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;line-height:1.3;font-weight:500}
.meta{color:var(--muted);font-size:.75rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:auto}
.see{display:flex;align-items:center;gap:.35rem;font-size:.75rem;white-space:nowrap;overflow:hidden;color:var(--ok-ink)}
.see.off{color:var(--warn-ink)}
.see svg,.chips svg{position:static;flex:none;width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round}
.legend{display:flex;flex-wrap:wrap;gap:.5rem 1.5rem;padding:.8rem 1.25rem;border-top:1px solid var(--line);color:var(--muted);font-size:.8125rem}
.legend i{display:inline-block;vertical-align:-3px;margin-right:.45rem;width:1.5rem;height:.95rem;border-radius:4px;border:1px solid var(--line);background:var(--raise)}
.legend i.crit{border-color:var(--accent);background:var(--accent-bg)}
.legend i.hid{border-style:dashed;border-color:var(--edge)}
.legend i.arrow{border:0;border-radius:0;background:none;border-top:1.5px solid var(--edge);height:0;vertical-align:3px}
.side{position:sticky;top:1.25rem;max-height:calc(100vh - 2.5rem);overflow-y:auto;border:1px solid var(--line);border-radius:14px;background:var(--raise);padding:1.1rem 1.25rem 1.4rem}
.side h2{font-size:1.0625rem;line-height:1.3;font-weight:650;letter-spacing:-0.01em;text-wrap:balance}
.side h3{font-size:.75rem;font-weight:600;color:var(--muted);margin:1.2rem 0 .4rem}
.hint{color:var(--muted);font-size:.8125rem;margin-top:.2rem}
.detail{display:none}
.back{display:inline-block;color:var(--muted);font-size:.8125rem;cursor:pointer;margin-bottom:.8rem;border-radius:4px}
.back:hover{color:var(--text)}
.num{color:var(--accent);font-weight:700;font-size:.8125rem;letter-spacing:.02em}
.chips{display:flex;flex-wrap:wrap;gap:.35rem;margin-top:.7rem}
.chips span{display:inline-flex;align-items:center;gap:.3rem;font-size:.75rem;padding:.15rem .55rem;border-radius:999px;background:var(--band);color:var(--muted);white-space:nowrap}
.chips .c-crit{background:var(--accent-bg);color:var(--accent)}
.chips .c-off{background:var(--warn);color:var(--warn-ink)}
.chips .c-on{color:var(--ok-ink)}
.ref{display:flex;align-items:baseline;gap:.6rem;padding:.4rem .55rem;margin:0 -.55rem;border-radius:7px;cursor:pointer;line-height:1.35}
.ref:hover{background:var(--band)}
.ref b{font-weight:700;flex:none;min-width:1.6rem}
.ref span{margin-left:auto;padding-left:.5rem;color:var(--muted);font-size:.8125rem;white-space:nowrap}
.rows li{padding:.4rem 0;border-top:1px solid var(--line);line-height:1.4}
.rows li:first-child{border-top:0;padding-top:.1rem}
.rows b{font-weight:650;margin-right:.35rem}
.rows span{color:var(--muted);white-space:nowrap}
code{font:.78rem var(--mono);color:var(--muted);overflow-wrap:anywhere}
.files{margin-top:1.2rem}.files summary{font-size:.75rem;font-weight:600;color:var(--muted);cursor:pointer;margin-bottom:.4rem}
@media (max-width:1040px){.cols{grid-template-columns:minmax(0,1fr)}.side{position:static;max-height:none}}
@media (prefers-reduced-motion:reduce){*{transition:none!important}.tk:hover{transform:none}}
:is(.graph:has(.tk:hover),body:has(.pick:checked) .graph) :is(.tk,.link){opacity:.26}
body:has(.pick:checked) .overview{display:none}
"""

ICONS = ('<svg width="0" height="0" style="position:absolute" aria-hidden="true"><symbol id="eye" viewBox="0 0 16 16">'
         '<path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8s-2.4 4.5-6.5 4.5S1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/></symbol>'
         '<symbol id="eye-off" viewBox="0 0 16 16"><path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8s-2.4 4.5-6.5 4.5S1.5 8 1.5 8z"/><path d="M2.5 2.5l11 11"/></symbol></svg>')
EYE = '<svg aria-hidden="true"><use href="#%s"/></svg>'
MARKER = '<marker id="m%s" viewBox="0 0 8 8" refX="1" refY="4" markerWidth="%d" markerHeight="%d" orient="auto"><path d="M0 0L8 4L0 8z" fill="var(--%s)"/></marker>'


def esc(value):
    return html.escape(str(value))


def place(tickets):
    """Where everything goes: ticket id -> (x, y, width, line), the lines, the bands of the levels, and the size."""
    wide = {t["id"]: 164 + 5 * min(t["points"], 20) for t in tickets}
    length = lambda line: sum(wide[i] for i in line) + GAP_X * (len(line) - 1)  # noqa: E731
    lines, tops, bands, y = [], [], [], 0
    for level in sorted({t["level"] for t in tickets}):
        mine, first = sorted((t for t in tickets if t["level"] == level), key=lambda t: int(t["id"][1:])), len(lines)
        lines.append([])
        for t in mine:
            if lines[-1] and length(lines[-1] + [t["id"]]) > MAX_WIDTH:
                lines.append([])
            lines[-1].append(t["id"])
        count = len(lines) - first
        tops += [y + PAD + n * (HEIGHT + LINE_GAP) for n in range(count)]
        height = 2 * PAD + count * HEIGHT + (count - 1) * LINE_GAP
        bands.append((level, y, height, len(mine), sum(t["points"] for t in mine)))
        y += height + BAND_GAP
    width = max(max(map(length, lines)), 570)
    where = {}
    for n, line in enumerate(lines):
        x = LABEL + PAD + (width - length(line)) / 2
        for i in line:
            where[i] = (round(x), tops[n], wide[i], n)
            x += wide[i] + GAP_X
    return where, lines, bands, LABEL + width + 2 * PAD, y - BAND_GAP


def spread(count, width):
    """Where the arrows touch a side of a box, so that they do not all leave from one point."""
    step = min(22, (width - 64) / max(count - 1, 1))
    return [(n - (count - 1) / 2) * step for n in range(count)]


def curve(x1, y1, x2, y2):
    return "C%g %g %g %g %g %g" % (x1, (y1 + y2) / 2, x2, (y1 + y2) / 2, x2, y2)


def links(tickets, where, lines, path):
    """One arrow per need. An arrow that jumps a level goes between the boxes of that level, never behind one."""
    centre = lambda i: where[i][0] + where[i][2] / 2  # noqa: E731
    leave, arrive = {}, {}
    for t in tickets:
        after = sorted((o["id"] for o in tickets if t["id"] in o["blocked_by"]), key=centre)
        before = sorted(t["blocked_by"], key=centre)
        leave.update({(t["id"], o): centre(t["id"]) + d for o, d in zip(after, spread(len(after), where[t["id"]][2]))})
        arrive.update({(o, t["id"]): centre(t["id"]) + d for o, d in zip(before, spread(len(before), where[t["id"]][2]))})
    out, used = [], {}
    for t in tickets:
        for need in t["blocked_by"]:
            x, y = leave[need, t["id"]], where[need][1] + HEIGHT
            end = arrive[need, t["id"]]
            d = "M%g %g" % (x, y)
            for n in range(where[need][3] + 1, where[t["id"]][3]):
                boxes = [where[i] for i in lines[n]]
                gaps = [boxes[0][0] - GAP_X / 2] + [b[0] + b[2] + GAP_X / 2 for b in boxes]
                gap = min(gaps, key=lambda g: abs(g - (x + end) / 2))
                taken = used[n, gap] = used.get((n, gap), 0) + 1
                gap += (taken // 2) * 6 * (1 if taken % 2 else -1)
                top = boxes[0][1]
                d += curve(x, y, gap, top - 10) + "L%g %g" % (gap, top + HEIGHT + 10)
                x, y = gap, top + HEIGHT + 10
            crit = (need, t["id"]) in zip(path, path[1:])
            out.append((crit, '<path class="link%s f-%s t-%s" d="%s" marker-end="url(#m%s)"/>' % (
                " crit" if crit else "", need, t["id"], d + curve(x, y, end, where[t["id"]][1] - 8), "c" if crit else "")))
    return "".join(text for _, text in sorted(out, key=lambda pair: pair[0]))  # the critical path is drawn last, on top


def render(feature, tickets, criteria, lab):
    """tickets: those of tickets.json. criteria: id -> its sentence."""
    by = {t["id"]: t for t in tickets}
    where, lines, bands, width, height = place(tickets)
    path = [t["id"] for t in tickets if t["critical"]]
    points = lab["points"].lower()
    opens = {t["id"]: [o["id"] for o in tickets if t["id"] in o["blocked_by"]] for t in tickets}

    def seen(t, chip=False):
        text = "%s %s" % (lab["hidden"], ", ".join(t["opened_by"])) if t["hidden"] else lab["visible"]
        cls = ("c-off" if t["hidden"] else "c-on") if chip else ("see off" if t["hidden"] else "see")
        return '<span class="%s">%s%s</span>' % (cls, EYE % ("eye-off" if t["hidden"] else "eye"), esc(text))

    def ref(i):
        return '<label class="ref" for="r-%s"><b>%s</b>%s<span>%g %s</span></label>' % (i, i, esc(by[i]["title"]), by[i]["points"], esc(points))

    stats = [(len(tickets), lab["tickets"].lower(), ""), ("%g" % sum(t["points"] for t in tickets), points, ""),
             (max(b[3] for b in bands), lab["parallel"], ""),
             ("%g" % sum(by[i]["points"] for i in path), lab["critical_points"], " → ".join(path)),
             (sum(1 for t in tickets if t["hidden"]), lab["hidden_count"], "")]
    head = '<header class="head"><h1>%s</h1><dl class="stats">%s</dl></header>' % (esc(lab["split"] % feature), "".join(
        "<div><dd>%s</dd><dt>%s%s</dt></div>" % (value, esc(name), "<small>%s</small>" % note if note else "") for value, name, note in stats))

    rules = []
    cards, details, radios = [], [], ['<input type="radio" name="pick" id="r-all" checked hidden>']
    for t in tickets:
        i = t["id"]
        x, y, w, _ = where[i]
        meta = "%d %s" % (len(t["criteria"]), lab["criterion"].lower() if len(t["criteria"]) == 1 else lab["criteria_short"]) if t["criteria"] else ""
        radios.append('<input class="pick" type="radio" name="pick" id="r-%s" aria-label="%s %s">' % (i, i, esc(t["title"])))
        cards.append('<label class="tk%s%s" id="%s" for="r-%s" style="left:%dpx;top:%dpx;width:%dpx;height:%dpx">'
                     '<span class="top"><span class="id">%s</span><span class="pts">%g %s</span></span><span class="ttl">%s</span><span class="meta">%s</span>%s</label>' % (
                         " crit" if t["critical"] else "", " hid" if t["hidden"] else "", i, i, x, y, w, HEIGHT, i, t["points"], esc(points), esc(t["title"]), esc(meta), seen(t)))
        near = ",".join("#" + n for n in [i] + t["blocked_by"] + opens[i]) + ",.link.f-%s,.link.t-%s" % (i, i)
        rules.append(":is(.graph:has(#%s:hover),body:has(#r-%s:checked) .graph) :is(%s){opacity:1}" % (i, i, near))
        rules.append("body:has(#r-%s:checked) #d-%s{display:block}" % (i, i))
        rules.append("body:has(#r-%s:checked) #%s{box-shadow:0 0 0 2px var(--bg),0 0 0 4px var(--accent)}" % (i, i))
        rules.append("body:has(#r-%s:focus-visible) #%s{outline:2px solid var(--accent);outline-offset:3px}" % (i, i))
        parts = [(lab["waits_for"], "".join(map(ref, t["blocked_by"])) or '<p class="hint">%s</p>' % esc(lab["starts_now"])),
                 (lab["unblocks"], "".join(map(ref, opens[i]))),
                 (lab["criteria"], rows(esc(criteria.get(c, "")) for c in t["criteria"])),
                 (lab["keeps"], rows(esc(k["what"]) for k in t["keeps"])),
                 (lab["pieces"], rows("%s <span>%g %s</span>" % (esc(p["title"]), p["points"], esc(points)) for p in t["pieces"]) if len(t["pieces"]) > 1 else ""),
                 ]
        files = '<details class="files"><summary>%s (%d)</summary>%s</details>' % (esc(lab["files"]), len(t["files"]), rows("<code>%s</code>" % esc(f) for f in t["files"])) if t["files"] else ""
        chips = "<span>%g %s</span><span>%s %d</span>%s%s" % (t["points"], esc(points), esc(lab["level"]), t["level"],
                                                               '<span class="c-crit">%s</span>' % esc(lab["critical"]) if t["critical"] else "", seen(t, chip=True))
        details.append('<article class="detail" id="d-%s"><label class="back" for="r-all">← %s</label><div class="num">%s</div><h2>%s</h2><p class="chips">%s</p>%s</article>' % (
            i, esc(lab["whole"]), i, esc(t["title"]), chips, "".join("<h3>%s</h3>%s" % (esc(name), inside) for name, inside in parts if inside) + files))

    lanes = "".join('<div class="band" style="top:%dpx;height:%dpx"><div class="lvl"><b>%s %d</b>%s<br>%g %s</div></div>' % (
        top, tall, esc(lab["level"]), level, "%d %s" % (count, esc(lab["parallel"])) if count > 1 else esc(lab["alone"]), total, esc(points))
        for level, top, tall, count, total in bands)
    graph = ('<section class="canvas"><div class="scroll"><div class="graph" style="width:%dpx;height:%dpx">%s<svg width="%d" height="%d"><defs>%s%s</defs>%s</svg>%s</div></div>'
             '<div class="legend"><span><i class="crit"></i>%s</span><span><i class="hid"></i>%s</span><span><i class="arrow"></i>%s</span></div></section>' % (
                 width, height, lanes, width, height, MARKER % ("", 7, 7, "edge"), MARKER % ("c", 6, 6, "accent"), links(tickets, where, lines, path), "".join(cards),
                 esc(lab["legend_critical"]), esc(lab["legend_hidden"]), esc(lab["legend_arrow"])))
    overview = '<div class="overview"><h2>%s</h2><p class="hint">%s</p>%s</div>' % (esc(lab["order"]), esc(lab["pick"]), "".join(
        "<h3>%s %d</h3>%s" % (esc(lab["level"]), level, "".join(ref(t["id"]) for t in tickets if t["level"] == level)) for level, _, _, _, _ in bands))
    title = esc(lab["split"] % feature)
    return ('<!doctype html>\n<html lang="%s"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            '<title>%s</title><style>%s%s</style>\n<body>%s%s<div class="page">%s<div class="cols">%s<aside class="side">%s%s</aside></div></div></body></html>\n' % (
                lab["lang"], title, CSS, "".join(rules), ICONS, "".join(radios), head, graph, overview, "".join(details)))


def rows(items):
    items = list(items)
    return '<ul class="rows">%s</ul>' % "".join("<li>%s</li>" % item for item in items) if items else ""
