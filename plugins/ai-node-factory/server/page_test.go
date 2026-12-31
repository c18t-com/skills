package main

import (
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"connectrpc.com/connect"

	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
)

func TestRunEndedFromThePage(t *testing.T) {
	t.Parallel()
	path := flow("start > a, a > end")
	end := func(s *session, id string) error {
		_, err := s.runs.EndRun(t.Context(), connect.NewRequest(&factoryv1.EndRunRequest{Id: id}))
		return err
	}
	stopped := func(s *session, id string) {
		t.Helper()
		if v := s.view(id); v.GetState() != factoryv1.RunState_RUN_STATE_STOPPED {
			t.Errorf("the run is %v; want it stopped", v.GetState())
		}
	}
	t.Run("a run of this session", func(t *testing.T) {
		s, _ := on(t, path)
		if err := end(s, s.run); err != nil {
			t.Fatal(err)
		}
		stopped(s, s.run)
		if l := line(s.now(), s.run); l.GetStatus() != "Stopped" {
			t.Errorf("the list says %q", l.GetStatus())
		}
	})
	t.Run("a run left by a session that is over", func(t *testing.T) {
		s, _ := on(t, path)
		if err := s.Close(); err != nil {
			t.Fatal(err)
		}
		again := begin(t, s.home, s.Folder)
		if err := end(again, s.run); err != nil {
			t.Fatal(err)
		}
		stopped(again, s.run)
	})
	t.Run("a run that does not exist", func(t *testing.T) {
		s, _ := on(t, path)
		if err := end(s, "none"); connect.CodeOf(err) != connect.CodeNotFound {
			t.Errorf("got %v; want not found", err)
		}
	})
}

func TestDeletedRunRestored(t *testing.T) {
	t.Parallel()
	s, _ := on(t, flow("start > a, a > end"))
	if _, err := s.runs.DeleteRun(
		t.Context(),
		connect.NewRequest(&factoryv1.DeleteRunRequest{Ids: []string{s.run}}),
	); err != nil {
		t.Fatal(err)
	}
	if _, err := s.look(s.run); err == nil {
		t.Error("the page still shows the run")
	}
	if _, err := s.runs.RestoreRun(
		t.Context(),
		connect.NewRequest(&factoryv1.RestoreRunRequest{Ids: []string{s.run}}),
	); err != nil {
		t.Fatal(err)
	}
	if got := s.view(s.run).GetRun().GetRequest(); got != request {
		t.Errorf("got the request %q", got)
	}
}

func TestSeveralRunsDeleted(t *testing.T) {
	t.Parallel()
	remove := func(s *session, ids ...string) error {
		_, err := s.runs.DeleteRun(t.Context(), connect.NewRequest(&factoryv1.DeleteRunRequest{Ids: ids}))
		return err
	}
	listed := func(s *session) []string {
		var ids []string
		for _, line := range s.now().GetRuns() {
			ids = append(ids, line.GetId())
		}
		slices.Sort(ids)
		return ids
	}
	// over gives a session with runs that are finished.
	over := func(t *testing.T, count int) (*session, []string) {
		s := begin(t, t.TempDir(), t.TempDir())
		var ids []string
		for range count {
			s.follows(flow("start > a, a > end"))
			ids = append(ids, s.run)
			if _, err := s.runs.EndRun(
				t.Context(), connect.NewRequest(&factoryv1.EndRunRequest{Id: s.run}),
			); err != nil {
				t.Fatal(err)
			}
		}
		slices.Sort(ids)
		return s, ids
	}
	t.Run("navigation: Run finished meanwhile", func(t *testing.T) {
		s, ids := over(t, 3)
		// The page counted two of them.
		if err := remove(s, ids[0], ids[1]); err != nil {
			t.Fatal(err)
		}
		if got := listed(s); !slices.Equal(got, ids[2:]) {
			t.Errorf("got the runs %q; want %q", got, ids[2:])
		}
		if _, err := s.runs.RestoreRun(
			t.Context(), connect.NewRequest(&factoryv1.RestoreRunRequest{Ids: ids[:2]}),
		); err != nil {
			t.Fatal(err)
		}
		if got := listed(s); !slices.Equal(got, ids) {
			t.Errorf("got the runs %q once restored; want %q", got, ids)
		}
	})
	t.Run("a run that is not over is left alone", func(t *testing.T) {
		s, ids := over(t, 1)
		s.follows(flow("start > a, a > end"))
		going := s.run
		if err := remove(s, ids[0], going); connect.CodeOf(err) != connect.CodeFailedPrecondition {
			t.Errorf("got %v; want a refusal", err)
		}
		if got := len(listed(s)); got != 2 {
			t.Errorf("got %d runs; want both", got)
		}
		if state := s.view(going).GetState(); state != factoryv1.RunState_RUN_STATE_WORKING {
			t.Errorf("got %v; want the run to go on", state)
		}
	})
	t.Run("a run deleted elsewhere does not keep the others", func(t *testing.T) {
		s, ids := over(t, 2)
		if err := errors.Join(remove(s, ids[0]), remove(s, ids...)); err != nil {
			t.Fatal(err)
		}
		if got := listed(s); len(got) > 0 {
			t.Errorf("got the runs %q; want none", got)
		}
	})
}

// What the page keeps is there in the next session.
func TestWhatThePageKeeps(t *testing.T) {
	t.Parallel()
	s := begin(t, t.TempDir(), t.TempDir())
	id := s.imports(flow("start > a, a > end"))
	arrangement := &factoryv1.Arrangement{Theme: factoryv1.Theme_THEME_DARK, Widths: map[string]uint32{"settings": 400}}
	if _, err := s.around.SetArrangement(
		t.Context(), connect.NewRequest(&factoryv1.SetArrangementRequest{Arrangement: arrangement}),
	); err != nil {
		t.Fatal(err)
	}
	if _, err := s.around.SetDraft(t.Context(), connect.NewRequest(&factoryv1.SetDraftRequest{
		Draft: &factoryv1.Draft{Request: "Export", Workflow: id},
	})); err != nil {
		t.Fatal(err)
	}
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
	now := begin(t, s.home, s.Folder).now()
	if a := now.GetArrangement(); a.GetTheme() != arrangement.GetTheme() || a.GetWidths()["settings"] != 400 {
		t.Errorf("got the arrangement %v; want %v", a, arrangement)
	}
	if d := now.GetDraft(); d.GetRequest() != "Export" || d.GetWorkflow() != id {
		t.Errorf("got the draft %v", d)
	}
}

// Notifications are on at first, and turning them off is kept in a way that earlier versions read as off.
func TestNotificationsOnAtFirst(t *testing.T) {
	t.Parallel()
	s := begin(t, t.TempDir(), t.TempDir())
	arrangement := s.now().GetArrangement()
	if !arrangement.GetNotifications() {
		t.Error("got notifications off; want them on at first")
	}
	arrangement.Notifications = new(false)
	if _, err := s.around.SetArrangement(
		t.Context(), connect.NewRequest(&factoryv1.SetArrangementRequest{Arrangement: arrangement}),
	); err != nil {
		t.Fatal(err)
	}
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
	saved, err := os.ReadFile(filepath.Join(s.home, "settings.json"))
	if err != nil {
		t.Fatal(err)
	}
	has(t, string(saved), `"notifications":false`)
	if begin(t, s.home, s.Folder).now().GetArrangement().GetNotifications() {
		t.Error("got notifications on; want them still off")
	}
}

func TestRedo(t *testing.T) {
	t.Parallel()
	s := begin(t, t.TempDir(), t.TempDir())
	id := s.imports(flow("start > a, a > end"))
	redo := func() error {
		_, err := s.files.RedoEdit(t.Context(), connect.NewRequest(&factoryv1.RedoEditRequest{Id: id}))
		return err
	}
	// Undo lasts as long as a page shows the workflow.
	page, err := s.files.WatchWorkflow(t.Context(), connect.NewRequest(&factoryv1.WatchWorkflowRequest{Id: id}))
	if err != nil || !page.Receive() {
		t.Fatal(err, page.Err())
	}
	defer func() { _ = page.Close() }()
	s.edits(id, &factoryv1.Edit{Change: &factoryv1.Edit_Rename{Rename: &factoryv1.Rename{Name: new("Other")}}})
	if _, err := s.files.UndoEdit(t.Context(), connect.NewRequest(&factoryv1.UndoEditRequest{Id: id})); err != nil {
		t.Fatal(err)
	}
	if got := s.shows(id).GetWorkflow().GetName(); got != "Flow" {
		t.Errorf("undone, it is called %q", got)
	}
	if err := redo(); err != nil {
		t.Fatal(err)
	}
	if got := s.shows(id).GetWorkflow().GetName(); got != "Other" {
		t.Errorf("done again, it is called %q", got)
	}
}

// A page that Claude wrote can reach neither the app nor the network.
func TestPageOfARunIsConfined(t *testing.T) {
	t.Parallel()
	s, _ := on(t, flow("start > a, a > end"))
	s.write("report.html", "")
	s.call("show_file", map[string]any{"path": "report.html"}, "")
	get := func(browser *http.Client, run, file string) (status int, policy, content string) {
		t.Helper()
		res, err := browser.Get(s.address + "/page-of-a-run?" +
			url.Values{"run": {run}, "path": {file}, "version": {"1"}}.Encode())
		if err != nil {
			t.Fatal(err)
		}
		defer func() { _ = res.Body.Close() }()
		body, err := io.ReadAll(res.Body)
		if err != nil {
			t.Fatal(err)
		}
		return res.StatusCode, res.Header.Get("Content-Security-Policy"), string(body)
	}
	status, policy, content := get(s.browser, s.run, "report.html")
	if status != http.StatusOK || content != "one\n" {
		t.Errorf("got %d, %q; want the file", status, content)
	}
	has(
		t,
		policy,
		"sandbox allow-scripts;",
		"default-src 'unsafe-inline' data: blob:",
	)
	for name, asked := range map[string][2]string{
		"another file": {s.run, "secret.html"}, "a path outside": {s.run, "../report.html"}, "another run": {"none", "report.html"},
	} {
		if status, _, _ := get(s.browser, asked[0], asked[1]); status != http.StatusNotFound {
			t.Errorf("%s: got %d", name, status)
		}
	}
	if status, _, content := get(http.DefaultClient, s.run, "report.html"); status == http.StatusOK {
		t.Errorf("another program reads %q", content)
	}
}

func TestLinesOfAnEdit(t *testing.T) {
	t.Parallel()
	s, _ := on(t, flow("start > a, a > end"))
	edit := map[string]any{
		"tool_name":   "Edit",
		"tool_use_id": "e",
		"tool_input":  map[string]any{"file_path": filepath.Join(s.Folder, "a.txt")},
	}
	s.hook("PreToolUse", edit)
	edit["tool_response"] = map[string]any{
		"structuredPatch": []any{map[string]any{"lines": []string{" same", "-old", "+new", "+more"}}},
	}
	s.hook("PostToolUse", edit)
	visits := s.view(s.run).GetRun().GetVisits()
	actions := visits[len(visits)-1].GetActions()
	if len(actions) != 1 || actions[0].GetAdded() != 2 || actions[0].GetRemoved() != 1 {
		t.Errorf("got %v; want two lines added and one removed", actions)
	}
}

// The plugin declares these tools before the server has started.
func TestToolsDeclaredToThePlugin(t *testing.T) {
	t.Parallel()
	out, err := exec.Command(program, "tools").Output()
	if err != nil {
		t.Fatal(err)
	}
	has(t, string(out), "export default [", `"name": "listen"`, `"name": "ask_to_run"`)
	hasNot(t, string(out), `"session":`, `"agent":`, `"folder":`)
}

func TestSearchOfThePage(t *testing.T) {
	t.Parallel()
	s, _ := on(t, flow("start > a, a > end"))
	for text, want := range map[string][2]int{"ORDERS": {1, 0}, " flow ": {0, 1}, "nothing": {0, 0}} {
		res, err := s.around.Search(t.Context(), connect.NewRequest(&factoryv1.SearchRequest{Text: text}))
		if err != nil {
			t.Fatal(err)
		}
		if got := [2]int{len(res.Msg.GetRuns()), len(res.Msg.GetWorkflows())}; got != want {
			t.Errorf("%q finds %v runs and workflows; want %v", text, got, want)
		}
	}
}

func TestTitleOfTheTabWhileARunWaits(t *testing.T) {
	t.Parallel()
	s, _ := on(t, flow("start > a, a > end"))
	hasNot(t, s.now().GetTitle(), "(1)")
	asking := s.calls("ask", map[string]any{"question": "Which one?"}, "")
	s.asked(s.run)
	s.waits(asking)
	has(t, s.now().GetTitle(), "(1) ")
	if l := line(s.now(), s.run); l.GetStatus() != "Which one?" {
		t.Errorf("the list says %q; want the question", l.GetStatus())
	}
}

// Claude Code asks about some actions by itself: the page says that the answer is in the terminal.
func TestAskedInTheTerminal(t *testing.T) {
	t.Parallel()
	s, _ := on(t, flow("start > a, a > end"))
	s.hook("PermissionRequest", map[string]any{
		"tool_name": "Bash", "tool_use_id": "b", "tool_input": map[string]any{"command": "npm test"},
	})
	if got := s.view(s.run).GetState(); got != factoryv1.RunState_RUN_STATE_WAITING {
		t.Errorf("the run is %v; want it waiting", got)
	}
	if l := line(s.now(), s.run); l.GetStatus() != "Answer in the terminal" {
		t.Errorf("the list says %q", l.GetStatus())
	}
}

func TestMessageAboutAStep(t *testing.T) {
	t.Parallel()
	s := begin(t, t.TempDir(), t.TempDir())
	id := s.imports(flow("start > a, a > end"))
	s.says(id, "Make it stricter", "a")
	has(t, s.call("listen", nil, ""), "Make it stricter", `The step "Step a", whose id is a.`)
	if _, err := s.files.SendMessage(
		t.Context(), connect.NewRequest(&factoryv1.SendMessageRequest{Workflow: id, Text: " "}),
	); err == nil {
		t.Error("an empty message is sent")
	}
}

// The hooks of a session that was killed hold Claude back. Once resumed, it is free.
func TestSessionResumedAfterItWasKilled(t *testing.T) {
	t.Parallel()
	s, _ := on(t, flow("start > a, a > end"))
	if err := s.Signal(os.Kill); err != nil {
		t.Fatal(err)
	}
	s.hook("SessionStart", map[string]any{"source": "compact"})
	has(t, s.write("a.txt", "").Refused, "end your turn")
	s.hook("SessionStart", map[string]any{"source": "resume"})
	if why := s.write("a.txt", "").Refused; why != "" {
		t.Errorf("refused: %s", why)
	}
}

// The next session often takes the address of the one that was killed.
func TestSessionKilledWhoseAddressIsTaken(t *testing.T) {
	t.Parallel()
	s, _ := on(t, flow("start > a, a > end"))
	other, _ := on(t, flow("start > a, a > end"))
	var mine, theirs marker
	path := markerPath(s.home, s.Session)
	for at, from := range map[*marker]string{&mine: path, &theirs: markerPath(other.home, other.Session)} {
		content, err := os.ReadFile(from)
		if err != nil {
			t.Fatal(err)
		}
		if err := json.Unmarshal(content, at); err != nil {
			t.Fatal(err)
		}
	}
	if err := s.Signal(os.Kill); err != nil {
		t.Fatal(err)
	}
	if err := writeJSON(path, marker{Address: theirs.Address, Secret: mine.Secret}); err != nil {
		t.Fatal(err)
	}
	has(t, s.write("a.txt", "").Refused, "end your turn")
	s.hook("UserPromptSubmit", map[string]any{"prompt": "Write it anyway"})
	if why := s.write("a.txt", "").Refused; why != "" {
		t.Errorf("refused: %s", why)
	}
	// The other one was not touched.
	if n := len(other.actions()); n != 0 {
		t.Errorf("the other run has %d actions", n)
	}
}

func TestAddressOfThePage(t *testing.T) {
	t.Parallel()
	opens := func(first int) (net.Listener, int) {
		listener, err := listen(first)
		if err != nil {
			t.Fatal(err)
		}
		return listener, listener.Addr().(*net.TCPAddr).Port
	}
	// Ports that nothing uses, unlike those of the sessions of this machine.
	free, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	_ = free.Close()
	base := free.Addr().(*net.TCPAddr).Port
	t.Run("developer-requests: Next session", func(t *testing.T) {
		// opens a page in a new session, as the skill does.
		page := func() (*app, string) {
			address := ""
			a, err := newApp(t.TempDir(), func(to string) error { address = to; return nil })
			if err != nil {
				t.Fatal(err)
			}
			if a.firstPort != usualPort {
				t.Errorf("the ports start at %d", a.firstPort)
			}
			a.firstPort = base
			a.mu.Lock()
			err = a.serve()
			a.mu.Unlock()
			if err != nil {
				t.Fatal(err)
			}
			if err := a.open(a.site.url()); err != nil {
				t.Fatal(err)
			}
			address, _, _ = strings.Cut(address, "/?")
			return a, address
		}
		first, address := page()
		second, another := page()
		if address == another {
			t.Errorf("two sessions at once have the address %s", address)
		}
		if err := errors.Join(first.close(), second.close()); err != nil {
			t.Fatal(err)
		}
		next, again := page()
		if again != address {
			t.Errorf("the next session has the address %s; want %s", again, address)
		}
		if err := next.close(); err != nil {
			t.Fatal(err)
		}
	})
	t.Run("every port taken", func(t *testing.T) {
		for range 25 {
			listener, _ := opens(base)
			defer func() { _ = listener.Close() }()
		}
	})
}

func TestRunThatCannotStart(t *testing.T) {
	t.Parallel()
	s := begin(t, t.TempDir(), t.TempDir())
	id := s.imports(flow("start > a, a > end"))
	for want, req := range map[string]*factoryv1.StartRunRequest{
		"Write a request first":          {Workflow: id, Request: " "},
		"This workflow no longer exists": {Workflow: "none", Request: request},
	} {
		if _, err := s.runs.StartRun(t.Context(), connect.NewRequest(req)); err == nil {
			t.Errorf("the run started; want %q", want)
		} else {
			has(t, err.Error(), want)
		}
	}
}

func TestSeveralFilesOfARun(t *testing.T) {
	t.Parallel()
	s, _ := on(t, flow("start > a, a > end"))
	for _, file := range []string{"one.md", "two.md", "two.md"} {
		s.write(file, "")
		s.call("show_file", map[string]any{"path": file}, "")
	}
	documents := s.view(s.run).GetRun().GetDocuments()
	if len(documents) != 2 || len(documents[1].GetVersions()) != 1 {
		t.Errorf("got %v; want two files, each once", documents)
	}
}

func TestWhileClaudeAnswersAMessage(t *testing.T) {
	t.Parallel()
	s := begin(t, t.TempDir(), t.TempDir())
	id := s.imports(flow("start > a, a > end"))
	message := s.wrote(id, "Make it stricter")
	has(t, s.write("a.txt", "").Refused, "only this workflow may change")
	if why := s.do("Read", map[string]any{"file_path": "a.txt"}, "").Refused; why != "" {
		t.Errorf("reading is refused: %s", why)
	}
	has(t, s.answered(s.changes(message, change{"answer": " "})), "needs an answer to read")
}

func TestMessageAboutADeletedWorkflow(t *testing.T) {
	t.Parallel()
	s := begin(t, t.TempDir(), t.TempDir())
	id := s.imports(flow("start > a, a > end"))
	s.says(id, "Make it stricter", "")
	if _, err := s.files.DeleteWorkflow(
		t.Context(), connect.NewRequest(&factoryv1.DeleteWorkflowRequest{Id: id}),
	); err != nil {
		t.Fatal(err)
	}
	s.waits(s.calls("listen", nil, ""))
}
