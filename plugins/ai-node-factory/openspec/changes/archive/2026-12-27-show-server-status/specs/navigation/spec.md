# Spec Delta

## MODIFIED Requirements

### Requirement: Which runs are shown
The page SHALL show the runs of its session, the paused or finished runs of the same folder from any session, and the finished runs of the other worktrees of the same repository. A paused run MUST only be shown in its own folder, since resuming it elsewhere would change other files. A run of another folder SHALL be shown with the name of this folder.

#### Scenario: Finished in another session
- **WHEN** a run of the same folder was finished in another session
- **THEN** it is shown among the finished runs

#### Scenario: In progress in another session
- **WHEN** a run of the same folder is in progress in another session
- **THEN** it is not shown

#### Scenario: Another folder's runs
- **WHEN** a run was finished in another folder
- **THEN** it is not shown

#### Scenario: Finished in another worktree
- **WHEN** a run was finished in a repository and the page is opened from one of its worktrees, or the other way around
- **THEN** it is shown among the finished runs with the name of its folder, and can be opened with its files and what Claude did in it
- **AND** once deleted from there, it is no longer shown in its own folder either

#### Scenario: Paused in another worktree
- **WHEN** a run is paused in another worktree of the same repository
- **THEN** it can be neither seen, resumed nor deleted from there

#### Scenario: Worktree removed
- **WHEN** the worktree of a finished run is removed
- **THEN** the run is no longer shown in the other folders of the repository
