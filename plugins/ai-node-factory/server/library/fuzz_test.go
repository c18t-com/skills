package library_test

import (
	"errors"
	"os"
	"slices"
	"testing"

	"google.golang.org/protobuf/proto"

	"github.com/c18t-com/ai-node-factory/server/library"
	"github.com/c18t-com/ai-node-factory/server/workflow"
)

// FuzzImport gives any file to the page: it is refused with a sentence, or kept as it is without any of its commands
// being accepted.
func FuzzImport(f *testing.F) {
	complete, err := os.ReadFile("../workflow/testdata/complete.json")
	if err != nil {
		f.Fatal(err)
	}
	f.Add(complete)
	f.Add([]byte(`{"name":"","steps":[{"id":"s","start":{}}],"links":[]}`))
	f.Add(
		[]byte(`{"name":"","steps":[{"id":"s","start":{}},{"id":"c","check":{"commands":[{"run":"ls"}]}}],"links":[]}`),
	)
	f.Add([]byte(`{"name":"","steps":null,"links":[]}`))
	l, err := library.Open(f.TempDir())
	if err != nil {
		f.Fatal(err)
	}
	f.Cleanup(func() { _ = l.Close() })
	f.Fuzz(func(t *testing.T, file []byte) {
		id, err := l.Import(file)
		if err != nil {
			if _, ok := errors.AsType[workflow.Refusal](err); !ok {
				t.Errorf("the page has nothing to show for: %v", err)
			}
			return
		}
		view, _, err := l.Get(id)
		if err != nil {
			t.Fatal(err)
		}
		waiting := l.ToAccept(id)
		for _, c := range workflow.Commands(view.Workflow) {
			if c.Free && !slices.Contains(waiting, c.Text) {
				t.Errorf("%q would run without being accepted", c.Text)
			}
		}
		exported, err := l.Export(id)
		if err != nil {
			t.Fatal(err)
		}
		again, err := workflow.Parse(exported)
		if err != nil {
			t.Fatalf("what was exported is refused: %v", err)
		}
		again.Id = id
		if !proto.Equal(again, view.Workflow) {
			t.Errorf("got %v; want %v", again, view.Workflow)
		}
	})
}
