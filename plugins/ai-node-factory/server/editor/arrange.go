package editor

import (
	"cmp"
	"slices"

	"google.golang.org/protobuf/proto"

	"github.com/c18t-com/ai-node-factory/server/canvas"
	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
	"github.com/c18t-com/ai-node-factory/server/workflow"
)

// Group is what Claude changes in a group, or a new one.
type Group struct {
	ID     string   `json:"id"               jsonschema:"The id of the group, or one of your choice for a new one"`
	Name   *string  `json:"name,omitempty"   jsonschema:"Its name"`
	Steps  []string `json:"steps,omitempty"  jsonschema:"The ids of all its steps, not only the new ones"`
	Folded *bool    `json:"folded,omitempty" jsonschema:"True to show it as one card"`
}

// arrange places the steps, then makes the groups: a group that Claude names wins over the frame where a step lands.
func (a *answering) arrange(c Answer, added []*factoryv1.Step) error {
	if c.Tidy && len(a.places) > 0 {
		return refuse("Either tidy or give a position to steps: one would undo the other.")
	}
	if len(a.places) > 0 {
		canvas.Move(a.w, a.places)
	}
	if err := a.group(c); err != nil {
		return err
	}
	kept := false
	for _, s := range a.w.GetSteps() {
		// Tidying would move again what the developer has just moved.
		kept = c.Tidy && a.keepMoved(s) || kept
	}
	if c.Tidy && !kept || a.isNew(added) && len(a.places) == 0 {
		canvas.Tidy(a.w)
	}
	return nil
}

// keepMoved leaves a step where the developer moved it meanwhile, if so, and tells it in the answer.
func (a *answering) keepMoved(s *factoryv1.Step) bool {
	before, now := workflow.Step(a.seen, s.GetId()), workflow.Step(a.now, s.GetId())
	if before == nil || now == nil || proto.Equal(before.GetPosition(), now.GetPosition()) {
		return false
	}
	a.tell(s, factoryv1.Changed_CHANGED_UNSPECIFIED)
	return true
}

// keepGroup leaves a group as the developer changed it meanwhile, if so, and tells it in the answer.
func (a *answering) keepGroup(id string) bool {
	before, now := canvas.GroupOf(a.seen, id), canvas.GroupOf(a.now, id)
	if before.GetName() == now.GetName() && before.GetFolded() == now.GetFolded() &&
		slices.Equal(before.GetSteps(), now.GetSteps()) && (before == nil) == (now == nil) {
		return false
	}
	name := cmp.Or(now.GetName(), before.GetName(), "Group")
	a.tell(&factoryv1.Step{Id: id, Name: name}, factoryv1.Changed_CHANGED_UNSPECIFIED)
	return true
}

func (a *answering) group(c Answer) error {
	grouped := map[string]bool{}
	for _, g := range c.Groups {
		if err := a.setGroup(g, grouped); err != nil {
			return err
		}
	}
	for _, id := range c.Ungroup {
		if slices.ContainsFunc(c.Groups, func(g Group) bool { return g.ID == id }) {
			return refuse("Group %s: it is both changed and undone.", id)
		}
		if a.keepGroup(id) {
			continue
		}
		if canvas.GroupOf(a.w, id) == nil {
			return refuse("No group has the id %s.", id)
		}
		canvas.Ungroup(a.w, id)
	}
	return nil
}

func (a *answering) setGroup(to Group, grouped map[string]bool) error {
	if to.ID == "" {
		return refuse("Every group needs an id.")
	}
	if workflow.Step(a.w, to.ID) != nil {
		return refuse("Group %s: this id is taken by a step.", to.ID)
	}
	steps, err := a.members(to, grouped)
	if err != nil || a.keepGroup(to.ID) {
		return err
	}
	now := canvas.GroupOf(a.w, to.ID)
	if now == nil && len(to.Steps) == 0 {
		return refuse("Group %s: a new group needs steps.", to.ID)
	}
	if len(steps) == 0 && len(to.Steps) > 0 {
		// The developer has all of them elsewhere, or deleted them.
		return nil
	}
	folded := now.GetFolded()
	if to.Folded != nil {
		folded = *to.Folded
	}
	if to.Steps != nil {
		// Folded, it would hide where its steps are.
		canvas.Fold(a.w, to.ID, false)
		canvas.Group(a.w, to.ID, steps, nil)
	}
	return setGroup(a.w, &factoryv1.SetGroup{Id: to.ID, Name: to.Name, Folded: &folded})
}

// members gives the steps of a group that Claude may still put there.
func (a *answering) members(to Group, grouped map[string]bool) (steps []string, err error) {
	for _, id := range to.Steps {
		switch {
		case grouped[id]:
			return nil, refuse("Group %s: the step %s is in two groups.", to.ID, id)
		case workflow.Step(a.w, id) != nil:
		case workflow.Step(a.now, id) != nil || workflow.Step(a.seen, id) == nil:
			return nil, refuse("Group %s: no step has the id %q.", to.ID, id)
		default:
			// The developer deleted it.
			continue
		}
		grouped[id] = true
		if !slices.ContainsFunc(a.now.GetGroups(), func(g *factoryv1.Group) bool {
			return g.GetId() != to.ID && slices.Contains(g.GetSteps(), id) && a.keepGroup(g.GetId())
		}) {
			steps = append(steps, id)
		}
	}
	return steps, nil
}
