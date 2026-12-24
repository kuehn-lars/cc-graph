## Corrections become guardrails

When a mistake of yours surfaces, whether in review, in CI or through a correction, encode the lesson as something that fails automatically, in the same piece of work. Guard the pattern that caused it, even when the fix deletes the code:

- **Wrong behaviour in code** → a test that goes red on the bug
- **Wrong pattern in code** → a linting rule
- **Wrong repo or build state** → a check in CI or pre-commit
- **Wrong agent action** → a Claude / Codex hook. Example: blocking `git add -A` belongs in a hook, not in this file.

The work is done when every mistake is reported with its guardrail, shown red on the original mistake. Write a lesson down in markdown only when none of these can enforce it.

## One home per fact

`README.md` holds only what a person needs to install, configure and test CC Graph. Replace text rather than append. Everything else lives where it is enforced or decided. If the code, the configuration or an error message already says it, leave it there.

## Agent skills

- Before exploring the code or naming a concept: `docs/agents/domain.md`
- Before reading or writing a GitHub issue: `docs/agents/issue-tracker.md`
- Before labelling an issue: `docs/agents/triage-labels.md`
