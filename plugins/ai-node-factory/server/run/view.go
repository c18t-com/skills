package run

import (
	"fmt"
	"slices"
	"strings"

	"google.golang.org/protobuf/proto"

	"github.com/c18t-com/ai-node-factory/server/canvas"
	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
	"github.com/c18t-com/ai-node-factory/server/workflow"
)

// StepStates says where each step stands. state is the one of the whole run.
func StepStates(r *factoryv1.Run, state factoryv1.RunState) map[string]factoryv1.StepState {
	all := map[string]factoryv1.StepState{}
	ahead := map[string]bool{}
	var follow func(id string)
	follow = func(id string) {
		if ahead[id] {
			return
		}
		ahead[id] = true
		for _, l := range r.GetWorkflow().GetLinks() {
			if l.GetFrom() == id {
				follow(l.GetTo())
			}
		}
	}
	at := Current(r)
	if at != nil && !Ended(r) {
		follow(at.GetStep())
	}
	defer func() { groupStates(r, all) }()
	for _, s := range r.GetWorkflow().GetSteps() {
		all[s.GetId()] = factoryv1.StepState_STEP_STATE_NOT_TAKEN
		if ahead[s.GetId()] || at == nil && !Ended(r) {
			all[s.GetId()] = factoryv1.StepState_STEP_STATE_TO_DO
		}
	}
	for _, v := range r.GetVisits() {
		all[v.GetStep()] = factoryv1.StepState_STEP_STATE_DONE
	}
	if at == nil || Ended(r) && !r.GetStopped() {
		return all
	}
	switch state {
	case factoryv1.RunState_RUN_STATE_WAITING:
		all[at.GetStep()] = factoryv1.StepState_STEP_STATE_WAITING
	case factoryv1.RunState_RUN_STATE_WORKING:
		all[at.GetStep()] = factoryv1.StepState_STEP_STATE_WORKING
	default:
		all[at.GetStep()] = factoryv1.StepState_STEP_STATE_PAUSED
	}
	return all
}

// groupStates gives each group the state of the step that matters most in it.
func groupStates(r *factoryv1.Run, all map[string]factoryv1.StepState) {
	order := []factoryv1.StepState{
		factoryv1.StepState_STEP_STATE_WAITING, factoryv1.StepState_STEP_STATE_WORKING,
		factoryv1.StepState_STEP_STATE_PAUSED, factoryv1.StepState_STEP_STATE_TO_DO,
		factoryv1.StepState_STEP_STATE_DONE, factoryv1.StepState_STEP_STATE_NOT_TAKEN,
	}
	for _, g := range r.GetWorkflow().GetGroups() {
		for _, state := range order {
			if slices.ContainsFunc(g.GetSteps(), func(id string) bool { return all[id] == state }) {
				all[g.GetId()] = state
				break
			}
		}
	}
}

// Drawing places the steps of a run: those that did something are higher.
func Drawing(r *factoryv1.Run) *factoryv1.Drawing {
	busy, taken := map[string]bool{}, map[string]bool{}
	for _, v := range r.GetVisits() {
		// A sub-agent is drawn beside its step, which stays as it is.
		if slices.ContainsFunc(v.GetActions(), func(a *factoryv1.Action) bool {
			return a.GetKind() != factoryv1.Action_KIND_AGENT
		}) {
			busy[v.GetStep()] = true
		}
		taken[v.GetStep()+"."+v.GetOutput()] = true
	}
	return canvas.Draw(proto.CloneOf(r.GetWorkflow()), busy, taken, latest(r))
}

// latest is the link that led to the current step. There is none when the run came back to it another way.
func latest(r *factoryv1.Run) string {
	visits := r.GetVisits()
	if len(visits) < 2 {
		return ""
	}
	from, to := visits[len(visits)-2], visits[len(visits)-1]
	for _, l := range r.GetWorkflow().GetLinks() {
		if l.GetFrom() == from.GetStep() && l.GetOutput() == from.GetOutput() && l.GetTo() == to.GetStep() {
			return canvas.LinkID(l)
		}
	}
	return ""
}

// DoingNow is the last action of the step. The launch of a sub-agent is not one.
func DoingNow(r *factoryv1.Run) *factoryv1.Action {
	for _, a := range slices.Backward(Current(r).GetActions()) {
		if a.GetKind() != factoryv1.Action_KIND_AGENT {
			return a
		}
	}
	return nil
}

const nextShown = 3

// Line fills the steps of a line: those done, the current one or the last one, and those that are sure to follow.
func Line(r *factoryv1.Run, line *factoryv1.RunLine) {
	at := Current(r)
	for i, v := range r.GetVisits() {
		known := slices.ContainsFunc(line.GetDone(), func(s *factoryv1.Step) bool { return s.GetId() == v.GetStep() })
		if i < len(r.GetVisits())-1 && !known {
			line.Done = append(line.GetDone(), workflow.Bare(Step(r, v.GetStep())))
		}
	}
	s := start(r)
	if at != nil {
		s = Step(r, at.GetStep())
	}
	line.Current = workflow.Bare(s)
	if Ended(r) {
		return
	}
	for range nextShown {
		outputs := workflow.Outputs(s)
		if len(outputs) != 1 {
			line.Paths = uint32(len(outputs))
			return
		}
		links := r.GetWorkflow().GetLinks()
		i := slices.IndexFunc(links, func(l *factoryv1.Link) bool { return l.GetFrom() == s.GetId() })
		s = Step(r, links[i].GetTo())
		line.Next = append(line.GetNext(), workflow.Bare(s))
	}
}

func start(r *factoryv1.Run) *factoryv1.Step {
	for _, s := range r.GetWorkflow().GetSteps() {
		if s.GetStart() != nil {
			return s
		}
	}
	return nil
}

// Asked says in a few words what waits for the developer.
func Asked(a *factoryv1.Ask) string {
	switch kind := a.GetKind().(type) {
	case *factoryv1.Ask_Question:
		first, _, _ := strings.Cut(strings.TrimSpace(kind.Question.GetText()), "\n")
		return first
	case *factoryv1.Ask_Command:
		return "Wants to run " + kind.Command.GetCommand()
	case *factoryv1.Ask_Hesitation:
		return "Hesitates between paths"
	case *factoryv1.Ask_Approval:
		return "Needs your approval"
	case *factoryv1.Ask_Stuck:
		return kind.Stuck.GetTitle()
	case *factoryv1.Ask_Loop:
		return fmt.Sprintf("Came here %d times", kind.Loop.GetTimes())
	default:
		return ""
	}
}
