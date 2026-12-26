import { expect, mock, test } from 'claude-code/testing'
import { graphOf, mount, node, paneProps, seedState, start, textRows, ui } from './kit'

// F08, F13, F03 on the surfaces that draw app UI: the toolbar over the graph and the list.

const GRAPH = graphOf([node('src/a.ts', 1, { state: 'compacted' }), node('src/b.ts', 2, { change: 'edited', added: 3, removed: 1 }), node('package.json', 0, { state: 'unread', tokens: null, change: 'blind', reason: 'changed by `npm i`' })])
const snapshot = (turn: number) => ({ turn, at: 0, diff: { seq: 1, files: {}, moved: [], edgesAdded: [], edgesRemoved: [], decisionsAdded: [], compactionsAdded: [] } })
const FILL = { tokens: 82000, window: 200000, percent: 41 }

async function open($: any, on: any, state: Record<string, unknown>, surface: 'desktop' | 'vscode' | 'mobile' = 'desktop', graph = GRAPH) {
  mock.clock(on)
  ui(on, { isPlaced: true }, [surface], null)
  seedState(on, Object.assign(state, { graph, fill: FILL, turn: 12, ...state }))
  await start($)
  const pane = await mount($, surface, 89, 40)
  const button = async (key: string) => (await pane.find({ key }))?.props
  return { pane, said: async () => textRows(await pane.find({ key: 'header' })), button }
}

for (const surface of ['desktop', 'vscode', 'mobile'] as const)
  test(`F13 F03-R5 at live the toolbar on ${surface} says so with the turn under way, how full the window is, and what Claude is on`, async ($, on) => {
    const { said, button } = await open($, on, {}, surface)
    const all = await said()
    for (const words of ['Live', 'turn 12', '41% of 200k context', '≈100 in 1 file', '1 blind spot', '1 compacted']) expect(all).toContain(words)
    expect(all.find(t => t.startsWith('● Claude is on'))).toBe('● Claude is on b.ts  src/  edited +3 −1  10 lines')
    expect([(await button('view-graph')).label, (await button('view-list')).label]).toEqual(['Graph, shown', 'List']) // where only the label is drawn it says which one is on
  })

test('F13 on an earlier turn the toolbar says which one of how many, and its main button leads back to live', async ($, on) => {
  const { said, button } = await open($, on, { timeline: { base: GRAPH, snapshots: [1, 2, 3].map(snapshot) }, viewTurn: 2 })
  const all = await said()
  expect(all).toContain('Turn 2 of 12')
  expect(all).not.toContain('Live')
  expect(all.some(t => t.startsWith('● Last touched b.ts'))).toBe(true)
  expect(all.some(t => t.includes('context'))).toBe(false) // the window has no history
  expect(await button('view-live')).toMatchObject({ hotkey: '0', variant: 'primary' })
})

test('F03 the bar is as long as the window is full, and changes its colour when a compaction is near', async ($, on) => {
  const state: Record<string, unknown> = {}
  const { pane } = await open($, on, state)
  const bar = async (percent: number) => {
    state.fill = { ...FILL, percent }
    await pane.redraw(paneProps(89, 40))
    return (await pane.find({ key: 'track' })).children[0].props
  }
  expect((await bar(41)).width).toBe('41%')
  expect((await bar(0)).width).toBe('1%')
  expect((await bar(130)).width).toBe('100%')
  expect((await bar(90)).backgroundColor).not.toBe((await bar(41)).backgroundColor)
})

test('F10 the toolbar says that files can be clicked until one was, and never where nothing hears a click', async ($, on) => {
  const { pane, said } = await open($, on, {})
  const hint = async () => (await said()).filter(t => t.startsWith('Click a file'))
  expect(await hint()).toHaveLength(1)
  await pane.post({ select: 'src/b.ts' })
  await pane.post({ select: null })
  expect(await hint()).toEqual([])
})

for (const columns of [30, 57, 72, 89])
  test(`F10 in a pane ${columns} columns wide the first click moves nothing: the header is as high with the hint as without, and with a file selected`, async ($, on) => {
    const { pane } = await open($, on, {})
    await pane.redraw(paneProps(columns, 40))
    /** The rows of the header, and whether the row under the meter can become a second one. */
    const rows = async () => { const { children } = await pane.find({ key: 'header' }); return children.map((c: any) => [c.props.key, c.props.key === 'now-line' && c.props.flexWrap === 'wrap']) }
    const before = await rows()
    expect(before.at(-1)).toEqual(['now-line', false])
    await pane.post({ select: 'src/b.ts' })
    expect(await rows()).toEqual(before)
    await pane.post({ select: null })
    expect(await rows()).toEqual(before)
    for (const line of (await pane.find({ key: 'now-line' })).children) expect(line.props.wrap ?? line.children[0].props.wrap).toBe('truncate-end')
  })

for (const surface of ['vscode', 'mobile'] as const)
  for (const [what, graph] of [['a graph', GRAPH], ['an empty one', graphOf([])]] as const)
    test(`F10 no word of a click with ${what} on ${surface}, which hears none`, async ($, on) => {
      const { pane } = await open($, on, {}, surface, graph)
      expect(textRows(await pane.drawn()).filter(t => /click/i.test(t))).toEqual([])
    })
