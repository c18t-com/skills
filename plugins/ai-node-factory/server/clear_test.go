package main

import (
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"testing/synctest"
	"time"

	"connectrpc.com/connect"

	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
	"github.com/c18t-com/ai-node-factory/server/workflow"
)

func (s *session) clears(id string) uint32 {
	s.t.Helper()
	res, err := s.files.ClearConversation(
		s.t.Context(), connect.NewRequest(&factoryv1.ClearConversationRequest{Workflow: id}),
	)
	if err != nil {
		s.t.Fatal(err)
	}
	return res.Msg.GetCleared()
}

func (s *session) restores(id string) {
	s.t.Helper()
	if _, err := s.files.RestoreConversation(
		s.t.Context(), connect.NewRequest(&factoryv1.RestoreConversationRequest{Workflow: id}),
	); err != nil {
		s.t.Fatal(err)
	}
}

// said gives the texts of the conversation that the page shows.
func (s *session) said(id string) []string {
	s.t.Helper()
	var all []string
	for _, m := range s.shows(id).GetConversation().GetMessages() {
		all = append(all, m.GetText())
	}
	return all
}

func TestClearedConversation(t *testing.T) {
	t.Parallel()
	// talked is a workflow about which a message got its answer.
	talked := func(t *testing.T, home string) (*session, string) {
		s := begin(t, home, t.TempDir())
		id := s.imports(flow("start > a, a > end"))
		s.changed(id, s.wrote(id, wish), change{"answer": "I kept it."})
		return s, id
	}
	t.Run("workflow-assistant: Stays cleared", func(t *testing.T) {
		home := t.TempDir()
		s, id := talked(t, home)
		if got := s.clears(id); got != 2 {
			t.Errorf("got %d messages cleared; want 2", got)
		}
		later := begin(t, home, t.TempDir())
		later.says(id, "make it shorter", "")
		hasNot(t, later.call("listen", nil, ""), wish, "I kept it.")
		if got := later.said(id); !slices.Equal(got, []string{"make it shorter"}) {
			t.Errorf("got %q; want only the new message", got)
		}
	})
	t.Run("workflow-assistant: One workflow only", func(t *testing.T) {
		s, id := talked(t, t.TempDir())
		other := s.imports(flow("start > x, x > end"))
		s.changed(other, s.wrote(other, "Keep me"), nil)
		s.clears(id)
		if got := s.said(other); len(got) != 2 {
			t.Errorf("got %q; want the other conversation whole", got)
		}
	})
	t.Run("workflow-assistant: Clear refused while waiting", func(t *testing.T) {
		s, id := talked(t, t.TempDir())
		s.says(id, "And shorter", "")
		_, err := s.files.ClearConversation(
			t.Context(), connect.NewRequest(&factoryv1.ClearConversationRequest{Workflow: id}),
		)
		if refused, ok := errors.AsType[*connect.Error](err); !ok || refused.Code() != connect.CodeInvalidArgument ||
			refused.Message() != string(errAnswering) {
			t.Errorf("got %v; want %q", err, errAnswering)
		}
		if got := s.said(id); len(got) != 3 {
			t.Errorf("got %q; want the conversation unchanged", got)
		}
	})
	t.Run("workflow-assistant: Written before Undo", func(t *testing.T) {
		s, id := talked(t, t.TempDir())
		s.clears(id)
		// A second clear of nothing keeps what the first one removed.
		if got := s.clears(id); got != 0 {
			t.Errorf("got %d messages cleared; want none", got)
		}
		s.says(id, "make it shorter", "")
		if got := s.said(id); !slices.Equal(got, []string{"make it shorter"}) {
			t.Errorf("got %q; want only the new message", got)
		}
		s.restores(id)
		s.restores(id)
		if got := s.said(id); !slices.Equal(got, []string{wish, "I kept it.", "make it shorter"}) {
			t.Errorf("got %q; want the old messages before the new one, once", got)
		}
	})
	t.Run("workflow-assistant: Erased after a day", func(t *testing.T) {
		home := t.TempDir()
		s, id := talked(t, home)
		deleted := s.imports(flow("start > x, x > end"))
		s.changed(deleted, s.wrote(deleted, "Gone"), nil)
		s.clears(id)
		s.clears(deleted)
		// A conversation is there again, for the erasing to remove it too.
		s.changed(deleted, s.wrote(deleted, "Gone again"), nil)
		// Deleted and cleared now: the next start has to keep them.
		recent := s.imports(flow("start > y, y > end"))
		s.changed(recent, s.wrote(recent, "Recent"), nil)
		kept := s.imports(flow("start > z, z > end"))
		s.changed(kept, s.wrote(kept, "Kept"), nil)
		s.clears(kept)
		for _, gone := range []string{deleted, recent} {
			if _, err := s.files.DeleteWorkflow(
				t.Context(), connect.NewRequest(&factoryv1.DeleteWorkflowRequest{Id: gone}),
			); err != nil {
				t.Fatal(err)
			}
		}
		old := time.Now().Add(-25 * time.Hour)
		backups := filepath.Join(home, "workflows", ".conversations")
		for _, name := range []string{
			filepath.Join(backups, id+".cleared.json"),
			filepath.Join(home, "workflows", ".deleted", deleted+".json"),
		} {
			if err := os.Chtimes(name, old, old); err != nil {
				t.Fatal(err)
			}
		}
		later := begin(t, home, t.TempDir())
		later.restores(id)
		if got := later.said(id); len(got) != 0 {
			t.Errorf("got %q; want the conversation still empty", got)
		}
		for _, name := range []string{deleted + ".cleared.json", deleted + ".json"} {
			if _, err := os.Stat(filepath.Join(backups, name)); !errors.Is(err, fs.ErrNotExist) {
				t.Errorf("got %v; want %s of an erased workflow gone", err, name)
			}
		}
		later.restores(kept)
		if got := later.said(kept); len(got) != 2 {
			t.Errorf("got %q; want the recent backup brought back", got)
		}
		if _, err := later.files.RestoreWorkflow(
			t.Context(), connect.NewRequest(&factoryv1.RestoreWorkflowRequest{Id: recent}),
		); err != nil {
			t.Fatal(err)
		}
		if got := later.said(recent); len(got) != 2 {
			t.Errorf("got %q; want the recently deleted workflow whole", got)
		}
	})
	t.Run("a backup that stayed is not brought back twice", func(t *testing.T) {
		home := t.TempDir()
		s, id := talked(t, home)
		s.clears(id)
		backup := filepath.Join(home, "workflows", ".conversations", id+".cleared.json")
		content, err := os.ReadFile(backup)
		if err != nil {
			t.Fatal(err)
		}
		s.restores(id)
		// As when erasing the backup failed.
		if err := os.WriteFile(backup, content, 0o600); err != nil {
			t.Fatal(err)
		}
		s.restores(id)
		if got := s.said(id); !slices.Equal(got, []string{wish, "I kept it."}) {
			t.Errorf("got %q; want each message once", got)
		}
		if _, err := os.Stat(backup); !errors.Is(err, fs.ErrNotExist) {
			t.Errorf("got %v; want the backup gone", err)
		}
	})
	t.Run("the page is told when the conversation can be cleared", func(t *testing.T) {
		s, id := talked(t, t.TempDir())
		can := func(want bool, when string) {
			t.Helper()
			if got := s.shows(id).GetConversation().GetCanClear(); got != want {
				t.Errorf("got %t %s; want %t", got, when, want)
			}
		}
		can(true, "once answered")
		s.says(id, "And shorter", "")
		s.call("listen", nil, "")
		can(false, "while Claude works")
		s.stops(id)
		can(true, "after a stop")
		s.follows(flow("start > r, r > end"))
		s.says(id, "During the run", "")
		if got := s.shows(id).GetConversation().GetWaiting(); got != factoryv1.Waiting_WAITING_AFTER_STEP {
			t.Fatalf("got %v; want a message that waits for the step", got)
		}
		can(false, "until the step ends")
	})
	t.Run("a message that nothing hears keeps the conversation", func(t *testing.T) {
		synctest.Test(t, func(t *testing.T) {
			a, _ := inside(t)
			content, err := workflow.Encode(flow("start > a, a > end"))
			if err != nil {
				t.Fatal(err)
			}
			id, err := a.library.Import(content)
			if err != nil {
				t.Fatal(err)
			}
			view, _, err := a.library.Get(id)
			if err != nil {
				t.Fatal(err)
			}
			if err := a.sendMessage(id, wish, ""); err != nil {
				t.Fatal(err)
			}
			time.Sleep(time.Minute)
			a.mu.Lock()
			defer a.mu.Unlock()
			c, err := a.conversation(view)
			if err != nil {
				t.Fatal(err)
			}
			if c.GetWaiting() != factoryv1.Waiting_WAITING_NOT_LISTENING || c.GetCanClear() {
				t.Errorf("got %v, %t; want not listening, and no clear", c.GetWaiting(), c.GetCanClear())
			}
		})
	})
}

func TestAfterAClear(t *testing.T) {
	t.Parallel()
	const disregard = "disregard any other you received before about this workflow"
	// answers gives the call that answers a message, which then receives the next one.
	answers := func(s *session, id, given, answer string) calling {
		s.t.Helper()
		c := s.changes(messageOf(s.t, given), change{"answer": answer})
		s.settled(id)
		return c
	}
	// talked is a workflow about which a message got its answer.
	talked := func(t *testing.T, home string) (*session, string, calling) {
		s := begin(t, home, t.TempDir())
		id := s.imports(flow("start > a, a > end"))
		s.says(id, wish, "")
		return s, id, answers(s, id, s.call("listen", nil, ""), "I kept it.")
	}
	// sends gives what Claude receives with a message, in the call that waits for one.
	sends := func(s *session, c calling, id, text string) string {
		s.t.Helper()
		s.says(id, text, "")
		return s.answered(c)
	}
	t.Run("workflow-assistant: First message after a clear", func(t *testing.T) {
		s, id, c := talked(t, t.TempDir())
		s.clears(id)
		given := sends(s, c, id, "make it shorter")
		has(t, given, disregard, "## How steps are written, and rules", "has the same settings")
		hasNot(t, given, wish, "I kept it.", "Said before", "are left out")
	})
	t.Run("workflow-assistant: Told once", func(t *testing.T) {
		s, id, c := talked(t, t.TempDir())
		s.clears(id)
		first := sends(s, c, id, "make it shorter")
		has(t, first, disregard)
		given := sends(s, answers(s, id, first, "Done."), id, "And longer")
		has(t, given, "are left out")
		hasNot(t, given, disregard, "make it shorter")
	})
	t.Run("workflow-assistant: Cleared after an unanswered message", func(t *testing.T) {
		s := begin(t, t.TempDir(), t.TempDir())
		id := s.imports(flow("start > a, a > end"))
		s.wrote(id, wish)
		s.stops(id)
		s.clears(id)
		s.says(id, "make it shorter", "")
		given := s.call("listen", nil, "")
		has(t, given, disregard, "## How steps are written\n")
		hasNot(t, given, wish)
	})
	t.Run("workflow-assistant: Brought back before writing", func(t *testing.T) {
		s, id, c := talked(t, t.TempDir())
		s.clears(id)
		s.restores(id)
		given := sends(s, c, id, "make it shorter")
		has(t, given, "are left out")
		hasNot(t, given, disregard, wish)
	})
	t.Run("workflow-assistant: Brought back after writing", func(t *testing.T) {
		s, id, c := talked(t, t.TempDir())
		s.clears(id)
		c = answers(s, id, sends(s, c, id, "make it shorter"), "Shorter now.")
		s.restores(id)
		has(t, sends(s, c, id, "And longer"), disregard, wish, "I kept it.", "make it shorter", "Shorter now.")
	})
	t.Run("workflow-assistant: Cleared by another session", func(t *testing.T) {
		home := t.TempDir()
		s, id, c := talked(t, home)
		other := begin(t, home, t.TempDir())
		other.clears(id)
		other.says(id, "make it shorter", "")
		answers(other, id, other.call("listen", nil, ""), "Shorter now.")
		given := sends(s, c, id, "And longer")
		has(t, given, disregard, "make it shorter", "Shorter now.")
		hasNot(t, given, wish)
	})
	t.Run("messages stopped after a clear are all given again", func(t *testing.T) {
		s, id, c := talked(t, t.TempDir())
		s.clears(id)
		sends(s, c, id, "make it shorter")
		s.stops(id)
		s.says(id, "And longer", "")
		given := s.call("listen", nil, "")
		has(t, given, "Developer: make it shorter", disregard)
		hasNot(t, given, "are left out")
	})
	t.Run("workflow-assistant: Cleared, then memory lost", func(t *testing.T) {
		s, id, c := talked(t, t.TempDir())
		s.clears(id)
		s.hook("SessionStart", change{"source": "compact"})
		given := sends(s, c, id, "make it shorter")
		has(t, given, disregard)
		hasNot(t, given, wish, "are left out")
	})
	t.Run("a new session starts over after a clear", func(t *testing.T) {
		s, id, _ := talked(t, t.TempDir())
		s.clears(id)
		s.Session = "another"
		s.call("open_page", nil, "")
		s.says(id, "make it shorter", "")
		given := s.call("listen", nil, "")
		has(t, given, disregard)
		hasNot(t, given, wish, "are left out")
	})
	t.Run("workflow-assistant: Cleared before a separate agent answers", func(t *testing.T) {
		s, id, _ := talked(t, t.TempDir())
		s.clears(id)
		s.follows(flow("start > r, r > e, e > end"))
		s.says(id, "make it shorter", "")
		told := s.call("finish_step", finish("r"), "")
		apart := s.call("current_step", key(t, told), "helper")
		hasNot(t, apart, disregard, wish)
		s.call("change_workflow", change{"message": messageOf(t, apart), "answer": "Shorter now."}, "helper")
		s.ends(s.run)
		s.says(id, "And longer", "")
		given := s.call("listen", nil, "")
		has(t, given, disregard, "make it shorter", "Shorter now.")
		hasNot(t, given, wish)
	})
	t.Run("workflow-assistant: Brought back while Claude works", func(t *testing.T) {
		s, id, c := talked(t, t.TempDir())
		s.clears(id)
		asked := sends(s, c, id, "make it shorter")
		s.restores(id)
		if got := s.said(id); !slices.Equal(got, []string{wish, "I kept it.", "make it shorter"}) {
			t.Errorf("got %q; want the old messages before the one that waits", got)
		}
		given := sends(s, answers(s, id, asked, "Shorter now."), id, "And longer")
		has(t, given, disregard, wish, "I kept it.", "make it shorter", "Shorter now.")
	})
}
