package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/encoding/protojson"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/reflect/protodesc"
	"google.golang.org/protobuf/reflect/protoreflect"
	"google.golang.org/protobuf/types/descriptorpb"
	"google.golang.org/protobuf/types/dynamicpb"

	"github.com/c18t-com/ai-node-factory/server/fakeclaude"
	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
)

func (s *session) limits(id string, none bool) {
	s.t.Helper()
	if _, err := s.runs.SetLimits(s.t.Context(), connect.NewRequest(&factoryv1.SetLimitsRequest{
		Id: id, NoLimits: none,
	})); err != nil {
		s.t.Fatal(err)
	}
}

// unlimited starts a run without limits, and gives what Claude receives.
func unlimited(t *testing.T, w *factoryv1.Workflow) (*session, string) {
	t.Helper()
	s := begin(t, t.TempDir(), t.TempDir())
	id := s.imports(w)
	req := &factoryv1.StartRunRequest{Workflow: id, Request: request, NoLimits: true}
	for s.run == "" {
		res, err := s.runs.StartRun(t.Context(), connect.NewRequest(req))
		if err != nil {
			t.Fatal(err)
		}
		s.run, req.Accepted = res.Msg.GetId(), res.Msg.GetToAccept()
	}
	return s, s.call("listen", nil, "")
}

func (s *session) runsNow(command string) {
	s.t.Helper()
	if did := s.bash(command, ""); did.Refused != "" || did.Asks {
		s.t.Errorf("%s: got %+v; want it to run without asking", command, did)
	}
}

func (s *session) refuses(did fakeclaude.Did, why string) {
	s.t.Helper()
	if did.Refused == "" {
		s.t.Errorf("got %+v; want it refused", did)
	}
	has(s.t, did.Refused, why)
}

// strict asks for each command, and only lets src/ change.
func strict(c *factoryv1.ClaudeStep) {
	c.Files, c.Paths = factoryv1.FileRule_FILE_RULE_SOME, []string{"src/"}
}

func TestSwitchOfLimits(t *testing.T) {
	t.Parallel()
	t.Run("run-limits: Turned on during the run", func(t *testing.T) {
		s, _ := on(t, one(strict))
		s.refuses(s.write("README.md", ""), "You may change: src/")
		s.limits(s.run, true)
		if did := s.write("README.md", ""); did.Refused != "" || did.Asks || !s.exists("README.md") {
			t.Errorf("got %+v; want the file changed", did)
		}
		if !s.view(s.run).GetNoLimits() {
			t.Error("the page is not told")
		}
	})
	t.Run("run-limits: Turned off during the run", func(t *testing.T) {
		s, _ := unlimited(t, one(strict))
		s.runsNow("echo > first")
		s.limits(s.run, false)
		s.refuses(s.bash("echo > second", ""), "ask_to_run")
		if s.exists("second") || s.view(s.run).GetNoLimits() {
			t.Error("the limits are not back")
		}
	})
	t.Run("run-limits: Request already waiting", func(t *testing.T) {
		s, _ := on(t, one(strict))
		asking := s.calls("ask_to_run", map[string]any{"command": "echo > first", "why": "To install"}, "")
		s.asked(s.run)
		s.limits(s.run, true)
		s.waits(asking)
		s.mustAnswer(&factoryv1.Answer{Choice: factoryv1.Choice_CHOICE_REFUSE})
		s.answered(asking)
		s.runsNow("echo > second")
	})
	t.Run("run-limits: Another run", func(t *testing.T) {
		s, _ := unlimited(t, one(strict))
		first := s.run
		second := s.starts(s.imports(one(strict)), request)
		if !s.view(first).GetNoLimits() || s.view(second).GetNoLimits() {
			t.Error("want only the first run without limits")
		}
		s.runsNow("echo > first")
		s.ends(first)
		s.call("listen", nil, "")
		s.refuses(s.bash("echo > second", ""), "ask_to_run")
	})
	t.Run("run-limits: Run of a past session", func(t *testing.T) {
		s, _ := on(t, one(strict))
		if err := s.Close(); err != nil {
			t.Fatal(err)
		}
		later := begin(t, s.home, s.Folder)
		if _, err := later.runs.SetLimits(t.Context(), connect.NewRequest(&factoryv1.SetLimitsRequest{
			Id: s.run, NoLimits: true,
		})); err == nil {
			t.Error("it was accepted")
		}
		next := later.starts(later.imports(one(strict)), request)
		if got := later.view(next).GetState(); got != factoryv1.RunState_RUN_STATE_WORKING {
			t.Errorf("the next run is %v; want it started at once", got)
		}
	})
	t.Run("the switch of a run that does not exist", func(t *testing.T) {
		s, _ := on(t, one(strict))
		if _, err := s.runs.SetLimits(t.Context(), connect.NewRequest(&factoryv1.SetLimitsRequest{
			Id: "nothing", NoLimits: true,
		})); err == nil {
			t.Error("it was accepted")
		}
	})
	t.Run("the limits come back once another conversation starts in the terminal", func(t *testing.T) {
		s, _ := unlimited(t, one(strict))
		s.Session = "another"
		s.call("listen", nil, "")
		if s.view(s.run).GetNoLimits() {
			t.Error("the run is still without limits")
		}
	})
}

func TestWithoutLimits(t *testing.T) {
	t.Parallel()
	t.Run("run-limits: Step that runs no command", func(t *testing.T) {
		s, _ := unlimited(
			t,
			one(func(c *factoryv1.ClaudeStep) { c.Commands = factoryv1.CommandRule_COMMAND_RULE_REFUSE }),
		)
		s.runsNow("echo > ran")
		if !s.exists("ran") {
			t.Error("it did not run")
		}
	})
	t.Run("run-limits: Step limited to some files", func(t *testing.T) {
		s, _ := unlimited(t, one(strict))
		outside := filepath.Join("..", filepath.Base(t.TempDir()), "outside.md")
		for _, file := range []string{"README.md", outside, ".git/config", ".claude/settings.json"} {
			if did := s.write(file, ""); did.Refused != "" || did.Asks || !s.exists(file) {
				t.Errorf("%s: got %+v; want it changed without a request", file, did)
			}
		}
	})
	t.Run("run-limits: Claude asks to run a command", func(t *testing.T) {
		s, _ := unlimited(
			t,
			one(func(c *factoryv1.ClaudeStep) { c.Commands = factoryv1.CommandRule_COMMAND_RULE_REFUSE }),
		)
		has(t, s.call("ask_to_run", map[string]any{"command": "npm install", "why": "To install"}, ""), "run it")
		if asks := s.view(s.run).GetRun().GetAsks(); len(asks) != 0 {
			t.Errorf("the developer is asked %v", asks)
		}
	})
	t.Run("run-limits: What Claude is told", func(t *testing.T) {
		s, first := unlimited(t, one(strict))
		has(t, first, "You may run any command and change any file")
		hasNot(t, first, "ask_to_run")
		hasNot(t, first, "Files you may change")
		s.limits(s.run, false)
		again := s.call("current_step", nil, "")
		has(t, again, "ask_to_run", "Files you may change: src/")
		hasNot(t, again, "any command")
	})
	t.Run("workflow-steps: Agent started in a run without limits", func(t *testing.T) {
		s, _ := unlimited(t, one(strict))
		for _, tool := range []string{"Agent", "Task"} {
			if did := s.do(tool, map[string]any{"prompt": "Review"}, ""); did.Refused != "" || did.Asks {
				t.Errorf("%s: got %+v; want it to start without asking", tool, did)
			}
			for _, input := range []map[string]any{{"isolation": "remote"}, {"mode": "bypassPermissions"}} {
				if did := s.do(tool, input, ""); did.Refused != "" || !did.Asks {
					t.Errorf("%s with %v: got %+v; want Claude Code to decide", tool, input, did)
				}
			}
		}
	})
	t.Run("a tool of another server", func(t *testing.T) {
		s, _ := unlimited(t, one(strict))
		if did := s.do("mcp__shop__buy", map[string]any{"what": "tea"}, ""); did.Refused != "" || did.Asks {
			t.Errorf("got %+v; want it to run without asking", did)
		}
	})
}

func TestWhatIsNeverLifted(t *testing.T) {
	t.Parallel()
	t.Run("run-limits: Forbidden by Claude Code", func(t *testing.T) {
		s, _ := unlimited(t, one(strict))
		s.Forbidden = []string{"echo > made"}
		s.refuses(s.bash("echo > made", ""), "forbidden by the settings")
		if s.exists("made") {
			t.Error("it ran")
		}
	})
	t.Run("run-limits: Decisions of the developer", func(t *testing.T) {
		s, _ := unlimited(
			t,
			flow(
				"start > a, a > size, size.small > ok, size.big > a, ok.approved > end, ok.changes > a",
				claude(
					"a",
					strict,
				),
				intersection("size", &factoryv1.Intersection{}),
				approval("ok", &factoryv1.Approval{}),
			),
		)
		asking := s.calls("ask", map[string]any{"question": "Which one?"}, "")
		s.asked(s.run)
		s.waits(asking)
		s.mustAnswer(&factoryv1.Answer{Text: "The first"})
		s.answered(asking)
		s.call("finish_step", finish("a"), "")
		choosing := s.calls("choose_path", map[string]any{
			"step": "size", "path": "small", "reason": "It may be", "sure": false,
		}, "")
		if s.asked(s.run).GetHesitation() == nil {
			t.Fatal("the developer is not asked which path")
		}
		s.waits(choosing)
		s.mustAnswer(&factoryv1.Answer{Choice: factoryv1.Choice_CHOICE_PATH, Path: "small"})
		if s.asked(s.run).GetApproval() == nil {
			t.Fatal("the developer is not asked to approve")
		}
		s.waits(choosing)
	})
	t.Run("run-limits: While the run waits without limits", func(t *testing.T) {
		s, _ := unlimited(t, one(strict))
		pauses := func() {
			if _, err := s.runs.PauseRun(
				t.Context(),
				connect.NewRequest(&factoryv1.PauseRunRequest{Id: s.run}),
			); err != nil {
				t.Fatal(err)
			}
		}
		pauses()
		s.refuses(s.write("a.md", ""), "paused the run")
		s.refuses(s.bash("echo > a.md", ""), "paused the run")
		s, _ = unlimited(t, one(strict))
		s.calls("ask", map[string]any{"question": "Which one?"}, "")
		s.asked(s.run)
		for _, agent := range []string{"", "helper"} {
			s.refuses(s.write("a.md", agent), "The run waits")
			s.refuses(s.bash("echo > a.md", agent), "The run waits")
		}
		if s.exists("a.md") {
			t.Error("the file was written")
		}
	})
	t.Run("run-limits: Step of another kind", func(t *testing.T) {
		s, _ := unlimited(
			t,
			flow("start > size, size.small > end, size.big > end", intersection("size", &factoryv1.Intersection{})),
		)
		if did := s.do("Agent", map[string]any{"prompt": "Look"}, ""); did.Refused != "" || !did.Asks {
			t.Errorf("got %+v; want Claude Code to decide about an agent", did)
		}
		s.refuses(s.write("a.md", ""), "No file may be changed at this step")
		s.refuses(s.bash("echo > a.md", ""), "No command may run at this step")
	})
	t.Run("run-limits: Change asked on one file", func(t *testing.T) {
		s, _ := unlimited(t, flow("start > a, a > b, b > end",
			claude("a", func(c *factoryv1.ClaudeStep) { c.Document = "plan.md" })))
		s.write("plan.md", "")
		s.call("finish_step", finish("a"), "")
		if _, err := s.runs.ReviseDocument(t.Context(), connect.NewRequest(&factoryv1.ReviseDocumentRequest{
			Id: s.run, Path: "plan.md", Text: "Shorter",
		})); err != nil {
			t.Fatal(err)
		}
		s.refuses(s.write("other.md", ""), "Only the file plan.md")
		s.refuses(s.bash("echo > other.md", ""), "No command may run")
		if did := s.write("plan.md", ""); did.Refused != "" || did.Asks {
			t.Errorf("got %+v; want the file changed", did)
		}
	})
	t.Run("before Claude has read the step", func(t *testing.T) {
		s := begin(t, t.TempDir(), t.TempDir())
		s.starts(s.imports(one(strict)), request)
		s.limits(s.run, true)
		s.refuses(s.write("a.md", ""), "Call current_step first")
	})
	t.Run("a step done by a separate agent", func(t *testing.T) {
		s, _ := unlimited(t, one(func(c *factoryv1.ClaudeStep) { c.FreshMemory = new(true) }))
		s.refuses(s.bash("echo > a.md", ""), "separate agent")
	})
}

func TestRunInsideARunWithoutLimits(t *testing.T) {
	t.Parallel()
	inside := func(t *testing.T) (s *session, parent, child string) {
		t.Helper()
		s = begin(t, t.TempDir(), t.TempDir())
		deepest := s.imports(one(strict))
		middle := s.imports(flow("start > go, go > end", another("go", &factoryv1.RunWorkflow{WorkflowId: deepest})))
		parent = s.starts(s.imports(flow("start > go, go > end",
			another("go", &factoryv1.RunWorkflow{WorkflowId: middle}))), request)
		s.limits(parent, true)
		s.call("listen", nil, "")
		child = parent
		for range 2 {
			visits := s.view(child).GetRun().GetVisits()
			child = visits[len(visits)-1].GetChild()
		}
		return s, parent, child
	}
	t.Run("run-limits: Run inside a run without limits", func(t *testing.T) {
		s, _, child := inside(t)
		s.runsNow("echo > ran")
		if !s.exists("ran") || !s.view(child).GetNoLimits() {
			t.Error("the run inside is held to its steps")
		}
	})
	t.Run("run-limits: Turned off for both", func(t *testing.T) {
		for _, last := range []bool{false, true} {
			s, parent, child := inside(t)
			id := parent
			if last {
				id = child
			}
			s.limits(id, false)
			s.refuses(s.bash("echo > ran", ""), "ask_to_run")
			if s.view(parent).GetNoLimits() || s.view(child).GetNoLimits() {
				t.Error("one of them is still without limits")
			}
		}
	})
}

func TestRunBesideARunWithoutLimits(t *testing.T) {
	t.Parallel()
	// beside starts a run that goes on by itself, done by the agent "worker".
	beside := func(t *testing.T, s *session) (parent, child string) {
		t.Helper()
		alone := &factoryv1.RunWorkflow{WorkflowId: s.imports(one(strict)), DoNotWait: true}
		parent = s.starts(s.imports(flow("start > go, go > a, a > end", another("go", alone))), request)
		s.limits(parent, true)
		s.call("current_step", key(t, s.call("listen", nil, "")), "worker")
		return parent, s.started(parent)
	}
	t.Run("run-limits: Run that started it deleted", func(t *testing.T) {
		s := begin(t, t.TempDir(), t.TempDir())
		parent, child := beside(t, s)
		s.calls("finish_step", finish("a"), "")
		s.becomes(
			parent,
			"finished",
			func(v *factoryv1.WatchRunResponse) bool { return v.GetRun().GetEndedAt() != nil },
		)
		if _, err := s.runs.DeleteRun(
			t.Context(), connect.NewRequest(&factoryv1.DeleteRunRequest{Ids: []string{parent}}),
		); err != nil {
			t.Fatal(err)
		}
		if did := s.bash("echo > ran", "worker"); did.Refused != "" || !s.view(child).GetNoLimits() {
			t.Errorf("got %+v; want the run still without limits", did)
		}
		if _, err := s.runs.RestoreRun(
			t.Context(), connect.NewRequest(&factoryv1.RestoreRunRequest{Ids: []string{parent}}),
		); err != nil {
			t.Fatal(err)
		}
		if s.view(parent).GetNoLimits() {
			t.Error("the switch of the deleted run is kept")
		}
	})
	t.Run("run-limits: Helper that may be of another run", func(t *testing.T) {
		s := begin(t, t.TempDir(), t.TempDir())
		parent, _ := beside(t, s)
		s.limits(parent, false)
		s.ends(parent)
		s.starts(s.imports(one(strict)), request)
		s.limits(s.run, true)
		s.call("listen", nil, "")
		s.refuses(s.bash("echo > helped", "helper"), "ask_to_run")
		s.runsNow("echo > mine")
		s.ends(s.run)
		if s.write("src/x", "helper").Refused == "" {
			t.Error("the helper is not held by Stop")
		}
	})
}

func TestLimitsAreBackLater(t *testing.T) {
	t.Parallel()
	t.Run("run-limits: Resumed in another session", func(t *testing.T) {
		s, _ := unlimited(t, one(strict))
		s.runsNow("echo > first")
		if err := s.Close(); err != nil {
			t.Fatal(err)
		}
		later := begin(t, s.home, s.Folder)
		if later.view(s.run).GetNoLimits() {
			t.Error("the switch is still on")
		}
		if err := later.resume(s.run); err != nil {
			t.Fatal(err)
		}
		later.call("listen", nil, "")
		later.refuses(later.bash("echo > second", ""), "ask_to_run")
	})
	t.Run("run-limits: Nothing written about it", func(t *testing.T) {
		s, _ := unlimited(t, one(strict))
		s.runsNow("echo > first")
		s.write("README.md", "")
		old := reads030(t)
		old(filepath.Join(s.home, "runs", s.run+".json"), "Run")
	})
	t.Run("what Claude changed or created, and a stopped answer", func(t *testing.T) {
		s, id := arranged(t)
		s.changed(id, s.wrote(id, "Change it all"), change{
			"description": "All of it",
			"set":         []change{{"id": "b", "approval": change{}, "position": at(500, 500)}},
			"groups":      []change{{"id": "g", "name": "G", "steps": []string{"a"}, "folded": true}},
		})
		s.changed(id, s.wrote(id, "Another one"), change{
			"create": true, "name": "New", "add": []change{{"id": "over", "end": change{}}},
			"links": []change{link("start", "out", "over")},
		})
		s.wrote(id, "Then stop")
		s.stops(id)
		old, seen := reads030(t), map[string]int{}
		err := filepath.WalkDir(filepath.Join(s.home, "workflows"), func(path string, d os.DirEntry, err error) error {
			if err != nil || d.IsDir() || !strings.HasSuffix(path, ".json") {
				return err
			}
			var parts struct {
				Messages []json.RawMessage
				Workflow struct{ Steps, Groups []json.RawMessage }
			}
			content, err := os.ReadFile(path)
			if err != nil {
				return err
			}
			if err := json.Unmarshal(content, &parts); err != nil {
				return err
			}
			for name, all := range map[string][]json.RawMessage{
				"Message": parts.Messages, "Step": parts.Workflow.Steps, "Group": parts.Workflow.Groups,
			} {
				for _, part := range all {
					file := filepath.Join(t.TempDir(), "part.json")
					if err := os.WriteFile(file, part, 0o600); err != nil {
						return err
					}
					old(file, name)
					seen[name]++
				}
			}
			return nil
		})
		if err != nil || seen["Message"] < 5 || seen["Step"] < 5 || seen["Group"] < 1 {
			t.Errorf("read %v, %v; want messages, steps and groups", seen, err)
		}
	})
}

// reads030 reads files as version 0.3.0 does, which refuses a field or a value that it does not know. testdata/0.3.0.binpb
// is made from its tag by `buf build`.
func reads030(t *testing.T) func(file, message string) {
	t.Helper()
	content, err := os.ReadFile("testdata/0.3.0.binpb")
	if err != nil {
		t.Fatal(err)
	}
	var set descriptorpb.FileDescriptorSet
	if err := proto.Unmarshal(content, &set); err != nil {
		t.Fatal(err)
	}
	files, err := protodesc.NewFiles(&set)
	if err != nil {
		t.Fatal(err)
	}
	return func(file, message string) {
		t.Helper()
		found, err := files.FindDescriptorByName(protoreflect.FullName("factory.v1." + message))
		if err != nil {
			t.Fatal(err)
		}
		content, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		if err := protojson.Unmarshal(
			content,
			dynamicpb.NewMessage(found.(protoreflect.MessageDescriptor)),
		); err != nil {
			t.Errorf("0.3.0 does not read %s: %v", content, err)
		}
	}
}
