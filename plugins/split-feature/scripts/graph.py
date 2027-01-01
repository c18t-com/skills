"""The page that shows the split: tickets as boxes, level by level, with their links, and the whole text of each ticket.

One pure function, no file access. The page is whole: no network, no library, no script.
A hidden radio button per ticket holds which one is open; the style sheet does the rest.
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
--warn:light-dark(color-mix(in oklab,oklch(0.82 0.14 80) 22%,oklch(1 0 0)),color-mix(in oklab,oklch(0.82 0.14 80) 13%,oklch(0.225 0 0)));
--warn-line:light-dark(color-mix(in oklab,oklch(0.82 0.14 80) 60%,oklch(1 0 0)),color-mix(in oklab,oklch(0.82 0.14 80) 38%,oklch(0.225 0 0)));
--warn-ink:light-dark(oklch(0.46 0.11 68),oklch(0.84 0.13 80));
--ok-ink:light-dark(oklch(0.45 0.12 150),oklch(0.8 0.15 150));
--sans:system-ui,-apple-system,'Segoe UI',sans-serif;--mono:ui-monospace,'SF Mono',Menlo,Consolas,monospace;--ease:cubic-bezier(0.16,1,0.3,1)}
*{box-sizing:border-box}
html{scrollbar-color:var(--edge) transparent}
body{margin:0;background:var(--bg);color:var(--text);font:400 0.875rem/1.5 var(--sans);font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased}
::selection{background:var(--accent);color:var(--bg)}
h1,h2,h3,p,dl,dd,dt,ul,ol{margin:0;padding:0}
ul,ol{list-style:none}
svg.i{flex:none;width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round}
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
.canvas{border:1px solid var(--line);border-radius:14px;background:var(--bg);min-width:0}
.scroll{overflow-x:auto;padding:1rem}
.graph{position:relative;margin:0 auto}
.graph svg{position:absolute;inset:0;overflow:visible;pointer-events:none}
.band{position:absolute;left:0;right:0;background:var(--band);border-radius:12px}
.lvl{position:absolute;left:1rem;top:1.1rem;color:var(--muted);font-size:.75rem;line-height:1.45}
.lvl b{display:block;color:var(--text);font-size:.875rem;font-weight:650}
.link{fill:none;stroke:var(--edge);stroke-width:1.5;transition:opacity .2s var(--ease)}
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
.see svg.i,.chips svg.i{position:static;width:14px;height:14px}
.legend{display:flex;flex-wrap:wrap;gap:.5rem 1.5rem;padding:.8rem 1.25rem;border-top:1px solid var(--line);color:var(--muted);font-size:.8125rem}
.legend i{display:inline-block;vertical-align:-3px;margin-right:.45rem;width:1.5rem;height:.95rem;border-radius:4px;border:1px solid var(--line);background:var(--raise)}
.legend i.crit{border-color:var(--accent);background:var(--accent-bg)}
.legend i.hid{border-style:dashed;border-color:var(--edge)}
.legend i.arrow{border:0;border-radius:0;background:none;border-top:1.5px solid var(--edge);height:0;vertical-align:3px}
.order{margin-top:2rem;display:grid;grid-template-columns:repeat(auto-fit,minmax(18rem,1fr));gap:0 2.5rem}
.order h2,.order .hint{grid-column:1/-1}
.order h2{font-size:1.0625rem;font-weight:650;letter-spacing:-0.01em}
.order h3{font-size:.75rem;font-weight:600;color:var(--muted);margin:1.2rem 0 .4rem}
.hint{color:var(--muted);font-size:.8125rem}
.ref{display:flex;align-items:baseline;gap:.6rem;padding:.4rem .55rem;margin:0 -.55rem;border-radius:7px;cursor:pointer;line-height:1.35}
.ref:hover{background:var(--band)}
.ref b{font-weight:700;flex:none;min-width:1.6rem}
.ref span{margin-left:auto;padding-left:.5rem;color:var(--muted);font-size:.8125rem;white-space:nowrap}
.veil{position:fixed;inset:0;background:oklch(0 0 0/.4);opacity:0;pointer-events:none;transition:opacity .3s var(--ease);z-index:2}
.drawer{position:fixed;top:0;right:0;bottom:0;width:min(50rem,94vw);background:var(--bg);border-left:1px solid var(--line);
box-shadow:-28px 0 56px -28px oklch(0 0 0/.5);overflow-y:auto;translate:100% 0;visibility:hidden;transition:translate .32s var(--ease),visibility 0s .32s;z-index:3}
body:has(.pick:checked) .veil{opacity:1;pointer-events:auto}
body:has(.pick:checked) .drawer{translate:0 0;visibility:visible;transition:translate .32s var(--ease)}
.detail{display:none}
.dtop{position:sticky;top:0;z-index:1;background:var(--raise);padding:1rem 1.75rem 1.1rem;border-bottom:1px solid var(--line)}
.nav{display:flex;align-items:center;gap:.25rem;margin:0 -.5rem .7rem;color:var(--muted);font-size:.8125rem}
.nav label{display:inline-flex;align-items:center;gap:.35rem;padding:.3rem .5rem;border-radius:7px;cursor:pointer}
.nav label:hover{background:var(--band);color:var(--text)}
.nav .close{margin-left:auto}
.num{display:inline-block;font-weight:700;font-size:.75rem;letter-spacing:.03em;color:var(--accent);background:var(--accent-bg);padding:.1rem .5rem;border-radius:6px;margin-bottom:.45rem}
.dtop h2{font-size:1.375rem;line-height:1.22;font-weight:680;letter-spacing:-0.015em;text-wrap:balance;max-width:34ch}
.chips{display:flex;flex-wrap:wrap;gap:.35rem;margin-top:.7rem}
.chips span{display:inline-flex;align-items:center;gap:.3rem;font-size:.75rem;padding:.15rem .55rem;border-radius:999px;background:var(--band);color:var(--muted);white-space:nowrap}
.chips .c-crit{background:var(--accent-bg);color:var(--accent)}
.chips .c-off{background:var(--warn);color:var(--warn-ink)}
.chips .c-on{color:var(--ok-ink)}
.dbody{padding:1.25rem 1.75rem 3rem;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1rem}
.sec{grid-column:1/-1;border:1px solid var(--line);border-radius:12px;background:var(--raise);overflow:hidden}
.sec.half{grid-column:auto}
.sec>h3{display:flex;align-items:center;gap:.55rem;padding:.65rem 1rem;font-size:.875rem;font-weight:650;background:var(--band);border-bottom:1px solid var(--line)}
.sec>h3 svg.i{color:var(--muted)}
.count{margin-left:auto;font-weight:550;color:var(--muted);font-size:.75rem;padding:.05rem .5rem;border-radius:999px;background:var(--raise);border:1px solid var(--line)}
.sec>div{padding:.35rem 1rem .6rem}
.sec.ask{border-color:var(--warn-line)}
.sec.ask>h3{background:var(--warn);border-bottom-color:var(--warn-line);color:var(--warn-ink)}
.sec.ask>h3 svg.i{color:inherit}
.rows li{padding:.6rem max(0px,100% - 72ch) .6rem 0;border-top:1px solid var(--line);line-height:1.45}
.rows li:first-child{border-top:0}
.rows span{color:var(--muted);white-space:nowrap}
.gwt{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:.2rem .9rem}
.gwt dt{color:var(--muted);font-size:.8125rem;padding-top:.05rem}
.gwt dd:last-child{font-weight:550}
.steps li{display:grid;grid-template-columns:1.6rem minmax(0,1fr);gap:.1rem .75rem;padding:.75rem 0;border-top:1px solid var(--line)}
.steps li:first-child{border-top:0}
.steps .n{grid-row:1/4;width:1.6rem;height:1.6rem;display:grid;place-items:center;border-radius:50%;background:var(--band);color:var(--muted);font-size:.75rem;font-weight:650}
.steps .who{color:var(--muted);font-size:.75rem}
.steps .exp{display:flex;gap:.45rem;align-items:baseline;font-weight:550}
.steps .exp svg.i{align-self:center;color:var(--ok-ink)}
.note{color:var(--muted);font-size:.8125rem;padding:.7rem 0 .2rem;border-top:1px solid var(--line);max-width:70ch}
code{font:.78rem var(--mono);color:var(--muted);overflow-wrap:anywhere}
@media (max-width:44rem){.dbody{grid-template-columns:minmax(0,1fr)}.dtop,.dbody{padding-inline:1.1rem}}
@media (prefers-reduced-motion:reduce){*{transition:none!important}.tk:hover{transform:none}}
.graph:has(.tk:hover) :is(.tk,.link){opacity:.26}
"""

ICON_PATHS = {
    "eye": '<path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8s-2.4 4.5-6.5 4.5S1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/>',
    "eye-off": '<path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8s-2.4 4.5-6.5 4.5S1.5 8 1.5 8z"/><path d="M2.5 2.5l11 11"/>',
    "check": '<circle cx="8" cy="8" r="6.2"/><path d="M5.2 8.2l2 2 3.6-4.2"/>',
    "shield": '<path d="M8 1.8l5 1.9v4c0 3-2.1 5.300-5 6.500-2.900-1.200-5-3.500-5-6.500v-4z"/><path d="M5.800 8l1.600 1.600 2.800-3.200"/>',
    "list": '<path d="M6.500 4h7M6.500 8h7M6.500 12h7M2.500 4l.8.8 1.400-1.600M2.500 8l.8.8 1.400-1.600M2.500 12l.8.8 1.400-1.600"/>',
    "flag": '<path d="M3.500 14V2.500M3.500 3h8l-1.600 2.800L11.500 8.500h-8"/>',
    "in": '<path d="M2 8h8.500M7.500 5l3 3-3 3M13.500 2.500v11"/>',
    "out": '<path d="M5.500 8H14M11 5l3 3-3 3M2.500 2.500v11"/>',
    "ask": '<circle cx="8" cy="8" r="6.2"/><path d="M6.200 6.300a1.900 1.900 0 1 1 2.700 1.800c-.6.300-.9.700-.9 1.300"/><path d="M8 11.600v.1"/>',
    "note": '<path d="M3 2.500h7l3 3v8H3z"/><path d="M10 2.500v3h3M5.500 8.500h5M5.500 11h3.500"/>',
    "file": '<path d="M4 1.800h5l3 3v9.400H4z"/><path d="M9 1.800v3h3"/>',
    "parts": '<rect x="2" y="2" width="5" height="5" rx="1"/><rect x="9" y="2" width="5" height="5" rx="1"/><rect x="2" y="9" width="5" height="5" rx="1"/><rect x="9" y="9" width="5" height="5" rx="1"/>',
    "x": '<path d="M4 4l8 8M12 4l-8 8"/>',
    "left": '<path d="M10 3.500L5.500 8l4.500 4.500"/>',
    "right": '<path d="M6 3.500L10.500 8 6 12.500"/>',
    "arrow": '<path d="M2.500 8h10M9.500 5l3 3-3 3"/>',
}
ICONS = '<svg width="0" height="0" style="position:absolute" aria-hidden="true">%s</svg>' % "".join(
    '<symbol id="%s" viewBox="0 0 16 16">%s</symbol>' % pair for pair in ICON_PATHS.items())
MARKER = '<marker id="m%s" viewBox="0 0 8 8" refX="1" refY="4" markerWidth="%d" markerHeight="%d" orient="auto"><path d="M0 0L8 4L0 8z" fill="var(--%s)"/></marker>'


def icon(name):
    return '<svg class="i" aria-hidden="true"><use href="#%s"/></svg>' % name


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


def rows(items):
    items = list(items)
    return '<ul class="rows">%s</ul>' % "".join("<li>%s</li>" % item for item in items) if items else ""


def section(name, title, count, inside, cls=""):
    """One card of the drawer, or nothing when it would be empty."""
    if not inside:
        return ""
    return '<section class="sec%s"><h3>%s%s%s</h3><div>%s</div></section>' % (
        " " + cls if cls else "", icon(name), esc(title), '<span class="count">%d</span>' % count if count else "", inside)


def render(feature, tickets, criteria, lab):
    """tickets: those of tickets.json. criteria: id -> its given, when and then."""
    by = {t["id"]: t for t in tickets}
    where, lines, bands, width, height = place(tickets)
    path = [t["id"] for t in tickets if t["critical"]]
    points = lab["points"].lower()
    opens = {t["id"]: [o["id"] for o in tickets if t["id"] in o["blocked_by"]] for t in tickets}

    def seen(t, chip=False):
        text = "%s %s" % (lab["hidden"], ", ".join(t["opened_by"])) if t["hidden"] else lab["visible"]
        cls = ("c-off" if t["hidden"] else "c-on") if chip else ("see off" if t["hidden"] else "see")
        return '<span class="%s">%s%s</span>' % (cls, icon("eye-off" if t["hidden"] else "eye"), esc(text))

    def ref(i):
        return '<label class="ref" for="r-%s"><b>%s</b>%s<span>%g %s</span></label>' % (i, i, esc(by[i]["title"]), by[i]["points"], esc(points))

    stats = [(len(tickets), lab["tickets"].lower(), ""), ("%g" % sum(t["points"] for t in tickets), points, ""),
             (max(b[3] for b in bands), lab["parallel"], ""),
             ("%g" % sum(by[i]["points"] for i in path), lab["critical_points"], " → ".join(path)),
             (sum(1 for t in tickets if t["hidden"]), lab["hidden_count"], "")]
    title = esc(lab["split"] % feature)
    head = '<header class="head"><h1>%s</h1><dl class="stats">%s</dl></header>' % (title, "".join(
        "<div><dd>%s</dd><dt>%s%s</dt></div>" % (value, esc(name), "<small>%s</small>" % note if note else "") for value, name, note in stats))

    rules, cards, details = [], [], []
    radios = ['<input type="radio" name="pick" id="r-all" checked hidden>']
    for n, t in enumerate(tickets):
        i = t["id"]
        x, y, w, _ = where[i]
        meta = "%d %s" % (len(t["criteria"]), lab["criterion"].lower() if len(t["criteria"]) == 1 else lab["criteria_short"]) if t["criteria"] else ""
        radios.append('<input class="pick" type="radio" name="pick" id="r-%s" aria-label="%s %s">' % (i, i, esc(t["title"])))
        cards.append('<label class="tk%s%s" id="%s" for="r-%s" style="left:%dpx;top:%dpx;width:%dpx;height:%dpx">'
                     '<span class="top"><span class="id">%s</span><span class="pts">%g %s</span></span><span class="ttl">%s</span><span class="meta">%s</span>%s</label>' % (
                         " crit" if t["critical"] else "", " hid" if t["hidden"] else "", i, i, x, y, w, HEIGHT, i, t["points"], esc(points), esc(t["title"]), esc(meta), seen(t)))
        near = ",".join("#" + o for o in [i] + t["blocked_by"] + opens[i]) + ",.link.f-%s,.link.t-%s" % (i, i)
        rules.append(".graph:has(#%s:hover) :is(%s){opacity:1}" % (i, near))
        rules.append("body:has(#r-%s:checked) #d-%s{display:block}" % (i, i))
        rules.append("body:has(#r-%s:checked) #%s{box-shadow:0 0 0 2px var(--bg),0 0 0 4px var(--accent)}" % (i, i))
        rules.append("body:has(#r-%s:focus-visible) #%s{outline:2px solid var(--accent);outline-offset:3px}" % (i, i))
        gwt = ['<dl class="gwt"><dt>%s</dt><dd>%s</dd><dt>%s</dt><dd>%s</dd><dt>%s</dt><dd>%s</dd></dl>' % (
            esc(lab["given"]), esc(criteria[c]["given"]), esc(lab["when"].capitalize()), esc(criteria[c]["when"]), esc(lab["then"].capitalize()), esc(criteria[c]["then"]))
            for c in t["criteria"] if c in criteria]
        steps = "".join('<li><span class="n">%d</span><span class="who">%s · %s</span><span>%s</span><span class="exp">%s%s</span></li>' % (
            k + 1, esc(s["actor"]), esc(s["place"]), esc(s["action"]), icon("arrow"), esc(s["expected"])) for k, s in enumerate(t["steps"]))
        if steps:
            steps = '<ol class="steps">%s</ol>%s' % (steps, '<p class="note">%s</p>' % esc(lab["hidden_tests"] % ", ".join(t["opened_by"])) if t["hidden"] else "")
        body = (section("check", lab["criteria"], len(gwt), rows(gwt))
                + section("shield", lab["keeps"], len(t["keeps"]), rows(esc(k["what"]) for k in t["keeps"]))
                + section("list", lab["protocol"], len(t["steps"]), steps)
                + section("ask", lab["open"], len(t["open"]), rows(map(esc, t["open"])), "ask")
                + section("in", lab["waits_for"], len(t["blocked_by"]), "".join(map(ref, t["blocked_by"])) or '<p class="hint" style="padding:.6rem 0">%s</p>' % esc(lab["starts_now"]), "half")
                + section("out", lab["unblocks"], len(opens[i]), "".join(map(ref, opens[i])) or '<p class="hint" style="padding:.6rem 0">%s</p>' % esc(lab["none"]), "half")
                + section("flag", lab["done"], len(t["done"]), rows(map(esc, t["done"])), "half")
                + section("file", lab["files"], len(t["files"]), rows("<code>%s</code>" % esc(f) for f in t["files"]), "half")
                + (section("parts", lab["pieces"], len(t["pieces"]), rows("%s <span>%g %s</span>" % (esc(p["title"]), p["points"], esc(points)) for p in t["pieces"])) if len(t["pieces"]) > 1 else "")
                + section("note", lab["assumptions"], len(t["assumed"]), rows(map(esc, t["assumed"]))))
        before, after = tickets[n - 1]["id"] if n else None, tickets[n + 1]["id"] if n + 1 < len(tickets) else None
        nav = ('<nav class="nav">%s%s<label class="close" for="r-all">%s%s</label></nav>' % (
            '<label for="r-%s">%s%s</label>' % (before, icon("left"), before) if before else "",
            '<label for="r-%s">%s%s</label>' % (after, after, icon("right")) if after else "", esc(lab["close"]), icon("x")))
        chips = "<span>%g %s</span><span>%s %d</span>%s%s" % (t["points"], esc(points), esc(lab["level"]), t["level"],
                                                               '<span class="c-crit">%s</span>' % esc(lab["critical"]) if t["critical"] else "", seen(t, chip=True))
        details.append('<article class="detail" id="d-%s"><header class="dtop">%s<div class="num">%s</div><h2>%s</h2><p class="chips">%s</p></header><div class="dbody">%s</div></article>' % (
            i, nav, i, esc(t["title"]), chips, body))

    lanes = "".join('<div class="band" style="top:%dpx;height:%dpx"><div class="lvl"><b>%s %d</b>%s<br>%g %s</div></div>' % (
        top, tall, esc(lab["level"]), level, "%d %s" % (count, esc(lab["parallel"])) if count > 1 else esc(lab["alone"]), total, esc(points))
        for level, top, tall, count, total in bands)
    graph = ('<section class="canvas"><div class="scroll"><div class="graph" style="width:%dpx;height:%dpx">%s<svg width="%d" height="%d"><defs>%s%s</defs>%s</svg>%s</div></div>'
             '<div class="legend"><span><i class="crit"></i>%s</span><span><i class="hid"></i>%s</span><span><i class="arrow"></i>%s</span></div></section>' % (
                 width, height, lanes, width, height, MARKER % ("", 7, 7, "edge"), MARKER % ("c", 6, 6, "accent"), links(tickets, where, lines, path), "".join(cards),
                 esc(lab["legend_critical"]), esc(lab["legend_hidden"]), esc(lab["legend_arrow"])))
    order = '<section class="order"><h2>%s</h2><p class="hint">%s</p>%s</section>' % (esc(lab["order"]), esc(lab["pick"]), "".join(
        "<div><h3>%s %d</h3>%s</div>" % (esc(lab["level"]), level, "".join(ref(t["id"]) for t in tickets if t["level"] == level)) for level, _, _, _, _ in bands))
    return ('<!doctype html>\n<html lang="%s"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            '<title>%s</title><style>%s%s</style>\n<body>%s%s<div class="page">%s%s%s</div>'
            '<label class="veil" for="r-all"></label><aside class="drawer">%s</aside></body></html>\n' % (
                lab["lang"], title, CSS, "".join(rules), ICONS, "".join(radios), head, graph, order, "".join(details)))
