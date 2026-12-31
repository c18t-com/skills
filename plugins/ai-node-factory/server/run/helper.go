package run

import (
	"encoding/json"
	"slices"
	"strings"
	"time"

	"google.golang.org/protobuf/types/known/timestamppb"

	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
)

// A sub-agent is kept as the call of the tool Agent, which the versions before can read and figures do not count.
const (
	helperID   = "agent-"
	helperCall = "Agent "
)

type helperInput struct {
	Description string `json:"description"`
}

// KeepHelper writes the line of a sub-agent in the visit that launched it. It is left unfinished until it is done.
func KeepHelper(r *factoryv1.Run, visit, agent, name string, done bool, now time.Time) {
	i := slices.IndexFunc(r.GetVisits(), func(v *factoryv1.Visit) bool { return v.GetId() == visit })
	if i < 0 {
		return
	}
	v := r.GetVisits()[i]
	j := slices.IndexFunc(v.GetActions(), func(a *factoryv1.Action) bool { return a.GetId() == helperID+agent })
	if j < 0 {
		j = len(v.GetActions())
		v.Actions = append(v.GetActions(), &factoryv1.Action{
			Id: helperID + agent, Kind: factoryv1.Action_KIND_COMMAND, At: timestamppb.New(now),
		})
	}
	input, _ := json.Marshal(helperInput{name})
	v.Actions[j].Target, v.Actions[j].Outcome = helperCall+string(input), factoryv1.Action_OUTCOME_UNSPECIFIED
	if done {
		v.Actions[j].Outcome = factoryv1.Action_OUTCOME_DONE
	}
}

// DropHelper removes the line of a sub-agent.
func DropHelper(r *factoryv1.Run, agent string) {
	for _, v := range r.GetVisits() {
		v.Actions = slices.DeleteFunc(
			v.GetActions(),
			func(a *factoryv1.Action) bool { return a.GetId() == helperID+agent },
		)
	}
}

// HelperOf tells whether an action is the line of a sub-agent, and whose.
func HelperOf(a *factoryv1.Action) (agent, name string, ok bool) {
	agent, ok = strings.CutPrefix(a.GetId(), helperID)
	var input helperInput
	written, isCall := strings.CutPrefix(a.GetTarget(), helperCall)
	ok = ok && isCall && json.Unmarshal([]byte(written), &input) == nil
	return agent, input.Description, ok
}
