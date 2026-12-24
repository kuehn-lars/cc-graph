"""Reads a Bash command for the hooks in this folder: which programs run, in which folder, with which words.

Not a shell. It misses quoted shells (bash -c "…"), aliases, functions and scripts.
These hooks guard against a habit, not a determined bypass.
Self-check: python3 scripts/hooks/shell.py --test
"""
import re
import shlex
import sys
from pathlib import Path

PUNCTUATION = ";&|()<>`\n"
HEREDOC = re.compile(r"(<<-?[ \t]*(['\"]?)([\w-]+)\2[^\n]*\n)(.*?)^[ \t]*\3[ \t]*$", re.S | re.M)
QUOTES_AND_COMMENTS = re.compile(r"'[^']*'|\"(?:\\.|[^\"\\])*\"|\\.|(?<![^\s;&|()<>`])#[^\n]*", re.S)
# Stand-ins for a `$` and a backtick that the shell takes literally. What is still `$` or a backtick afterwards expands.
LITERAL = {"$": "\ue000", "`": "\ue001"}


def plain(word):
    return word.replace(LITERAL["$"], "$").replace(LITERAL["`"], "`")


def heredocs(command):
    """The text of every here-document, and whether the shell expands something in it."""
    return [(m[4], not m[2] and bool(re.search(r"(?<!\\)(?:\$[A-Za-z_({]|`)", m[4]))) for m in HEREDOC.finditer(command)]


def tokenize(command):
    def literal(match):
        text = match.group()
        if text.startswith("#"):
            return ""
        if text.startswith("'") or text in ("\\$", "\\`"):
            return text.replace("$", LITERAL["$"]).replace("`", LITERAL["`"])
        return re.sub(r"\\([$`])", lambda m: LITERAL[m[1]], text)

    command = HEREDOC.sub(r"\1", command.replace("\\\n", " "))
    lexer = shlex.shlex(QUOTES_AND_COMMENTS.sub(literal, command), posix=True, punctuation_chars=PUNCTUATION)
    lexer.whitespace, lexer.whitespace_split, lexer.commenters = " \t\r", True, ""
    try:
        return list(lexer)
    except ValueError:  # unbalanced quotes
        return command.split()


def commands(command, folder="."):
    """Yields (folder, words, stdin) for each simple command. stdin is '<<', '|', '<' or None. Follows `cd`."""
    folder, words, stdin, skip, piped = Path(folder), [], None, False, False
    for token in [*tokenize(command), "\n"]:
        if not all(c in PUNCTUATION for c in token):
            if not skip:
                words.append(token)
            skip = False
        elif re.fullmatch(r"&?[<>]+[&|]?", token):  # a redirect: the next word is its target
            if "<" in token:
                stdin = token
            skip = True
        else:
            while words and re.match(r"\w+=", words[0]):
                words.pop(0)
            if words:
                yield folder, words, stdin or ("|" if piped else None)
            if words[:1] == ["cd"] and len(words) == 2:
                folder = folder / Path(plain(words[1])).expanduser()
            words, stdin, skip, piped = [], None, False, token.strip() in ("|", "|&")


def arguments_of(program, words):
    """The words after the program when it runs, also behind `do`, `time` or `xargs`, else None."""
    at = next((i for i, w in enumerate(words) if w.rsplit("/", 1)[-1] == program), None)
    return None if at is None or words[0] in ("echo", "printf", "grep", "rg", "man", "which", "cd", "ls") else words[at + 1:]


def git_command(folder, words):
    """(folder, subcommand and its arguments) when the words run git, else None."""
    rest = arguments_of("git", words)
    if rest is None:
        return None
    while rest and rest[0].startswith("-"):
        if rest[0] == "-C" and rest[1:]:
            folder = folder / Path(plain(rest[1])).expanduser()
        rest = rest[2 if rest[0] in ("-C", "-c", "--git-dir", "--work-tree", "--namespace") else 1:]
    return folder, rest


def options(arguments, with_value):
    """The options among the arguments, clusters split up (-am → -a, -m), values left out."""
    found, skip = [], False
    for argument in arguments:
        if skip:
            skip = False
        elif argument == "--":
            break
        elif argument.startswith("--"):
            found.append(argument.split("=", 1)[0])
            skip = argument in with_value
        elif argument.startswith("-"):
            for i, letter in enumerate(argument[1:], 2):
                found.append("-" + letter)
                if "-" + letter in with_value:
                    skip = i == len(argument)
                    break
    return found


def self_check():
    def words(command):
        return [w for _, w, _ in commands(command)]

    assert words("FOO=1 a b; c && d | e") == [["a", "b"], ["c"], ["d"], ["e"]]
    assert words("curl https://x.y/p#frag && b") == [["curl", "https://x.y/p#frag"], ["b"]], "# inside a word"
    assert words("a 'x # y' \"#3\" # note\nb") == [["a", "x # y", "#3"], ["b"]], "quoted # and a comment"
    assert words("a > out.txt b 2>&1") == [["a", "b", "2"]], "a redirect doesn't end the command"
    assert words("cat > f <<'E'\ngit add -A\nE\nls") == [["cat"], ["ls"]], "a here-document is data"
    assert words("a \\\n b") == [["a", "b"]]
    assert [str(f) for f, _, _ in commands("cd x && a; cd /y; b", "/w")] == ["/w", "/w/x", "/w/x", "/y"]
    assert [s for _, _, s in commands("a | b; c <<E\nx\nE\nd < f")] == [None, "|", "<<", "<"]
    assert heredocs("a <<'E'\n$x\nE\nb <<F\n$y\nF\n") == [("$x\n", False), ("$y\n", True)]
    assert "$" not in tokenize("a '$x'")[1] and "$" not in tokenize('a "\\$x"')[1] and "$" in tokenize('a "$x"')[1]
    assert options(["-am", "-n", "--no-verify"], {"-m"}) == ["-a", "-m", "--no-verify"]
    assert options(["-m", "x", "-nq"], {"-m"}) == ["-m", "-n", "-q"]
    print("ok")


if __name__ == "__main__":
    if sys.argv[1:] == ["--test"]:
        self_check()
