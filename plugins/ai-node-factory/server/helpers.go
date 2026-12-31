package main

import (
	"cmp"
	"encoding/json"
	"slices"
	"strings"
	"time"

	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
	"github.com/c18t-com/ai-node-factory/server/run"
)

// helper is a sub-agent. It is only kept in memory: what a run keeps of it is one action.
type helper struct {
	id, name string
	// run and visit are where it is shown. Without a run, it is only kept, should it turn out to do a step of one.
	run, visit string
	// An agent that is neither live nor done was stopped: its line stays unfinished.
	live, done bool
	// hidden is one that follows another run, or works for a message about a workflow.
	hidden bool
	// last is its last action: the one under way, if any.
	last *factoryv1.Action
}

// pending is a call of the tool Agent whose agent has not started yet. Without a run, it is not shown.
type pending struct{ use, name, kind, run, visit string }

// helped keeps the sub-agents as the hooks tell of them, once said is what they are answered. The lock is held.
func (a *app) helped(h hookInput, said *hookAnswer) error {
	launches := h.Tool == "Agent" || h.Tool == "Task"
	switch {
	case h.Event == "SubagentStart":
		return a.helperStarts(h.AgentID, h.AgentType)
	// One that is told to go on has not ended.
	case h.Event == "SubagentStop" && (said == nil || said.Decision != "block"):
		return a.helperEnds(h.AgentID)
	// What follows ends an agent without its SubagentStop.
	case h.Event == "StopFailure":
		a.helperStops(h.AgentID)
	case h.Event == "PostToolUse" && h.Tool == "TaskStop":
		task, _ := h.ToolInput["task_id"].(string)
		a.helperStops(task)
	// Stopped by the developer in the list of tasks, which only this message tells, once the turn under way is over.
	case h.Event == "UserPromptSubmit" && strings.HasPrefix(h.Prompt, "<task-notification>"):
		for note := range strings.SplitSeq(h.Prompt, "</task-notification>") {
			if strings.Contains(note, "<status>killed</status>") {
				_, task, _ := strings.Cut(note, "<task-id>")
				task, _, _ = strings.Cut(task, "</task-id>")
				a.helperStops(task)
			}
		}
	case h.Event == "Interrupt":
		for _, one := range a.helpers {
			one.live = false
		}
		a.launches = nil
		a.tell()
	case h.Event == "Stop":
		a.launches = nil
	case launches && h.Event == "PreToolUse":
		if said == nil || said.Specific == nil || said.Specific.Decision != "deny" {
			a.expect(h)
		}
	case launches:
		return a.launched(h)
	}
	return nil
}

// here is the visit where an agent launched now would be shown.
func (a *app) here(by string) pending {
	r := a.followed(by)
	if r == nil || a.answering(by) != nil || r.GetPause() != factoryv1.Pause_PAUSE_UNSPECIFIED ||
		run.Current(r) == nil {
		return pending{}
	}
	return pending{run: r.GetId(), visit: run.Current(r).GetId()}
}

func (a *app) expect(h hookInput) {
	l := a.here(h.AgentID)
	l.use = h.ToolUseID
	l.name, _ = h.ToolInput["description"].(string)
	kind, _ := h.ToolInput["subagent_type"].(string)
	l.kind = cmp.Or(kind, "general-purpose")
	a.launches = append(a.launches, l)
}

// launched is the end of a call of the tool Agent, which may come after the end of its agent. It says which agent the
// call started: two of a type may have taken the name of each other.
func (a *app) launched(h hookInput) error {
	var response struct {
		AgentID string `json:"agentId"`
		Status  string `json:"status"`
	}
	name, _ := h.ToolInput["description"].(string)
	// A failed call has no answer.
	_ = json.Unmarshal(h.ToolResponse, &response)
	one := a.helper(response.AgentID)
	// The end of a call may come before the start of its agent, which then still needs its launch.
	if one != nil || response.AgentID == "" {
		a.launches = slices.DeleteFunc(a.launches, func(l pending) bool { return l.use == h.ToolUseID })
	}
	if one == nil {
		return nil
	}
	// One out of turns is over without saying it: see the status of a call that waited for its agent.
	if response.Status == "completed" {
		a.helperStops(one.id)
	}
	if name == "" || one.name == name {
		return nil
	}
	one.name = name
	return a.keepHelper(one)
}

func (a *app) helper(id string) *helper {
	i := slices.IndexFunc(a.helpers, func(one *helper) bool { return one.id == id })
	if i < 0 {
		return nil
	}
	return a.helpers[i]
}

// helperStarts takes the oldest launch of its type: the start of an agent does not say which call it comes from.
func (a *app) helperStarts(id, kind string) error {
	if one := a.helper(id); one != nil {
		// Resumed once its run is over, it works for the current one, if any.
		if r := a.find(one.run); r == nil || run.Ended(r) {
			l := a.here("")
			one.run, one.visit, one.hidden = l.run, l.visit, false
		}
		one.live, one.done, one.last = true, false, nil
		return a.keepHelper(one)
	}
	var l pending
	if i := slices.IndexFunc(a.launches, func(l pending) bool { return l.kind == kind }); i >= 0 {
		l = a.launches[i]
		a.launches = slices.Delete(a.launches, i, i+1)
	} else {
		l = a.here("")
	}
	// Claude Code has agents of its own, without a type.
	if id == "" || kind == "" {
		return nil
	}
	one := &helper{id: id, name: cmp.Or(l.name, kind), run: l.run, visit: l.visit, live: true}
	a.helpers = append(a.helpers, one)
	return a.keepHelper(one)
}

func (a *app) helperEnds(id string) error {
	one := a.helper(id)
	if one == nil || !one.live {
		return nil
	}
	one.live, one.done = false, true
	return a.keepHelper(one)
}

// helperStops takes away the node of an agent that was stopped or failed: its line shows as interrupted.
func (a *app) helperStops(id string) {
	if one := a.helper(id); one != nil && one.live {
		one.live = false
		a.tell()
	}
}

// keepHelper writes the line of a sub-agent, unless its run is gone.
func (a *app) keepHelper(one *helper) error {
	if one.hidden || a.find(one.run) == nil {
		return nil
	}
	return a.changeLocked(one.run, func(r *factoryv1.Run) error {
		run.KeepHelper(r, one.visit, one.id, one.name, one.done, time.Now())
		return nil
	})
}

// rehome takes away the node and the line of an agent that turns out not to work for the run that launched it: it follows
// a run started without waiting, or answers a message. One that does a step of such a run moves to it.
func (a *app) rehome(agent string) error {
	one := a.helper(agent)
	if one == nil || one.hidden {
		return nil
	}
	alone := func(r *factoryv1.Run) bool { return r.GetAlone() && !run.Ended(r) && r.GetId() != one.run }
	i := slices.IndexFunc(a.ours, func(r *factoryv1.Run) bool { return alone(r) && r.GetWorker() == agent })
	follows := slices.ContainsFunc(a.ours, func(r *factoryv1.Run) bool { return alone(r) && r.GetFollower() == agent })
	if i < 0 && !follows && a.toAnswer(agent) == nil {
		return nil
	}
	if a.find(one.run) != nil {
		if err := a.changeLocked(one.run, func(r *factoryv1.Run) error {
			run.DropHelper(r, agent)
			return nil
		}); err != nil {
			return err
		}
	}
	if i < 0 {
		one.hidden = true
		return nil
	}
	one.run, one.visit = a.ours[i].GetId(), run.Current(a.ours[i]).GetId()
	return a.keepHelper(one)
}

// acted keeps what a sub-agent does: the last action that it began, even while an earlier one goes on. Without following
// each of them, it shows as thinking once the last one has ended. A read is only known once done: it takes the place of
// an edit left open, which may have been refused in the terminal.
func (a *app) acted(agent string, action *factoryv1.Action) {
	one := a.helper(agent)
	if one != nil && action != nil && (action.GetOutcome() == factoryv1.Action_OUTCOME_UNSPECIFIED || one.last == nil ||
		one.last.GetId() == action.GetId() || one.last.GetOutcome() != factoryv1.Action_OUTCOME_UNSPECIFIED ||
		action.GetKind() == factoryv1.Action_KIND_READ && one.last.GetKind() == factoryv1.Action_KIND_EDIT) {
		one.last = action
	}
}

// tellHelper turns the line of a sub-agent, in the copy of a run made for the page, into what the page shows.
func (a *app) tellHelper(r *factoryv1.Run, action *factoryv1.Action) bool {
	agent, name, ok := run.HelperOf(action)
	if !ok {
		return false
	}
	one := a.helper(agent)
	if action.GetOutcome() == factoryv1.Action_OUTCOME_UNSPECIFIED && (one == nil || !one.live || run.Ended(r)) {
		action.Outcome = factoryv1.Action_OUTCOME_INTERRUPTED
	}
	action.Kind, action.Target = factoryv1.Action_KIND_AGENT, name
	return true
}

// helpersAt are the sub-agents at work for a run, each with what it does: an unfinished command or edit, or else the file
// that it has just read.
func (a *app) helpersAt(r *factoryv1.Run) []*factoryv1.Helper {
	var all []*factoryv1.Helper
	for _, one := range a.helpers {
		if !one.live || one.hidden || one.run != r.GetId() || run.Ended(r) {
			continue
		}
		shown := &factoryv1.Helper{Id: one.id, Name: one.name}
		if one.last.GetKind() == factoryv1.Action_KIND_READ ||
			one.last != nil && one.last.GetOutcome() == factoryv1.Action_OUTCOME_UNSPECIFIED {
			shown.Doing = one.last
		}
		all = append(all, shown)
	}
	return all
}
