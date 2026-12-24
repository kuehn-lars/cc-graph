"""PreToolUse hook (Claude Code and Codex): block a commit on main, even with --no-verify.

Exit code 2 blocks the command and shows stderr to the agent.
Self-check: python3 scripts/hooks/block_commit_on_main.py --test
"""
import json
import subprocess
import sys

from block_git_add_all import SEPARATORS, git_arguments, tokenize


def commits(command):
    words = []
    for token in [*tokenize(command), "\n"]:
        if token and all(c in SEPARATORS for c in token):
            if any(rest[:1] == ["commit"] for rest in git_arguments(words)):
                return True
            words = []
        else:
            words.append(token)
    return False


def commit_problem(command, branch=None):
    if not commits(command):
        return None
    if branch is None:
        branch = subprocess.run(["git", "branch", "--show-current"], capture_output=True, text=True).stdout.strip()
    if branch == "main":
        return "Direct commits to main are blocked. Run git switch -c feat/<name> first."
    return None


def self_check():
    for command in ["git commit -m x", "git commit --amend --no-verify", "git add a.ts && git commit -m x",
                    "git -C . commit -m x"]:
        assert commit_problem(command, "main"), f"should block on main: {command!r}"
        assert not commit_problem(command, "feat/test"), f"should allow on a branch: {command!r}"
    for command in ["git status", "git log --grep commit", "git commit-tree x", "echo 'git commit'"]:
        assert not commit_problem(command, "main"), f"should allow: {command!r}"
    print("ok")


if __name__ == "__main__":
    if sys.argv[1:] == ["--test"]:
        self_check()
    else:
        problem = commit_problem(json.load(sys.stdin).get("tool_input", {}).get("command", ""))
        if problem:
            print("Blocked:", problem, file=sys.stderr)
            sys.exit(2)
