---
trigger: always_on
---

# Git Conventions — Sickle Care+

Note: Neither the PRD nor AGENTS.md defines a specific git workflow, branch naming scheme, or commit message format. This file does not invent one. It states only the rules that follow directly from AGENTS.md's existing scope-control and Definition-of-Done requirements, applied to individual commits.

## Scope Traceability
- Every commit corresponds to an in-scope Phase 1 (MVP) task as defined in PRD Section 60 and AGENTS.md Section 1. Do not include Phase 2, 3, or 4 functionality in a commit, even incidentally.
- If a commit touches a locked technology, architecture decision, or schema model (AGENTS.md Section 2), the commit description states what changed and why, so it can be checked against the PRD during review.

## Definition of Done at Commit Level
- Do not commit a task as finished unless the Definition of Done checklist in AGENTS.md Section 6 can be honestly checked off for that change (tests pass, build succeeds, lint passes, no scope creep, security/accessibility preserved).
- If any checklist item cannot be honestly checked, the commit message or PR description says so explicitly rather than presenting the change as complete.

## Undefined Areas — Do Not Invent
- Branch naming, commit message format, and PR/review process are not specified in the PRD or AGENTS.md. Do not adopt a specific convention (e.g., Conventional Commits, GitFlow) and present it as a project requirement. If the team needs one, that's a decision for the product owner to make explicitly.