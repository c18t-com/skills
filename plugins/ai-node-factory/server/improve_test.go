package main

import (
	"context"
	"fmt"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"

	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
)

const sentence = "Suggest improvements from the last runs of this workflow"

// improves clicks Improve from runs.
func (s *session) improves(id string) {
	s.t.Helper()
	if _, err := s.files.SendMessage(s.t.Context(), connect.NewRequest(&factoryv1.SendMessageRequest{
		Workflow: id, FromRuns: true,
	})); err != nil {
		s.t.Fatal(err)
	}
}

// improved gives what Claude receives with this click.
func (s *session) improved(id string) string {
	s.t.Helper()
	s.improves(id)
	return s.call("listen", nil, "")
}

// ran starts a workflow, gives its first step to Claude, then stops it.
func (s *session) ran(id string) string {
	s.t.Helper()
	run := s.starts(id, request)
	s.call("listen", nil, "")
	s.ends(run)
	return run
}

// counts is what the module of the plugin says after a request: the tokens, and the cost of the session so far.
func (s *session) counts(input, output, read, write int, total float64, agent string) {
	s.t.Helper()
	if _, err := s.CallAsIs(s.t.Context(), "count_usage", map[string]any{
		"input_tokens": input, "output_tokens": output, "cache_read_input_tokens": read,
		"cache_creation_input_tokens": write, "cost": total,
	}, agent); err != nil {
		s.t.Fatal(err)
	}
}

// part gives the figures of one step.
func part(t *testing.T, text, step string) string {
	t.Helper()
	_, after, found := strings.Cut(text, "### Step "+step+" ")
	if !found {
		t.Fatalf("got %q; want the figures of step %s", text, step)
	}
	after, _, _ = strings.Cut(after, "\n##")
	return after
}

func TestImproveFromRuns(t *testing.T) {
	t.Parallel()
	path := flow("start > a, a > b, b > end")
	fresh := func(t *testing.T) (*session, string) {
		s := begin(t, t.TempDir(), t.TempDir())
		return s, s.imports(path)
	}

	t.Run("workflow-assistant: No ended run", func(t *testing.T) {
		s, id := fresh(t)
		if s.shows(id).GetHasRuns() {
			t.Error("offered without any run")
		}
		s.follows(path)
		if s.shows(s.flow).GetHasRuns() {
			t.Error("offered with a run in progress only")
		}
	})
	t.Run("workflow-assistant: Run ends while editing", func(t *testing.T) {
		for name, leave := range map[string]func(*session){
			"stopped": func(s *session) { s.ends(s.run) },
			"finished": func(s *session) {
				s.call("finish_step", finish("a"), "")
				s.calls("finish_step", finish("b"), "")
			},
		} {
			s, _ := on(t, path)
			ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
			t.Cleanup(cancel)
			stream, err := s.files.WatchWorkflow(
				ctx,
				connect.NewRequest(&factoryv1.WatchWorkflowRequest{Id: s.flow}),
			)
			if err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() { _ = stream.Close() })
			if !stream.Receive() || stream.Msg().GetHasRuns() {
				t.Fatalf("%s: got %v; want nothing offered yet", name, stream.Msg())
			}
			leave(s)
			for stream.Receive() && !stream.Msg().GetHasRuns() {
			}
			if stream.Err() != nil || !stream.Msg().GetHasRuns() {
				t.Errorf("%s: never offered: %v", name, stream.Err())
			}
		}
	})
	t.Run("workflow-assistant: Run started by another run", func(t *testing.T) {
		s := begin(t, t.TempDir(), t.TempDir())
		child := s.imports(flow("start > x, x > end"))
		parent := s.imports(
			flow("start > go, go > a, a > end", another("go", &factoryv1.RunWorkflow{WorkflowId: child})),
		)
		run := s.starts(parent, request)
		s.call("listen", nil, "")
		s.ends(s.started(run))
		if !s.shows(child).GetHasRuns() || s.shows(parent).GetHasRuns() {
			t.Error("want it offered for the workflow of the run that ended only")
		}
	})
	t.Run("the button sends the sentence about the whole workflow", func(t *testing.T) {
		s, id := fresh(t)
		if _, err := s.files.SendMessage(t.Context(), connect.NewRequest(&factoryv1.SendMessageRequest{
			Workflow: id, FromRuns: true, Text: "something typed", Step: "a",
		})); err != nil {
			t.Fatal(err)
		}
		said := s.shows(id).GetConversation().GetMessages()
		if len(said) != 1 || said[0].GetText() != sentence || said[0].GetStep() != "" {
			t.Errorf("got %v; want the sentence, about no step", said)
		}
		has(t, s.call("listen", nil, ""), sentence, "No run of this workflow that had begun has ended.")
	})

	t.Run("workflow-assistant: Last ten", func(t *testing.T) {
		s, id := fresh(t)
		s.ran(s.imports(flow("start > other, other > end")))
		// The oldest is the only one finished: it must be the one left out.
		s.starts(id, "run 0")
		s.call("finish_step", finish("a"), "")
		s.calls("finish_step", finish("b"), "")
		s.becomes(s.run, "finished", func(v *factoryv1.WatchRunResponse) bool {
			return v.GetState() == factoryv1.RunState_RUN_STATE_FINISHED
		})
		for i := range 10 {
			s.starts(id, fmt.Sprintf("run %d", i+1))
			s.call("listen", nil, "")
			s.ends(s.run)
		}
		// Another session is in the middle of a run of this workflow.
		begin(t, s.home, t.TempDir()).starts(id, request)
		given := s.improved(id)
		has(t, given, "Ended runs read: 10,")
		hasNot(t, given, "Step other", ": finished", "run 0\n", request)
		var listed []string
		for _, found := range regexp.MustCompile(`: stopped, asked: run (\d+)`).FindAllStringSubmatch(given, -1) {
			listed = append(listed, found[1])
		}
		if got := strings.Join(listed, " "); got != "10 9 8 7 6 5 4 3 2 1" {
			t.Errorf("got runs %q; want the 10 latest, latest first: %s", got, given)
		}
	})
	t.Run("workflow-assistant: Several projects", func(t *testing.T) {
		home := t.TempDir()
		in := func(name string) *session {
			folder := filepath.Join(t.TempDir(), name)
			mkdir(t, folder)
			return begin(t, home, folder)
		}
		shop, blog := in("shop"), in("blog")
		id := shop.imports(path)
		shop.ran(id)
		blog.ran(id)
		has(t, shop.improved(id), "Ended runs read: 2, folders: 2.", "- shop: stopped", "- blog: stopped")
	})
	t.Run("workflow-assistant: Run deleted", func(t *testing.T) {
		s, id := fresh(t)
		gone := s.ran(id)
		s.ran(id)
		if _, err := s.runs.DeleteRun(t.Context(), connect.NewRequest(&factoryv1.DeleteRunRequest{
			Ids: []string{gone},
		})); err != nil {
			t.Fatal(err)
		}
		has(t, s.improved(id), "Ended runs read: 1,")
	})
	t.Run("workflow-assistant: Sent again", func(t *testing.T) {
		s, id := fresh(t)
		s.ran(id)
		s.improved(id)
		s.hook("Interrupt", nil)
		if _, err := s.files.SendAgain(
			t.Context(),
			connect.NewRequest(&factoryv1.SendAgainRequest{Workflow: id}),
		); err != nil {
			t.Fatal(err)
		}
		has(t, s.call("listen", nil, ""), "Ended runs read: 1,", "### Step a ")
	})
	t.Run("workflow-assistant: During another run", func(t *testing.T) {
		s, id := fresh(t)
		s.ran(id)
		s.follows(flow("start > a, a > b, b > end"))
		s.improves(id)
		told := s.call("finish_step", finish("a"), "")
		has(t, s.call("current_step", key(t, told), "apart"), "Ended runs read: 1,", "at most 3")
	})
	t.Run("workflow-assistant: Second message of the session", func(t *testing.T) {
		s, id := fresh(t)
		s.ran(id)
		s.changed(id, messageOf(t, s.improved(id)), change{"answer": "Nothing useful."})
		has(t, s.improved(id), "Ended runs read: 1,", "at most 3")
	})

	t.Run("workflow-assistant: Warnings given", func(t *testing.T) {
		s, id := fresh(t)
		s.ran(id)
		has(t, s.improved(id), "include the waits for the developer", "estimates at public prices")
	})
	t.Run("workflow-assistant: How to answer", func(t *testing.T) {
		s, id := fresh(t)
		s.ran(id)
		has(
			t,
			s.improved(id),
			"at most 3",
			"numbered",
			"its figure",
			"nothing useful",
			"English without any",
			"replies",
		)
	})

	proposing := func(t *testing.T) (*session, string, string) {
		s, id := fresh(t)
		s.ran(id)
		return s, id, messageOf(t, s.improved(id))
	}
	t.Run("workflow-assistant: Change sent with the proposals", func(t *testing.T) {
		for name, sent := range map[string]change{
			"a name":         {"name": "Better"},
			"a removal":      {"remove": []string{"b"}},
			"settings":       {"settings": change{"model": "MODEL_HAIKU"}},
			"a description":  {"description": "Better"},
			"a tidy":         {"tidy": true},
			"a new workflow": {"create": true, "name": "Better"},
		} {
			s, id, message := proposing(t)
			before := s.shows(id).GetWorkflow()
			has(t, s.answered(s.changes(message, sent)), "Nothing was changed", "Propose")
			v := s.shows(id)
			if !proto.Equal(before, v.GetWorkflow()) || len(v.GetConversation().GetMessages()) != 1 {
				t.Errorf("%s: something was applied", name)
			}
			s.changed(id, message, change{"answer": "1. Do less.", "add": []change{}})
		}
	})
	t.Run("workflow-assistant: Proposal accepted", func(t *testing.T) {
		s, id, message := proposing(t)
		// The page stays open, which keeps what can be undone.
		page, err := s.files.WatchWorkflow(t.Context(), connect.NewRequest(&factoryv1.WatchWorkflowRequest{Id: id}))
		if err != nil || !page.Receive() {
			t.Fatal(err, page.Err())
		}
		defer func() { _ = page.Close() }()
		s.changed(id, message, change{"answer": "1. Rename it."})
		v := s.changed(id, s.wrote(id, "do 1"), change{"name": "Renamed"})
		if v.GetWorkflow().GetName() != "Renamed" || !v.GetConversation().GetCanUndo() {
			t.Errorf("got %q, %v; want the change applied and undoable", v.GetWorkflow().GetName(), v.GetConversation())
		}
	})
	t.Run("workflow-assistant: Replies to proposals", func(t *testing.T) {
		s, id, message := proposing(t)
		v := s.changed(id, message, change{"replies": []string{"Fais la 1", " ", "Fais les deux"}})
		if got := v.GetConversation().GetSuggestions(); !slices.Equal(got, []string{"Fais la 1", "Fais les deux"}) {
			t.Errorf("got %q; want the replies", got)
		}
	})
	t.Run("workflow-assistant: Conversation gone on", func(t *testing.T) {
		s, id, message := proposing(t)
		usual := s.shows(id).GetConversation().GetSuggestions()
		s.changed(id, message, change{"replies": []string{"Fais la 1"}})
		s.says(id, "Why?", "")
		if got := s.shows(id).GetConversation().GetSuggestions(); !slices.Equal(got, usual) {
			t.Errorf("got %q; want %q", got, usual)
		}
		// An answer to another message brings no reply.
		v := s.changed(id, messageOf(t, s.call("listen", nil, "")), change{"replies": []string{"Yes"}})
		if got := v.GetConversation().GetSuggestions(); !slices.Equal(got, usual) {
			t.Errorf("got %q; want %q", got, usual)
		}
	})
}
