import { expect, test } from 'claude-code/testing'
import { replay } from '../events/kit'
import { decode, mount, node, paneFor, start, textRows, ui, viewLaidOut } from './kit'

const COLUMNS = 64
const ROWS = 24
const note = (path: string) => ({ path, type: 'Project', tokens: 10, reason: null })
/** The two legend lines: the last two rows of a pane without footer notes. */
const legend = async (pane: any): Promise<string[]> => textRows(await pane.drawn()).slice(-2)

test('F09-R28 memory files are not drawn on the graph', async ($, on) => {
  ui(on)
  viewLaidOut(on, [node('a.ts', 1)], [], { 'a.ts': { x: 0, y: 63 } }, [note('src/auth/CLAUDE.md'), note('CLAUDE.md')])
  await start($)
  const cells = decode(await (await mount($, 'terminal', COLUMNS, paneFor(ROWS))).find({ type: 'Raster' }))
  expect(cells.filter(c => c.char === '■')).toHaveLength(0)
  expect(cells).toHaveLength(COLUMNS * ROWS)
})

test('F09-AC35 after step 8 the legend names the glyphs, then the changes and the memory files, and nothing that is not on screen', async ($, on) => {
  ui(on)
  const values: Record<string, unknown> = { view: 'graph', memory: [note('src/auth/CLAUDE.md'), note('CLAUDE.md')] } // the replay writes the rest
  on('state.get', async (_$, e: any, next) => (e.key in values ? ({ value: { value: values[e.key], version: 0 } } as any) : next(e)))
  await replay($, on, 8)
  const lines = await legend(await mount($, 'terminal', 100, paneFor(ROWS)))
  expect(lines).toEqual([' ● in context   ◐ partly read   ◌ search hits only   edited   created  ▼ imports ▀▀ size', '■ CLAUDE.md ■ src/auth/CLAUDE.md'])
  for (const s of ['○', '!', '⋯', '◆', 'changed ']) expect(lines.join()).not.toContain(s)
})

test('F09-R28 an entry looks like what it explains: filled in context, an outline when not, bare for a file never opened, in the graph\'s own colours', async ($, on) => {
  ui(on)
  viewLaidOut(on, [node('a.ts', 1, { state: 'ghost', tokens: null }), node('b.ts', 2, { change: 'external' }), node('c.ts', 3, { state: 'unread', tokens: null })], [], {})
  await start($)
  const pane = await mount($, 'terminal', 100, paneFor(ROWS))
  expect(await legend(pane)).toEqual([' ● in context  ┆ ! unread ┆ ⋯ never opened  changed  ▀▀ size', ' '])
  const drawn = async (text: RegExp) => (await pane.find({ type: 'Text', text }))?.props
  expect(await drawn(/^ in context $/)).toMatchObject({ color: '#ffffff', backgroundColor: '#343a63' })
  expect(await drawn(/^ changed $/)).toMatchObject({ backgroundColor: '#444444' })
  expect((await drawn(/^ unread$/))?.backgroundColor).toBeUndefined()
  expect((await drawn(/^⋯$/))?.color).toBe('#999999')
})

test('F09-R28 entries that do not fit the first line go to the second, and what is left over is cut and closed by "…"', async ($, on) => {
  ui(on)
  viewLaidOut(on, [node('a.ts', 1, { change: 'edited' }), node('b.ts', 2, { change: 'created' })], [], {})
  await start($)
  for (const [columns, lines] of [[24, [' ● in context   edited ', ' created  ▀▀ size']], [15, [' ● in context ', ' edited   crea…']]] as const) {
    const pane = await mount($, 'terminal', columns, paneFor(ROWS) + 6) // the header takes some rows more
    expect(await legend(pane)).toEqual([...lines])
    await pane.unmount()
  }
})
