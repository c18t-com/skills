package run_test

import (
	"slices"
	"strings"
	"testing"
	"time"

	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
	"github.com/c18t-com/ai-node-factory/server/run"
)

var now = time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC)

// at starts a run whose first step is the one given, and gives this step to Claude.
func at(s *factoryv1.Step) *factoryv1.Run {
	s.Id, s.Name = "a", "Step a"
	w := &factoryv1.Workflow{
		Steps: []*factoryv1.Step{
			{Id: "start", Kind: &factoryv1.Step_Start{Start: &factoryv1.Start{}}}, s,
			{Id: "end", Kind: &factoryv1.Step_End{End: &factoryv1.End{}}},
		},
		Links: []*factoryv1.Link{{From: "start", Output: "out", To: "a"}},
	}
	for _, output := range []string{"out", "small", "big", "approved", "changes"} {
		w.Links = append(w.GetLinks(), &factoryv1.Link{From: "a", Output: output, To: "end"})
	}
	r := run.Start(w, "Export the orders", "/project", now)
	run.Begin(r, now)
	run.Give(r, false)
	return r
}

func claude(set func(*factoryv1.ClaudeStep)) *factoryv1.Run {
	c := &factoryv1.ClaudeStep{Instructions: "Do it."}
	if set != nil {
		set(c)
	}
	return at(&factoryv1.Step{Kind: &factoryv1.Step_Claude{Claude: c}})
}

func fork(set func(*factoryv1.Intersection)) *factoryv1.Run {
	i := &factoryv1.Intersection{Paths: []*factoryv1.Path{{Id: "small", Name: "Small"}, {Id: "big", Name: "Big"}}}
	if set != nil {
		set(i)
	}
	return at(&factoryv1.Step{Kind: &factoryv1.Step_Intersection{Intersection: i}})
}

func asking(t *testing.T, r *factoryv1.Run) *factoryv1.Run {
	t.Helper()
	if _, err := run.AskQuestion(r, "", "Which format?", nil, now); err != nil {
		t.Fatal(err)
	}
	return r
}

func ended() *factoryv1.Run {
	r := claude(nil)
	run.End(r, now)
	return r
}

func wrote(r *factoryv1.Run) *factoryv1.Run {
	run.Wrote(r, "a", "report.md", "copy", now)
	return r
}

// judged says why an action is refused, or else whether it runs at once or is left to Claude Code.
func judged(r *factoryv1.Run, tool string, input map[string]any) string {
	v := run.Judge(r, run.NewUse("1", tool, "", "/project", input, func(file string) string { return file }), false)
	switch {
	case v.Refused != "":
		return v.Refused
	case v.Allowed:
		return "allowed"
	default:
		return "left to Claude Code"
	}
}

func TestJudge(t *testing.T) {
	t.Parallel()
	bash := map[string]any{"command": "npm test"}
	write := map[string]any{"file_path": "src/a.ts"}
	none := claude(func(c *factoryv1.ClaudeStep) { c.Commands = factoryv1.CommandRule_COMMAND_RULE_REFUSE })
	some := func(patterns ...string) *factoryv1.Run {
		return claude(func(c *factoryv1.ClaudeStep) {
			c.Files, c.Paths = factoryv1.FileRule_FILE_RULE_SOME, patterns
		})
	}
	revised := wrote(claude(nil))
	revised.Visits[len(revised.GetVisits())-1].Step = "end"
	if err := run.Revise(revised, "report.md", "Shorter", now); err != nil {
		t.Fatal(err)
	}
	free := func(c *factoryv1.ClaudeStep) { c.Commands = factoryv1.CommandRule_COMMAND_RULE_RUN }
	revising := wrote(claude(free))
	revising.Revision = &factoryv1.Revision{Id: "change-1", Path: "report.md"}
	paused := claude(nil)
	run.PauseRun(paused, factoryv1.Pause_PAUSE_PAGE)
	inTerminal := claude(nil)
	run.PauseRun(inTerminal, factoryv1.Pause_PAUSE_TERMINAL)
	for name, c := range map[string]struct {
		run   *factoryv1.Run
		tool  string
		input map[string]any
		want  string
	}{
		"reading":                             {paused, "Read", write, "left to Claude Code"},
		"a run paused from the page":          {paused, "Bash", bash, "paused the run"},
		"a run paused in the terminal":        {inTerminal, "Bash", bash, "left to Claude Code"},
		"an agent at a free step":             {claude(free), "Agent", nil, "allowed"},
		"an agent while a file is changed":    {revising, "Agent", nil, "left to Claude Code"},
		"a skill at a free step":              {claude(free), "Skill", nil, "left to Claude Code"},
		"a page of the web at a free step":    {claude(free), "WebFetch", nil, "left to Claude Code"},
		"the report of an agent":              {none, "SubagentHandback", nil, "left to Claude Code"},
		"a report by a tool of a server":      {none, "mcp__x__SubagentHandback", nil, "No command may run"},
		"a report in another case":            {none, "subagenthandback", nil, "No command may run"},
		"a report with a longer name":         {none, "SubagentHandback2", nil, "No command may run"},
		"a question in the terminal":          {claude(nil), "AskUserQuestion", nil, "Call the tool ask"},
		"a file at an intersection":           {fork(nil), "Write", write, "No file may be changed at this step"},
		"a command at an intersection":        {fork(nil), "Bash", bash, "No command may run at this step"},
		"a command while a file is changed":   {revised, "Bash", bash, "Only change the file"},
		"another file while one is changed":   {revised, "Write", write, "Only the file report.md"},
		"the file to change":                  {revised, "Write", map[string]any{"file_path": "report.md"}, "allowed"},
		"a file listed":                       {some("src/*.ts"), "Write", write, "allowed"},
		"a file in a folder listed":           {some("src"), "Write", write, "allowed"},
		"every file listed":                   {some("."), "Write", write, "allowed"},
		"an empty line in the list":           {some(" "), "Write", write, "may not be changed"},
		"a file deeper than the one listed":   {some("src/a.ts/*"), "Write", write, "may not be changed"},
		"a file above the one listed":         {some("**/b.ts"), "Write", write, "may not be changed"},
		"a pattern that cannot be understood": {some("src/[.ts"), "Write", write, "may not be changed"},
	} {
		t.Run(name, func(t *testing.T) {
			if got := judged(c.run, c.tool, c.input); !strings.Contains(got, c.want) {
				t.Errorf("got %q; want %q", got, c.want)
			}
		})
	}
}

func TestRewrite(t *testing.T) {
	t.Parallel()
	const risky = "rm -rf $T/*"
	use := func(id, command string) run.Use { return run.Use{ID: id, Tool: "Bash", Command: command} }
	unconfined := use("", risky)
	unconfined.Unconfined = true
	for name, c := range map[string]struct {
		change func(*factoryv1.Run)
		use    run.Use
		want   bool
	}{
		"a removal that was allowed":  {func(*factoryv1.Run) {}, use("", risky), true},
		"another removal":             {func(*factoryv1.Run) {}, use("", "rm -rf ~"), false},
		"one that leaves the sandbox": {func(*factoryv1.Run) {}, unconfined, false},
		"one that has already ended": {
			func(r *factoryv1.Run) { run.Did(r, use("1", risky), false, 0, 0, now) }, use("", risky), false,
		},
		"a run paused meanwhile": {
			func(r *factoryv1.Run) { run.PauseRun(r, factoryv1.Pause_PAUSE_TERMINAL) }, use("", risky), false,
		},
	} {
		t.Run(name, func(t *testing.T) {
			r := claude(nil)
			run.Began(r, use("1", risky), now)
			c.change(r)
			if got := run.Rewrite(r, c.use, false); (got != "") != c.want {
				t.Errorf("got %q; want an answer: %v", got, c.want)
			}
		})
	}
}

func TestRefusals(t *testing.T) {
	t.Parallel()
	question := func(r *factoryv1.Run, text string) error {
		_, err := run.AskQuestion(r, "", text, nil, now)
		return err
	}
	command := func(r *factoryv1.Run, text, why string) error {
		_, err := run.AskCommand(r, "", text, why, false, now)
		return err
	}
	answer := func(r *factoryv1.Run, a *factoryv1.Answer) error {
		a.Ask = r.GetAsks()[0].GetId()
		return run.Answer(r, a, now)
	}
	wants := func(rule factoryv1.CommandRule) *factoryv1.Run {
		return claude(func(c *factoryv1.ClaudeStep) { c.Commands = rule })
	}
	requested := func() *factoryv1.Run {
		r := claude(nil)
		if err := command(r, "npm test", "To check"); err != nil {
			t.Fatal(err)
		}
		return r
	}
	hesitating := func() *factoryv1.Run {
		r := fork(nil)
		if err := run.Choose(r, "a", run.Choice{Reason: "Unsure"}, now); err != nil {
			t.Fatal(err)
		}
		return r
	}
	revising := wrote(claude(nil))
	revising.Revision = &factoryv1.Revision{Id: "change-1", Path: "report.md"}
	for name, c := range map[string]struct {
		got  error
		want string
	}{
		"a question once the run has ended": {question(ended(), "Which?"), "No step is in progress"},
		"an empty question":                 {question(claude(nil), " "), "The question is empty"},
		"a command that may already run":    {command(wants(factoryv1.CommandRule_COMMAND_RULE_RUN), "ls", "x"), "already run"},
		"a command that may never run":      {command(wants(factoryv1.CommandRule_COMMAND_RULE_REFUSE), "ls", "x"), "Go on without it"},
		"a command without a reason":        {command(claude(nil), "ls", " "), "why you need this command"},
		"a command while the developer is asked": {
			command(asking(t, claude(nil)), "ls", "x"), "The run waits",
		},
		"a command while a separate agent works": {
			command(claude(func(c *factoryv1.ClaudeStep) { c.Effort = factoryv1.Effort_EFFORT_HIGH }), "ls", "x"),
			"done by a separate agent",
		},
		"an empty answer to a question":   {answer(asking(t, claude(nil)), &factoryv1.Answer{Text: " "}), "The answer is empty"},
		"an empty answer to a command":    {answer(requested(), &factoryv1.Answer{}), "The answer is empty"},
		"an empty answer to a hesitation": {answer(hesitating(), &factoryv1.Answer{}), "The answer is empty"},
		"a path that does not exist": {
			answer(hesitating(), &factoryv1.Answer{Choice: factoryv1.Choice_CHOICE_PATH, Path: "none"}), "does not exist",
		},
		"a message to a run that has ended":  {run.Tell(ended(), "Hello", now), "does not listen any more"},
		"an empty message":                   {run.Tell(claude(nil), " ", now), "The message is empty"},
		"another path once the run is over":  {run.Reconsider(ended(), "x", now), "This run has ended"},
		"another path where there is none":   {run.Reconsider(claude(nil), "x", now), "no choice to change"},
		"a file changed after the end":       {run.Revise(ended(), "report.md", "Shorter", now), "This run has ended"},
		"a file that Claude did not write":   {run.Revise(claude(nil), "report.md", "Shorter", now), "not written during this run"},
		"a change that says nothing":         {run.Revise(wrote(claude(nil)), "report.md", " ", now), "Say what to change"},
		"a file changed during another one":  {run.Revise(revising, "report.md", "Shorter", now), "already changing a file"},
		"an intersection finished as a step": {run.Finish(fork(nil), "a", "Done", nil, false, now), "not finished with finish_step"},
		"a path chosen at a step":            {run.Choose(claude(nil), "a", run.Choice{Path: "small"}, now), "no path to choose"},
		"a path chosen without a reason":     {run.Choose(fork(nil), "a", run.Choice{Path: "small", Sure: true}, now), "the reason of your choice"},
		"another step chosen from":           {run.Choose(fork(nil), "b", run.Choice{Path: "small"}, now), "not the current step"},
	} {
		t.Run(name, func(t *testing.T) {
			if c.got == nil || !strings.Contains(c.got.Error(), c.want) {
				t.Errorf("got %v; want %q", c.got, c.want)
			}
		})
	}
}

func TestChangesRequestedWithoutAWord(t *testing.T) {
	t.Parallel()
	r := at(&factoryv1.Step{Kind: &factoryv1.Step_Approval{Approval: &factoryv1.Approval{}}})
	ask := r.GetAsks()[0].GetId()
	if err := run.Answer(r, &factoryv1.Answer{Ask: ask}, now); err != nil {
		t.Fatal(err)
	}
	entries := r.GetVisits()[1].GetEntries()
	if got := entries[len(entries)-1].GetText(); got != "Changes requested" {
		t.Errorf("the conversation says %q", got)
	}
}

func TestStateOfAGroup(t *testing.T) {
	t.Parallel()
	r := claude(nil)
	r.Workflow.Groups = []*factoryv1.Group{
		{Id: "working", Steps: []string{"end", "a"}},
		{Id: "later", Steps: []string{"end"}},
	}
	states := run.StepStates(r, factoryv1.RunState_RUN_STATE_WORKING)
	if states["working"] != factoryv1.StepState_STEP_STATE_WORKING ||
		states["later"] != factoryv1.StepState_STEP_STATE_TO_DO {
		t.Errorf("got %v; want each group in the state of the step that matters most", states)
	}
}

// The page shows the run going through this link.
func TestLatestLink(t *testing.T) {
	// start > a > check > b > end, and the check leads back to a when it fails.
	build := func(folded ...string) *factoryv1.Run {
		claude := func(id string) *factoryv1.Step {
			return &factoryv1.Step{
				Id:   id,
				Kind: &factoryv1.Step_Claude{Claude: &factoryv1.ClaudeStep{Instructions: "Do it."}},
			}
		}
		w := &factoryv1.Workflow{
			Steps: []*factoryv1.Step{
				{Id: "start", Kind: &factoryv1.Step_Start{Start: &factoryv1.Start{}}},
				claude("a"), claude("check"), claude("b"),
				{Id: "end", Kind: &factoryv1.Step_End{End: &factoryv1.End{}}},
			},
			Links: []*factoryv1.Link{
				{From: "start", Output: "out", To: "a"},
				{From: "a", Output: "out", To: "check"},
				{From: "check", Output: "fail", To: "a"},
				{From: "check", Output: "pass", To: "b"},
				{From: "b", Output: "out", To: "end"},
			},
		}
		if len(folded) > 0 {
			w.Groups = []*factoryv1.Group{{Id: "g", Steps: folded, Folded: true}}
		}
		return &factoryv1.Run{Workflow: w}
	}
	cases := []struct {
		name   string
		folded []string
		// Steps with the output they left by.
		visits []string
		want   []string
	}{
		{"nowhere yet", nil, nil, nil},
		{"on the first step", nil, []string{"start."}, nil},
		{"after a step", nil, []string{"start.out", "a."}, []string{"start.out"}},
		{
			"on the second pass of a loop",
			nil,
			[]string{"a.out", "check.fail", "a.out", "check.fail", "a."},
			[]string{"check.fail"},
		},
		{"into a folded group", []string{"check", "b"}, []string{"a.out", "check."}, []string{"a.out"}},
		{"out of a folded group", []string{"a", "check"}, []string{"check.pass", "b."}, []string{"check.pass"}},
		{"inside a folded group", []string{"a", "check"}, []string{"a.out", "check."}, nil},
		{"back without a link", nil, []string{"check.pass", "b.", "check."}, nil},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			r := build(c.folded...)
			for _, v := range c.visits {
				step, output, _ := strings.Cut(v, ".")
				r.Visits = append(r.GetVisits(), &factoryv1.Visit{Step: step, Output: output})
			}
			var got []string
			for _, l := range run.Drawing(r).GetLinks() {
				if l.GetLatest() {
					got = append(got, l.GetId())
				}
			}
			if !slices.Equal(got, c.want) {
				t.Errorf("got %v; want %v", got, c.want)
			}
		})
	}
}

func TestEndedTwice(t *testing.T) {
	t.Parallel()
	r := ended()
	before := r.GetEndedAt()
	run.End(r, now.Add(time.Hour))
	if r.GetEndedAt() != before {
		t.Error("the end of the run has moved")
	}
}

func TestSeparateAgentTakenOver(t *testing.T) {
	t.Parallel()
	r := claude(func(c *factoryv1.ClaudeStep) { c.Effort = factoryv1.Effort_EFFORT_HIGH })
	r.Worker = "gone"
	run.PauseRun(r, factoryv1.Pause_PAUSE_TERMINAL)
	run.Resume(r)
	texts, _ := run.Collect(r, "")
	if r.GetWorker() != "" || !strings.Contains(strings.Join(texts, "\n"), "the effort high") {
		t.Errorf("got the agent %q and %q; want the step given to another agent, once", r.GetWorker(), texts)
	}
}

func TestHistoryOfActions(t *testing.T) {
	t.Parallel()
	r := claude(nil)
	run.Began(r, run.Use{ID: "1", Tool: "Bash", Command: "npm test"}, now)
	run.Began(r, run.Use{ID: "2", Tool: "Bash", Command: "npm run lint"}, now)
	run.Did(r, run.Use{ID: "2", Tool: "Bash", Command: "npm run lint"}, true, 0, 0, now)
	run.Did(r, run.Use{ID: "3", Tool: "Read", File: "src/cart.ts"}, false, 0, 0, now)
	// A folder searched is not a file read. A change that the step did not judge was made from the terminal.
	run.Did(r, run.Use{ID: "4", Tool: "Read"}, false, 0, 0, now)
	run.Did(r, run.Use{ID: "5", Tool: "Write", File: "src/order.ts"}, false, 0, 0, now)
	// The tools of the plugin are not commands.
	run.Did(
		r,
		run.Use{ID: "7", Tool: "mcp__ai-node-factory__listen", Command: "mcp__ai-node-factory__listen {}"},
		false,
		0,
		0,
		now,
	)
	var got []string
	for _, a := range run.Current(r).GetActions() {
		got = append(got, a.GetKind().String()+" "+a.GetTarget()+" "+a.GetOutcome().String())
	}
	want := []string{
		"KIND_COMMAND npm test OUTCOME_UNSPECIFIED",
		"KIND_COMMAND npm run lint OUTCOME_FAILED",
		"KIND_READ src/cart.ts OUTCOME_DONE",
		"KIND_EDIT src/order.ts OUTCOME_DONE",
	}
	if !slices.Equal(got, want) {
		t.Errorf("got %q; want %q", got, want)
	}
	// Before the first step, there is nowhere to keep it.
	run.Did(&factoryv1.Run{}, run.Use{ID: "6", Tool: "Read", File: "src/cart.ts"}, false, 0, 0, now)
}

func TestWhatAStepIsGiven(t *testing.T) {
	t.Parallel()
	separate := claude(func(c *factoryv1.ClaudeStep) { c.Effort = factoryv1.Effort_EFFORT_HIGH })
	looking := func(at factoryv1.Source) *factoryv1.Run {
		return fork(func(i *factoryv1.Intersection) { i.LooksAt = []factoryv1.Source{at} })
	}
	for name, c := range map[string]struct {
		run       *factoryv1.Run
		has, lack string
	}{
		"a separate agent has the results, not the steps without one": {separate, "Three files to change", "### Step a"},
		"an intersection that looks at the request": {
			looking(factoryv1.Source_SOURCE_REQUEST), "Export the orders", "Three files to change",
		},
		"an intersection that looks at the result": {
			looking(factoryv1.Source_SOURCE_PREVIOUS_RESULT), "Three files to change", "Export the orders",
		},
	} {
		t.Run(name, func(t *testing.T) {
			c.run.GetVisits()[0].Result = "Three files to change"
			got := run.Give(c.run, false)
			if !strings.Contains(got, c.has) || strings.Contains(got, c.lack) {
				t.Errorf("got %q; want %q in it, not %q", got, c.has, c.lack)
			}
		})
	}
}
