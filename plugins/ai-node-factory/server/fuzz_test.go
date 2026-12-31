package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// FuzzRepository gives any .git file to a folder: it only makes it share the runs of another one as a worktree of it.
func FuzzRepository(f *testing.F) {
	for _, link := range []string{
		"gitdir: /code/shop/.git/worktrees/fix\n", "gitdir: ../shop/.bare/worktrees/fix", "gitdir: ../.git/modules/lib\n",
		"gitdir: worktrees/fix", "gitdir: /worktrees/fix", "gitdir:", "",
	} {
		f.Add(link)
	}
	folder := followLinks(f.TempDir())
	f.Fuzz(func(t *testing.T, link string) {
		if err := os.WriteFile(filepath.Join(folder, ".git"), []byte(link), 0o600); err != nil {
			t.Fatal(err)
		}
		repository := repositoryOf(folder)
		if !filepath.IsAbs(repository) || repository != filepath.Clean(repository) {
			t.Errorf("got %q, which no folder of a run can be compared with", repository)
		}
		if repository != folder && !strings.Contains(link, "worktrees") {
			t.Errorf("got the runs of %q, though the folder is not a worktree", repository)
		}
		if name, _ := placeOf(folder); name == "" {
			t.Error("the session has no name")
		}
	})
}
