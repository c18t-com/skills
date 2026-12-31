package main

import (
	"fmt"
	"os"
	"slices"
	"strings"

	"google.golang.org/protobuf/proto"

	"github.com/c18t-com/ai-node-factory/server/canvas"
	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
	"github.com/c18t-com/ai-node-factory/server/workflow"
)

// format tells Claude how the steps are written. A test checks that no setting is missing.
const format = `Each step has an id, a name, maybe a note for the people who read the workflow, maybe a position, and exactly one kind with its settings. Leave out the settings that are not needed.

- "start": {"mentions": [what a request should mention]}. There is exactly one, already there.
- "claude": Claude does something. Output: out.
  - "instructions": what to do, written to Claude.
  - "conditions": [conditions to meet before moving on]
  - "document": the path of a file that this step writes for the developer to read
  - "noQuestions": true to never ask the developer, false to allow it
  - "commands": "COMMAND_RULE_RUN" to run any command without asking, "COMMAND_RULE_REFUSE" for none, "COMMAND_RULE_ASK" to ask for each one
  - "allowedCommands": [commands that never need asking]
  - "files": "FILE_RULE_SOME" for those in "paths" only, "FILE_RULE_NONE" for none, "FILE_RULE_ANY" for any
  - "paths": [files and folders that may change]
  - "model": "MODEL_OPUS", "MODEL_SONNET", "MODEL_HAIKU", or "MODEL_SESSION" for the one of the session
  - "effort": "EFFORT_LOW", "EFFORT_MEDIUM", "EFFORT_HIGH", or "EFFORT_SESSION" for the one of the session
  - "freshMemory": true to start with the last result only, for example to review with a fresh eye, false to keep the whole conversation
  - "skills": [names of skills to use]
- "check": commands decide, without Claude. Outputs: pass, fail. The failure usually leads back to the step that fixes it.
  - "commands": [{"name", "run": the command, "folder", "mayFail": true when its failure does not count, "minutes": time limit}]
  - "order": "ORDER_ALL" to run them all, "ORDER_TOGETHER" for all at the same time. They stop at the first failure otherwise.
  - "attempts": how many failures before asking the developer, 3 by default
  - "goOnAnyway": true to go on after the last attempt instead of asking
  - "fullOutput": true to give the whole output to Claude
- "intersection": Claude chooses a path. Its outputs are the ids of its paths.
  - "paths": [{"id", "name", "condition": when to take it}], two or more
  - "doubt": "DOUBT_CLOSEST" to take the closest path when Claude hesitates, "DOUBT_ALWAYS_ASK" to always ask. The developer is asked only in doubt otherwise.
  - "strict": true when several clues must agree
  - "fallback": the id of the path taken when no condition fits
  - "advice": what applies to every path
  - "looksAt": ["SOURCE_REQUEST", "SOURCE_PREVIOUS_RESULT", "SOURCE_FILES"]
- "approval": the run stops until the developer approves. Outputs: approved, changes. Changes usually lead back to the step to do again.
  - "message": what the developer has to look at
  - "shows": ["SHOWN_SUMMARY", "SHOWN_FILES", "SHOWN_PREVIEW"]
  - "checklist": [points to tick before approving]
  - "needsReason": true to ask why
- "runWorkflow": {"workflowId", "request": empty for the current one, "doNotWait": true to go on at once}. Output: out.
- "end": {"report": what the final report contains}. No output. There can be several.

The "settings" of the workflow are written like those of a Claude step, without instructions, conditions nor document. Every Claude step follows them, except for what it sets itself. Commands and skills add up. Without any, Claude asks before each command, may change any file, may ask questions, and works with the model, the effort and the memory of the session. When a wish is about every step, change them with settings, not each step.

Every output leads to one step, and every step can be reached from the start.

A step that changes its kind keeps its id, its name, its place and what leads to it. Link its new outputs.

- "position": {"x", "y"} is the top left corner of a step, y going down. Leave it out unless the message is about where things are: a new step is placed by itself. To lay everything out again, use tidy instead.
- "groups": a group is a frame drawn around its steps, 24 away from them and 68 above. Each has an "id", a "name", its "steps", and is "folded" or not. A step is in one group at most.`

// questionText is what Claude receives with a message about a workflow: everything, or only what the session does not
// have yet.
func (a *app) questionText(q *question) (string, error) {
	view, _, err := a.library.Get(q.workflow)
	if err != nil {
		return "", err
	}
	said, err := a.library.Conversation(q.workflow)
	if err != nil {
		return "", err
	}
	shown := proto.CloneOf(view.Workflow)
	shown.Id = ""
	for _, g := range shown.GetGroups() {
		g.Box, g.Moved, g.MovedBy = nil, nil, 0
	}
	var sizes []string
	for _, s := range shown.GetSteps() {
		width, height := canvas.Size(s)
		sizes = append(sizes, fmt.Sprintf("- %s: %v by %v", s.GetId(), width, height))
	}
	if !a.remembers() {
		clear(a.known)
	}
	// A separate agent starts without anything.
	var before given
	guided := !q.apart && len(a.known) > 0
	if !q.apart {
		a.noteReceived(q.workflow, said)
		before = a.known[q.workflow]
		q.shown = given{workflow: proto.CloneOf(shown), messages: len(said)}
		if err := os.WriteFile(knownPath(a.home, a.session), nil, 0o600); err != nil {
			return "", err
		}
	}
	leaveOut(shown, before.workflow)
	now, err := workflow.Encode(shown)
	if err != nil {
		return "", err
	}
	var text strings.Builder
	part := func(title, content string) { fmt.Fprintf(&text, "## %s\n\n%s\n\n", title, content) }
	text.WriteString("# The developer writes about a workflow\n\nThey see it in the page, not in the terminal. " +
		"Answer by calling change_workflow with message: " + q.message.GetId() + ".\n\n")
	part("Message", q.message.GetText())
	if step := q.message.GetStep(); step != "" {
		part("What it is about", fmt.Sprintf("The step %q, whose id is %s.", q.message.GetStepName(), step))
	}
	last := max(0, len(said)-1)
	if earlier := said[min(before.messages, last):last]; len(earlier) > 0 {
		var lines []string
		for _, m := range earlier {
			who := "Developer"
			if m.GetAnswer() {
				who = "You"
			}
			lines = append(lines, who+": "+m.GetText())
		}
		part("Said before", strings.Join(lines, "\n\n"))
	}
	part("The workflow now", "```json\n"+string(now)+"\n```")
	if title, content := alreadyHeld(before, q.apart); title != "" {
		part(title, content)
	}
	part("Width and height of each step on the canvas", strings.Join(sizes, "\n"))
	if others := a.others(q.workflow); others != "" {
		part("Other workflows that a step can run", others)
	}
	if q.message.GetText() == improveRequest {
		figures, err := a.runFigures(view.Workflow)
		if err != nil {
			return "", err
		}
		part("The last runs of this workflow", figures)
		part("How to answer", howToImprove)
	}
	if guided {
		part("How steps are written, and rules", "The same as with the first message about a workflow in this session.")
		return strings.TrimSpace(text.String()), nil
	}
	part("How steps are written", format)
	part(
		"Rules",
		`- Change only what the message asks for. Everything that you do not name stays as it is, the developer may have written it.
- When you are not sure what they want, change nothing: call change_workflow with your question as the answer.
- Tests, lint and builds are checks: read the project to find their commands. Without any, let a Claude step do it and say so.
- When you add a step between two others, link both sides. When you remove one, link what is around it.
- When the message asks for another workflow, use create with a name: everything you give fills a new workflow that only has a start, whose id is start. The open one stays as it is, and the page adds a link to the new one after your answer. One answer makes one new workflow or changes the open one, never both: do the first part, then say what to ask you next.
- Do not change any file nor run any command: only this workflow may change, or a new one.
- Keep the answer to one or two sentences, in the language of the message. The page lists the steps that changed, but not the groups nor the places: say what you did to them.`,
	)
	return strings.TrimSpace(text.String()), nil
}

// noteReceived notes the conversation that the session receives now. One that was cleared or brought back since the last
// time has to be given whole again.
func (a *app) noteReceived(id string, said []*factoryv1.Message) {
	// The conversation has at least the message asked, unless another session cleared it since.
	first := ""
	if len(said) > 0 {
		first = said[0].GetId()
	}
	last, received := a.firsts[id]
	a.firsts[id] = first
	// Set to 0, so that a message that gets no answer does not leave the old count, which would skip new messages.
	if known, ok := a.known[id]; received && last != first && ok {
		known.messages = 0
		a.known[id] = known
	}
}

// alreadyHeld is the part about what the session has from before, if there is anything to say.
func alreadyHeld(before given, apart bool) (title, content string) {
	note := "The messages said before that one are left out."
	// Given the whole conversation, the session may still hold one that was cleared: what it was told about it is lost with
	// a compaction or a restart.
	if !apart && before.messages == 0 {
		note = "Only the messages given here count: disregard any other you received before about this workflow."
	}
	if before.workflow != nil {
		return "What you already have", "A step with only an id, a name and a position has the same settings as when " +
			"you last received it, earlier in this session. " + note
	}
	if !apart {
		return "Earlier messages", note
	}
	return "", ""
}

// leaveOut keeps only the id, the name and the place of the steps that are as they were.
func leaveOut(now, before *factoryv1.Workflow) {
	for i, s := range now.GetSteps() {
		old := proto.CloneOf(workflow.Step(before, s.GetId()))
		if old == nil {
			continue
		}
		old.Position = s.GetPosition()
		if proto.Equal(old, s) {
			now.Steps[i] = &factoryv1.Step{Id: s.GetId(), Name: s.GetName(), Position: s.GetPosition()}
		}
	}
}

func (a *app) others(id string) string {
	all, _, err := a.library.List()
	if err != nil {
		return ""
	}
	var lines []string
	for _, v := range all {
		if v.Workflow.GetId() != id && len(v.Problems) == 0 {
			lines = append(lines, fmt.Sprintf("- %s: %q", v.Workflow.GetId(), v.Workflow.GetName()))
		}
	}
	return strings.Join(lines, "\n")
}

// newCommands gives what a change lets run without asking.
func newCommands(before, now *factoryv1.Workflow) (all []string) {
	old := workflow.Commands(before)
	for _, c := range workflow.Commands(now) {
		if c.Free && !slices.Contains(old, c) && !slices.Contains(all, c.Text) {
			all = append(all, c.Text)
		}
	}
	return all
}
