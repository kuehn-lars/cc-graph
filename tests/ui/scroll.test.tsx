import reference from '../../fixtures/sessions/reference'
import { expect, mock, test } from 'claude-code/testing'
import { expectUnder } from '../bench/best'
import { upTo } from '../scenarios/kit'
import { boxOf, cardRows, decode, graphOf, height, imports, layerDraws, lines, mountFullscreen, node, pageKey, seedState, start, textRows, ui, wheel, writes } from './kit'

// F17: a graph with more files than the pane has room for scrolls. What it shows is read from the raster, and what lies over it from the pointer layer and the card.

/** The rows of the graph that are on the screen, and what the last one says at its end. */
async function shown(pane: any) {
  const raster = await pane.find({ type: 'Raster' }), { columns } = raster.props, cells = decode(raster), rows = lines(cells, columns)
  return { columns, cells, rows, says: /(?: \+\d+ more in the list(?: ·)?)?(?: ↑ \d+(?: rows?)?(?: ·)?)?(?: ↓ \d+ rows?)? $/.exec(rows.at(-1)!)![0].trim() }
}

/** Beneath the mod: every `ui.scroll` it hands on. */
function handedOn(on: any) {
  const seen: number[] = []
  on('ui.scroll', (_$: any, e: any) => (seen.push(e.by), {}))
  return seen
}

/** The graph at the end of the first turn of the reference session, in a fullscreen pane. */
async function firstTurn($: any, on: any, columns: number, bodyRows: number) {
  const seen = handedOn(on)
  await upTo($, on, 99)
  const pane = await mountFullscreen($, columns, bodyRows)
  await pane.press({ key: 'view-graph' })
  return { pane, seen }
}
const FILES = ['index.ts', 'login.ts', 'password.ts', 'sessions.ts', 'redis.ts', 'config.ts', 'rateLimit.ts', 'users.ts', 'package.json', 'package-lock.json']

/** The files whose tag, or box from its upper side to its lower one, is in view. */
async function whole(pane: any) {
  const { cells, columns } = await shown(pane)
  return FILES.filter(name => {
    const box = boxOf(cells, columns, name)
    return box && (box.boxed ? /^[▝╰]/.test(box.rows[2] ?? '') : !/^[▝╰]/.test(lines(cells, columns)[box.bottom + 1]?.slice(box.left - 2) ?? ''))
  })
}

test('F17-AC1 at 96 × 12 each file of the first turn is drawn whole at one scroll position or another', async ($, on) => {
  const { pane } = await firstTurn($, on, 96, 12), seen = new Set(await whole(pane))
  expect(seen.size).toBeLessThan(FILES.length)
  for (let i = 0; i < 60; i++) {
    await wheel($, 1)
    for (const name of await whole(pane)) seen.add(name)
  }
  expect(FILES.filter(name => !seen.has(name))).toEqual([])
})

test('F17-AC2 at 72 × 34, where all files fit, every cell is as before, and a wheel tick changes nothing and is handed on', async ($, on) => {
  const { pane, seen } = await firstTurn($, on, 72, 34), before = (await pane.find({ type: 'Raster' })).props
  // The sum of the cells the graph had before it could scroll: its characters and its colours.
  expect([before.rows, [...before.cells as string].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) >>> 0, 0)]).toEqual([28, 132079983])
  await wheel($, 3)
  expect((await pane.find({ type: 'Raster' })).props.cells).toBe(before.cells)
  expect(seen).toEqual([3])
})

// Fourteen folders in a row of imports, one below the other, a tag in each. The eighth stands beside `lib`, which is high enough for the box of `src/a.ts` beside it to stay a box. That takes 58 rows.
const chain = Array.from({ length: 14 }, (_, i) => `d${String(i + 1).padStart(2, '0')}/f${i + 1}.ts`)
const TALL = graphOf(
  [...chain.map((path, i) => node(path, i + 1)), node('src/a.ts', 15), ...['g', 'h', 'i', 'j'].map(n => node(`lib/${n}.ts`, 1, { state: 'ghost', tokens: null, seen: '' })), node('d01/f1.ts', 20)],
  [...chain.slice(1).map((path, i) => imports(chain[i]!, path)), ...['src/a.ts', 'lib/g.ts', 'lib/h.ts', 'lib/i.ts', 'lib/j.ts'].map(to => imports('d07/f7.ts', to)), imports('src/a.ts', 'd09/f9.ts')],
)

/** `graph` in a fullscreen pane that has 11 rows for it, unless told otherwise. */
async function open($: any, on: any, { graph = TALL, columns = 72, bodyRows = 15, isFocused = true, state = {} as Record<string, unknown> } = {}) {
  ui(on)
  const values: Record<string, unknown> = { graph, ...state }
  seedState(on, values)
  const seen = handedOn(on), all = writes(on)
  await start($)
  const pane = await mountFullscreen($, columns, bodyRows, isFocused)
  await pane.press({ key: 'view-graph' })
  const before = all.length
  return { pane, seen, values, written: () => all.slice(before) }
}

/** The whole graph, row by row, put together from what the pane shows at each position. */
async function unrolled($: any, pane: any) {
  await wheel($, -300)
  const { rows } = await shown(pane), all = rows.slice(0, -1)
  for (let i = 0; i < 300; i++) {
    const before = (await shown(pane)).rows
    await wheel($, 1)
    const now = (await shown(pane)).rows
    if (now.join() === before.join()) break
    all.push(now.at(-2)!)
  }
  await wheel($, -300)
  return all
}

/** The texts of the pane above and below the graph. */
const around = async (pane: any) => textRows(await pane.drawn()).filter((t: string) => !/^\s*$/.test(t))

test('F17-AC3 the wheel with by: 3 shows the rows 3 further down under the same header and over the same now line, and stops at the first and at the last row', async ($, on) => {
  const { pane } = await open($, on), all = await unrolled($, pane), top = await shown(pane), words = await around(pane)
  expect(top.rows.slice(0, -1)).toEqual(all.slice(0, 10))
  await wheel($, 3)
  expect((await shown(pane)).rows.slice(0, -1)).toEqual(all.slice(3, 13))
  expect(await around(pane)).toEqual(words)
  await wheel($, -5)
  expect((await shown(pane)).rows).toEqual(top.rows)
  await wheel($, 500)
  const end = await shown(pane)
  expect(end.rows.slice(0, -1)).toEqual(all.slice(-10))
  await wheel($, 1)
  expect((await shown(pane)).rows).toEqual(end.rows)
  await wheel($, -1) // from the last row at once, not from where the wheel would have led
  expect((await shown(pane)).rows.slice(0, -1)).toEqual(all.slice(-11, -1))
})

test('F17-AC4 the last visible row says how many rows are above and below: "↓ 47 rows", "↑ 16 · ↓ 31 rows", "↑ 47 rows"', async ($, on) => {
  const { pane } = await open($, on)
  expect((await shown(pane)).rows.at(-1)).toMatch(/ ↓ 47 rows $/)
  expect((await shown(pane)).says).toBe('↓ 47 rows')
  await wheel($, 16)
  expect((await shown(pane)).rows.at(-1)).toMatch(/ ↑ 16 · ↓ 31 rows $/)
  await wheel($, 30)
  expect((await shown(pane)).says).toBe('↑ 46 · ↓ 1 row')
  await wheel($, 1)
  expect((await shown(pane)).says).toBe('↑ 47 rows')
})

/** Scrolls until the box of `name`, three rows high, has `rows` of them in view at the top edge; at the bottom edge with `rows` negative. */
async function cut($: any, pane: any, name: string, rows: number) {
  await wheel($, -300)
  for (let box; ; await wheel($, 1)) {
    const { cells, columns, rows: { length } } = await shown(pane)
    box = boxOf(cells, columns, name)
    if (!box?.boxed || box.bottom - box.top !== 2 || box.bottom === length - 1) continue // not whole, or under the words of the last row
    await wheel($, rows > 0 ? box.bottom + 1 - rows : box.top + -rows - length)
    return { left: box.left, right: box.right, box: box.rows }
  }
}
const click = (pane: any, x: number, y: number) => pane.pointer({ type: 'down', x, y, button: 'left' })

for (const x of ['left', 'right'] as const)
  test(`F17-AC5 a click on the ${x} end of the only visible row of the box of src/a.ts selects src/a.ts`, async ($, on) => {
    const { pane, written } = await open($, on), at = await cut($, pane, 'a.ts', 1), before = written().length
    expect((await shown(pane)).rows[0]!.slice(at.left, at.right + 1)).toBe(at.box[2])
    await click(pane, at[x], 1) // the row below it, where the box has ended
    expect(written().slice(before).filter(w => w.value === 'src/a.ts')).toEqual([])
    await click(pane, at[x], 0)
    expect(written().slice(before).filter(w => w.key === 'selected').at(-1)?.value).toBe('src/a.ts')
    expect((await cardRows(pane))![0]).toBe('src/a.ts')
  })

test('F17-AC5 a click selects what is under the pointer at every scroll position, and nothing where no file is', async ($, on) => {
  const { pane, written } = await open($, on)
  for (let first = 0; first <= 47; first += 7) {
    const { cells, columns, rows } = await shown(pane)
    for (const { path } of Object.values(TALL.files)) {
      const box = boxOf(cells, columns, path.split('/')[1]!)
      if (!box) continue
      await click(pane, box.left, box.top)
      expect([first, written().findLast(w => w.key === 'selected')?.value]).toEqual([first, path])
      await pane.post({ select: null })
    }
    await click(pane, 0, rows.length - 1)
    expect(written().findLast(w => w.key === 'selected')?.value).toBe(null)
    await wheel($, 7)
  }
})

const page = 10 // of 11 rows
test('F17-AC7 Page Down and Page Up move the graph by a page, its visible rows less one, from the pane and from the layer after a click', async ($, on) => {
  const { pane, seen } = await open($, on), all = await unrolled($, pane)
  const ways = { pane: (way: 1 | -1) => pageKey($, way, 15), layer: (way: 1 | -1) => pane.key({ key: way > 0 ? 'pagedown' : 'pageup' }) }
  for (const turnPage of [ways.pane, ways.layer]) {
    await wheel($, -300)
    for (const first of [page, 2 * page, 3 * page, 4 * page, 47]) {
      await turnPage(1)
      expect((await shown(pane)).rows.slice(0, -1)).toEqual(all.slice(first, first + 10))
    }
    await turnPage(-1)
    expect((await shown(pane)).says).toBe(`↑ ${47 - page} · ↓ ${page} rows`)
  }
  expect(seen).toEqual([])
})

test('F17-AC7 where the graph fits, the page keys of the layer do nothing', async ($, on) => {
  const { pane, written } = await open($, on, { graph: graphOf([node('src/a.ts', 1)]) })
  for (const key of ['pagedown', 'pageup']) await pane.key({ key })
  expect(written()).toEqual([])
})

test('F17-AC12 in the list view the mod hands ui.scroll on and writes no state, also after the graph was scrolled', async ($, on) => {
  const { pane, seen, written } = await open($, on)
  await wheel($, 3)
  await pane.press({ key: 'view-list' })
  const before = written().length
  await wheel($, 3)
  await pageKey($, 1)
  expect(seen).toEqual([3, 34])
  expect(written().slice(before)).toEqual([])
})

test('F17 a pane whose tree is higher than its body is scrolled by Claude Code, as the desktop app\'s is, while the graph scrolls in the terminal', async ($, on) => {
  const { seen, written } = await open($, on)
  await wheel($, 3, { bodyRows: 30, contentRows: 80 })
  expect(seen).toEqual([3])
  expect(written()).toEqual([])
})

test('F17 a wheel tick writes the first visible row and nothing else, and a reset empties it', async ($, on) => {
  on('classic.SessionStart', () => ({}))
  const { pane, written } = await open($, on)
  await wheel($, 3)
  expect(written()).toEqual([{ key: 'firstRow', value: 3 }])
  await $.classic.SessionStart({ hook_event_name: 'SessionStart', source: 'clear' } as any)
  expect(written().findLast(w => w.key === 'firstRow')?.value).toBe(null)
  expect((await shown(pane)).says).toBe('↓ 47 rows')
})

test('F17 a graph that has become lower since is shown to its last row, and the wheel moves it from there', async ($, on) => {
  const { pane, written } = await open($, on, { state: { firstRow: 500 } })
  expect((await shown(pane)).says).toBe('↑ 47 rows')
  await wheel($, -1)
  expect(written()).toEqual([{ key: 'firstRow', value: 46 }])
})

/** A colour's three parts, added up. */
const sum = (hex: string) => [1, 3, 5].reduce((n, i) => n + parseInt(hex.slice(i, i + 2), 16), 0)

for (const [where, rows, edge] of [['lowest row at the top edge', 1, 0], ['two lower rows at the top edge', 2, 0], ['highest row at the bottom edge', -1, 10], ['two upper rows at the bottom edge', -2, 9]] as const)
  test(`F17 a hover on a file cut to its ${where} lights up what is in view, with the characters the graph has there, and its lines`, async ($, on) => {
    const { pane } = await open($, on), at = await cut($, pane, 'a.ts', rows), { cells, columns } = await shown(pane)
    await pane.pointer({ type: 'move', x: at.left + 1, y: edge })
    const drawn = await layerDraws(pane), count = Math.abs(rows) // refuses a cell outside the graph
    const box = [...drawn.cells].filter(([cell]) => { const [x, y] = cell.split(',').map(Number) as [number, number]; return x >= at.left && x <= at.right && y >= edge && y < edge + count })
    expect(box).toHaveLength(count * (at.right - at.left + 1))
    for (const [cell, { char }] of box) { const [x, y] = cell.split(',').map(Number) as [number, number]; expect([cell, char]).toEqual([cell, cells[y * columns + x]!.char]) }
    // The box's ground gets brighter, also where only its edge is in view, whose characters are written in it.
    const was = cells[edge * columns + at.left]!, now = drawn.cells.get(`${at.left},${edge}`)!, isEdge = was.char !== ' '
    expect(sum((isEdge ? now.color : now.bg)!)).toBeGreaterThan(sum(`#${(isEdge ? was.fg : was.bg).toString(16).padStart(6, '0')}`))
    expect(drawn.label?.[0]).toContain('src/a.ts')
    const wires = [...drawn.cells].filter(([cell, c]) => !box.some(([b]) => b === cell) && c.color === 'text' && '│─╮╯╰╭┼├┤┬┴▼'.includes(c.char))
    expect(wires.length).toBeGreaterThan(0)
    for (const [cell, { char }] of wires) { const [x, y] = cell.split(',').map(Number) as [number, number]; expect([cell, char]).toEqual([cell, cells[y * columns + x]!.char]) }
  })

test('F17 a hover at any scroll position draws nothing outside the graph and no line over the words of the last row', async ($, on) => {
  const { pane } = await open($, on)
  let near = 0
  for (let first = 0; first <= 47; first++) {
    const { cells, columns, rows, says } = await shown(pane), from = rows.at(-1)!.length - says.length - 2
    for (const { path } of Object.values(TALL.files)) {
      const box = boxOf(cells, columns, path.split('/')[1]!)
      if (!box) continue
      await pane.pointer({ type: 'move', x: box.left, y: box.top })
      const { cells: drawn, spot } = await layerDraws(pane)
      expect(drawn.size).toBeGreaterThan(0)
      for (const [cell, { char }] of drawn) {
        const [x, y] = cell.split(',').map(Number) as [number, number]
        if (y !== rows.length - 1 || [box, spot].some(at => at && x >= at.left && x <= at.right && y >= at.top && y <= at.bottom)) continue // else it is of a line
        near++
        expect([first, x < from, char]).toEqual([first, true, rows[y]![x]!])
      }
    }
    await wheel($, 1)
  }
  expect(near).toBeGreaterThan(0)
})

const read = reference.events.find(c => c.event === 'tool.call' && c.process === 1 && c.step === 1)!

/** `TALL` scrolled by 20 rows, and the frames of the light that starts then. */
async function lit($: any, on: any) {
  const clock = mock.clock(on), frames: any[] = []
  on('tool.call', () => read.result)
  on('process.run', () => ({ value: { exitCode: 128, stdout: '', stderr: '' } }) as any)
  on('ui.blit', (_$: any, e: any) => (frames.push(e), { value: {} }))
  const { pane } = await open($, on)
  await clock.advance(100) // the note that there is no repository
  await wheel($, 20)
  await $.tool.call(read.input as any)
  return { pane, clock, frames }
}

test('F17 the light runs on the part of the graph that is shown', async ($, on) => {
  const { pane, clock, frames } = await lit($, on)
  await clock.advance(1500)
  expect(frames).toHaveLength(10)
  const { columns, rows, cells } = (await pane.find({ type: 'Raster' })).props
  for (const f of frames) expect([f.columns, f.rows, f.cells.length]).toEqual([columns, rows, cells.length])
  expect(frames.at(-1).cells).toBe(cells) // the light has gone, and what is left is what the pane shows
})

test('F17 a wheel tick ends the light', async ($, on) => {
  const { clock, frames } = await lit($, on)
  await clock.advance(300)
  const before = frames.length
  expect(before).toBeGreaterThan(0)
  expect(before).toBeLessThan(10)
  await wheel($, 1)
  await clock.advance(1500)
  expect(frames).toHaveLength(before)
})

test('F17 a folder wider than the pane is left out and counted, and the graph scrolls for the others', async ($, on) => {
  const wide = node(`w/${'x'.repeat(80)}.ts`, 2)
  const { pane } = await open($, on, { graph: { ...TALL, files: { ...TALL.files, [wide.path]: wide } } })
  expect((await shown(pane)).says).toBe('+1 more in the list · ↓ 47 rows')
  await wheel($, 47)
  expect((await shown(pane)).says).toBe('+1 more in the list · ↑ 47 rows')
})

test('F17 a graph that lacks only files wider than the pane does not scroll', async ($, on) => {
  const { pane, seen } = await open($, on, { graph: graphOf([node('src/a.ts', 1), node(`w/${'x'.repeat(80)}.ts`, 2)]) })
  expect((await shown(pane)).says).toBe('+1 more in the list')
  await wheel($, 3)
  expect(seen).toEqual([3])
})

test('F17 a graph that needs more than 256 rows is 256 high, and says how many files it leaves out', async ($, on) => {
  const paths = Array.from({ length: 80 }, (_, i) => `d${i}/f${i}.ts`)
  const { pane } = await open($, on, { graph: graphOf(paths.map((p, i) => node(p, i + 1)), paths.slice(1).map((p, i) => imports(paths[i]!, p))) })
  const { says } = await shown(pane)
  let all = ''
  for (let first = 0; first < 256; first += 10) { all += `${(await shown(pane)).rows.slice(0, -1).join('\n')}\n`; await wheel($, 10) }
  expect(says).toMatch(/^\+\d+ more in the list · ↓ 245 rows$/)
  expect(paths.filter(p => new RegExp(` ${p.split('/')[1]} `).test(all)).length + Number(/\d+/.exec(says)![0])).toBe(80)
})

test('F17 in a pane too narrow for all of the words the rows are said, and the pane is as high as its body', async ($, on) => {
  const { pane } = await open($, on, { columns: 30, bodyRows: 22, graph: { ...TALL, files: { ...TALL.files, 'w/x.ts': node(`w/${'x'.repeat(80)}.ts`, 2) } } })
  await wheel($, 12)
  expect((await shown(pane)).says).toMatch(/^↑ 12 · ↓ \d+ rows$/)
  expect(height(await pane.drawn(), 30)).toBe(22)
})

test('F17-AC13 with 60 files and 120 imports in a graph that scrolls, a wheel tick redraws the pane in under 50 ms', { timeoutMs: 90_000 }, async ($, on) => {
  const nodes = Array.from({ length: 60 }, (_, i) => node(`src/d${i % 6}/f${i}.ts`, i + 1))
  const { pane } = await open($, on, { columns: 120, bodyRows: 30, graph: graphOf(nodes, Array.from({ length: 120 }, (_, i) => imports(nodes[i % 60]!.path, nodes[(i * 7 + 1) % 60]!.path))) })
  expect((await shown(pane)).says).toMatch(/^↓ \d+ rows$/)
  let way = 1
  await expectUnder(50, async () => {
    const before = (await pane.find({ type: 'Raster' })).props.cells, t = performance.now()
    await wheel($, (way = -way) * -3)
    const { cells } = (await pane.find({ type: 'Raster' })).props, took = performance.now() - t // it is drawn by then
    expect(cells).not.toBe(before)
    return took
  }, 'ms for a wheel tick')
})

test('F17 NFR-P3 a graph that scrolls and has just changed, of 60 files in 15 folders with 120 imports, is drawn in under 50 ms', { timeoutMs: 90_000 }, async ($, on) => {
  const nodes = Array.from({ length: 60 }, (_, i) => node(`src/d${i % 15}/f${i}.ts`, i + 1)), edges = Array.from({ length: 120 }, (_, i) => imports(nodes[i % 60]!.path, nodes[(i * 7 + 1) % 60]!.path))
  const { pane, values } = await open($, on, { columns: 96, graph: graphOf(nodes, edges) })
  await expectUnder(50, async () => {
    nodes.push(nodes.shift()!) // the places depend on the order of the files too
    values.graph = graphOf(nodes, edges)
    const t = performance.now()
    await pane.redraw()
    return performance.now() - t
  }, 'ms for a render')
  expect((await shown(pane)).says).toMatch(/^↓ \d+ rows$/)
})
