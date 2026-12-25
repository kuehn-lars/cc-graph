import { expect, test } from 'claude-code/testing'
import { replay } from '../events/kit'
import { decode, height, lines, mount, node, start, textRows, ui, viewGraph } from './kit'

const texts = async (pane: any, text: RegExp) => (await pane.findAll({ type: 'Text', text })).map((t: any) => t.text)

test('F09-AC4 the mounted Raster decodes to exactly columns × rows cells', async ($, on) => {
  ui(on)
  viewGraph(on, [], node('src/a.ts', 1), node('src/b/c.ts', 2, { state: 'partial' }), node('d.ts', 3, { state: 'search' }))
  await start($)
  const raster = await (await mount($, 'terminal', 64, 30)).find({ type: 'Raster' })
  expect(raster?.key).toBe('graph')
  expect([raster?.props.columns, raster?.props.rows]).toEqual([64, 23]) // 30 rows less the two header rows, the meter line, the now line, the row of files and two legend lines
  expect(decode(raster)).toHaveLength(64 * 23)
})

test('F09-AC4 the Raster gives up a row to each footer note', async ($, on) => {
  ui(on)
  viewGraph(on, ['one', 'two'])
  await start($)
  const raster = await (await mount($, 'terminal', 64, 30)).find({ type: 'Raster' })
  expect([raster?.props.columns, raster?.props.rows]).toEqual([64, 22]) // no files, so no row of them
})

test('F09-AC4 the Raster is capped at 512 by 256', async ($, on) => {
  ui(on)
  viewGraph(on)
  await start($)
  const raster = await (await mount($, 'terminal', 600, 400)).find({ type: 'Raster' })
  expect([raster?.props.columns, raster?.props.rows]).toEqual([512, 256])
})

test('F09-AC5 on desktop with view: graph, no Raster is drawn and the list is', async ($, on) => {
  ui(on, { isPlaced: true }, ['desktop'])
  viewGraph(on)
  await start($)
  const pane = await mount($, 'desktop')
  expect(await pane.find({ type: 'Raster' })).toBeUndefined()
  expect((await pane.find({ type: 'Text', text: 'Files' }))?.type).toBe('Text')
})

test('F09-AC7 with 6 rows left for the graph, the list is drawn, and its first line says "Graph needs a taller pane"', async ($, on) => {
  ui(on)
  viewGraph(on)
  await start($)
  const pane = await mount($, 'terminal', 64, 10) // 10 body rows less the two header rows, the meter and the now line: 6
  expect(await pane.find({ type: 'Raster' })).toBeUndefined()
  expect((await pane.find({ type: 'Text', text: 'Files' }))?.type).toBe('Text')
  expect(await texts(pane, /taller pane/)).toEqual(['Graph needs a taller pane'])
  const rows = textRows(await pane.drawn())
  expect(rows.indexOf('Graph needs a taller pane')).toBeLessThan(rows.findIndex(t => t.startsWith('≈'))) // above the meter: at the end of a long list nobody saw it
})

test('F09-AC4 after the reference session\'s step 3 the graph holds boxes with the list glyphs and no braille', async ($, on) => {
  ui(on)
  viewGraph(on)
  await replay($, on, 3)
  const cells = decode(await (await mount($, 'terminal')).find({ type: 'Raster' }))
  const text = lines(cells, 64).join('\n')
  expect(text).toMatch(/\d ● login\.ts  \n?/)
  expect(text).toMatch(/[╭╮╰╯]/)
  expect(text).toMatch(/▗▄+▖/)
  expect(cells.filter(c => /[\u2800-\u28ff]/.test(c.char))).toHaveLength(0)
})

test('F09-AC7 with 8 rows left for the graph, the graph is drawn', async ($, on) => {
  ui(on)
  viewGraph(on)
  await start($)
  const pane = await mount($, 'terminal', 64, 12)
  expect((await pane.find({ type: 'Raster' }))?.props.rows).toBe(8)
  expect(await texts(pane, /taller pane/)).toEqual([])
})

test('F09-AC4 more files than cells still draw columns × rows cells', async ($, on) => {
  ui(on)
  viewGraph(on, [], ...Array.from({ length: 12 }, (_, i) => node(`src/f${i}.ts`, i + 1)))
  await start($)
  const raster = await (await mount($, 'terminal', 1, 17)).find({ type: 'Raster' }) // 1 × 8 cells: here the title and each of the five keys take a row of their own
  expect(decode(raster)).toHaveLength(8)
})

for (const [bodyRows, raster, hasPicks, hasLegend] of [[12, 8, false, false], [14, 10, false, false], [15, 10, true, false], [20, 15, true, false], [21, 14, true, true], [30, 23, true, true]] as const)
  test(`F09-R2 a pane ${bodyRows} rows high: ${raster} rows of graph, ${hasPicks ? 'with' : 'without'} the row of files and ${hasLegend ? 'with' : 'without'} the legend, and it is full`, async ($, on) => {
    ui(on)
    viewGraph(on, [], node('src/a.ts', 1))
    await start($)
    const pane = await mount($, 'terminal', 80, bodyRows)
    expect((await pane.find({ type: 'Raster' }))?.props.rows).toBe(raster)
    expect(!!(await pane.find({ key: 'src/a.ts' }))).toBe(hasPicks)
    expect(textRows(await pane.drawn()).some(t => t.includes('in context') && !t.includes('%'))).toBe(hasLegend)
    expect(height(await pane.drawn(), 80)).toBe(bodyRows)
  })

test('F08-R10 a session where nobody picked a view opens with the graph', async ($, on) => {
  ui(on, { isPlaced: true }, ['terminal'], null)
  await start($)
  const pane = await mount($, 'terminal')
  expect(await pane.find({ type: 'Raster' })).toBeDefined()
  expect(lines(decode(await pane.find({ type: 'Raster' })), 64).join('\n')).toContain('The graph starts with your next prompt')
})
