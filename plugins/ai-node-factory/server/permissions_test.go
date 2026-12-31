package main

import (
	"os"
	"path/filepath"
	"slices"
	"testing"

	"connectrpc.com/connect"

	"github.com/c18t-com/ai-node-factory/server/fakeclaude"
	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
)

func TestCommandsOfAStep(t *testing.T) {
	t.Parallel()
	ask, free := factoryv1.CommandRule_COMMAND_RULE_UNSPECIFIED, factoryv1.CommandRule_COMMAND_RULE_RUN
	rule := func(rule factoryv1.CommandRule, allowed ...string) *factoryv1.Workflow {
		return one(func(c *factoryv1.ClaudeStep) { c.Commands, c.AllowedCommands = rule, allowed })
	}
	t.Run("workflow-steps: Ask me each time", func(t *testing.T) {
		s, _ := on(t, rule(ask))
		if s.bash("echo > installed", "").Refused == "" || s.exists("installed") {
			t.Fatal("it ran before it was accepted")
		}
		asking := s.calls("ask_to_run", map[string]any{"command": "echo > installed", "why": "To install"}, "")
		s.mustAnswer(&factoryv1.Answer{Choice: factoryv1.Choice_CHOICE_ALLOW})
		has(t, s.answered(asking), "accepts")
		if did := s.bash("echo > installed", ""); did.Refused != "" || did.Asks || !s.exists("installed") {
			t.Errorf("got %+v; want it to run", did)
		}
	})
	t.Run("workflow-steps: Always allowed", func(t *testing.T) {
		s, _ := on(t, rule(ask, "echo test"))
		if did := s.bash("echo test", ""); did.Refused != "" || did.Asks {
			t.Errorf("got %+v; want it to run without asking", did)
		}
	})
	t.Run("workflow-steps: Allowed command with something added", func(t *testing.T) {
		s, _ := on(t, rule(ask, "echo test"))
		command := "echo test && echo > removed"
		if s.bash(command, "").Refused == "" || s.exists("removed") {
			t.Fatal("it ran before it was accepted")
		}
		s.calls("ask_to_run", map[string]any{"command": command, "why": "To clean"}, "")
		if got := s.asked(s.run).GetCommand().GetCommand(); got != command {
			t.Errorf("the developer is asked about %q; want %q", got, command)
		}
	})
	t.Run("workflow-steps: Run without asking", func(t *testing.T) {
		s, _ := on(t, rule(free))
		if did := s.bash("echo > made", ""); did.Refused != "" || did.Asks || !s.exists("made") {
			t.Errorf("got %+v; want it to run without asking", did)
		}
	})
	t.Run("workflow-steps: Never run any", func(t *testing.T) {
		s, _ := on(t, rule(factoryv1.CommandRule_COMMAND_RULE_REFUSE, "echo test"))
		has(t, s.bash("echo test", "").Refused, "No command may run at this step")
	})
}

func TestAgentsOfAStep(t *testing.T) {
	t.Parallel()
	free := func(c *factoryv1.ClaudeStep) { c.Commands = factoryv1.CommandRule_COMMAND_RULE_RUN }
	starts := []string{"Agent", "Task"}
	leaves := func(t *testing.T, s *session, input map[string]any) {
		t.Helper()
		for _, tool := range starts {
			if did := s.do(tool, input, ""); did.Refused != "" || !did.Asks {
				t.Errorf("%s: got %+v; want Claude Code to decide", tool, did)
			}
		}
	}
	t.Run("workflow-steps: Agent started without asking", func(t *testing.T) {
		s, _ := on(t, one(free))
		for _, tool := range starts {
			for _, agent := range []string{"", "helper"} {
				if did := s.do(tool, map[string]any{"prompt": "Review"}, agent); did.Refused != "" || did.Asks {
					t.Errorf("%s by %q: got %+v; want it to start without asking", tool, agent, did)
				}
			}
		}
		if actions := s.view(s.run).GetRun().GetVisits()[1].GetActions(); len(actions) != 0 {
			t.Errorf("got the actions %v; want none", actions)
		}
	})
	t.Run("the agent that does a whole step starts without asking", func(t *testing.T) {
		s, _ := on(t, one(func(c *factoryv1.ClaudeStep) { free(c); c.FreshMemory = new(true) }))
		if did := s.do("Agent", map[string]any{"prompt": "Do the step"}, ""); did.Refused != "" || did.Asks {
			t.Errorf("got %+v; want it to start without asking", did)
		}
	})
	t.Run("workflow-steps: Agent started at a stricter step", func(t *testing.T) {
		s, _ := on(t, one(func(*factoryv1.ClaudeStep) {}))
		leaves(t, s, nil)
		s, _ = on(t, one(func(c *factoryv1.ClaudeStep) {
			free(c)
			c.Files, c.Paths = factoryv1.FileRule_FILE_RULE_SOME, []string{"src/"}
		}))
		leaves(t, s, nil)
	})
	t.Run("an agent out of reach of the rules of the step", func(t *testing.T) {
		s, _ := on(t, one(free))
		leaves(t, s, map[string]any{"isolation": "remote"})
		leaves(t, s, map[string]any{"mode": "bypassPermissions"})
	})
	t.Run("an agent gives its report, even while the run waits or runs no command", func(t *testing.T) {
		s, _ := on(t, one(func(c *factoryv1.ClaudeStep) { c.Commands = factoryv1.CommandRule_COMMAND_RULE_REFUSE }))
		report := func(when string) {
			if did := s.do("SubagentHandback", map[string]any{"message": "Two bugs"}, "helper"); did.Refused != "" {
				t.Errorf("%s, the report is refused: %s", when, did.Refused)
			}
			if s.bash("echo > made", "helper").Refused == "" || s.exists("made") {
				t.Errorf("%s, a command ran after the report", when)
			}
		}
		report("during the step")
		s.calls("ask", map[string]any{"question": "Which one?"}, "")
		s.asked(s.run)
		report("while the run waits")
	})
	t.Run("a run that waits or is paused", func(t *testing.T) {
		s, _ := on(t, one(free))
		s.calls("ask", map[string]any{"question": "Which one?"}, "")
		s.asked(s.run)
		leaves(t, s, nil)
		s, _ = on(t, one(free))
		s.hook("Interrupt", nil)
		leaves(t, s, nil)
	})
}

func TestRiskyRemovals(t *testing.T) {
	t.Parallel()
	const risky = "rm -rf $T/$name/node_modules"
	free := func(c *factoryv1.ClaudeStep) { c.Commands = factoryv1.CommandRule_COMMAND_RULE_RUN }
	// about is what Claude Code does with a command that it wants to ask about.
	about := func(s *session, input map[string]any, agent string) fakeclaude.Said {
		event := map[string]any{"tool_name": "Bash", "tool_input": input, "agent_id": agent, "tool_use_id": "b"}
		s.hook("PreToolUse", event)
		delete(event, "tool_use_id")
		return s.hook("PermissionRequest", event)
	}
	refused := func(t *testing.T, s *session, said fakeclaude.Said) {
		t.Helper()
		if said.Specific.Answer.Behavior != "deny" {
			t.Fatalf("got %+v; want the removal refused", said)
		}
		has(t, said.Specific.Answer.Message, `"${NAME:?}"`, "do without")
		if got := s.view(s.run); got.GetState() != factoryv1.RunState_RUN_STATE_WORKING || got.GetInTerminal() != "" {
			t.Errorf("the run is %v, about %q; want it at work", got.GetState(), got.GetInTerminal())
		}
		actions := s.view(s.run).GetRun().GetVisits()[1].GetActions()
		if len(actions) != 1 || actions[0].GetOutcome() != factoryv1.Action_OUTCOME_FAILED {
			t.Errorf("got the actions %v; want the removal as failed", actions)
		}
	}
	inTerminal := func(t *testing.T, s *session, said fakeclaude.Said, command string) {
		t.Helper()
		if got := s.view(s.run).GetInTerminal(); said.Specific.Answer.Behavior != "" || got != command {
			t.Errorf("got %+v, and %q in the terminal; want %q", said, got, command)
		}
	}
	t.Run("developer-requests: Risky removal that the step allows", func(t *testing.T) {
		for _, agent := range []string{"", "helper"} {
			s, _ := on(t, one(free))
			refused(t, s, about(s, map[string]any{"command": risky}, agent))
		}
	})
	t.Run("a removal accepted once in the page", func(t *testing.T) {
		s, _ := on(t, one(func(*factoryv1.ClaudeStep) {}))
		asking := s.calls("ask_to_run", map[string]any{"command": risky, "why": "To clean"}, "")
		s.mustAnswer(&factoryv1.Answer{Choice: factoryv1.Choice_CHOICE_ALLOW})
		s.answered(asking)
		refused(t, s, about(s, map[string]any{"command": risky}, ""))
	})
	t.Run("developer-requests: Other confirmation about an allowed command", func(t *testing.T) {
		s, _ := on(t, one(free))
		inTerminal(t, s, about(s, map[string]any{"command": "npm publish"}, ""), "npm publish")
	})
	t.Run("a removal of PowerShell is left to the terminal", func(t *testing.T) {
		s, _ := on(t, one(func(c *factoryv1.ClaudeStep) { c.Commands = factoryv1.CommandRule_COMMAND_RULE_RUN }))
		said := s.about("PowerShell", map[string]any{"command": "Remove-Item -Recurse out"}, "")
		if said.Specific.Answer.Behavior != "" || s.view(s.run).GetInTerminal() == "" {
			t.Errorf("got %+v; want the terminal to ask", said)
		}
	})
	t.Run("a removal that leaves the sandbox", func(t *testing.T) {
		s, _ := on(t, one(free))
		inTerminal(t, s, about(s, map[string]any{"command": risky, "dangerouslyDisableSandbox": true}, ""), risky)
	})
	t.Run("a removal once the developer took over in the terminal", func(t *testing.T) {
		s, _ := on(t, one(free))
		s.hook("Interrupt", nil)
		inTerminal(t, s, about(s, map[string]any{"command": risky}, ""), risky)
	})
	t.Run("a removal that the step did not allow", func(t *testing.T) {
		s, _ := on(t, one(func(*factoryv1.ClaudeStep) {}))
		inTerminal(t, s, about(s, map[string]any{"command": risky}, ""), risky)
	})
}

func TestFilesOfAStep(t *testing.T) {
	t.Parallel()
	files := func(t *testing.T, rule factoryv1.FileRule) *session {
		s, _ := on(t, one(func(c *factoryv1.ClaudeStep) { c.Files, c.Paths = rule, []string{"src/checkout/**"} }))
		return s
	}
	made := func(t *testing.T, s *session, file string) {
		t.Helper()
		if did := s.write(file, ""); did.Refused != "" || did.Asks || !s.exists(file) {
			t.Errorf("got %+v; want the edit to be made", did)
		}
	}
	t.Run("workflow-steps: Any file", func(t *testing.T) { made(t, files(t, 0), "any/where.ts") })
	t.Run("workflow-steps: Listed file", func(t *testing.T) {
		made(t, files(t, factoryv1.FileRule_FILE_RULE_SOME), "src/checkout/cart.ts")
	})
	t.Run("workflow-steps: File not listed", func(t *testing.T) {
		s := files(t, factoryv1.FileRule_FILE_RULE_SOME)
		has(t, s.write("src/home.ts", "").Refused, "You may change: src/checkout/**")
		// The same file by other names.
		mkdir(t, filepath.Join(s.Folder, "src/checkout"))
		has(t, s.write("src/checkout/../home.ts", "").Refused, "You may change")
		if err := os.Symlink("..", filepath.Join(s.Folder, "src/checkout/up")); err != nil {
			t.Fatal(err)
		}
		has(t, s.write("src/checkout/up/home.ts", "").Refused, "You may change")
		if s.exists("src/home.ts") {
			t.Error("the file was written")
		}
	})
	t.Run("workflow-steps: Read only", func(t *testing.T) {
		s := files(t, factoryv1.FileRule_FILE_RULE_NONE)
		has(t, s.write("src/checkout/cart.ts", "").Refused, "No file may be changed")
		if s.exists("src/checkout/cart.ts") {
			t.Error("the file was written")
		}
	})
	t.Run("files outside the project or that Claude Code protects are left to its own rules", func(t *testing.T) {
		s := files(t, 0)
		if err := os.Symlink("../made.txt", filepath.Join(s.Folder, "leads-out")); err != nil {
			t.Fatal(err)
		}
		for _, file := range []string{
			"../outside.txt", ".claude/settings.json", ".git/hooks/pre-commit", ".GIT/config", ".Claude/settings.json", "leads-out",
		} {
			if did := s.write(file, ""); did.Refused != "" || !did.Asks {
				t.Errorf("%s: got %+v; want Claude Code to decide", file, did)
			}
		}
	})
}

func TestWhatAStepDoesNotUnlock(t *testing.T) {
	t.Parallel()
	t.Run("a file to read that Claude Code protects", func(t *testing.T) {
		s, _ := on(t, one(func(c *factoryv1.ClaudeStep) { c.Document = ".claude/settings.json" }))
		if did := s.write(".claude/settings.json", ""); did.Refused != "" || !did.Asks {
			t.Errorf("got %+v; want Claude Code to decide", did)
		}
	})
	t.Run("a file to read outside the project", func(t *testing.T) {
		s := begin(t, t.TempDir(), t.TempDir())
		id := s.imports(one(func(c *factoryv1.ClaudeStep) { c.Document = "../secret.md" }))
		if _, err := s.runs.StartRun(t.Context(), connect.NewRequest(&factoryv1.StartRunRequest{
			Workflow: id, Request: request,
		})); err == nil {
			t.Error("the run started")
		}
	})
	t.Run("leaving the sandbox of Claude Code", func(t *testing.T) {
		s, _ := on(t, one(func(c *factoryv1.ClaudeStep) { c.AllowedCommands = []string{"echo test"} }))
		did := s.do("Bash", map[string]any{"command": "echo test", "dangerouslyDisableSandbox": true}, "")
		if did.Refused != "" || !did.Asks {
			t.Errorf("got %+v; want Claude Code to decide", did)
		}
	})
}

func TestCommandsToAccept(t *testing.T) {
	t.Parallel()
	path := func() *factoryv1.Workflow {
		return flow("start > a, a > tests, tests.pass > end, tests.fail > a", check("tests", &factoryv1.Check{
			Commands: []*factoryv1.Command{{Run: "echo > ran"}},
		}))
	}
	start := func(s *session, id string, accepted ...string) *factoryv1.StartRunResponse {
		s.t.Helper()
		res, err := s.runs.StartRun(s.t.Context(), connect.NewRequest(&factoryv1.StartRunRequest{
			Workflow: id, Request: request, Accepted: accepted,
		}))
		if err != nil {
			s.t.Fatal(err)
		}
		return res.Msg
	}
	t.Run("workflow-steps: First run", func(t *testing.T) {
		s := begin(t, t.TempDir(), t.TempDir())
		inner := s.imports(path())
		outer := flow("start > go, go > a, a > end", another("go", &factoryv1.RunWorkflow{WorkflowId: inner}),
			claude("a", func(c *factoryv1.ClaudeStep) { c.AllowedCommands = []string{"echo outer"} }))
		res := start(s, s.imports(outer))
		if res.GetId() != "" || !slices.Equal(res.GetToAccept(), []string{"echo outer", "echo > ran"}) {
			t.Errorf("got %v; want both commands to accept", res)
		}
		if s.exists("ran") {
			t.Error("a command ran")
		}
	})
	t.Run("workflow-steps: Refused", func(t *testing.T) {
		s := begin(t, t.TempDir(), t.TempDir())
		start(s, s.imports(path()))
		// Refusing is not sending anything back.
		if runs := s.now().GetRuns(); len(runs) != 0 {
			t.Errorf("got the runs %v; want none", runs)
		}
	})
	t.Run("workflow-steps: Accepted", func(t *testing.T) {
		home, folder := t.TempDir(), t.TempDir()
		s := begin(t, home, folder)
		id := s.imports(path())
		if start(s, id, start(s, id).GetToAccept()...).GetId() == "" {
			t.Fatal("not started once accepted")
		}
		if start(begin(t, home, folder), id).GetId() == "" {
			t.Error("the commands are shown again")
		}
	})
	t.Run("workflow-steps: No command to accept", func(t *testing.T) {
		s := begin(t, t.TempDir(), t.TempDir())
		if start(s, s.imports(flow("start > a, a > end"))).GetId() == "" {
			t.Error("not started at once")
		}
	})
	edited := func(t *testing.T, edit func(*app, string, func(*factoryv1.Workflow) error) error) []string {
		a, _ := inside(t)
		id, err := a.library.Create()
		if err != nil {
			t.Fatal(err)
		}
		if err := edit(a, id, func(w *factoryv1.Workflow) error {
			w.Steps, w.Links = path().GetSteps(), path().GetLinks()
			return nil
		}); err != nil {
			t.Fatal(err)
		}
		res, err := runHandler{a}.StartRun(t.Context(), connect.NewRequest(&factoryv1.StartRunRequest{
			Workflow: id, Request: request,
		}))
		if err != nil {
			t.Fatal(err)
		}
		if (res.Msg.GetId() == "") != (len(res.Msg.GetToAccept()) > 0) {
			t.Errorf("got %v; want a run or commands to accept", res.Msg)
		}
		return res.Msg.GetToAccept()
	}
	t.Run("workflow-steps: Command added by Claude", func(t *testing.T) {
		if got := edited(t, func(a *app, id string, change func(*factoryv1.Workflow) error) error {
			_, err := a.library.EditForClaude(id, change)
			return err
		}); !slices.Equal(got, []string{"echo > ran"}) {
			t.Errorf("got %q to accept; want the command that Claude added", got)
		}
	})
	t.Run("workflow-steps: Written by the developer", func(t *testing.T) {
		if got := edited(t, func(a *app, id string, change func(*factoryv1.Workflow) error) error {
			return a.library.Edit(id, change)
		}); len(got) != 0 {
			t.Errorf("got %q to accept; want nothing", got)
		}
	})
}
