"""PreToolUse hook (Claude Code and Codex): block staging everything at once.

Exit code 2 blocks the command and shows stderr to the agent.
Self-check: python3 scripts/hooks/block_git_add_all.py --test
"""
import json
import re
import sys

from shell import commands, git_command, options

EVERYTHING = re.compile(r"(?:\.{1,2}/?)+|\*+|:/?|:\(top\)[./]*")
COMMIT_VALUES = {"-m", "-F", "-C", "-c", "-t", "--message", "--file", "--author", "--date", "--template", "--fixup", "--squash", "--trailer"}


def stages_everything(command):
    for folder, words, _ in commands(command):
        name, *arguments = (git_command(folder, words) or (None, []))[1] or [None]
        if name in ("add", "stage"):
            given, paths = options(arguments, {"--pathspec-from-file"}), [a for a in arguments if not a.startswith("-")]
            if {"-A", "--all"} & set(given) or any(EVERYTHING.fullmatch(p) for p in paths):
                return True
            if {"-u", "--update"} & set(given) and not paths:
                return True
        if name == "commit" and {"-a", "--all"} & set(options(arguments, COMMIT_VALUES)):
            return True
    return False


def self_check():
    blocked = [
        "git add -A", "git add --all", "git add .", "git add -vA", "git add -A src", "git add ..", "git add ../..",
        "git add ':(top)'", "git add :/", "git add '*'", "git add -u", "git -C sub add -A", "git -c a.b=c add .",
        "git --git-dir .git add -A", "/usr/bin/git add -A", "cd x && git add -A && git commit -m y",
        "git status\ngit add -A", "git add \\\n -A", "(git add -A)", "git add -A>/dev/null",
        'git commit -m "fix #3" && git add -A', "curl https://x.y/p#frag && git add -A", "cat <<E\nhi\nE\ngit add -A",
        "git commit -am x", "git commit -a", "git commit --all -m x", "git commit -qa -m x",
    ]
    allowed = [
        "git add README.md", "git add -p", "git add -u src", "git add .gitignore ./src", "git add foo\nls -A",
        "git add foo # note\nls -A .", "ls -A", "git status", "git commit -m 'block git add -A'", "git log --all",
        "git add foo && ls .", "cat > f <<'E'\ngit add -A\nE\nls", "git commit -m '-a'", "git commit --amend",
        "git commit -ma", "echo git add -A",
    ]
    for command in blocked:
        assert stages_everything(command), f"should block: {command!r}"
    for command in allowed:
        assert not stages_everything(command), f"should allow: {command!r}"
    print("ok")


if __name__ == "__main__":
    if sys.argv[1:] == ["--test"]:
        self_check()
    elif stages_everything(json.load(sys.stdin).get("tool_input", {}).get("command", "")):
        print("Blocked: this stages everything in the tree. "
              "Run `git status`, then `git add <path>` for each file you mean to commit.",
              file=sys.stderr)
        sys.exit(2)
