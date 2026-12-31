package editor_test

import (
	"strings"
	"testing"

	"google.golang.org/protobuf/proto"

	"github.com/c18t-com/ai-node-factory/server/editor"
	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
	"github.com/c18t-com/ai-node-factory/server/workflow"
)

type written = map[string]any

func fork(paths ...written) written {
	return written{"id": "fork", "intersection": written{"paths": paths, "fallback": "none"}}
}

func TestRefusedAnswers(t *testing.T) {
	t.Parallel()
	step := written{"id": "new", "claude": written{}}
	for name, c := range map[string]struct {
		answer editor.Answer
		want   string
	}{
		"a step without an id":  {editor.Answer{Add: []written{{"claude": written{}}}}, "Every step needs an id"},
		"a step without a kind": {editor.Answer{Add: []written{{"id": "new"}}}, "it has no kind"},
		"an id already taken":   {editor.Answer{Add: []written{{"id": "a", "claude": written{}}}}, "this id is taken"},
		"an id given twice":     {editor.Answer{Add: []written{step, step}}, "this id is taken"},
		"an unknown number for a setting": {
			editor.Answer{Set: []written{{"id": "a", "claude": written{"model": 99}}}}, "an unknown value",
		},
		"paths with the same id": {
			editor.Answer{Add: []written{fork(written{"id": "x"}, written{"id": "x"})}}, "each path needs its own id",
		},
		"a fallback that is not a path": {
			editor.Answer{Add: []written{fork(written{"id": "x"}, written{"id": "y"})}}, "its fallback none is not one",
		},
		"a change to no step": {editor.Answer{Set: []written{{"id": "z", "name": "Z"}}}, "No step has the id z"},
		"no step to remove":   {editor.Answer{Remove: []string{"z"}}, "No step has the id z"},
		"another kind for the start": {
			editor.Answer{Set: []written{{"id": "start", "end": written{}}}}, "one starting point only",
		},
		"a link of a step that is removed": {
			editor.Answer{Remove: []string{"b"}, Links: []*factoryv1.Link{{From: "a", Output: "out", To: "b"}}},
			"one of these steps is removed",
		},
		"a link to itself": {
			editor.Answer{Links: []*factoryv1.Link{{From: "a", Output: "out", To: "a"}}}, "Link from a to a",
		},
		"instructions for the whole workflow": {
			editor.Answer{Settings: written{"instructions": "Be quick"}}, "they belong to a step",
		},
	} {
		t.Run(name, func(t *testing.T) {
			_, err := c.answer.Apply(sample(), sample())
			if err == nil || !strings.Contains(err.Error(), c.want) {
				t.Errorf("got %v; want %q", err, c.want)
			}
		})
	}
}

func TestAnswerLeavesWhatTheDeveloperChanged(t *testing.T) {
	t.Parallel()
	seen, w := sample(), sample()
	workflow.Step(w, "b").Name = "Mine"
	if _, err := editor.Apply(w, &factoryv1.Edit{Change: &factoryv1.Edit_Link{
		Link: &factoryv1.Link{From: "a", Output: "out", To: "c"},
	}}); err != nil {
		t.Fatal(err)
	}
	before := proto.CloneOf(w)
	changes, err := editor.Answer{
		Remove: []string{"b"}, Links: []*factoryv1.Link{{From: "a", Output: "out"}},
	}.Apply(w, seen)
	if err != nil {
		t.Fatal(err)
	}
	if !proto.Equal(before, w) {
		t.Errorf("got %v; want the step and the link of the developer left alone", w)
	}
	for _, c := range changes {
		if c.GetChanged() != factoryv1.Changed_CHANGED_UNSPECIFIED {
			t.Errorf("the page is told that %s was changed", c.GetStep())
		}
	}
}

func TestAnswerThatChangesNothing(t *testing.T) {
	t.Parallel()
	changes, err := editor.Answer{Set: []written{{"id": "a", "name": workflow.Step(sample(), "a").GetName()}}}.
		Apply(sample(), sample())
	if err != nil || len(changes) > 0 {
		t.Errorf("got %v, %v; want nothing to tell", changes, err)
	}
}

func TestNewStepsDoNotOverlap(t *testing.T) {
	t.Parallel()
	w := sample()
	if _, err := (editor.Answer{Add: []written{
		{"id": "x", "claude": written{}}, {"id": "y", "claude": written{}},
	}}).Apply(w, sample()); err != nil {
		t.Fatal(err)
	}
	if x, y := workflow.Step(w, "x"), workflow.Step(w, "y"); proto.Equal(x.GetPosition(), y.GetPosition()) {
		t.Errorf("both steps are at %v", x.GetPosition())
	}
}
