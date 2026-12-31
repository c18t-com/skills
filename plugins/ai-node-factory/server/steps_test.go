package main

import (
	"os"
	"slices"
	"strings"
	"testing"

	"connectrpc.com/connect"

	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
	"github.com/c18t-com/ai-node-factory/server/workflow"
)

func mkdir(t *testing.T, folder string) string {
	t.Helper()
	if err := os.MkdirAll(folder, 0o700); err != nil {
		t.Fatal(err)
	}
	return folder
}

// one is a workflow whose only work is a Claude step named a, before b.
func one(set func(*factoryv1.ClaudeStep)) *factoryv1.Workflow {
	return flow("start > a, a > b, b > end", claude("a", set))
}

func TestClaudeStep(t *testing.T) {
	t.Parallel()
	t.Run("workflow-steps: Point ignored", func(t *testing.T) {
		start := &factoryv1.Step{Id: "start", Name: "Start", Kind: &factoryv1.Step_Start{
			Start: &factoryv1.Start{Mentions: []string{"who it is for"}},
		}}
		_, first := on(t, flow("start > a, a > end", start))
		has(t, first, "Do a.")
	})
	t.Run("workflow-steps: Instructions received", func(t *testing.T) {
		s, _ := on(t, flow("start > a, a > b, b > end"))
		second := s.call("finish_step", map[string]any{"step": "a", "result": "The table is ready"}, "")
		has(t, second, "Step b", "Do b.", request, "The table is ready")
	})
	t.Run("workflow-steps: Notes stay private", func(t *testing.T) {
		w := one(nil)
		w.GetSteps()[0].Note = "Ask Camille"
		_, first := on(t, w)
		has(t, first, "Do a.")
		hasNot(t, first, "Ask Camille")
	})
	conditions := func(c *factoryv1.ClaudeStep) { c.Conditions = []string{"It builds", "It is short"} }
	met := func(names ...string) map[string]any {
		all := []map[string]any{}
		for _, name := range names {
			all = append(all, map[string]any{"condition": name, "how": "I checked"})
		}
		return map[string]any{"step": "a", "result": "done", "conditions": all}
	}
	t.Run("workflow-steps: Every condition is met", func(t *testing.T) {
		s, first := on(t, one(conditions))
		has(t, first, "It builds", "It is short")
		has(t, s.call("finish_step", met("It builds", "It is short"), ""), "Do b.")
	})
	t.Run("workflow-steps: A condition is left out", func(t *testing.T) {
		s, _ := on(t, one(conditions))
		text := s.call("finish_step", met("It builds"), "")
		has(t, text, `this condition is met: "It is short"`)
		s.isAt("a")
	})
	document := func(c *factoryv1.ClaudeStep) {
		c.Document, c.Files = "docs/plan.md", factoryv1.FileRule_FILE_RULE_NONE
	}
	t.Run("workflow-steps: File written", func(t *testing.T) {
		s, _ := on(t, one(document))
		if did := s.write("docs/plan.md", ""); did.Refused != "" {
			t.Fatal(did.Refused)
		}
		has(t, s.call("finish_step", finish("a"), ""), "Do b.")
		if d := s.view(s.run).
			GetRun().
			GetDocuments(); len(d) != 1 || d[0].GetPath() != "docs/plan.md" ||
			len(d[0].GetVersions()) != 1 {
			t.Errorf("got the files %v; want the plan", d)
		}
	})
	t.Run("workflow-steps: File missing", func(t *testing.T) {
		s, _ := on(t, one(document))
		has(t, s.call("finish_step", finish("a"), ""), "write the file docs/plan.md first")
		s.isAt("a")
	})
	t.Run("workflow-steps: Questions allowed", func(t *testing.T) {
		s, _ := on(t, one(nil))
		asking := s.calls("ask", map[string]any{"question": "Which one?"}, "")
		if got := s.asked(s.run).GetQuestion().GetText(); got != "Which one?" {
			t.Errorf("the developer is asked %q", got)
		}
		s.waits(asking)
		s.mustAnswer(&factoryv1.Answer{Text: "The first"})
		has(t, s.answered(asking), "The first")
	})
	t.Run("workflow-steps: Questions not allowed", func(t *testing.T) {
		s, _ := on(t, one(func(c *factoryv1.ClaudeStep) { c.NoQuestions = new(true) }))
		has(
			t,
			s.call("ask", map[string]any{"question": "Which one?"}, ""),
			"Decide by yourself",
			"say what you assumed",
		)
		if asks := s.view(s.run).GetRun().GetAsks(); len(asks) != 0 {
			t.Errorf("the developer is asked %v", asks)
		}
	})
	t.Run("workflow-steps: Skill named", func(t *testing.T) {
		_, first := on(t, one(func(c *factoryv1.ClaudeStep) { c.Skills = []string{"tdd"} }))
		has(t, first, "Skills to use for this step\n\n- tdd")
	})
	t.Run("workflow-steps: Final report", func(t *testing.T) {
		s, _ := on(t, flow("start > a, a > end", &factoryv1.Step{Id: "end", Name: "End", Kind: &factoryv1.Step_End{
			End: &factoryv1.End{Report: "how to try it"},
		}}))
		has(t, s.call("finish_step", finish("a"), ""), "report", "how to try it")
		s.calls("finish_step", map[string]any{"step": "end", "result": "Open the orders and click Export"}, "")
		v := s.becomes(s.run, "finished", func(v *factoryv1.WatchRunResponse) bool {
			return v.GetState() == factoryv1.RunState_RUN_STATE_FINISHED
		})
		if got := v.GetRun().GetReport(); got != "Open the orders and click Export" {
			t.Errorf("got the report %q", got)
		}
	})
	t.Run("workflow-steps: Several ends", func(t *testing.T) {
		s, _ := on(
			t,
			flow(
				"start > which, which.small > end, which.big > end2",
				intersection("which", &factoryv1.Intersection{}),
			),
		)
		s.calls("choose_path", choose("small"), "")
		s.becomes(s.run, "finished", func(v *factoryv1.WatchRunResponse) bool {
			return v.GetState() == factoryv1.RunState_RUN_STATE_FINISHED
		})
	})
}

func TestSeparateAgent(t *testing.T) {
	t.Parallel()
	opus := func(c *factoryv1.ClaudeStep) { c.Model = factoryv1.Model_MODEL_OPUS }
	second := func(set func(*factoryv1.ClaudeStep)) *factoryv1.Workflow {
		return flow("start > a, a > b, b > c, c > d, d > end", claude("c", set))
	}
	t.Run("workflow-steps: Same as session", func(t *testing.T) {
		_, first := on(t, one(nil))
		has(t, first, "Do a.")
		hasNot(t, first, "separate agent")
	})
	t.Run("workflow-steps: Another model", func(t *testing.T) {
		_, first := on(t, one(opus))
		has(t, first, "separate agent", "the model opus")
		hasNot(t, first, "Do a.")
	})
	t.Run("workflow-steps: Last result only", func(t *testing.T) {
		s, _ := on(t, second(func(c *factoryv1.ClaudeStep) { c.FreshMemory = new(true) }))
		s.call("finish_step", map[string]any{"step": "a", "result": "apple"}, "")
		handed := s.call("finish_step", map[string]any{"step": "b", "result": "banana"}, "")
		given := s.call("current_step", key(t, handed), "agent")
		has(t, given, request, "banana", "Do c.")
		hasNot(t, given, "apple")
	})
	t.Run("workflow-steps: Same rules for the separate agent", func(t *testing.T) {
		s, handed := on(t, one(func(c *factoryv1.ClaudeStep) {
			opus(c)
			c.Files, c.Paths = factoryv1.FileRule_FILE_RULE_SOME, []string{"src/"}
		}))
		s.call("current_step", key(t, handed), "agent")
		has(t, s.write("other.txt", "agent").Refused, "You may change: src/")
		if s.exists("other.txt") {
			t.Error("the file was written")
		}
		if did := s.write("src/a", "agent"); did.Refused != "" {
			t.Error(did.Refused)
		}
	})
	t.Run("the session waits for the agent, then goes on", func(t *testing.T) {
		s, handed := on(t, one(opus))
		has(t, s.write("any.txt", "").Refused, "separate agent")
		listening := s.calls("listen", nil, "")
		s.call("current_step", key(t, handed), "agent")
		s.waits(listening)
		has(t, s.call("finish_step", finish("a"), ""), "separate agent")
		if said := s.hook("SubagentStop", map[string]any{"agent_id": "agent"}); said.Decision != "block" {
			t.Errorf("got %+v; want the agent to go on", said)
		}
		has(t, s.call("finish_step", finish("a"), "agent"), "Your work is done")
		has(t, s.answered(listening), "Do b.")
	})
}

func TestWorkflowSettings(t *testing.T) {
	t.Parallel()
	with := func(all *factoryv1.ClaudeStep, w *factoryv1.Workflow) *factoryv1.Workflow {
		w.Settings = all
		return w
	}
	free, ask := factoryv1.CommandRule_COMMAND_RULE_RUN, factoryv1.CommandRule_COMMAND_RULE_ASK
	opus := factoryv1.Model_MODEL_OPUS
	t.Run("workflow-steps: Step that follows the workflow", func(t *testing.T) {
		s, handed := on(t, with(&factoryv1.ClaudeStep{Model: opus, Files: factoryv1.FileRule_FILE_RULE_NONE}, one(nil)))
		has(t, handed, "separate agent", "the model opus")
		s.call("current_step", key(t, handed), "agent")
		has(t, s.write("a.txt", "agent").Refused, "No file may be changed")
	})
	t.Run("workflow-steps: Step with its own choice", func(t *testing.T) {
		s, _ := on(
			t,
			with(&factoryv1.ClaudeStep{Commands: free}, one(func(c *factoryv1.ClaudeStep) { c.Commands = ask })),
		)
		has(t, s.bash("echo test", "").Refused, "accept this command first")
		s.call("finish_step", finish("a"), "")
		if did := s.bash("echo test", ""); did.Refused != "" || did.Asks {
			t.Errorf("got %+v; want it run at the other step", did)
		}
	})
	t.Run("workflow-steps: Back to the session", func(t *testing.T) {
		_, first := on(t, with(&factoryv1.ClaudeStep{Model: opus}, one(func(c *factoryv1.ClaudeStep) {
			c.Model = factoryv1.Model_MODEL_SESSION
		})))
		has(t, first, "Do a.")
		hasNot(t, first, "separate agent")
	})
	t.Run("workflow-steps: Commands and skills added up", func(t *testing.T) {
		s, first := on(t, with(
			&factoryv1.ClaudeStep{AllowedCommands: []string{"echo all"}, Skills: []string{"tdd"}},
			one(func(c *factoryv1.ClaudeStep) { c.AllowedCommands, c.Skills = []string{"echo own"}, []string{"pr"} }),
		))
		has(t, first, "tdd", "pr")
		for _, command := range []string{"echo all", "echo own"} {
			if did := s.bash(command, ""); did.Refused != "" || did.Asks {
				t.Errorf("got %+v for %q; want it run", did, command)
			}
		}
		has(t, s.bash("echo other", "").Refused, "accept this command first")
	})
	t.Run("workflow-steps: Files listed by the workflow", func(t *testing.T) {
		s, _ := on(t, with(&factoryv1.ClaudeStep{
			Files: factoryv1.FileRule_FILE_RULE_SOME, Paths: []string{"docs"},
		}, one(nil)))
		if did := s.write("docs/plan.md", ""); did.Refused != "" {
			t.Error(did.Refused)
		}
		has(t, s.write("main.go", "").Refused, "You may change: docs")
	})
	t.Run("workflow-steps: Workflow saved before these settings", func(t *testing.T) {
		// As version 0.1.0 wrote it.
		w, err := workflow.Parse([]byte(`{"name": "Old", "description": "", "groups": [], "steps": [
			{"id": "start", "start": {}}, {"id": "end", "end": {}},
			{"id": "a", "name": "Step a", "claude": {"instructions": "Do a.", "skills": ["tdd"]}},
			{"id": "b", "name": "Step b", "claude": {"instructions": "Do b.", "noQuestions": true, "freshMemory": true,
				"commands": "COMMAND_RULE_REFUSE", "files": "FILE_RULE_NONE", "model": "MODEL_HAIKU"}}
		], "links": [{"from": "start", "output": "out", "to": "a"}, {"from": "a", "output": "out", "to": "b"},
			{"from": "b", "output": "out", "to": "end"}]}`))
		if err != nil {
			t.Fatal(err)
		}
		s, first := on(t, w)
		has(t, first, "Do a.", "tdd")
		if did := s.write("a.txt", ""); did.Refused != "" {
			t.Error(did.Refused)
		}
		has(t, s.bash("echo test", "").Refused, "accept this command first")
		handed := s.call("finish_step", finish("a"), "")
		has(t, handed, "the model haiku")
		has(t, s.call("current_step", key(t, handed), "agent"), "Do b.")
		has(t, s.write("b.txt", "agent").Refused, "No file may be changed")
		if did := s.bash("echo test", "agent"); did.Refused == "" {
			t.Error("the command ran")
		}
		if !workflow.Step(s.view(s.run).GetRun().GetWorkflow(), "b").GetClaude().GetNoQuestions() {
			t.Error("the step may ask questions")
		}
	})
	t.Run("workflow-steps: Changed during a run", func(t *testing.T) {
		s, _ := on(t, one(nil))
		s.edits(
			s.flow,
			&factoryv1.Edit{Change: &factoryv1.Edit_SetSettings{SetSettings: &factoryv1.ClaudeStep{Model: opus}}},
		)
		next := s.call("finish_step", finish("a"), "")
		has(t, next, "Do b.")
		hasNot(t, next, "separate agent")
	})
	t.Run("workflow-steps: Workflow run by another", func(t *testing.T) {
		s := begin(t, t.TempDir(), t.TempDir())
		inner := s.imports(flow("start > c, c > end"))
		s.starts(s.imports(with(&factoryv1.ClaudeStep{Model: opus},
			flow("start > other, other > end", another("other", &factoryv1.RunWorkflow{WorkflowId: inner})))), request)
		first := s.call("listen", nil, "")
		has(t, first, "Do c.")
		hasNot(t, first, "separate agent")
	})
	t.Run("workflow-steps: Commands allowed by an imported workflow", func(t *testing.T) {
		s := begin(t, t.TempDir(), t.TempDir())
		id := s.imports(with(&factoryv1.ClaudeStep{AllowedCommands: []string{"echo all"}}, one(nil)))
		res, err := s.runs.StartRun(
			t.Context(),
			connect.NewRequest(&factoryv1.StartRunRequest{Workflow: id, Request: request}),
		)
		if err != nil {
			t.Fatal(err)
		}
		if got := res.Msg.GetToAccept(); res.Msg.GetId() != "" || !slices.Equal(got, []string{"echo all"}) {
			t.Errorf("got the run %q and %q to accept; want the command only", res.Msg.GetId(), got)
		}
	})
	t.Run("workflow-steps: No file listed for the workflow", func(t *testing.T) {
		s := begin(t, t.TempDir(), t.TempDir())
		id := s.imports(with(&factoryv1.ClaudeStep{Files: factoryv1.FileRule_FILE_RULE_SOME}, one(nil)))
		var steps []string
		for _, p := range s.shows(id).GetProblems() {
			has(t, p.GetText(), "No file or folder is listed")
			steps = append(steps, p.GetStepId())
		}
		if !slices.Equal(steps, []string{"a", "b"}) {
			t.Errorf("got problems at %q; want both steps", steps)
		}
	})
}

func choose(path string) map[string]any {
	return map[string]any{"step": "which", "path": path, "reason": "It only changes a label", "sure": true}
}

func TestIntersection(t *testing.T) {
	t.Parallel()
	at := func(t *testing.T, i *factoryv1.Intersection) (*session, string) {
		return on(t, flow("start > which, which.small > a, which.big > b, a > end, b > end", intersection("which", i)))
	}
	unsure := func(path string) map[string]any {
		c := choose(path)
		c["sure"] = false
		return c
	}
	t.Run("workflow-steps: Path chosen", func(t *testing.T) {
		s, _ := at(t, &factoryv1.Intersection{})
		has(t, s.call("choose_path", choose("small"), ""), "Do a.")
		entry := s.view(s.run).GetRun().GetVisits()[1].GetEntries()[0]
		if !entry.GetChoice() || !strings.Contains(entry.GetText(), "It only changes a label") {
			t.Errorf("got %v; want the reason", entry)
		}
	})
	t.Run("workflow-steps: Unknown path", func(t *testing.T) {
		s, _ := at(t, &factoryv1.Intersection{})
		has(
			t,
			s.call("choose_path", choose("medium"), ""),
			"does not exist",
			"small (Small change)",
			"big (Big change)",
		)
		s.isAt("which")
	})
	t.Run("workflow-steps: Advice", func(t *testing.T) {
		_, first := at(t, &factoryv1.Intersection{Advice: "Count the files"})
		has(t, first, "Count the files", "It is a small change", "It is a big change")
	})
	t.Run("workflow-steps: What Claude looks at", func(t *testing.T) {
		_, first := at(t, &factoryv1.Intersection{LooksAt: []factoryv1.Source{factoryv1.Source_SOURCE_REQUEST}})
		has(t, first, "Judge from the request alone.")
	})
	t.Run("workflow-steps: Ask me to choose", func(t *testing.T) {
		s, _ := at(t, &factoryv1.Intersection{})
		choosing := s.calls("choose_path", unsure("small"), "")
		if paths := s.asked(s.run).GetHesitation().GetPaths(); len(paths) != 2 {
			t.Errorf("the developer chooses between %v", paths)
		}
		s.mustAnswer(&factoryv1.Answer{Choice: factoryv1.Choice_CHOICE_PATH, Path: "big"})
		has(t, s.answered(choosing), "Do b.")
	})
	t.Run("workflow-steps: Pick the closest", func(t *testing.T) {
		s, _ := at(t, &factoryv1.Intersection{Doubt: factoryv1.Doubt_DOUBT_CLOSEST})
		has(t, s.call("choose_path", unsure(""), ""), "Choose the closest path")
		has(t, s.call("choose_path", unsure("small"), ""), "Do a.")
	})
	t.Run("workflow-steps: Always ask me", func(t *testing.T) {
		s, _ := at(t, &factoryv1.Intersection{Doubt: factoryv1.Doubt_DOUBT_ALWAYS_ASK})
		s.calls("choose_path", choose("small"), "")
		if why := s.asked(s.run).GetHesitation().GetWhy(); why != "It only changes a label" {
			t.Errorf("got the opinion %q", why)
		}
	})
	t.Run("workflow-steps: Several clues must agree", func(t *testing.T) {
		s, _ := at(t, &factoryv1.Intersection{Strict: true})
		c := choose("small")
		c["clues"] = []string{"One file"}
		s.calls("choose_path", c, "")
		if s.asked(s.run).GetHesitation() == nil {
			t.Error("the developer is not asked")
		}
	})
	t.Run("workflow-steps: Nothing fits", func(t *testing.T) {
		s, _ := at(t, &factoryv1.Intersection{Fallback: "big"})
		has(t, s.call("choose_path", map[string]any{
			"step": "which", "reason": "Neither", "nothing_fits": true, "sure": false,
		}, ""), "Do b.")
	})
}
