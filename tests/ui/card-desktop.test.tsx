import { expect, mock, test } from 'claude-code/testing'
import { cardCells, cardRows, graphOf, imports, mount, node, paneProps, seedState, start, textRows, ui, writes } from './kit'

// F10, F11: the card on the desktop is small and at its file.

/** `hub.ts` imports two files and is imported by two. */
const HUB = graphOf([
  node('app/one.ts', 1), node('app/two.ts', 2), node('src/hub.ts', 9, { change: 'edited', added: 3, removed: 1 }), node('lib/below.ts', 3), node('lib/lower.ts', 4), node('z/alone.ts', 5),
], [imports('app/one.ts', 'src/hub.ts'), imports('app/two.ts', 'src/hub.ts'), imports('src/hub.ts', 'lib/below.ts'), imports('src/hub.ts', 'lib/lower.ts')])
/** A file that `count` others import. */
const used = (count: number) => {
  const files = [node('src/used.ts', 100), ...Array.from({ length: count }, (_, i) => node(`src/f${i}.ts`, i + 1))]
  return graphOf(files, files.slice(1).map(n => imports(n.path, 'src/used.ts')))
}

async function open($: any, on: any, state: Record<string, unknown>, columns = 89, rows = 40) {
  mock.clock(on)
  ui(on, { isPlaced: true }, ['desktop'], null)
  seedState(on, state)
  const set = writes(on)
  await start($)
  return { pane: await mount($, 'desktop', columns, rows), set }
}
type Cells = { left: number; top: number; right: number; bottom: number }
const spots = async (pane: any): Promise<Map<string, Cells>> =>
  new Map((await pane.find({ type: 'Client' })).props.props.files.map((f: any) => [f.path, { left: f.left, top: f.top, right: f.left + f.columns - 1, bottom: f.top + f.rows - 1 }]))
const hits = (a: Cells, b: Cells) => a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom

for (const columns of [57, 89, 122])
  test(`F10 in a pane ${columns} columns wide the card of every file opens directly under or above it, over a part of its width and not over it, inside the pane and at most 48 columns wide`, async ($, on) => {
    const state: Record<string, unknown> = { graph: HUB }
    const { pane } = await open($, on, state, columns)
    for (const path of Object.keys(HUB.files)) {
      state.selected = path
      await pane.redraw(paneProps(columns, 40))
      const card = (await cardCells(pane))!, file = (await spots(pane)).get(path)!
      expect(card.top === file.bottom + 1 || card.bottom === file.top - 1).toBe(true)
      expect(card.left <= file.right && card.right >= file.left).toBe(true)
      expect(card.left >= 1 && card.right <= columns - 2).toBe(true)
      expect(card.right - card.left + 1).toBeLessThanOrEqual(48)
    }
  })

/** The first turn's graph, where `sessions.ts` has what imports it above it and what it imports straight below. */
const SESSIONS = graphOf([
  node('src/routes/index.ts', 1), node('src/auth/login.ts', 2, { change: 'edited', added: 2 }), node('src/auth/password.ts', 3), node('src/auth/sessions.ts', 4), node('src/db/redis.ts', 5), node('src/config.ts', 6), node('src/middleware/rateLimit.ts', 7, { change: 'created', added: 12 }),
], [imports('src/routes/index.ts', 'src/auth/login.ts'), imports('src/auth/login.ts', 'src/auth/password.ts'), imports('src/auth/login.ts', 'src/auth/sessions.ts'), imports('src/auth/sessions.ts', 'src/db/redis.ts'), imports('src/db/redis.ts', 'src/config.ts'), imports('src/auth/login.ts', 'src/middleware/rateLimit.ts')])

for (const columns of [57, 89, 122])
  test(`F10 in a pane ${columns} columns wide no place under or above the file would hide less of the files the card lists`, async ($, on) => {
    const state: Record<string, unknown> = { graph: SESSIONS }
    const { pane } = await open($, on, state, columns)
    for (const path of Object.keys(SESSIONS.files)) {
      state.selected = path
      await pane.redraw(paneProps(columns, 40))
      const card = (await cardCells(pane))!, at = await spots(pane), file = at.get(path)!, [w, h] = [card.right - card.left + 1, card.bottom - card.top + 1]
      const listed = SESSIONS.edges.flatMap(e => (e.from === path ? [e.to] : e.to === path ? [e.from] : [])).map(p => at.get(p)!)
      const hidden = (c: Cells) => listed.filter(f => hits(c, f)).reduce((n, f) => n + ((Math.min(c.right, f.right) - Math.max(c.left, f.left) + 1) * (Math.min(c.bottom, f.bottom) - Math.max(c.top, f.top) + 1)) / ((f.right - f.left + 1) * (f.bottom - f.top + 1)), 0)
      const places = [file.left, (file.left + file.right + 1 - w) >> 1, file.right + 1 - w].map(left => Math.max(1, Math.min(left, columns - 1 - w))).flatMap(left => [file.bottom + 1, file.top - h].filter(top => top >= 0).map(top => ({ left, right: left + w - 1, top, bottom: top + h - 1 })))
      expect(hidden(card)).toBeLessThanOrEqual(Math.min(...places.map(hidden)) + 0.1)
    }
  })

test('F10 a card is as wide as its content needs: with two short lists it takes less than half of a pane 89 columns wide', async ($, on) => {
  const { pane } = await open($, on, { graph: SESSIONS, selected: 'src/auth/sessions.ts' }), card = (await cardCells(pane))!
  expect(card.right - card.left + 1).toBeLessThanOrEqual(38)
})

test('F10 the card stays on its side when the answer to "Ask why" makes it longer', async ($, on) => {
  const state: Record<string, unknown> = { graph: HUB, selected: 'src/hub.ts', why: null }
  const { pane } = await open($, on, state)
  const before = (await cardCells(pane))!, file = (await spots(pane)).get('src/hub.ts')!, isUnder = before.top > file.bottom
  state.why = { path: 'src/hub.ts', pending: false, text: 'Because it is where every request comes in. '.repeat(9), failure: null }
  await pane.redraw(paneProps(89, 40))
  const after = (await cardCells(pane))!
  expect(after.bottom - after.top).toBeGreaterThan(before.bottom - before.top)
  if (isUnder) expect(after.top).toBe(before.top)
  expect(hits(after, file)).toBe(false)
})

test('F10 a card that ends below the graph makes the pane longer, and the graph under it stays as it was', async ($, on) => {
  const state: Record<string, unknown> = { graph: graphOf([node('a.ts', 1)]) }
  const { pane } = await open($, on, state, 57, 14)
  const [graph] = (await pane.findAll({ type: 'Svg' })).map((s: any) => s.props)
  state.selected = 'a.ts'
  await pane.redraw(paneProps(57, 14))
  const card = (await cardCells(pane))!, stage = (await pane.find({ key: 'stage' })).props
  expect((await pane.findAll({ type: 'Svg' }))[0].props).toEqual(graph)
  expect(card.bottom).toBeGreaterThanOrEqual(graph.height / 20)
  expect(stage.minHeight).toBe(card.bottom + 1)
})

test('F10 the card over the graph names five files of a section and how many more there are, and beside the list it names them all', async ($, on) => {
  const state: Record<string, unknown> = { graph: used(11), selected: 'src/used.ts' }
  const { pane } = await open($, on, state)
  const rows = (await cardRows(pane))!
  expect(rows.filter(r => /src\/f\d+\.ts/.test(r))).toEqual([10, 9, 8, 7, 6].map(i => `  src/f${i}.ts`))
  expect(textRows(await pane.find({ key: 'card' }))).toContain('+6 more in the list')
  state.view = 'list'
  await pane.redraw(paneProps(89, 40))
  expect((await cardRows(pane))!.filter(r => /src\/f\d+\.ts/.test(r))).toHaveLength(11)
})

test('F10 a file the card lists is a button that leads to it', async ($, on) => {
  const { pane, set } = await open($, on, { graph: HUB, selected: 'src/hub.ts' })
  await pane.press({ key: 'card-to-lib/below.ts' })
  expect(set).toEqual([{ key: 'selected', value: 'lib/below.ts' }])
})

test('F11 the card has one main action, and says what Ask why costs', async ($, on) => {
  const { pane } = await open($, on, { graph: HUB, selected: 'src/hub.ts' })
  const buttons: any[] = (await pane.findAll({ type: 'Button' })).filter((b: any) => b.props.hotkey && b.key.startsWith('card-'))
  expect(buttons.map(b => b.props.hotkey).sort()).toEqual(['m', 'o', 'w', 'x'])
  expect(buttons.filter(b => b.props.variant === 'primary').map(b => b.key)).toEqual(['card-m'])
  expect(buttons.find(b => b.key === 'card-w').text).toBe('Ask why 1 call')
  expect(buttons.find(b => b.key === 'card-w').props.label).toBe('Ask why (1 model call)')
})

/** The keys of what the app paints over: it draws a Box that floats above everything beside it that is in the flow, also above what comes after it. */
const paintedOver = (el: any): string[] => {
  const all: any[] = typeof el === 'string' ? [] : el.children ?? [], floats = all.findIndex(c => c.props?.position === 'absolute')
  return [...(floats < 0 ? [] : all.slice(floats + 1).filter(c => c.props?.position !== 'absolute').map(c => c.props?.key ?? c.type ?? c)), ...all.flatMap(paintedOver)]
}

for (const view of ['graph', 'list'])
  test(`F10 in the ${view} nothing that floats lies over the words and buttons of the card`, async ($, on) => {
    const { pane } = await open($, on, { graph: HUB, view, selected: 'src/hub.ts' })
    expect(await pane.find({ key: 'card' })).toBeDefined()
    expect(paintedOver(await pane.drawn())).toEqual([])
  })
