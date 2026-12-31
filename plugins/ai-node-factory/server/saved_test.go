package main

import (
	"context"
	"net/http"
	"os"
	"path/filepath"
	"testing"
	"time"

	"connectrpc.com/connect"

	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
	"github.com/c18t-com/ai-node-factory/server/run"
)

func (s *session) figures() *factoryv1.Figures {
	s.t.Helper()
	return s.now().GetStatus().GetFigures()
}

// outcome is how the last action of a run went, as told to the page.
func (s *session) outcome(id string) factoryv1.Action_Outcome {
	s.t.Helper()
	var last *factoryv1.Action
	for _, visit := range s.view(id).GetRun().GetVisits() {
		for _, action := range visit.GetActions() {
			last = action
		}
	}
	if last == nil {
		s.t.Fatal("the run has no action")
	}
	return last.GetOutcome()
}

// npmTest is a command of Claude, as the hooks tell it.
var npmTest = map[string]any{
	"tool_name": "Bash", "tool_input": map[string]any{"command": "npm test"}, "tool_use_id": "one",
}

func TestCommandCutShort(t *testing.T) {
	t.Parallel()
	free := flow("start > a, a > end", claude("a", func(c *factoryv1.ClaudeStep) {
		c.Commands = factoryv1.CommandRule_COMMAND_RULE_RUN
	}))
	running := func(t *testing.T) *session {
		s, _ := on(t, free)
		s.hook("PreToolUse", npmTest)
		if got := s.outcome(s.run); got != factoryv1.Action_OUTCOME_UNSPECIFIED {
			t.Fatalf("got %v; want the command in progress", got)
		}
		return s
	}
	interrupted := factoryv1.Action_OUTCOME_INTERRUPTED
	t.Run("run-view: Command of Claude interrupted", func(t *testing.T) {
		for _, event := range []string{"Interrupt", "Stop"} {
			s := running(t)
			s.hook(event, nil)
			if got := s.outcome(s.run); got != interrupted {
				t.Errorf("got %v; want it interrupted", got)
			}
			saved, err := os.ReadFile(filepath.Join(s.home, "runs", s.run+".json"))
			if err != nil {
				t.Fatal(err)
			}
			hasNot(t, string(saved), "INTERRUPTED")
			if err := s.resume(s.run); err != nil {
				t.Fatal(err)
			}
			if got := s.outcome(s.run); got != interrupted {
				t.Errorf("got %v once the run goes on; want it interrupted", got)
			}
		}
	})
	t.Run("the end of an agent leaves the commands of the others", func(t *testing.T) {
		s := running(t)
		s.hook("SubagentStop", map[string]any{"agent_id": "other"})
		if got := s.outcome(s.run); got != factoryv1.Action_OUTCOME_UNSPECIFIED {
			t.Errorf("got %v; want it still in progress", got)
		}
	})
	t.Run("a pause from the page leaves Claude end its command", func(t *testing.T) {
		s := running(t)
		s.pause(s.run)
		if got := s.outcome(s.run); got != factoryv1.Action_OUTCOME_UNSPECIFIED {
			t.Errorf("got %v; want it still in progress", got)
		}
		s.hook("PostToolUse", npmTest)
		if got := s.outcome(s.run); got != factoryv1.Action_OUTCOME_DONE {
			t.Errorf("got %v; want it done", got)
		}
	})
	t.Run("the end of the session", func(t *testing.T) {
		s := running(t)
		_ = s.Close()
		next := begin(t, s.home, s.Folder)
		if got := next.outcome(s.run); got != interrupted {
			t.Errorf("got %v from another session; want it interrupted", got)
		}
		if err := next.resume(s.run); err != nil {
			t.Fatal(err)
		}
		if got := next.outcome(s.run); got != interrupted {
			t.Errorf("got %v once resumed; want it interrupted", got)
		}
	})
	t.Run("run-view: Command that outlives the run", func(t *testing.T) {
		s := running(t)
		if _, err := s.runs.EndRun(t.Context(), connect.NewRequest(&factoryv1.EndRunRequest{Id: s.run})); err != nil {
			t.Fatal(err)
		}
		if got := s.outcome(s.run); got != factoryv1.Action_OUTCOME_UNSPECIFIED {
			t.Errorf("got %v; want it still in progress", got)
		}
		s.hook("PostToolUse", npmTest)
		if got := s.outcome(s.run); got != factoryv1.Action_OUTCOME_DONE || s.figures().GetCommands() != 1 {
			t.Errorf("got %v, %v; want it done and counted", got, s.figures())
		}
		// Until then, what Claude would still do for the run is refused.
		s.hook("Stop", nil)
		if _, err := os.Stat(markerPath(s.home, s.Session)); err == nil {
			t.Error("the hooks still ask, though nothing is in progress")
		}
	})
	t.Run("run-figures: Begun before the run", func(t *testing.T) {
		s := begin(t, t.TempDir(), t.TempDir())
		s.hook("PreToolUse", npmTest)
		s.follows(free)
		s.hook("PostToolUse", npmTest)
		if f := s.figures(); f.GetCommands() != 0 {
			t.Errorf("got %d commands; want what began before the run left out", f.GetCommands())
		}
		for _, visit := range s.view(s.run).GetRun().GetVisits() {
			if len(visit.GetActions()) > 0 {
				t.Errorf("got %v in the history; want nothing", visit.GetActions())
			}
		}
	})
	t.Run("a workflow started on its own is in progress until its own end", func(t *testing.T) {
		s := begin(t, t.TempDir(), t.TempDir())
		inner := s.imports(flow("start > x, x > end"))
		s.follows(
			flow(
				"start > go, go > a, a > end",
				another("go", &factoryv1.RunWorkflow{WorkflowId: inner, DoNotWait: true}),
			),
		)
		child := ""
		for _, visit := range s.view(s.run).GetRun().GetVisits() {
			child += visit.GetChild()
		}
		for _, end := range []struct {
			run  string
			want factoryv1.Action_Outcome
		}{{s.run, factoryv1.Action_OUTCOME_UNSPECIFIED}, {child, factoryv1.Action_OUTCOME_DONE}} {
			if _, err := s.runs.EndRun(
				t.Context(),
				connect.NewRequest(&factoryv1.EndRunRequest{Id: end.run}),
			); err != nil {
				t.Fatal(err)
			}
			if got := s.outcome(s.run); got != end.want {
				t.Errorf("got %v; want %v", got, end.want)
			}
		}
	})
}

func TestWhatIsCounted(t *testing.T) {
	t.Parallel()
	free := claude("a", func(c *factoryv1.ClaudeStep) { c.Commands = factoryv1.CommandRule_COMMAND_RULE_RUN })
	t.Run("run-figures: Done from the terminal", func(t *testing.T) {
		s, _ := on(t, flow("start > a, a > end"))
		s.hook("UserPromptSubmit", map[string]any{"prompt": "Do it yourself"})
		s.write("a.txt", "")
		s.bash("true", "")
		s.bash("false", "")
		if f := s.figures(); f.GetAdded() != 1 || f.GetCommands() != 2 || f.GetFailed() != 1 {
			t.Errorf("got %v; want one line and two commands, one of them failed", f)
		}
	})
	t.Run("a command that Claude Code asks about is counted", func(t *testing.T) {
		s, _ := on(t, flow("start > a, a > end", free))
		did := s.do("Bash", map[string]any{"command": "true", "dangerouslyDisableSandbox": true}, "")
		if f := s.figures(); !did.Asks || f.GetCommands() != 1 {
			t.Errorf("got %+v, %v; want one command, confirmed in the terminal", did, f)
		}
	})
	t.Run("run-figures: Tool of an MCP server", func(t *testing.T) {
		s, _ := on(t, flow("start > a, a > end", free))
		s.do("mcp__mail__search", map[string]any{"text": "invoice"}, "")
		s.bash("true", "")
		if f := s.figures(); f.GetCommands() != 1 {
			t.Errorf("got %d commands; want the tool left out", f.GetCommands())
		}
	})
	t.Run("run-figures: Check interrupted", func(t *testing.T) {
		a, _ := inside(t)
		id := a.startNow(t, flow("start > c, c.pass > end, c.fail > end", check("c", &factoryv1.Check{
			Commands: []*factoryv1.Command{{Run: "sleep 20"}},
		})))
		for began := false; !began; time.Sleep(10 * time.Millisecond) {
			a.mu.Lock()
			began = len(run.Current(a.find(id)).GetActions()) > 0
			a.mu.Unlock()
		}
		if _, err := (runHandler{a}).EndRun(
			t.Context(), connect.NewRequest(&factoryv1.EndRunRequest{Id: id}),
		); err != nil {
			t.Fatal(err)
		}
		// Once the command is over, what is saved is final.
		a.work.Wait()
		f := figuresOf(a.ours, time.Now())
		if f.GetStopped() != 1 || f.GetCommands() != 0 || f.GetFailed() != 0 {
			t.Errorf("got %v; want a run stopped and no command", f)
		}
	})
	t.Run("the commands of a check are kept apart without their names", func(t *testing.T) {
		w := flow("start > c, c.pass > a, c.fail > a, a > end", check("c", &factoryv1.Check{
			Commands: []*factoryv1.Command{{Run: "true"}, {Run: "echo"}},
		}))
		for _, step := range w.GetSteps() {
			for _, command := range step.GetCheck().GetCommands() {
				command.Id = ""
			}
		}
		s, _ := on(t, w)
		if f := s.figures(); f.GetCommands() != 2 {
			t.Errorf("got %d commands; want both", f.GetCommands())
		}
	})
	for name, unconfined := range map[string]bool{"": false, ", confirmed in the terminal": true} {
		t.Run("a command stays with the run where it began"+name, func(t *testing.T) {
			s, _ := on(t, flow("start > a, a > end", free))
			first := s.run
			event := map[string]any{
				"tool_name": "Bash", "tool_use_id": "one",
				"tool_input": map[string]any{"command": "npm test", "dangerouslyDisableSandbox": unconfined},
			}
			s.hook("PreToolUse", event)
			s.calls("finish_step", finish("a"), "")
			s.becomes(first, "over", func(v *factoryv1.WatchRunResponse) bool { return v.GetRun().GetEndedAt() != nil })
			s.follows(flow("start > a, a > end", free))
			s.hook("PostToolUse", event)
			if got := s.outcome(first); got != factoryv1.Action_OUTCOME_DONE {
				t.Errorf("got %v in the first run; want it done", got)
			}
			for _, visit := range s.view(s.run).GetRun().GetVisits() {
				if len(visit.GetActions()) > 0 {
					t.Errorf("got %v in the next run; want nothing", visit.GetActions())
				}
			}
		})
	}
	t.Run("a command whose run is deleted goes to no other run", func(t *testing.T) {
		s, _ := on(t, flow("start > a, a > end", free))
		s.hook("PreToolUse", npmTest)
		if _, err := s.runs.DeleteRun(
			t.Context(),
			connect.NewRequest(&factoryv1.DeleteRunRequest{Ids: []string{s.run}}),
		); err != nil {
			t.Fatal(err)
		}
		s.follows(flow("start > a, a > end", free))
		s.hook("PostToolUse", npmTest)
		if f := s.figures(); f.GetCommands() != 0 {
			t.Errorf("got %d commands; want none", f.GetCommands())
		}
	})
	t.Run("a check paused and resumed counts each command once", func(t *testing.T) {
		s, _ := on(t, flow("start > a, a > c, c.pass > end, c.fail > end", check("c", &factoryv1.Check{
			Commands: []*factoryv1.Command{{Run: "echo x >> ran; test $(wc -l < ran) -gt 1 || sleep 5"}},
		})))
		s.calls("finish_step", finish("a"), "")
		var actions []*factoryv1.Action
		checking := func(v *factoryv1.WatchRunResponse) bool {
			actions = nil
			for _, visit := range v.GetRun().GetVisits() {
				actions = append(actions, visit.GetActions()...)
			}
			return len(actions) > 0
		}
		s.becomes(s.run, "checking", checking)
		for !s.exists("ran") {
			time.Sleep(10 * time.Millisecond)
		}
		s.pause(s.run)
		if got := s.outcome(s.run); got != factoryv1.Action_OUTCOME_INTERRUPTED {
			t.Errorf("got %v for the paused command; want it interrupted", got)
		}
		if err := s.resume(s.run); err != nil {
			t.Fatal(err)
		}
		s.becomes(s.run, "over", func(v *factoryv1.WatchRunResponse) bool {
			return checking(v) && v.GetRun().GetEndedAt() != nil
		})
		if len(actions) != 2 || actions[0].GetOutcome() != factoryv1.Action_OUTCOME_INTERRUPTED ||
			actions[1].GetOutcome() != factoryv1.Action_OUTCOME_DONE {
			t.Errorf("got %v; want the command interrupted, then done", actions)
		}
		if f := s.figures(); f.GetCommands() != 1 || f.GetFailed() != 0 {
			t.Errorf("got %v; want the command counted once", f)
		}
	})
	t.Run("what another session is doing is counted", func(t *testing.T) {
		s, _ := on(t, flow("start > a, a > end"))
		s.write("a.txt", "")
		if f := begin(t, s.home, s.Folder).figures(); f.GetLines() != 1 || f.GetFinished() != 0 {
			t.Errorf("got %v; want the line of the run in progress", f)
		}
	})
}

func TestWaitingOnce(t *testing.T) {
	t.Parallel()
	t.Run("server-status: Question of a run inside a run", func(t *testing.T) {
		s := begin(t, t.TempDir(), t.TempDir())
		inner := s.imports(flow("start > x, x > end"))
		s.follows(flow("start > go, go > end", another("go", &factoryv1.RunWorkflow{WorkflowId: inner})))
		s.calls("ask", map[string]any{"question": "Which one?"}, "")
		now := s.surroundings("waiting", func(now *factoryv1.WatchSessionResponse) bool { return now.GetWaiting() > 0 })
		if now.GetWaiting() != 1 {
			t.Errorf("got %d; want one run that waits", now.GetWaiting())
		}
		has(t, now.GetTitle(), "(1) ")
		// The parent waits too, but only for the run that it started.
		for _, line := range now.GetRuns() {
			if asks := line.GetParent() != ""; line.GetState() != factoryv1.RunState_RUN_STATE_WAITING ||
				line.GetWaits() != asks {
				t.Errorf("got the run %v; want both waiting, and only the one inside to wait by itself", line)
			}
		}
	})
}

// repository makes the folder of a repository and the one of a worktree, as git does.
func repository(t *testing.T) (main, worktree string) {
	t.Helper()
	root := t.TempDir()
	main, worktree = mkdir(t, filepath.Join(root, "storefront")), mkdir(t, filepath.Join(root, "fix"))
	mkdir(t, filepath.Join(main, ".git"))
	link := "gitdir: " + filepath.Join(main, ".git", "worktrees", "fix") + "\n"
	if err := os.WriteFile(filepath.Join(worktree, ".git"), []byte(link), 0o600); err != nil {
		t.Fatal(err)
	}
	return main, worktree
}

func TestWorktrees(t *testing.T) {
	t.Parallel()
	path := flow("start > a, a > end", claude("a", func(c *factoryv1.ClaudeStep) { c.Document = "plan.html" }))
	ended := func(t *testing.T, home, folder string) *session {
		s := begin(t, home, folder)
		s.follows(path)
		s.write("plan.html", "")
		// Once the run is over, this call waits for the page and would keep the session from closing.
		ctx, interrupt := context.WithCancel(t.Context())
		defer interrupt()
		go func() { _, _ = s.Call(ctx, "finish_step", finish("a"), "") }()
		s.becomes(s.run, "over", func(v *factoryv1.WatchRunResponse) bool { return v.GetRun().GetEndedAt() != nil })
		return s
	}
	plan := func(s *session, id string) int {
		res, err := s.browser.Get(s.address + "/page-of-a-run?version=1&path=plan.html&run=" + id)
		if err != nil {
			t.Fatal(err)
		}
		_ = res.Body.Close()
		return res.StatusCode
	}
	remove := func(s *session, id string) error {
		_, err := s.runs.DeleteRun(t.Context(), connect.NewRequest(&factoryv1.DeleteRunRequest{Ids: []string{id}}))
		return err
	}
	t.Run("run-figures: Figures of the worktrees", func(t *testing.T) {
		home := t.TempDir()
		main, worktree := repository(t)
		first, second := ended(t, home, main), ended(t, home, worktree)
		for _, s := range []*session{first, second} {
			if f := s.figures(); f.GetFinished() != 2 || f.GetLines() != 2 {
				t.Errorf("from %s: got %v; want both runs and their lines", s.Folder, f)
			}
		}
		// Windows keeps the folder of a program that runs.
		_ = second.Close()
		if err := os.RemoveAll(worktree); err != nil {
			t.Fatal(err)
		}
		if f := first.figures(); f.GetFinished() != 1 {
			t.Errorf("got %v; want only the run of the repository", f)
		}
	})
	t.Run("navigation: Finished in another worktree", func(t *testing.T) {
		home := t.TempDir()
		main, worktree := repository(t)
		// Git can also write a link from the worktree.
		link := []byte("gitdir: ../storefront/.git/worktrees/fix\n")
		if err := os.WriteFile(filepath.Join(worktree, ".git"), link, 0o600); err != nil {
			t.Fatal(err)
		}
		first, second := ended(t, home, main), ended(t, home, worktree)
		for here, there := range map[*session]*session{first: second, second: first} {
			if status := line(here.now(), there.run).GetStatus(); status != "Finished · "+filepath.Base(there.Folder) {
				t.Errorf("from %s: got the status %q; want it finished in the other folder", here.Folder, status)
			}
			if status := line(here.now(), here.run).GetStatus(); status != "Finished" {
				t.Errorf("got the status %q for a run of the folder; want only Finished", status)
			}
			if title := here.view(there.run).GetTitle(); title != request {
				t.Errorf("got the title %q; want %q", title, request)
			}
			if status := plan(here, there.run); status != http.StatusOK {
				t.Errorf("got %d for its web page; want it", status)
			}
			for _, action := range there.actions() {
				if shown, err := here.readsAction(there.run, action.GetId()); err != nil || shown.GetNothing() != "" {
					t.Errorf("got %v, %v for %s; want what it shows", shown, err, action.GetTarget())
				}
			}
		}
		if err := remove(first, second.run); err != nil {
			t.Errorf("the run shown cannot be deleted: %v", err)
		}
		if line(second.now(), second.run) != nil {
			t.Error("the run deleted is still shown in its own session")
		}
		if err := remove(second, second.run); err != nil {
			t.Errorf("deleted twice: %v", err)
		}
	})
	t.Run("a repository opened through a link", func(t *testing.T) {
		home := t.TempDir()
		main, worktree := repository(t)
		link := filepath.Join(t.TempDir(), "link")
		if err := os.Symlink(main, link); err != nil {
			t.Skip(err)
		}
		ended(t, home, worktree)
		if f := begin(t, home, link).figures(); f.GetFinished() != 1 {
			t.Errorf("got %v; want the run of the worktree", f)
		}
	})
	t.Run("two repositories in a folder named worktrees", func(t *testing.T) {
		home, root := t.TempDir(), filepath.Join(t.TempDir(), "worktrees")
		var folders []string
		for _, name := range []string{"shop", "billing"} {
			folder := mkdir(t, filepath.Join(root, name+"-fix"))
			link := "gitdir: " + filepath.Join(root, name, ".git", "worktrees", "fix") + "\n"
			if err := os.WriteFile(filepath.Join(folder, ".git"), []byte(link), 0o600); err != nil {
				t.Fatal(err)
			}
			folders = append(folders, folder)
		}
		other := ended(t, home, folders[1])
		here := begin(t, home, folders[0])
		if line(here.now(), other.run) != nil {
			t.Error("the run of the other repository is shown")
		}
		if _, err := here.readsAction(other.run, other.actions()[0].GetId()); err == nil {
			t.Error("what Claude did in the other repository can be read")
		}
		if err := remove(here, other.run); err == nil {
			t.Error("the run of the other repository is deleted")
		}
	})
	t.Run("the run started by one is only linked where it can be opened", func(t *testing.T) {
		home := t.TempDir()
		main, worktree := repository(t)
		there := begin(t, home, worktree)
		inner := there.imports(flow("start > x, x > end"))
		there.follows(
			flow(
				"start > go, go > a, a > end",
				another("go", &factoryv1.RunWorkflow{WorkflowId: inner, DoNotWait: true}),
			),
		)
		if _, err := there.runs.EndRun(
			t.Context(),
			connect.NewRequest(&factoryv1.EndRunRequest{Id: there.run}),
		); err != nil {
			t.Fatal(err)
		}
		child := func(s *session) (id string) {
			for _, visit := range s.view(there.run).GetRun().GetVisits() {
				id += visit.GetChild()
			}
			return id
		}
		if here := begin(t, home, main); child(there) == "" || child(here) != "" {
			t.Error("want the run linked in its own folder only")
		}
	})
	t.Run("the run that started one is only named where it can be opened", func(t *testing.T) {
		home := t.TempDir()
		main, worktree := repository(t)
		there := begin(t, home, worktree)
		inner := there.imports(flow("start > x, x > end"))
		there.follows(flow("start > go, go > b, b > end", another("go", &factoryv1.RunWorkflow{WorkflowId: inner})))
		there.call("finish_step", finish("x"), "")
		var child string
		for _, visit := range there.view(there.run).GetRun().GetVisits() {
			child += visit.GetChild()
		}
		here := begin(t, home, main)
		if there.view(child).GetParentTitle() == "" || here.view(child).GetParentTitle() != "" {
			t.Error("want the parent named in its own folder only")
		}
	})
	t.Run("navigation: Paused in another worktree", func(t *testing.T) {
		home := t.TempDir()
		main, worktree := repository(t)
		there := begin(t, home, worktree)
		there.follows(path)
		there.write("plan.html", "")
		_ = there.Close()
		here := begin(t, home, main)
		if line(here.now(), there.run) != nil {
			t.Error("the paused run is shown")
		}
		if _, err := here.look(there.run); err == nil {
			t.Error("the paused run is opened")
		}
		if err := here.resume(there.run); err == nil {
			t.Error("the paused run is resumed in another folder")
		}
		if status := plan(here, there.run); status != http.StatusNotFound {
			t.Errorf("got %d for its web page; want it hidden", status)
		}
		if err := remove(here, there.run); err == nil {
			t.Error("the paused run is deleted from another folder")
		}
	})
	t.Run("navigation: Worktree removed", func(t *testing.T) {
		home := t.TempDir()
		main, worktree := repository(t)
		here, there := begin(t, home, main), ended(t, home, worktree)
		// Windows keeps the folder of a program that runs.
		_ = there.Close()
		if err := os.RemoveAll(worktree); err != nil {
			t.Fatal(err)
		}
		if line(here.now(), there.run) != nil {
			t.Error("the run of the worktree removed is still shown")
		}
	})
}
