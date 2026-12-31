package library

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
	"github.com/c18t-com/ai-node-factory/server/workflow"
)

// onDisk is a file already read.
type onDisk struct {
	at   time.Time
	size int64
	file file
	now  *factoryv1.Workflow
}

// file is what is on the disk.
type file struct {
	// Revision goes up at each save. A session only replaces the revision it knows.
	Revision int             `json:"revision"`
	Workflow json.RawMessage `json:"workflow"`
	ToAccept []string        `json:"toAccept,omitempty"`
}

func (l *Library) read(id string) (*factoryv1.Workflow, int, error) {
	info, err := l.folder.Stat(id + ".json")
	if errors.Is(err, fs.ErrNotExist) {
		return nil, 0, ErrNotFound
	}
	if err != nil {
		return nil, 0, fmt.Errorf("read workflow %s: %w", id, err)
	}
	if known := l.onDisk[id]; known.now != nil && known.at.Equal(info.ModTime()) && known.size == info.Size() {
		return known.now, known.file.Revision, nil
	}
	content, err := l.folder.ReadFile(id + ".json")
	if err != nil {
		return nil, 0, fmt.Errorf("read workflow %s: %w", id, err)
	}
	var f file
	if err := json.Unmarshal(content, &f); err != nil {
		return nil, 0, fmt.Errorf("read workflow %s: %w", id, err)
	}
	w, err := workflow.Parse(f.Workflow)
	if err != nil {
		return nil, 0, fmt.Errorf("read workflow %s: %w", id, err)
	}
	w.Id = id
	l.onDisk[id] = onDisk{at: info.ModTime(), size: info.Size(), file: f, now: w}
	return w, f.Revision, nil
}

// write replaces the file of a workflow, provided that its revision is still the one given, 0 for a new file.
func (l *Library) write(id string, w *factoryv1.Workflow, revision int, toAccept []string) (err error) {
	encoded, err := workflow.Encode(w)
	if err != nil {
		return err
	}
	content, err := json.Marshal(file{Revision: revision + 1, Workflow: encoded, ToAccept: toAccept})
	if err != nil {
		return err
	}
	if err := l.lock.Lock(); err != nil {
		return err
	}
	defer func() { err = errors.Join(err, l.lock.Unlock()) }()
	// Read again even if its date is the same: two sessions may save within the same tick of the clock.
	delete(l.onDisk, id)
	_, onDisk, err := l.read(id)
	if err != nil && !errors.Is(err, ErrNotFound) {
		return err
	}
	if onDisk != revision {
		return errChanged
	}
	// Written aside then renamed, so that a crash never leaves half a file.
	temporary := id + ".tmp"
	if err := l.writeAll(temporary, content); err != nil {
		return err
	}
	delete(l.onDisk, id)
	return l.folder.Rename(temporary, id+".json")
}

const bin = ".deleted"

// Delete removes a workflow, which Restore can bring back.
func (l *Library) Delete(id string) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	if err := l.folder.Mkdir(bin, 0o700); err != nil && !errors.Is(err, fs.ErrExist) {
		return err
	}
	err := l.folder.Rename(id+".json", filepath.Join(bin, id+".json"))
	if errors.Is(err, fs.ErrNotExist) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	delete(l.opened, id)
	delete(l.onDisk, id)
	l.tell()
	return nil
}

// Restore undoes Delete.
func (l *Library) Restore(id string) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	err := l.folder.Rename(filepath.Join(bin, id+".json"), id+".json")
	if errors.Is(err, fs.ErrNotExist) {
		return ErrNotFound
	}
	l.tell()
	return err
}

// emptyBin removes what was deleted or cleared more than a day ago, which no page offers to restore any more.
func (l *Library) emptyBin() error {
	deleted, err := l.old(bin + "/*.json")
	if err != nil {
		return err
	}
	for _, name := range deleted {
		id := strings.TrimSuffix(filepath.Base(name), ".json")
		_ = l.folder.Remove(name)
		_ = l.folder.Remove(filepath.Join(conversations, id+".json"))
		_ = l.folder.Remove(filepath.Join(conversations, id+cleared+".json"))
	}
	backups, err := l.old(conversations + "/*" + cleared + ".json")
	for _, name := range backups {
		_ = l.folder.Remove(name)
	}
	return err
}

// old gives the files that have not changed for a day.
func (l *Library) old(pattern string) ([]string, error) {
	names, err := fs.Glob(l.folder.FS(), pattern)
	return slices.DeleteFunc(names, func(name string) bool {
		info, err := l.folder.Stat(name)
		return err != nil || time.Since(info.ModTime()) <= 24*time.Hour
	}), err
}

func (l *Library) writeAll(name string, content []byte) error {
	f, err := l.folder.OpenFile(name, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	_, err = f.Write(content)
	return errors.Join(err, f.Sync(), f.Close())
}
