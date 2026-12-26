import reference from '../../fixtures/sessions/reference'
import { expect, mock, test } from 'claude-code/testing'
import { observe } from '../events/kit'
import { cardCells, graphOf, imports, mount, mountFullscreen, node, seedState, start, textRows, ui, writes } from './kit'

// F10: the same pane drawn on two surfaces at once, as with the desktop app beside a terminal. Neither takes anything from the other.

const GRAPH = graphOf([node('src/a.ts', 3), node('src/b.ts', 2), node('lib/c.ts', 1), node('lib/d.ts', 1)], [imports('src/a.ts', 'src/b.ts'), imports('lib/c.ts', 'lib/d.ts')])
/** The recorded Read of a file in the first turn of the reference session. */
const [read] = reference.events.filter(c => c.event === 'tool.call' && c.process === 1 && c.input?.tool === 'Read') as any[]
const OTHERS = ['terminal', 'vscode', 'mobile'] as const

/** The pointer in the middle of the file at `path`. */
async function at(pane: any, path: string, type: 'move' | 'down' = 'move') {
  const { left, top, columns, rows } = (await pane.find({ type: 'Client' })).props.props.files.find((f: any) => f.path === path)
  await pane.pointer({ type, x: left + (columns >> 1), y: top + (rows >> 1), ...(type === 'down' && { button: 'left' }) })
}

for (const other of OTHERS)
  test(`F10-AC2 F10-AC10 a click and a key on desktop count while the pane is drawn on ${other} too`, async ($, on) => {
    const filled: string[] = []
    on('prompt.fill', (_$: any, e: any) => (filled.push(e.text), { isFilled: true }))
    mock.clock(on)
    ui(on, { isPlaced: true }, ['desktop', other], null)
    seedState(on, { graph: GRAPH })
    const set = writes(on)
    await start($)
    const pane = await mount($, 'desktop', 89, 34)
    await mount($, other, 72, 34)
    await at(pane, 'src/a.ts', 'down')
    await pane.key({ key: 'm' })
    expect(set.filter(w => w.key === 'selected').map(w => w.value)).toEqual(['src/a.ts'])
    expect(filled).toEqual([' @src/a.ts '])
  })

test('F10 the card on desktop keeps its place, and a hover its lines, when the pane is drawn in a terminal', async ($, on) => {
  mock.clock(on)
  ui(on, { isPlaced: true }, ['desktop', 'terminal'], null)
  seedState(on, { graph: GRAPH, selected: 'src/a.ts' })
  await start($)
  const pane = await mount($, 'desktop', 89, 34), over = async () => (await pane.findAll({ type: 'Svg' }))[1].props.source
  const plain = await over(), card = await cardCells(pane)
  await pane.post({ hover: 'lib/c.ts' })
  const lit = await over()
  expect(lit).not.toBe(plain)
  await mount($, 'terminal', 72, 34)
  await pane.redraw()
  expect(await over()).toBe(lit)
  expect(await cardCells(pane)).toEqual(card)
})

for (const other of OTHERS)
  test(`F10-AC14 a Read flashes on desktop while the pane is drawn on ${other} too, whichever is drawn first`, async ($, on) => {
    const clock = mock.clock(on)
    ui(on, { isPlaced: true }, ['desktop', other], null)
    observe(on)
    on('tool.call', () => read.result)
    on('ui.blit', () => ({ value: {} }) as any)
    on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '' } }) as any)
    await start($)
    await mount($, other, 72, 34)
    const pane = await mount($, 'desktop', 89, 40)
    await $.tool.call(read.input)
    await clock.advance(100)
    expect((await pane.findAll({ type: 'Svg' }))[1].props.source).toContain('class="flash"')
  })

test('F09-R27 the light runs over the terminal\'s graph while the pane is drawn on desktop too', async ($, on) => {
  const clock = mock.clock(on), frames: unknown[] = []
  ui(on, { isPlaced: true }, ['desktop', 'terminal'], null)
  observe(on)
  on('tool.call', () => read.result)
  on('ui.blit', (_$: any, e: any) => (frames.push(e), { value: {} }) as any)
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '' } }) as any)
  await start($)
  await mount($, 'terminal', 72, 34)
  await mount($, 'desktop', 89, 40)
  await $.tool.call(read.input)
  await clock.advance(1000)
  expect(frames.length).toBeGreaterThan(5)
})

test('F10 a button pressed on desktop takes the keyboard from no layer in the terminal, and one pressed there does', async ($, on) => {
  mock.clock(on)
  ui(on, { isPlaced: true }, ['desktop', 'terminal'], null)
  seedState(on, { graph: GRAPH })
  await start($)
  const terminal = await mountFullscreen($, 72, 34, false), desktop = await mount($, 'desktop', 89, 34)
  const hint = async () => textRows(await terminal.find({ key: 'where' })).at(-1)
  await at(terminal, 'src/a.ts', 'down')
  expect(await hint()).toBe('esc for the prompt')
  await desktop.press({ key: 'view-graph' })
  expect(await hint()).toBe('esc for the prompt')
  await terminal.press({ key: 'view-graph' })
  expect(await hint()).toBe('ctrl+x tab for the keys')
})
