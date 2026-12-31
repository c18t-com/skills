package main

import (
	"cmp"
	"encoding/json"
	"errors"
	"maps"
	"net/http"
	"path"
	"path/filepath"
	"slices"
	"strings"
	"time"

	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
	"github.com/c18t-com/ai-node-factory/server/run"
)

// forOurs only lets through the programs that read the secret in the files of the developer: hooks and other sessions.
func (a *app) forOurs(do http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		secret, _ := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		if !same(secret, a.site.hookSecret) {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		do(w, r)
	}
}

// hook answers the hooks of the session, which only ask while a run is in progress.
func (a *app) hook(w http.ResponseWriter, r *http.Request) {
	var h hookInput
	if err := json.NewDecoder(r.Body).Decode(&h); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	// First: what the agent works for is forgotten as it ends.
	counted := a.countHeld(h)
	said, err := a.decide(h)
	if err = errors.Join(counted, err); err == nil {
		err = a.helped(h, said)
	}
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	if said != nil {
		_ = json.NewEncoder(w).Encode(said)
	}
}

// begun is where an action of Claude began, and which agent does it.
type begun struct{ run, agent string }

// belonging is the run or the workflow that an agent works for.
type belonging struct {
	id     string
	unsure bool
}

// haltHelpers holds the agents that worked for a run or for a workflow message, each until it ends its own turn: they may
// outlast the turn of the session.
func (a *app) haltHelpers(of, why string) {
	for agent, home := range a.belongs {
		if home.id == of {
			a.halted[agent] = why
		}
	}
}

// letGoOn frees the agents that were stopped, once they have ended their turn or the developer talks to them.
func (a *app) letGoOn(h hookInput) {
	switch {
	case h.Event == "Interrupt", h.Event == "UserPromptSubmit" && byDeveloper(h.Prompt):
		clear(a.halted)
	case h.Event == "Stop", h.Event == "SubagentStop":
		delete(a.halted, h.AgentID)
		if a.answering(h.AgentID) == nil {
			delete(a.belongs, h.AgentID)
			delete(a.working, h.AgentID)
		}
	}
}

// notice keeps what an agent works for, the first time that it does something.
func (a *app) notice(h hookInput, q *question, r *factoryv1.Run) {
	_, known := a.belongs[h.AgentID]
	switch {
	case h.AgentID == "" || known || h.Event != "PreToolUse":
	case q != nil:
		a.belongs[h.AgentID] = belonging{id: q.workflow}
	case r != nil:
		a.belongs[h.AgentID] = belonging{id: r.GetId(), unsure: a.unsure(r, h.AgentID)}
	}
}

// unsure tells whether an agent that was not named may help another run, which goes on beside this one.
func (a *app) unsure(r *factoryv1.Run, agent string) bool {
	return agent != r.GetWorker() && agent != r.GetFollower() &&
		slices.ContainsFunc(a.ours, func(other *factoryv1.Run) bool {
			return other.GetAlone() && !run.Ended(other) && a.first(other) != a.first(r)
		})
}

func (a *app) decide(h hookInput) (*hookAnswer, error) {
	a.letGoOn(h)
	if h.Event == "Interrupt" || h.Event == "Stop" || h.Event == "SubagentStop" {
		// Whoever stops does nothing any more, even what it never said the end of.
		maps.DeleteFunc(a.doing, func(_ string, b begun) bool { return h.Event == "Interrupt" || b.agent == h.AgentID })
		a.tell()
		if err := a.mark(); err != nil {
			return nil, err
		}
	}
	if h.Event == "Interrupt" || h.Event == "UserPromptSubmit" && byDeveloper(h.Prompt) {
		// What the session was answering is over. An interruption also ends its agents.
		if err := a.drop(
			func(q *question) bool { return q.given && (!q.apart || h.Event == "Interrupt") },
		); err != nil {
			return nil, err
		}
	}
	r := a.followed(h.AgentID)
	use := run.NewUse(
		h.ToolUseID,
		h.Tool,
		h.AgentID,
		filepath.ToSlash(h.Folder),
		h.ToolInput,
		func(file string) string {
			return inFolder(cmp.Or(r.GetFolder(), a.folder), file)
		},
	)
	ends := h.Event == "PostToolUse" || h.Event == "PostToolUseFailure"
	// The run where the action began may have ended meanwhile.
	if began := a.find(a.doing[use.ID].run); ends && began != nil {
		return a.did(began, use, h)
	}
	q := a.answering(h.AgentID)
	a.notice(h, q, r)
	why := a.halted[h.AgentID]
	if why == "" && q == nil && r == nil {
		// It may help the session with what was stopped.
		why = a.halted[""]
	}
	if why != "" && h.Event == "PreToolUse" && !run.Reads(use) {
		return &hookAnswer{Specific: &specificAnswer{Event: h.Event, Decision: "deny", Reason: why}}, nil
	}
	if q != nil {
		return a.guard(q, h, use)
	}
	if r == nil {
		return nil, nil
	}
	if ends {
		return a.did(r, use, h)
	}
	switch h.Event {
	case "UserPromptSubmit":
		if !byDeveloper(h.Prompt) {
			return nil, nil
		}
		return nil, a.changeLocked(r.GetId(), func(r *factoryv1.Run) error {
			run.PauseRun(r, factoryv1.Pause_PAUSE_TERMINAL)
			return nil
		})
	case "Interrupt":
		return nil, a.changeLocked(r.GetId(), func(r *factoryv1.Run) error {
			run.PauseRun(r, factoryv1.Pause_PAUSE_TERMINAL)
			return nil
		})
	case "PermissionRequest":
		return a.permission(r, use)
	case "Stop", "SubagentStop":
		return a.stopped(r, h)
	case "PreToolUse":
		return a.judge(r, use)
	}
	return nil, nil
}

// byDeveloper leaves aside what Claude Code and the plugin submit, and the start of the skill.
func byDeveloper(prompt string) bool {
	prompt = strings.TrimSpace(prompt)
	automatic := []string{"<task-notification", "<agent-message", wakeUp, "/ai-node-factory"}
	return !slices.ContainsFunc(automatic, func(start string) bool { return strings.HasPrefix(prompt, start) })
}

func (a *app) stopped(r *factoryv1.Run, h hookInput) (*hookAnswer, error) {
	// Any other agent may stop: those of the step are only helped by it.
	if h.AgentID != "" && h.AgentID != r.GetWorker() && h.AgentID != r.GetFollower() || !run.Doing(r, h.AgentID) {
		return nil, nil
	}
	back := ""
	err := a.changeLocked(r.GetId(), func(r *factoryv1.Run) error {
		back = run.Stopped(r, time.Now())
		return nil
	})
	if err != nil || back == "" {
		return nil, err
	}
	return &hookAnswer{Decision: "block", Reason: back}, nil
}

// permission is called when Claude Code is about to ask in the terminal.
func (a *app) permission(r *factoryv1.Run, use run.Use) (*hookAnswer, error) {
	noLimits, instead := a.unlimited(r, use.Agent), ""
	if err := a.changeLocked(r.GetId(), func(r *factoryv1.Run) error {
		instead = run.Rewrite(r, use, noLimits)
		return nil
	}); err != nil {
		return nil, err
	}
	if instead == "" && noLimits && run.Judge(r, use, noLimits).Allowed {
		return &hookAnswer{Specific: &specificAnswer{
			Event: "PermissionRequest", Answer: &permissionAnswer{Behavior: "allow"},
		}}, nil
	}
	if instead == "" {
		a.inTerminal[r.GetId()] = strings.TrimSpace(use.Command + use.File)
		a.tell()
		return nil, nil
	}
	// The action that began does not happen.
	if one := a.helper(use.Agent); one != nil {
		one.last = nil
		a.tell()
	}
	return &hookAnswer{Specific: &specificAnswer{
		Event: "PermissionRequest", Answer: &permissionAnswer{Behavior: "deny", Message: instead},
	}}, nil
}

func (a *app) judge(r *factoryv1.Run, use run.Use) (*hookAnswer, error) {
	verdict := run.Judge(r, use, a.unlimited(r, use.Agent))
	delete(a.inTerminal, r.GetId())
	if verdict.Refused == "" && use.ID != "" {
		a.doing[use.ID] = begun{run: r.GetId(), agent: use.Agent}
	}
	specific := &specificAnswer{Event: "PreToolUse"}
	switch {
	case verdict.Refused != "":
		specific.Decision, specific.Reason = "deny", verdict.Refused
	case verdict.Allowed || use.File != "" && use.Tool != "Read":
		if verdict.Allowed {
			specific.Decision = "allow"
		}
		if r.GetPause() != factoryv1.Pause_PAUSE_UNSPECIFIED {
			return nil, nil
		}
		if use.File == "" && use.Command == "" {
			break
		}
		var begins *factoryv1.Action
		if err := a.changeLocked(r.GetId(), func(r *factoryv1.Run) error {
			begins = run.Began(r, use, time.Now())
			return nil
		}); err != nil {
			return nil, err
		}
		a.acted(use.Agent, begins)
	default:
		return nil, nil
	}
	return &hookAnswer{Specific: specific}, nil
}

func (a *app) did(r *factoryv1.Run, use run.Use, h hookInput) (*hookAnswer, error) {
	delete(a.inTerminal, r.GetId())
	inRun := a.doing[use.ID].run == r.GetId()
	delete(a.doing, use.ID)
	added, removed := changedLines(h)
	var done *factoryv1.Action
	err := a.changeLocked(r.GetId(), func(r *factoryv1.Run) error {
		failed := h.Event == "PostToolUseFailure"
		// What began before the run is not its work.
		if inRun || use.Tool == "Read" {
			done = run.Did(r, use, failed, added, removed, time.Now())
		}
		switch done.GetKind() {
		case factoryv1.Action_KIND_COMMAND:
			a.keepShown(r, done, string(endOf([]byte(outputOf(h)))))
		case factoryv1.Action_KIND_EDIT:
			if !failed {
				a.keepChanges(r, done, changesOf(h, use.File))
			}
		default:
		}
		if use.File == "" || use.Tool == "Read" {
			return nil
		}
		for _, s := range r.GetWorkflow().GetSteps() {
			if document := s.GetClaude().GetDocument(); document != "" && path.Clean(document) == use.File {
				a.keepVersion(r, s.GetId(), document)
				return nil
			}
		}
		for _, d := range r.GetDocuments() {
			if d.GetPath() == use.File {
				a.keepVersion(r, d.GetStep(), use.File)
				return nil
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	a.acted(use.Agent, done)
	// What the developer wrote meanwhile reaches Claude with the result of its action.
	texts, err := a.mail(h.AgentID)
	if err != nil || texts == "" {
		return nil, err
	}
	a.tell()
	return &hookAnswer{Specific: &specificAnswer{Event: h.Event, Context: texts}}, nil
}
