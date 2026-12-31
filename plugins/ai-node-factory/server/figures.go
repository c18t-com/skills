package main

import (
	"fmt"
	"runtime/metrics"
	"slices"
	"time"

	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
	"github.com/c18t-com/ai-node-factory/server/run"
)

// period is the number of days that the figures cover, today included. The page says "7 days", and names each day once.
const period = 7

// status is how the server is doing. The lock is held.
func (a *app) status(all []*factoryv1.Run) *factoryv1.Status {
	now := time.Now()
	return &factoryv1.Status{
		Address: a.site.address, Version: version, Megabytes: a.megabytes, RunningFor: inWords(now.Sub(a.started)),
		Figures: figuresOf(all, now),
	}
}

// megabytes is the memory that the program holds from the system.
func megabytes() uint32 {
	held := []metrics.Sample{{Name: "/memory/classes/total:bytes"}, {Name: "/memory/classes/heap/released:bytes"}}
	metrics.Read(held)
	return uint32((held[0].Value.Uint64() - held[1].Value.Uint64()) >> 20)
}

// figuresOf sums up what runs did lately, by the days of the clock given.
func figuresOf(all []*factoryv1.Run, now time.Time) *factoryv1.Figures {
	year, month, day := now.Date()
	first := time.Date(year, month, day-period+1, 0, 0, 0, 0, now.Location())
	f := &factoryv1.Figures{}
	days := map[string]*factoryv1.Figures_Day{}
	for i := range period {
		date := first.AddDate(0, 0, i)
		days[date.Format(time.DateOnly)] = &factoryv1.Figures_Day{Name: date.Format("Mon")}
		f.Days = append(f.Days, days[date.Format(time.DateOnly)])
	}
	var took []time.Duration
	for _, r := range all {
		countActions(f, r, first)
		ended := r.GetEndedAt().AsTime()
		endDay := days[ended.In(now.Location()).Format(time.DateOnly)]
		switch {
		case !run.Ended(r), r.GetParent() != "", endDay == nil:
		case r.GetStopped():
			f.Stopped++
		default:
			f.Finished++
			endDay.Finished++
			took = append(took, ended.Sub(r.GetStartedAt().AsTime()))
		}
	}
	if n := len(took); n > 0 {
		slices.Sort(took)
		f.UsualDuration = inWords((took[(n-1)/2] + took[n/2]) / 2)
	}
	f.Lines = f.GetAdded() + f.GetRemoved()
	f.Empty = f.GetFinished()+f.GetStopped()+f.GetLines()+f.GetCommands() == 0
	return f
}

// countActions adds the lines and the commands of a run since a time.
func countActions(f *factoryv1.Figures, r *factoryv1.Run, since time.Time) {
	for _, v := range r.GetVisits() {
		for _, a := range v.GetActions() {
			failed := a.GetOutcome() == factoryv1.Action_OUTCOME_FAILED
			switch {
			case a.GetOutcome() == factoryv1.Action_OUTCOME_UNSPECIFIED, a.GetAt().AsTime().Before(since):
			case a.GetKind() == factoryv1.Action_KIND_COMMAND && !run.IsTool(a.GetTarget()):
				f.Commands++
				if failed {
					f.Failed++
				}
			case a.GetKind() == factoryv1.Action_KIND_EDIT && !failed:
				f.Added += a.GetAdded()
				f.Removed += a.GetRemoved()
			}
		}
	}
}

func inWords(d time.Duration) string {
	hours, minutes := int(d.Hours()), int(d.Minutes())%60
	switch {
	case d < time.Minute:
		return "<1 min"
	case hours == 0:
		return fmt.Sprintf("%d min", minutes)
	default:
		return fmt.Sprintf("%d h %02d min", hours, minutes)
	}
}
