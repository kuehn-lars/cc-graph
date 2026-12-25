import { expect, test } from 'claude-code/testing'
import { mount, node, paneProps, start, textRows, ui } from './kit'

const FILL = { tokens: 60000, window: 1000000, percent: 6 }
/** The test's own `state.get` hook beneath the mod: the graph view of these nodes and this fill. */
function viewFilled(on: any, fill: unknown, ...nodes: any[]) {
  const values: Record<string, unknown> = { view: 'graph', fill, graph: { seq: nodes.length, files: Object.fromEntries(nodes.map(n => [n.path, n])), edges: [], decisions: [], compactions: [] } }
  on('state.get', async (_$: any, e: any, next: any) => (e.key in values ? ({ value: { value: values[e.key], version: 0 } } as any) : next(e)))
}
/** The meter line. */
const meter = async (pane: any) => textRows(await pane.drawn()).find(t => / in \d+ files?/.test(t))!
const segment = (pane: any, text: RegExp) => pane.find({ type: 'Text', text })

const files = () => [node('a.ts', 1), node('b.ts', 2), node('c.ts', 3), node('d.ts', 4, { state: 'compacted' }), node('e.ts', 5, { state: 'unread', tokens: null, change: 'blind' })]

test('F09-AC22 the meter line reads a bar, the percent, the tokens and the counts, with the bar and the blind spots coloured', async ($, on) => {
  ui(on)
  viewFilled(on, FILL, ...files().map(f => (f.change === 'blind' ? { ...f, reason: 'changed by `npm i`' } : f)))
  await start($)
  const pane = await mount($, 'terminal', 100, 30)
  expect(await meter(pane)).toBe(`▉${' '.repeat(13)} 6% of 1M context · ≈300 in 3 files · 1 blind spot · 1 compacted`)
  expect((await segment(pane, /^▉$/))?.props.color).toBe('suggestion')
  expect((await segment(pane, /^1 blind spot$/))?.props.color).toBe('error')
})

test('F09-R21 the bar fills with the window, an eighth of a column at a time, and gets warmer', async ($, on) => {
  ui(on)
  const values = { view: 'graph', fill: { ...FILL } }
  on('state.get', async (_$: any, e: any, next: any) => (e.key in values ? ({ value: { value: (values as any)[e.key], version: 0 } } as any) : next(e)))
  await start($)
  const bars: [string, string][] = []
  for (const percent of [0, 1, 50, 99, 100, 130]) {
    values.fill = { ...FILL, percent }
    const pane = await mount($, 'terminal', 100, 30)
    const colors = (await pane.findAll({ type: 'Text', text: /^[█▉▊▋▌▍▎▏]+$/ })).map((t: any) => t.props.color)
    bars.push([(await meter(pane)).slice(0, 14).trimEnd(), colors.at(-1)])
    await pane.unmount()
  }
  expect(bars).toEqual([['▏', 'suggestion'], ['▏', 'suggestion'], ['███████', 'autoAccept'], ['█████████████▉', 'error'], ['█'.repeat(14), 'error'], ['█'.repeat(14), 'error']])
})

test('F09-R21 without a percent there is no bar, and nothing about the window', async ($, on) => {
  ui(on)
  viewFilled(on, { tokens: null, window: 200000, percent: null }, node('a.ts', 1))
  await start($)
  expect(await meter(await mount($, 'terminal', 100, 30))).toBe('≈100 in 1 file')
})

test('F09-R11 R21 the title leads the view keys, which stay pressable when the meter line is cut', async ($, on) => {
  ui(on)
  viewFilled(on, FILL, ...files())
  await start($)
  const pane = await mount($, 'terminal', 40, 30)
  expect(textRows(await pane.drawn())[0]).toBe('✻ CC Graph')
  const text = textRows(await pane.drawn()).find(t => /^▉/.test(t))!
  expect([...text]).toHaveLength(40)
  expect(text.endsWith('…')).toBe(true)
  expect((await pane.findAll({ type: 'Button' })).map((b: any) => b.key)).toEqual(expect.arrayContaining(['view-list', 'view-graph']))
})

test('F09-AC37 the lines around the graph name theme keys, never hex: the title from claude to suggestion, the pill of the now line in claude, the bar in suggestion. The legend alone has the graph\'s own colours', async ($, on) => {
  ui(on)
  viewFilled(on, FILL, ...files())
  await start($)
  const pane = await mount($, 'terminal', 100, 30)
  expect((await segment(pane, /^✻ $/))?.props.color).toBe('claude')
  expect((await segment(pane, /^ ⏺ now $/))?.props.backgroundColor).toBe('claude')
  expect((await segment(pane, /^▉$/))?.props.color).toBe('suggestion')
  const drawn = await pane.drawn(), legend = new Set<string>()
  const colors = (el: any, isLegend = false): string[] => (typeof el === 'string' || !el ? [] : [el.props?.color, el.props?.backgroundColor].filter(Boolean).concat((el.children ?? []).flatMap((c: any) => colors(c, isLegend))))
  const below = drawn.children.at(-1).children.at(-1).children
  for (const c of below.slice(-2).flatMap((l: any) => colors(l))) legend.add(c)
  const all = colors(drawn)
  expect(all.length).toBeGreaterThan(3)
  expect(all.filter(c => c.startsWith('#') && !legend.has(c))).toEqual([])
})

test('F08-R8 the view that is shown is a pill among the keys, and the keys that lead nowhere are dimmed', async ($, on) => {
  ui(on)
  viewFilled(on, FILL, ...files())
  await start($)
  const pane = await mount($, 'terminal', 100, 30)
  expect((await segment(pane, /^ Graph $/))?.props.backgroundColor).toBe('suggestion')
  expect(await segment(pane, /^ List $/)).toBeUndefined()
  const dimmed = (await pane.findAll({ type: 'Button' })).filter((b: any) => b.props.dimColor).map((b: any) => b.key)
  expect(dimmed).toEqual(['view-forward', 'view-live']) // at live there is no turn to go forward to
})

test('F08-R8 a pane without the keyboard dims every key and says how to reach them; with it, how to close; on the desktop nothing of either', async ($, on) => {
  ui(on)
  viewFilled(on, FILL, ...files())
  await start($)
  const header = async (isFocused: boolean, surface: 'terminal' | 'desktop' = 'terminal') => {
    const pane = await $.ui.mount({ plugin: 'cc-graph', surface, component: 'Pane', requestId: 'cc-graph', props: { ...paneProps(100, 30), isFocused } })
    const buttons = await pane.findAll({ type: 'Button' }), rows = textRows(await pane.drawn())
    await pane.unmount()
    return { rows, dimmed: buttons.every((b: any) => b.props.dimColor) }
  }
  const [awake, asleep] = [await header(true), await header(false)]
  expect([awake.dimmed, asleep.dimmed]).toEqual([false, true])
  expect(awake.rows).toContain('esc closes')
  expect(asleep.rows).toContain('ctrl+x tab for the keys')
  const desktop = await header(false, 'desktop') // buttons to click, and no such keys
  expect(desktop.dimmed).toBe(false)
  expect(desktop.rows.filter(t => /ctrl|esc/.test(t))).toEqual([])
})

test('F09-R11 the list view has the same header', async ($, on) => {
  ui(on)
  await start($)
  expect(textRows(await (await mount($, 'terminal', 64, 30)).drawn())[0]).toBe('✻ CC Graph')
})
