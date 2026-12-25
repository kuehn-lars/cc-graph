import { expect, test } from 'claude-code/testing'
import { boxOf, decode, lines, mount, node, paneFor, start, ui, viewLaidOut } from './kit'

const DEFAULT = 0x01000000 // the terminal's own colour
const NAME = 0xffffff, IN_CONTEXT = 0xb1b9f9, SUBTLE = 0x505050, INACTIVE = 0x999999, CREATED = 0x4eba65, DELETED = 0xff6b80
const FOCUS_FILL = 0x8a4a33, READ_FILL = 0x343a63, CREATED_FILL = 0x1f5130

const draw = async ($: any, columns: number, rows: number) => {
  await start($)
  return decode(await (await mount($, 'terminal', columns, paneFor(rows))).find({ type: 'Raster' }))
}

test('F09-AC28 an 84 × 24 Raster is drawn on the terminal\'s own background: only the card is filled; no grid, no braille', async ($, on) => {
  ui(on)
  viewLaidOut(on, [node('src/a.ts', 1)], [], { 'src/a.ts': { x: 50, y: 30 } })
  const cells = await draw($, 84, 24)
  const { left, right, top } = boxOf(cells, 84, 'a.ts')!
  cells.forEach((c, i) => { if (Math.floor(i / 84) !== top + 1 || i % 84 < left || i % 84 > right) expect(c.bg).toBe(DEFAULT) })
  expect(cells.filter(c => /[⠀-⣿·]/.test(c.char))).toHaveLength(0)
  expect(cells.filter(c => c.char === ' ').every(c => c.fg === DEFAULT)).toBe(true)
})

test('F09-AC29 an edited login.ts is a card holding its key, glyph, name and change word, filled in Claude\'s colour as the now node; a created file\'s is green', async ($, on) => {
  ui(on)
  viewLaidOut(on, [node('src/auth/login.ts', 2, { tokens: 400, change: 'edited', added: 2 }), node('src/middleware/rateLimit.ts', 1, { change: 'created', added: 12 })], [],
    { 'src/auth/login.ts': { x: 20, y: 10 }, 'src/middleware/rateLimit.ts': { x: 80, y: 50 } })
  const cells = await draw($, 84, 24)
  const login = boxOf(cells, 84, 'login.ts')!
  expect(login.rows).toEqual(['▗▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▖', '1 ● login.ts  +2 −0  ', '▝▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▘'])
  expect(login.cell(2, 1).fg).toBe(IN_CONTEXT)
  expect([4, 11, 14, 15, 17, 18].map(x => login.cell(x, 1).fg)).toEqual([NAME, NAME, CREATED, CREATED, DELETED, DELETED]) // the name bright on the fill, the counts as a diff colours them
  for (const [x, y] of [[0, 0], [20, 0], [0, 2], [20, 2]]) expect(login.cell(x!, y!).fg).toBe(FOCUS_FILL)
  for (const x of [1, 4, 20]) expect(login.cell(x, 1).bg).toBe(FOCUS_FILL)
  expect([login.cell(0, 1).bg, login.cell(1, 2).fg]).toEqual([IN_CONTEXT, IN_CONTEXT]) // the key cap, and the size bar along the bottom
  const rate = boxOf(cells, 84, 'rateLimit.ts')!
  expect(rate.rows[1]).toBe('2 ● rateLimit.ts  +12 new  ')
  expect([...'+12 new'].map((_, k) => rate.cell(18 + k, 1).fg)).toEqual(Array(7).fill(CREATED))
  expect([[0, 0], [26, 0], [0, 2], [26, 2]].map(([x, y]) => rate.cell(x!, y!).fg)).toEqual(Array(4).fill(CREATED_FILL))
})

test('F08-R8 the keys on the cards are those of the row under the graph and of the list: 1 for the file touched last, as many as the row names', async ($, on) => {
  ui(on)
  const nodes = Array.from({ length: 11 }, (_, i) => node(`src/file${String(i).padStart(2, '0')}.ts`, i + 1))
  viewLaidOut(on, nodes, [], {})
  await start($)
  const pane = await mount($, 'terminal', 84, paneFor(40))
  const named = (await pane.findAll({ type: 'Button' })).filter((b: any) => /^[1-9]$/.test(b.props.hotkey)).map((b: any) => [b.props.hotkey, b.key])
  expect(named).toEqual([['1', 'src/file10.ts'], ['2', 'src/file09.ts'], ['3', 'src/file08.ts'], ['4', 'src/file07.ts'], ['5', 'src/file06.ts'], ['6', 'src/file05.ts']]) // 82 columns hold six of 12 and the gaps between them
  const cells = decode(await pane.find({ type: 'Raster' }))
  for (const [i, n] of [...nodes].reverse().entries()) expect(boxOf(cells, 84, n.path.slice(4))!.cell(0, 1).char).toBe(i < 6 ? String(i + 1) : ' ')
  await pane.press({ key: 'src/file09.ts' })
  expect(await pane.find({ key: 'card' })).toBeDefined()
})

test('F09-R30 NFR-A3 files without a place are counted in the last row, which says where they are', async ($, on) => {
  ui(on)
  viewLaidOut(on, Array.from({ length: 40 }, (_, i) => node(`src/d${i}/f.ts`, i + 1)), [], {})
  const rows = lines(await draw($, 64, 14), 64)
  expect(rows.at(-1)).toMatch(/ \+\d+ more in the list $/)
  const missing = Number(/\+(\d+) more/.exec(rows.at(-1)!)![1])
  expect(rows.join('').split(' f.ts').length - 1 + missing).toBe(40)
})

test('F09-AC30 a compacted node is a dashed box in the subtle colour, its name inactive; a ghost is a tag with no box', async ($, on) => {
  ui(on)
  viewLaidOut(on, [node('src/a.ts', 3), node('src/b.ts', 2, { state: 'compacted' }), node('src/c.ts', 1, { state: 'ghost', tokens: null })], [],
    { 'src/a.ts': { x: 10, y: 10 }, 'src/b.ts': { x: 50, y: 30 }, 'src/c.ts': { x: 90, y: 50 } })
  const cells = await draw($, 84, 24)
  const b = boxOf(cells, 84, 'b.ts')!
  expect(b.rows[0]).toMatch(/^╭┄+╮$/)
  expect(b.rows[1]).toBe('2 ○ b.ts ┆')
  expect([b.cell(0, 0).fg, b.cell(9, 1).fg, b.cell(4, 1).fg, b.cell(2, 1).fg]).toEqual([SUBTLE, SUBTLE, INACTIVE, INACTIVE])
  const c = boxOf(cells, 84, 'c.ts')!
  expect(c.boxed).toBe(false)
  expect(c.rows).toEqual(['⋯ c.ts'])
  const row = lines(cells, 84)[c.top]!
  expect([row[c.left - 1], row[c.right + 1]]).toEqual([' ', ' ']) // no side of its own
})

test('F09-AC31 the size bar fills the bottom side by √(tokens / largest); unknown tokens have none', async ($, on) => {
  ui(on)
  viewLaidOut(on, [node('a.ts', 1, { tokens: 400 }), node('b.ts', 2, { tokens: 100 }), node('c.ts', 3, { tokens: null })], [],
    { 'a.ts': { x: 10, y: 10 }, 'b.ts': { x: 50, y: 30 }, 'c.ts': { x: 90, y: 50 } })
  const cells = await draw($, 84, 24)
  const [a, b, c] = ['a.ts', 'b.ts', 'c.ts'].map(n => boxOf(cells, 84, n)!)
  const bar = (box: typeof a) => Array.from({ length: 10 }, (_, x) => box!.cell(x, 2)).filter(c => c.fg === IN_CONTEXT).length
  expect(a!.rows[2]).toBe('▝▀▀▀▀▀▀▀▀▘')
  expect([a, b, c].map(bar)).toEqual([8, 4, 0])
  expect(b!.cell(5, 2).fg).toBe(READ_FILL)
})

test('F09-AC27 one node is drawn at the centre of the Raster', async ($, on) => {
  ui(on)
  viewLaidOut(on, [node('src/a.ts', 1)], [], { 'src/a.ts': { x: 3, y: 60 } })
  const a = boxOf(await draw($, 84, 24), 84, 'a.ts')!
  expect(Math.abs((a.left + a.right) / 2 - 41.5)).toBeLessThanOrEqual(1)
  expect(Math.abs((a.top + a.bottom) / 2 - 11.5)).toBeLessThanOrEqual(1)
})

test('F09-AC27 two nodes 10 units apart on the same row sit the same number of columns from the centre on either side', async ($, on) => {
  ui(on)
  viewLaidOut(on, [node('src/a.ts', 1), node('src/b.ts', 2)], [], { 'src/a.ts': { x: 20, y: 7 }, 'src/b.ts': { x: 30, y: 7 } })
  const cells = await draw($, 84, 24)
  const [a, b] = [boxOf(cells, 84, 'a.ts')!, boxOf(cells, 84, 'b.ts')!]
  expect(Math.abs(a.left + b.right - 83)).toBeLessThanOrEqual(1) // symmetric about the middle of 84 columns
  expect(a.top).toBe(b.top)
})

test('F09-AC32 three nodes on one point: all three boxes whole, 2 columns or 1 row apart', async ($, on) => {
  ui(on)
  const nodes = ['a', 'b', 'c'].map((n, i) => node(`${n}.ts`, i + 1))
  viewLaidOut(on, nodes, [], Object.fromEntries(nodes.map(n => [n.path, { x: 50, y: 30 }])))
  const cells = await draw($, 84, 24)
  const boxes = ['a.ts', 'b.ts', 'c.ts'].map(n => boxOf(cells, 84, n)!)
  for (const box of boxes) expect(box.boxed).toBe(true)
  for (const p of boxes) for (const q of boxes) if (p !== q)
    expect(p.right + 2 < q.left || q.right + 2 < p.left || p.bottom + 1 < q.top || q.bottom + 1 < p.top).toBe(true)
})

test('F09-AC32 twelve nodes on one point of a 64 × 8 Raster: some become tags, none share a cell', async ($, on) => {
  ui(on)
  const nodes = Array.from({ length: 12 }, (_, i) => node(`f${String(i).padStart(2, '0')}.ts`, i + 1))
  viewLaidOut(on, nodes, [], Object.fromEntries(nodes.map(n => [n.path, { x: 50, y: 30 }])))
  const cells = await draw($, 64, 8)
  const drawn = nodes.map(n => boxOf(cells, 64, n.path)).filter(b => b !== undefined)
  expect(drawn.some(b => !b!.boxed)).toBe(true)
  const seen = new Set<number>()
  for (const b of drawn) for (let y = b!.top; y <= b!.bottom; y++) for (let x = b!.left; x <= b!.right; x++) {
    expect(seen.has(y * 64 + x)).toBe(false)
    seen.add(y * 64 + x)
  }
})

test('F09-R30 a name too long for the Raster is left out; the list still has the file', async ($, on) => {
  ui(on)
  viewLaidOut(on, [node('a-very-long-file-name-that-fits-nowhere-on-this-raster.ts', 1)], [], { 'a-very-long-file-name-that-fits-nowhere-on-this-raster.ts': { x: 0, y: 10 } })
  expect(lines(await draw($, 40, 24), 40).join('')).not.toContain('a-very-long')
})

test('F09-R9 a node without a position is drawn at its folder\'s seed point: two such nodes of one folder are moved apart, both drawn', async ($, on) => {
  ui(on)
  viewLaidOut(on, [node('src/a.ts', 1), node('src/b.ts', 2)], [], {})
  const cells = await draw($, 84, 24)
  expect([boxOf(cells, 84, 'a.ts')?.boxed, boxOf(cells, 84, 'b.ts')?.boxed]).toEqual([true, true])
})

test('F09-AC33 an edge leaves the middle of the importer\'s bottom side and ends in an arrow over the file it imports, in box-drawing lines', async ($, on) => {
  ui(on)
  viewLaidOut(on, [node('src/routes/index.ts', 1, { tokens: null }), node('src/auth/login.ts', 2, { tokens: null })], [['src/routes/index.ts', 'src/auth/login.ts']],
    { 'src/routes/index.ts': { x: 20, y: 10 }, 'src/auth/login.ts': { x: 70, y: 50 } })
  const cells = await draw($, 84, 24), rows = lines(cells, 84)
  const [up, down] = [boxOf(cells, 84, 'index.ts')!, boxOf(cells, 84, 'login.ts')!]
  expect(rows[up.bottom + 1]![up.left + ((up.right - up.left + 1) >> 1)]).toBe('┼') // over the side of its folder
  const arrows = rows.flatMap((r, y) => [...r].flatMap((c, x) => (c === '▼' ? [[x, y]] : [])))
  expect(arrows).toHaveLength(1)
  const [[x, y]] = arrows as [[number, number]]
  expect(y).toBeGreaterThanOrEqual(down.top - 2) // the folder's title may be between them
  expect(x > down.left && x < down.right).toBe(true)
  const between = rows.slice(up.bottom + 1, down.top).join('').replace(/ /g, '')
  expect(between).toMatch(/^[│─╭╮╰╯┼┬┴├┤▼]+(src\/auth\/[│─╭╮╰╯┼▼]*)?$/)
})

for (const [what, b, arrows] of [['a row apart meet in one ⇅', 'src/b.ts', [0, 0, 1]], ['further apart have an arrow each, the one that closes the cycle upwards', 'lib/b.ts', [1, 1, 0]]] as const)
  test(`F09-R26 two files that import each other and are ${what}`, async ($, on) => {
    ui(on)
    viewLaidOut(on, [node('src/a.ts', 1, { tokens: null }), node(b, 2, { tokens: null })], [['src/a.ts', b], [b, 'src/a.ts']], {})
    const text = lines(await draw($, 84, 24), 84).join('')
    expect(['▼', '▲', '⇅'].map(c => text.split(c).length - 1)).toEqual([...arrows])
  })

test('F09-R26 no edge, no lines; an edge to a missing file is not drawn', async ($, on) => {
  ui(on)
  viewLaidOut(on, [node('a.ts', 1), node('b.ts', 2)], [['a.ts', 'gone.ts']], { 'a.ts': { x: 10, y: 10 }, 'b.ts': { x: 90, y: 50 } })
  const cells = await draw($, 84, 24)
  const outside = lines(cells, 84).join('').replace(/[╭╮╰╯│─▗▄▖▝▀▘]|[●a-z./ 12]/g, '') // cards, their keys, names and the root folder's frame
  expect(outside).toBe('')
})
