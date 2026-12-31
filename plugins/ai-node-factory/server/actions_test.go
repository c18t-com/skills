package main

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"

	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
)

func (s *session) readsAction(run, action string) (*factoryv1.ReadActionResponse, error) {
	res, err := s.runs.ReadAction(
		s.t.Context(), connect.NewRequest(&factoryv1.ReadActionRequest{Id: run, Action: action}),
	)
	if err != nil {
		return nil, err
	}
	return res.Msg, nil
}

func (s *session) actions() []*factoryv1.Action {
	s.t.Helper()
	var all []*factoryv1.Action
	for _, v := range s.view(s.run).GetRun().GetVisits() {
		all = append(all, v.GetActions()...)
	}
	return all
}

// showsAction gives what the page shows of an action, from 0.
func (s *session) showsAction(i int) *factoryv1.ReadActionResponse {
	s.t.Helper()
	shown, err := s.readsAction(s.run, s.actions()[i].GetId())
	if err != nil {
		s.t.Fatal(err)
	}
	return shown
}

func anyCommand(w *factoryv1.Workflow) *factoryv1.Workflow {
	for _, s := range w.GetSteps() {
		if c := s.GetClaude(); c != nil {
			c.Commands = factoryv1.CommandRule_COMMAND_RULE_RUN
		}
	}
	return w
}

func (s *session) reads(file string) {
	s.t.Helper()
	s.do("Read", map[string]any{"file_path": file}, "")
}

func TestFilesOfActions(t *testing.T) {
	t.Parallel()
	path := flow("start > a, a > end")
	t.Run("run-view: Read outside the project", func(t *testing.T) {
		s, _ := on(t, path)
		secret := filepath.Join(t.TempDir(), "secret.md")
		if err := os.WriteFile(secret, []byte("secret"), 0o600); err != nil {
			t.Fatal(err)
		}
		s.reads(secret)
		s.reads("../secret.md")
		// Windows does not let everyone make links.
		link := filepath.Join(s.Folder, "link.md")
		linked := os.Symlink(secret, link) == nil
		if linked {
			s.reads(link)
			// A file of the project when Claude read it, a link since.
			s.write("later.md", "")
			s.reads(filepath.Join(s.Folder, "later.md"))
			if err := os.Remove(filepath.Join(s.Folder, "later.md")); err != nil {
				t.Fatal(err)
			}
			if err := os.Symlink(secret, filepath.Join(s.Folder, "later.md")); err != nil {
				t.Fatal(err)
			}
		}
		for i, action := range s.actions() {
			if action.GetKind() != factoryv1.Action_KIND_READ {
				continue
			}
			if action.GetTarget() != "later.md" && action.GetOpens() {
				t.Errorf("%s can be opened", action.GetTarget())
			}
			if shown, err := s.readsAction(s.run, action.GetId()); err == nil {
				t.Errorf("action %d on %s gives %v", i, action.GetTarget(), shown)
			}
		}
	})
	t.Run("an action or a run that does not exist", func(t *testing.T) {
		s, _ := on(t, path)
		s.write("mine.md", "")
		mine, id := s.run, s.actions()[0].GetId()
		for _, of := range [][2]string{{mine, "none"}, {mine, ""}, {mine, "mine.md"}, {"none", id}, {"../" + mine, id}} {
			if shown, err := s.readsAction(of[0], of[1]); err == nil {
				t.Errorf("the action %q of the run %q gives %v", of[1], of[0], shown)
			}
		}
		// Another run does not lead to it, nor does a session in another folder.
		other := s.starts(s.imports(path), "Other")
		if shown, err := s.readsAction(other, id); connect.CodeOf(err) != connect.CodeNotFound {
			t.Errorf("another run gives %v, %v", shown, err)
		}
		elsewhere := begin(t, s.home, t.TempDir())
		if shown, err := elsewhere.readsAction(mine, id); connect.CodeOf(err) != connect.CodeNotFound {
			t.Errorf("another folder gives %v, %v", shown, err)
		}
	})
	t.Run("run-view: File that cannot be shown", func(t *testing.T) {
		s, _ := on(t, path)
		for name, content := range map[string]string{"zero": "a\x00b", "latin": "caf\xe9"} {
			if err := os.WriteFile(filepath.Join(s.Folder, name), []byte(content), 0o600); err != nil {
				t.Fatal(err)
			}
		}
		s.write("large", "")
		if err := os.Truncate(filepath.Join(s.Folder, "large"), 1<<20+1); err != nil {
			t.Fatal(err)
		}
		for i, file := range []struct{ name, why string }{
			{"zero", "not text"}, {"latin", "not text"}, {"large", "larger than 1 MB"},
			{"none", "no longer in the project"}, {".", "not a file"},
		} {
			s.reads(filepath.Join(s.Folder, file.name))
			// The first action wrote the large file.
			has(t, s.showsAction(i+1).GetNothing(), file.why)
		}
	})
	t.Run("a folder of the file that became a file", func(t *testing.T) {
		s, _ := on(t, path)
		s.write("src/a.ts", "")
		s.reads(filepath.Join(s.Folder, "src", "a.ts"))
		if err := errors.Join(
			os.RemoveAll(filepath.Join(s.Folder, "src")),
			os.WriteFile(filepath.Join(s.Folder, "src"), nil, 0o600),
		); err != nil {
			t.Fatal(err)
		}
		// Windows says that the file is not there.
		shown, err := s.readsAction(s.run, s.actions()[1].GetId())
		if err != nil {
			has(t, err.Error(), "This file cannot be read")
		} else {
			has(t, shown.GetNothing(), "no longer in the project")
		}
	})
	t.Run("run-view: Image read", func(t *testing.T) {
		s, _ := on(t, path)
		image := append([]byte("\x89PNG\r\n\x1a\n\x00"), make([]byte, 2<<20)...)
		if err := os.WriteFile(filepath.Join(s.Folder, "screen.png"), image, 0o600); err != nil {
			t.Fatal(err)
		}
		s.reads(filepath.Join(s.Folder, "screen.png"))
		if got := s.showsAction(0).
			GetImage(); got != "data:image/png;base64,"+base64.StdEncoding.EncodeToString(
			image,
		) {
			t.Errorf("got %.40q", got)
		}
		if err := os.Truncate(filepath.Join(s.Folder, "screen.png"), 10<<20+1); err != nil {
			t.Fatal(err)
		}
		has(t, s.showsAction(0).GetNothing(), "larger than")
	})
}

func TestChanges(t *testing.T) {
	t.Parallel()
	path := flow("start > a, a > end")
	writes := func(s *session, content string) {
		s.do("Write", map[string]any{"file_path": filepath.Join(s.Folder, "cart.ts"), "content": content}, "")
	}
	t.Run("run-view: New file", func(t *testing.T) {
		s, _ := on(t, path)
		writes(s, "one\ntwo\n")
		want := "--- a/cart.ts\n+++ b/cart.ts\n@@ -0,0 +1,2 @@\n+one\n+two\n"
		if got := s.showsAction(0).GetChanges(); got != want {
			t.Errorf("got %q; want %q", got, want)
		}
	})
	t.Run("a name on two lines adds nothing to the diff", func(t *testing.T) {
		got := changesOf(hookInput{
			ToolInput:    map[string]any{"content": "one\n"},
			ToolResponse: []byte(`{"type":"create","structuredPatch":[]}`),
		}, "a\n@@ -0,0 +1,1 @@\r\n+forged")
		if lines := strings.Split(strings.TrimSpace(got), "\n"); len(lines) != 4 || strings.Contains(got, "\r") {
			t.Errorf("got %q", got)
		}
	})
	t.Run("run-view: Changes too large", func(t *testing.T) {
		s, _ := on(t, path)
		writes(s, strings.Repeat("one\n", 1<<18))
		has(t, s.showsAction(0).GetNothing(), "larger than 1 MB")
	})
	t.Run("an edit outside of the project is not kept", func(t *testing.T) {
		s, _ := on(t, path)
		s.do("Write", map[string]any{"file_path": filepath.Join(t.TempDir(), "a.ts"), "content": "one\n"}, "")
		if shown, err := s.readsAction(s.run, s.actions()[0].GetId()); err == nil {
			t.Errorf("got %v", shown)
		}
		if kept, err := filepath.Glob(filepath.Join(s.home, "runs", s.run, "action-*")); err != nil || len(kept) > 0 {
			t.Errorf("%v is kept, %v", kept, err)
		}
	})
	t.Run("run-view: File not written yet", func(t *testing.T) {
		s, _ := on(t, path)
		s.hook("PreToolUse", map[string]any{
			"tool_name": "Write", "tool_use_id": "1",
			"tool_input": map[string]any{"file_path": filepath.Join(s.Folder, "new.ts"), "content": "one\n"},
		})
		has(t, s.showsAction(0).GetNothing(), "has not been written")
	})
	t.Run("the versions before can read the run", func(t *testing.T) {
		s, _ := on(t, path)
		writes(s, "one\n")
		content, err := os.ReadFile(filepath.Join(s.home, "runs", s.run+".json"))
		if err != nil {
			t.Fatal(err)
		}
		var saved struct {
			Visits []struct{ Actions []map[string]any }
		}
		if err := json.Unmarshal(content, &saved); err != nil {
			t.Fatal(err)
		}
		known := []string{"id", "kind", "target", "at", "outcome", "added", "removed"}
		n := 0
		for _, v := range saved.Visits {
			for _, action := range v.Actions {
				n++
				for name := range action {
					if !slices.Contains(known, name) {
						t.Errorf("the version 0.2.1 does not know %q, and would refuse the run", name)
					}
				}
			}
		}
		if n != 1 {
			t.Errorf("%d actions are saved; want 1", n)
		}
	})
	t.Run("run-view: Edited twice", func(t *testing.T) {
		s, _ := on(t, path)
		for _, content := range []string{"one\n", "two\n", "three\n"} {
			writes(s, content)
		}
		for i, want := range []string{"", "@@ -1,1 +1,1 @@\n-one\n+two\n", "@@ -1,1 +1,1 @@\n-two\n+three\n"} {
			if got := s.showsAction(i).GetChanges(); !strings.HasSuffix(got, want) {
				t.Errorf("edit %d gives %q; want %q", i, got, want)
			}
		}
	})
	t.Run("run-view: Changes not kept", func(t *testing.T) {
		s, _ := on(t, path)
		writes(s, "one\n")
		edit := map[string]any{
			"tool_name": "Edit", "tool_use_id": "1",
			"tool_input": map[string]any{"file_path": filepath.Join(s.Folder, "cart.ts")},
		}
		s.hook("PreToolUse", edit)
		if got := s.showsAction(1).GetFile(); got != "one\n" {
			t.Errorf("in progress, it gives %q", got)
		}
		// An edit that failed, and one whose changes Claude Code does not say, as in the runs made before.
		s.hook("PostToolUseFailure", edit)
		if got := s.showsAction(1).GetFile(); got != "one\n" {
			t.Errorf("failed, it gives %q", got)
		}
		edit["tool_use_id"] = "2"
		s.hook("PreToolUse", edit)
		s.hook("PostToolUse", edit)
		if got := s.showsAction(2).GetFile(); got != "one\n" {
			t.Errorf("without its changes, it gives %q", got)
		}
	})
}

func TestTextsForTheDeveloper(t *testing.T) {
	t.Parallel()
	t.Run("run-view: Claude writes in Markdown", func(t *testing.T) {
		var out strings.Builder
		if err := declareTools(&out); err != nil {
			t.Fatal(err)
		}
		_, declared, _ := strings.Cut(out.String(), "export default ")
		var tools []struct{ Name, Description string }
		if err := json.Unmarshal([]byte(declared), &tools); err != nil {
			t.Fatal(err)
		}
		writes := []string{"finish_step", "ask", "say", "change_workflow"}
		for _, tool := range tools {
			if slices.Contains(
				writes,
				tool.Name,
			) != strings.Contains(
				tool.Description,
				"Write for the developer in Markdown",
			) {
				t.Errorf("%s says %q", tool.Name, tool.Description)
			}
		}
	})
	t.Run("developer-requests: Question of several lines", func(t *testing.T) {
		s, _ := on(t, flow("start > a, a > end"))
		s.calls("ask", map[string]any{"question": "\nWhich format?\n\n- **CSV**\n- **PDF**"}, "")
		has(t, s.asked(s.run).GetQuestion().GetText(), "**PDF**")
		if got := s.view(s.run).GetAsked(); got != "Which format?" {
			t.Errorf("the map shows %q", got)
		}
	})
}

// shownOf gives what the page shows of a tool that answered that.
func shownOf(t *testing.T, tool string, response any) string {
	t.Helper()
	s, _ := on(t, anyCommand(flow("start > a, a > end")))
	event := map[string]any{
		"tool_name":   tool,
		"tool_use_id": "1",
		"tool_input":  map[string]any{"command": "npm test"},
	}
	s.hook("PreToolUse", event)
	event["tool_response"] = response
	s.hook("PostToolUse", event)
	return s.showsAction(0).GetOutput()
}

// It is not parallel: it changes the environment.
func TestLongOutputs(t *testing.T) {
	t.Run("run-view: Output longer than what Claude receives", func(t *testing.T) {
		home := t.TempDir()
		t.Setenv("CLAUDE_CONFIG_DIR", home)
		results := filepath.Join(home, "projects", "shop", "s1", "tool-results")
		if err := os.MkdirAll(results, 0o700); err != nil {
			t.Fatal(err)
		}
		whole := filepath.Join(results, "whole.txt")
		lines := "the start\n" + strings.Repeat("a test passed\n", 10_000)
		if err := os.WriteFile(whole, []byte(lines+"412 passed\n"), 0o600); err != nil {
			t.Fatal(err)
		}
		response := map[string]any{"stdout": lines[:30_000], "stderr": "", "persistedOutputPath": whole}
		got := shownOf(t, "Bash", response)
		if !strings.HasPrefix(got, "[…]\n") || !strings.HasSuffix(got, "\n412 passed\n") || len(got) > 21<<10 {
			t.Errorf("got %d bytes, up to %q", len(got), got[max(0, len(got)-40):])
		}
		// Another tool may answer anything, the name of a file of the developer included.
		if got := shownOf(t, "mcp__other__find", response); strings.Contains(got, "412 passed") {
			t.Errorf("another tool made the server read a file: %.80q", got)
		}
		// Nothing else is read: outside of the folder of Claude Code, by a link or not, or beside its outputs.
		secret := filepath.Join(t.TempDir(), "tool-results", "secret.txt")
		beside := filepath.Join(filepath.Dir(results), "secret.txt")
		link := filepath.Join(results, "link.txt")
		if err := errors.Join(
			os.Mkdir(filepath.Dir(secret), 0o700),
			os.WriteFile(secret, []byte("secret"), 0o600),
			os.WriteFile(beside, []byte("secret"), 0o600),
			os.Symlink(secret, link),
		); err != nil {
			t.Fatal(err)
		}
		up, err := filepath.Rel(results, secret)
		if err != nil {
			t.Fatal(err)
		}
		for _, refused := range []string{
			whole + ".gone", results, secret, beside, link, "whole.txt",
			results + string(filepath.Separator) + up,
		} {
			response["persistedOutputPath"] = refused
			got := shownOf(t, "Bash", response)
			has(t, got, "The end is missing")
			if strings.Contains(got, "secret") {
				t.Errorf("%s was read", refused)
			}
		}
	})
}

func TestOutputs(t *testing.T) {
	t.Parallel()
	path := anyCommand(flow("start > a, a > end"))
	t.Run("run-view: Long output", func(t *testing.T) {
		s, _ := on(t, path)
		// Cut in the middle of an é.
		s.bash("printf 'é%.0s' $(seq 20000); echo; echo the end.", "")
		got := s.showsAction(0).GetOutput()
		if !strings.HasPrefix(got, "[…]\n\uFFFDé") || !strings.HasSuffix(got, "the end.") || len(got) > 21<<10 {
			t.Errorf("got %d bytes, from %.20q", len(got), got)
		}
	})
	t.Run("run-view: Long output of a command that failed", func(t *testing.T) {
		s, _ := on(t, path)
		event := map[string]any{
			"tool_name":   "Bash",
			"tool_use_id": "1",
			"tool_input":  map[string]any{"command": "npm test"},
		}
		s.hook("PreToolUse", event)
		event["error"] = "Exit code 1\none\n\n... [20012 characters truncated] ...\n\ntwo"
		s.hook("PostToolUseFailure", event)
		has(t, s.showsAction(0).GetOutput(), "two", "end may be missing")
	})
	t.Run("run-view: Command in the background", func(t *testing.T) {
		got := shownOf(t, "Bash", map[string]any{"stdout": "", "stderr": "", "backgroundTaskId": "b1"})
		if got != "It went on in the background: what it wrote there is not kept." {
			t.Errorf("got %q", got)
		}
	})
	t.Run("the answers of a tool that is not a command", func(t *testing.T) {
		for want, response := range map[string]any{
			"plain":       "plain",
			"one\ntwo":    []any{map[string]any{"type": "text", "text": "one"}, map[string]any{"text": "two"}},
			`{"found":1}`: map[string]any{"found": 1},
		} {
			if got := shownOf(t, "mcp__other__find", response); got != want {
				t.Errorf("got %q; want %q", got, want)
			}
		}
	})
	t.Run("a command whose session was killed", func(t *testing.T) {
		s, _ := on(t, path)
		s.hook("PreToolUse", map[string]any{
			"tool_name": "Bash", "tool_use_id": "1", "tool_input": map[string]any{"command": "sleep 9"},
		})
		id := s.actions()[0].GetId()
		if err := s.Signal(os.Kill); err != nil {
			t.Fatal(err)
		}
		next := begin(t, s.home, s.Folder)
		wait := time.Now().Add(5 * time.Second)
		for {
			shown, err := next.readsAction(s.run, id)
			if err != nil {
				t.Fatal(err)
			}
			if strings.Contains(shown.GetNothing(), "not kept") {
				return
			}
			if time.Now().After(wait) {
				t.Fatalf("got %q", shown.GetNothing())
			}
			time.Sleep(20 * time.Millisecond)
		}
	})
	t.Run("the output of a command that failed and of another tool", func(t *testing.T) {
		s, _ := on(t, path)
		s.bash("echo bad >&2; exit 3", "")
		if got := s.showsAction(0).GetOutput(); got != "Exit code 3\nbad\n" {
			t.Errorf("got %q", got)
		}
		other := map[string]any{"tool_name": "mcp__other__find", "tool_use_id": "1", "tool_input": map[string]any{}}
		s.hook("PreToolUse", other)
		other["tool_response"] = []any{map[string]any{"type": "text", "text": "found"}}
		s.hook("PostToolUse", other)
		has(t, s.showsAction(1).GetOutput(), "found")
	})
	t.Run("run-view: No output", func(t *testing.T) {
		s, _ := on(t, path)
		s.bash("true", "")
		has(t, s.showsAction(0).GetNothing(), "wrote nothing")
		s.hook("PreToolUse", map[string]any{
			"tool_name": "Bash", "tool_use_id": "1", "tool_input": map[string]any{"command": "sleep 9"},
		})
		has(t, s.showsAction(1).GetNothing(), "still running")
		// Never told to be over, as in a run whose session was killed.
		s.calls("finish_step", finish("a"), "")
		s.becomes(s.run, "finished", func(v *factoryv1.WatchRunResponse) bool { return v.GetRun().GetEndedAt() != nil })
		has(t, s.showsAction(1).GetNothing(), "not kept")
	})
	t.Run("run-view: Command of a check", func(t *testing.T) {
		s, _ := on(t, flow("start > a, a > c, c.pass > b, c.fail > a, b > end", check("c", &factoryv1.Check{
			Commands: []*factoryv1.Command{{Id: "t", Run: "echo checked"}},
		})))
		s.call("finish_step", finish("a"), "")
		s.isAt("b")
		has(t, s.showsAction(0).GetOutput(), "checked")
	})
	t.Run("a check paused, then resumed", func(t *testing.T) {
		s, _ := on(t, flow("start > a, a > c, c.pass > b, c.fail > a, b > end", check("c", &factoryv1.Check{
			Commands: []*factoryv1.Command{{Id: "t", Run: "test -e go && echo checked || sleep 30"}},
		})))
		s.calls("finish_step", finish("a"), "")
		s.becomes(s.run, "checking", func(v *factoryv1.WatchRunResponse) bool { return len(s.actions()) == 1 })
		if _, err := s.runs.PauseRun(
			t.Context(),
			connect.NewRequest(&factoryv1.PauseRunRequest{Id: s.run}),
		); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(s.Folder, "go"), nil, 0o600); err != nil {
			t.Fatal(err)
		}
		if _, err := s.runs.ResumeRun(
			t.Context(),
			connect.NewRequest(&factoryv1.ResumeRunRequest{Id: s.run}),
		); err != nil {
			t.Fatal(err)
		}
		s.becomes(s.run, "on b", func(v *factoryv1.WatchRunResponse) bool {
			visits := v.GetRun().GetVisits()
			return visits[len(visits)-1].GetStep() == "b"
		})
		all := s.actions()
		if len(all) != 2 || all[0].GetId() == all[1].GetId() {
			t.Fatalf("got %v; want two commands, each with its own name", all)
		}
		has(t, s.showsAction(1).GetOutput(), "checked")
		if all[1].GetOutcome() != factoryv1.Action_OUTCOME_DONE {
			t.Errorf("the second one is %s", all[1].GetOutcome())
		}
	})
	t.Run("the attempts that a check uses", func(t *testing.T) {
		s, _ := on(t, flow("start > a, a > c, c.pass > end, c.fail > a", check("c", &factoryv1.Check{
			Commands: []*factoryv1.Command{{Id: "t", Run: "true"}},
		})))
		for _, step := range s.view(s.run).GetRun().GetWorkflow().GetSteps() {
			if c := step.GetCheck(); c != nil && c.GetAttempts() != 3 {
				t.Errorf("the page receives %d attempts; want 3", c.GetAttempts())
			}
		}
	})
}

// Claude Code says what changed: whatever it says, only the lines of the changes follow the names of the file.
func FuzzChanges(f *testing.F) {
	f.Add("cart.ts", "one\n", `{"type":"create","structuredPatch":[]}`)
	f.Add(
		"cart.ts",
		"",
		`{"structuredPatch":[{"oldStart":1,"oldLines":1,"newStart":1,"newLines":1,"lines":["-a","+b"]}]}`,
	)
	f.Add("a\n+++ b", "", `{"structuredPatch":[{"lines":["@@ -1 +1 @@","","a\nb","\\ No newline"]}]}`)
	f.Fuzz(func(t *testing.T, file, content, response string) {
		h := hookInput{
			Tool: "Write", ToolInput: map[string]any{"content": content}, ToolResponse: json.RawMessage(response),
		}
		_ = outputOf(hookInput{Tool: "mcp__other__find", ToolResponse: h.ToolResponse})
		got := changesOf(h, file)
		if got == "" {
			return
		}
		lines := strings.Split(strings.TrimSuffix(got, "\n"), "\n")
		if len(lines) < 3 || !strings.HasPrefix(lines[0], "--- a/") || !strings.HasPrefix(lines[1], "+++ b/") {
			t.Fatalf("got %q", got)
		}
		parts := 0
		for _, line := range lines[2:] {
			if strings.HasPrefix(line, "@@ -") {
				parts++
			} else if line == "" || !strings.ContainsRune(`+- \`, rune(line[0])) {
				t.Errorf("%q is not a line of a diff", line)
			}
		}
		if want := max(1, len(patchOf(h).Hunks)); parts != want {
			t.Errorf("got %d parts; want %d: %q", parts, want, got)
		}
	})
}
