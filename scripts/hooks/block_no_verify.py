"""PreToolUse hook (Claude Code and Codex): keep the Git hooks in .githooks switched on.

They refuse commits on main and pushes that hold private text. This hook blocks skipping them,
and blocks committing or pushing in a clone that hasn't switched them on.
Exit code 2 blocks the command and shows stderr to the agent.
Self-check: python3 scripts/hooks/block_no_verify.py --test
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

from block_git_add_all import COMMIT_VALUES
from shell import commands, git_command, options

SKIPS = {"commit": {"--no-verify", "-n"}, "push": {"--no-verify"}, "merge": {"--no-verify"}}
SETUP = "git config core.hooksPath .githooks"


def git(folder, *arguments):
    return subprocess.run(["git", *arguments], cwd=folder, capture_output=True, text=True).stdout.strip()


def problem(command, folder):
    for where, words, _ in commands(command, folder):
        where, rest = git_command(where, words) or (where, [])
        if not rest or rest[0] not in SKIPS or not where.is_dir():
            continue
        top = git(where, "rev-parse", "--show-toplevel")
        if not top or not (Path(top) / ".githooks").is_dir():
            continue  # another repository, such as a copy of the sample app
        if SKIPS[rest[0]] & set(options(rest[1:], COMMIT_VALUES)) or any("hookspath" in w.lower() for w in words):
            return "this skips the Git hooks that keep private text and commits on main out. Run it without that option."
        if rest[0] != "merge" and git(where, "config", "core.hooksPath") != ".githooks":
            return f"the Git hooks of this repository aren't switched on in this clone. Run once: {SETUP}"
    return None


def self_check():
    with tempfile.TemporaryDirectory() as folder:
        ours, other = Path(folder) / "ours", Path(folder) / "other"
        for path in (ours, other):
            path.mkdir()
            git(path, "init", "-b", "main")
        (ours / ".githooks").mkdir()
        assert problem("git commit -m x", ours), "hooks not switched on"
        git(ours, "config", "core.hooksPath", ".githooks")
        for command in ["git commit --no-verify -m x", "git commit -nm x", "git push --no-verify", "ls && git commit -n",
                        "git -c core.hooksPath=/dev/null commit -m x"]:
            assert problem(command, ours), f"should block: {command!r}"
            assert problem(command.replace("git ", f"git -C {ours} "), other), "the repository -C names"
        for command in ["git commit -m x", "git push -n", "git commit -m 'about --no-verify'", "git log -n 3", "git status",
                        "cd ../other && git commit --no-verify -m x", "cd ../missing && git commit -n"]:
            assert not problem(command, ours), f"should allow: {command!r}"
    print("ok")


if __name__ == "__main__":
    if sys.argv[1:] == ["--test"]:
        self_check()
    else:
        event = json.load(sys.stdin)
        found = problem(event.get("tool_input", {}).get("command", ""), event.get("cwd") or ".")
        if found:
            print("Blocked:", found, file=sys.stderr)
            sys.exit(2)
