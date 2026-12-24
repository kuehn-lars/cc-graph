"""PreToolUse hook (Claude Code and Codex): block publishing private text. This repository is public.

Checks what a `gh` command posts, with the files it names, and what a `git push` of this branch publishes.
Exit code 2 blocks the command and shows stderr to the agent.
CI: python3 scripts/hooks/block_private_text.py --files checks every tracked file.
Self-check: python3 scripts/hooks/block_private_text.py --test

Words only you may know about go into the file private-words in the Git folder, one per line. It is never committed.
"""
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from block_git_add_all import SEPARATORS, git_arguments, tokenize

PATTERNS = {
    "a home folder": r"(?:/(?:Users|home)/|-Users-)(?!(?:user|runner|me|you|dev|ada|x)\b)[A-Za-z][\w.-]*",
    "an email address": r"\b[\w.+-]+@(?!(?:example\.(?:com|org)|anthropic\.com|users\.noreply\.github\.com|github\.com)\b)[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|org|net|de|io|dev|me|eu|co)\b",
    "a secret": r"\b(?:gh[pousr]_|github_pat_|sk-ant-)[\w-]{10,}",
    "a connected account": r"\bmcp__claude_ai_\w+",
}
POSTS = {"issue", "pr", "release", "gist", "api", "label", "repo"}


def git(folder, *arguments):
    return subprocess.run(["git", *arguments], cwd=folder, capture_output=True, text=True, errors="replace").stdout


def private_words(folder):
    path = Path(folder) / (git(folder, "rev-parse", "--git-path", "private-words").strip() or "none")
    return path.read_text().split() if path.is_file() else []


def findings(text, words=()):
    found = [(kind, m.group()) for kind, pattern in PATTERNS.items() for m in re.finditer(pattern, text)]
    return found + [("a private word", w) for w in words if re.search(rf"\b{re.escape(w)}\b", text, re.I)]


# ponytail: misses text posted by a script, an MCP server or the browser, and a push of another branch.
# This guards against a habit, not a determined bypass.
def published(command, folder):
    words, texts = [], []
    for token in [*tokenize(command), "\n"]:
        if not (token and all(c in SEPARATORS for c in token)):
            words.append(token)
            continue
        if any(w.rsplit("/", 1)[-1] == "gh" and words[i + 1:i + 2] and words[i + 1] in POSTS for i, w in enumerate(words)):
            texts.append(command)
            for word in words:
                path = Path(folder) / re.sub(r"^(?:[\w-]+=)?@?", "", word.removeprefix("--body-file=").removeprefix("--notes-file="))
                if path.is_file():
                    texts.append(path.read_text(errors="replace"))
        if any(rest[:1] == ["push"] for rest in git_arguments(words)):
            log = git(folder, "log", "-p", "--format=message%n%B", "HEAD", "--not", "--remotes")
            texts.append("\n".join(line for line in log.split("\n") if not line.startswith(("-", " "))))
        words = []
    return "\n".join(texts)


def self_check():
    home, mail = "/Us" + "ers/kim/x", "kim@" + "mail.com"  # split, so that this file passes its own check
    with tempfile.TemporaryDirectory() as folder:
        def run(*arguments):
            git(folder, "-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", *arguments)

        def blocked(command, words=()):
            return findings(published(command, folder), words)

        run("init", "-b", "main")
        (Path(folder) / "body.md").write_text(f"see {home}")
        (Path(folder) / "clean.md").write_text("see src/a.ts and noreply@anthropic.com")
        for command in [f"gh issue create --title x --body 'in {home}'", "gh issue create -t x --body-file body.md",
                        "gh pr edit 3 --body-file=body.md", "gh api repos/o/r/issues -F body=@body.md",
                        f"cd . && gh issue comment 3 --body {mail}", f"gh pr create --body \"$(cat <<'E'\n{home}\nE\n)\""]:
            assert blocked(command), f"should block: {command!r}"
        for command in ["gh issue create -t x --body-file clean.md", f"ls {home}", f"git -C {home} status",
                        "gh issue view 3", f"echo {mail}", "git push"]:
            assert not blocked(command), f"should allow: {command!r}"
        assert blocked("gh issue create --body 'like Secretproject'", ["secretproject"]), "a private word"
        run("add", "clean.md")
        run("commit", "-m", "x")
        assert not blocked("git push -u origin main"), "a clean push"
        run("add", "body.md")
        run("commit", "-m", "x")
        assert blocked("git push"), "a push with a private path"
        run("rm", "body.md")
        run("commit", "-m", "x")
        assert blocked("git push"), "an earlier commit still holds it"
    print("ok")


def check_files():
    folder = git(".", "rev-parse", "--show-toplevel").strip()
    problems = []
    for name in git(folder, "ls-files", "-z").split("\0"):
        path = Path(folder) / name
        if name and path.is_file():
            text = git(folder, "show", f":{name}")
            problems += [f"{name}: {kind}: {value}" for kind, value in sorted(set(findings(text, private_words(folder))))]
    print("\n".join(problems) or "ok")
    sys.exit(bool(problems))


if __name__ == "__main__":
    if sys.argv[1:] == ["--test"]:
        self_check()
    elif sys.argv[1:] == ["--files"]:
        check_files()
    else:
        event = json.load(sys.stdin)
        folder = event.get("cwd") or "."
        found = findings(published(event.get("tool_input", {}).get("command", ""), folder), private_words(folder))
        if found:
            print("Blocked: this repository is public, and the text holds " + "; ".join(f"{k} ({v})" for k, v in dict.fromkeys(found))
                  + ". Remove it. For a push, it may be in an earlier commit that isn't on GitHub yet.", file=sys.stderr)
            sys.exit(2)
