import readWhole from '../../fixtures/tool-results/read-whole'
import editResult from '../../fixtures/tool-results/edit-replace-all'
import writeCreate from '../../fixtures/tool-results/write-create'
import { expect, mock, test } from 'claude-code/testing'
import { commands, engine, graphOf, SILENT, start, turn, written } from './kit'

// F06: an import leads to the file it names, whichever of the two Claude opens first, and never to one that isn't there.
// Every text here is DERIVED: the recorded Read, Edit and Write with other content.
const read = (content: string, over: object = {}) => ({ ...readWhole.result, file: { ...readWhole.result.file, content, ...over } })
const edges = async () => (await graphOf())!.edges.map(e => `${e.from} -> ${e.to}${e.guessed ? ' ?' : ''}${e.blind ? ' !' : ''}`)
const files = async () => Object.keys((await graphOf())!.files).sort()

/** `git ls-files` as it answers `:(glob)` pathspecs for a repository at /w that holds `tracked`. */
const lsFiles = (argv: string[], tracked: string[]) => {
  const specs = argv.slice(argv.indexOf('--') + 1).map(s => {
    expect(s).toMatch(/^:\(glob\)/)
    return new RegExp(`^${s.slice(7).replace(/\\(.)|\*|[.+^${}()|]/g, (m, c) => (c ? `\\${c}` : m === '*' ? '[^/]*' : `\\${m}`))}$`)
  })
  return tracked.filter(f => specs.some(s => s.test(f))).map(f => `${f}\0`).join('')
}

/** A session in a repository that holds `tracked` (null: no repository). `open` reads a file with the given text; `grep` is what `git grep` prints. */
async function session($: any, on: any, tracked: string[] | null, grep = '') {
  const clock = mock.clock(on)
  const answer: any = engine(on, readWhole)
  const runs: string[][] = []
  commands(on)
  on('process.run', (_$: any, e: any) => {
    runs.push([...e.argv])
    const [, sub, arg] = e.argv
    const [exitCode, stdout] = !tracked || arg === 'HEAD' ? [128, ''] : sub === 'rev-parse' ? [0, '/w\n'] : sub === 'ls-files' ? [0, lsFiles(e.argv, tracked)] : sub === 'grep' ? [grep ? 0 : 1, grep] : [0, '']
    return { value: { exitCode, stdout, stderr: '' } }
  })
  await start($); await clock.advance(50)
  await turn($); await clock.advance(50)
  const call = async (input: object, result: unknown, text = '') => { Object.assign(answer, { result, text }); await $.tool.call(input) }
  return {
    clock, runs, call, settle: () => clock.advance(200),
    open: async (path: string, content = '', over: object = {}) => call({ tool: 'Read', file_path: `/w/${path}` }, read(content, over)),
    listed: () => runs.filter(r => r[1] === 'ls-files'),
  }
}

for (const [what, from, text, to, wrong] of [
  ['a .tsx file', 'src/cart/Cart.tsx', "import { Button } from '../ui/button'", 'src/ui/button.tsx', 'src/ui/button.ts'],
  ['a folder with an index', 'src/server/cart.ts', "import { db } from './db'", 'src/server/db/index.ts', 'src/server/db.ts'],
  ['a JavaScript file', 'src/a.ts', "import { x } from './util'", 'src/util.js', 'src/util.ts'],
  ['a Python package', 'app/views.py', 'from .models import User', 'app/models/__init__.py', 'app/models.py'],
] as const) {
  test(`F06-R6 ${what} opened after its importer takes the guessed edge, and the file that never was leaves the graph`, async ($, on) => {
    const s = await session($, on, null)
    await s.open(from, text)
    expect(await edges()).toEqual([`${from} -> ${wrong} ?`])
    await s.open(to)
    expect(await edges()).toEqual([`${from} -> ${to}`])
    expect(await files()).toEqual([from, to].sort())
  })

  test(`F06-R6 ${what} Claude never opened is named right with git, before anyone opens it`, async ($, on) => {
    const s = await session($, on, [from, to])
    await s.open(from, text); await s.settle()
    expect(await edges()).toEqual([`${from} -> ${to}`])
    expect(await files()).toEqual([from, to].sort())
    expect((await graphOf())!.files[to]).toMatchObject({ state: 'ghost' })
  })
}

test('F06-R6 the guessed file itself opened: the edge stays and is no guess any more', async ($, on) => {
  const s = await session($, on, null)
  await s.open('src/a.ts', "import './b'")
  await s.open('src/b.ts')
  expect(await edges()).toEqual(['src/a.ts -> src/b.ts'])
})

test('F06-R6 a file of another kind with the same name takes no edge: button.css is not the module ./button', async ($, on) => {
  const s = await session($, on, null)
  await s.open('src/a.tsx', "import { Button } from './button'")
  await s.open('src/button.css')
  await s.open('src/button.test.tsx')
  expect(await edges()).toEqual(['src/a.tsx -> src/button.ts ?'])
})

for (const [spec, to] of [
  ['@/lib/money', 'src/lib/money.ts'], ['~/lib/money', 'src/lib/money.ts'], ['#lib/money', 'src/lib/money.ts'], ['$lib/money', 'src/lib/money.ts'],
  ['@components/cart', 'src/components/cart/index.tsx'], ['src/lib/money', 'src/lib/money.ts'], ['@/config.json', 'src/config.json'],
] as const)
  test(`F06-R5 the alias "${spec}" leads to ${to} where git knows that file`, async ($, on) => {
    const s = await session($, on, ['src/app/page.tsx', to])
    await s.open('src/app/page.tsx', `import x from '${spec}'`); await s.settle()
    expect(await edges()).toEqual([`src/app/page.tsx -> ${to}`])
  })

test('F06-R5 an alias in a package of a monorepo leads to that package\'s own file', async ($, on) => {
  const s = await session($, on, ['apps/web/app/page.tsx', 'apps/web/lib/x.ts', 'apps/api/lib/x.ts'])
  await s.open('apps/web/app/page.tsx', "import x from '@/lib/x'"); await s.settle()
  expect(await edges()).toEqual(['apps/web/app/page.tsx -> apps/web/lib/x.ts'])
})

test('F06-AC9 import x from \'@/lib/x\' adds no edge and no node while nothing says that file exists; an opened one is linked without git', async ($, on) => {
  const s = await session($, on, null)
  await s.open('src/a.ts', "import x from '@/lib/x'")
  expect([await edges(), await files()]).toEqual([[], ['src/a.ts']])
  await s.open('src/lib/x.ts')
  await s.open('src/a.ts', "import x from '@/lib/x'")
  expect(await edges()).toEqual(['src/a.ts -> src/lib/x.ts'])
})

test('F06-AC2 a package is no file, also with git: react, node:fs, lodash/fp and @scope/pkg add nothing', async ($, on) => {
  const s = await session($, on, ['src/a.ts', 'src/b.ts'])
  await s.open('src/a.ts', "import 'react'\nimport 'node:fs'\nimport 'lodash/fp'\nimport '@scope/pkg'"); await s.settle()
  expect([await edges(), await files()]).toEqual([[], ['src/a.ts']])
})

test('F06-R3 a stylesheet and a JSON file are linked by the name the import gives, a picture only once it is opened', async ($, on) => {
  const s = await session($, on, ['src/a.tsx', 'src/app.css', 'src/config.json', 'src/logo.svg'])
  const text = "import './app.css'\nimport config from './config.json'\nimport logo from './logo.svg?react'"
  await s.open('src/a.tsx', text); await s.settle()
  expect(await edges()).toEqual(['src/a.tsx -> src/app.css', 'src/a.tsx -> src/config.json'])
  await s.open('src/logo.svg'); await s.open('src/a.tsx', text)
  expect(await edges()).toContain('src/a.tsx -> src/logo.svg')
})

test('F06-R4 `from app import models` leads to the module app/models.py, a name that is no module to the package', async ($, on) => {
  const s = await session($, on, ['app/__init__.py', 'app/models.py', 'app/views.py', 'backend/core/db.py', 'backend/core/api.py'])
  await s.open('app/views.py', 'from app import models, VERSION'); await s.settle()
  expect(await edges()).toEqual(['app/views.py -> app/__init__.py', 'app/views.py -> app/models.py'])
  await s.open('backend/core/api.py', 'from core.db import Session'); await s.settle() // the package root is not the working directory
  expect(await edges()).toContain('backend/core/api.py -> backend/core/db.py')
})

test('F06-R6 with git, an import of a file that does not exist leaves no file behind', async ($, on) => {
  const s = await session($, on, ['src/a.ts'])
  await s.open('src/a.ts', "import './gone'"); await s.settle()
  expect([await edges(), await files()]).toEqual([[], ['src/a.ts']])
})

test('F06-R7 a whole text without an import it had takes the edge away, and the file nobody opened with it', async ($, on) => {
  const s = await session($, on, null)
  await s.open('src/a.ts', "import './b'\nimport './c'")
  await s.open('src/a.ts', "import './c'", { numLines: 1, startLine: 40, totalLines: 90 }) // a part of a file can't tell
  expect(await edges()).toEqual(['src/a.ts -> src/b.ts ?', 'src/a.ts -> src/c.ts ?'])
  await s.open('src/a.ts', "import './c'")
  expect([await edges(), await files()]).toEqual([['src/a.ts -> src/c.ts ?'], ['src/a.ts', 'src/c.ts']])
})

test('F06-R7 an Edit that removes an import takes its edge away; the imports it leaves alone stay', async ($, on) => {
  const s = await session($, on, null)
  const original = "import { b } from './b'\nimport { c } from './c'\n\nexport const a = b + c\n"
  await s.open('src/a.ts', original)
  await s.open('src/b.ts')
  const edit = { ...editResult.result, filePath: '/w/src/a.ts', originalFile: original, oldString: "import { b } from './b'\n", newString: "import { d } from './d'\n", replaceAll: false }
  await s.call({ tool: 'Edit', file_path: '/w/src/a.ts', old_string: edit.oldString, new_string: edit.newString }, edit)
  expect(await edges()).toEqual(['src/a.ts -> src/c.ts ?', 'src/a.ts -> src/d.ts ?'])
  expect(await files()).toEqual(['src/a.ts', 'src/b.ts', 'src/c.ts', 'src/d.ts']) // b.ts was read
})

test('F06-R7 an Edit whose original text is not in the result only adds', async ($, on) => {
  const s = await session($, on, null)
  await s.open('src/a.ts', "import './b'")
  const edit = { ...editResult.result, filePath: '/w/src/a.ts', originalFile: null, oldString: 'x', newString: "import './c'" }
  await s.call({ tool: 'Edit', file_path: '/w/src/a.ts', old_string: 'x', new_string: 'y' }, edit)
  expect(await edges()).toEqual(['src/a.ts -> src/b.ts ?', 'src/a.ts -> src/c.ts ?'])
})

test('F06-R6 a file written after its importer takes the edge', async ($, on) => {
  const s = await session($, on, null)
  await s.open('src/App.tsx', "import { Nav } from './Nav'")
  await s.call({ tool: 'Write', file_path: '/w/src/Nav.tsx', content: 'x' }, { ...writeCreate.result, filePath: '/w/src/Nav.tsx', content: 'export const Nav = 1' })
  expect(await edges()).toEqual(['src/App.tsx -> src/Nav.tsx'])
})

test('F07-R4 an importer Claude has opened gets its edge too, and is no blind spot', async ($, on) => {
  const s = await session($, on, ['src/a.ts', 'src/b.ts', 'src/c.ts'], "src/a.ts:3:import { b } from './b'\nsrc/c.ts:1:import { b } from '@/b'\n")
  await s.open('src/a.ts', 'export {}', { numLines: 1, startLine: 40, totalLines: 90 }) // a part without its imports
  await s.call({ tool: 'Edit', file_path: '/w/src/b.ts', old_string: 'x', new_string: 'y' }, { ...editResult.result, filePath: '/w/src/b.ts', originalFile: 'x', oldString: 'x', newString: 'y' })
  await s.settle()
  expect((await edges()).sort()).toEqual(['src/a.ts -> src/b.ts', 'src/c.ts -> src/b.ts !'])
})

test('F07-R3 an importer whose alias leads to another file of the same name is no blind spot', async ($, on) => {
  const s = await session($, on, ['lib/x.ts', 'apps/web/lib/x.ts', 'apps/web/app/page.ts'], "apps/web/app/page.ts:1:import x from '@/lib/x'\n")
  await s.call({ tool: 'Edit', file_path: '/w/apps/web/lib/x.ts', old_string: 'x', new_string: 'y' }, { ...editResult.result, filePath: '/w/apps/web/lib/x.ts', originalFile: 'x', oldString: 'x', newString: 'y' })
  await s.settle()
  expect(await edges()).toEqual(['apps/web/app/page.ts -> apps/web/lib/x.ts !'])
})

test('NFR-P6 ten files read at once ask git once for all their imports, off the hook\'s path, by paths after "--" and never for a text', async ($, on) => {
  const s = await session($, on, ['src/0.ts', 'src/shared.tsx'])
  for (let i = 0; i < 10; i++) await s.open(`src/${i}.ts`, "import './shared'\nimport './[id]'")
  expect(s.listed()).toHaveLength(0)
  await s.settle()
  expect(s.listed()).toHaveLength(1)
  const [run] = s.listed()
  expect(run!.slice(0, run!.indexOf('--') + 1)).toEqual(['git', 'ls-files', '-z', '--cached', '--others', '--'])
  expect(run).toContain(':(glob)src/\\[id\\].*')
  expect((await edges()).every(e => e.endsWith('-> src/shared.tsx'))).toBe(true)
  await s.open('src/a.ts', "import './0'") // an opened file needs no git
  await s.settle()
  expect(s.listed()).toHaveLength(1)
})

test('F06-R6 with git, no guess is drawn while it is asked: a file that is not there never comes and goes', async ($, on) => {
  const s = await session($, on, ['src/a.ts', 'src/b.tsx'])
  await s.open('src/a.ts', "import './b'\nimport './gone'")
  expect([await edges(), await files()]).toEqual([[], ['src/a.ts']])
  await s.settle()
  expect(await edges()).toEqual(['src/a.ts -> src/b.tsx'])
  await s.open('src/a.ts', "import './b'\nimport './gone'") // read again, it keeps what git found
  expect(await edges()).toEqual(['src/a.ts -> src/b.tsx'])
})

test('F06-R6 a failing git ls-files leaves the guesses, and says so in no footer', async ($, on) => {
  const clock = mock.clock(on)
  engine(on, { ...readWhole, result: read("import './b'") } as any)
  commands(on)
  on('ui.log', () => ({ value: undefined }))
  ;(on as any)('process.run', (_$: any, e: any) => {
    if (e.argv[1] === 'ls-files') throw new Error('timed out')
    return { value: { exitCode: 0, stdout: e.argv[2] === '--show-toplevel' ? '/w\n' : '', stderr: '' } }
  })
  await start($); await clock.advance(50)
  await $.tool.call({ tool: 'Read', file_path: '/w/src/a.ts' }); await clock.advance(200)
  expect(await edges()).toEqual(['src/a.ts -> src/b.ts ?'])
  expect(written.notes ?? []).toEqual([])
})

test('F06-R6 a file Claude prints in the shell is linked like one it reads', async ($, on) => {
  const s = await session($, on, ['src/a.ts', 'src/ui/index.tsx'])
  const text = "import { Button } from './ui'\n"
  await s.call({ tool: 'Bash', command: 'cat src/a.ts' }, { ...SILENT, stdout: text }, text); await s.settle() // DERIVED
  expect(await edges()).toEqual(['src/a.ts -> src/ui/index.tsx'])
})
