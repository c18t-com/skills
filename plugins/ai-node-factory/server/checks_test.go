package main

import (
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
)

func TestApproval(t *testing.T) {
	t.Parallel()
	at := func(t *testing.T, a *factoryv1.Approval) (*session, calling) {
		s, _ := on(t, flow("start > a, a > ok, ok.approved > b, ok.changes > a, b > end", approval("ok", a)))
		s.write("changed.txt", "")
		return s, s.calls("finish_step", finish("a"), "")
	}
	approve := func(ticked uint32) *factoryv1.Answer {
		return &factoryv1.Answer{Choice: factoryv1.Choice_CHOICE_APPROVE, Ticked: ticked}
	}
	t.Run("workflow-steps: Approved", func(t *testing.T) {
		s, waiting := at(t, &factoryv1.Approval{})
		s.mustAnswer(approve(0))
		has(t, s.answered(waiting), "Do b.")
	})
	t.Run("workflow-steps: Points to tick", func(t *testing.T) {
		s, _ := at(t, &factoryv1.Approval{Checklist: []string{"I tried it", "I read it"}})
		if err := s.answers(approve(1)); err == nil {
			t.Error("approved without every point")
		}
		s.isAt("ok")
		s.mustAnswer(approve(2))
		s.isAt("b")
	})
	t.Run("workflow-steps: Reason required", func(t *testing.T) {
		s, _ := at(t, &factoryv1.Approval{NeedsReason: true})
		if err := s.answers(
			&factoryv1.Answer{Text: " "},
		); err == nil ||
			!strings.Contains(err.Error(), "Say what has to change.") {
			t.Errorf("got %v; want a reason to be asked for", err)
		}
		s.isAt("ok")
	})
	t.Run("workflow-steps: Changes requested", func(t *testing.T) {
		s, waiting := at(t, &factoryv1.Approval{})
		s.mustAnswer(&factoryv1.Answer{Text: "Too long"})
		has(t, s.answered(waiting), "Do a.", "Too long")
	})
	t.Run("workflow-steps: What is shown", func(t *testing.T) {
		s, _ := at(t, &factoryv1.Approval{Shows: []factoryv1.Shown{factoryv1.Shown_SHOWN_SUMMARY}})
		if ask := s.asked(s.run).GetApproval(); ask.GetSummary() != "a is done" || len(ask.GetFiles()) != 0 {
			t.Errorf("got %v; want the summary only", ask)
		}
	})
	t.Run("the changed files and the link to a preview", func(t *testing.T) {
		s, _ := on(t, flow("start > a, a > ok, ok.approved > end, ok.changes > a", approval("ok", &factoryv1.Approval{
			Shows: []factoryv1.Shown{factoryv1.Shown_SHOWN_FILES, factoryv1.Shown_SHOWN_PREVIEW},
		})))
		s.write("changed.txt", "")
		s.hook("PostToolUseFailure", map[string]any{
			"tool_name": "Edit", "tool_input": map[string]any{"file_path": filepath.Join(s.Folder, "same.txt")},
			"tool_use_id": "failed",
		})
		s.calls("finish_step", map[string]any{"step": "a", "result": "See <http://localhost:3000/orders>."}, "")
		ask := s.asked(s.run).GetApproval()
		if !slices.Equal(ask.GetFiles(), []string{"changed.txt"}) ||
			ask.GetPreview() != "http://localhost:3000/orders" ||
			ask.GetSummary() != "" {
			t.Errorf("got %v", ask)
		}
	})
}

func TestChecks(t *testing.T) {
	t.Parallel()
	commands := func(all ...string) *factoryv1.Check {
		c := &factoryv1.Check{}
		for _, command := range all {
			c.Commands = append(c.GetCommands(), posix(command))
		}
		return c
	}
	at := func(t *testing.T, c *factoryv1.Check) (*session, string) {
		s, _ := on(t, flow("start > a, a > tests, tests.pass > good, tests.fail > a, good > end", check("tests", c)))
		mkdir(t, filepath.Join(s.Folder, "packages/api"))
		return s, s.answered(s.calls("finish_step", map[string]any{"step": "a", "result": "Every test passes"}, ""))
	}
	t.Run("workflow-steps: Passes", func(t *testing.T) {
		_, next := at(t, commands("true", "exit 0"))
		has(t, next, "Do good.")
	})
	t.Run("only the end of a very long output is kept", func(t *testing.T) {
		_, next := at(t, commands("yes | head -c 200000; echo the reason; exit 1"))
		has(t, next, "the reason")
		if len(next) > 100_000 {
			t.Errorf("Claude receives %d characters", len(next))
		}
	})
	t.Run("workflow-steps: Fails", func(t *testing.T) {
		_, next := at(t, commands("true", "exit 3"))
		has(t, next, "Do a.")
	})
	t.Run("workflow-steps: Claude says otherwise", func(t *testing.T) {
		_, next := at(t, commands("false"))
		has(t, next, "Do a.", "The check failed")
	})
	t.Run("workflow-steps: Folder of a command", func(t *testing.T) {
		c := commands("pwd > where")
		c.GetCommands()[0].Folder = "packages/api"
		s, _ := at(t, c)
		if !s.exists("packages/api/where") {
			t.Error("it did not run in packages/api")
		}
	})
	three := []string{"echo > one; exit 1", "test -e one && sleep 0.1 && echo > two", "test -e two && echo > three"}
	t.Run("workflow-steps: Stop at first failure", func(t *testing.T) {
		s, _ := at(t, commands(three...))
		if !s.exists("one") || s.exists("two") || s.exists("three") {
			t.Error("the others ran")
		}
	})
	t.Run("workflow-steps: One after another", func(t *testing.T) {
		c := commands(three...)
		c.Order = factoryv1.Order_ORDER_ALL
		s, _ := at(t, c)
		if !s.exists("two") || !s.exists("three") {
			t.Error("the others did not run in turn")
		}
	})
	t.Run("workflow-steps: All at once", func(t *testing.T) {
		// Each one waits for the two others.
		each := func(mine string) string {
			return "echo > " + mine + "; for i in $(seq 100); do [ -e x ] && [ -e y ] && [ -e z ] && exit 0; sleep 0.05; done; exit 1"
		}
		c := commands(each("x"), each("y"), each("z"))
		c.Order = factoryv1.Order_ORDER_TOGETHER
		_, next := at(t, c)
		has(t, next, "Do good.")
	})
	said := func(s *session) string {
		var all []string
		for _, v := range s.view(s.run).GetRun().GetVisits() {
			for _, e := range v.GetEntries() {
				all = append(all, e.GetText())
			}
		}
		return strings.Join(all, "\n")
	}
	t.Run("workflow-steps: May fail", func(t *testing.T) {
		c := commands("exit 1", "true")
		c.GetCommands()[0].MayFail, c.GetCommands()[0].Name = true, "Lint"
		s, next := at(t, c)
		has(t, next, "Do good.")
		has(t, said(s), "Lint: failed, which is allowed")
	})
	t.Run("workflow-steps: Too long", func(t *testing.T) {
		a, call := inside(t)
		// Two minutes last a fifth of a second.
		a.minute = 100 * time.Millisecond
		c := commands("sleep 30; echo > late")
		c.GetCommands()[0].Minutes = 2
		id := a.startNow(
			t,
			flow("start > tests, tests.pass > good, tests.fail > a, a > end, good > end", check("tests", c)),
		)
		started := time.Now()
		has(t, call("listen", nil), "Do a.", "stopped after 2 min")
		if took := time.Since(started); took > 10*time.Second {
			t.Errorf("it was stopped after %v", took)
		}
		a.mu.Lock()
		defer a.mu.Unlock()
		if action := a.find(id).GetVisits()[1].GetActions()[0]; action.GetOutcome() != factoryv1.Action_OUTCOME_FAILED {
			t.Errorf("got %v; want it to count as failed", action)
		}
	})
	t.Run("workflow-steps: Attempts left", func(t *testing.T) {
		s, _ := at(t, commands("false"))
		has(t, s.call("finish_step", finish("a"), ""), "Do a.")
		has(t, said(s), "Attempt 2 of 3 failed")
	})
	t.Run("workflow-steps: Ask me what to do", func(t *testing.T) {
		c := commands("echo broken; false")
		c.Attempts = 2
		s, _ := at(t, c)
		s.calls("finish_step", finish("a"), "")
		if stuck := s.asked(s.run).
			GetStuck(); stuck.GetAttempts() != 2 ||
			!strings.Contains(stuck.GetWhatFailed(), "broken") {
			t.Errorf("got %v; want what failed twice", stuck)
		}
	})
	t.Run("workflow-steps: Go on anyway", func(t *testing.T) {
		c := commands("false")
		c.Attempts, c.GoOnAnyway = 1, true
		s, next := at(t, c)
		has(t, next, "Do good.")
		has(t, said(s), "false: failed", "although it failed")
	})
	t.Run("workflow-steps: Only what failed", func(t *testing.T) {
		c := commands("echo fine", "echo broken; false")
		_, next := at(t, c)
		has(t, next, "broken")
		hasNot(t, next, "echo fine")
	})
	t.Run("workflow-steps: Full output", func(t *testing.T) {
		c := commands("echo fine", "echo broken; false")
		c.FullOutput = true
		_, next := at(t, c)
		has(t, next, "broken\n", "fine\n")
	})
}
