package main

import (
	"testing"
	"testing/synctest"
	"time"

	"connectrpc.com/connect"

	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
)

func (s *session) stops(workflow string) {
	s.t.Helper()
	if _, err := s.files.StopAnswer(
		s.t.Context(), connect.NewRequest(&factoryv1.StopAnswerRequest{Workflow: workflow}),
	); err != nil {
		s.t.Fatal(err)
	}
}

func (s *session) sendsAgain(workflow string) {
	s.t.Helper()
	if _, err := s.files.SendAgain(
		s.t.Context(), connect.NewRequest(&factoryv1.SendAgainRequest{Workflow: workflow}),
	); err != nil {
		s.t.Fatal(err)
	}
}

func (s *session) ends(id string) {
	s.t.Helper()
	if _, err := s.runs.EndRun(s.t.Context(), connect.NewRequest(&factoryv1.EndRunRequest{Id: id})); err != nil {
		s.t.Fatal(err)
	}
}

func TestStoppedAnswer(t *testing.T) {
	t.Parallel()
	answering := func(t *testing.T) (*session, string, string) {
		s := begin(t, t.TempDir(), t.TempDir())
		id := s.imports(flow("start > a, a > end"))
		return s, id, s.wrote(id, wish)
	}
	waiting := func(s *session, id string) factoryv1.Waiting {
		return s.shows(id).GetConversation().GetWaiting()
	}
	t.Run("workflow-assistant: Stopped while waiting", func(t *testing.T) {
		s := begin(t, t.TempDir(), t.TempDir())
		edited := s.imports(flow("start > x, x > end"))
		s.follows(flow("start > a, a > b, b > end"))
		s.says(edited, wish, "")
		s.stops(edited)
		if got := waiting(s, edited); got != factoryv1.Waiting_WAITING_STOPPED {
			t.Errorf("got %v; want it stopped", got)
		}
		if did := s.write("x", ""); did.Refused != "" {
			t.Errorf("the run is held back: %s", did.Refused)
		}
		told := s.call("finish_step", finish("a"), "")
		has(t, told, "Do b.")
		hasNot(t, told, "message-", wish)
	})
	t.Run("workflow-assistant: Late answer", func(t *testing.T) {
		s, id, message := answering(t)
		before := s.shows(id)
		s.stops(id)
		has(
			t,
			s.answered(s.changes(message, change{"name": "Too late"})),
			"The developer stopped you",
			"nothing was changed",
		)
		now := s.shows(id)
		if got := now.GetWorkflow().GetName(); got != before.GetWorkflow().GetName() {
			t.Errorf("got the name %q; want the workflow unchanged", got)
		}
		if said := now.GetConversation().GetMessages(); len(said) != 1 {
			t.Errorf("got %v; want only the message", said)
		}
	})
	t.Run("workflow-assistant: Nothing else after a stop", func(t *testing.T) {
		s, id, _ := answering(t)
		s.stops(id)
		for _, agent := range []string{"", "helper"} {
			if s.write("main.go", agent).Refused == "" || s.exists("main.go") {
				t.Errorf("a file changed, by %q", agent)
			}
		}
		if s.bash("echo > made", "").Refused == "" || s.exists("made") {
			t.Error("a command ran")
		}
		if did := s.do("Glob", change{"pattern": "**"}, ""); did.Refused != "" {
			t.Errorf("reading is refused: %s", did.Refused)
		}
		if said := s.hook("Stop", nil); said.Decision != "" {
			t.Errorf("got %+v; want Claude to end its turn", said)
		}
		if did := s.write("main.go", ""); did.Refused != "" {
			t.Errorf("still refused in the next turn: %s", did.Refused)
		}
	})
	t.Run("the developer who writes in the terminal takes over", func(t *testing.T) {
		s, id, _ := answering(t)
		s.stops(id)
		s.hook("UserPromptSubmit", map[string]any{"prompt": "<task-notification>done"})
		if s.write("main.go", "").Refused == "" {
			t.Error("a file changed after a message that is not from the developer")
		}
		s.hook("UserPromptSubmit", map[string]any{"prompt": "Write it"})
		if did := s.write("main.go", ""); did.Refused != "" {
			t.Errorf("still refused: %s", did.Refused)
		}
	})
	t.Run("workflow-assistant: Sent again after a stop", func(t *testing.T) {
		s, id, _ := answering(t)
		s.stops(id)
		s.sendsAgain(id)
		given := s.call("listen", nil, "")
		has(t, given, wish)
		if got := waiting(s, id); got != factoryv1.Waiting_WAITING_WORKING {
			t.Errorf("got %v; want Claude at work", got)
		}
		said := s.changed(id, messageOf(t, given), nil).GetConversation()
		if len(said.GetMessages()) != 2 || said.GetWaiting() != factoryv1.Waiting_WAITING_UNSPECIFIED {
			t.Errorf("got %v; want the message once, and its answer", said)
		}
		message := s.wrote(id, "And shorter")
		s.stops(id)
		s.says(id, "Or longer", "")
		given = s.call("listen", nil, "")
		has(t, given, "Or longer")
		if messageOf(t, given) == message {
			t.Error("the message that was stopped is given")
		}
	})
	t.Run("workflow-assistant: Given up after it was sent again", func(t *testing.T) {
		s, id, _ := answering(t)
		s.stops(id)
		s.sendsAgain(id)
		s.call("listen", nil, "")
		s.hook("Stop", nil)
		s.hook("Stop", nil)
		if got := waiting(s, id); got != factoryv1.Waiting_WAITING_NOT_ANSWERED {
			t.Errorf("got %v; want Claude to have stopped by itself", got)
		}
	})
	t.Run("an answer that comes before the message is given again", func(t *testing.T) {
		s, id, message := answering(t)
		s.stops(id)
		s.sendsAgain(id)
		has(t, s.call("change_workflow", change{"message": message, "answer": "Late", "name": "Late"}, "late"),
			"The developer stopped you")
		if got := s.shows(id).GetWorkflow().GetName(); got == "Late" {
			t.Error("the workflow changed")
		}
	})
	t.Run("an agent that has yet to start is not held once the message is stopped", func(t *testing.T) {
		s := begin(t, t.TempDir(), t.TempDir())
		edited := s.imports(flow("start > x, x > end"))
		s.follows(flow("start > a, a > b, b > end"))
		s.says(edited, wish, "")
		has(t, s.call("finish_step", finish("a"), ""), "message-")
		s.stops(edited)
		if did := s.write("y", ""); did.Refused != "" {
			t.Errorf("the run is held back: %s", did.Refused)
		}
	})
	t.Run("the answer of a separate agent", func(t *testing.T) {
		s := begin(t, t.TempDir(), t.TempDir())
		edited := s.imports(flow("start > x, x > end"))
		s.follows(flow("start > a, a > b, b > end"))
		s.says(edited, wish, "")
		told := s.call("finish_step", finish("a"), "")
		message := messageOf(t, s.call("current_step", key(t, told), "helper"))
		s.stops(edited)
		if s.write("x", "helper").Refused == "" {
			t.Error("the agent that was stopped changed a file")
		}
		if did := s.write("y", ""); did.Refused != "" {
			t.Errorf("the run is held back: %s", did.Refused)
		}
		has(t, s.call("change_workflow", change{"message": message, "answer": "Done."}, "helper"),
			"The developer stopped you")
		has(t, s.call("listen", nil, "helper"), "Your work is done")
	})
	t.Run("nothing to stop", func(t *testing.T) {
		s, id, message := answering(t)
		s.changed(id, message, nil)
		s.stops(id)
		if got := waiting(s, id); got != factoryv1.Waiting_WAITING_UNSPECIFIED {
			t.Errorf("got %v; want nothing waited for", got)
		}
	})
}

// started gives the run that a step of another one started.
func (s *session) started(id string) string {
	s.t.Helper()
	for _, v := range s.view(id).GetRun().GetVisits() {
		if v.GetChild() != "" {
			return v.GetChild()
		}
	}
	s.t.Fatal("no run was started")
	return ""
}

func free(c *factoryv1.ClaudeStep) { c.Commands = factoryv1.CommandRule_COMMAND_RULE_RUN }

// stopsTalking is what Claude Code says at the end of a turn, under the lock as the real hook does.
func (a *app) stopsTalking() (*hookAnswer, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.decide(hookInput{Event: "Stop"})
}

func TestStoppedRun(t *testing.T) {
	t.Parallel()
	t.Run("run-view: Run stopped", func(t *testing.T) {
		s, _ := on(t, one(free))
		s.ends(s.run)
		if s.write("x", "").Refused == "" || s.exists("x") || s.write("x", "helper").Refused == "" {
			t.Error("a file changed")
		}
		if s.bash("echo > made", "").Refused == "" || s.exists("made") {
			t.Error("a command ran")
		}
		if _, err := s.runs.ResumeRun(
			t.Context(), connect.NewRequest(&factoryv1.ResumeRunRequest{Id: s.run}),
		); err == nil && s.view(s.run).GetState() != factoryv1.RunState_RUN_STATE_STOPPED {
			t.Error("the run goes on")
		}
		s.waits(s.calls("listen", nil, ""))
		if did := s.write("x", ""); did.Refused != "" {
			t.Errorf("still refused once Claude listened: %s", did.Refused)
		}
	})
	t.Run("an agent of a stopped run gives its report, and nothing else", func(t *testing.T) {
		s, _ := on(t, one(free))
		if did := s.write("before", "helper"); did.Refused != "" {
			t.Fatal(did.Refused)
		}
		s.ends(s.run)
		if did := s.do("SubagentHandback", map[string]any{"message": "Two bugs"}, "helper"); did.Refused != "" {
			t.Errorf("the report is refused: %s", did.Refused)
		}
		if s.write("x", "helper").Refused == "" || s.exists("x") {
			t.Error("a file changed after the report")
		}
	})
	t.Run("the page does not ask to start the skill again while Claude has yet to learn it", func(t *testing.T) {
		synctest.Test(t, func(t *testing.T) {
			a, call := inside(t)
			id := a.startNow(t, one(free))
			call("listen", nil)
			time.Sleep(time.Minute)
			if _, err := (runHandler{a}).EndRun(
				t.Context(), connect.NewRequest(&factoryv1.EndRunRequest{Id: id}),
			); err != nil {
				t.Fatal(err)
			}
			hears := func() factoryv1.Listening {
				a.mu.Lock()
				defer a.mu.Unlock()
				return a.hears()
			}
			if got := hears(); got != factoryv1.Listening_LISTENING_WORKING {
				t.Errorf("got %v right after Stop; want Claude at work", got)
			}
			if _, err := a.stopsTalking(); err != nil {
				t.Fatal(err)
			}
			if got := hears(); got != factoryv1.Listening_LISTENING_NOT {
				t.Errorf("got %v once its turn is over; want it not listening", got)
			}
		})
	})
	t.Run("a run deleted while Claude works", func(t *testing.T) {
		s, _ := on(t, one(free))
		if _, err := s.runs.DeleteRun(
			t.Context(), connect.NewRequest(&factoryv1.DeleteRunRequest{Ids: []string{s.run}}),
		); err != nil {
			t.Fatal(err)
		}
		if s.write("x", "").Refused == "" {
			t.Error("a file changed")
		}
	})
	t.Run("the separate agent of a step", func(t *testing.T) {
		s, told := on(t, one(func(c *factoryv1.ClaudeStep) { free(c); c.FreshMemory = new(true) }))
		s.call("current_step", key(t, told), "worker")
		s.ends(s.run)
		if s.write("x", "worker").Refused == "" {
			t.Error("the agent of the step changed a file")
		}
		s.hook("SubagentStop", map[string]any{"agent_id": "worker"})
		s.hook("Stop", nil)
		if did := s.write("x", ""); did.Refused != "" {
			t.Errorf("still refused in the next turn: %s", did.Refused)
		}
	})
	t.Run("a session that works in the terminal is left alone", func(t *testing.T) {
		s, _ := on(t, one(free))
		s.hook("Interrupt", nil)
		s.ends(s.run)
		if did := s.write("x", ""); did.Refused != "" {
			t.Errorf("refused: %s", did.Refused)
		}
	})
}

func TestWhatAStoppedRunHolds(t *testing.T) {
	t.Parallel()
	t.Run("run-view: Another run in progress", func(t *testing.T) {
		s, _ := on(t, one(free))
		old := s.run
		if _, err := s.runs.PauseRun(
			t.Context(), connect.NewRequest(&factoryv1.PauseRunRequest{Id: old}),
		); err != nil {
			t.Fatal(err)
		}
		if err := s.resume(s.starts(s.imports(one(free)), request)); err != nil {
			t.Fatal(err)
		}
		s.call("listen", nil, "")
		s.ends(old)
		if did := s.write("x", ""); did.Refused != "" {
			t.Errorf("the run in progress is held back: %s", did.Refused)
		}
	})
	t.Run("a run left by a session that is over", func(t *testing.T) {
		s, _ := on(t, one(free))
		if err := s.Close(); err != nil {
			t.Fatal(err)
		}
		later := begin(t, s.home, s.Folder)
		later.ends(s.run)
		if did := later.write("x", ""); did.Refused != "" {
			t.Errorf("held back: %s", did.Refused)
		}
	})
	t.Run("a run that Claude gave up", func(t *testing.T) {
		synctest.Test(t, func(t *testing.T) {
			a, call := inside(t)
			id := a.startNow(t, one(free))
			call("listen", nil)
			// As many times as it takes for the run to be given up.
			for range 5 {
				if _, err := a.stopsTalking(); err != nil {
					t.Fatal(err)
				}
			}
			time.Sleep(time.Minute)
			if _, err := (runHandler{a}).EndRun(
				t.Context(), connect.NewRequest(&factoryv1.EndRunRequest{Id: id}),
			); err != nil {
				t.Fatal(err)
			}
			a.mu.Lock()
			defer a.mu.Unlock()
			if got := a.hears(); got != factoryv1.Listening_LISTENING_NOT {
				t.Errorf("got %v; want the page to ask to listen again", got)
			}
		})
	})
	t.Run("a run stopped while Claude listens", func(t *testing.T) {
		s := begin(t, t.TempDir(), t.TempDir())
		s.starts(s.imports(flow("start > ok, ok.approved > end, ok.changes > ok",
			approval("ok", &factoryv1.Approval{}))), request)
		listening := s.calls("listen", nil, "")
		s.waits(listening)
		s.ends(s.run)
		s.starts(s.imports(one(free)), request)
		has(t, s.answered(listening), "Do a.")
		if did := s.write("x", ""); did.Refused != "" {
			t.Errorf("the next run is held back: %s", did.Refused)
		}
	})
	t.Run("a run beside the one in progress", func(t *testing.T) {
		s := begin(t, t.TempDir(), t.TempDir())
		beside := &factoryv1.RunWorkflow{WorkflowId: s.imports(one(nil)), DoNotWait: true}
		told := s.follows(flow("start > go, go > a, a > end", another("go", beside), claude("a", free)))
		s.call("current_step", key(t, told), "worker")
		s.ends(s.started(s.run))
		if s.write("x", "worker").Refused == "" {
			t.Error("the agent of the stopped run changed a file")
		}
		if did := s.write("y", ""); did.Refused != "" {
			t.Errorf("the main run is held back: %s", did.Refused)
		}
	})
	t.Run("run-view: Stopped while Claude asks", func(t *testing.T) {
		for tool, input := range map[string]map[string]any{
			"ask":        {"question": "Which one?"},
			"ask_to_run": {"command": "npm publish", "why": "To ship"},
		} {
			s, _ := on(t, one(nil))
			asking := s.calls(tool, input, "")
			s.asked(s.run)
			s.ends(s.run)
			has(t, s.answered(asking), "The developer stopped this run")
			s, _ = on(t, one(nil))
			asking = s.calls(tool, input, "")
			s.asked(s.run)
			if _, err := s.runs.DeleteRun(
				t.Context(), connect.NewRequest(&factoryv1.DeleteRunRequest{Ids: []string{s.run}}),
			); err != nil {
				t.Fatal(err)
			}
			has(t, s.answered(asking), "The developer stopped this run")
		}
	})
}
