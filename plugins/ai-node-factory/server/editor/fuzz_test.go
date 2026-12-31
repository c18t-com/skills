package editor_test

import (
	"errors"
	"os"
	"slices"
	"testing"

	"google.golang.org/protobuf/proto"

	"github.com/c18t-com/ai-node-factory/server/canvas"
	"github.com/c18t-com/ai-node-factory/server/editor"
	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
	"github.com/c18t-com/ai-node-factory/server/library"
	"github.com/c18t-com/ai-node-factory/server/workflow"
)

// picks turns the bytes of the fuzzer into choices.
type picks []byte

func (p *picks) next() int {
	if len(*p) == 0 {
		return 0
	}
	first := (*p)[0]
	*p = (*p)[1:]
	return int(first)
}

func pick[T any](p *picks, from []T) T { return from[p.next()%len(from)] }

func (p *picks) point() *factoryv1.Point {
	places := []float64{0, 8, 200, -400, 1e6, -1e6, 1e300}
	return pick(p, []*factoryv1.Point{nil, {X: pick(p, places), Y: pick(p, places)}})
}

// edit gives a change that the page can send, about steps and groups that exist or no longer do.
func (p *picks) edit(w *factoryv1.Workflow) *factoryv1.Edit {
	ids, outputs := []string{"", "gone"}, []string{"", "out", "pass", "fail"}
	for _, s := range w.GetSteps() {
		ids = append(ids, s.GetId())
		for _, o := range workflow.Outputs(s) {
			outputs = append(outputs, o.ID)
		}
	}
	for _, g := range w.GetGroups() {
		ids = append(ids, g.GetId())
	}
	a, b := pick(p, ids), pick(p, ids)
	switch p.next() % 11 {
	case 0:
		return &factoryv1.Edit{Change: &factoryv1.Edit_Rename{Rename: &factoryv1.Rename{Name: &a}}}
	case 1:
		s := &factoryv1.Step{Id: b, Position: p.point()}
		s.Kind = pick(p, append(proto.CloneOf(w).GetSteps(), &factoryv1.Step{
			Kind: &factoryv1.Step_Check{Check: &factoryv1.Check{}},
		}, &factoryv1.Step{
			Kind: &factoryv1.Step_Intersection{Intersection: &factoryv1.Intersection{}},
		})).GetKind()
		from := &factoryv1.AddStep_Output{Step: a, Output: pick(p, outputs)}
		return &factoryv1.Edit{Change: &factoryv1.Edit_AddStep{AddStep: pick(p, []*factoryv1.AddStep{
			{Step: s},
			{Step: s, Link: &factoryv1.AddStep_On{On: from}},
			{Step: s, Link: &factoryv1.AddStep_After{After: from}},
		})}}
	case 2:
		s := proto.CloneOf(pick(p, w.GetSteps()))
		if i := s.GetIntersection(); i != nil {
			i.Paths = i.GetPaths()[p.next()%len(i.GetPaths()):]
		}
		return &factoryv1.Edit{Change: &factoryv1.Edit_SetStep{SetStep: s}}
	case 3:
		return &factoryv1.Edit{Change: &factoryv1.Edit_Link{
			Link: &factoryv1.Link{From: a, Output: pick(p, outputs), To: b},
		}}
	case 4:
		return &factoryv1.Edit{Change: &factoryv1.Edit_Remove{Remove: &factoryv1.Steps{Ids: []string{a, b}}}}
	case 5:
		return &factoryv1.Edit{Change: &factoryv1.Edit_Duplicate{Duplicate: &factoryv1.Steps{Ids: []string{a, b}}}}
	case 6:
		return &factoryv1.Edit{Change: &factoryv1.Edit_Move{Move: &factoryv1.Move{
			Places: map[string]*factoryv1.Point{a: p.point(), b: p.point()},
		}}}
	case 7:
		return &factoryv1.Edit{Change: &factoryv1.Edit_Tidy{Tidy: &factoryv1.Tidy{}}}
	case 8:
		return &factoryv1.Edit{Change: &factoryv1.Edit_AddGroup{
			// A selection never has the same step twice.
			AddGroup: &factoryv1.AddGroup{Steps: slices.Compact([]string{a, b}), At: p.point()},
		}}
	case 9:
		return &factoryv1.Edit{Change: &factoryv1.Edit_SetGroup{
			SetGroup: &factoryv1.SetGroup{Id: a, Folded: new(p.next()%2 == 0)},
		}}
	default:
		return &factoryv1.Edit{Change: &factoryv1.Edit_Ungroup{Ungroup: a}}
	}
}

// starts gives the workflows to change, and lists the first changes to try.
func starts(f *testing.F) []*factoryv1.Workflow {
	f.Helper()
	complete, err := os.ReadFile("../workflow/testdata/complete.json")
	if err != nil {
		f.Fatal(err)
	}
	unplaced := `{"name": "", "steps": [{"id": "start", "start": {}}, {"id": "a", "claude": {}}, {"id": "b", "check": {}}],
		"links": [{"from": "start", "output": "out", "to": "a"}]}`
	all := []*factoryv1.Workflow{sample()}
	for _, file := range [][]byte{complete, []byte(unplaced)} {
		w, err := workflow.Parse(file)
		if err != nil {
			f.Fatal(err)
		}
		all = append(all, w)
	}
	for start := range byte(len(all)) {
		for kind := range byte(11) {
			f.Add([]byte{start, 3, 4, kind, 1, 1, 1, 1, 1, 1, 5, 3, kind, 1, 2, 2, 1, 3, 3, 6, 4, kind, 0, 0, 0})
		}
	}
	return all
}

// FuzzEdits makes any changes to a workflow, one after the other: none breaks it.
func FuzzEdits(f *testing.F) {
	all := starts(f)
	f.Fuzz(func(t *testing.T, choices []byte) {
		p := picks(choices)
		w := proto.CloneOf(pick(&p, all))
		for range 50 {
			if len(p) == 0 {
				return
			}
			e, next := p.edit(w), proto.CloneOf(w)
			if _, err := editor.Apply(next, e); err != nil {
				continue
			}
			err := workflow.Validate(next)
			if errors.Is(err, workflow.ErrStep) {
				// Pushed off the canvas: the change is refused.
				continue
			}
			if err != nil {
				t.Fatalf("%v breaks the workflow: %v", e, err)
			}
			canvas.Draw(next, nil, nil, "")
			w = next
		}
	})
}

// FuzzUndo undoes any changes, which gives back the first workflow, then makes them again. Each one is saved on the
// disk: a few are enough.
func FuzzUndo(f *testing.F) {
	all := starts(f)
	l, err := library.Open(f.TempDir())
	if err != nil {
		f.Fatal(err)
	}
	f.Cleanup(func() { _ = l.Close() })
	f.Fuzz(func(t *testing.T, choices []byte) {
		p := picks(choices)
		file, err := workflow.Encode(pick(&p, all))
		if err != nil {
			t.Fatal(err)
		}
		id, err := l.Import(file)
		if err != nil {
			t.Fatal(err)
		}
		o := opened{l, t, id}
		before := o.now().Workflow
		for range 4 {
			e := p.edit(o.now().Workflow)
			// Refused or not, what can be undone is what was changed.
			_, _ = l.EditInGesture(id, "", func(w *factoryv1.Workflow) error {
				_, err := editor.Apply(w, e)
				return err
			})
		}
		after := o.now().Workflow
		for o.now().CanUndo {
			o.do(l.Undo(id))
		}
		o.wants(before)
		for o.now().CanRedo {
			o.do(l.Redo(id))
		}
		o.wants(after)
	})
}

// step writes one as Claude does, maybe of another kind or at another place.
func (p *picks) step(id string) map[string]any {
	kinds := []string{"", "claude", "check", "approval", "end", "start", "intersection"}
	s := map[string]any{"id": id}
	switch kind := pick(p, kinds); kind {
	case "":
	case "intersection":
		s[kind] = map[string]any{"paths": []any{map[string]any{"id": "x"}, map[string]any{"id": "y"}}}
	default:
		s[kind] = map[string]any{}
	}
	if to := p.point(); to != nil {
		s["position"] = map[string]any{"x": to.GetX(), "y": to.GetY()}
	}
	return s
}

// answer gives what Claude can send, about steps and groups that exist or not.
func (p *picks) answer(w *factoryv1.Workflow) editor.Answer {
	ids, groups := []string{"new", "gone"}, []string{"g2"}
	for _, s := range w.GetSteps() {
		ids = append(ids, s.GetId())
	}
	for _, g := range w.GetGroups() {
		groups = append(groups, g.GetId())
	}
	some := func(from []string) (all []string) {
		for range p.next() % 3 {
			all = append(all, pick(p, from))
		}
		return all
	}
	a := editor.Answer{Remove: some(ids), Ungroup: some(groups), Tidy: p.next()%4 == 1}
	if p.next()%2 == 1 {
		a.Add = append(a.Add, p.step("new"))
	}
	for _, id := range some(ids) {
		a.Set = append(a.Set, p.step(id))
	}
	for _, from := range some(ids) {
		a.Links = append(a.Links, &factoryv1.Link{
			From: from, Output: pick(p, []string{"out", "pass", "approved", "x"}), To: pick(p, append(ids, "")),
		})
	}
	for _, id := range some(groups) {
		a.Groups = append(a.Groups, editor.Group{
			ID: id, Name: new(id), Steps: some(ids), Folded: pick(p, []*bool{nil, new(true), new(false)}),
		})
	}
	return a
}

// FuzzAnswers applies any answers of Claude, while the developer makes any changes: none breaks the workflow.
func FuzzAnswers(f *testing.F) {
	all := starts(f)
	f.Fuzz(func(t *testing.T, choices []byte) {
		p := picks(choices)
		w := proto.CloneOf(pick(&p, all))
		for range 20 {
			if len(p) == 0 {
				return
			}
			seen, now := w, proto.CloneOf(w)
			if p.next()%2 == 1 {
				if _, err := editor.Apply(now, p.edit(now)); err != nil || workflow.Validate(now) != nil {
					now = proto.CloneOf(w)
				}
			}
			answer, next := p.answer(now), proto.CloneOf(now)
			if _, err := answer.Apply(next, seen); err != nil {
				continue
			}
			err := workflow.Validate(next)
			if errors.Is(err, workflow.ErrStep) {
				// Pushed off the canvas: the answer is refused.
				continue
			}
			if err != nil {
				t.Fatalf("%+v breaks the workflow: %v", answer, err)
			}
			canvas.Draw(next, nil, nil, "")
			w = next
		}
	})
}
