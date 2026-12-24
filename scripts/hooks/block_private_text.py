"""Keeps private text out of this public repository.

As a PreToolUse hook (Claude Code and Codex): checks what a `gh` command posts, and refuses what it can't read.
Exit code 2 blocks the command and shows stderr to the agent.
As the Git hook .githooks/pre-push: python3 scripts/hooks/block_private_text.py --push
In CI, for every tracked file: python3 scripts/hooks/block_private_text.py --files
Self-check: python3 scripts/hooks/block_private_text.py --test

Words and phrases only you may know about go into .git/private-words, one per line. It is never committed.
"""
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from shell import LITERAL, arguments_of, commands, heredocs, plain

ANYONE = r"(?!(?:user|runner|me|you|dev|ada|x)(?![\w.-]))"  # names that stand for nobody
PATTERNS = {
    "a home folder": rf"/(?:Users|home)/{ANYONE}[A-Za-z][\w.-]*|[A-Za-z]:\\+Users\\+{ANYONE}[A-Za-z][\w.-]*|-Users-(?!(?:user|me)\b)[A-Za-z]\w*",
    "an email address": r"(?i)\b[\w.+-]+@(?!(?:example\.(?:com|org)|anthropic\.com|users\.noreply\.github\.com|github\.com)\b)[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|org|net|de|io|dev|me|eu|co|uk|ch|at|fr|nl|app|ai|info)\b",
    "a secret": r"\b(?:gh[pousr]_|github_pat_|sk-ant-)[\w-]{10,}",
    "a session": r"\bsession_[0-9A-Za-z]{10,}",  # Claude Code asks agents to end commits and pull requests with its link
    "a connected account": r"\bmcp__claude_ai_\w+",
    # Claude Code writes an entry for each tool of the person's servers into .claude-plugin/types/claude-code-mcp.
    "a connected server": r"""(?m)^[ \t]*(?:readonly[ \t]+)?["']?mcp__[\w-]+["']?\??[ \t]*:""",
}

AREAS = {"issue", "pr", "release", "gist", "label", "repo", "project", "api"}
READS = {"view", "list", "ls", "status", "diff", "checks", "checkout", "co", "download", "clone", "watch", "browse", "verify", "verify-asset"}
TEXT = {"-b", "--body", "-t", "--title", "-n", "--notes", "-d", "--description", "-c", "--comment", "--subject"}
FIELDS = {"-f", "--raw-field", "-F", "--field"}
TEXT_FIELDS = {"body", "title", "description", "message", "name", "content"}


def git(folder, *arguments):
    return subprocess.run(["git", *arguments], cwd=folder, capture_output=True, text=True, errors="replace").stdout


def private_words(folder):
    shared = git(folder, "rev-parse", "--git-common-dir").strip()
    path = Path(folder) / (shared or ".git") / "private-words"
    return [line.strip() for line in path.read_text().splitlines() if line.strip()] if path.is_file() else []


def findings(text, words=()):
    found = [(kind, m.group().strip()) for kind, pattern in PATTERNS.items() for m in re.finditer(pattern, text)]
    return list(dict.fromkeys(found + [("a private word", w) for w in words if re.search(rf"(?<!\w){re.escape(w)}(?!\w)", text, re.I)]))


class Unreadable(Exception):
    pass


class Post:
    """What one `gh` command publishes."""

    def __init__(self, command, folder, stdin):
        self.command, self.folder, self.stdin, self.texts = command, folder, stdin, []

    def file(self, name):
        name = plain(name)
        if name == "-":
            if self.stdin != "<<":  # a here-document is checked with the command
                raise Unreadable("text from a pipe")
            return ""
        before = self.command[:self.command.find(name.rsplit("/", 1)[-1])]
        try:
            text = (self.folder / Path(name).expanduser()).read_text(errors="replace")
        except (OSError, ValueError, RuntimeError):
            raise Unreadable(f"the file {name}")
        if not re.search(r"\bgh\b", before):
            raise Unreadable(f"the file {name}, which this same command may change")
        return text

    def text(self, word):
        def content(match):
            text = self.file(match[2])
            return "".join(LITERAL.get(c, c) for c in text)

        word = re.sub(r"\$\(\s*cat\s+<<-?\s*['\"]?[\w-]+['\"]?\s*\)", "", word)
        word = re.sub(r"\$\(\s*(?:cat\s+|<\s*)(['\"]?)([^\s'\"()<>|;&$`]+)\1\s*\)", content, word)
        if re.search(r"\$[A-Za-z_({]|`|(?:^|=)\$$", word):
            raise Unreadable(f"text the shell fills in ({plain(word)[:60]})")
        return word

    def read(self, area, arguments):
        files = {"--input"} if area == "api" else {"-F", "--body-file", "--notes-file"} | ({"-T", "--template"} if area == "pr" else set())
        rest = list(arguments)
        while rest:
            word = rest.pop(0)
            if word.startswith("--"):
                flag, glued, value = word.partition("=")
            elif re.match(r"-[A-Za-z]", word):
                flag, value = word[:2], word[2:]
                glued = value
            else:
                flag, glued, value = None, "", ""
            known = flag in files or (flag in FIELDS if area == "api" else flag in TEXT)
            if known and not glued:
                if not rest:
                    raise Unreadable(f"the value of {flag}")
                value = rest.pop(0) if flag in files or area == "api" else rest[0]
            if flag in files:
                self.texts.append(self.file(value))
            elif area == "api" and flag in FIELDS:
                key, _, field = value.partition("=")
                if flag in ("-F", "--field") and field.startswith("@"):
                    self.texts.append(self.file(field[1:]))
                else:
                    self.texts.append(self.text(field) if key in TEXT_FIELDS else field)
            elif known:
                self.texts.append(self.text(value))
            elif area in ("gist", "release") and not flag and self.is_file(word):
                self.texts += [Path(word).name, self.file(word)]
            else:
                self.texts.append(word)

    def is_file(self, word):
        try:
            return (self.folder / Path(plain(word)).expanduser()).is_file()
        except (OSError, ValueError, RuntimeError):
            return False


def posts(arguments):
    """(area, its arguments) when this `gh` command publishes something, else None."""
    rest, i = [], 0
    while i < len(arguments):  # -R and --hostname may stand anywhere
        if arguments[i] in ("-R", "--repo", "--hostname"):
            i += 2
            continue
        rest.append(arguments[i])
        i += 1
    while rest and rest[0].startswith("-"):
        rest.pop(0)
    if len(rest) < 2 or rest[0] not in AREAS:
        return None
    area, rest = rest[0], rest[1:]
    if area != "api":
        return None if rest[0] in READS else (area, rest)
    line = " ".join(rest)
    method = re.search(r"(?:^| )(?:-X|--method)[ =]?(\w+)", line)
    writes = method[1].upper() != "GET" if method else re.search(r"(?:^| )(?:-f|-F|--raw-field|--field|--input)", line)
    return (area, rest) if writes else None


def published(command, folder):
    """The text the `gh` commands in it publish. Raises Unreadable when some of it can't be checked."""
    texts = []
    for where, words, stdin in commands(command, folder):
        post = posts(arguments_of("gh", words) or [])
        if post:
            reader = Post(command, where, stdin)
            reader.read(*post)
            texts += reader.texts
    if texts:
        for text, expands in heredocs(command):
            if expands:
                raise Unreadable("a here-document the shell fills in (quote its first word: <<'E')")
            texts.append(text)
    return plain("\n".join(texts))


def pushed(folder, lines):
    """What a push publishes: names, authors, messages and added lines of every commit no remote has. Lines are those Git gives pre-push.
    Raises when Git fails, so a push that couldn't be read is refused."""
    def read(*arguments):
        return subprocess.run(["git", *arguments], cwd=folder, capture_output=True, text=True, errors="replace", check=True).stdout

    texts = []
    for line in lines:
        _, commit, remote_ref, _ = line.split()
        if not commit.strip("0"):
            continue  # deletes a branch
        texts.append(remote_ref)
        if read("cat-file", "-t", commit).strip() == "tag":
            texts.append(read("cat-file", "-p", commit))
        # The options keep a person's Git settings and .gitattributes from changing or hiding lines.
        # remerge: of a merge, only what was changed by hand
        def log(*arguments):
            return read("log", "--no-color", "--no-show-signature", "--diff-merges=remerge", *arguments, commit, "--not", "--remotes")

        texts.append(log("--no-patch", "--format=%an <%ae>%n%cn <%ce>%n%B"))
        texts += ["/" + name for name in log("--name-only", "--diff-filter=d", "-z", "--format=").split("\0")]
        patch = log("--patch", "--text", "--no-ext-diff", "--no-textconv", "--format=")
        texts += [added[1:] for added in patch.split("\n") if added.startswith("+")]
    return "\n".join(texts)


def self_check():
    home, mail = "/Us" + "ers/kim/x", "kim@" + "mail.com"  # split, so that this file passes its own check
    for text in ["https://claude.ai/code/sess" + "ion_01AbCdEfGhIjKlMn", home, "/home/" + "kim", "-Us" + "ers-kim-x", "/Us" + "ers/me-lastname/x", "C:" + r"\Users\kim\x", mail, "Kim@" + "Mail.com",
                 "gh" + "p_abcdefghijkl", "mcp__claude" + "_ai_Docs__read",
                 "  interface McpToolInputs {\n    mcp__" + "notes__save: {\n", "    \"mcp__" + "my-notes__save\": {",
                 "    mcp__" + "notes__save: Record<string, unknown>;", "    mcp__" + "notes__save?: {", "    readonly mcp__" + "notes__save:\n      {"]:
        assert findings(text), f"should find: {text!r}"
    for text in ["/Users/me/x", "/home/user/.claude", "-Users-me-x", "noreply@anthropic.com", "git@github.com:o/r", "a@example.com", "cc-graph@cc-graph",
                 '   * interface McpToolInputs { "mcp__my_server__send": { to: string } }', '"name": "mcp__connected_server__batch",']:
        assert not findings(text), f"should allow: {text!r}"
    for word, text in [("+4915112345", "call +4915112345 now"), ("@kimhandle", "ask @kimhandle there"), ("Acme Corp", "for acme corp.")]:
        assert findings(text, [word]), f"should find: {word!r}"
    assert not findings("a corp thing, Acmeish", ["Acme Corp", "acme"]), "part of a phrase or a word"

    with tempfile.TemporaryDirectory() as root:
        folder, tree = Path(root) / "main", Path(root) / "tree"
        folder.mkdir()

        def run(*arguments):
            git(folder, "-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=none", *arguments)

        def write(name, text):
            (folder / name).write_text(text)

        def blocked(command):
            try:
                return findings(published(command, folder), private_words(folder))
            except Unreadable as reason:
                return str(reason)

        run("init", "-b", "main")
        write("body.md", f"see {home}")
        write("clean.md", "see src/a.ts and `$x`")
        for command in [
            f"gh issue create --title x --body 'in {home}'", "gh issue create -t x --body-file body.md", "gh pr edit 3 --body-file=body.md",
            "gh issue create -t x -Fbody.md", 'gh issue create -t x --body "$(cat body.md)"', 'gh issue create -t x --body "$(< body.md)"',
            "gh api repos/o/r/issues -F body=@body.md", "gh api repos/o/r/issues --input body.md", f"gh api -X PATCH repos/o/r/issues/1 -f body={home}",
            f"cd . && gh issue comment 3 --body {mail}", f"gh pr create --body \"$(cat <<'E'\n{home}\nE\n)\"", f"gh pr create -F - <<'E'\n{home}\nE",
            f"gh -R o/r issue create --body {home}", f"gh issue -R o/r create --body {home}", f"gh issue create -t x --body '{'long ' * 300}{home}'",
            f"open x#y && gh issue create --body {home}", f"gh issue create > out.txt --body {home}", f"for i in 1 2; do gh issue comment $i -b {home}; done",
            "gh gist create body.md", "gh release create v1 body.md", f"gh pr close 3 -c {home}",
            # what can't be read is refused
            'gh issue create -t x --body "$TEXT"', "gh issue create -t x --body $(cat clean.md)", "gh issue create -t x --body `cat clean.md`",
            'gh issue create -t x --body "$(python3 x.py)"', "gh issue create -t x --body-file missing.md", "cat clean.md | gh issue create -t x -F -",
            "gh pr create -F - <<E\n$TEXT\nE", "sed -i s/a/b/ clean.md && gh issue create -t x -F clean.md", "echo x > clean.md; gh issue create -t x -F clean.md",
        ]:
            assert blocked(command), f"should block: {command[:120]!r}"
        for command in [
            "gh issue create -t x --body-file clean.md", 'gh issue create -t x --body "$(cat clean.md)"', f"cd {folder} && gh issue create -t x -F clean.md",
            f"gh issue create -t x -F {folder}/clean.md", "gh issue create -t x --body 'calls `$.fs` and $HOME'", 'gh issue create -t x --body "a \\`b\\` \\$c"',
            "gh pr create -t x -F - <<'E'\nsee `$x`\nE", "gh issue edit $n --add-label bug", "gh api repos/$R/issues/$i -X PATCH -f state=closed",
            f"ls {home}", f"git -C {home} status", f"cd {home} && gh pr view 17", f"gh pr diff 3 > {home}", f"cd {home} && gh api repos/o/r/issues --jq '.[].title'",
            f"gh issue create -t x -F clean.md > {home}", f"echo {mail}", f"grep gh {home}", "gh auth status",
        ]:
            assert not blocked(command), f"should allow: {command!r}, but: {blocked(command)!r}"

        def push(ref="HEAD", name="refs/heads/x"):
            return findings(pushed(folder, [f"{ref} {git(folder, 'rev-parse', ref).strip()} {name} {'0' * 40}"]), private_words(folder))

        def commit(message, name="clean.md", text=None):
            write(name, text or message)
            run("add", name)
            run("commit", "-m", message)

        def on_remote():
            run("update-ref", "refs/remotes/origin/main", "HEAD")

        commit("x")
        assert not push(), "a clean push"
        assert push(name=f"refs/heads/{home}"), "a branch name"
        commit("y", "a.md", home)
        run("rm", "a.md")
        run("commit", "-m", "z")
        assert push(), "an earlier commit still holds it"
        on_remote()
        assert not push(), "already public"
        commit(f"x\n\n- see {home}\n  {mail}", "clean.md", "1")
        assert {kind for kind, _ in push()} == {"a home folder", "an email address"}, "a list in a commit message"
        on_remote()
        run("tag", "-a", "v1", "-m", f"see {home}")
        assert push("v1", "refs/tags/v1"), "a tag's message"
        run("switch", "-c", "side")
        commit("side", "clean.md", "side")
        run("switch", "main")
        commit("main", "clean.md", "main")
        run("merge", "side")
        commit("merged", "clean.md", f"both {home}")
        assert len(git(folder, "log", "-1", "--format=%P").split()) == 2, "the test needs a real merge"
        assert push(), "text added while merging"
        assert not findings(pushed(folder, [f"(delete) {'0' * 40} refs/heads/x {'1' * 40}"])), "deleting a branch"

        on_remote()
        assert not push(), "all of it is public"
        run("config", "color.ui", "always")
        commit("colour", "clean.md", home)
        assert push(), "a diff in colour"
        run("config", "--unset", "color.ui")
        on_remote()
        commit("binary", "a.bin", f"\0{home}\0")
        assert push(), "a binary file"
        on_remote()
        write(".gitattributes", "*.txt -diff")
        run("add", ".gitattributes")
        commit("no diff", "a.txt", home)
        assert push(), "a file marked -diff"
        on_remote()
        (folder / home[1:]).parent.mkdir(parents=True)
        run("mv", "clean.md", home[1:])
        run("commit", "-m", "moved")
        assert push(), "the new path of a renamed file"
        on_remote()
        run("commit", "--allow-empty", "-m", "x", "--author", f"Kim <{mail}>")
        assert push(), "the author's email"
        on_remote()
        run("-c", f"user.email={mail}", "tag", "-a", "v2", "-m", "x")
        assert push("v2", "refs/tags/v2"), "the tagger's email"
        try:
            pushed(folder, [f"refs/heads/x {'1' * 40} refs/heads/x {'0' * 40}"])
        except subprocess.CalledProcessError:
            pass
        else:
            raise AssertionError("when Git fails, the push must not pass unchecked")

        (folder / ".git/private-words").write_text("Secretproject\nAcme Corp\n")
        run("worktree", "add", str(tree))
        for path in (folder, tree):
            assert private_words(path) == ["Secretproject", "Acme Corp"], f"the list in {path.name}"
        assert blocked("gh issue create -t x --body 'like secretproject'"), "a private word"
    print("ok")


def check_files():
    folder = git(".", "rev-parse", "--show-toplevel").strip()
    words, problems = private_words(folder), []
    for name in filter(None, git(folder, "ls-files", "-z").split("\0")):
        problems += [f"{name}: {kind}: {value}" for kind, value in findings(f"{name}\n{git(folder, 'show', f':{name}')}", words)]
    print("\n".join(problems) or "ok")
    sys.exit(bool(problems))


def refuse(reason):
    print(f"Blocked: this repository is public, and {reason}", file=sys.stderr)
    sys.exit(2)


def listed(found):
    return "; ".join(f"{kind} ({value})" for kind, value in found)


if __name__ == "__main__":
    if sys.argv[1:] == ["--test"]:
        self_check()
    elif sys.argv[1:] == ["--files"]:
        check_files()
    elif sys.argv[1:2] == ["--push"]:
        found = findings(pushed(".", sys.stdin.read().splitlines()), private_words("."))
        if found:
            refuse(f"these commits hold {listed(found)}. Removing it in a new commit isn't enough: rewrite the commit that holds it.")
    else:
        event = json.load(sys.stdin)
        folder, command = event.get("cwd") or ".", event.get("tool_input", {}).get("command", "")
        try:
            found = findings(published(command, folder), private_words(folder))
        except Unreadable as what:
            refuse(f"{what} can't be checked. Write the text to a file in one command, then post it with --body-file in the next.")
        except Exception as error:  # a bug here must not let text through unchecked
            if re.search(r"\bgh\b", command):
                refuse(f"the check for private text failed: {error!r}")
            raise
        if found:
            refuse(f"the text holds {listed(found)}. Remove it.")
