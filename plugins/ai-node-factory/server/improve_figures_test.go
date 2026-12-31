package main

import (
	"crypto/rand"
	"fmt"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/types/known/timestamppb"

	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
	"github.com/c18t-com/ai-node-factory/server/runs"
	"github.com/c18t-com/ai-node-factory/server/workflow"
)

// kept saves an ended run of a workflow, made by hand to know its dates.
func (s *session) kept(id string, visits ...*factoryv1.Visit) {
	s.t.Helper()
	folder, err := runs.Open(filepath.Join(s.home, "runs"), rand.Text())
	if err != nil {
		s.t.Fatal(err)
	}
	defer func() { _ = folder.Close() }()
	if err := folder.Save(&factoryv1.Run{
		Id: rand.Text(), Folder: s.Folder, Workflow: s.shows(id).GetWorkflow(), Visits: visits,
		EndedAt: timestamppb.Now(), Stopped: true,
	}); err != nil {
		s.t.Fatal(err)
	}
}

// olderAndCurrent splits what Claude receives between the two versions of a workflow.
func olderAndCurrent(t *testing.T, given string) (current, older string) {
	t.Helper()
	_, after, found := strings.Cut(given, "## Runs of the current workflow")
	current, older, both := strings.Cut(after, "## Runs of an older version")
	if !found || !both {
		t.Fatalf("got %q; want both versions", given)
	}
	return current, older
}

func TestRunFigures(t *testing.T) {
	t.Parallel()
	path := flow("start > a, a > b, b > end")
	fresh := func(t *testing.T) (*session, string) {
		s := begin(t, t.TempDir(), t.TempDir())
		return s, s.imports(path)
	}

	t.Run("workflow-assistant: Step that looped", func(t *testing.T) {
		s := begin(t, t.TempDir(), t.TempDir())
		looping := posix("test -f ok || { echo broken-thing; false; }")
		tests := &factoryv1.Check{Commands: []*factoryv1.Command{looping}}
		s.follows(flow("start > a, a > tests, tests.pass > b, tests.fail > a, b > end", check("tests", tests)))
		s.answered(s.calls("finish_step", finish("a"), ""))
		s.write("ok", "")
		s.answered(s.calls("finish_step", finish("a"), ""))
		s.ends(s.run)
		given := s.improved(s.flow)
		has(t, part(t, given, "a"), "passes: 2")
		has(t, part(t, given, "tests"),
			"passes: 2", "fail ×1", "pass ×1", "`"+looping.Run+"` ×1", "broken-thing\n")
	})
	t.Run("workflow-assistant: Tokens and cost", func(t *testing.T) {
		s, id := fresh(t)
		s.counts(0, 0, 0, 0, 1, "")
		s.ran(id)
		s.starts(id, request)
		s.call("listen", nil, "")
		s.counts(10, 20, 30, 40, 1.5, "")
		s.ends(s.run)
		has(t, part(t, s.improved(id), "a"),
			"10 input, 20 output, 30 cache read, 40 cache write", "$0.50", "counted on 1 of 2 runs")
	})
	t.Run("workflow-assistant: Very long text", func(t *testing.T) {
		s := begin(t, t.TempDir(), t.TempDir())
		long := &factoryv1.Check{Commands: []*factoryv1.Command{posix(`head -c 10000 /dev/zero | tr '\0' x; exit 1`)}}
		s.follows(flow("start > a, a > tests, tests.pass > b, tests.fail > a, b > end", check("tests", long)))
		s.answered(s.calls("finish_step", finish("a"), ""))
		s.ends(s.run)
		given := part(t, s.improved(s.flow), "tests")
		if kept := strings.Count(given, "x"); kept < 300 || kept > 500 {
			t.Errorf("Claude receives %d of the 10000 characters", kept)
		}
	})
	t.Run("workflow-assistant: Answer of the developer", func(t *testing.T) {
		s, _ := on(t, path)
		waiting := s.calls("ask", map[string]any{"question": "Which currency?"}, "")
		s.asked(s.run)
		s.mustAnswer(&factoryv1.Answer{Text: "Always yen"})
		s.answered(waiting)
		s.ends(s.run)
		has(t, part(t, s.improved(s.flow), "a"), `developer said: Always yen (asked: "Which currency?")`)
	})
	t.Run("an answer about a command is given with the command", func(t *testing.T) {
		for choice, want := range map[factoryv1.Choice]string{
			factoryv1.Choice_CHOICE_REFUSE:       "Asked to run npm install: refuse",
			factoryv1.Choice_CHOICE_ALLOW:        "Asked to run npm install: allow",
			factoryv1.Choice_CHOICE_ALWAYS_ALLOW: "Asked to run npm install: always_allow",
			factoryv1.Choice_CHOICE_UNSPECIFIED:  `Use yarn (asked: "May I run npm install?")`,
		} {
			t.Run(choice.String(), func(t *testing.T) {
				s, _ := on(t, one(strict))
				waiting := s.calls("ask_to_run", map[string]any{"command": "npm install", "why": "To install"}, "")
				s.asked(s.run)
				answer := &factoryv1.Answer{Choice: choice}
				if choice == factoryv1.Choice_CHOICE_UNSPECIFIED {
					answer.Text = "Use yarn"
				}
				s.mustAnswer(answer)
				s.answered(waiting)
				s.ends(s.run)
				given := part(t, s.improved(s.flow), "a")
				has(t, given, "developer said: "+want)
				hasNot(t, given, "unspecified")
			})
		}
	})
	t.Run("an approval and a chosen path are given with what was asked", func(t *testing.T) {
		s := begin(t, t.TempDir(), t.TempDir())
		s.follows(flow("start > size, size.small > a, size.big > a, a > ok, ok.approved > end, ok.changes > a",
			intersection("size", &factoryv1.Intersection{}), approval("ok", &factoryv1.Approval{Message: "Ship it?"})))
		choosing := s.calls("choose_path", map[string]any{
			"step": "size", "path": "small", "reason": "It may be", "sure": false,
		}, "")
		s.asked(s.run)
		s.mustAnswer(&factoryv1.Answer{Choice: factoryv1.Choice_CHOICE_PATH, Path: "big"})
		s.answered(choosing)
		finishing := s.calls("finish_step", finish("a"), "")
		s.asked(s.run)
		s.mustAnswer(&factoryv1.Answer{Text: "Add tests"})
		s.answered(finishing)
		s.ends(s.run)
		given := s.improved(s.flow)
		has(t, part(t, given, "size"), `developer said: Big change (asked: "It may be")`)
		has(t, part(t, given, "ok"), `developer said: Add tests (asked: "Ship it?")`)
	})
	t.Run("a check passed although it failed is told as failed", func(t *testing.T) {
		failing := posix("echo broken-thing; false")
		tests := &factoryv1.Check{Commands: []*factoryv1.Command{failing}, Attempts: 1, GoOnAnyway: true}
		s := begin(t, t.TempDir(), t.TempDir())
		s.follows(flow("start > a, a > tests, tests.pass > b, tests.fail > a, b > end", check("tests", tests)))
		told := s.answered(s.calls("finish_step", finish("a"), ""))
		hasNot(t, told, "broken-thing")
		s.ends(s.run)
		given := part(t, s.improved(s.flow), "tests")
		has(t, given, "fail, gone on anyway ×1", "failure:\n`"+failing.Run+"`:\nbroken-thing")
		hasNot(t, given, "pass ×")
	})
	t.Run("going on anyway, asked by the developer, is told as failed", func(t *testing.T) {
		failing := posix("echo broken-thing; false")
		tests := &factoryv1.Check{Commands: []*factoryv1.Command{failing}, Attempts: 1}
		s := begin(t, t.TempDir(), t.TempDir())
		s.follows(flow("start > a, a > tests, tests.pass > b, tests.fail > a, b > end", check("tests", tests)))
		waiting := s.calls("finish_step", finish("a"), "")
		s.asked(s.run)
		s.mustAnswer(&factoryv1.Answer{Choice: factoryv1.Choice_CHOICE_GO_ON})
		s.answered(waiting)
		s.ends(s.run)
		given := part(t, s.improved(s.flow), "tests")
		has(t, given, "fail, gone on anyway ×1", "failure:\n`"+failing.Run+"`:\nbroken-thing",
			`developer said: Go on anyway (asked: "It failed: echo broken-thing; false: failed. What now?")`)
		hasNot(t, given, "pass ×")
	})

	t.Run("a command allowed to fail is not told as a failure of the check", func(t *testing.T) {
		optional := posix("echo never-mind; false")
		optional.MayFail = true
		tests := &factoryv1.Check{
			Commands: []*factoryv1.Command{optional, posix("echo broken-thing; false")}, Attempts: 1, GoOnAnyway: true,
		}
		s := begin(t, t.TempDir(), t.TempDir())
		s.follows(flow("start > a, a > tests, tests.pass > b, tests.fail > a, b > end", check("tests", tests)))
		s.answered(s.calls("finish_step", finish("a"), ""))
		s.ends(s.run)
		given := part(t, s.improved(s.flow), "tests")
		has(t, given, "broken-thing\n")
		hasNot(t, given, "never-mind\n")
	})
	t.Run("a workflow that could not run, gone on anyway, is told with its reason", func(t *testing.T) {
		s := begin(t, t.TempDir(), t.TempDir())
		child := s.imports(flow("start > x, x > end"))
		s.follows(flow("start > a, a > go, go > end", another("go", &factoryv1.RunWorkflow{WorkflowId: child})))
		if _, err := s.files.DeleteWorkflow(t.Context(), connect.NewRequest(&factoryv1.DeleteWorkflowRequest{
			Id: child,
		})); err != nil {
			t.Fatal(err)
		}
		s.calls("finish_step", finish("a"), "")
		s.asked(s.run)
		s.mustAnswer(&factoryv1.Answer{Choice: factoryv1.Choice_CHOICE_GO_ON})
		s.becomes(s.run, "finished", func(v *factoryv1.WatchRunResponse) bool {
			return v.GetState() == factoryv1.RunState_RUN_STATE_FINISHED
		})
		given := part(t, s.improved(s.flow), "go")
		has(
			t,
			given,
			"fail, gone on anyway ×1",
			"failure:\nIt no longer exists",
			"developer said: Go on anyway (asked:",
		)
	})
	t.Run("the answer to a step that keeps coming back is given with what was asked", func(t *testing.T) {
		s, id := fresh(t)
		// As the run keeps it: the question of a loop leaves no entry.
		s.kept(id, &factoryv1.Visit{Step: "a", StartedAt: timestamppb.Now(), Entries: []*factoryv1.Entry{
			{From: factoryv1.From_FROM_DEVELOPER, Text: "Go on"},
		}})
		has(t, part(t, s.improved(id), "a"), `developer said: Go on (asked: "This step keeps coming back. Go on?")`)
	})
	t.Run("a message that answers nothing is not given as an answer", func(t *testing.T) {
		s, _ := on(t, path)
		s.call("say", map[string]any{"text": "Working on it."}, "")
		s.tells("Use yen")
		s.ends(s.run)
		given := part(t, s.improved(s.flow), "a")
		has(t, given, "developer said: Use yen")
		hasNot(t, given, "(asked:")
	})
	t.Run("the words of the latest runs are kept", func(t *testing.T) {
		s, id := fresh(t)
		for _, run := range []string{"old", "new"} {
			visit := &factoryv1.Visit{Step: "a", StartedAt: timestamppb.Now()}
			for i := range 4 {
				visit.Entries = append(visit.Entries, &factoryv1.Entry{
					From: factoryv1.From_FROM_DEVELOPER, Text: fmt.Sprintf("%s-%d", run, i),
				})
			}
			s.kept(id, visit)
		}
		given := part(t, s.improved(id), "a")
		has(t, given, "old-3", "new-0", "new-3")
		hasNot(t, given, "old-2")
	})
	// The runs on disk hold these sentences: changing one would tell old failures as successes.
	t.Run("the sentences that saved runs hold are still recognised", func(t *testing.T) {
		for _, sentence := range []string{
			"Going on although it failed", "Out of attempts, going on although it failed",
		} {
			s, id := fresh(t)
			s.kept(id, &factoryv1.Visit{
				Step: "a", StartedAt: timestamppb.Now(), Output: "out",
				Entries: []*factoryv1.Entry{{From: factoryv1.From_FROM_SYSTEM, Text: sentence}},
			})
			has(t, part(t, s.improved(id), "a"), "fail, gone on anyway ×1")
		}
	})
	t.Run("a note on a step does not make the runs older", func(t *testing.T) {
		s, id := fresh(t)
		s.ran(id)
		a := proto.CloneOf(workflow.Step(s.shows(id).GetWorkflow(), "a"))
		a.Note = "Only for the developer."
		s.edits(id, &factoryv1.Edit{Change: &factoryv1.Edit_SetStep{SetStep: a}})
		given := s.improved(id)
		has(t, given, "## Runs of the current workflow: 1")
		hasNot(t, given, "older version:")
	})
	t.Run("another model in the settings makes the runs older", func(t *testing.T) {
		s, id := fresh(t)
		s.ran(id)
		s.edits(id, &factoryv1.Edit{Change: &factoryv1.Edit_SetSettings{
			SetSettings: &factoryv1.ClaudeStep{Model: factoryv1.Model_MODEL_HAIKU},
		}})
		given := s.improved(id)
		has(t, given, "## Runs of an older version: 1")
		hasNot(t, given, "current workflow:")
	})
	t.Run("a link removed then made again leaves the runs current", func(t *testing.T) {
		s, id := fresh(t)
		s.ran(id)
		link := &factoryv1.Link{From: "start", Output: "out", To: "a"}
		s.edits(id, &factoryv1.Edit{Change: &factoryv1.Edit_Link{
			Link: &factoryv1.Link{From: "start", Output: "out"},
		}})
		s.edits(id, &factoryv1.Edit{Change: &factoryv1.Edit_Link{Link: link}})
		has(t, s.improved(id), "## Runs of the current workflow: 1")
	})
	t.Run("workflow-assistant: Step changed since", func(t *testing.T) {
		s, id := fresh(t)
		ranOnce := func() {
			s.starts(id, request)
			s.call("listen", nil, "")
			s.call("finish_step", finish("a"), "")
			s.ends(s.run)
		}
		ranOnce()
		s.edits(id, &factoryv1.Edit{Change: &factoryv1.Edit_Tidy{Tidy: &factoryv1.Tidy{}}})
		given := s.improved(id)
		has(t, given, "## Runs of the current workflow: 1")
		hasNot(t, given, "older version:", "differs from", "no longer exists")
		s.changed(id, messageOf(t, given), change{"answer": "Nothing useful."})

		b := proto.CloneOf(workflow.Step(s.shows(id).GetWorkflow(), "b"))
		b.GetClaude().Instructions = "Do b better."
		s.edits(id, &factoryv1.Edit{Change: &factoryv1.Edit_SetStep{SetStep: b}})
		ranOnce()
		current, older := olderAndCurrent(t, s.improved(id))
		has(t, part(t, older, "b"), "differs from")
		hasNot(t, part(t, older, "a"), "differs from")
		has(t, part(t, older, "a"), "passes: 1")
		has(t, part(t, current, "a"), "passes: 1")
		hasNot(t, current, "differs from")
	})
	t.Run("workflow-assistant: Link changed since", func(t *testing.T) {
		s := begin(t, t.TempDir(), t.TempDir())
		id := s.imports(flow("start > a, a > b, b > ok, ok.approved > end, ok.changes > a",
			approval("ok", &factoryv1.Approval{Message: "Ship it?"})))
		s.ran(id)
		s.edits(id, &factoryv1.Edit{Change: &factoryv1.Edit_Link{Link: &factoryv1.Link{
			From: "ok", Output: "changes", To: "b",
		}}})
		s.ran(id)
		current, older := olderAndCurrent(t, s.improved(id))
		has(t, current, "### Step a ")
		has(t, older, "### Step a ")
		hasNot(t, older, "differs from")

		gone, _ := fresh(t)
		other := gone.imports(flow("start > x, x > end"))
		gone.kept(other, &factoryv1.Visit{Step: "removed", StartedAt: timestamppb.Now()})
		has(t, part(t, gone.improved(other), "removed"), "no longer exists")
	})
	t.Run("times are added, and only the latest words and the most frequent failures are kept", func(t *testing.T) {
		s, id := fresh(t)
		at := time.Date(2026, 1, 1, 10, 0, 0, 0, time.UTC)
		visit := func(minutes int) *factoryv1.Visit {
			return &factoryv1.Visit{
				Step:      "a",
				StartedAt: timestamppb.New(at),
				EndedAt:   timestamppb.New(at.Add(time.Duration(minutes) * time.Minute)),
			}
		}
		first, second := visit(40), visit(35)
		for i := range 6 {
			// The command i failed 6-i times: the last one is the least frequent.
			for range 6 - i {
				first.Actions = append(first.Actions, &factoryv1.Action{
					Target: fmt.Sprintf("command-%d", i), Outcome: factoryv1.Action_OUTCOME_FAILED,
				})
			}
			second.Entries = append(second.Entries, &factoryv1.Entry{
				From: factoryv1.From_FROM_DEVELOPER, Text: fmt.Sprintf("word-%d", i),
			})
		}
		s.kept(id, first, second)
		tests := s.imports(flow("start > t, t.pass > end, t.fail > end",
			check("t", &factoryv1.Check{Commands: []*factoryv1.Command{posix("true")}})))
		var failed []*factoryv1.Visit
		for i := range 4 {
			failed = append(failed, &factoryv1.Visit{
				Step: "t", StartedAt: timestamppb.New(at), Output: "fail", Result: fmt.Sprintf("result-%d", i),
			})
		}
		s.kept(tests, failed...)
		given := part(t, s.improved(id), "a")
		has(t, given, "time: 1 h 15 min", "command-0` ×6", "command-4` ×2", "word-1", "word-5")
		hasNot(t, given, "command-5", "word-0")
		s.hook("Interrupt", nil)
		given = part(t, s.improved(tests), "t")
		has(t, given, "result-1", "result-3")
		hasNot(t, given, "result-0")
	})
	t.Run("a small cost shows its figures", func(t *testing.T) {
		s, id := fresh(t)
		s.counts(0, 0, 0, 0, 1, "")
		s.starts(id, request)
		s.counts(1, 1, 1, 1, 1.003, "")
		s.ends(s.run)
		has(t, part(t, s.improved(id), "a"), "estimated cost $0.003;")
	})
	t.Run("each run is told with its request, shortened, on one line", func(t *testing.T) {
		s, id := fresh(t)
		s.starts(id, "Add the export\nto CSV "+strings.Repeat("x", 2000))
		s.call("listen", nil, "")
		s.ends(s.run)
		given := s.improved(id)
		has(t, given, "stopped, asked: Add the export to CSV xxx")
		if kept := strings.Count(given, "x"); kept > 600 {
			t.Errorf("Claude receives %d of the 2000 characters", kept)
		}
	})
	t.Run("a run stopped before it began is not one to read", func(t *testing.T) {
		s, id := fresh(t)
		s.follows(path)
		waiting := s.starts(id, request)
		if _, err := s.runs.EndRun(t.Context(), connect.NewRequest(&factoryv1.EndRunRequest{Id: waiting})); err != nil {
			t.Fatal(err)
		}
		if s.shows(id).GetHasRuns() {
			t.Error("offered with a run that never began")
		}
	})
}
