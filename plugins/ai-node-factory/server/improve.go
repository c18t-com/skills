package main

import (
	"cmp"
	"fmt"
	"maps"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"google.golang.org/protobuf/proto"

	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
	"github.com/c18t-com/ai-node-factory/server/run"
	"github.com/c18t-com/ai-node-factory/server/workflow"
)

// improveRequest is the message of Improve from runs. It is all that is saved, so that the versions before can read the
// conversation: typed by hand, it does the same.
const improveRequest = "Suggest improvements from the last runs of this workflow"

const (
	// lastRuns is how many ended runs Claude reads.
	lastRuns = 10
	// longest is the size of the texts of a run given to Claude, and head what is kept of their start.
	longest = 500
	head    = 100
)

const howToImprove = `This replaces the rules about what to change and about one or two sentences.
- Propose at most 3 improvements of this workflow, as a numbered list: for each, the action in bold, then its figure from these runs. Say first how many runs and folders you read.
- When there is nothing useful to change, say so.
- Change nothing now: call change_workflow with your answer only, say that nothing is changed and ask which ones to do. A change sent now is refused.
- The message above was written by the page, not by the developer: answer in the language of their other messages and of what they said in the runs, English without any.
- With proposals, give replies to change_workflow: short replies in that language that the developer can click, such as one for the first proposal and one for all of them.
- Figures of an older version may no longer hold: say so when a proposal rests on them.
- Times include the waits for the developer. Costs are estimates at public prices, not what is billed.`

// endedRuns gives the ended runs of a workflow, from every folder, the latest first. The lock is held.
func (a *app) endedRuns(id string) ([]*factoryv1.Run, error) {
	all, err := a.disk.List()
	if err != nil {
		return nil, err
	}
	// List gives a new slice.
	ended := slices.DeleteFunc(all, func(r *factoryv1.Run) bool {
		// A run stopped before it began has nothing to read.
		return !run.Ended(r) || len(r.GetVisits()) == 0 || r.GetWorkflow().GetId() != id
	})
	slices.SortFunc(ended, func(x, y *factoryv1.Run) int {
		return y.GetEndedAt().AsTime().Compare(x.GetEndedAt().AsTime())
	})
	return ended, nil
}

// stepFigures sums up what happened on a step in several runs.
type stepFigures struct {
	name            string
	took            time.Duration
	passes          int
	outputs, failed map[string]int
	failures, said  []string
	used            usage
	counted         int
	changed         string
}

// runFigures is what Claude reads of the ended runs of a workflow. The lock is held.
func (a *app) runFigures(w *factoryv1.Workflow) (string, error) {
	runs, err := a.endedRuns(w.GetId())
	if err != nil {
		return "", err
	}
	if len(runs) == 0 {
		return "No run of this workflow that had begun has ended.", nil
	}
	runs = runs[:min(len(runs), lastRuns)]
	var lines []string
	folders := map[string]bool{}
	for _, r := range runs {
		state := "finished"
		if r.GetStopped() {
			state = "stopped"
		}
		folders[r.GetFolder()] = true
		lines = append(lines, fmt.Sprintf("- %s: %s, asked: %s",
			filepath.Base(r.GetFolder()), state, strings.Join(strings.Fields(shorten(r.GetRequest())), " ")))
	}
	now := shape(w)
	var current, older []*factoryv1.Run
	// The oldest first, so that the last texts kept are the latest ones.
	for _, r := range slices.Backward(runs) {
		if proto.Equal(shape(r.GetWorkflow()), now) {
			current = append(current, r)
		} else {
			older = append(older, r)
		}
	}
	var text strings.Builder
	fmt.Fprintf(&text, "Ended runs read: %d, folders: %d. Latest first:\n%s",
		len(runs), len(folders), strings.Join(lines, "\n"))
	a.writeVersion(&text, "the current workflow", current, now)
	a.writeVersion(&text, "an older version", older, now)
	return text.String(), nil
}

// shape is what a workflow does: its steps as they are followed and its links, wherever they are drawn.
func shape(w *factoryv1.Workflow) *factoryv1.Workflow {
	w = workflow.Followed(w)
	for _, s := range w.GetSteps() {
		s.Position = nil
		// Claude never receives it.
		s.Note = ""
	}
	slices.SortFunc(w.GetSteps(), func(x, y *factoryv1.Step) int { return strings.Compare(x.GetId(), y.GetId()) })
	slices.SortFunc(w.GetLinks(), func(x, y *factoryv1.Link) int {
		return cmp.Or(strings.Compare(x.GetFrom(), y.GetFrom()), strings.Compare(x.GetOutput(), y.GetOutput()))
	})
	return &factoryv1.Workflow{Steps: w.GetSteps(), Links: w.GetLinks()}
}

// writeVersion writes the figures by step of the runs of one version of a workflow. The lock is held.
func (a *app) writeVersion(text *strings.Builder, version string, runs []*factoryv1.Run, now *factoryv1.Workflow) {
	if len(runs) == 0 {
		return
	}
	fmt.Fprintf(text, "\n\n## Runs of %s: %d", version, len(runs))
	steps := map[string]*stepFigures{}
	var order []string
	for _, r := range runs {
		used, then := a.usageOf(r.GetId()), shape(r.GetWorkflow())
		for _, v := range r.GetVisits() {
			id := v.GetStep()
			f := steps[id]
			if f == nil {
				f = &stepFigures{name: run.Step(r, id).GetName(), outputs: map[string]int{}, failed: map[string]int{}}
				steps[id] = f
				order = append(order, id)
			}
			step := run.Step(r, id)
			f.visit(r, v, step)
			if wentOn(v) {
				f.failures = append(f.failures, a.failedOutputs(r, v, step)...)
				if why := whyNotRun(v); step.GetRunWorkflow() != nil && why != "" {
					f.failures = append(f.failures, shorten(why))
				}
			}
			f.changed = cmp.Or(changedSince(workflow.Step(then, id), workflow.Step(now, id)), f.changed)
			if u, counted := used[id]; counted {
				f.used, f.counted = f.used.plus(u), f.counted+1
				delete(used, id)
			}
		}
	}
	for _, id := range order {
		text.WriteString("\n\n" + steps[id].text(id, len(runs)))
	}
}

// wentOn tells whether a step was left as passed although it had failed.
func wentOn(v *factoryv1.Visit) bool {
	return slices.ContainsFunc(v.GetEntries(), func(e *factoryv1.Entry) bool {
		return e.GetFrom() == factoryv1.From_FROM_SYSTEM &&
			(e.GetText() == run.GoingOn || e.GetText() == run.OutOfAttempts)
	})
}

// failedOutputs reads what the commands that failed wrote: the visit does not hold it once it is passed.
func (a *app) failedOutputs(r *factoryv1.Run, v *factoryv1.Visit, step *factoryv1.Step) []string {
	var outputs []string
	for _, action := range v.GetActions() {
		allowed := slices.ContainsFunc(step.GetCheck().GetCommands(), func(c *factoryv1.Command) bool {
			return c.GetMayFail() && c.GetRun() == action.GetTarget()
		})
		if action.GetOutcome() != factoryv1.Action_OUTCOME_FAILED || allowed {
			continue
		}
		if output, err := a.disk.ReadCopy(r.GetId(), copyOf(action)); err == nil {
			outputs = append(outputs, "`"+shorten(action.GetTarget())+"`:\n"+shorten(string(output)))
		}
	}
	return outputs
}

// whyNotRun is what kept a step from running its workflow.
func whyNotRun(v *factoryv1.Visit) string {
	why := ""
	for _, e := range v.GetEntries() {
		if e.GetFrom() == factoryv1.From_FROM_SYSTEM && e.GetText() != run.GoingOn {
			why = e.GetText()
		}
	}
	return why
}

func (f *stepFigures) visit(r *factoryv1.Run, v *factoryv1.Visit, step *factoryv1.Step) {
	end := cmp.Or(v.GetEndedAt(), r.GetEndedAt())
	f.took += end.AsTime().Sub(v.GetStartedAt().AsTime())
	f.passes++
	switch {
	case wentOn(v):
		f.outputs["fail, gone on anyway"]++
	case v.GetOutput() != "":
		f.outputs[v.GetOutput()]++
	}
	for _, a := range v.GetActions() {
		if a.GetOutcome() == factoryv1.Action_OUTCOME_FAILED {
			f.failed["`"+shorten(a.GetTarget())+"`"]++
		}
	}
	// A check only has a result when it failed.
	if step.GetCheck() != nil && v.GetResult() != "" {
		f.failures = append(f.failures, shorten(v.GetResult()))
	}
	f.listen(v, step)
}

// listen keeps what the developer said, with what was asked when it is an answer.
func (f *stepFigures) listen(v *factoryv1.Visit, step *factoryv1.Step) {
	var before *factoryv1.Entry
	for _, e := range v.GetEntries() {
		switch c := e.GetCommand(); {
		case c != nil && c.GetChoice() != factoryv1.Choice_CHOICE_UNSPECIFIED:
			f.said = append(f.said, shorten(fmt.Sprintf("Asked to run %s: %s", c.GetCommand(),
				strings.ToLower(strings.TrimPrefix(c.GetChoice().String(), "CHOICE_")))))
		case e.GetFrom() == factoryv1.From_FROM_DEVELOPER:
			words := shorten(e.GetText())
			if asked := askedBefore(before, e, step); asked != "" {
				words += fmt.Sprintf(" (asked: %q)", shorten(asked))
			}
			f.said = append(f.said, words)
		}
		before = e
	}
}

// askedBefore is what the developer answers, if anything. A step that keeps coming back or that blocks leaves no question
// in the run.
func askedBefore(before, answer *factoryv1.Entry, step *factoryv1.Step) string {
	switch {
	// An answer is kept at the same moment as what it answers.
	case before.GetFrom() == factoryv1.From_FROM_CLAUDE && proto.Equal(before.GetAt(), answer.GetAt()):
		if c := before.GetCommand(); c != nil {
			return "May I run " + c.GetCommand() + "?"
		}
		return before.GetText()
	case before == nil && (answer.GetText() == run.GoOn || answer.GetText() == run.EndTheRun):
		return "This step keeps coming back. Go on?"
	case before.GetFrom() == factoryv1.From_FROM_SYSTEM &&
		(step.GetCheck() != nil || step.GetRunWorkflow() != nil):
		return "It failed: " + before.GetText() + ". What now?"
	default:
		return ""
	}
}

func (f *stepFigures) text(id string, runs int) string {
	lines := []string{
		fmt.Sprintf("### Step %s %q", id, f.name),
		fmt.Sprintf("- time: %s", inWords(f.took)),
		fmt.Sprintf("- passes: %d", f.passes),
	}
	if len(f.outputs) > 0 {
		lines = append(lines, "- outputs: "+strings.Join(times(f.outputs, len(f.outputs)), ", "))
	}
	if len(f.failed) > 0 {
		lines = append(lines, "- failed: "+strings.Join(times(f.failed, 5), ", "))
	}
	for _, failure := range f.failures[max(0, len(f.failures)-3):] {
		lines = append(lines, "- failure:\n"+failure)
	}
	for _, words := range f.said[max(0, len(f.said)-5):] {
		lines = append(lines, "- developer said: "+words)
	}
	if f.counted > 0 {
		// A small cost keeps two figures, not to read as nothing.
		cost := fmt.Sprintf("%.2f", f.used.Cost)
		if f.used.Cost > 0 && f.used.Cost < 0.01 {
			cost = fmt.Sprintf("%.2g", f.used.Cost)
		}
		lines = append(lines, fmt.Sprintf(
			"- tokens: %d input, %d output, %d cache read, %d cache write; estimated cost $%s; counted on %d of %d runs",
			f.used.Input,
			f.used.Output,
			f.used.CacheRead,
			f.used.CacheWrite,
			cost,
			f.counted,
			runs,
		))
	}
	if f.changed != "" {
		lines = append(lines, "- "+f.changed)
	}
	return strings.Join(lines, "\n")
}

// times lists what happened, the most frequent first.
func times(all map[string]int, most int) []string {
	names := slices.SortedFunc(maps.Keys(all), func(x, y string) int {
		return cmp.Or(all[y]-all[x], strings.Compare(x, y))
	})
	var lines []string
	for _, name := range names[:min(len(names), most)] {
		lines = append(lines, fmt.Sprintf("%s ×%d", name, all[name]))
	}
	return lines
}

// changedSince says whether a step is no longer the one that a run followed.
func changedSince(then, now *factoryv1.Step) string {
	switch {
	case now == nil:
		return "no longer exists in the workflow"
	case !proto.Equal(then, now):
		return "differs from the current step"
	default:
		return ""
	}
}

// shorten keeps the start and the end of a long text: an error is often at its end.
func shorten(text string) string {
	all := []rune(text)
	if len(all) <= longest {
		return text
	}
	return string(all[:head]) + "…" + string(all[len(all)-(longest-head-1):])
}
