package main

import (
	"os"
	"path/filepath"
	"testing"

	"connectrpc.com/connect"

	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
)

func TestRunUsage(t *testing.T) {
	t.Parallel()
	path := flow("start > a, a > b, b > end")
	// metered starts a run of a session that has already spent 5 dollars.
	metered := func(t *testing.T, w *factoryv1.Workflow) (*session, string) {
		s := begin(t, t.TempDir(), t.TempDir())
		s.counts(7, 7, 7, 7, 5, "")
		return s, s.follows(w)
	}
	// figures stops the run, then gives the figures of its step a.
	figures := func(t *testing.T, s *session) string {
		t.Helper()
		s.ends(s.run)
		return part(t, s.improved(s.flow), "a")
	}

	t.Run("run-usage: Tokens of a step", func(t *testing.T) {
		s, _ := metered(t, path)
		s.counts(10, 20, 30, 40, 5.25, "")
		s.counts(1, 2, 3, 4, 5.75, "")
		has(t, figures(t, s), "11 input, 22 output, 33 cache read, 44 cache write", "$0.75")
	})
	t.Run("run-usage: Agent of a step", func(t *testing.T) {
		s, told := metered(t, one(func(c *factoryv1.ClaudeStep) { c.FreshMemory = new(true) }))
		s.call("current_step", key(t, told), "worker")
		s.counts(10, 20, 30, 40, 5.5, "worker")
		has(t, figures(t, s), "10 input, 20 output, 30 cache read, 40 cache write", "$0.50")
	})
	t.Run("run-usage: Outside a run", func(t *testing.T) {
		s := begin(t, t.TempDir(), t.TempDir())
		s.counts(7, 7, 7, 7, 5, "")
		s.counts(100, 100, 100, 100, 6, "")
		edited := s.imports(flow("start > x, x > end"))
		s.follows(path)
		// A separate agent answers about a workflow while the run goes on.
		s.says(edited, wish, "")
		told := s.call("finish_step", finish("a"), "")
		message := messageOf(t, s.call("current_step", key(t, told), "apart"))
		s.counts(200, 200, 200, 200, 7, "apart")
		s.call("change_workflow", change{"message": message, "answer": "Nothing."}, "apart")
		s.counts(1, 2, 3, 4, 7.25, "")
		s.pause(s.run)
		s.counts(300, 300, 300, 300, 9, "")
		s.ends(s.run)
		given := s.improved(s.flow)
		has(t, part(t, given, "b"), "1 input, 2 output, 3 cache read, 4 cache write", "$0.25")
		hasNot(t, part(t, given, "a"), "tokens")
	})
	t.Run("run-usage: Cost spent before the first request seen", func(t *testing.T) {
		s, _ := on(t, path)
		s.counts(10, 20, 30, 40, 5, "")
		has(t, figures(t, s), "10 input", "$0.00")
	})
	t.Run("a session cleared counts its cost from the start again", func(t *testing.T) {
		s, _ := metered(t, path)
		s.Session = "after-clear"
		s.call("say", map[string]any{"text": "Back."}, "")
		s.counts(1, 1, 1, 1, 0.5, "")
		s.counts(1, 1, 1, 1, 0.75, "")
		has(t, figures(t, s), "2 input", "$0.25")
	})
	t.Run("the last request of an agent is counted on its step", func(t *testing.T) {
		tests := &factoryv1.Check{Commands: []*factoryv1.Command{posix("true")}}
		s := begin(t, t.TempDir(), t.TempDir())
		s.counts(0, 0, 0, 0, 5, "")
		told := s.follows(flow("start > a, a > tests, tests.pass > b, tests.fail > a, b > end",
			claude("a", func(c *factoryv1.ClaudeStep) { c.FreshMemory = new(true) }), check("tests", tests)))
		s.call("current_step", key(t, told), "worker")
		s.counts(1, 1, 1, 1, 5.25, "worker")
		s.calls("finish_step", finish("a"), "worker")
		s.becomes(s.run, "on b", func(v *factoryv1.WatchRunResponse) bool { return len(v.GetRun().GetVisits()) == 4 })
		s.counts(10, 10, 10, 10, 5.5, "worker")
		s.ends(s.run)
		given := s.improved(s.flow)
		has(t, part(t, given, "a"), "11 input", "$0.50")
		hasNot(t, part(t, given, "tests"), "tokens")
	})
	t.Run("an agent that outlives its run does not count on the next one", func(t *testing.T) {
		s, told := metered(t, one(func(c *factoryv1.ClaudeStep) { c.FreshMemory = new(true) }))
		s.call("current_step", key(t, told), "worker")
		s.ends(s.run)
		next := s.imports(path)
		s.starts(next, request)
		s.counts(10, 20, 30, 40, 5.5, "worker")
		s.ends(s.run)
		hasNot(t, s.improved(next), "tokens")
	})
	// launched starts a run which starts another one without waiting, for an agent to follow.
	launched := func(t *testing.T) (*session, string, string) {
		s := begin(t, t.TempDir(), t.TempDir())
		s.counts(0, 0, 0, 0, 5, "")
		alone := &factoryv1.RunWorkflow{WorkflowId: s.imports(flow("start > x, x > end")), DoNotWait: true}
		parent := s.starts(s.imports(flow("start > go, go > a, a > end", another("go", alone))), request)
		return s, parent, s.call("listen", nil, "")
	}
	t.Run("the first request of an agent that follows a run is counted on it", func(t *testing.T) {
		s, parent, told := launched(t)
		s.launches("follower", "Follow the run", "general-purpose", "")
		s.counts(10, 10, 10, 10, 5.25, "follower")
		// It may use another tool before it says which run it follows.
		s.write("notes", "follower")
		s.counts(1, 1, 1, 1, 5.5, "follower")
		s.call("current_step", key(t, told), "follower")
		s.counts(100, 100, 100, 100, 6, "follower")
		child := s.started(parent)
		s.ends(child)
		s.ends(parent)
		given := s.improved(s.view(child).GetRun().GetWorkflow().GetId())
		has(t, part(t, given, "x"), "111 input", "$1.00")
		// The first message has to be over for Claude to receive the next one.
		s.hook("Interrupt", nil)
		hasNot(t, part(t, s.improved(s.view(parent).GetRun().GetWorkflow().GetId()), "a"), "tokens")
	})
	t.Run("an agent that answers without any tool is counted once it ends", func(t *testing.T) {
		s, _ := metered(t, path)
		s.counts(10, 20, 30, 40, 5.5, "helper")
		s.ended("helper")
		has(t, figures(t, s), "10 input", "$0.50")
	})
	t.Run("the last request of an agent is counted when its step was the last one", func(t *testing.T) {
		s, told := metered(t, flow("start > a, a > end",
			claude("a", func(c *factoryv1.ClaudeStep) { c.FreshMemory = new(true) })))
		s.call("current_step", key(t, told), "worker")
		s.counts(1, 1, 1, 1, 5.25, "worker")
		s.calls("finish_step", finish("a"), "worker")
		s.becomes(s.run, "finished", func(v *factoryv1.WatchRunResponse) bool {
			return v.GetState() == factoryv1.RunState_RUN_STATE_FINISHED
		})
		s.counts(10, 10, 10, 10, 5.5, "worker")
		has(t, part(t, s.improved(s.flow), "a"), "11 input", "$0.50")
	})
	t.Run("an agent resumed after its step no longer counts on it", func(t *testing.T) {
		s, told := metered(t, one(func(c *factoryv1.ClaudeStep) { c.FreshMemory = new(true) }))
		s.call("current_step", key(t, told), "worker")
		s.counts(1, 1, 1, 1, 5.25, "worker")
		s.calls("finish_step", finish("a"), "worker")
		s.becomes(s.run, "on b", func(v *factoryv1.WatchRunResponse) bool { return len(v.GetRun().GetVisits()) == 3 })
		s.ended("worker")
		s.counts(10, 10, 10, 10, 5.5, "worker")
		s.ended("worker")
		s.ends(s.run)
		given := s.improved(s.flow)
		has(t, part(t, given, "a"), "1 input", "$0.25")
		has(t, part(t, given, "b"), "10 input", "$0.25")
	})
	t.Run("a damaged file of figures is counted again", func(t *testing.T) {
		s, _ := metered(t, path)
		s.counts(10, 20, 30, 40, 5.5, "")
		if err := os.WriteFile(filepath.Join(s.home, "runs", s.run, "usage"), []byte("{"), 0o600); err != nil {
			t.Fatal(err)
		}
		s.counts(1, 2, 3, 4, 5.75, "")
		has(t, figures(t, s), "1 input, 2 output", "$0.25")
	})
	t.Run("run-usage: File of a run", func(t *testing.T) {
		s, _ := metered(t, path)
		s.counts(10, 20, 30, 40, 5.5, "")
		s.ends(s.run)
		saved, err := os.ReadFile(filepath.Join(s.home, "runs", s.run+".json"))
		if err != nil {
			t.Fatal(err)
		}
		hasNot(t, string(saved), "token", "cost", "cache_read")
		ids := []string{s.run}
		if _, err := s.runs.DeleteRun(
			t.Context(),
			connect.NewRequest(&factoryv1.DeleteRunRequest{Ids: ids}),
		); err != nil {
			t.Fatal(err)
		}
		if _, err := s.runs.RestoreRun(
			t.Context(),
			connect.NewRequest(&factoryv1.RestoreRunRequest{Ids: ids}),
		); err != nil {
			t.Fatal(err)
		}
		has(t, part(t, s.improved(s.flow), "a"), "10 input", "$0.50")
	})
}

func FuzzUsageFile(f *testing.F) {
	for _, content := range []string{"null", "{", `{"a":null}`, `{"a":{"cost":1}}`} {
		f.Add([]byte(content))
	}
	a, err := newApp(f.TempDir(), func(string) error { return nil })
	if err != nil {
		f.Fatal(err)
	}
	f.Cleanup(func() { _ = a.close() })
	f.Fuzz(func(t *testing.T, content []byte) {
		if err := a.disk.SaveCopy("RUN", usageFile, content); err != nil {
			t.Fatal(err)
		}
		steps := a.usageOf("RUN")
		steps["a"] = steps["a"].plus(usage{})
	})
}
