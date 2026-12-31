package main

import (
	"testing"

	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
)

func TestAgentsThatOutlastTheirWork(t *testing.T) {
	t.Parallel()
	t.Run("an agent that helped goes no further once the session goes on", func(t *testing.T) {
		s, _ := on(t, one(free))
		if did := s.write("a", "helper"); did.Refused != "" {
			t.Fatal(did.Refused)
		}
		first := s.run
		s.starts(s.imports(one(free)), request)
		s.ends(first)
		s.call("listen", nil, "")
		if did := s.write("b", ""); did.Refused != "" {
			t.Errorf("the session cannot go on with the next run: %s", did.Refused)
		}
		if s.write("c", "helper").Refused == "" {
			t.Error("the helper of the stopped run changed a file")
		}
		s.hook("SubagentStop", map[string]any{"agent_id": "helper"})
		if did := s.write("c", "helper"); did.Refused != "" {
			t.Errorf("still refused once it has ended its turn: %s", did.Refused)
		}
	})
	t.Run("an agent that answered about a workflow", func(t *testing.T) {
		s, _ := unlimited(t, one(strict))
		id := s.imports(one(strict))
		s.says(id, "What is it for?", "")
		told := s.call("finish_step", finish("a"), "")
		asked := s.call("current_step", key(t, told), "apart")
		s.hook("SubagentStop", map[string]any{"agent_id": "apart"})
		s.call("change_workflow", map[string]any{"message": messageOf(t, asked), "answer": "Nothing."}, "apart")
		s.refuses(s.bash("echo > a.md", "apart"), "ask_to_run")
		said := s.about("Bash", map[string]any{"command": "npm publish"}, "apart")
		if said.Specific.Answer.Behavior == "allow" {
			t.Error("a confirmation was accepted for it")
		}
		s.runsNow("echo > b.md")
	})
	t.Run("an agent that helped another run", func(t *testing.T) {
		s, _ := on(t, one(strict))
		s.write("src/a.md", "helper")
		s.write("src/b.md", "ended")
		s.hook("SubagentStop", map[string]any{"agent_id": "ended"})
		first := s.run
		s.starts(s.imports(one(strict)), request)
		s.limits(s.run, true)
		s.ends(first)
		s.call("listen", nil, "")
		s.call("current_step", nil, "helper")
		s.refuses(s.bash("echo > a.md", "helper"), "ask_to_run")
		for _, agent := range []string{"another", "ended"} {
			if did := s.bash("echo > a.md", agent); did.Refused != "" || did.Asks {
				t.Errorf("got %+v for %s; want a helper of this run to run it", did, agent)
			}
		}
	})
	t.Run("an agent that helped to answer a message", func(t *testing.T) {
		s := begin(t, t.TempDir(), t.TempDir())
		id := s.imports(one(free))
		s.wrote(id, wish)
		s.write("a", "helper")
		s.stops(id)
		s.hook("Stop", nil)
		if did := s.write("a", ""); did.Refused != "" {
			t.Errorf("the next turn of the session is refused: %s", did.Refused)
		}
		has(t, s.write("a", "helper").Refused, "stopped you before you answered")
	})
	t.Run("a separate agent is told that nothing is limited", func(t *testing.T) {
		s, told := unlimited(t, one(func(c *factoryv1.ClaudeStep) { strict(c); c.FreshMemory = new(true) }))
		has(t, s.call("current_step", key(t, told), "worker"), "You may run any command and change any file")
	})
}

func TestAgentWhoseRunIsOver(t *testing.T) {
	t.Parallel()
	ways := map[string]func(s *session, child string){
		"finished": func(s *session, _ string) { s.call("finish_step", finish("x"), "worker") },
		"finished after a stop that was refused": func(s *session, _ string) {
			s.write("a", "worker")
			s.hook("SubagentStop", map[string]any{"agent_id": "worker"})
			s.call("finish_step", finish("x"), "worker")
		},
		"stopped": func(s *session, child string) {
			s.ends(child)
			s.call("listen", nil, "worker")
		},
	}
	for name, over := range ways {
		t.Run(name, func(t *testing.T) {
			s := begin(t, t.TempDir(), t.TempDir())
			alone := &factoryv1.RunWorkflow{WorkflowId: s.imports(flow("start > x, x > end")), DoNotWait: true}
			parent := s.starts(s.imports(flow("start > go, go > a, a > end", another("go", alone))), request)
			s.call("current_step", key(t, s.call("listen", nil, "")), "worker")
			child := s.started(parent)
			s.ends(parent)
			s.starts(s.imports(one(strict)), request)
			s.limits(s.run, true)
			s.call("listen", nil, "")
			over(s, child)
			s.refuses(s.bash("echo > leaked", "worker"), "ask_to_run")
		})
	}
}
