package main

import (
	"cmp"
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"maps"
	"os"
	"regexp"
	"slices"
	"strings"

	"github.com/modelcontextprotocol/go-sdk/mcp"
	"google.golang.org/protobuf/proto"

	"github.com/c18t-com/ai-node-factory/server/editor"
	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
	"github.com/c18t-com/ai-node-factory/server/library"
	"github.com/c18t-com/ai-node-factory/server/run"
	"github.com/c18t-com/ai-node-factory/server/workflow"
)

// question is a message about a workflow that Claude has to answer.
type question struct {
	message  *factoryv1.Message
	workflow string
	// seen is the workflow when the message was sent: what changes afterwards is the developer's.
	seen *factoryv1.Workflow
	// during is the visit of the run that was going on, which the message does not interrupt.
	during string
	given  bool
	// apart is a question for a separate agent, because the session follows a run.
	apart bool
	// started means that the session knows that it has to start this agent.
	started bool
	agent   string
	// shown is what the session was given with it.
	shown given
	// reminded once, Claude may stop without answering.
	reminded bool
}

// given is what Claude received of a workflow and of its conversation.
type given struct {
	workflow *factoryv1.Workflow
	// messages counts those of the conversation that it has.
	messages int
}

// handing starts the key of a separate agent that answers a message.
const handing = "message-"

const (
	errAnswering run.Refusal = "Claude is still working on your last message."
	errEmpty     run.Refusal = "Write a message first."
)

// askAbout keeps a message until Claude answers it. The lock is held.
func (a *app) askAbout(id string, m *factoryv1.Message) error {
	view, _, err := a.library.Get(id)
	if err != nil {
		return err
	}
	a.questions = append(a.questions, &question{
		message: m, workflow: id, seen: view.Workflow, during: run.Current(a.followed("")).GetId(),
	})
	a.tell()
	return nil
}

func (a *app) questionAbout(id string) *question {
	for _, q := range a.questions {
		if q.workflow == id {
			return q
		}
	}
	return nil
}

func (a *app) sendMessage(id, text, step string) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	if strings.TrimSpace(text) == "" {
		return errEmpty
	}
	if a.questionAbout(id) != nil {
		return errAnswering
	}
	view, _, err := a.library.Get(id)
	if err != nil {
		return err
	}
	m := &factoryv1.Message{Id: rand.Text(), Text: text}
	if about := workflow.Step(view.Workflow, step); about != nil {
		m.Step, m.StepName = step, cmp.Or(about.GetName(), "Untitled")
	}
	if err := a.library.Say(id, m); err != nil {
		return err
	}
	return a.askAbout(id, m)
}

func (a *app) sendAgain(id string) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	said, err := a.library.Conversation(id)
	if err != nil {
		return err
	}
	if a.questionAbout(id) != nil || len(said) == 0 || said[len(said)-1].GetAnswer() {
		return nil
	}
	return a.askAbout(id, said[len(said)-1])
}

const answerStopped = "The developer stopped you before you answered: nothing was changed. Do nothing more about it, and call " +
	"listen to know what comes next."

func (a *app) stopAnswer(id string) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	q := a.questionAbout(id)
	if q == nil {
		return nil
	}
	a.unanswered[id] = q.message.GetId()
	if q.given && (!q.apart || q.agent != "") {
		a.halted[q.agent] = answerStopped
		a.haltHelpers(id, answerStopped)
	}
	return a.drop(func(other *question) bool { return other == q })
}

func (a *app) clearConversation(id string) (int, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.questionAbout(id) != nil {
		return 0, errAnswering
	}
	defer a.tell()
	return a.library.ClearConversation(id)
}

func (a *app) restoreConversation(id string) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	defer a.tell()
	return a.library.RestoreConversation(id)
}

// conversation is what the page shows beside a workflow. The lock is held.
func (a *app) conversation(v library.View) (*factoryv1.Conversation, error) {
	id := v.Workflow.GetId()
	said, err := a.library.Conversation(id)
	if err != nil {
		return nil, err
	}
	q := a.questionAbout(id)
	// The rule of clearConversation.
	c := &factoryv1.Conversation{Messages: said, Suggestions: editor.Suggestions(v.Workflow), CanClear: q == nil}
	if last := len(said) - 1; last >= 0 && said[last].GetId() == a.replies[id].answer {
		c.Suggestions = a.replies[id].texts
	}
	switch {
	case len(said) == 0:
	case said[len(said)-1].GetAnswer():
		c.CanUndo = v.CanUndo && a.answered[id] == v.Version
	case q == nil && a.unanswered[id] == said[len(said)-1].GetId():
		c.Waiting = factoryv1.Waiting_WAITING_STOPPED
	case q == nil:
		c.Waiting = factoryv1.Waiting_WAITING_NOT_ANSWERED
	case q.given:
		c.Waiting = factoryv1.Waiting_WAITING_WORKING
	case a.hears() == factoryv1.Listening_LISTENING_NOT:
		c.Waiting = factoryv1.Waiting_WAITING_NOT_LISTENING
	case !a.interrupts(q):
		c.Waiting = factoryv1.Waiting_WAITING_AFTER_STEP
	default:
		c.Waiting = factoryv1.Waiting_WAITING_WORKING
	}
	return c, nil
}

// interrupts tells whether a question can be given now: a run ends its step first, or waits for something else.
func (a *app) interrupts(q *question) bool {
	r := a.followed("")
	return r == nil || run.Needs(r) != run.Claude || run.Current(r).GetId() != q.during
}

// handOver gives the questions to answer apart from the run that the session follows.
func (a *app) handOver() (texts, ids []string) {
	if a.followed("") == nil {
		return nil, nil
	}
	for _, q := range a.questions {
		if q.given && (!q.apart || q.started || q.agent != "") || !q.given && !a.interrupts(q) {
			continue
		}
		q.given, q.apart = true, true
		key := handing + q.message.GetId()
		ids = append(ids, key)
		texts = append(texts, fmt.Sprintf(
			"The developer wrote about a workflow, beside the run. Start a separate agent with the Agent tool, in the "+
				"background and without a fork, and give it exactly this prompt: %q. Do not answer yourself: go on with "+
				"the run, and call listen if you were waiting for something.", run.AgentPrompt(key),
		))
	}
	return texts, ids
}

// bind gives a question to the separate agent that knows its key.
func (a *app) bind(agent, key string) {
	for _, q := range a.questions {
		if agent != "" && key == handing+q.message.GetId() {
			q.agent, a.belongs[agent] = agent, belonging{id: q.workflow}
		}
	}
}

// received notes that the session knows which agents to start.
func (a *app) received(ids []string) {
	for _, q := range a.questions {
		q.started = q.started || slices.Contains(ids, handing+q.message.GetId())
	}
}

// toAnswer is the question that an agent has to answer now.
func (a *app) toAnswer(agent string) *question {
	for _, q := range a.questions {
		if agent != "" && q.agent == agent || agent == "" && q.given && !q.apart {
			return q
		}
	}
	if agent != "" || a.followed("") != nil || len(a.questions) == 0 {
		return nil
	}
	a.questions[0].given = true
	return a.questions[0]
}

// answering is the question that an agent works on, or helps with.
func (a *app) answering(agent string) *question {
	i := slices.IndexFunc(a.questions, func(q *question) bool {
		if q.apart {
			return agent != "" && q.agent == agent
		}
		follows := slices.ContainsFunc(a.ours, func(r *factoryv1.Run) bool {
			return r.GetWorker() == agent || r.GetFollower() == agent
		})
		return q.given && (agent == "" || !follows)
	})
	if i < 0 {
		return nil
	}
	return a.questions[i]
}

func (a *app) drop(gone func(*question) bool) error {
	a.questions = slices.DeleteFunc(a.questions, gone)
	a.tell()
	return a.mark()
}

// guard decides what may happen while Claude answers: nothing else than the answer.
func (a *app) guard(q *question, h hookInput, use run.Use) (*hookAnswer, error) {
	switch h.Event {
	case "PreToolUse":
		if run.Reads(use) {
			return nil, nil
		}
		return &hookAnswer{Specific: &specificAnswer{
			Event: h.Event, Decision: "deny",
			Reason: "You are answering the developer about a workflow: only this workflow may change, with " +
				"change_workflow. To ask something, call it with your question as the answer. To look at the project, " +
				"use Read, Glob and Grep.",
		}}, nil
	case "Stop", "SubagentStop":
		if h.AgentID != q.agent {
			return nil, nil
		}
		if q.reminded {
			return nil, a.drop(func(other *question) bool { return other == q })
		}
		q.reminded = true
		return &hookAnswer{
			Decision: "block",
			Reason:   "The developer waits for your answer in the page. Call change_workflow with it.",
		}, nil
	}
	return nil, nil
}

type linkInput struct {
	From   string `json:"from"         jsonschema:"The id of a step"`
	Output string `json:"output"       jsonschema:"One of the outputs of this step"`
	To     string `json:"to,omitempty" jsonschema:"The id of the next step, or nothing to remove the link"`
}

type changeWorkflowInput struct {
	caller

	Message  string           `json:"message"            jsonschema:"The id of the message that you answer"`
	Answer   string           `json:"answer"             jsonschema:"What to tell the developer, in their language: what you changed, or your question"`
	Name     string           `json:"name,omitempty"     jsonschema:"A new name for the workflow"`
	Add      []map[string]any `json:"add,omitempty"      jsonschema:"Steps to add, each with an id of your choice"`
	Set      []map[string]any `json:"set,omitempty"      jsonschema:"Steps to change: the id of each, with only the settings that change"`
	Settings map[string]any   `json:"settings,omitempty" jsonschema:"What changes in the settings that every Claude step follows"`
	Remove   []string         `json:"remove,omitempty"   jsonschema:"The ids of the steps to remove"`
	Links    []linkInput      `json:"links,omitempty"    jsonschema:"Links to make. One replaces what the same output led to"`

	Create      bool           `json:"create,omitempty"      jsonschema:"True to fill a new workflow with all this, and leave the open one as it is"`
	Description *string        `json:"description,omitempty" jsonschema:"What the workflow is for"`
	Groups      []editor.Group `json:"groups,omitempty"      jsonschema:"Groups to add or to change: the id of each, with only what changes"`
	Ungroup     []string       `json:"ungroup,omitempty"     jsonschema:"The ids of the groups to undo. Their steps stay"`
	Tidy        bool           `json:"tidy,omitempty"        jsonschema:"True to lay everything out again"`

	Replies []string `json:"replies,omitempty" jsonschema:"Only with proposals of improvements from runs: short replies to offer under the answer, in the language of the developer"`
}

// changes tells whether an answer changes a workflow or makes one.
func (in *changeWorkflowInput) changes() bool {
	return in.Create || in.Tidy || in.Name != "" || in.Description != nil ||
		len(in.Add)+len(in.Set)+len(in.Remove)+len(in.Links)+len(in.Groups)+len(in.Ungroup)+len(in.Settings) > 0
}

// offered are the replies that go with an answer.
type offered struct {
	answer string
	texts  []string
}

func (a *app) changeWorkflow(
	ctx context.Context, req *mcp.CallToolRequest, in changeWorkflowInput,
) (reply, any, error) {
	return a.wait(ctx, req, in.caller, func() error { return a.answer(in) }, a.everything)
}

// answer applies what Claude answers, all or nothing.
func (a *app) answer(in changeWorkflowInput) error {
	i := slices.IndexFunc(a.questions, func(q *question) bool {
		return q.given && q.message.GetId() == in.Message && q.agent == in.Agent
	})
	if i < 0 && slices.Contains(slices.Collect(maps.Values(a.unanswered)), in.Message) {
		return run.Refusal(answerStopped)
	}
	if i < 0 {
		return run.Refusal(fmt.Sprintf("No message %q waits for your answer: nothing was changed.", in.Message))
	}
	if strings.TrimSpace(in.Answer) == "" {
		return run.Refusal("Nothing was changed: the developer needs an answer to read.")
	}
	q := a.questions[i]
	proposes := q.message.GetText() == improveRequest
	if proposes && in.changes() {
		return run.Refusal(
			"Nothing was changed. Propose the improvements first: call change_workflow with your answer " +
				"only, then wait for the developer to say which ones to do.",
		)
	}
	m := &factoryv1.Message{Id: rand.Text(), Answer: true, Text: in.Answer}
	replies := slices.DeleteFunc(in.Replies, func(r string) bool { return strings.TrimSpace(r) == "" })
	if proposes && len(replies) > 0 {
		a.replies[q.workflow] = offered{m.GetId(), replies}
	}
	answer := editor.Answer{
		Name: in.Name, Description: in.Description, Add: in.Add, Set: in.Set, Remove: in.Remove, Settings: in.Settings,
		Groups: in.Groups, Ungroup: in.Ungroup, Tidy: in.Tidy,
	}
	for _, l := range in.Links {
		answer.Links = append(answer.Links, &factoryv1.Link{From: l.From, Output: l.Output, To: l.To})
	}
	delete(a.answered, q.workflow)
	if in.Create {
		link, err := a.create(answer)
		if err != nil {
			return refusedAnswer(err)
		}
		m.Text += "\n\n" + link
		return a.answers(q, m)
	}
	changed := false
	version, err := a.library.EditForClaude(q.workflow, func(w *factoryv1.Workflow) (err error) {
		old := proto.CloneOf(w)
		m.Changes, err = answer.Apply(w, q.seen)
		changed = !proto.Equal(old, w)
		m.Commands = newCommands(old, w)
		return err
	})
	if errors.Is(err, library.ErrNotFound) {
		return errors.Join(a.drop(func(other *question) bool { return other == q }),
			run.Refusal("The developer deleted this workflow: there is nothing left to do."))
	}
	if err != nil {
		return refusedAnswer(err)
	}
	if changed {
		a.answered[q.workflow] = version
	}
	return a.answers(q, m)
}

func refusedAnswer(err error) error {
	if refusal, ok := errors.AsType[workflow.Refusal](err); ok {
		return run.Refusal("Nothing was changed. " + string(refusal) + " Correct it, then call change_workflow again.")
	}
	return err
}

func (a *app) answers(q *question, m *factoryv1.Message) error {
	if err := a.library.Say(q.workflow, m); err != nil {
		return err
	}
	// The answer proves that the session received it, unless a compaction took it away since.
	if !q.apart && a.remembers() {
		said, err := a.library.Conversation(q.workflow)
		if err != nil {
			return err
		}
		// Another session may have written meanwhile: its messages are then given, with this answer.
		if len(said) == q.shown.messages+1 {
			q.shown.messages++
		}
		a.known[q.workflow] = q.shown
	}
	return a.drop(func(other *question) bool { return other == q })
}

// remembers tells whether the session still has what it was given about workflows.
func (a *app) remembers() bool {
	_, err := os.Stat(knownPath(a.home, a.session))
	return err == nil
}

// create adds a workflow drawn by Claude, whose commands wait to be accepted like those of a file. It gives a link to it.
func (a *app) create(answer editor.Answer) (string, error) {
	name := strings.Join(strings.Fields(answer.Name), " ")
	if name == "" {
		return "", workflow.Refusal("A new workflow needs a name.")
	}
	w := &factoryv1.Workflow{Steps: []*factoryv1.Step{
		{
			Id:       "start",
			Name:     "Start",
			Position: &factoryv1.Point{},
			Kind:     &factoryv1.Step_Start{Start: &factoryv1.Start{}},
		},
	}}
	if _, err := answer.Apply(w, proto.CloneOf(w)); err != nil {
		return "", err
	}
	file, err := workflow.Encode(w)
	if err != nil {
		return "", err
	}
	id, err := a.library.Import(file)
	if err != nil {
		return "", err
	}
	return "[" + markup.ReplaceAllString(name, `\$0`) + "](/workflows/" + id + ")", nil
}

// markup is what may mean something in Markdown.
var markup = regexp.MustCompile("[!-/:-@\\[-`{-~]")
