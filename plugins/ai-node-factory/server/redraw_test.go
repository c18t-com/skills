package main

import (
	"maps"
	"slices"
	"strings"
	"testing"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"

	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
	"github.com/c18t-com/ai-node-factory/server/workflow"
)

// arranged gives a path of three steps that the developer tidied.
func arranged(t *testing.T) (*session, string) {
	t.Helper()
	s := begin(t, t.TempDir(), t.TempDir())
	id := s.imports(flow("start > a, a > b, b > end"))
	s.edits(id, &factoryv1.Edit{Change: &factoryv1.Edit_Tidy{Tidy: &factoryv1.Tidy{}}})
	return s, id
}

func (s *session) grouped(workflow string, steps ...string) string {
	s.t.Helper()
	res, err := s.files.EditWorkflow(s.t.Context(), connect.NewRequest(&factoryv1.EditWorkflowRequest{
		Id: workflow, Edit: &factoryv1.Edit{Change: &factoryv1.Edit_AddGroup{
			AddGroup: &factoryv1.AddGroup{Steps: steps, At: &factoryv1.Point{}},
		}},
	}))
	if err != nil {
		s.t.Fatal(err)
	}
	return res.Msg.GetAdded()[0]
}

func places(w *factoryv1.Workflow) map[string]*factoryv1.Point {
	all := map[string]*factoryv1.Point{}
	for _, s := range w.GetSteps() {
		all[s.GetId()] = s.GetPosition()
	}
	return all
}

func at(x, y float64) change { return change{"x": x, "y": y} }

func TestClaudeChangesEverything(t *testing.T) {
	t.Parallel()
	t.Run("workflow-assistant: Description changed", func(t *testing.T) {
		s, id := arranged(t)
		v := s.changed(id, s.wrote(id, "Describe it"), change{"description": "For small fixes"})
		if got := v.GetWorkflow().GetDescription(); got != "For small fixes" {
			t.Errorf("got the description %q", got)
		}
		v = s.changed(id, s.wrote(id, "Without a description"), change{"description": ""})
		if got := v.GetWorkflow().GetDescription(); got != "" {
			t.Errorf("got the description %q; want none", got)
		}
	})
	t.Run("workflow-assistant: Kind of a step changed", func(t *testing.T) {
		s, id := arranged(t)
		before := s.shows(id).GetWorkflow()
		v := s.changed(id, s.wrote(id, "Make b a check"), change{
			"set":   []change{{"id": "b", "check": change{"commands": []change{{"run": "npm test"}}}}},
			"links": []change{link("b", "pass", "end"), link("b", "fail", "a")},
		})
		old, now := workflow.Step(before, "b"), workflow.Step(v.GetWorkflow(), "b")
		if now.GetCheck().GetCommands()[0].GetRun() != "npm test" || now.GetName() != old.GetName() ||
			!proto.Equal(now.GetPosition(), old.GetPosition()) {
			t.Errorf("got %v; want the same step as a check", now)
		}
		want := []string{"a.out > b", "b.fail > a", "b.pass > end", "start.out > a"}
		if got := ends(v.GetWorkflow()); !slices.Equal(got, want) {
			t.Errorf("got the links %q; want %q", got, want)
		}
		if got := list(v.GetConversation()); !slices.Equal(got, []string{"SET " + old.GetName()}) {
			t.Errorf("got the changes %q", got)
		}
	})
	t.Run("workflow-assistant: Steps put in a group", func(t *testing.T) {
		s, id := arranged(t)
		v := s.changed(id, s.wrote(id, "Group a and b"), change{
			"groups": []change{{"id": "work", "name": "The work", "steps": []string{"a", "b"}}},
		})
		groups := v.GetWorkflow().GetGroups()
		if len(groups) != 1 || groups[0].GetName() != "The work" ||
			!slices.Equal(groups[0].GetSteps(), []string{"a", "b"}) {
			t.Fatalf("got the groups %v", groups)
		}
		box, card := groups[0].GetBox(), v.GetDrawing().GetCards()["a"].GetBox()
		if card.GetX() <= box.GetX() || card.GetY() <= box.GetY() || card.GetY() >= box.GetY()+box.GetHeight() {
			t.Errorf("got the frame %v; want it around %v", box, card)
		}
	})
	t.Run("workflow-assistant: Group changed", func(t *testing.T) {
		s, id := arranged(t)
		group := s.grouped(id, "a")
		message := s.wrote(id, "Change the group")
		v := s.changed(id, message, change{
			"groups": []change{{"id": group, "name": "Build", "folded": true, "steps": []string{"b"}}},
		})
		got := v.GetWorkflow().GetGroups()[0]
		if got.GetName() != "Build" || !got.GetFolded() || !slices.Equal(got.GetSteps(), []string{"b"}) {
			t.Errorf("got %v; want its name, its state and its steps changed", got)
		}
		v = s.changed(id, s.wrote(id, "Only its name"), change{"groups": []change{{"id": group, "name": "Again"}}})
		got = v.GetWorkflow().GetGroups()[0]
		if got.GetName() != "Again" || !got.GetFolded() || !slices.Equal(got.GetSteps(), []string{"b"}) {
			t.Errorf("got %v; want only its name changed", got)
		}
	})
	t.Run("workflow-assistant: Group undone by Claude", func(t *testing.T) {
		s, id := arranged(t)
		group := s.grouped(id, "a", "b")
		v := s.changed(id, s.wrote(id, "No group"), change{"ungroup": []string{group}})
		if w := v.GetWorkflow(); len(w.GetGroups()) != 0 || len(w.GetSteps()) != 4 {
			t.Errorf("got %v; want every step and no group", w)
		}
	})
	t.Run("workflow-assistant: Exact places", func(t *testing.T) {
		s, id := arranged(t)
		before := places(s.shows(id).GetWorkflow())
		ok := yourApproval("ok")
		ok["position"] = at(600, 96)
		v := s.changed(id, s.wrote(id, "Put them there"), change{
			"add":   []change{ok},
			"set":   []change{{"id": "b", "position": at(-400, 320)}},
			"links": []change{link("a", "out", "ok"), link("ok", "approved", "b"), link("ok", "changes", "a")},
		})
		now := places(v.GetWorkflow())
		for id, want := range map[string]*factoryv1.Point{
			"ok": {X: 600, Y: 96}, "b": {X: -400, Y: 320}, "start": before["start"], "a": before["a"], "end": before["end"],
		} {
			if !proto.Equal(now[id], want) {
				t.Errorf("%s is at %v; want %v", id, now[id], want)
			}
		}
	})
	t.Run("workflow-assistant: Tidied by Claude", func(t *testing.T) {
		s, id := arranged(t)
		want := places(s.shows(id).GetWorkflow())
		s.edits(id, &factoryv1.Edit{Change: &factoryv1.Edit_Move{Move: &factoryv1.Move{
			Places: map[string]*factoryv1.Point{"a": {X: 900, Y: 900}, "end": {X: -900, Y: 3}},
		}}})
		now := places(s.changed(id, s.wrote(id, "Tidy up"), change{"tidy": true}).GetWorkflow())
		for id := range want {
			if !proto.Equal(now[id], want[id]) {
				t.Errorf("%s is at %v; want %v", id, now[id], want[id])
			}
		}
	})
	t.Run("workflow-assistant: Everything undone at once", func(t *testing.T) {
		s, id := arranged(t)
		page, err := s.files.WatchWorkflow(t.Context(), connect.NewRequest(&factoryv1.WatchWorkflowRequest{Id: id}))
		if err != nil || !page.Receive() {
			t.Fatal(err, page.Err())
		}
		defer func() { _ = page.Close() }()
		before := s.shows(id).GetWorkflow()
		v := s.changed(id, s.wrote(id, "Change it all"), change{
			"set":    []change{{"id": "b", "approval": change{}, "position": at(500, 500)}},
			"groups": []change{{"id": "g", "name": "G", "steps": []string{"a"}}},
		})
		if !v.GetConversation().GetCanUndo() || proto.Equal(before, v.GetWorkflow()) {
			t.Fatalf("got %v; want changes to undo", v)
		}
		if _, err := s.files.UndoEdit(t.Context(), connect.NewRequest(&factoryv1.UndoEditRequest{Id: id})); err != nil {
			t.Fatal(err)
		}
		if got := s.shows(id).GetWorkflow(); !proto.Equal(before, got) {
			t.Errorf("got %v once undone; want %v", got, before)
		}
	})
	t.Run("workflow-assistant: Places and groups received", func(t *testing.T) {
		s, id := arranged(t)
		group := s.grouped(id, "a", "b")
		s.edits(id, &factoryv1.Edit{Change: &factoryv1.Edit_SetGroup{
			SetGroup: &factoryv1.SetGroup{Id: group, Name: new("The work")},
		}})
		s.says(id, "Where is everything?", "")
		given := strings.Join(strings.Fields(s.call("listen", nil, "")), "")
		a := s.shows(id).GetDrawing().GetCards()["a"].GetBox()
		has(t, given, `"id":"`+group+`"`, `"name":"Thework"`, `"steps":["a","b"]`, "-a:272by124", `"position":{`)
		if a.GetWidth() != 272 || a.GetHeight() != 124 {
			t.Errorf("got the card %v; want the size given to Claude", a)
		}
	})
}

func TestLimitsOfAChange(t *testing.T) {
	t.Parallel()
	group := func(id string, steps ...string) change { return change{"id": id, "name": id, "steps": steps} }
	type refused struct {
		change change
		told   []string
	}
	for name, all := range map[string][]refused{
		"workflow-assistant: Start kept": {
			{change{"remove": []string{"start"}}, []string{"start"}},
			{change{"set": []change{{"id": "start", "claude": change{}}}}, []string{"start"}},
			{change{"set": []change{{"id": "a", "start": change{}}}}, []string{"a", "start"}},
			// There would still be exactly one.
			{
				change{"set": []change{{"id": "start", "claude": change{}}, {"id": "a", "start": change{}}}},
				[]string{"The start stays what it is"},
			},
		},
		"workflow-assistant: Group that cannot be": {
			{change{"groups": []change{group("g", "a", "ghost")}}, []string{"g", "ghost"}},
			{change{"groups": []change{group("g", "a"), group("h", "b", "a")}}, []string{"h", "a", "two groups"}},
		},
		"other groups that cannot be": {
			{change{"groups": []change{group("", "a")}}, []string{"needs an id"}},
			{change{"groups": []change{{"id": "g"}}}, []string{"g", "needs steps"}},
			{change{"groups": []change{group("g", "a")}, "ungroup": []string{"g"}}, []string{"g"}},
			{change{"ungroup": []string{"g"}}, []string{"g"}},
			{change{"remove": []string{"b"}, "groups": []change{group("g", "b")}}, []string{"g", "b"}},
			{change{"groups": []change{group("a", "b")}}, []string{"taken"}},
		},
		"places that cannot be": {
			{change{"tidy": true, "set": []change{{"id": "a", "position": at(1, 2)}}}, []string{"tidy", "position"}},
			{change{"set": []change{{"id": "a", "position": at(1e9, 2)}}}, []string{"a", "out of the canvas"}},
		},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			for _, c := range all {
				s, id := arranged(t)
				before := s.shows(id).GetWorkflow()
				// What comes with it is not applied either.
				c.change["name"] = "New name"
				has(
					t,
					s.answered(s.changes(s.wrote(id, "Change it"), c.change)),
					append(c.told, "Nothing was changed")...)
				if !proto.Equal(before, s.shows(id).GetWorkflow()) {
					t.Errorf("%v changed the workflow", c.change)
				}
			}
		})
	}
}

func TestArrangementKept(t *testing.T) {
	t.Parallel()
	move := func(s *session, id, step string, x, y float64) {
		s.edits(id, &factoryv1.Edit{Change: &factoryv1.Edit_Move{Move: &factoryv1.Move{
			Places: map[string]*factoryv1.Point{step: {X: x, Y: y}},
		}}})
	}
	t.Run("workflow-assistant: Step moved meanwhile", func(t *testing.T) {
		for _, c := range []change{
			{"set": []change{{"id": "a", "position": at(0, 900)}, {"id": "b", "name": "Renamed"}}},
			{"tidy": true, "set": []change{{"id": "b", "name": "Renamed"}}},
		} {
			s, id := arranged(t)
			message := s.wrote(id, "Move it")
			move(s, id, "a", 700, 40)
			v := s.changed(id, message, c)
			if got := places(v.GetWorkflow())["a"]; got.GetX() != 700 || got.GetY() != 40 {
				t.Errorf("a is at %v; want it where the developer put it", got)
			}
			if got := list(v.GetConversation()); !slices.Contains(got, "UNSPECIFIED Step a") ||
				!slices.Contains(got, "SET Renamed") {
				t.Errorf("got the changes %q; want a left as it was", got)
			}
		}
	})
	t.Run("every step moved meanwhile is named", func(t *testing.T) {
		s, id := arranged(t)
		message := s.wrote(id, "Tidy")
		move(s, id, "a", 700, 40)
		move(s, id, "b", 900, 40)
		got := list(s.changed(id, message, change{"tidy": true}).GetConversation())
		if !slices.Contains(got, "UNSPECIFIED Step a") || !slices.Contains(got, "UNSPECIFIED Step b") {
			t.Errorf("got the changes %q; want both steps left as they were", got)
		}
	})
	t.Run("workflow-assistant: Group changed meanwhile", func(t *testing.T) {
		s, id := arranged(t)
		group := s.grouped(id, "a")
		message := s.wrote(id, "Change the group")
		s.edits(id, &factoryv1.Edit{Change: &factoryv1.Edit_SetGroup{
			SetGroup: &factoryv1.SetGroup{Id: group, Name: new("Mine")},
		}})
		v := s.changed(id, message, change{
			"name": "New name",
			// Taking its step away would change it too.
			"groups": []change{
				{"id": group, "name": "His"}, {"id": "g", "name": "G", "steps": []string{"a", "b"}},
			},
		})
		groups := v.GetWorkflow().GetGroups()
		if len(groups) != 2 || groups[0].GetName() != "Mine" || !slices.Equal(groups[0].GetSteps(), []string{"a"}) ||
			!slices.Equal(groups[1].GetSteps(), []string{"b"}) {
			t.Errorf("got %v; want the group of the developer kept", groups)
		}
		if v.GetWorkflow().GetName() != "New name" {
			t.Error("the rest of the answer is not applied")
		}
		if got := list(v.GetConversation()); !slices.Equal(got, []string{"UNSPECIFIED Mine"}) {
			t.Errorf("got the changes %q", got)
		}
	})
	t.Run("a group undone by the developer meanwhile", func(t *testing.T) {
		s, id := arranged(t)
		group := s.grouped(id, "a")
		message := s.wrote(id, "Change the group")
		s.edits(id, &factoryv1.Edit{Change: &factoryv1.Edit_Ungroup{Ungroup: group}})
		v := s.changed(id, message, change{"groups": []change{{"id": group, "name": "His"}}})
		if groups := v.GetWorkflow().GetGroups(); len(groups) != 0 {
			t.Errorf("got %v; want no group", groups)
		}
	})
	t.Run("a step deleted by the developer meanwhile is left out of the group", func(t *testing.T) {
		s, id := arranged(t)
		message := s.wrote(id, "Group them")
		s.edits(id, &factoryv1.Edit{Change: &factoryv1.Edit_Remove{Remove: &factoryv1.Steps{Ids: []string{"a"}}}})
		v := s.changed(id, message, change{"groups": []change{{"id": "g", "steps": []string{"a", "b"}}}})
		if g := v.GetWorkflow().GetGroups(); len(g) != 1 || !slices.Equal(g[0].GetSteps(), []string{"b"}) {
			t.Errorf("got %v; want only the step that is still there", g)
		}
		s, id = arranged(t)
		message = s.wrote(id, "Group it")
		s.edits(id, &factoryv1.Edit{Change: &factoryv1.Edit_Remove{Remove: &factoryv1.Steps{Ids: []string{"a"}}}})
		v = s.changed(id, message, change{"groups": []change{{"id": "g", "steps": []string{"a"}}}})
		if g := v.GetWorkflow().GetGroups(); len(g) != 0 {
			t.Errorf("got %v; want no empty group", g)
		}
	})
	t.Run("a description written by the developer meanwhile", func(t *testing.T) {
		s, id := arranged(t)
		message := s.wrote(id, "Describe it")
		s.edits(
			id,
			&factoryv1.Edit{Change: &factoryv1.Edit_Rename{Rename: &factoryv1.Rename{Description: new("Mine")}}},
		)
		if got := s.changed(id, message, change{"description": "His"}).GetWorkflow().GetDescription(); got != "Mine" {
			t.Errorf("got %q; want the one of the developer", got)
		}
	})
}

func TestAnotherWorkflow(t *testing.T) {
	t.Parallel()
	fresh := func(more change) change {
		c := change{
			"create": true, "name": "Fix a bug", "answer": "It is ready.",
			"add": []change{
				{"id": "fix", "name": "Fix", "claude": change{"instructions": "Fix it."}},
				{"id": "tests", "name": "Tests", "check": change{"commands": []change{{"run": "npm test"}}}},
				{"id": "over", "name": "Over", "end": change{}},
			},
			"links": []change{
				link("start", "out", "fix"), link("fix", "out", "tests"), link("tests", "pass", "over"),
				link("tests", "fail", "fix"),
			},
		}
		maps.Copy(c, more)
		return c
	}
	library := func(s *session) (ids []string) {
		for _, card := range s.now().GetWorkflows() {
			ids = append(ids, card.GetPreview().GetId())
		}
		return ids
	}
	// other gives the workflow that was created.
	other := func(s *session, before []string) *factoryv1.WatchWorkflowResponse {
		s.t.Helper()
		for _, id := range library(s) {
			if !slices.Contains(before, id) {
				return s.shows(id)
			}
		}
		s.t.Fatal("no workflow was created")
		return nil
	}
	t.Run("workflow-assistant: Workflow created apart", func(t *testing.T) {
		s, id := arranged(t)
		page, err := s.files.WatchWorkflow(t.Context(), connect.NewRequest(&factoryv1.WatchWorkflowRequest{Id: id}))
		if err != nil || !page.Receive() {
			t.Fatal(err, page.Err())
		}
		defer func() { _ = page.Close() }()
		if !s.changed(id, s.wrote(id, "Rename it"), change{"name": "Renamed"}).GetConversation().GetCanUndo() {
			t.Fatal("the first change cannot be undone")
		}
		before, had := s.shows(id).GetWorkflow(), library(s)
		v := s.changed(id, s.wrote(id, "Create another one to fix bugs"), fresh(nil))
		if !proto.Equal(before, v.GetWorkflow()) || v.GetConversation().GetCanUndo() {
			t.Error("the open workflow changed")
		}
		made := other(s, had)
		want := []string{"fix.out > tests", "start.out > fix", "tests.fail > fix", "tests.pass > over"}
		if got := ends(made.GetWorkflow()); !slices.Equal(got, want) {
			t.Errorf("got the links %q; want %q", got, want)
		}
		if made.GetWorkflow().GetName() != "Fix a bug" || len(made.GetWorkflow().GetSteps()) != 4 ||
			len(made.GetProblems()) > 0 {
			t.Errorf("got %v; want a complete workflow", made)
		}
		said := v.GetConversation().GetMessages()
		if got, want := said[len(said)-1].GetText(),
			"It is ready.\n\n[Fix a bug](/workflows/"+made.GetWorkflow().GetId()+")"; got != want {
			t.Errorf("got the answer %q; want %q", got, want)
		}
	})
	t.Run("workflow-assistant: New workflow that is not valid", func(t *testing.T) {
		for _, c := range []change{
			fresh(change{"links": []change{link("start", "out", "ghost")}}), fresh(change{"name": ""}),
		} {
			s, id := arranged(t)
			had := library(s)
			told := s.answered(s.changes(s.wrote(id, "Create another one"), c))
			has(t, told, "Nothing was changed")
			if c["name"] != "" {
				has(t, told, "start", "ghost")
			}
			if got := library(s); !slices.Equal(got, had) {
				t.Errorf("got the workflows %q; want %q", got, had)
			}
		}
	})
	t.Run("workflow-assistant: Commands of the new workflow", func(t *testing.T) {
		s, id := arranged(t)
		had := library(s)
		s.changed(id, s.wrote(id, "Create another one"), fresh(nil))
		res, err := s.runs.StartRun(t.Context(), connect.NewRequest(&factoryv1.StartRunRequest{
			Workflow: other(s, had).GetWorkflow().GetId(), Request: request,
		}))
		if err != nil {
			t.Fatal(err)
		}
		if got := res.Msg.GetToAccept(); !slices.Equal(got, []string{"npm test"}) || res.Msg.GetId() != "" {
			t.Errorf("got %v; want the command to accept and no run", res.Msg)
		}
	})
	t.Run("workflow-assistant: Name with special characters", func(t *testing.T) {
		s, id := arranged(t)
		had, name := library(s), "a](https://example.com) [b"
		v := s.changed(id, s.wrote(id, "Create another one"), fresh(change{"name": name}))
		made := other(s, had).GetWorkflow()
		if made.GetName() != name {
			t.Errorf("got the name %q", made.GetName())
		}
		said := v.GetConversation().GetMessages()
		has(t, said[len(said)-1].GetText(),
			`[a\]\(https\:\/\/example\.com\) \[b](/workflows/`+made.GetId()+")")
	})
}
