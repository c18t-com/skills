package main

import (
	"maps"
	"path/filepath"
	"testing"

	"connectrpc.com/connect"

	"github.com/c18t-com/ai-node-factory/server/fakeclaude"
	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
)

// about is what Claude Code hears when it is about to ask about an action.
func (s *session) about(tool string, input map[string]any, agent string) fakeclaude.Said {
	s.t.Helper()
	event := map[string]any{"tool_name": tool, "tool_input": input, "agent_id": agent, "tool_use_id": "b"}
	s.hook("PreToolUse", event)
	delete(event, "tool_use_id")
	return s.hook("PermissionRequest", event)
}

func TestConfirmationsWithoutLimits(t *testing.T) {
	t.Parallel()
	accepts := func(t *testing.T, tool string, inputs ...map[string]any) {
		t.Helper()
		for _, asked := range inputs {
			for _, agent := range []string{"", "helper"} {
				s, _ := unlimited(t, one(strict))
				input := maps.Clone(asked)
				if path, _ := input["file_path"].(string); path != "" {
					input["file_path"] = filepath.Join(s.Folder, path)
				}
				said := s.about(tool, input, agent)
				v := s.view(s.run)
				if said.Specific.Answer.Behavior != "allow" || v.GetInTerminal() != "" ||
					v.GetState() != factoryv1.RunState_RUN_STATE_WORKING {
					t.Errorf(
						"%s %v by %q: got %+v and the run %v; want it accepted",
						tool,
						input,
						agent,
						said,
						v.GetState(),
					)
				}
			}
		}
	}
	command := func(text string) map[string]any { return map[string]any{"command": text} }
	outside := func(text string) map[string]any {
		return map[string]any{"command": text, "dangerouslyDisableSandbox": true}
	}
	t.Run("run-limits: Command that Claude Code asks about", func(t *testing.T) {
		accepts(t, "Bash", command("npm publish"))
	})
	t.Run("run-limits: Protected file", func(t *testing.T) {
		accepts(t, "Write", map[string]any{"file_path": ".claude/settings.json"},
			map[string]any{"file_path": ".git/config"}, map[string]any{"file_path": "../outside.md"})
	})
	t.Run("run-limits: Command outside the sandbox", func(t *testing.T) {
		accepts(t, "Bash", outside("npm publish"))
	})
	t.Run("a page of the web and a file to read", func(t *testing.T) {
		accepts(t, "WebFetch", map[string]any{"url": "https://example.com"})
		accepts(t, "Read", map[string]any{"file_path": "../outside.md"})
	})
	refuses := func(t *testing.T, input map[string]any) {
		t.Helper()
		s, _ := unlimited(t, one(strict))
		said := s.about("Bash", input, "")
		if said.Specific.Answer.Behavior != "deny" {
			t.Errorf("%v: got %+v; want it refused", input, said)
		}
		has(t, said.Specific.Answer.Message, `"${NAME:?}"`)
		if v := s.view(s.run); v.GetInTerminal() != "" || v.GetState() != factoryv1.RunState_RUN_STATE_WORKING {
			t.Errorf("the run is %v, about %q; want it at work", v.GetState(), v.GetInTerminal())
		}
	}
	t.Run("run-limits: Removal that could reach too far", func(t *testing.T) {
		refuses(t, command("rm -rf $T/$name/node_modules"))
	})
	t.Run("run-limits: Removal outside the sandbox", func(t *testing.T) {
		refuses(t, outside("cd / && rm -rf /"))
	})
	t.Run("run-limits: Removal hidden in a longer command", func(t *testing.T) {
		for _, text := range []string{
			"npm test; $(rm -rf $HOME/x)", "npm test\nrm -rf $T/x", "`rm -rf $T/x`", "sh -c 'rm -rf $T/x'",
			`sh -c "rm -rf $T/x"`, `\rm -rf $T/x`, "/bin/rm -rf $T/x", "rmdir $T/x",
			"/bin/RM -rf $T/x", "Remove-Item -Recurse $T/x",
		} {
			refuses(t, command(text))
			refuses(t, outside(text))
		}
	})
	t.Run("run-limits: Word that is not a removal", func(t *testing.T) {
		accepts(t, "Bash", command("docker run --rm app npm test"), command("git rm old.txt"),
			command("cd web && git rm old.txt; docker run --rm app"), outside("docker run --rm app"))
		for _, text := range []string{
			"docker run --rm app rm -rf /data", "git rm old.txt; rm -rf $T/x", "git rm $(rm -rf $T/x)",
			"docker run --rm app; rm -rf $T/x", "sudo -u git rm -rf $T/x", "sudo -u \\\ngit rm -rf $T/x",
			"echo --rm\nrm -rf $T/x", "sudo -u a\\;git rm -rf $T/x", "/tmp/git rm; rm --rm -rf $T/x",
		} {
			refuses(t, command(text))
		}
	})
	t.Run("a removal that was never put to the step", func(t *testing.T) {
		s, _ := unlimited(t, one(strict))
		said := s.hook("PermissionRequest", map[string]any{
			"tool_name": "Bash", "tool_input": command("rm -rf $T/x"), "agent_id": "",
		})
		if said.Specific.Answer.Behavior != "deny" {
			t.Errorf("got %+v; want it refused", said)
		}
	})
	t.Run("what is not for this run stays in the terminal", func(t *testing.T) {
		publish := command("npm publish")
		inTerminal := func(s *session, said fakeclaude.Said) {
			t.Helper()
			if said.Specific.Answer.Behavior != "" {
				t.Errorf("got %+v; want the terminal to ask", said)
			}
		}
		// Turned off meanwhile.
		s, _ := unlimited(t, one(func(c *factoryv1.ClaudeStep) { c.Commands = factoryv1.CommandRule_COMMAND_RULE_RUN }))
		s.limits(s.run, false)
		inTerminal(s, s.about("Bash", publish, ""))
		// Paused, from the page then in the terminal.
		s, _ = unlimited(t, one(strict))
		if _, err := s.runs.PauseRun(
			t.Context(),
			connect.NewRequest(&factoryv1.PauseRunRequest{Id: s.run}),
		); err != nil {
			t.Fatal(err)
		}
		inTerminal(s, s.about("Bash", publish, ""))
		s, _ = unlimited(t, one(strict))
		s.hook("Interrupt", nil)
		inTerminal(s, s.about("Bash", publish, ""))
		// At a step that is not for Claude to change anything.
		s, _ = unlimited(
			t,
			flow("start > size, size.small > end, size.big > end", intersection("size", &factoryv1.Intersection{})),
		)
		inTerminal(s, s.about("Bash", publish, ""))
		// Another run.
		s, _ = unlimited(t, one(strict))
		first := s.run
		s.starts(s.imports(one(strict)), request)
		s.ends(first)
		s.call("listen", nil, "")
		inTerminal(s, s.about("Bash", publish, ""))
	})
}

func TestPlanWithoutLimits(t *testing.T) {
	t.Parallel()
	t.Run("run-limits: Plan shown in the terminal", func(t *testing.T) {
		for name, set := range map[string]func(*factoryv1.ClaudeStep){"strict": strict, "free": free} {
			for _, plan := range []string{"Rewrite it all", "Run rm -rf build first"} {
				s, _ := unlimited(t, one(set))
				input := map[string]any{"plan": plan}
				if did := s.do("ExitPlanMode", input, ""); did.Refused != "" || !did.Asks {
					t.Errorf("%s: got %+v; want Claude Code to show it", name, did)
				}
				if said := s.about("ExitPlanMode", input, ""); said.Specific.Answer.Behavior != "" {
					t.Errorf("%s: got %+v; want the developer to answer in the terminal", name, said)
				}
				if s.view(s.run).GetInTerminal() == "" {
					t.Errorf("%s: the page does not say to answer in the terminal", name)
				}
			}
		}
	})
}
