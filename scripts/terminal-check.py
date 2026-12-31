#!/usr/bin/env python3
"""NFR-C5: is the graph on the screen of a real terminal? The test kit paints nothing, so only this sees a graph that is hidden.

    python3 scripts/terminal-check.py [claude]      needs the package pyte; scripts/check.sh brings its own

Starts Claude Code in a pseudo terminal, with the pane above the prompt, also in a low window, and beside the conversation. It opens the
graph, moves the pointer onto a file and out of the pane, and looks for the graph each time. Above the prompt there is no room
for all files, so there it turns the wheel until each was on the screen (F17). A stand-in on localhost plays the
model, so it needs no account. The plugin is a copy, because Claude Code writes its API types into the folder it loads.
"""
import fcntl, itertools, json, os, pty, re, select, shutil, signal, struct, subprocess, sys, tempfile, termios, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import pyte

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CLAUDE = shutil.which(sys.argv[1] if len(sys.argv) > 1 else 'claude')
PLACES = {'above the prompt': (100, 44), 'above the prompt in a low window': (100, 34), 'beside the conversation': (160, 45)}
# Of fixtures/sample-app. Claude Code reads them at once, so any can end last, and the graph follows that one. The last here lies more than a page from the top, so that the check often starts there.
FILES = ['src/config.ts', 'src/auth/sessions.ts', 'src/auth/password.ts', 'src/routes/index.ts', 'src/api/users.ts', 'test/helpers.ts', 'package.json', 'src/auth/login.ts', 'src/db/redis.ts']
FAKE_KEY = 'not-a-key-the-model-is-played-on-localhost'


class Model(BaseHTTPRequestHandler):
    """Answers the prompt "go" with a Read of every file, and anything else with a word."""
    protocol_version = 'HTTP/1.1'
    project = ''
    ids = itertools.count()  # Claude Code drops the result of a call whose id it has seen, and would ask again without end

    def log_message(self, *_): pass

    def answer(self, body, kind='application/json', code=200):
        self.send_response(code)
        self.send_header('content-type', kind)
        self.send_header('content-length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self): self.answer(b'{}', code=404)
    def do_HEAD(self): self.answer(b'', code=404)

    def do_POST(self):
        ask = json.loads(self.rfile.read(int(self.headers.get('content-length', 0))) or b'{}')
        if 'count_tokens' in self.path: return self.answer(b'{"input_tokens":100}')
        said = next((m['content'] for m in reversed(ask.get('messages', [])) if m['role'] == 'user'), '')
        texts = [said] if isinstance(said, str) else [b.get('text', '') for b in said if b.get('type') == 'text']
        reads = ask.get('tools') and 'go' in [t.strip() for t in texts]
        if reads: blocks = [{'type': 'tool_use', 'id': f'toolu_{next(self.ids)}', 'name': 'Read', 'input': {'file_path': f'{self.project}/{f}'}} for f in FILES]
        else: blocks = [{'type': 'text', 'text': 'Done.'}]
        stop = 'tool_use' if reads else 'end_turn'
        usage = {'input_tokens': 1000, 'output_tokens': 10, 'cache_creation_input_tokens': 0, 'cache_read_input_tokens': 0}
        message = {'id': f'msg_{next(self.ids)}', 'type': 'message', 'role': 'assistant', 'model': ask.get('model'), 'content': [], 'stop_reason': None, 'stop_sequence': None, 'usage': usage}
        if not ask.get('stream'): return self.answer(json.dumps({**message, 'content': blocks, 'stop_reason': stop}).encode())
        events = [('message_start', {'message': message})]
        for i, b in enumerate(blocks):
            if b['type'] == 'text': start, delta = {**b, 'text': ''}, {'type': 'text_delta', 'text': b['text']}
            else: start, delta = {**b, 'input': {}}, {'type': 'input_json_delta', 'partial_json': json.dumps(b['input'])}
            events += [('content_block_start', {'index': i, 'content_block': start}), ('content_block_delta', {'index': i, 'delta': delta}), ('content_block_stop', {'index': i})]
        events += [('message_delta', {'delta': {'stop_reason': stop, 'stop_sequence': None}, 'usage': usage}), ('message_stop', {})]
        self.answer(''.join(f'event: {name}\ndata: {json.dumps({"type": name, **data})}\n\n' for name, data in events).encode(), 'text/event-stream')


class Terminal:
    """Claude Code on a screen of `columns` × `rows` that can be read."""
    # What pyte would print as text.
    UNKNOWN = re.compile(rb'\x1b\[[<>=][0-9;]*u|\x1b\[\?[0-9;]*u|\x1b\[>[0-9;]*[a-zA-Z]|\x1bP.*?\x1b\\', re.S)
    # A sequence whose end comes with the next read.
    UNFINISHED = re.compile(rb'\x1b(\[[0-9;<=>?]*|P[^\x1b]*\x1b?)?$')

    def __init__(self, columns, rows, project, plugin, config, port):
        self.screen = pyte.Screen(columns, rows)
        self.stream = pyte.ByteStream(self.screen)
        self.rest = b''
        self.pid, self.fd = pty.fork()
        if self.pid == 0:
            os.chdir(project)
            env = {k: v for k, v in os.environ.items() if not k.startswith(('CLAUDE', 'ANTHROPIC', 'TMUX')) and k not in ('AI_AGENT', 'CI')}
            env.update(TERM='xterm-256color', COLORTERM='truecolor', CLAUDE_CONFIG_DIR=config, ANTHROPIC_API_KEY=FAKE_KEY, ANTHROPIC_BASE_URL=f'http://127.0.0.1:{port}',
                       DISABLE_AUTOUPDATER='1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC='1')
            os.execve(CLAUDE, ['claude', '--plugin-dir', plugin, '--settings', '{"tui":"fullscreen"}'], env)
        fcntl.ioctl(self.fd, termios.TIOCSWINSZ, struct.pack('HHHH', rows, columns, 0, 0))
        os.kill(self.pid, signal.SIGWINCH)

    def rows(self): return [r.rstrip() for r in self.screen.display]

    def run(self, seconds, until=None):
        """Reads what is painted for `seconds`, or until the screen shows `until`; says whether it does."""
        end = time.time() + seconds
        while time.time() < end:
            if select.select([self.fd], [], [], .05)[0]:
                try: data = os.read(self.fd, 65536)
                except OSError: data = b''
                if not data: return False  # Claude Code has ended: Linux raises an error, macOS reads nothing
                data = self.rest + data
                unfinished = self.UNFINISHED.search(data)
                self.rest = unfinished.group() if unfinished else b''
                data = data[:len(data) - len(self.rest)]
                if b'\x1b[c' in data or b'\x1b[0c' in data: os.write(self.fd, b'\x1b[?62;22c')
                if b'\x1b[?u' in data: os.write(self.fd, b'\x1b[?0u')
                self.stream.feed(self.UNKNOWN.sub(b'', data))
            elif until and any(until in r for r in self.rows()): return True
        return until is None

    def say(self, text):
        os.write(self.fd, text.encode())
        self.run(.8)
        os.write(self.fd, b'\r')

    def point(self, x, y):
        os.write(self.fd, f'\x1b[<35;{x + 1};{y + 1}M'.encode())
        self.run(1)

    def wheel(self, x, y):
        os.write(self.fd, f'\x1b[<65;{x + 1};{y + 1}M'.encode())
        self.run(.5)

    def page_up(self):
        os.write(self.fd, b'\x1b[5~')
        self.run(.3)

    def end(self):
        try: os.killpg(self.pid, signal.SIGKILL)
        except (ProcessLookupError, PermissionError): pass  # it has ended by itself
        os.close(self.fd)  # first: macOS keeps a process that has ended until its terminal is closed
        os.waitpid(self.pid, 0)


HEADER, FRAME, FILE, LABEL = 'CC Graph  g:', '╭─ src/auth/ ', '● login.ts', '▎src/auth/login.ts'


def look(t):
    """The pane's top row, its left column and its rows from there on; no rows where there is no pane."""
    rows = t.rows()
    top = next((y for y, r in enumerate(rows) if HEADER in r), None)
    if top is None: return 0, 0, []
    left = rows[top].index(HEADER) - 2
    return top, left, [r[left:] for r in rows[top:]]


def problem(t, is_beside):
    """What is wrong with the graph, or None."""
    if not t.run(30, '❯'): return 'Claude Code did not start'
    t.run(2)
    t.say('go')
    if not t.run(30, ' Done.'): return 'the files were not read'
    t.say('/cc-graph')
    if not t.run(15, HEADER): return 'the pane did not open'
    t.run(3)
    for _ in range(10):  # it follows Claude to a file further down, which can be pages from the top
        if not any('↑ ' in r for r in look(t)[2]): break
        t.page_up()
    else: return 'Page Up does not lead to the top of the graph'
    top, left, opened = look(t)
    if (left > t.screen.columns // 4) != is_beside: return f'the pane is not there but at column {left}'
    if any('Graph needs a taller pane' in r for r in opened): return 'the list is drawn, so this checks nothing: give it more rows'
    file = next(((left + r.index(FILE) + 3, top + y) for y, r in enumerate(opened) if FILE in r), None)
    # The list has no frames, so this can't pass on it.
    if not file or not any(FRAME in r for r in opened): return 'the graph is not on the screen when it opens'
    wrong = scroll_problem(t, opened, left + 2, file[1], is_beside)
    if wrong: return wrong
    size = lambda rows: sum(r.count(c) for r in rows for c in '╭╮╰╯▄▀┼▼●')
    for when, spot, labelled in (('under the pointer', file, True), ('after the pointer left', (1, 1), False)):
        t.point(*spot)
        rows = look(t)[2]
        # In a low pane the label can lie over the frame's title, so under the pointer only how much is drawn counts.
        if not (labelled or any(FRAME in r for r in rows)) or size(rows) < .8 * size(opened): return f'the graph is hidden {when}'
        if any(LABEL in r for r in rows) != labelled: return f'the label of the file is {"missing" if labelled else "still there"} {when}'

def scroll_problem(t, opened, x, y, fits):
    """F17: what is wrong with a graph that has more rows than the pane, shown from its top, under the wheel at `x`, `y`; or None. The graph is at its top again then."""
    more = re.search(r'↓ (\d+) rows? ', '\n'.join(opened))
    if fits == bool(more): return 'the graph scrolls where all files fit, or does not where they do not'
    around = lambda rows: [r for r in rows if HEADER in r or ' now ' in r]
    screens = [opened]
    # Before the pointer was on a file: until then the pointer layer has drawn nothing, and the old graph once stayed on the screen.
    for n in range(1, int(more[1]) + 1 if more else 1):
        t.wheel(x, y)
        screens.append(look(t)[2])
        if not any(f'↑ {n} ' in r for r in screens[-1]): return f'the graph did not move with tick {n} of the wheel'
        if around(screens[-1]) != around(opened): return 'the header or the now line moved with the graph'
    unseen = [f for f in FILES if not any(f'● {os.path.basename(f)}' in r for rows in screens for r in rows)]
    if unseen: return f'{", ".join(unseen)}: not in the graph at any row'
    for _ in screens[1:]: t.page_up()
    graph = lambda rows: rows[:next(y for y, r in enumerate(rows) if ' now ' in r)]
    if graph(look(t)[2]) != graph(opened): return 'the graph is not as it was after Page Up'


def check(folder):
    """Prints for each place whether the graph is there; says whether it is missing in one."""
    project, plugin = f'{folder}/sample-app', f'{folder}/plugin'
    shutil.copytree(f'{ROOT}/fixtures/sample-app', project)
    for part in ('.claude-plugin', 'hooks', 'types'): shutil.copytree(f'{ROOT}/{part}', f'{plugin}/{part}')
    # Without a repository the footer says so, which costs the graph a row.
    for args in (['init', '-q'], ['add', 'src', 'test', 'package.json'], ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'start']): subprocess.run(['git', '-C', project, *args], check=True)
    Model.project = project
    server = ThreadingHTTPServer(('127.0.0.1', 0), Model)
    server.handle_error = lambda *_: None  # Claude Code is killed while it is connected
    threading.Thread(target=server.serve_forever, daemon=True).start()
    failed = False
    for place, (columns, rows) in PLACES.items():
        config = f'{folder}/config-{columns}-{rows}'
        os.mkdir(config)
        with open(f'{config}/.claude.json', 'w') as f:
            json.dump({'hasCompletedOnboarding': True, 'customApiKeyResponses': {'approved': [FAKE_KEY[-20:]]}, 'projects': {project: {'hasTrustDialogAccepted': True}}}, f)
        t = Terminal(columns, rows, project, plugin, config, server.server_port)
        try: wrong = problem(t, place == 'beside the conversation')
        finally: t.end()
        print(f'terminal-check: {columns} × {rows}, {place}: {wrong or "ok"}')
        if wrong: print('\n'.join(['The screen:', *(f'    {r}' for r in t.rows() if r)]), flush=True)
        failed |= wrong is not None
    return failed


if __name__ == '__main__':
    if not CLAUDE: sys.exit('terminal-check: there is no claude to start')
    folder = os.path.realpath(tempfile.mkdtemp())
    try: failed = check(folder)
    finally: shutil.rmtree(folder, ignore_errors=True)
    sys.exit(failed)
