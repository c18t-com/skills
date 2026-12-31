package main

import (
	"testing"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"

	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
	"github.com/c18t-com/ai-node-factory/server/workflow"
)

func TestOnlyWhatChanged(t *testing.T) {
	t.Parallel()
	const guide = "Each step has an id"
	// answered gives a session that has answered a first message about a workflow with the steps a and b.
	answered := func(t *testing.T) (*session, string) {
		s := begin(t, t.TempDir(), t.TempDir())
		id := s.imports(flow("start > a, a > b, b > end"))
		s.changed(id, s.wrote(id, wish), nil)
		return s, id
	}
	next := func(s *session, id string) string {
		s.t.Helper()
		s.says(id, "And now?", "")
		return s.call("listen", nil, "")
	}
	everything := func(t *testing.T, told string) {
		t.Helper()
		has(t, told, "And now?", wish, "Do a.", "Do b.", guide, "Change only what the message asks for")
	}
	t.Run("workflow-assistant: Second message", func(t *testing.T) {
		s, id := answered(t)
		told := next(s, id)
		has(t, told, "And now?", `"id": "a"`, `"Step a"`, `"position"`, `"from": "a"`, "- a: ", "the same settings")
		hasNot(t, told, "Do a.", "Do b.", wish, guide)
	})
	t.Run("an answer that Claude wrote is not given back", func(t *testing.T) {
		s, id := answered(t)
		s.changed(id, messageOf(t, next(s, id)), change{"answer": "Said by Claude."})
		told := next(s, id)
		hasNot(t, told, "Said by Claude.", "Said before")
	})
	t.Run("workflow-assistant: Step changed since", func(t *testing.T) {
		s, id := answered(t)
		mine := proto.CloneOf(workflow.Step(s.shows(id).GetWorkflow(), "a"))
		mine.GetClaude().Instructions = "Do a twice."
		s.edits(id, &factoryv1.Edit{Change: &factoryv1.Edit_SetStep{SetStep: mine}})
		told := next(s, id)
		has(t, told, "Do a twice.")
		hasNot(t, told, "Do b.")
	})
	t.Run("workflow-assistant: Step moved since", func(t *testing.T) {
		s, id := answered(t)
		s.edits(id, &factoryv1.Edit{Change: &factoryv1.Edit_Move{Move: &factoryv1.Move{
			Places: map[string]*factoryv1.Point{"a": {X: 1234, Y: 40}},
		}}})
		told := next(s, id)
		has(t, told, "1234")
		hasNot(t, told, "Do a.")
	})
	t.Run("workflow-assistant: First message about another workflow", func(t *testing.T) {
		s, _ := answered(t)
		other := s.imports(flow("start > c, c > end"))
		told := next(s, other)
		has(t, told, "Do c.")
		hasNot(t, told, guide)
	})
	t.Run("workflow-assistant: Conversation compacted", func(t *testing.T) {
		s, id := answered(t)
		s.hook("SessionStart", change{"source": "compact"})
		everything(t, next(s, id))
	})
	t.Run("workflow-assistant: Compacted while answering", func(t *testing.T) {
		s := begin(t, t.TempDir(), t.TempDir())
		id := s.imports(flow("start > a, a > b, b > end"))
		message := s.wrote(id, wish)
		s.hook("SessionStart", change{"source": "compact"})
		s.changed(id, message, nil)
		everything(t, next(s, id))
	})
	t.Run("workflow-assistant: Session cleared", func(t *testing.T) {
		s, id := answered(t)
		s.Session = "after-clear"
		s.call("open_page", nil, "")
		everything(t, next(s, id))
	})
	t.Run("workflow-assistant: Message not answered", func(t *testing.T) {
		s := begin(t, t.TempDir(), t.TempDir())
		id := s.imports(flow("start > a, a > b, b > end"))
		s.wrote(id, wish)
		s.hook("Interrupt", nil)
		if _, err := s.files.SendAgain(
			t.Context(), connect.NewRequest(&factoryv1.SendAgainRequest{Workflow: id}),
		); err != nil {
			t.Fatal(err)
		}
		has(t, s.call("listen", nil, ""), wish, "Do a.", guide)
	})
	t.Run("workflow-assistant: Answered by a separate agent", func(t *testing.T) {
		s, id := answered(t)
		s.follows(flow("start > x, x > y, y > end"))
		s.says(id, "And now?", "")
		told := s.call("current_step", key(t, s.call("finish_step", finish("x"), "")), "helper")
		everything(t, told)
		s.call("change_workflow", change{"message": messageOf(t, told), "answer": "Said by the agent."}, "helper")
		s.ends(s.run)
		// The session never had this message nor its answer, but still has the rest.
		s.says(id, "And after?", "")
		told = s.call("listen", nil, "")
		has(t, told, "And after?", "And now?", "Said by the agent.")
		hasNot(t, told, wish, "Do a.", guide)
	})
}
