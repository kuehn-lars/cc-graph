import { expect, test } from 'claude-code/testing'
import type { Edge, FileNode, Graph, ThinkingNote } from '../../types'
import { mount, node, seedState, start, ui, writes } from './kit'

const DRAWN = ['terminal', 'desktop'] as const

const imports = (from: string, to: string, over: Partial<Edge> = {}): Edge => ({ from, to, kind: 'import', blind: false, guessed: false, ...over })
const graphOf = (nodes: FileNode[], edges: Edge[] = []): Graph =>
  ({ seq: Math.max(...nodes.map(n => n.touched)), files: Object.fromEntries(nodes.map(n => [n.path, n])), edges, decisions: [], compactions: [] })

/** The card's rows of text, top to bottom, without its keys; null where no card is drawn. */
async function cardOf(pane: any): Promise<string[] | null> {
  const card = await pane.find({ key: 'card' })
  const text = (el: any): string => (typeof el === 'string' ? el : el.children.map(text).join(''))
  return card ? card.children.filter((c: any) => c.type === 'Text').map(text) : null
}
/** The rows under the heading `title`, up to the next one: the indented ones. */
const under = (rows: string[] | null, title: string) => {
  const at = rows!.findIndex(r => r.startsWith(title)) + 1
  const end = rows!.findIndex((r, i) => i >= at && !r.startsWith('  '))
  return at ? rows!.slice(at, end < 0 ? undefined : end).map(r => r.trim()) : null
}

for (const surface of DRAWN)
  test(`F11-AC1 the card for login.ts lists the ghost "src/api/users.ts (never opened)" under "Imported by" on ${surface}`, async ($, on) => {
    ui(on)
    seedState(on, { graph: graphOf([node('src/auth/login.ts', 2), node('src/api/users.ts', 1, { state: 'ghost', tokens: null, seen: '' })], [imports('src/api/users.ts', 'src/auth/login.ts')]) })
    await start($)
    const pane = await mount($, surface)
    expect(await cardOf(pane)).toBeNull()
    await pane.press({ key: 'src/auth/login.ts' })
    expect(under(await cardOf(pane), 'Imported by')).toEqual(['src/api/users.ts (never opened)'])
  })

/** The Button of the card that `hotkey` presses. */
const key = async (pane: any, hotkey: string) => (await pane.findAll({ type: 'Button' })).find((b: any) => b.props.hotkey === hotkey)

for (const surface of DRAWN)
  test(`F11-AC10 pressing x clears selected and the card is no longer drawn on ${surface}; x is drawn only with a card`, async ($, on) => {
    ui(on)
    seedState(on, { graph: graphOf([node('src/a.ts', 1)]) })
    const seen = writes(on)
    await start($)
    const pane = await mount($, surface)
    expect(await key(pane, 'x')).toBeUndefined()
    await pane.press({ key: 'src/a.ts' })
    expect(await cardOf(pane)).toContain('src/a.ts')
    expect((await key(pane, 'x')).props.label).toBe('Close')
    await pane.press({ key: (await key(pane, 'x')).key })
    expect(seen).toEqual([{ key: 'selected', value: 'src/a.ts' }, { key: 'selected', value: null }])
    expect(await cardOf(pane)).toBeNull()
    expect(await key(pane, 'x')).toBeUndefined()
  })

test('F11-AC10 a selection whose file has left the graph draws no card and no x, in the graph and in the list', async ($, on) => {
  ui(on)
  const values: Record<string, unknown> = { graph: graphOf([node('src/a.ts', 1)]), selected: 'src/evicted.ts', view: 'graph' }
  seedState(on, values)
  await start($)
  const pane = await mount($, 'terminal')
  for (const type of ['Raster', 'Button']) expect(await pane.find({ type })).toBeDefined()
  expect([await cardOf(pane), await key(pane, 'x')]).toEqual([null, undefined])
  values.view = 'list'
  const list = await mount($, 'desktop')
  expect([await cardOf(list), await key(list, 'x')]).toEqual([null, undefined])
})

/** The card's rows with `state` seeded and the file `path` selected. */
async function cardFor($: any, on: any, state: Record<string, unknown>, path: string, surface: 'terminal' | 'desktop' = 'terminal', columns = 100) {
  ui(on)
  seedState(on, { selected: path, ...state })
  await start($)
  return cardOf(await mount($, surface, columns, 40))
}

const npm = 'changed by `npm install left-pad`'
for (const surface of DRAWN)
  for (const [what, file, rows] of [
    ['a read file nobody changed', {}, ['src/a.ts', 'in context · ≈100 tokens · 10 lines']],
    ['a partly read file', { state: 'partial', tokens: 1, seen: 'first 10 lines' }, ['src/a.ts', 'partly read · ≈1 token · first 10 lines']],
    ['search hits', { state: 'search', seen: '3 hits' }, ['src/a.ts', 'search hits only · ≈100 tokens · 3 hits']],
    ['a compacted file', { state: 'compacted' }, ['src/a.ts', 'compacted · ≈100 tokens · 10 lines']],
    ['a ghost', { state: 'ghost', tokens: null, seen: '', mainLoop: false }, ['src/a.ts', 'never opened · size unknown']],
    ['a file changed unseen', { state: 'unread', tokens: null, seen: 'never read', change: 'blind', reason: npm }, ['src/a.ts', 'unread · size unknown · never read', `changed unseen · ${npm}`]],
    ['an edit', { change: 'edited', added: 3, removed: 1 }, ['src/a.ts', 'in context · ≈100 tokens · 10 lines', 'edited +3 −1']],
    ['an edit without counted lines', { change: 'edited', reason: 'in worktree agent-a1' }, ['src/a.ts', 'in context · ≈100 tokens · 10 lines', 'edited · in worktree agent-a1']],
    ['a new file', { change: 'created', added: 12 }, ['src/a.ts', 'in context · ≈100 tokens · 10 lines', 'created +12']],
    ['a deleted file', { change: 'deleted', reason: 'deleted by `rm src/a.ts`' }, ['src/a.ts', 'in context · ≈100 tokens · 10 lines', 'deleted · deleted by `rm src/a.ts`']],
    ['an outside change', { change: 'external', reason: 'changed outside Claude' }, ['src/a.ts', 'in context · ≈100 tokens · 10 lines', 'changed · changed outside Claude']],
  ] as [string, Partial<FileNode>, string[]][])
    test(`F11-R1 the card of ${what} on ${surface}: "${rows.slice(1).join('", "')}", and no empty part`, async ($, on) => {
      expect(await cardFor($, on, { graph: graphOf([node('src/a.ts', 1, file)]) }, 'src/a.ts', surface)).toEqual(rows)
    })

const ghost = (path: string, touched = 0) => node(path, touched, { state: 'ghost', tokens: null, seen: '', mainLoop: false })

for (const surface of DRAWN)
  test(`F11-R1 "Imports" and "Imported by" mark a ghost "(never opened)" and a guessed edge "(path guessed)" on ${surface}`, async ($, on) => {
    const graph = graphOf([node('src/auth/login.ts', 3), node('src/config.ts', 2), ghost('src/auth/password.ts'), node('src/routes/index.ts', 1)], [
      imports('src/auth/login.ts', 'src/config.ts'), imports('src/auth/login.ts', 'src/auth/password.ts', { guessed: true }),
      imports('src/routes/index.ts', 'src/auth/login.ts', { guessed: true }), imports('src/routes/index.ts', 'src/config.ts'),
      { from: 'src/auth/login.ts', to: 'src/config.ts', kind: 'decision', blind: false, guessed: false },
    ])
    const rows = await cardFor($, on, { graph }, 'src/auth/login.ts', surface)
    expect(under(rows, 'Imports')).toEqual(['src/auth/password.ts (never opened) (path guessed)', 'src/config.ts'])
    expect(under(rows, 'Imported by')).toEqual(['src/routes/index.ts (path guessed)'])
  })

const importedBy = (count: number) => {
  const files = [node('src/a.ts', 100), ...Array.from({ length: count - 1 }, (_, i) => node(`src/f${i}.ts`, i + 1)), ghost('src/unseen.ts')]
  return graphOf(files, files.slice(1).map(n => imports(n.path, 'src/a.ts')))
}

test('F11-R1 of eleven importers the card names every one, the never opened first and then the newest', async ($, on) => {
  const rows = await cardFor($, on, { graph: importedBy(11) }, 'src/a.ts')
  expect(rows!.slice(2)).toEqual(['Imported by', '  src/unseen.ts (never opened)', ...[9, 8, 7, 6, 5, 4, 3, 2, 1, 0].map(i => `  src/f${i}.ts`)])
})

test('F11-R1 a card too tall to leave the graph its rows draws the list beneath it, which says why', async ($, on) => {
  ui(on)
  seedState(on, { view: 'graph', selected: 'src/a.ts', graph: importedBy(30) })
  await start($)
  const pane = await mount($, 'terminal', 64, 40)
  expect(under(await cardOf(pane), 'Imported by')).toHaveLength(30)
  expect(await pane.find({ type: 'Raster' })).toBeUndefined()
  expect(await pane.find({ type: 'Text', text: 'Graph needs a taller pane' })).toBeDefined()
})

const agent = (id: string, type: string, description: string) => ({ [id]: { id, type, description } })

for (const surface of DRAWN)
  test(`F11-R1 all subagents that touched the file are named by type and task, the newest first, one not yet named by its id, on ${surface}`, async ($, on) => {
    const state = {
      graph: graphOf([node('src/a.ts', 1, { agents: ['f0', 'a1', 'b2', 'c3d4e5f6a7b8'] })]),
      agents: { ...agent('f0', 'Plan', 'Plan the limiter'), ...agent('a1', 'Explore', 'Find the callers'), ...agent('b2', 'general-purpose', 'Fix the limiter') },
    }
    const rows = await cardFor($, on, state, 'src/a.ts', surface)
    expect(under(rows, 'Subagents')).toEqual(['agent: c3d4e5f6', 'general-purpose: Fix the limiter', 'Explore: Find the callers', 'Plan: Plan the limiter'])
    expect(rows![1]).toBe('in context · ≈100 tokens · 10 lines') // the conversation read it too
  })

test('F11-R1 a file only subagents touched does not claim to be in the conversation\'s context', async ($, on) => {
  const rows = await cardFor($, on, { graph: graphOf([node('src/a.ts', 1, { agents: ['a1'], mainLoop: false })]), agents: agent('a1', 'Explore', 'Find the callers') }, 'src/a.ts')
  expect(rows![1]).toBe('in context · subagents only · ≈100 tokens · 10 lines')
})

const thought = (turn: number, text: string, over: Partial<ThinkingNote> = {}): ThinkingNote => ({ turn, step: 0, text, chars: [...text].length, files: ['src/a.ts'], ...over })

for (const surface of DRAWN)
  test(`F11-R1 the newest 3 thinking notes that name the file, one row each, "of ‹chars› characters" on a cut one, on ${surface}`, async ($, on) => {
    const thinking = [
      thought(1, 'Too old to show.'), thought(2, 'Read the limiter.\n\nThen the route.'), thought(3, 'About another file.', { files: ['src/b.ts'] }),
      thought(4, 'Start with the types.', { chars: 1234, files: ['src/b.ts', 'src/a.ts'] }), thought(5, `Check ${'the callers and '.repeat(20)}stop.`),
    ]
    const rows = under(await cardFor($, on, { graph: graphOf([node('src/a.ts', 1)]), thinking }, 'src/a.ts', surface, 64), 'Thinking')!
    expect(rows.slice(1)).toEqual(['turn 4  Start with the types.… of 1234 characters', 'turn 2  Read the limiter. Then the route.'])
    expect(rows[0]).toMatch(/^turn 5 {2}Check the callers and .*… of 331 characters$/)
    expect(rows).toHaveLength(3)
  })

test('F11-R1 with captureThinking off the card shows no thinking', { options: { captureThinking: false } }, async ($, on) => {
  const rows = await cardFor($, on, { graph: graphOf([node('src/a.ts', 1)]), thinking: [thought(1, 'Held from before.')] }, 'src/a.ts')
  expect(rows).toEqual(['src/a.ts', 'in context · ≈100 tokens · 10 lines'])
})

/** Terminal columns of a string: 2 for CJK, fullwidth and emoji, 1 otherwise. Written apart from the code under test, which knows fewer emoji. */
const cols = (s: string) => [...s].reduce((w, c) => w + (/[ᄀ-ᅟ⺀-꓏가-힣＀-｠]|\p{Emoji_Presentation}/u.test(c) ? 2 : 1), 0)
/** The rows a drawn tree takes in a pane `columns` wide: a Text wraps unless it says it is cut, a row Box is as high as its highest child and may not be wider than the pane. */
function height(el: any, columns: number): number {
  if (typeof el === 'string') return 1
  if (el.type === 'Raster') return el.props.rows
  const text = (x: any): string => (typeof x === 'string' ? x : x.type === 'Button' ? `${x.props.hotkey ? `${x.props.hotkey}: ` : ''}${x.children?.map(text).join('') ?? x.props.label}` : x.children.map(text).join(''))
  if (el.type !== 'Box') return /^truncate/.test(el.props?.wrap ?? '') ? 1 : Math.max(1, Math.ceil(cols(text(el)) / columns))
  const rows = el.children.filter(Boolean).map((c: any) => height(c, columns))
  if (el.props.flexDirection === 'column') return rows.reduce((a: number, b: number) => a + b, 0)
  expect(el.children.filter(Boolean).reduce((w: number, c: any) => w + cols(text(c)), (el.props.gap ?? 0) * (rows.length - 1))).toBeLessThanOrEqual(columns)
  return Math.max(...rows)
}

// Every part at its fullest, with paths, a command and a task longer than a narrow pane, some of them in wide characters. (No folder has one: the graph can't draw its title.)
const FULL = 'src/some/very/deep/folder/日本語のドキュメント.ts'
const full = () => {
  const others = Array.from({ length: 6 }, (_, i) => ghost(`packages/some/very/deep/folder/設計書-number-${i}.ts`))
  return {
    selected: FULL, notes: ['one', 'two'],
    graph: graphOf([node(FULL, 9, { change: 'edited', added: 3, removed: 1, seen: 'lines 1 to 40 of 120', agents: ['a1', 'b2', 'c3', 'd4'], reason: 'changed by `sed -i "s/設計/✅ done/" src/日本語/a.ts && npm run build -- --al…` in worktree agent-acf6cc8b99268ed6a' }), ...others],
      others.flatMap(o => [imports(FULL, o.path, { guessed: true }), imports(o.path, FULL)])),
    agents: agent('a1', 'general-purpose', 'Find every caller of the limiter and list 日本語 paths'),
    thinking: Array.from({ length: 5 }, (_, i) => thought(i + 1, `✅ 先读取登录文件然后检查配置文件 ${'and then the route '.repeat(12)}`, { chars: 2345, files: [FULL] })),
  }
}

for (const columns of [20, 30, 40, 64, 100])
  test(`F11-R1 with a full card in a pane ${columns} columns wide, the graph gives up its rows and the drawn rows fit the pane`, async ($, on) => {
    ui(on)
    seedState(on, { view: 'graph', ...full() })
    await start($)
    const pane = await mount($, 'terminal', columns, 60)
    const card = await pane.find({ key: 'card' })
    expect((await pane.find({ type: 'Raster' })).props.rows).toBe(60 - 5 - 2 - height(card, columns)) // less the view keys, the meter, the now line, two legend lines, two notes and the card
  })

for (const columns of [48, 64, 100]) // the graph's title row takes 48
  test(`F11-R1 at every height of a pane ${columns} columns wide, a full card with the graph fills it exactly, or the list is drawn and says why`, async ($, on) => {
    ui(on)
    seedState(on, { view: 'graph', ...full() })
    await start($)
    const seen = new Set<string>()
    for (let bodyRows = 12; bodyRows <= 60; bodyRows += 4) {
      const pane = await mount($, 'terminal', columns, bodyRows)
      if (await pane.find({ type: 'Raster' })) {
        expect(height(await pane.drawn(), columns)).toBe(bodyRows)
        seen.add('graph')
      } else {
        expect([(await pane.find({ type: 'Text', text: 'Files' }))?.type, (await pane.find({ type: 'Text', text: /^Graph needs/ }))?.type]).toEqual(['Text', 'Text'])
        expect(await pane.find({ key: 'card' })).toBeDefined()
        seen.add('list')
      }
      await pane.unmount()
    }
    expect([...seen]).toEqual(['list', 'graph'])
  })

for (const [columns, rows] of [
  [40, [
    'packages/server/src/middleware/日本語/ra',
    'teLimit.ts',
    'in context · ≈100 tokens · 10 lines',
    'edited +3 −1 · changed by `sed -i',
    's/設計/x/ rateLimit.ts` in worktree',
    'agent-acf6cc8b99268ed6a',
    'Imported by',
    '  …er/src/routes/index.ts (never opened)',
    '  …c/middleware/設計書.ts (path guessed)',
  ]],
  [24, [
    'packages/server/src/midd',
    'leware/日本語/rateLimit.',
    'ts',
    'in context · ≈100 tokens',
    '· 10 lines',
    'edited +3 −1 · changed',
    'by `sed -i s/設計/x/',
    'rateLimit.ts` in',
    'worktree',
    'agent-acf6cc8b99268ed6a',
    'Imported by',
    '  …r/src/routes/index.ts',
    '  …/middleware/設計書.ts',
  ]],
] as [number, string[]][])
  test(`F11-R1 at ${columns} columns the path and the reason are whole over several rows, and an importer keeps its file name before its marks`, async ($, on) => {
    const path = 'packages/server/src/middleware/日本語/rateLimit.ts'
    const graph = graphOf([
      node(path, 3, { change: 'edited', added: 3, removed: 1, reason: 'changed by `sed -i s/設計/x/ rateLimit.ts` in worktree agent-acf6cc8b99268ed6a' }),
      node('packages/server/src/middleware/設計書.ts', 2), ghost('packages/server/src/routes/index.ts'),
    ], [imports('packages/server/src/middleware/設計書.ts', path, { guessed: true }), imports('packages/server/src/routes/index.ts', path)])
    const got = (await cardFor($, on, { graph }, path, 'terminal', columns))!
    expect(got).toEqual(rows)
    for (const r of got) expect(cols(r)).toBeLessThanOrEqual(columns)
  })

test('F11-R1 a key whose label is wider than the pane is cut, so its row stays one row', async ($, on) => {
  ui(on)
  seedState(on, { graph: graphOf([node('src/a.ts', 1)]), selected: 'src/a.ts' })
  await start($)
  const pane = await mount($, 'terminal', 7, 40)
  expect((await key(pane, 'x')).props.label).toBe('Clo…') // "x: " and four columns
})

test('NFR-A3 the card says the same beside the list as beside the graph', async ($, on) => {
  ui(on)
  const values: Record<string, unknown> = { ...full(), view: 'graph' }
  seedState(on, values)
  await start($)
  const graph = await mount($, 'terminal', 64, 60)
  expect(await graph.find({ type: 'Raster' })).toBeDefined()
  const rows = await cardOf(graph)
  await graph.unmount()
  values.view = 'list'
  const list = await mount($, 'terminal', 64, 60)
  expect(await list.find({ type: 'Raster' })).toBeUndefined()
  expect(rows!.length).toBeGreaterThan(12)
  expect(await cardOf(list)).toEqual(rows)
})
