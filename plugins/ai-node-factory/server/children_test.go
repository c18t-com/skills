package main

import (
	"slices"
	"testing"

	"connectrpc.com/connect"

	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
)

func TestRunAnotherWorkflow(t *testing.T) {
	t.Parallel()
	start := func(t *testing.T, other *factoryv1.RunWorkflow) (*session, string) {
		s := begin(t, t.TempDir(), t.TempDir())
		other.WorkflowId = s.imports(flow("start > x, x > end"))
		s.starts(other.GetWorkflowId(), "Alone first, to accept its commands")
		s.call("listen", nil, "")
		next := s.calls("finish_step", finish("x"), "")
		s.becomes(s.run, "finished", func(v *factoryv1.WatchRunResponse) bool { return v.GetRun().GetEndedAt() != nil })
		s.starts(s.imports(flow("start > go, go > a, a > end", another("go", other))), request)
		return s, s.answered(next)
	}
	t.Run("workflow-steps: Wait for its result", func(t *testing.T) {
		s, first := start(t, &factoryv1.RunWorkflow{})
		has(t, first, "Do x.")
		s.isAt("go")
		has(t, s.call("finish_step", map[string]any{"step": "x", "result": "banana"}, ""), "Do a.", "banana")
	})
	t.Run("workflow-steps: Do not wait", func(t *testing.T) {
		s, first := start(t, &factoryv1.RunWorkflow{DoNotWait: true})
		has(t, first, "Do a.", "Another workflow runs on its own")
		s.isAt("a")
	})
	t.Run("workflow-steps: Own request", func(t *testing.T) {
		_, first := start(t, &factoryv1.RunWorkflow{Request: "Fix the bugs found by the review"})
		has(t, first, "Fix the bugs found by the review")
		hasNot(t, first, request)
	})
	t.Run("workflow-steps: Empty request", func(t *testing.T) {
		_, first := start(t, &factoryv1.RunWorkflow{})
		has(t, first, request)
	})
}

func TestOtherWorkflowThatCannotRun(t *testing.T) {
	t.Parallel()
	edit := func(s *session, id string, change *factoryv1.Edit) {
		s.t.Helper()
		if _, err := s.files.EditWorkflow(
			s.t.Context(), connect.NewRequest(&factoryv1.EditWorkflowRequest{Id: id, Edit: change}),
		); err != nil {
			s.t.Fatal(err)
		}
	}
	remove := func(s *session, id string) {
		s.t.Helper()
		if _, err := s.files.DeleteWorkflow(
			s.t.Context(), connect.NewRequest(&factoryv1.DeleteWorkflowRequest{Id: id}),
		); err != nil {
			s.t.Fatal(err)
		}
	}
	// stuck starts a run, breaks the workflow that its second step starts, then gets there.
	stuck := func(t *testing.T, broken func(s *session, inner string)) (*session, string, calling) {
		s := begin(t, t.TempDir(), t.TempDir())
		last := s.imports(flow("start > z, z > end"))
		inner := s.imports(flow("start > x, x > end", another("x", &factoryv1.RunWorkflow{WorkflowId: last})))
		s.follows(flow("start > a, a > go, go > b, b > end", another("go", &factoryv1.RunWorkflow{WorkflowId: inner})))
		broken(s, inner)
		return s, inner, s.calls("finish_step", finish("a"), "")
	}
	for name, c := range map[string]struct {
		broken func(s *session, inner string)
		why    string
	}{
		"deleted": {remove, "It no longer exists."},
		"not complete": {func(s *session, inner string) {
			edit(s, inner, &factoryv1.Edit{Change: &factoryv1.Edit_Remove{Remove: &factoryv1.Steps{Ids: []string{"end"}}}})
		}, "It is not complete: "},
		"with commands to accept": {func(s *session, inner string) {
			unknown := s.imports(flow("start > c, c.pass > end, c.fail > end", check("c", &factoryv1.Check{
				Commands: []*factoryv1.Command{{Run: "echo > ran"}},
			})))
			edit(s, inner, &factoryv1.Edit{Change: &factoryv1.Edit_SetStep{
				SetStep: another("x", &factoryv1.RunWorkflow{WorkflowId: unknown}),
			}})
		}, "It has commands that you have not accepted yet"},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			s, _, next := stuck(t, c.broken)
			got := s.asked(s.run).GetStuck()
			if got.GetTitle() != "This workflow cannot run" {
				t.Errorf("got the title %q; want that the workflow cannot run", got.GetTitle())
			}
			has(t, got.GetWhatFailed(), c.why)
			s.isAt("go")
			s.waits(next)
			if s.exists("ran") {
				t.Error("a command that was not accepted ran")
			}
			s.mustAnswer(&factoryv1.Answer{Choice: factoryv1.Choice_CHOICE_GO_ON})
			has(t, s.answered(next), "Do b.")
		})
	}
	t.Run("tried again once repaired", func(t *testing.T) {
		t.Parallel()
		s, inner, next := stuck(t, remove)
		s.asked(s.run)
		if _, err := s.files.RestoreWorkflow(
			t.Context(), connect.NewRequest(&factoryv1.RestoreWorkflowRequest{Id: inner}),
		); err != nil {
			t.Fatal(err)
		}
		s.mustAnswer(&factoryv1.Answer{Text: "Try again"})
		has(t, s.answered(next), "Do z.")
	})
	t.Run("its run deleted, which ends it", func(t *testing.T) {
		t.Parallel()
		s, _, next := stuck(t, func(*session, string) {})
		has(t, s.answered(next), "Do z.")
		visits := s.view(s.run).GetRun().GetVisits()
		if _, err := s.runs.DeleteRun(t.Context(), connect.NewRequest(&factoryv1.DeleteRunRequest{
			Ids: []string{visits[len(visits)-1].GetChild()},
		})); err != nil {
			t.Fatal(err)
		}
		s.isAt("b")
	})
}

func TestAlone(t *testing.T) {
	t.Parallel()
	t.Run("path-following: Side by side", func(t *testing.T) {
		only := func(path string) func(*factoryv1.ClaudeStep) {
			return func(c *factoryv1.ClaudeStep) {
				c.Files, c.Paths = factoryv1.FileRule_FILE_RULE_SOME, []string{path}
			}
		}
		s := begin(t, t.TempDir(), t.TempDir())
		other := &factoryv1.RunWorkflow{
			DoNotWait:  true,
			WorkflowId: s.imports(flow("start > x, x > y, y > end", claude("x", only("other/")))),
		}
		path := flow("start > go, go > a, a > b, b > end", another("go", other), claude("a", only("mine/")))
		handed := s.follows(path)
		has(t, s.call("current_step", key(t, handed), "agent"), "Do x.")
		has(t, s.write("mine/a.txt", "agent").Refused, "You may change: other/")
		has(t, s.write("other/a.txt", "").Refused, "You may change: mine/")
		if s.write("mine/a.txt", "").Refused != "" || s.write("other/a.txt", "agent").Refused != "" {
			t.Error("an agent cannot do the step of its own run")
		}
		has(t, s.call("finish_step", finish("x"), "agent"), "Do y.")
		has(t, s.call("finish_step", finish("a"), ""), "Do b.")
	})
}

func TestRunKeepsItsCopy(t *testing.T) {
	t.Parallel()
	t.Run("workflow-library: Workflow changed during a run", func(t *testing.T) {
		a, call := inside(t)
		w := flow("start > a, a > b, b > end")
		id := a.startNow(t, w)
		call("listen", nil)
		if err := a.library.Edit(a.find(id).GetWorkflow().GetId(), func(w *factoryv1.Workflow) error {
			w.Steps = slices.DeleteFunc(w.GetSteps(), func(s *factoryv1.Step) bool { return s.GetId() == "b" })
			w.Links = nil
			return nil
		}); err != nil {
			t.Fatal(err)
		}
		has(t, call("finish_step", finish("a")), "Do b.")
	})
	t.Run("workflow-library: Workflow deleted during a run", func(t *testing.T) {
		s, _ := on(t, flow("start > a, a > b, b > end"))
		if _, err := s.files.DeleteWorkflow(
			t.Context(),
			connect.NewRequest(&factoryv1.DeleteWorkflowRequest{Id: s.flow}),
		); err != nil {
			t.Fatal(err)
		}
		has(t, s.call("finish_step", finish("a"), ""), "Do b.")
		s.calls("finish_step", finish("b"), "")
		s.becomes(s.run, "finished", func(v *factoryv1.WatchRunResponse) bool {
			return v.GetState() == factoryv1.RunState_RUN_STATE_FINISHED
		})
	})
}
