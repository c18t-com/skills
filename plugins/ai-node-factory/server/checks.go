package main

import (
	"context"
	"crypto/rand"
	"path/filepath"
	"sync"
	"time"

	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
	"github.com/c18t-com/ai-node-factory/server/run"
)

const largestOutput = 20 << 10

type checking struct {
	since time.Time
	stop  context.CancelFunc
}

// runChecks starts the commands of the checks that the runs are on, and stops those nobody waits for any more. The lock
// is held.
func (a *app) runChecks() {
	wanted := map[string]bool{}
	for _, r := range a.ours {
		if run.Needs(r) != run.Commands {
			continue
		}
		visit := run.Current(r).GetId()
		wanted[visit] = true
		if _, running := a.checks[visit]; running {
			continue
		}
		ctx, cancel := context.WithCancel(a.ctx)
		a.checks[visit] = checking{since: time.Now(), stop: cancel}
		check, folder, id := run.Step(r, run.Current(r).GetStep()).GetCheck(), r.GetFolder(), r.GetId()
		a.work.Go(func() { a.check(ctx, id, visit, folder, check) })
	}
	for visit, check := range a.checks {
		if !wanted[visit] {
			check.stop()
			delete(a.checks, visit)
		}
	}
}

// endOf is what is kept of a long output.
func endOf(output []byte) []byte {
	if len(output) <= largestOutput {
		return output
	}
	return append([]byte("[…]\n"), output[len(output)-largestOutput:]...)
}

func (a *app) check(ctx context.Context, id, visit, folder string, check *factoryv1.Check) {
	outcomes := make([]run.Outcome, len(check.GetCommands()))
	do := func(i int) {
		command := check.GetCommands()[i]
		// The same command starts again when the check was paused.
		use := run.Use{ID: rand.Text(), Command: command.GetRun()}
		note := func(apply func(*factoryv1.Run)) {
			_ = a.change(id, func(r *factoryv1.Run) error {
				if run.Current(r).GetId() == visit {
					apply(r)
				}
				return nil
			})
		}
		note(func(r *factoryv1.Run) { run.Began(r, use, time.Now()) })
		outcomes[i] = runCommand(ctx, folder, command, a.minute)
		if ctx.Err() != nil {
			// Killed because nobody waits for it any more: it did not fail.
			return
		}
		note(func(r *factoryv1.Run) {
			a.keepShown(r, run.Did(r, use, outcomes[i].Failed, 0, 0, time.Now()), outcomes[i].Output)
		})
	}
	if check.GetOrder() == factoryv1.Order_ORDER_TOGETHER {
		var all sync.WaitGroup
		for i := range check.GetCommands() {
			all.Go(func() { do(i) })
		}
		all.Wait()
	} else {
		failed := false
		for i, command := range check.GetCommands() {
			if failed && check.GetOrder() == factoryv1.Order_ORDER_UNSPECIFIED {
				outcomes[i] = run.Outcome{Command: command, NotRun: true}
				continue
			}
			do(i)
			failed = failed || outcomes[i].Failed && !command.GetMayFail()
		}
	}
	if ctx.Err() != nil {
		return
	}
	_ = a.change(id, func(r *factoryv1.Run) error {
		// The developer may have paused or left the step meanwhile.
		if run.Needs(r) == run.Commands && run.Current(r).GetId() == visit {
			run.Checked(r, outcomes, time.Now())
		}
		return nil
	})
}

func runCommand(ctx context.Context, folder string, c *factoryv1.Command, minute time.Duration) run.Outcome {
	if c.GetMinutes() > 0 {
		var cancel context.CancelFunc
		ctx, cancel = context.WithTimeout(ctx, time.Duration(c.GetMinutes())*minute)
		defer cancel()
	}
	cmd := shell(ctx, c.GetRun())
	cmd.Dir = filepath.Join(folder, c.GetFolder())
	// A command that leaves something behind it does not keep the check waiting.
	cmd.WaitDelay = 2 * time.Second
	output, err := cmd.CombinedOutput()
	output = endOf(output)
	if err != nil && len(output) == 0 {
		output = []byte(err.Error())
	}
	return run.Outcome{
		Command: c, Failed: err != nil, TooLong: ctx.Err() == context.DeadlineExceeded, Output: string(output),
	}
}
