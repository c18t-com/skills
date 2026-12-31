package main

import (
	"net/http"
	"os"
	"slices"
	"testing"
	"testing/synctest"
	"time"

	"google.golang.org/protobuf/encoding/protojson"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/types/known/timestamppb"

	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
)

// evening is late enough for a day in UTC to be another one here.
var evening = time.Date(2026, time.March, 31, 22, 0, 0, 0, time.FixedZone("here", -5*60*60))

// finished gives a run that ended at a time.
func finished(at time.Time, took time.Duration) *factoryv1.Run {
	return &factoryv1.Run{
		StartedAt: timestamppb.New(at.Add(-took)), EndedAt: timestamppb.New(at),
	}
}

func stopped(at time.Time) *factoryv1.Run {
	r := finished(at, time.Minute)
	r.Stopped = true
	return r
}

func doing(
	at time.Time,
	kind factoryv1.Action_Kind,
	how factoryv1.Action_Outcome,
	added, removed uint32,
) *factoryv1.Action {
	return &factoryv1.Action{At: timestamppb.New(at), Kind: kind, Outcome: how, Added: added, Removed: removed}
}

func TestFigures(t *testing.T) {
	t.Parallel()
	t.Run("only what goes to a shell is a command", func(t *testing.T) {
		for target, want := range map[string]uint32{
			"npm test": 1, "Rscript {a}": 1, "echo {a,b}": 1, `curl -d {"a":1}`: 1,
			`mcp__mail__search {"text":"x"}`: 0, "mcp__ai-node-factory__listen {}": 0, "EnterPlanMode {}": 0,
			`ListMcpResourcesTool {"server":"mail"}`: 0,
		} {
			a := doing(evening, factoryv1.Action_KIND_COMMAND, factoryv1.Action_OUTCOME_DONE, 0, 0)
			a.Target = target
			r := &factoryv1.Run{Visits: []*factoryv1.Visit{{Actions: []*factoryv1.Action{a}}}}
			if got := figuresOf([]*factoryv1.Run{r}, evening).GetCommands(); got != want {
				t.Errorf("%s: got %d commands; want %d", target, got, want)
			}
		}
		a := doing(evening, factoryv1.Action_KIND_EDIT, factoryv1.Action_OUTCOME_DONE, 1, 0)
		a.Target = "mcp__notes.md"
		r := &factoryv1.Run{Visits: []*factoryv1.Visit{{Actions: []*factoryv1.Action{a}}}}
		if got := figuresOf([]*factoryv1.Run{r}, evening).GetLines(); got != 1 {
			t.Errorf("got %d lines; want the one of the file", got)
		}
	})
	const (
		edit    = factoryv1.Action_KIND_EDIT
		command = factoryv1.Action_KIND_COMMAND
		done    = factoryv1.Action_OUTCOME_DONE
		failed  = factoryv1.Action_OUTCOME_FAILED
		unknown = factoryv1.Action_OUTCOME_UNSPECIFIED
	)
	day := 24 * time.Hour
	of := func(all ...*factoryv1.Run) *factoryv1.Figures { return figuresOf(all, evening) }

	t.Run("run-figures: Older than 7 days", func(t *testing.T) {
		midnight := time.Date(2026, time.March, 25, 0, 0, 0, 0, evening.Location())
		old, recent := finished(midnight.Add(-time.Second), time.Hour), finished(midnight, time.Hour)
		for _, r := range []*factoryv1.Run{old, recent} {
			r.Visits = []*factoryv1.Visit{
				{Actions: []*factoryv1.Action{doing(r.GetEndedAt().AsTime(), edit, done, 1, 0)}},
			}
		}
		f := of(old, recent)
		if f.GetFinished() != 1 || f.GetLines() != 1 || f.GetDays()[0].GetFinished() != 1 {
			t.Errorf("got %v; want only the run of 6 days ago and its line, on the first day", f)
		}
	})
	t.Run("run-figures: Figures of another folder", func(t *testing.T) {
		home := t.TempDir()
		s := begin(t, home, t.TempDir())
		s.follows(flow("start > a, a > end"))
		s.write("a.txt", "")
		if f := begin(t, home, t.TempDir()).now().GetStatus().GetFigures(); !f.GetEmpty() {
			t.Errorf("got %v; want nothing", f)
		}
	})
	t.Run("run-figures: Runs of an earlier version", func(t *testing.T) {
		saved, err := os.ReadFile("testdata/run-0.2.1.json")
		if err != nil {
			t.Fatal(err)
		}
		r := &factoryv1.Run{}
		if err := protojson.Unmarshal(saved, r); err != nil {
			t.Fatal(err)
		}
		f := figuresOf([]*factoryv1.Run{r}, r.GetEndedAt().AsTime().Add(time.Hour))
		if f.GetFinished() != 1 || f.GetLines() != 1 || f.GetEmpty() {
			t.Errorf("got %v; want one run and one line", f)
		}
	})
	t.Run("run-figures: Stopped apart", func(t *testing.T) {
		f := of(
			finished(
				evening,
				time.Hour,
			),
			finished(evening.Add(-day), time.Hour),
			finished(evening.Add(-2*day), time.Hour),
			stopped(evening),
			stopped(evening.Add(-day)),
			&factoryv1.Run{StartedAt: timestamppb.New(evening)},
		)
		if f.GetFinished() != 3 || f.GetStopped() != 2 {
			t.Errorf("got %d finished and %d stopped; want 3 and 2", f.GetFinished(), f.GetStopped())
		}
	})
	t.Run("run-figures: Run inside a run", func(t *testing.T) {
		inside := finished(evening, time.Minute)
		inside.Parent = "outer"
		inside.Visits = []*factoryv1.Visit{{Actions: []*factoryv1.Action{doing(evening, edit, done, 5, 0)}}}
		f := of(finished(evening, time.Hour), inside)
		if f.GetFinished() != 1 || f.GetUsualDuration() != "1 h 00 min" || f.GetLines() != 5 {
			t.Errorf("got %v; want one run of an hour, and the lines of both", f)
		}
	})
	t.Run("run-figures: One very long run", func(t *testing.T) {
		all := []*factoryv1.Run{
			finished(evening, 9*time.Hour), finished(evening, 10*time.Minute), finished(evening, 24*time.Minute),
		}
		if got := of(all...).GetUsualDuration(); got != "24 min" {
			t.Errorf("got %q; want 24 min", got)
		}
		// Between the two in the middle.
		all = append(all, finished(evening, 20*time.Minute))
		if got := of(all...).GetUsualDuration(); got != "22 min" {
			t.Errorf("got %q; want 22 min", got)
		}
		if got := of(stopped(evening)).GetUsualDuration(); got != "" {
			t.Errorf("got %q without any finished run; want nothing", got)
		}
	})
	t.Run("run-figures: Run still in progress", func(t *testing.T) {
		f := of(&factoryv1.Run{
			StartedAt: timestamppb.New(evening.Add(-10 * day)),
			Visits: []*factoryv1.Visit{
				{Actions: []*factoryv1.Action{doing(evening.Add(-9*day), command, done, 0, 0)}},
				{Actions: []*factoryv1.Action{doing(evening, edit, done, 12, 3), doing(evening, command, done, 0, 0)}},
				{Actions: []*factoryv1.Action{
					doing(evening, command, failed, 0, 0),
					doing(evening, command, unknown, 0, 0),
					doing(evening, factoryv1.Action_KIND_READ, done, 0, 0),
				}},
			},
		})
		want := &factoryv1.Figures{Lines: 15, Added: 12, Removed: 3, Commands: 2, Failed: 1, Days: f.GetDays()}
		if !proto.Equal(f, want) {
			t.Errorf("got %v; want %v", f, want)
		}
	})
	t.Run("run-figures: Refused or failed edit", func(t *testing.T) {
		f := of(&factoryv1.Run{Visits: []*factoryv1.Visit{{Actions: []*factoryv1.Action{
			doing(evening, edit, failed, 4, 4), doing(evening, edit, unknown, 4, 4),
		}}}})
		if f.GetLines() != 0 || f.GetAdded() != 0 || f.GetRemoved() != 0 {
			t.Errorf("got %v; want no line", f)
		}
	})
	t.Run("run-figures: Day without a run", func(t *testing.T) {
		var names []string
		var counts []uint32
		for _, d := range of(finished(evening, time.Hour), finished(evening.Add(-time.Hour), time.Hour)).GetDays() {
			names, counts = append(names, d.GetName()), append(counts, d.GetFinished())
		}
		if !slices.Equal(names, []string{"Wed", "Thu", "Fri", "Sat", "Sun", "Mon", "Tue"}) {
			t.Errorf("got the days %v; want them to end on Tue", names)
		}
		if !slices.Equal(counts, []uint32{0, 0, 0, 0, 0, 0, 2}) {
			t.Errorf("got %v; want 2 runs on the last day only", counts)
		}
	})
}

func TestStatus(t *testing.T) {
	t.Parallel()
	t.Run("durations in words", func(t *testing.T) {
		for d, want := range map[time.Duration]string{
			59 * time.Second:             "<1 min",
			time.Minute:                  "1 min",
			59*time.Minute + time.Second: "59 min",
			3*time.Hour + 12*time.Minute: "3 h 12 min",
			26*time.Hour + 5*time.Minute: "26 h 05 min",
		} {
			if got := inWords(d); got != want {
				t.Errorf("%v: got %q; want %q", d, got, want)
			}
		}
	})
	t.Run("what the page is told of the server", func(t *testing.T) {
		s := begin(t, t.TempDir(), t.TempDir())
		got := s.surroundings("measured", func(now *factoryv1.WatchSessionResponse) bool {
			return now.GetStatus().GetMegabytes() > 0
		}).GetStatus()
		if got.GetAddress() != host(t, s.address) || got.GetVersion() == "" || got.GetRunningFor() != "<1 min" ||
			!got.GetFigures().GetEmpty() {
			t.Errorf("got %v; want the address %s, a version, less than a minute and nothing to count", got, s.address)
		}
	})
	t.Run("server-status: Time goes by", func(t *testing.T) {
		synctest.Test(t, func(t *testing.T) {
			a, _ := inside(t)
			look := func() (*factoryv1.WatchSessionResponse, chan struct{}) {
				a.mu.Lock()
				defer a.mu.Unlock()
				now, _, err := a.surroundings()
				if err != nil {
					t.Fatal(err)
				}
				return now, a.changed
			}
			// Nobody connects: the clock of a test does not move while a connection waits.
			a.site = &site{address: "127.0.0.1:1", server: &http.Server{}}
			a.work.Go(a.watchFolders)
			time.Sleep(3*time.Hour + 12*time.Minute + 30*time.Second)
			before, changed := look()
			if got := before.GetStatus(); got.GetRunningFor() != "3 h 12 min" || got.GetMegabytes() == 0 {
				t.Errorf("got %v; want 3 h 12 min, and some memory", got)
			}
			time.Sleep(20 * time.Second)
			if same, _ := look(); !proto.Equal(before, same) {
				t.Errorf("got %v within the same minute; want %v, which is not sent again", same, before)
			}
			select {
			case <-changed:
				t.Error("the page was woken up within the same minute")
			default:
			}
			a.mu.Lock()
			a.megabytes = 0
			a.mu.Unlock()
			time.Sleep(20 * time.Second)
			select {
			case <-changed:
			default:
				t.Error("the page was not woken up after a minute")
			}
			if after, _ := look(); after.GetStatus().GetRunningFor() != "3 h 13 min" ||
				after.GetStatus().GetMegabytes() == 0 {
				t.Errorf("got %v a minute later; want 3 h 13 min, and the memory measured again", after.GetStatus())
			}
		})
	})
}
