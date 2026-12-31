package library

import (
	"errors"
	"fmt"
	"io/fs"
	"path/filepath"

	"google.golang.org/protobuf/encoding/protojson"

	factoryv1 "github.com/c18t-com/ai-node-factory/server/gen/factory/v1"
)

// conversations are beside the workflows, so that no export can hold them and that undoing leaves them alone.
const conversations = ".conversations"

// Conversation gives what was said about a workflow.
func (l *Library) Conversation(id string) ([]*factoryv1.Message, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.conversation(id)
}

func (l *Library) conversation(id string) ([]*factoryv1.Message, error) {
	content, err := l.folder.ReadFile(filepath.Join(conversations, id+".json"))
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read conversation %s: %w", id, err)
	}
	var said factoryv1.Conversation
	if err := protojson.Unmarshal(content, &said); err != nil {
		return nil, fmt.Errorf("read conversation %s: %w", id, err)
	}
	return said.GetMessages(), nil
}

// Say adds a message to the conversation of a workflow.
func (l *Library) Say(id string, m *factoryv1.Message) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	before, err := l.conversation(id)
	if err != nil {
		return err
	}
	return l.keep(id, append(before, m))
}

// cleared names, after its conversation, what the last clear removed.
const cleared = ".cleared"

// ClearConversation removes what was said about a workflow, which RestoreConversation can bring back, and gives how many
// messages there were.
func (l *Library) ClearConversation(id string) (int, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	said, err := l.conversation(id)
	if err != nil || len(said) == 0 {
		return 0, err
	}
	if err := l.keep(id+cleared, said); err != nil {
		return 0, err
	}
	return len(said), l.folder.Remove(filepath.Join(conversations, id+".json"))
}

// RestoreConversation undoes ClearConversation, before what was said since.
func (l *Library) RestoreConversation(id string) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	removed, err := l.conversation(id + cleared)
	if err != nil || len(removed) == 0 {
		return err
	}
	since, err := l.conversation(id)
	if err != nil {
		return err
	}
	// Already there when erasing the backup failed the last time.
	if len(since) == 0 || since[0].GetId() != removed[0].GetId() {
		if err := l.keep(id, append(removed, since...)); err != nil {
			return err
		}
	}
	return l.folder.Remove(filepath.Join(conversations, id+cleared+".json"))
}

func (l *Library) keep(name string, said []*factoryv1.Message) error {
	content, err := protojson.Marshal(&factoryv1.Conversation{Messages: said})
	if err != nil {
		return err
	}
	if err := l.folder.Mkdir(conversations, 0o700); err != nil && !errors.Is(err, fs.ErrExist) {
		return err
	}
	name = filepath.Join(conversations, name)
	if err := l.writeAll(name+".tmp", content); err != nil {
		return err
	}
	return l.folder.Rename(name+".tmp", name+".json")
}
