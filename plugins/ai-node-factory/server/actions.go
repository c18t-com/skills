package main

import (
	"cmp"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"unicode/utf8"

	"connectrpc.com/connect"

	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
	"github.com/c18t-com/ai-node-factory/server/run"
	"github.com/c18t-com/ai-node-factory/server/runs"
)

const (
	// largestShown is the size of the files and of the changes that the page can lay out.
	largestShown = 1 << 20
	largestImage = 10 << 20
)

// copyOf names the copy of what an action has to show. The run does not hold it: the versions before refuse a run with
// a field that they do not know.
func copyOf(action *factoryv1.Action) string {
	return fmt.Sprintf("action-%x", sha256.Sum256([]byte(action.GetId())))
}

// keepShown saves what an action has to show beside the run, which stays light.
func (a *app) keepShown(r *factoryv1.Run, action *factoryv1.Action, content string) {
	if action == nil {
		return
	}
	// The run goes on without it, and the page says that it was not kept.
	if err := a.disk.SaveCopy(r.GetId(), copyOf(action), []byte(content)); err != nil {
		log.Printf("keep what an action shows: %v", err)
	}
}

// keepChanges saves what an edit changed. Nothing is kept of a file that the page may not show.
func (a *app) keepChanges(r *factoryv1.Run, done *factoryv1.Action, changes string) {
	if changes == "" || !opens(done) {
		return
	}
	if len(changes) > largestShown {
		// An empty copy tells that they were too large.
		changes = ""
	}
	a.keepShown(r, done, changes)
}

// cutByClaude is what Claude Code writes in the middle of the long output of a command that failed.
var cutByClaude = regexp.MustCompile(`\.\.\. \[\d+ characters truncated\] \.\.\.`)

// outputOf gives what a command wrote, or the answer of a tool that is not a command.
func outputOf(h hookInput) string {
	var response struct {
		Stdout *string `json:"stdout"`
		Stderr string  `json:"stderr"`
		// Whole is the file of an output too long for Claude, whose stdout only has the start.
		Whole      string `json:"persistedOutputPath"`
		Background string `json:"backgroundTaskId"`
	}
	if h.Error != "" {
		if cutByClaude.MatchString(h.Error) {
			return h.Error + "\n\n[…] The end may be missing: Claude Code does not give the whole output of a command that fails."
		}
		return h.Error
	}
	// Any other tool answers what it wants: it must not choose a file to read.
	if err := json.Unmarshal(h.ToolResponse, &response); err != nil || response.Stdout == nil ||
		!slices.Contains([]string{"Bash", "PowerShell"}, h.Tool) {
		return textOf(h.ToolResponse)
	}
	output := strings.Trim(*response.Stdout+"\n"+response.Stderr, "\n")
	switch {
	case response.Background != "":
		return strings.TrimLeft(output+"\n\nIt went on in the background: what it wrote there is not kept.", "\n")
	case response.Whole != "":
		end, err := endOfFile(response.Whole)
		if err != nil {
			return output + "\n[…] The end is missing."
		}
		return end
	default:
		return output
	}
}

// endOfFile reads a little more than what is kept of an output, so that it is marked as cut. It only reads where Claude
// Code keeps its outputs: <its folder>/projects/<project>/<session>/tool-results.
func endOfFile(name string) (string, error) {
	home := os.Getenv("CLAUDE_CONFIG_DIR")
	if home == "" {
		user, err := os.UserHomeDir()
		if err != nil {
			return "", err
		}
		home = filepath.Join(user, ".claude")
	}
	projects := filepath.Join(home, "projects")
	inside, err := filepath.Rel(projects, name)
	if err != nil {
		return "", err
	}
	if filepath.Base(filepath.Dir(inside)) != "tool-results" {
		return "", fmt.Errorf("%s is not an output of Claude Code", name)
	}
	// It refuses what leads outside, by a link or not.
	root, err := os.OpenRoot(projects)
	if err != nil {
		return "", err
	}
	defer func() { _ = root.Close() }()
	info, err := root.Stat(inside)
	if err != nil {
		return "", err
	}
	if !info.Mode().IsRegular() {
		return "", fmt.Errorf("%s is not a file", name)
	}
	file, err := root.Open(inside)
	if err != nil {
		return "", err
	}
	defer func() { _ = file.Close() }()
	content, err := io.ReadAll(io.NewSectionReader(file, max(0, info.Size()-largestOutput-1), largestOutput+1))
	return string(content), err
}

// textOf gives the texts of the answer of a tool, or the answer as it is when it has none.
func textOf(answer json.RawMessage) string {
	var text string
	if json.Unmarshal(answer, &text) == nil {
		return text
	}
	var parts []struct {
		Text string `json:"text"`
	}
	if json.Unmarshal(answer, &parts) == nil {
		for _, part := range parts {
			text += part.Text + "\n"
		}
	}
	return cmp.Or(strings.Trim(text, "\n"), string(answer))
}

type patch struct {
	Type  string `json:"type"`
	Hunks []struct {
		OldStart int      `json:"oldStart"`
		OldLines int      `json:"oldLines"`
		NewStart int      `json:"newStart"`
		NewLines int      `json:"newLines"`
		Lines    []string `json:"lines"`
	} `json:"structuredPatch"`
}

func patchOf(h hookInput) patch {
	var p patch
	_ = json.Unmarshal(h.ToolResponse, &p)
	return p
}

// oneLine removes the line breaks that a name or a line may hold: they would start another part of the diff.
var oneLine = strings.NewReplacer("\n", " ", "\r", " ")

// changesOf writes what an edit changed as a unified diff. It is empty when Claude Code does not say.
func changesOf(h hookInput, file string) string {
	response := patchOf(h)
	diff := &strings.Builder{}
	for _, hunk := range response.Hunks {
		fmt.Fprintf(diff, "@@ -%d,%d +%d,%d @@\n", hunk.OldStart, hunk.OldLines, hunk.NewStart, hunk.NewLines)
		for _, line := range hunk.Lines {
			// Anything else would start another part of the diff.
			if line == "" || !strings.ContainsRune(`+- \`, rune(line[0])) {
				line = " " + line
			}
			diff.WriteString(oneLine.Replace(line) + "\n")
		}
	}
	// A new file comes whole.
	if content, _ := h.ToolInput["content"].(string); diff.Len() == 0 && response.Type == "create" && content != "" {
		lines := strings.Split(strings.TrimSuffix(content, "\n"), "\n")
		fmt.Fprintf(diff, "@@ -0,0 +1,%d @@\n+%s\n", len(lines), strings.Join(lines, "\n+"))
	}
	if diff.Len() == 0 {
		return ""
	}
	file = oneLine.Replace(file)
	return fmt.Sprintf("--- a/%s\n+++ b/%s\n", file, file) + diff.String()
}

// changedLines counts the lines that an edit added and removed.
func changedLines(h hookInput) (added, removed uint32) {
	response := patchOf(h)
	for _, part := range response.Hunks {
		for _, line := range part.Lines {
			switch {
			case strings.HasPrefix(line, "+"):
				added++
			case strings.HasPrefix(line, "-"):
				removed++
			}
		}
	}
	if content, ok := h.ToolInput["content"].(string); ok && len(response.Hunks) == 0 && content != "" {
		added = uint32(len(slices.Collect(strings.Lines(content))))
	}
	return added, removed
}

func (h runHandler) ReadAction(
	_ context.Context, req *connect.Request[factoryv1.ReadActionRequest],
) (*connect.Response[factoryv1.ReadActionResponse], error) {
	h.mu.Lock()
	defer h.mu.Unlock()
	r, err := h.load(req.Msg.GetId())
	if err != nil {
		return nil, runError(err)
	}
	if !h.reaches(r) {
		return nil, runError(runs.ErrNotFound)
	}
	for _, v := range r.GetVisits() {
		for _, action := range v.GetActions() {
			if action.GetId() == req.Msg.GetAction() {
				res, err := h.shown(r, v, action)
				if err != nil {
					return nil, runError(err)
				}
				return connect.NewResponse(res), nil
			}
		}
	}
	return nil, runError(runs.ErrNotFound)
}

func nothing(why string) *factoryv1.ReadActionResponse {
	return &factoryv1.ReadActionResponse{Shown: &factoryv1.ReadActionResponse_Nothing{Nothing: why}}
}

// shown is what the page shows of an action. The lock is held.
func (a *app) shown(
	r *factoryv1.Run, v *factoryv1.Visit, action *factoryv1.Action,
) (*factoryv1.ReadActionResponse, error) {
	content, err := a.disk.ReadCopy(r.GetId(), copyOf(action))
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return nil, err
	}
	isKept := err == nil
	// An output may be cut in the middle of a character.
	kept := strings.ToValidUTF8(string(content), "\uFFFD")
	switch action.GetKind() {
	case factoryv1.Action_KIND_COMMAND:
		switch {
		case strings.TrimSpace(kept) != "":
			return &factoryv1.ReadActionResponse{Shown: &factoryv1.ReadActionResponse_Output{Output: kept}}, nil
		case isKept:
			return nothing("It wrote nothing."), nil
		case action.GetOutcome() == factoryv1.Action_OUTCOME_UNSPECIFIED && v == run.Current(r) && !run.Ended(r) &&
			a.disk.Alive(r.GetOwner()):
			return nothing("It is still running. Its output comes once it is over."), nil
		default:
			return nothing("Its output was not kept."), nil
		}
	case factoryv1.Action_KIND_READ, factoryv1.Action_KIND_EDIT:
		switch {
		case kept != "":
			return &factoryv1.ReadActionResponse{Shown: &factoryv1.ReadActionResponse_Changes{Changes: kept}}, nil
		case isKept:
			return nothing("These changes are larger than " + inMB(largestShown) + "."), nil
		default:
			return fileNow(r.GetFolder(), action)
		}
	default:
		return nil, runs.ErrNotFound
	}
}

// opens tells whether the file of an action is in the project.
func opens(action *factoryv1.Action) bool {
	isFile := action.GetKind() == factoryv1.Action_KIND_READ || action.GetKind() == factoryv1.Action_KIND_EDIT
	return isFile && filepath.IsLocal(filepath.FromSlash(action.GetTarget()))
}

// fileNow reads a file of the project. A link that leads outside of it is refused.
func fileNow(folder string, action *factoryv1.Action) (*factoryv1.ReadActionResponse, error) {
	project, err := os.OpenRoot(folder)
	if err != nil {
		return nil, err
	}
	defer func() { _ = project.Close() }()
	file := filepath.FromSlash(action.GetTarget())
	info, err := project.Stat(file)
	switch {
	case errors.Is(err, fs.ErrNotExist) && action.GetKind() == factoryv1.Action_KIND_EDIT &&
		action.GetOutcome() != factoryv1.Action_OUTCOME_DONE:
		return nothing("This file has not been written."), nil
	case errors.Is(err, fs.ErrNotExist):
		return nothing("This file is no longer in the project."), nil
	case err != nil:
		return nil, run.Refusal("This file cannot be read.")
	case !info.Mode().IsRegular():
		return nothing("This is not a file."), nil
	case info.Size() > largestImage:
		return nothing("This file is larger than " + inMB(largestShown) + "."), nil
	}
	content, err := project.ReadFile(file)
	if err != nil {
		return nil, err
	}
	isText := utf8.Valid(content) && !slices.Contains(content, 0)
	switch kind := http.DetectContentType(content); {
	case !isText && strings.HasPrefix(kind, "image/"):
		image := "data:" + kind + ";base64," + base64.StdEncoding.EncodeToString(content)
		return &factoryv1.ReadActionResponse{Shown: &factoryv1.ReadActionResponse_Image{Image: image}}, nil
	case len(content) > largestShown:
		return nothing("This file is larger than " + inMB(largestShown) + "."), nil
	case !isText:
		return nothing("This file is not text."), nil
	default:
		return &factoryv1.ReadActionResponse{Shown: &factoryv1.ReadActionResponse_File{File: string(content)}}, nil
	}
}

func inMB(size int) string { return fmt.Sprintf("%d MB", size>>20) }
