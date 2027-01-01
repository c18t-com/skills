"""python3 -m unittest discover -s tests"""
import contextlib
import copy
import io
import json
import random
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import calc  # noqa: E402
import sf  # noqa: E402

HEAVY = {"cap": 15, "min": 5, "group": "always", "parallel": 9}
LIGHT = {"cap": 10, "min": 4, "group": "small-only", "parallel": 9}


def example(name):
    return json.loads((ROOT / "example" / name).read_text(encoding="utf-8"))


def run(*args):
    out, err = io.StringIO(), io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
        code = sf.main([str(a) for a in args])
    return code, out.getvalue() + err.getvalue()


class Base(unittest.TestCase):
    maxDiff = None

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.tmp)
        self.repo, self.dir = self.tmp / "repo", self.tmp / "specs" / "batch"
        (self.repo / "src").mkdir(parents=True)
        (self.repo / "src/batch.py").write_text("class Batch:\n    status = 'finished'\n")
        (self.repo / "src/other.py").write_text("nothing here\n")

    def start(self, repo=False):
        code, text = run("init", self.dir, "--feature", "Approve a batch", "--workflow", self.tmp / "specs/workflow.json",
                         *(["--repo", self.repo] if repo else []))
        self.assertEqual(code, 0, text)
        return text

    def put(self, name, value):
        path = self.tmp / "specs/workflow.json" if name == "workflow.json" else self.dir / name
        path.write_text(json.dumps(value), encoding="utf-8")

    def fill(self, *names):
        for name in names or ("workflow.json", "spec.json", "plan.json"):
            self.put(name, example(name))

    def step(self, expected, *contains):
        code, text = run("next", self.dir)
        self.assertEqual(code, 0, text)
        self.assertTrue(text.startswith("STEP: %s\n" % expected), text)
        for c in contains:
            self.assertIn(c, text)
        return text


class Journey(Base):
    def test_from_idea_to_tickets(self):
        self.assertIn("STEP: workflow", self.start(repo=True))
        self.fill("workflow.json")
        self.step("scan")
        code, text = run("scan", self.dir, "Batch")
        self.assertIn("STEP: read", text)
        self.assertIn("src/batch.py", text)
        self.assertNotIn("other.py", text)
        scan = json.loads((self.dir / "scan.json").read_text())
        scan["files"]["src/batch.py"] = "holds the status"
        self.put("scan.json", scan)
        self.step("questions", "T1.1", "T2.2", "more after these")
        self.fill("spec.json")
        self.step("approve spec")
        self.assertEqual(run("approve", self.dir, "plan", "--by", "Ann")[0], 1)
        self.assertEqual(run("approve", self.dir, "spec", "--by", "Ann")[0], 0)
        self.step("pieces", "write at least one")
        (self.repo / "src/report.py").write_text("from batch import Batch\n")
        plan = example("plan.json")
        {p["id"]: p for p in plan["pieces"]}["D"]["files"] = ["src/batch.py"]
        self.put("plan.json", plan)
        self.step("impact", "src/report.py (mentions src/batch.py)")
        self.assertNotIn("other.py", (self.dir / "impact.json").read_text())
        self.put("impact.json", {"files": {"src/batch.py": {"src/report.py": "only reads the class name"}}})
        self.step("approve plan", "8 pieces, 4 tickets, 37 points", "31 points (20 without grouping)")
        (self.repo / "src/report.py").unlink()
        self.fill("plan.json")
        self.step("approve plan", "8 pieces, 4 tickets, 37 points", "31 points (20 without grouping)")
        self.assertEqual(run("approve", self.dir, "plan", "--by", "Ann")[0], 0)
        self.step("done")
        text = (self.dir / "tickets.md").read_text(encoding="utf-8")
        for c in ("T3 Approve or reject a batch, with its audit trail", "T1 --> T3", "| AC8.1 | H | T4 |", "Component: Batches", "test evidence attached"):
            self.assertIn(c, text)
        self.assertEqual((self.dir / "tickets.csv").read_text().splitlines()[0], "id,title,level,points,blocked_by,Component,body")
        page = (self.dir / "tickets.html").read_text(encoding="utf-8")
        for c in ('id="T4"', "Approve or reject a batch, with its audit trail", 'class="link crit f-T1 t-T3"', "<dd>a finished batch", "<b>Level 1</b>", "2 in parallel",
                  '<ol class="steps">', "test evidence attached", 'for="r-all">Close'):  # the whole ticket is in the page, not only its links
            self.assertIn(c, page)
        self.assertEqual(page.count('<path class="link'), 3)
        self.assertNotIn("http", page)  # nothing is fetched: the file is read offline

    def test_a_ticket_over_the_cap_is_kept_only_if_the_user_decides(self):
        self.start()
        self.fill()
        flow, plan = example("workflow.json"), example("plan.json")
        flow["override"] = {"cap": 5, "min": 2, "because": "small team"}
        for p in plan["pieces"]:
            p["cannot_cut"] = "one window"
        self.put("workflow.json", flow)
        self.put("plan.json", plan)
        run("approve", self.dir, "spec", "--by", "Ann")
        self.step("approve plan", "over the cap of 5", "--force")
        code, text = run("approve", self.dir, "plan", "--by", "Ann")
        self.assertEqual(code, 1)
        self.assertIn("over the cap", text)
        self.assertEqual(run("approve", self.dir, "plan", "--by", "Ann", "--force")[0], 0)
        self.step("done")
        self.assertTrue(json.loads((self.dir / "state.json").read_text())["approvals"]["plan"]["forced"])

    def test_a_change_makes_approvals_fall(self):
        self.start()
        self.fill()
        run("approve", self.dir, "spec", "--by", "Ann")
        run("approve", self.dir, "plan", "--by", "Ann")
        self.step("done")
        plan = example("plan.json")
        plan["pieces"][0]["title"] = "Other"
        self.put("plan.json", plan)
        self.step("approve plan")
        spec = example("spec.json")
        spec["rules"][0]["title"] = "Other"
        self.put("spec.json", spec)
        self.step("approve spec")

    def test_open_question_closes_the_gate_unless_forced(self):
        self.start()
        self.fill()
        spec = example("spec.json")
        spec["answers"]["T8.3"] = {"status": "open", "text": "Unknown", "who": "Bob"}
        self.put("spec.json", spec)
        self.step("open questions", "T8.3", "Bob")
        self.assertEqual(run("approve", self.dir, "spec", "--by", "Ann")[0], 1)
        self.assertEqual(run("approve", self.dir, "spec", "--by", "Ann", "--force")[0], 0)
        self.step("approve plan")
        self.assertEqual((self.dir / "tickets.md").read_text().count("Who must be trained"), 4)

    def test_init_twice_is_refused(self):
        self.start()
        self.assertEqual(run("init", self.dir, "--feature", "x")[0], 1)

    def test_french(self):
        self.start()
        self.fill()
        flow = example("workflow.json")
        flow["answers"]["language"] = "fr"
        self.put("workflow.json", flow)
        run("approve", self.dir, "spec", "--by", "Ann")
        self.step("approve plan")
        self.assertIn("Critères d'acceptation", (self.dir / "tickets.md").read_text(encoding="utf-8"))
        self.assertIn("2 en parallèle", (self.dir / "tickets.html").read_text(encoding="utf-8"))
        self.assertIn("Qui peut le faire ?", (self.dir / "spec.md").read_text(encoding="utf-8"))


class Checks(Base):
    def setUp(self):
        super().setUp()
        self.start()
        self.fill()

    def spec(self, change, step, *contains):
        value = example("spec.json")
        change(value)
        self.put("spec.json", value)
        self.step(step, *contains)

    def plan(self, change, *contains):
        self.put("spec.json", example("spec.json"))
        run("approve", self.dir, "spec", "--by", "Ann")
        value = example("plan.json")
        change(value, {p["id"]: p for p in value["pieces"]})
        self.put("plan.json", value)
        self.step("pieces", *contains)

    def test_sources(self):
        self.spec(lambda s: s["answers"]["T2.1"].update(source="assumed"), "questions", "T2.1: source must be one of user, document, code")
        self.spec(lambda s: s["answers"]["T6.3"].update(source="code"), "questions", "needs 'refs'")
        self.spec(lambda s: s["answers"].pop("W1"), "questions", "Who assesses the impact")
        self.spec(lambda s: s["answers"].update(T99={}), "questions", "unknown question")
        self.spec(lambda s: s["answers"]["T4.3"].update(status="n/a", text=" "), "questions", "'text' is empty")

    def test_references_must_exist(self):
        repo = self.repo
        self.assertIsNone(sf.bad_ref(repo, "src/batch.py:2"))
        for ref in ("src/batch.py:3", "src/none.py:1", "../specs/workflow.json:1", "src/batch.py", 5, None):
            self.assertTrue(sf.bad_ref(repo, ref), ref)

    def test_rules(self):
        self.spec(lambda s: s["rules"][3]["criteria"][0].update(then="it answers quickly"), "rules", "AC4.1: vague (quickly)")
        self.spec(lambda s: s["rules"][3]["criteria"][0].update(then="une réponse rapide"), "rules", "rapide")
        self.spec(lambda s: s["rules"][3]["criteria"][0].update(then="it answers quickly", exact_because="name of a mode"), "approve spec")
        self.spec(lambda s: s["rules"][3].update(criteria=[]), "rules", "R4: needs at least one criterion")
        self.spec(lambda s: s["rules"][3].update(id="R1"), "rules", "R1: id used twice")
        self.spec(lambda s: s.update(actors=[]), "rules", "actors")

    def test_plan(self):
        self.plan(lambda v, p: p["H"].update(covers=["AC7.1"]), "AC8.1 is covered by no piece")
        self.plan(lambda v, p: p["D"]["moves"].append({"move": "R", "data": "lot"}), "'lot' is not declared")
        self.plan(lambda v, p: p["D"].update(uses=["ghost"]), "uses ghost, which no piece creates")
        self.plan(lambda v, p: p["A"].update(uses=["audit trail"]), "loop between pieces: A -> E -> D -> A")
        self.plan(lambda v, p: p["H"].update(uses=[]), "reads the new data 'audit entry' written by E, F")
        self.plan(lambda v, p: p["A"].update(effort=["magic"]), "unknown effort magic")
        self.plan(lambda v, p: p["C"].update(effort=["data_migration", "technical_large"]), "C weighs 19, over the cap of 15")
        self.plan(lambda v, p: p["B"].update(moves=[{"move": "R", "data": "batch"}]), "at least an entry")
        self.plan(lambda v, p: p["B"].update(creates=["audit trail"]), "already created by")

    def test_a_ticket_shipped_alone_breaks_nothing(self):
        self.plan(lambda v, p: p["D"].pop("keeps"), "D: changes what exists (data batch). Say in 'keeps' what still works")
        self.plan(lambda v, p: p["B"].update(files=["src/batch.py"]), "B: changes what exists (file src/batch.py)")
        self.plan(lambda v, p: p["D"]["keeps"].update(what="it works correctly"), "D: 'keeps' is vague (correctly)")
        self.plan(lambda v, p: p["D"]["keeps"].pop("where"), "D: 'keeps' needs 'where', the code or the test that shows it today")
        self.plan(lambda v, p: p["D"].update(keeps="it still works"), "D: 'keeps' needs 'what'")
        self.plan(lambda v, p: p["H"].update(hidden=True), "H is hidden and no visible piece needs it: nothing opens it")
        self.plan(lambda v, p: p["A"].update(widens="rights table"), "'rights table' is widened by A and removed by no piece")
        self.plan(lambda v, p: p["H"].update(removes="rights table"), "H removes 'rights table', which no piece widens")
        self.plan(lambda v, p: p["H"].update(hidden="yes"), "H: hidden must be true or false")

    def test_the_old_way_is_removed_last(self):
        plan = example("plan.json")
        pieces = {p["id"]: p for p in plan["pieces"]}
        pieces["A"]["widens"] = pieces["H"]["removes"] = "rights table"
        self.assertIn("A", calc.derive_needs(plan["pieces"])["H"])

    def test_the_piece_that_removes_the_old_way_may_cover_nothing(self):
        plan = example("plan.json")
        {p["id"]: p for p in plan["pieces"]}["A"].update(widens="rights table", keeps={"what": "The old rights still open the screen", "where": "src/batch.py:1"})
        plan["pieces"].append({"id": "Z", "title": "Remove the old rights", "removes": "rights table", "effort": ["technical_small"],
                               "keeps": {"what": "The new rights open the screen", "where": "src/batch.py:1"}, "test": {"actor": "quality", "place": "rights"}})
        self.assertEqual(sf.check_plan(plan, example("spec.json"), example("workflow.json"), None), [])
        self.assertIn("Remove the old rights", sf.build(example("spec.json"), plan, example("workflow.json"), [])[2])

    def test_tickets_say_what_still_works_and_what_is_hidden(self):
        plan = example("plan.json")
        {p["id"]: p for p in plan["pieces"]}["C"]["hidden"] = True
        tickets, text = sf.build(example("spec.json"), plan, example("workflow.json"), [])[1:3]
        self.assertEqual([t["hidden"] for t in tickets], [False, True, False, False])
        self.assertIn("**Hidden until**: T3", text)
        self.assertIn("Nobody can do these steps by hand while this ticket is hidden (until T3, T4)", text)
        self.assertIn("**Still works**", text)
        self.assertIn("| Still works | A finished batch", text)
        self.assertIn("- An approved batch stays Approved (src/batch.py:2)", text)

    def test_the_warnings_are_in_the_language_of_the_tickets(self):
        flow, plan = example("workflow.json"), example("plan.json")
        flow["answers"]["language"] = "fr"
        flow["override"] = {"cap": 5, "because": "small team"}
        {p["id"]: p for p in plan["pieces"]}["C"]["cannot_cut"] = "une seule fenêtre"
        text = sf.build(example("spec.json"), plan, flow, [])[2]
        self.assertIn("pèse 6, au-dessus du plafond de 5 (une seule fenêtre)", text)
        self.assertIn("peuvent avancer en parallèle mais modifient les mêmes fichiers", text)
        self.assertNotIn("weighs", text)

    def test_a_ticket_of_several_pieces_needs_its_own_title(self):
        plan = example("plan.json")
        del plan["titles"]["A+B"]
        pieces, result = sf.calculate(plan, example("workflow.json"))
        self.assertEqual(sf.after_split(plan, example("workflow.json"), pieces, result), ['titles."A+B" is missing: these pieces ship as one ticket, name what they give together'])

    def test_nothing_is_written_through_a_link(self):
        with tempfile.TemporaryDirectory() as tmp:
            target, link = Path(tmp) / "target.txt", Path(tmp) / "tickets.json"
            target.write_text("mine")
            link.symlink_to(target)
            self.assertRaises(sf.Unusable, sf.save, link, {})
            self.assertEqual(target.read_text(), "mine")

    def test_no_cell_of_the_sheet_can_run_as_a_formula(self):
        flow = example("workflow.json")
        flow["answers"]["fields"] = {"=Evil": " =1+1"}
        sheet = sf.build(example("spec.json"), example("plan.json"), flow, [])[3]
        self.assertIn("'=Evil", sheet)
        self.assertIn("' =1+1", sheet)

    def test_a_ticket_over_the_cap_is_said_with_its_reason(self):
        flow, plan = example("workflow.json"), example("plan.json")
        flow["override"] = {"cap": 5, "because": "small team"}
        {p["id"]: p for p in plan["pieces"]}["C"]["cannot_cut"] = "one signature window"
        text = sf.build(example("spec.json"), plan, flow, [])[2]
        self.assertIn("weighs 6, over the cap of 5 (one signature window): the user decides to keep it", text)

    def test_the_spec_lists_an_open_question_once(self):
        spec = example("spec.json")
        spec["more_questions"] = [{"question": "Where are refunds kept?", "who": "Dana", "answer": "", "source": "assumed"}]
        still_open = sf.check_answers(spec, example("workflow.json"), None)[2]
        text = sf.render_spec(spec, example("workflow.json"), still_open)
        self.assertEqual(text.count("Where are refunds kept?"), 1)
        self.assertNotIn("(?)", text)

    def test_an_open_question_is_written_once_in_a_ticket(self):
        spec = example("spec.json")
        spec["more_questions"] = [{"question": "Where are refunds kept?", "who": "Dana", "answer": "", "source": "assumed"}]
        still_open = sf.check_answers(spec, example("workflow.json"), None)[2]
        text = sf.build(spec, example("plan.json"), example("workflow.json"), still_open)[2]
        self.assertIn("- Q1 Where are refunds kept?\n", text)
        self.assertNotIn("- Q1 \n", text)

    def test_what_still_works_is_shown_in_the_code(self):
        plan = example("plan.json")
        {p["id"]: p for p in plan["pieces"]}["D"]["keeps"]["where"] = "src/batch.py:9"
        self.assertIn("D: 'keeps' needs 'where', the code or the test that shows it today: src/batch.py:9: the file has 2 lines",
                      sf.check_plan(plan, example("spec.json"), example("workflow.json"), self.repo))

    def test_contract_removes_a_dependency(self):
        plan = example("plan.json")
        self.assertEqual(calc.derive_needs(plan["pieces"])["E"], {"D"})
        self.assertEqual(calc.derive_needs(plan["pieces"], {"decision service": "api.md"})["E"], set())

    def test_field_to_ask(self):
        flow = example("workflow.json")
        flow["answers"]["fields"] = {"Component": "ask"}
        self.put("workflow.json", flow)
        self.plan(lambda v, p: None, 'fields."A+B"."Component" is missing')

    def test_workflow_values(self):
        for key, bad in (("ticket_days", 0), ("ticket_days", "5"), ("overhead_days", 9), ("parallel", 0), ("manual_tests", "yes"),
                         ("fields", ["x"]), ("steps", "a"), ("ticket_days", True)):
            flow = example("workflow.json")
            flow["answers"][key] = bad
            self.put("workflow.json", flow)
            with self.subTest(key=key, bad=bad):
                self.step("workflow", "Correct", key)
        flow = example("workflow.json")
        flow["answers"].update(manual_tests=False, shared_tests=None)
        self.assertEqual(sf.check_workflow(flow), ([], []))

    def test_csv_cannot_hold_a_formula(self):
        plan = example("plan.json")
        plan["titles"]["C"] = "=1+1"
        spec, flow = example("spec.json"), example("workflow.json")
        self.assertIn("'=1+1", sf.build(spec, plan, flow, [])[3])

    def test_the_graph_cannot_hold_a_script(self):
        plan = example("plan.json")
        plan["titles"]["C"] = "<script>alert(1)</script>"
        page = sf.build(example("spec.json"), plan, example("workflow.json"), [])[4]
        self.assertNotIn("<script>alert", page)
        self.assertIn("&lt;script&gt;alert(1)", page)

    def test_a_wide_level_goes_on_several_lines(self):
        import graph
        ticket = lambda i, needs: {"id": "T%d" % i, "title": "x", "level": 2 if needs else 1, "points": 9, "blocked_by": needs, "critical": False,  # noqa: E731
                                   "hidden": False, "rules": [], "criteria": [], "pieces": [], "keeps": [], "files": [], "opened_by": [], "done": [], "steps": [], "assumed": [], "open": []}
        page = graph.render("F", [ticket(1, [])] + [ticket(i, ["T1"]) for i in range(2, 12)], {}, sf.data("labels.json")["en"])
        tops = {int(s.split("top:")[1].split("px")[0]) for s in page.split('<label class="tk')[1:]}
        self.assertEqual(len(tops), 5)  # one line for level 1, four for the ten tickets of level 2, three to a line

    def test_damaged_files_never_crash(self):
        """Any value replaced by nonsense gives a step or a clean error."""
        def places(value, path=()):
            yield path
            for k, v in (value.items() if isinstance(value, dict) else enumerate(value) if isinstance(value, list) else ()):
                yield from places(v, path + (k,))
        rnd, crashes = random.Random(1), []
        for name in ("workflow.json", "spec.json", "plan.json"):
            full = example(name)
            spots = [p for p in places(full) if p]
            for spot in rnd.sample(spots, min(130, len(spots))):
                for junk in (None, 7, "", "x", [], {}, [1], {"a": 1}, True):
                    value = copy.deepcopy(full)
                    target = value
                    for k in spot[:-1]:
                        target = target[k]
                    target[spot[-1]] = junk
                    self.fill()
                    self.put(name, value)
                    try:
                        run("approve", self.dir, "spec", "--by", "Ann")
                        run("next", self.dir)
                    except Exception as error:
                        crashes.append((name, spot, junk, repr(error)))
        self.assertEqual(sorted({"%s %s" % (c[0], c[3]) for c in crashes}), [], len(crashes))


def random_pieces(rnd):
    ids = ["P%02d" % i for i in range(rnd.randint(1, 13))]
    return {p: {"weight": rnd.randint(1, 18), "needs": {d for d in ids[:i] if rnd.random() < .25},
                "session": rnd.choice("xyz"), "files": []} for i, p in enumerate(ids)}


class Calculation(Base):
    def test_example(self):
        pieces, _ = sf.calculate(example("plan.json"), example("workflow.json"))
        shape = lambda flow: {t["key"]: (t["weight"], t["level"]) for t in calc.split(pieces, flow)["tickets"]}  # noqa: E731
        self.assertEqual(shape(HEAVY), {"A+B": (9, 1), "C": (6, 1), "D+E+F": (14, 2), "G+H": (8, 3)})
        light = calc.split(pieces, LIGHT)
        self.assertEqual((len(light["tickets"]), light["critical"]["weight"]), (7, 23))

    def test_same_files_same_bytes(self):
        spec, flow = example("spec.json"), example("workflow.json")
        wanted = sf.build(spec, example("plan.json"), flow, [])[2:]
        for seed in range(20):
            plan, rnd = example("plan.json"), random.Random(seed)
            rnd.shuffle(plan["pieces"])
            for p in plan["pieces"]:
                for key in ("moves", "uses", "creates", "covers", "files"):
                    rnd.shuffle(p[key])
            self.assertEqual(sf.build(spec, plan, flow, [])[2:], wanted)

    def test_promises_on_random_plans(self):
        for seed in range(400):
            pieces = random_pieces(random.Random(seed))
            for flow in (HEAVY, LIGHT):
                r = calc.split(pieces, flow)
                where = {p: t for t in r["tickets"] for p in t["pieces"]}
                self.assertEqual(sorted(p for t in r["tickets"] for p in t["pieces"]), sorted(pieces))
                self.assertTrue(all(t["weight"] <= flow["cap"] or len(t["pieces"]) == 1 for t in r["tickets"]))
                self.assertTrue(all(where[d] is where[p] or where[d]["level"] < where[p]["level"] for p in pieces for d in pieces[p]["needs"]))
                self.assertGreaterEqual(r["critical"]["weight"], r["critical"]["fine"])

    def test_no_merge_that_creates_a_loop(self):
        piece = lambda w, needs, s: {"weight": w, "needs": set(needs), "session": s, "files": []}  # noqa: E731
        r = calc.split({"A": piece(5, "", "p"), "B": piece(14, "A", "q"), "C": piece(5, "B", "p")}, HEAVY)
        self.assertEqual([t["key"] for t in r["tickets"]], ["A", "B", "C"])

    def test_same_move_counts_once(self):
        move = {"move": "R", "data": "batch"}
        self.assertEqual(calc.weigh_piece({"moves": [move, dict(move), {"move": "W", "data": "batch"}], "effort": ["a", "a"]}, {"a": 3}), 5)

    def test_settings(self):
        base = {"ticket_days": 5, "overhead_days": 2, "manual_tests": True, "shared_tests": True, "parallel": 1}
        s = calc.settings(base)
        self.assertEqual((s["cap"], s["min"], s["group"]), (9, 4.5, "always"))
        self.assertEqual(calc.settings({**base, "shared_tests": False})["group"], "small-only")
        self.assertEqual(calc.settings({**base, "overhead_days": 0})["group"], "small-only")
        s = calc.settings(base, [{"weight": w, "days": 4} for w in (4, 8, 10, 12, 30)])
        self.assertEqual(s["cap"], 15)
        self.assertIn("WIDE", s["speed"])
        self.assertEqual(calc.settings(base, [], {"cap": 20, "because": "x"})["cap"], 20)


if __name__ == "__main__":
    unittest.main()
