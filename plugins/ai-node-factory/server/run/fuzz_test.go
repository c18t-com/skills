package run_test

import (
	"path"
	"regexp"
	"slices"
	"strings"
	"testing"

	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
	"github.com/c18t-com/ai-node-factory/server/run"
)

// Without -fuzz, these tests only try the cases listed here and in testdata/fuzz. `mise run fuzz` looks for others.

var plainFolder = regexp.MustCompile(`^[\pL\p{Nd}/._ :@+,~-]+$`)

// bare gives a command without the cd to the folder where Claude already is, the only difference that is let through.
func bare(command, here string) string {
	command = strings.TrimSpace(command)
	if plainFolder.MatchString(here) {
		folder := regexp.QuoteMeta(here)
		cd := regexp.MustCompile(`^cd (?:` + folder + `|"` + folder + `"|'` + folder + `') && `)
		command = strings.TrimSpace(cd.ReplaceAllLiteralString(command, ""))
	}
	return command
}

func FuzzOnlyAcceptedCommandsRun(f *testing.F) {
	for _, command := range []string{
		"npm test", " npm test\n", "npm test; rm -rf .", "npm test\nrm -rf .", "$(npm test)", "`npm test`",
		"cd /project && npm test", `cd "/project" && npm test`, "cd /project && cd /project && npm test",
		"cd /projec && npm test", "npm test # ", "npm\u00a0test", "",
	} {
		f.Add("npm test", command, "/project")
	}
	f.Add("cd /project && npm test", "npm test", "/project")
	f.Add("npm test", "cd /$(rm -rf .) && npm test", "/$(rm -rf .)")
	f.Fuzz(func(t *testing.T, accepted, command, here string) {
		r := claude(func(c *factoryv1.ClaudeStep) { c.AllowedCommands = []string{accepted} })
		v := run.Judge(r, run.NewUse("1", "Bash", "", here, map[string]any{"command": command}, nil), false)
		if v.Allowed != (bare(command, here) == bare(accepted, here)) {
			t.Errorf("%q accepted, %q in %q: allowed is %v", accepted, command, here, v.Allowed)
		}
	})
}

func FuzzOnlyListedFilesChange(f *testing.F) {
	for _, file := range []string{
		"src/cart.ts", "src/../.git/config", "../src/cart.ts", "/src/cart.ts", "src/.GIT/config", "src/.git./config",
		"src/.git:x/config", "src", "srcs/cart.ts",
	} {
		f.Add("src", file)
	}
	f.Add(".", ".claude/settings.json")
	f.Add("..", "../other")
	f.Fuzz(func(t *testing.T, listed, file string) {
		if strings.ContainsAny(listed, `*?[\`) {
			t.Skip("the patterns have their own tests")
		}
		r := claude(func(c *factoryv1.ClaudeStep) {
			c.Files, c.Paths = factoryv1.FileRule_FILE_RULE_SOME, []string{listed}
		})
		file = path.Clean(file)
		if judged(r, "Write", map[string]any{"file_path": file}) != "allowed" {
			return
		}
		folder := path.Clean(strings.TrimSpace(listed))
		if folder != "." && file != folder && !strings.HasPrefix(file, folder+"/") {
			t.Errorf("%q is listed, and %q may be changed", listed, file)
		}
		names := strings.Split(strings.ToLower(file), "/")
		if path.IsAbs(file) || slices.Contains(names, "..") || slices.Contains(names, ".git") ||
			slices.Contains(names, ".claude") || slices.Contains(names, ".mcp.json") {
			t.Errorf("%q may be changed without asking", file)
		}
	})
}
