import subagents from '../../fixtures/sessions/subagents'
import { expect, test } from 'claude-code/testing'
import type { FileNode, Graph } from '../../types'
import { mount, node, seedState, start, ui } from './kit'

const DRAWN = ['terminal', 'desktop'] as const

type Result = { value: { exitCode: number; stdout: string; stderr: string } } | { deny: string }
const exits = (exitCode: number, stderr = '', stdout = ''): Result => ({ value: { exitCode, stdout, stderr } })

/** The editor beneath the mod: every `process.run` that isn't `git` is kept and answered with `answer`, a `deny` rejecting it. No program starts. */
function editor(on: any, answer: Result = exits(0)) {
  const runs: { argv: string[]; init: unknown }[] = []
  on('process.run', (_$: any, e: any) => {
    if (e.argv[0] === 'git') return exits(128)
    runs.push({ argv: [...e.argv], init: e.init })
    return answer
  })
  return runs
}

/** Mounts the pane of a session in `/w` with `file` selected, and presses `o`. */
async function pressO($: any, on: any, file: FileNode, surface: 'terminal' | 'desktop' = 'terminal') {
  const { toasts } = ui(on)
  const graph: Graph = { seq: 1, files: { [file.path]: file }, edges: [], decisions: [], compactions: [] }
  seedState(on, { graph, selected: file.path })
  await start($)
  await (await mount($, surface)).press({ key: 'card-o' })
  return toasts
}

for (const surface of DRAWN)
  test(`F11-AC9 o on "src/my file.ts" at line 3 in /w runs code -g with the path and line as one argument, on ${surface}`, async ($, on) => {
    const runs = editor(on)
    expect(await pressO($, on, node('src/my file.ts', 1, { line: 3 }), surface)).toEqual([])
    expect(runs).toEqual([{ argv: ['code', '-g', '/w/src/my file.ts:3'], init: { timeoutMs: 10_000 } }])
  })

test('F14-AC6 "idea --line {line} {path}" on /w/a b.ts at line 7 fills each value into its own argument', { options: { editorCommand: 'idea --line {line} {path}' } }, async ($, on) => {
  const runs = editor(on)
  await pressO($, on, node('a b.ts', 1, { line: 7 }))
  expect(runs.map(r => r.argv)).toEqual([['idea', '--line', '7', '/w/a b.ts']])
})

test('F14-AC7 "zed" names no {path}, so src/a.ts comes last', { options: { editorCommand: 'zed' } }, async ($, on) => {
  const runs = editor(on)
  await pressO($, on, node('src/a.ts', 1))
  expect(runs.map(r => r.argv)).toEqual([['zed', '/w/src/a.ts']])
})

for (const editorCommand of ['', ' \t'])
  test(`F14-R4 the setting ${JSON.stringify(editorCommand)} means the default, and a file without a known line opens at line 1`, { options: { editorCommand } }, async ($, on) => {
    const runs = editor(on)
    await pressO($, on, node('src/a.ts', 1, { line: null }))
    expect(runs.map(r => r.argv)).toEqual([['code', '-g', '/w/src/a.ts:1']])
  })

// NFR-S4: a repository chooses its file names, so a name may look like the template, like a pattern of String.replace, or like an option.
const CRAFTED: [name: string, argument: string][] = [
  ['a {line}.ts', '/w/a {line}.ts'],
  ['{path}.ts', '/w/{path}.ts'],
  ["$& $1 $$ $` $'.ts", "/w/$& $1 $$ $` $'.ts"],
  ['-rf --wait.ts', '/w/-rf --wait.ts'],
  ['a\n--wait\t"b" \'c\'.ts', '/w/a\n--wait\t"b" \'c\'.ts'],
  ['$(touch x);`id`|sh.ts', '/w/$(touch x);`id`|sh.ts'],
  ['/x/other repo/-b.ts', '/x/other repo/-b.ts'], // outside the working directory: stored absolute (I4)
  ['c:/x/b.ts', 'c:/x/b.ts'],
]
for (const [path, argument] of CRAFTED)
  test(`NFR-S4 the path ${JSON.stringify(path)} stays one argument, whole and absolute, and is not filled in again`, { options: { editorCommand: 'zed --at={line}:{path}:{line} {path} -n' } }, async ($, on) => {
    const runs = editor(on)
    await pressO($, on, node(path, 1, { line: 7 }))
    expect(runs.map(r => r.argv)).toEqual([['zed', `--at=7:${argument}:7`, argument, '-n']])
  })

test('NFR-S4 a setting that names no program, "{path}", never runs the file itself', { options: { editorCommand: '{path}' } }, async ($, on) => {
  const runs = editor(on)
  await pressO($, on, node('build.sh', 1))
  expect(runs.map(r => r.argv)).toEqual([['{path}', '/w/build.sh']]) // no such program: the toast says so
})

// The recorded subagent's Edit of login.ts in its worktree (fixtures/sessions/subagents.ts), one node with the repository's file (I4).
const cwd = (subagents.events[0]!.input as any).cwd as string
const wtEdit = subagents.events.find((r: any) => r.event === 'tool.call' && r.input.agentId && r.input.tool === 'Edit') as any
const line = 20 // where it adds its comment; its hunk starts at 17, with three unchanged lines

test('F11-R6 a change in a subagent\'s worktree opens the worktree\'s copy, which holds it, at the changed line; after the conversation\'s own edit, the working tree\'s file (DERIVED: the recorded Edit as a main-loop row)', async ($, on) => {
  ui(on)
  const runs = editor(on)
  on('tool.call', () => wtEdit.result)
  await $.session.start({ cwd, surface: null, isInteractive: false })
  await $.tool.call(wtEdit.input)
  const pane = await mount($, 'terminal')
  await pane.press({ key: 'src/auth/login.ts' })
  await pane.press({ key: 'card-o' })
  await $.tool.call({ ...wtEdit.input, agentId: undefined, file_path: `${cwd}/src/auth/login.ts` })
  await pane.press({ key: 'card-o' })
  expect(wtEdit.input.file_path).toBe(`${cwd}/.claude/worktrees/agent-${wtEdit.input.agentId}/src/auth/login.ts`)
  expect(runs.map(r => r.argv)).toEqual([['code', '-g', `${wtEdit.input.file_path}:${line}`], ['code', '-g', `${cwd}/src/auth/login.ts:${line}`]])
})

for (const [reason, opened] of [
  ['created by `sh -c "x > b.ts"` in worktree agent-a1', '/w/.claude/worktrees/agent-a1/src/b.ts'],
  ['changed by `echo in worktree agent-a1`', '/w/src/b.ts'],
  ['changed by `echo ` in worktree agent-a1`', '/w/src/b.ts'],
  ['changed by `echo ` in worktree ../../x` in worktree agent-a1', '/w/.claude/worktrees/agent-a1/src/b.ts'],
] as const)
  test(`NFR-S4 "${reason}" opens ${opened}: the text of a command never picks the folder`, async ($, on) => {
    const runs = editor(on)
    await pressO($, on, node('src/b.ts', 1, { change: 'edited', reason }))
    expect(runs.map(r => r.argv)).toEqual([['code', '-g', `${opened}:1`]])
  })

for (const surface of DRAWN)
  test(`F11-AC5 exit code 1 with "code: not found" is a toast on ${surface}, and nothing reaches the transcript`, async ($, on) => {
    const logs: any[] = []
    on('ui.log', (_$: any, e: any) => (logs.push(e), { value: undefined }))
    editor(on, exits(1, 'code: not found\n    at line 2\n'))
    expect(await pressO($, on, node('src/a.ts', 1), surface)).toEqual(["Couldn't open the editor: code: not found"])
    expect(logs.filter(l => l.to !== 'debug')).toEqual([])
  })

test('F11-R7 an exit code without a word on stderr is named', async ($, on) => {
  editor(on, exits(3, ' \n', 'x'))
  expect(await pressO($, on, node('src/a.ts', 1))).toEqual(["Couldn't open the editor: exit code 3"])
})

// The engine rejects `process.run` both for a program it can't start and for one it stops at `timeoutMs`; a `deny` rejects the same way.
for (const [what, reason] of [['a program that does not exist', 'spawn code ENOENT'], ['a program that runs past the timeout', 'timed out after 10000ms']])
  test(`F11-R7 ${what} is a toast with the reason, and nothing reaches the transcript`, async ($, on) => {
    const logs: any[] = []
    on('ui.log', (_$: any, e: any) => (logs.push(e), { value: undefined }))
    editor(on, { deny: reason! })
    expect(await pressO($, on, node('src/a.ts', 1))).toEqual([expect.stringMatching(new RegExp(`^Couldn't open the editor: .*${reason}`))])
    expect(logs.filter(l => l.to !== 'debug')).toEqual([])
  })
