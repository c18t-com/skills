package main

import (
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"testing"

	"connectrpc.com/connect"

	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
)

// launches starts a sub-agent as Claude Code does: the tool Agent, then the start of the agent.
func (s *session) launches(id, description, kind, by string) map[string]any {
	s.t.Helper()
	input := map[string]any{"prompt": "a secret prompt", "description": description, "subagent_type": kind}
	event := map[string]any{"tool_name": "Agent", "tool_input": input, "tool_use_id": "use-" + id, "agent_id": by}
	s.hook("PreToolUse", event)
	s.hook("SubagentStart", map[string]any{"agent_id": id, "agent_type": kind})
	return event
}

// reported is what Claude Code says once the tool Agent is over, or started in the background.
func (s *session) reported(event map[string]any, id string) {
	s.t.Helper()
	event["tool_response"] = map[string]any{"agentId": id}
	s.hook("PostToolUse", event)
}

func (s *session) ended(id string) {
	s.t.Helper()
	s.hook("SubagentStop", map[string]any{"agent_id": id})
}

// working names the nodes of the map, each with what it does.
func (s *session) working(run string) []string {
	s.t.Helper()
	var all []string
	for _, h := range s.view(run).GetHelpers() {
		line := h.GetName()
		if doing := h.GetDoing(); doing != nil {
			line += " " + doing.GetKind().String() + " " + doing.GetTarget()
		}
		all = append(all, line)
	}
	return all
}

// traced gives the lines of the sub-agents in the history of a step.
func (s *session) traced(run, step string) []string {
	s.t.Helper()
	var all []string
	for _, v := range s.view(run).GetRun().GetVisits() {
		for _, a := range v.GetActions() {
			if v.GetStep() == step && a.GetKind() == factoryv1.Action_KIND_AGENT {
				all = append(all, a.GetTarget()+" "+a.GetOutcome().String())
			}
		}
	}
	return all
}

func (s *session) same(got []string, want ...string) {
	s.t.Helper()
	if !slices.Equal(got, want) {
		s.t.Errorf("got %q; want %q", got, want)
	}
}

const (
	atWork      = "OUTCOME_UNSPECIFIED"
	over        = "OUTCOME_DONE"
	interrupted = "OUTCOME_INTERRUPTED"
)

// notified is what Claude Code submits about a task in the background, as recorded with 2.1.358.
func notified(task, status string) string {
	return "<task-notification>\n<task-id>" + task + "</task-id>\n<status>" + status + "</status>\n</task-notification>"
}

func TestSubAgents(t *testing.T) {
	t.Parallel()
	path := flow("start > a, a > b, b > end")
	t.Run("run-view: Sub-agent in the history", func(t *testing.T) {
		s, _ := on(t, path)
		s.launches("x", "Find <bugs> &\nmore", "general-purpose", "")
		s.same(s.traced(s.run, "a"), "Find <bugs> &\nmore "+atWork)
		if s.actions()[0].GetOpens() {
			t.Error("its line can be opened")
		}
		s.ended("x")
		s.same(s.traced(s.run, "a"), "Find <bugs> &\nmore "+over)
	})
	t.Run("run-view: Sub-agent interrupted", func(t *testing.T) {
		s, _ := on(t, path)
		s.launches("x", "Find bugs", "general-purpose", "")
		s.ends(s.run)
		s.same(s.traced(s.run, "a"), "Find bugs "+interrupted)
	})
	t.Run("run-view: Sub-agent resumed", func(t *testing.T) {
		s, _ := on(t, path)
		s.launches("x", "Find bugs", "general-purpose", "")
		s.ended("x")
		s.hook("SubagentStart", map[string]any{"agent_id": "x", "agent_type": "general-purpose"})
		s.same(s.working(s.run), "Find bugs")
		s.same(s.traced(s.run, "a"), "Find bugs "+atWork)
	})
	t.Run("run-view: Sub-agent not counted", func(t *testing.T) {
		s, _ := on(t, one(free))
		s.launches("x", "Find bugs", "general-purpose", "")
		s.launches("y", "Check tests", "general-purpose", "")
		s.ended("x")
		s.ended("y")
		s.bash("echo one", "")
		figures := s.now().GetStatus().GetFigures()
		if figures.GetCommands() != 1 {
			t.Errorf("got %d commands; want 1", figures.GetCommands())
		}
		commands := 0
		for _, a := range s.actions() {
			if a.GetKind() == factoryv1.Action_KIND_COMMAND {
				commands++
			}
		}
		if commands != 1 {
			t.Errorf("the card counts %d commands; want 1", commands)
		}
	})
	t.Run("run-view: Bubble unchanged by a launch", func(t *testing.T) {
		s, _ := on(t, one(free))
		s.bash("echo one", "")
		s.launches("x", "Find bugs", "general-purpose", "")
		if got := s.view(s.run).GetDoing().GetTarget(); got != "echo one" {
			t.Errorf("got %q; want the command", got)
		}
	})
	t.Run("the saved run holds nothing that the version before does not know", func(t *testing.T) {
		s, _ := on(t, path)
		s.launches("x", "Find bugs", "general-purpose", "")
		s.ended("x")
		saved, err := os.ReadFile(filepath.Join(s.home, "runs", s.run+".json"))
		if err != nil {
			t.Fatal(err)
		}
		has(t, string(saved), "KIND_COMMAND", `Agent {\"description\":\"Find bugs\"}`)
		hasNot(t, string(saved), "KIND_AGENT", "helpers", "secret")
	})
	t.Run("run-view: Sub-agent without description", func(t *testing.T) {
		s, _ := on(t, path)
		s.hook("SubagentStart", map[string]any{"agent_id": "x", "agent_type": "Explore"})
		s.hook("PreToolUse", map[string]any{"tool_name": "Agent", "tool_input": map[string]any{}, "tool_use_id": "u"})
		s.hook("SubagentStart", map[string]any{"agent_id": "y", "agent_type": "general-purpose"})
		s.hook("SubagentStart", map[string]any{"agent_id": "none", "agent_type": ""})
		s.same(s.working(s.run), "Explore", "general-purpose")
	})
	t.Run("run-view: Sub-agent between two actions", func(t *testing.T) {
		s, _ := on(t, one(free))
		s.launches("x", "Check tests", "general-purpose", "")
		s.same(s.working(s.run), "Check tests")
		event := map[string]any{"tool_name": "Bash", "tool_input": map[string]any{"command": "npm test"},
			"tool_use_id": "t", "agent_id": "x"}
		s.hook("PreToolUse", event)
		s.same(s.working(s.run), "Check tests KIND_COMMAND npm test")
		s.hook("PostToolUseFailure", event)
		s.same(s.working(s.run), "Check tests")
		s.write("src/cart.ts", "x")
		s.same(s.working(s.run), "Check tests")
	})
	t.Run("run-view: Sub-agent reading", func(t *testing.T) {
		s, _ := on(t, path)
		s.launches("x", "Find bugs", "general-purpose", "")
		s.do("Read", map[string]any{"file_path": filepath.Join(s.Folder, "src/price.ts")}, "x")
		s.same(s.working(s.run), "Find bugs KIND_READ src/price.ts")
	})
	t.Run("run-view: Sub-agent finished", func(t *testing.T) {
		s, _ := on(t, path)
		first := s.launches("x", "Find bugs", "general-purpose", "")
		s.launches("y", "Check tests", "general-purpose", "")
		s.ended("x")
		s.reported(first, "x")
		s.ended("unknown")
		s.same(s.working(s.run), "Check tests")
	})
	t.Run("run-view: Sub-agent told to go on", func(t *testing.T) {
		s, told := on(t, one(func(c *factoryv1.ClaudeStep) { c.FreshMemory = new(true) }))
		s.launches("worker", "Do the step", "general-purpose", "")
		s.call("current_step", key(t, told), "worker")
		if said := s.hook("SubagentStop", map[string]any{"agent_id": "worker"}); said.Decision != "block" {
			t.Fatalf("got %+v; want it told to go on", said)
		}
		s.same(s.working(s.run), "Do the step")
	})
	t.Run("run-view: Sub-agent of a sub-agent", func(t *testing.T) {
		s, _ := on(t, path)
		s.launches("x", "Find bugs", "general-purpose", "")
		s.launches("y", "Look around", "Explore", "x")
		s.same(s.working(s.run), "Find bugs", "Look around")
	})
	t.Run("run-view: Step with its own agent", func(t *testing.T) {
		s, told := on(t, one(func(c *factoryv1.ClaudeStep) { c.FreshMemory = new(true) }))
		s.launches("worker", "Do the step", "general-purpose", "")
		s.call("current_step", key(t, told), "worker")
		s.same(s.working(s.run), "Do the step")
	})
	t.Run("run-view: Run moves to the next step", func(t *testing.T) {
		s, _ := on(t, path)
		s.launches("x", "Find bugs", "general-purpose", "")
		s.call("finish_step", finish("a"), "")
		s.isAt("b")
		s.same(s.working(s.run), "Find bugs")
		s.same(s.traced(s.run, "a"), "Find bugs "+atWork)
		s.same(s.traced(s.run, "b"))
	})
	t.Run("run-view: Step waits while a sub-agent works", func(t *testing.T) {
		s, _ := on(t, path)
		s.launches("x", "Find bugs", "general-purpose", "")
		s.calls("ask", map[string]any{"question": "Which one?"}, "")
		s.asked(s.run)
		s.hook("Stop", nil)
		s.same(s.working(s.run), "Find bugs")
	})
	t.Run("run-view: Run started without waiting", func(t *testing.T) {
		s := begin(t, t.TempDir(), t.TempDir())
		alone := &factoryv1.RunWorkflow{WorkflowId: s.imports(flow("start > x, x > end")), DoNotWait: true}
		parent := s.starts(s.imports(flow("start > go, go > a, a > end", another("go", alone))), request)
		told := s.call("listen", nil, "")
		s.launches("follower", "Follow the run", "general-purpose", "")
		s.call("current_step", key(t, told), "follower")
		s.same(s.working(parent))
		for _, v := range s.view(parent).GetRun().GetVisits() {
			s.same(s.traced(parent, v.GetStep()))
		}
		// Resumed, it still has none.
		s.ended("follower")
		s.hook("SubagentStart", map[string]any{"agent_id": "follower", "agent_type": "general-purpose"})
		s.same(s.working(parent))
	})
	t.Run("an agent that answers about a workflow has no node", func(t *testing.T) {
		s, _ := on(t, path)
		id := s.imports(one(strict))
		s.says(id, "What is it for?", "")
		told := s.call("finish_step", finish("a"), "")
		s.launches("apart", "Answer", "general-purpose", "")
		s.call("current_step", key(t, told), "apart")
		s.same(s.working(s.run))
		s.same(s.traced(s.run, "b"))
	})
	for name, leave := range map[string]func(*session){
		"run-view: No sub-agent left after the end": func(s *session) {
			s.call("finish_step", finish("a"), "")
			s.calls("finish_step", finish("b"), "")
			s.becomes(s.run, "finished", func(v *factoryv1.WatchRunResponse) bool {
				return v.GetState() == factoryv1.RunState_RUN_STATE_FINISHED
			})
		},
		"no sub-agent is left once the run is stopped":     func(s *session) { s.ends(s.run) },
		"no sub-agent is left once the run is interrupted": func(s *session) { s.hook("Interrupt", nil) },
	} {
		t.Run(name, func(t *testing.T) {
			s, _ := on(t, path)
			s.launches("x", "Find bugs", "general-purpose", "")
			leave(s)
			s.same(s.working(s.run))
			s.same(s.traced(s.run, "a"), "Find bugs "+interrupted)
		})
	}
	t.Run("run-view: Sub-agent launched during a pause", func(t *testing.T) {
		s, _ := on(t, path)
		s.pause(s.run)
		s.launches("x", "Something else", "general-purpose", "")
		s.same(s.working(s.run))
		if err := s.resume(s.run); err != nil {
			t.Fatal(err)
		}
		s.same(s.working(s.run))
		s.same(s.traced(s.run, "a"))
	})
	t.Run("an agent that ends after its run is deleted", func(t *testing.T) {
		s, _ := on(t, path)
		s.launches("x", "Find bugs", "general-purpose", "")
		if _, err := s.runs.DeleteRun(t.Context(), connect.NewRequest(&factoryv1.DeleteRunRequest{
			Ids: []string{s.run},
		})); err != nil {
			t.Fatal(err)
		}
		s.ended("x")
	})
	t.Run("two agents of a type whose names were swapped take them back", func(t *testing.T) {
		s, _ := on(t, path)
		event := func(id, description string) map[string]any {
			e := map[string]any{"tool_name": "Agent", "tool_use_id": id,
				"tool_input": map[string]any{"description": description}}
			s.hook("PreToolUse", e)
			return e
		}
		one, two := event("1", "One"), event("2", "Two")
		for _, id := range []string{"y", "x"} {
			s.hook("SubagentStart", map[string]any{"agent_id": id, "agent_type": "general-purpose"})
		}
		s.same(s.working(s.run), "One", "Two")
		s.ended("x")
		s.reported(one, "x")
		s.reported(two, "y")
		s.same(s.working(s.run), "Two")
		s.same(s.traced(s.run, "a"), "Two "+atWork, "One "+over)
	})
	t.Run("a launch that fails names nobody", func(t *testing.T) {
		s, _ := on(t, path)
		for i, drop := range []string{"PostToolUseFailure", "Stop", "Interrupt"} {
			event := map[string]any{"tool_name": "Agent", "tool_use_id": drop,
				"tool_input": map[string]any{"description": "Never started"}}
			s.hook("PreToolUse", event)
			s.hook(drop, event)
			if drop == "Interrupt" {
				if err := s.resume(s.run); err != nil {
					t.Fatal(err)
				}
			}
			s.hook("SubagentStart", map[string]any{"agent_id": drop, "agent_type": "general-purpose"})
			if got := s.working(s.run); len(got) == 0 || got[len(got)-1] != "general-purpose" {
				t.Errorf("after %d %s: got %q", i, drop, got)
			}
		}
	})
	t.Run("an action that begins takes the place of one that never ended", func(t *testing.T) {
		s, _ := on(t, one(free))
		s.launches("x", "Check tests", "general-purpose", "")
		begin := func(id, tool string, input map[string]any) map[string]any {
			event := map[string]any{"tool_name": tool, "tool_input": input, "tool_use_id": id, "agent_id": "x"}
			s.hook("PreToolUse", event)
			return event
		}
		rm := begin("1", "Bash", map[string]any{"command": `rm -rf "$X"/*`})
		delete(rm, "tool_use_id")
		if said := s.hook("PermissionRequest", rm); said.Specific.Answer.Behavior != "deny" {
			t.Fatalf("got %+v; want the removal refused", said)
		}
		s.same(s.working(s.run), "Check tests")
		// Refused by the developer in the terminal, which no hook tells.
		begin("2", "Edit", map[string]any{"file_path": filepath.Join(s.Folder, ".claude/settings.json")})
		test := begin("3", "Bash", map[string]any{"command": "npm test"})
		s.same(s.working(s.run), "Check tests KIND_COMMAND npm test")
		lint := begin("4", "Bash", map[string]any{"command": "npm run lint"})
		s.hook("PostToolUse", test)
		s.same(s.working(s.run), "Check tests KIND_COMMAND npm run lint")
		s.hook("PostToolUse", lint)
		s.same(s.working(s.run), "Check tests")
	})
	t.Run("a finished read takes the place of an edit left open, not of a command", func(t *testing.T) {
		s, _ := on(t, one(free))
		s.launches("x", "Find bugs", "general-purpose", "")
		read := func() {
			s.do("Read", map[string]any{"file_path": filepath.Join(s.Folder, "src/price.ts")}, "x")
		}
		// Refused by the developer in the terminal, which no hook tells.
		s.hook("PreToolUse", map[string]any{"tool_name": "Edit", "tool_use_id": "1", "agent_id": "x",
			"tool_input": map[string]any{"file_path": filepath.Join(s.Folder, ".claude/settings.json")}})
		read()
		s.same(s.working(s.run), "Find bugs KIND_READ src/price.ts")
		s.hook("PreToolUse", map[string]any{"tool_name": "Bash", "tool_use_id": "2", "agent_id": "x",
			"tool_input": map[string]any{"command": "npm test"}})
		read()
		s.same(s.working(s.run), "Find bugs KIND_COMMAND npm test")
	})
	for name, stop := range map[string]func(*session){
		"run-view: Sub-agent stopped without reporting it": func(s *session) {
			s.hook("PostToolUse", map[string]any{"tool_name": "TaskStop", "tool_input": map[string]any{"task_id": "x"}})
		},
		"a sub-agent stopped by the developer in the list of tasks leaves": func(s *session) {
			s.hook("UserPromptSubmit", map[string]any{"prompt": notified("x", "killed")})
		},
		"a sub-agent that failed leaves": func(s *session) { s.hook("StopFailure", map[string]any{"agent_id": "x"}) },
		"a sub-agent out of turns leaves": func(s *session) {
			s.hook("PostToolUse", map[string]any{"tool_name": "Agent", "tool_use_id": "use-x",
				"tool_input":    map[string]any{"description": "Find bugs"},
				"tool_response": map[string]any{"agentId": "x", "status": "completed"}})
		},
	} {
		t.Run(name, func(t *testing.T) {
			s, _ := on(t, path)
			s.launches("x", "Find bugs", "general-purpose", "")
			stop(s)
			s.same(s.working(s.run))
			s.same(s.traced(s.run, "a"), "Find bugs "+interrupted)
		})
	}
	t.Run("an agent started in the background goes on", func(t *testing.T) {
		s, _ := on(t, path)
		event := s.launches("x", "Find bugs", "general-purpose", "")
		event["tool_response"] = map[string]any{"agentId": "x", "status": "async_launched"}
		s.hook("PostToolUse", event)
		s.same(s.working(s.run), "Find bugs")
		// A notification of something else than its stop leaves it.
		s.hook("UserPromptSubmit", map[string]any{"prompt": notified("x", "completed")})
		s.hook("UserPromptSubmit", map[string]any{"prompt": notified("other", "killed")})
		s.same(s.working(s.run), "Find bugs")
		// It outlives /clear, after which the server learns of the new session at its first call.
		s.Session = "after-clear"
		s.call("say", map[string]any{"text": "Back."}, "")
		s.same(s.working(s.run), "Find bugs")
		s.ended("x")
		s.same(s.traced(s.run, "a"), "Find bugs "+over)
	})
	t.Run("the end of the call comes before the start of the agent", func(t *testing.T) {
		s, _ := on(t, path)
		event := map[string]any{"tool_name": "Agent", "tool_use_id": "u",
			"tool_input": map[string]any{"description": "Find bugs"}}
		s.hook("PreToolUse", event)
		s.reported(event, "x")
		s.hook("SubagentStart", map[string]any{"agent_id": "x", "agent_type": "general-purpose"})
		s.same(s.working(s.run), "Find bugs")
	})
	t.Run("a launch that is refused names nobody", func(t *testing.T) {
		s, _ := on(t, path)
		s.launches("x", "Find bugs", "general-purpose", "")
		s.write("a.txt", "x")
		s.ends(s.run)
		s.follows(path)
		// Stopped with its run, it may start nothing any more.
		said := s.hook("PreToolUse", map[string]any{"tool_name": "Agent", "tool_use_id": "u", "agent_id": "x",
			"tool_input": map[string]any{"description": "Refused"}})
		if said.Specific.Decision != "deny" {
			t.Fatalf("got %+v; want it refused", said)
		}
		s.hook("SubagentStart", map[string]any{"agent_id": "y", "agent_type": "general-purpose"})
		s.same(s.working(s.run), "general-purpose")
	})
	t.Run("an agent resumed during another run moves to it", func(t *testing.T) {
		s, _ := on(t, path)
		s.launches("x", "Find bugs", "general-purpose", "")
		s.ended("x")
		old := s.run
		s.ends(old)
		s.follows(path)
		s.hook("SubagentStart", map[string]any{"agent_id": "x", "agent_type": "general-purpose"})
		s.same(s.working(s.run), "Find bugs")
		s.same(s.traced(s.run, "a"), "Find bugs "+atWork)
		s.same(s.traced(old, "a"), "Find bugs "+over)
	})
	t.Run("a sub-agent of a run opened again is interrupted", func(t *testing.T) {
		s, _ := on(t, path)
		s.launches("x", "Find bugs", "general-purpose", "")
		if err := s.Signal(os.Kill); err != nil {
			t.Fatal(err)
		}
		s.same(begin(t, s.home, s.Folder).traced(s.run, "a"), "Find bugs "+interrupted)
	})
	// aside starts a run which starts another one without waiting, and gives the key of the step of the latter.
	aside := func(t *testing.T) (*session, string, string) {
		s := begin(t, t.TempDir(), t.TempDir())
		own := one(func(c *factoryv1.ClaudeStep) { c.FreshMemory = new(true) })
		alone := &factoryv1.RunWorkflow{WorkflowId: s.imports(own), DoNotWait: true}
		parent := s.starts(s.imports(flow("start > go, go > a, a > end", another("go", alone))), request)
		told := s.call("listen", nil, "")
		step := regexp.MustCompile(`key: (step-\w+)`).FindStringSubmatch(told)
		if step == nil {
			t.Fatalf("got %q; want the key of a step", told)
		}
		return s, parent, step[1]
	}
	for name, leave := range map[string]func(*session, string){
		"run-view: Step agent of a run started without waiting": func(*session, string) {},
		"the step agent of a run started without waiting, once the first run is finished": func(s *session, parent string) {
			s.calls("finish_step", finish("a"), "")
			s.becomes(parent, "finished", func(v *factoryv1.WatchRunResponse) bool {
				return v.GetState() == factoryv1.RunState_RUN_STATE_FINISHED
			})
		},
		"the step agent of a run started without waiting, while the first run is paused": func(s *session, parent string) {
			s.pause(parent)
		},
	} {
		t.Run(name, func(t *testing.T) {
			s, parent, step := aside(t)
			leave(s, parent)
			s.launches("worker", "Do the step", "general-purpose", "")
			s.call("current_step", map[string]any{"key": step}, "worker")
			s.same(s.working(parent))
			for _, v := range s.view(parent).GetRun().GetVisits() {
				s.same(s.traced(parent, v.GetStep()))
			}
			child := s.started(parent)
			s.same(s.working(child), "Do the step")
			s.same(s.traced(child, "a"), "Do the step "+atWork)
		})
	}
	t.Run("a step agent resumed once its run is stopped stays where it helps", func(t *testing.T) {
		s, parent, step := aside(t)
		s.launches("worker", "Do the step", "general-purpose", "")
		s.call("current_step", map[string]any{"key": step}, "worker")
		s.ended("worker")
		s.ends(s.started(parent))
		s.hook("SubagentStart", map[string]any{"agent_id": "worker", "agent_type": "general-purpose"})
		s.call("current_step", nil, "worker")
		s.same(s.working(parent), "Do the step")
	})
	t.Run("an agent that was not shown is, once it helps another run", func(t *testing.T) {
		s := begin(t, t.TempDir(), t.TempDir())
		alone := &factoryv1.RunWorkflow{WorkflowId: s.imports(flow("start > x, x > end")), DoNotWait: true}
		parent := s.starts(s.imports(flow("start > go, go > a, a > end", another("go", alone))), request)
		told := s.call("listen", nil, "")
		s.launches("follower", "Follow the run", "general-purpose", "")
		s.call("current_step", key(t, told), "follower")
		s.ended("follower")
		s.ends(s.started(parent))
		s.ends(parent)
		s.follows(path)
		s.hook("SubagentStart", map[string]any{"agent_id": "follower", "agent_type": "general-purpose"})
		s.same(s.working(s.run), "Follow the run")
	})
}
