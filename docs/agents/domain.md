# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

## Before exploring, read these

- **`GLOSSARY.md`** at the repo root
- **`docs/adr/`**: read ADRs that touch the area you're about to work in.
- **`docs/architecture.md`**, and before changing state or a node **`docs/data-model.md`**
- **`CODING_STANDARDS.md`** before changing `hooks/`, `tests/` or `fixtures/`

## Requirement IDs

The code and docs cite requirements such as `F07-R6`. For a shipped spec, the numbered text is in the file its issue links to under Further Notes ("Every requirement and criterion as it shipped").

## Use the glossary's vocabulary

When your output names a domain concept (in an issue title, a refactor proposal, a hypothesis, a test name), use the term as defined in `GLOSSARY.md`. Don't drift to synonyms the glossary explicitly avoids.

If the concept you need isn't in the glossary yet, that's a signal: either you're inventing language the project doesn't use (reconsider) or there's a real gap (note it for `/domain-modeling`).

## Flag ADR conflicts

If your output contradicts an existing ADR, surface it explicitly rather than silently overriding:

> _Contradicts ADR 0002 (no file reads), but worth reopening because…_

ADRs win over specs. When an issue disagrees with an ADR, follow the ADR and point out the mismatch.
