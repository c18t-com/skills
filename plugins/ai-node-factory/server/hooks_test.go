package main

import (
	"encoding/json"
	"os"
	"testing"
)

func TestPluginDeclaresEachHandledEvent(t *testing.T) {
	t.Parallel()
	content, err := os.ReadFile("../plugin/hooks/hooks.json")
	if err != nil {
		t.Fatal(err)
	}
	var declared struct {
		Hooks map[string]any `json:"hooks"`
	}
	if err := json.Unmarshal(content, &declared); err != nil {
		t.Fatal(err)
	}
	// Add here each event that the server comes to handle.
	for _, event := range []string{
		"SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse", "PostToolUseFailure", "PermissionRequest",
		"Interrupt", "Stop", "StopFailure", "SubagentStart", "SubagentStop",
	} {
		if _, ok := declared.Hooks[event]; !ok {
			t.Errorf("hooks.json does not declare %s, which the server handles", event)
		}
	}
}
