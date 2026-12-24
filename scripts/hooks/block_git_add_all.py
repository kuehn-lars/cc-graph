"""PreToolUse hook (Claude Code and Codex): block staging everything at once.

Exit code 2 blocks the command and shows stderr to the agent.
Self-check: python3 scripts/hooks/block_git_add_all.py --test
"""
import io
import json
import re
import shlex
import sys

SEPARATORS = ";&|()<>`\n"
STAGE_ALL = {"--all", ".", "./", "*", ":/"}


class Source(io.StringIO):
    def readline(self, *args):
        # shlex skips comments with readline(); keep the newline as a separator.
        line = super().readline(*args)
        if line.endswith("\n"):
            self.seek(self.tell() - 1)
        return line


def tokenize(command):
    command = command.replace("\\\n", " ")
    # Heredoc bodies are data, not commands.
    command = re.sub(
        r"(<<-?\s*(['\"]?)(\w+)\2[^\n]*\n)(?:.*?\n)??[ \t]*\3(?=\n|$)",
        r"\1", command, flags=re.S)
    lexer = shlex.shlex(Source(command), posix=True, punctuation_chars=SEPARATORS)
    lexer.whitespace = " \t\r"
    lexer.whitespace_split = True
    try:
        return list(lexer)
    except ValueError:  # unbalanced quotes
        return command.split()


def git_arguments(words):
    for i, word in enumerate(words):
        if word.rsplit("/", 1)[-1] != "git":
            continue
        rest = words[i + 1:]
        while rest and rest[0].startswith("-"):  # git's global options
            rest = rest[2 if rest[0] in ("-C", "-c") else 1:]
        yield rest


# ponytail: does not look inside quoted shells (bash -c "...", "$(...)"), aliases
# or scripts. This guards against a habit, not a determined bypass.
def stages_everything(command):
    segments = [[]]
    for token in tokenize(command):
        if token and all(c in SEPARATORS for c in token):
            segments.append([])
        else:
            segments[-1].append(token)
    return any(
        rest[:1] in (["add"], ["stage"]) and any(
            a in STAGE_ALL or re.fullmatch(r"-[a-zA-Z]*A[a-zA-Z]*", a) for a in rest[1:])
        for words in segments for rest in git_arguments(words))


def self_check():
    blocked = [
        "git add -A", "git add --all", "git add .", "git add -vA", "git add -A src",
        "git -C sub add -A", "git -c a.b=c add .", "/usr/bin/git add -A",
        "cd x && git add -A && git commit -m y", "git status\ngit add -A",
        "git add \\\n -A", "(git add -A)", "git add -A>/dev/null",
        'git commit -m "fix #3" && git add -A', "cat <<E\nhi\nE\ngit add -A",
    ]
    allowed = [
        "git add README.md", "git add -p", "git add -u", "git add .gitignore ./src",
        "git add foo\nls -A", "git add foo # note\nls -A .", "ls -A", "git status",
        "git commit -m 'block git add -A'", "git log --all", "git add foo && ls .",
        "cat > f <<'E'\ngit add -A\nE\nls",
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
