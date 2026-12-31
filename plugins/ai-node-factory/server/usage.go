package main

import (
	"cmp"
	"context"
	"encoding/json"
	"slices"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
	"github.com/c18t-com/ai-node-factory/server/run"
)

// countUsage is called by the module of the plugin after each request of Claude, never by Claude itself.
const countUsage = "count_usage"

// usageFile is kept in the folder of a run, apart from its file: the versions before refuse a field they do not know.
const usageFile = "usage"

// usage is what requests of Claude used. Cost is in dollars.
type usage struct {
	Input      int     `json:"input_tokens"`
	Output     int     `json:"output_tokens"`
	CacheRead  int     `json:"cache_read_input_tokens"`
	CacheWrite int     `json:"cache_creation_input_tokens"`
	Cost       float64 `json:"cost"`
}

func (u usage) plus(more usage) usage {
	return usage{
		u.Input + more.Input, u.Output + more.Output, u.CacheRead + more.CacheRead, u.CacheWrite + more.CacheWrite,
		u.Cost + more.Cost,
	}
}

// worked is the step that a separate agent was given: its last request comes once the run has left it.
type worked struct {
	run, step string
}

type countUsageInput struct {
	caller
	// Its cost is what the session has spent so far, not the one of the request.
	usage
}

// countUsage does not call meet: a request of an agent that was stopped must not free it.
func (a *app) countUsage(_ context.Context, _ *mcp.CallToolRequest, in countUsageInput) (reply, any, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	// The first total of a session only tells where it starts.
	if in.Session != a.metered {
		a.metered, a.spent = in.Session, in.Cost
	}
	used := in.usage
	used.Cost = max(0, in.Cost-a.spent)
	a.spent += used.Cost

	// The first request of an agent comes before its first tool use, which tells what it works for.
	if a.unplaced(in.Agent) {
		a.held[in.Agent] = a.held[in.Agent].plus(used)
		return answer("Kept.")
	}
	used = used.plus(a.held[in.Agent])
	delete(a.held, in.Agent)
	if err := a.count(in.Agent, used); err != nil {
		return nil, nil, err
	}
	return answer("Counted.")
}

// countHeld counts what was kept aside of an agent that never used a tool, as it ends.
func (a *app) countHeld(h hookInput) error {
	used, held := a.held[h.AgentID]
	if !held || h.Event != "SubagentStop" {
		return nil
	}
	delete(a.held, h.AgentID)
	return a.count(h.AgentID, used)
}

// named tells whether a run has this agent follow it or do its step.
func (a *app) named(agent string) bool {
	return slices.ContainsFunc(a.ours, func(r *factoryv1.Run) bool {
		return r.GetWorker() == agent || r.GetFollower() == agent
	})
}

// unplaced tells whether it is too early to know where to count what an agent used.
func (a *app) unplaced(agent string) bool {
	if _, working := a.working[agent]; agent == "" || working || a.named(agent) {
		return false
	}
	home, known := a.belongs[agent]
	// An agent may still be about to say that it follows a run, or that it answers a message.
	return !known || home.unsure || slices.ContainsFunc(a.ours, func(r *factoryv1.Run) bool {
		return r.GetAlone() && !run.Ended(r) && r.GetFollower() == ""
	}) || slices.ContainsFunc(a.questions, func(q *question) bool { return q.apart && q.agent == "" })
}

// count adds what an agent, or the session itself, used to the step that it works on. The lock is held.
func (a *app) count(agent string, used usage) error {
	r := a.followed(agent)
	// What it was noticed with may be older than the run that named it.
	named := r != nil && agent != "" && (r.GetWorker() == agent || r.GetFollower() == agent)
	if home, known := a.belongs[agent]; known && !named {
		r = a.find(home.id)
	}
	if r != nil && agent != "" && r.GetWorker() == agent {
		a.working[agent] = worked{r.GetId(), run.Current(r).GetStep()}
	}
	given, isWorker := a.working[agent]
	if isWorker {
		r = a.find(given.run)
	}
	// The last request of an agent may come after its step finished the run.
	over := r == nil || run.Needs(r) == run.Nobody && (!isWorker || !run.Ended(r) || r.GetStopped())
	if over || a.answering(agent) != nil {
		return nil
	}
	steps := a.usageOf(r.GetId())
	step := cmp.Or(given.step, run.Current(r).GetStep())
	steps[step] = steps[step].plus(used)
	content, err := json.Marshal(steps)
	if err != nil {
		return err
	}
	return a.disk.SaveCopy(r.GetId(), usageFile, content)
}

// usageOf gives what each step of a run used. A missing or damaged file gives nothing.
func (a *app) usageOf(id string) map[string]usage {
	var steps map[string]usage
	content, err := a.disk.ReadCopy(id, usageFile)
	// A file that says null gives no map to write in.
	if err != nil || json.Unmarshal(content, &steps) != nil || steps == nil {
		return map[string]usage{}
	}
	return steps
}
