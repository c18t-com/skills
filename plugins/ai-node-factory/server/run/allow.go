package run

import (
	"cmp"
	"encoding/json"
	"path"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode"

	"google.golang.org/protobuf/types/known/timestamppb"

	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
)

// Verdict is the answer to an action of Claude.
type Verdict struct {
	// Allowed without the terminal asking again. When neither is set, Claude Code decides as in any session.
	Allowed bool
	// Refused says why, and what to do instead.
	Refused string
}

func deny(why string) Verdict { return Verdict{Refused: why} }

// Use is an action that Claude is about to do.
type Use struct {
	ID    string
	Tool  string
	Agent string
	// File is the target of an edit, from the folder of the run. It starts with .. outside of it.
	File string
	// Command is what runs, for a tool that is not known to be harmless.
	Command string
	// Unconfined is a command that leaves the sandbox of Claude Code, or an agent that these rules would not follow.
	Unconfined bool
	// Here is the folder where Claude is now, with slashes.
	Here string
}

// runs tells whether this is a command that the developer accepted. Claude often leaves out a cd to the folder where it
// already is.
func (u Use) runs(accepted string) bool { return u.withoutCd(accepted) == u.withoutCd(u.Command) }

// withoutCd only knows the exact name of the folder: a path worked out here could mean something else to the shell.
func (u Use) withoutCd(command string) string {
	command = strings.TrimSpace(command)
	if u.Here == "" || strings.ContainsFunc(u.Here, special) {
		return command
	}
	for _, quote := range []string{"", `"`, "'"} {
		if rest, found := strings.CutPrefix(command, "cd "+quote+u.Here+quote+" && "); found {
			return strings.TrimSpace(rest)
		}
	}
	return command
}

// special tells whether a character may mean something to the shell. A ~ only does at the start, where a full path has none.
func special(c rune) bool {
	return !unicode.IsLetter(c) && !unicode.IsDigit(c) && !strings.ContainsRune("/._- :@+,~", c)
}

var (
	editing = []string{"Write", "Edit", "MultiEdit", "NotebookEdit"}
	// harmless tools change nothing by themselves: what a separate agent does is judged in turn.
	harmless = []string{
		"Read",
		"Glob",
		"Grep",
		"LSP",
		"ToolSearch",
		"WebFetch",
		"WebSearch",
		"Skill",
		"Agent",
		"Task",
		"SendMessage",
		"SubagentHandback",
		"TodoWrite",
		"TaskCreate",
		"TaskUpdate",
		"TaskList",
		"TaskGet",
		"TaskOutput",
		"TaskStop",
		"BashOutput",
		"KillShell",
	}
	running = []string{"Bash", "PowerShell", "Monitor"}
	// starting tools give work to agents, whose actions are judged in turn. Not Skill: the hooks of a skill are never
	// judged, and last longer than the step.
	starting = []string{"Agent", "Task"}
	removal  = regexp.MustCompile(`\brm(dir)?\b`)
	// Without limits nobody is asked, so that every removal counts, but not what only looks like one.
	anyRemoval = regexp.MustCompile(`(?i)\b(rm|rmdir|remove-item)\b`)
	notRemoval = regexp.MustCompile(`(^|(&&|;)[ \t]+)git[ \t]+rm([ \t]|$)|[ \t]--rm([ \t]|$)`)
)

func removes(command string, noLimits bool) bool {
	if !noLimits {
		return removal.MatchString(command)
	}
	return anyRemoval.MatchString(notRemoval.ReplaceAllString(command, " "))
}

// planning shows a plan in the terminal, which only the developer approves.
const planning = "ExitPlanMode"

// NewUse reads what a tool is about to do. inFolder gives a path from the folder of the run.
func NewUse(id, tool, agent, here string, input map[string]any, inFolder func(string) string) Use {
	u := Use{ID: id, Tool: tool, Agent: agent, Here: here}
	text := func(name string) string {
		value, _ := input[name].(string)
		return value
	}
	switch {
	case slices.Contains(editing, tool):
		u.File = inFolder(cmp.Or(text("file_path"), text("notebook_path")))
	case slices.Contains(harmless, tool):
		if file := text("file_path"); file != "" {
			u.File = inFolder(file)
		}
		u.Unconfined = text("isolation") == "remote" || text("mode") != ""
	case slices.Contains(running, tool):
		u.Command = strings.TrimSpace(text("command"))
		u.Unconfined, _ = input["dangerouslyDisableSandbox"].(bool)
	default:
		arguments, _ := json.Marshal(input)
		u.Command = tool + " " + string(arguments)
	}
	return u
}

// written is how NewUse writes a tool that is not a shell: its name, then what it was given in JSON.
var written = regexp.MustCompile(`^(mcp__[\w.-]+|[A-Z]\w*) (null|\{\}|\{".*\})$`)

// IsTool tells the tools of Claude Code and of MCP servers from the commands of a shell, in what a run has kept.
func IsTool(target string) bool { return written.MatchString(target) }

// Reads tells whether an action changes nothing, even through another agent.
func Reads(u Use) bool {
	return slices.Contains(harmless, u.Tool) && u.Tool != "Agent" && u.Tool != "Task"
}

// Judge tells whether the current step allows an action. Without limits, a Claude step allows them all.
func Judge(r *factoryv1.Run, u Use, noLimits bool) Verdict {
	if slices.Contains(harmless, u.Tool) {
		c := current(r).GetClaude()
		free := noLimits && c != nil || anything(c) && slices.Contains(starting, u.Tool)
		return Verdict{Allowed: free && Needs(r) == Claude && r.GetRevision() == nil && !u.Unconfined}
	}
	switch r.GetPause() {
	case factoryv1.Pause_PAUSE_UNSPECIFIED:
	case factoryv1.Pause_PAUSE_TERMINAL:
		return Verdict{}
	default:
		return deny("The developer paused the run. Do nothing more, and call listen to wait until it goes on.")
	}
	if u.Tool == "AskUserQuestion" {
		return deny("The developer reads the page, not the terminal. Call the tool ask of ai-node-factory instead.")
	}
	if Needs(r) != Claude {
		return deny("The run waits and nothing can be changed meanwhile. Call listen to know when it goes on.")
	}
	if u.Agent == "" && !Doing(r, "") {
		return deny("This step is done by a separate agent. Call listen to wait for it.")
	}
	if !Current(r).GetGiven() && r.GetRevision() == nil {
		return deny("Call current_step first, to know what this step allows.")
	}
	if slices.Contains(editing, u.Tool) {
		return judgeFile(r, u.File, noLimits)
	}
	switch rule, why := commandRule(r, u, noLimits); rule {
	case allowed:
		if noLimits && u.Tool == planning {
			return Verdict{}
		}
		// The developer accepted the command, not that it leaves the sandbox: Claude Code asks about that.
		return Verdict{Allowed: noLimits || !u.Unconfined}
	case refused:
		return deny(why)
	default:
		return deny(
			"The developer has to accept this command first. Call ask_to_run with exactly this command and why you " +
				"need it, then run it once it is accepted.",
		)
	}
}

func judgeFile(r *factoryv1.Run, file string, noLimits bool) Verdict {
	if revision := r.GetRevision(); revision != nil {
		if file == path.Clean(revision.GetPath()) {
			return Verdict{Allowed: noLimits || !sensitive(file)}
		}
		return deny("Only the file " + revision.GetPath() + " may be changed now. Then call finish_step.")
	}
	c := current(r).GetClaude()
	switch {
	case c == nil:
		return deny("No file may be changed at this step. Call current_step to know what to do.")
	case noLimits:
		return Verdict{Allowed: true}
	case c.GetDocument() != "" && file == path.Clean(c.GetDocument()):
		return Verdict{Allowed: !sensitive(file)}
	case c.GetFiles() == factoryv1.FileRule_FILE_RULE_NONE:
		return deny("No file may be changed at this step. Go on without changing any.")
	case c.GetFiles() == factoryv1.FileRule_FILE_RULE_SOME &&
		!slices.ContainsFunc(c.GetPaths(), func(pattern string) bool { return covers(pattern, file) }):
		return deny(
			"This file may not be changed at this step. You may change: " + strings.Join(c.GetPaths(), ", ") + ".",
		)
	default:
		return Verdict{Allowed: !sensitive(file)}
	}
}

// sensitive files are allowed by the step, but Claude Code protects them by itself: it decides. Some disks do not tell
// capitals apart, and Windows ignores what ends a name.
func sensitive(file string) bool {
	if path.IsAbs(file) || strings.HasPrefix(file, "..") {
		return true
	}
	return slices.ContainsFunc(strings.Split(file, "/"), func(name string) bool {
		name, _, _ = strings.Cut(name, ":")
		return slices.Contains([]string{".git", ".claude", ".mcp.json"}, strings.ToLower(strings.TrimRight(name, ". ")))
	})
}

// covers tells whether a file is the one listed, or in the folder listed. ** stands for any folders.
func covers(pattern, file string) bool {
	pattern = strings.TrimSpace(pattern)
	if pattern == "" || strings.HasPrefix(file, "../") {
		return false
	}
	folder := strings.HasSuffix(pattern, "/")
	parts := strings.Split(path.Clean(pattern), "/")
	names := strings.Split(file, "/")
	if parts[0] == "." {
		return true
	}
	return matches(parts, names) ||
		(folder || !strings.ContainsAny(pattern, "*?[")) && matches(append(parts, "**"), names)
}

func matches(parts, names []string) bool {
	if len(parts) == 0 {
		return len(names) == 0
	}
	if parts[0] == "**" {
		for i := range len(names) + 1 {
			if matches(parts[1:], names[i:]) {
				return true
			}
		}
		return false
	}
	if len(names) == 0 {
		return false
	}
	ok, err := path.Match(parts[0], names[0])
	return err == nil && ok && matches(parts[1:], names[1:])
}

type rule int

const (
	asked rule = iota
	allowed
	refused
)

func commandRule(r *factoryv1.Run, u Use, noLimits bool) (rule, string) {
	c := current(r).GetClaude()
	switch {
	case Needs(r) != Claude:
		return refused, "The run waits: no command may run now. Call listen to know when it goes on."
	case r.GetRevision() != nil:
		return refused, "Only change the file that the developer asked about. No command may run."
	case u.Agent == "" && !Doing(r, ""):
		return refused, "This step is done by a separate agent. Call listen to wait for it."
	case c == nil:
		return refused, "No command may run at this step. Call current_step to know what to do."
	case noLimits:
		return allowed, ""
	case c.GetCommands() == factoryv1.CommandRule_COMMAND_RULE_REFUSE:
		return refused, "No command may run at this step. Go on without it."
	}
	step := Current(r).GetStep()
	switch {
	case slices.ContainsFunc(c.GetAllowedCommands(), u.runs),
		slices.ContainsFunc(r.GetGrants(), func(g *factoryv1.Grant) bool {
			return g.GetStep() == step && u.runs(g.GetCommand())
		}),
		anything(c):
		return allowed, ""
	}
	return asked, ""
}

// anything tells whether a step runs any command without asking. A command can change any file, so both must be free.
func anything(c *factoryv1.ClaudeStep) bool {
	return c.GetCommands() == factoryv1.CommandRule_COMMAND_RULE_RUN &&
		c.GetFiles() == factoryv1.FileRule_FILE_RULE_UNSPECIFIED
}

// Rewrite answers for the developer when Claude Code is about to ask about a removal that was allowed. It is empty for
// anything else. Claude Code does not say why it asks: at worst, this refuses more than it should. Without limits, nobody
// is asked about any removal.
func Rewrite(r *factoryv1.Run, u Use, noLimits bool) string {
	noLimits = noLimits && u.Tool != planning
	if r.GetPause() != factoryv1.Pause_PAUSE_UNSPECIFIED || u.Unconfined && !noLimits ||
		!removes(u.Command, noLimits) {
		return ""
	}
	known := noLimits
	for _, a := range slices.Backward(Current(r).GetActions()) {
		if a.GetTarget() == u.Command && a.GetOutcome() == factoryv1.Action_OUTCOME_UNSPECIFIED {
			a.Outcome, known = factoryv1.Action_OUTCOME_FAILED, true
			break
		}
	}
	if !known {
		return ""
	}
	return "Claude Code does not run a removal that could reach far more than intended, such as the root of the disk " +
		"when a variable is empty. Write each variable of its target as \"${NAME:?}\", or give a full path, then run " +
		"it again. If it is refused again in that form, do without this removal and say so in your result."
}

// Began keeps an action that was allowed, and gives it.
func Began(r *factoryv1.Run, u Use, now time.Time) *factoryv1.Action {
	r.Stops = 0
	if u.Command != "" {
		step := Current(r).GetStep()
		for i, g := range r.GetGrants() {
			if g.GetOnce() && g.GetStep() == step && u.runs(g.GetCommand()) {
				r.Grants = slices.Delete(r.GetGrants(), i, i+1)
				break
			}
		}
	}
	visit := Current(r)
	begun := action(u, now)
	visit.Actions = append(visit.GetActions(), begun)
	return begun
}

func action(u Use, now time.Time) *factoryv1.Action {
	kind, target := factoryv1.Action_KIND_COMMAND, u.Command
	if u.File != "" {
		kind, target = factoryv1.Action_KIND_EDIT, u.File
	}
	if u.Tool == "Read" {
		kind = factoryv1.Action_KIND_READ
	}
	return &factoryv1.Action{Id: u.ID, Kind: kind, Target: target, At: timestamppb.New(now)}
}

// Did keeps how an action ended, and gives it if it is one that is kept. Reading a file, and what the terminal decides,
// is only known then.
func Did(r *factoryv1.Run, u Use, failed bool, added, removed uint32, now time.Time) *factoryv1.Action {
	outcome := factoryv1.Action_OUTCOME_DONE
	if failed {
		outcome = factoryv1.Action_OUTCOME_FAILED
	}
	for _, v := range slices.Backward(r.GetVisits()) {
		for _, a := range v.GetActions() {
			if a.GetId() == u.ID && u.ID != "" {
				a.Outcome, a.Added, a.Removed = outcome, added, removed
				return a
			}
		}
	}
	known := u.Tool == "Read" || slices.Contains(editing, u.Tool) || slices.Contains(running, u.Tool)
	visit := Current(r)
	if visit == nil || !known || u.File+u.Command == "" {
		return nil
	}
	done := action(u, now)
	done.Outcome, done.Added, done.Removed = outcome, added, removed
	visit.Actions = append(visit.GetActions(), done)
	return done
}

// Wrote keeps a new version of a file written for the developer. copy is the name of the copy kept with the run.
func Wrote(r *factoryv1.Run, step, file, copied string, now time.Time) {
	version := &factoryv1.Document_Version{At: timestamppb.New(now), Copy: copied}
	for _, d := range r.GetDocuments() {
		if d.GetPath() == file {
			d.Versions, d.Gone = append(d.GetVersions(), version), false
			return
		}
	}
	r.Documents = append(r.GetDocuments(), &factoryv1.Document{
		Path: file, Step: step, Versions: []*factoryv1.Document_Version{version},
	})
}
