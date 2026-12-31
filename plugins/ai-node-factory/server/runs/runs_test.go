package runs_test

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
	"time"

	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
	"github.com/c18t-com/ai-node-factory/server/runs"
)

func open(t *testing.T, path, owner string) *runs.Folder {
	t.Helper()
	f, err := runs.Open(path, owner)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = f.Close() })
	return f
}

func TestDeletedRunComesBackForADay(t *testing.T) {
	t.Parallel()
	path := t.TempDir()
	first := open(t, path, "first")
	if err := errors.Join(
		first.Save(
			&factoryv1.Run{Id: "r", Request: "Export"},
		),
		first.SaveCopy("r", "1", []byte("one")),
		first.Delete("r"),
	); err != nil {
		t.Fatal(err)
	}
	if _, err := first.Load("r"); !errors.Is(err, runs.ErrNotFound) {
		t.Errorf("got %v; want the run gone", err)
	}
	if err := first.Restore("r"); err != nil {
		t.Fatal(err)
	}
	r, err := first.Load("r")
	copied, errCopy := first.ReadCopy("r", "1")
	if err != nil || errCopy != nil || r.GetRequest() != "Export" || string(copied) != "one" {
		t.Errorf("got %v, %v, %q, %v; want the run and its files back", r, err, copied, errCopy)
	}

	if err := first.Delete("r"); err != nil {
		t.Fatal(err)
	}
	open(t, path, "second")
	if err := first.Restore("r"); err != nil {
		t.Fatalf("deleted today, it does not come back: %v", err)
	}
	if err := first.Delete("r"); err != nil {
		t.Fatal(err)
	}
	old := time.Now().Add(-25 * time.Hour)
	bin, err := filepath.Glob(filepath.Join(path, ".deleted", "*"))
	if err != nil || len(bin) == 0 {
		t.Fatal(bin, err)
	}
	for _, name := range bin {
		if err := os.Chtimes(name, old, old); err != nil {
			t.Fatal(err)
		}
	}
	open(t, path, "third")
	if err := first.Restore("r"); !errors.Is(err, runs.ErrNotFound) {
		t.Errorf("got %v; want what was deleted yesterday gone for good", err)
	}
}

func TestMarkOfAKilledSessionIsRemoved(t *testing.T) {
	t.Parallel()
	path := t.TempDir()
	killed := filepath.Join(path, ".killed.session")
	if err := os.WriteFile(killed, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	living := open(t, path, "living")
	if _, err := os.Stat(killed); err == nil {
		t.Error("the mark is still there")
	}
	if living.Alive("killed") || !open(t, path, "other").Alive("living") {
		t.Error("a killed session is taken for a living one, or the other way round")
	}
}
