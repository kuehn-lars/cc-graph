import { expect, test } from 'claude-code/testing'
import { upTo } from '../scenarios/kit'
import type { Graph } from '../../types'
import { boxOf, cardCells, cardCovers, cardRows, cols, decode, graphOf, height, imports, lines, mount, node, paneFor, pickInList, seedState, start, ui } from './kit'

// F10: the card floats over the graph. It moves no box and never covers the box of its file.

/** The graph drawn in `pane`: its rows of text, and the box of a file by its name. */
async function graphIn(pane: any) {
  const raster = await pane.find({ type: 'Raster' }), { columns } = raster.props, cells = decode(raster)
  return { rows: lines(cells, columns), box: (name: string) => boxOf(cells, columns, name) }
}

test('F10-AC8 in the first turn of the reference session, 72 × 34, selecting src/auth/login.ts leaves every box where it is, and the card doesn\'t cover the box of login.ts', async ($, on) => {
  await upTo($, on, 9)
  const pane = await mount($, 'terminal', 72, 34)
  await pane.press({ key: 'view-graph' })
  const before = await graphIn(pane)
  for (const name of ['login.ts', 'redis.ts', 'sessions.ts', 'package.json']) expect(before.box(name)).toBeDefined()
  await pickInList(pane, 'src/auth/login.ts')
  expect((await graphIn(pane)).rows).toEqual(before.rows)
  expect(await cardCells(pane)).not.toBeNull()
  expect(await cardCovers(pane, 'login.ts')).toBe(false)
})

/** A graph in which `count` files import `src/a.ts`. */
const importers = (count: number): Graph => {
  const files = [node('src/a.ts', 100), ...Array.from({ length: count }, (_, i) => node(`src/f${i}.ts`, i + 1))]
  return graphOf(files, files.slice(1).map(n => imports(n.path, 'src/a.ts')))
}

const cardKeys = async (pane: any): Promise<string[]> => (await pane.findAll({ type: 'Button' })).map((b: any) => b.key).filter((k: string) => k.startsWith('card-'))
const KEYS = ['card-m', 'card-w', 'card-o', 'card-x']

test('F10-AC8 a card too long for its place says in its last line how many are left out, keeps its keys, and is whole in the list', async ($, on) => {
  ui(on)
  seedState(on, { graph: importers(30), selected: 'src/a.ts' })
  await start($)
  const pane = await mount($, 'terminal', 72, 34)
  const whole = (await cardRows(pane))!
  expect(whole).toHaveLength(33) // the path, the state, the heading and its files
  await pane.press({ key: 'view-graph' })
  const card = (await cardCells(pane))!, rows = (await cardRows(pane))!
  expect(await cardCovers(pane, 'a.ts')).toBe(false)
  expect([card.top >= 0, card.bottom < (await graphIn(pane)).rows.length]).toEqual([true, true])
  expect(height(await pane.find({ key: 'card' }), 70)).toBe(card.bottom - card.top + 1)
  expect(rows.slice(0, -1)).toEqual(whole.slice(0, rows.length - 1))
  expect(rows.at(-1)).toBe(`… ${33 - (rows.length - 1)} more lines in the list`)
  expect(await cardKeys(pane)).toEqual(KEYS)
})

test('F10-AC8 a selected file without a place in the graph brings no box in and moves none; its card is there, and so is the count of files that are only in the list', async ($, on) => {
  ui(on)
  const values: Record<string, unknown> = { view: 'graph', selected: null, graph: graphOf(Array.from({ length: 40 }, (_, i) => node(`src/d${i}/f${i}.ts`, i + 1))) }
  seedState(on, values)
  await start($)
  const draw = async () => {
    const pane = await mount($, 'terminal', 64, paneFor(14)), drawn = { rows: (await graphIn(pane)).rows, card: await cardCells(pane), lines: await cardRows(pane) }
    await pane.unmount()
    return drawn
  }
  const before = await draw()
  expect(before.rows.join('')).not.toContain(' f0.ts') // the file touched longest ago is the first to go
  values.selected = 'src/d0/f0.ts'
  const after = await draw()
  expect(after.rows).toEqual(before.rows)
  expect(after.lines![0]).toBe('src/d0/f0.ts')
  expect(after.card!.bottom).toBeLessThan(13) // the last row counts the files that are only in the list
})

// One box alone stands in the middle; of the seven files, `g.ts` is a tag, and in a small pane some have no place.
const alone = graphOf([node('src/a.ts', 1, { change: 'edited', added: 3, removed: 1, reason: 'changed by `sed -i s/a/b/ src/a.ts`' })])
const several = graphOf(
  [node('src/a.ts', 7), node('src/b.ts', 6), node('lib/c.ts', 5), node('lib/d.ts', 4, { state: 'compacted' }), node('src/g.ts', 3, { state: 'ghost', tokens: null, seen: '' }), node('app/e.ts', 2), node('app/f.ts', 1)],
  [['src/a.ts', 'src/b.ts'], ['src/a.ts', 'src/g.ts'], ['src/b.ts', 'lib/c.ts'], ['lib/c.ts', 'lib/d.ts']].map(([from, to]) => imports(from!, to!)),
)

// Low panes at every height, because there the card has the least room, and a high one.
const HEIGHTS = [...Array.from({ length: 17 }, (_, i) => 8 + i), 34]
for (const columns of [10, 20, 30, 40, 56, 100])
  test(`F10-AC8 in a pane ${columns} columns wide, from the lowest that has a graph up, and for every file, the card lies in the graph beside the box of its file, says something and has all its keys, and no box moves, or below 8 rows all of them as far as the card needs`, { timeoutMs: 60_000 }, async ($, on) => {
    ui(on)
    const values: Record<string, unknown> = { view: 'graph' }, text = columns - (columns >= 56 ? 2 : 0) // the margins
    seedState(on, values)
    await start($)
    const seen = new Set<string>()
    for (const graph of [alone, several])
      for (const bodyRows of HEIGHTS) {
        Object.assign(values, { graph, selected: null })
        const empty = await mount($, 'terminal', columns, bodyRows)
        const free = (await empty.find({ type: 'Raster' })) && (await graphIn(empty)), before = free?.rows
        await empty.unmount()
        if (!before) continue
        for (const path of Object.keys(graph.files)) {
          values.selected = path
          const pane = await mount($, 'terminal', columns, bodyRows), { rows, box } = await graphIn(pane)
          const at = box(path.slice(4)), card = (await cardCells(pane))!, said = (await cardRows(pane))!, where = `${path} in ${columns} × ${bodyRows}`
          // F17: in 6 or 7 rows a box can stand so that neither side has the 3 rows a card needs. Then, and only then, the graph moves, all of it by the same rows.
          const was = free!.box(path.slice(4)), by = was && at ? was.top - at.top : 0, isTight = !!was && Math.max(was.top, before.length - 1 - was.bottom) < 3
          expect([where, by !== 0]).toEqual([where, isTight])
          if (!isTight) expect([where, rows]).toEqual([where, before])
          else {
            const common = (all: string[], from: number) => all.slice(0, -1).slice(Math.max(from, 0), from < 0 ? from : undefined) // without the last row, which says how far the graph is scrolled
            expect([where, common(rows, -by)]).toEqual([where, common(before, by)])
            seen.add('moved')
          }
          expect([where, card.left >= 0, card.top >= 0, card.right < columns, card.bottom < rows.length]).toEqual([where, true, true, true, true])
          expect([where, await cardCovers(pane, path.slice(4))]).toEqual([where, false])
          expect([where, height(await pane.find({ key: 'card' }), text)]).toEqual([where, card.bottom - card.top + 1])
          expect([where, await cardKeys(pane)]).toEqual([where, KEYS])
          expect([where, said.length > 0, said.every(r => cols(r) <= text)]).toEqual([where, true, true])
          if (columns >= 40) expect([where, (await pane.find({ key: 'card-w' })).props.label]).toEqual([where, 'Ask why (1 model call)'])
          if (rows.length === 6) seen.add('the lowest graph')
          seen.add(!at ? 'no place' : at.boxed ? 'box' : 'tag').add(/^… \d+ more/.test(said.at(-1)!) ? 'cut' : 'whole')
          await pane.unmount()
        }
      }
    if (columns >= 20) expect([...seen].sort()).toEqual(['box', 'cut', ...(columns >= 30 ? ['moved'] : []), 'no place', 'tag', 'the lowest graph', 'whole'])
  })

test('F10-AC8 no box moves when w is pressed, when the answer arrives, when another file is selected and for x', async ($, on) => {
  let answer = (_: any) => {}
  on('model.fork', () => new Promise<any>(resolve => (answer = value => resolve({ value }))))
  const clock = await upTo($, on, 9)
  const pane = await mount($, 'terminal', 72, 34)
  await pane.press({ key: 'view-graph' })
  const { rows } = await graphIn(pane), sizes: number[] = []
  const check = async (path: string) => {
    const card = (await cardCells(pane))!
    expect((await cardRows(pane))![0]).toBe(path)
    expect((await graphIn(pane)).rows).toEqual(rows)
    expect(await cardCovers(pane, path.split('/').at(-1)!)).toBe(false)
    sizes.push(card.bottom - card.top + 1)
  }
  await pickInList(pane, 'src/auth/login.ts')
  await check('src/auth/login.ts')
  const press = pane.press({ key: 'card-w' })
  await clock.settle()
  expect(await cardRows(pane)).toContain('  Waiting for the answer…')
  await check('src/auth/login.ts')
  answer({ isAnswered: true, text: 'You asked for a limit on the login route, so I read the file first and then put the limiter in front of its handler. '.repeat(3), usage: {} })
  await press
  await check('src/auth/login.ts')
  expect(sizes).toEqual([...sizes].sort((a, b) => a - b))
  expect(new Set(sizes).size).toBe(3) // it grew each time
  await pickInList(pane, 'package.json')
  await check('package.json')
  await pane.press({ key: 'card-x' })
  expect(await cardRows(pane)).toBeNull()
  expect((await graphIn(pane)).rows).toEqual(rows)
})

test('F11-AC3 in a card too long for its place over the graph the side answer still shows: the files it lists leave first', async ($, on) => {
  ui(on)
  seedState(on, { view: 'graph', graph: importers(30), selected: 'src/a.ts', why: { path: 'src/a.ts', pending: false, text: 'To see how the limiter is configured.', failure: null } })
  await start($)
  const rows = (await cardRows(await mount($, 'terminal', 72, 34)))!, heading = rows.indexOf('Side answer, not added to the conversation')
  expect(rows.at(-1)).toMatch(/^… \d+ more lines in the list$/)
  expect(rows[heading + 1]).toBe('  To see how the limiter is configured.')
})

for (const [columns, bodyRows] of [[41, 23], [72, 34], [101, 40], [600, 40]] as const)
  test(`F10-AC17 in a terminal pane of ${columns} by ${bodyRows} the card over the graph starts at a whole cell, is whole cells wide and high, and stays within the graph`, async ($, on) => {
    ui(on)
    seedState(on, { view: 'graph', graph: several, selected: 'src/b.ts' })
    await start($)
    const pane = await mount($, 'terminal', columns, bodyRows), raster = (await pane.find({ type: 'Raster' })).props, card = (await cardCells(pane))!
    const floating = (await pane.findAll({ type: 'Box' })).filter((b: any) => b.props.position === 'absolute')
    expect(floating.map((b: any) => b.key)).toEqual(['card'])
    for (const side of ['left', 'top', 'width', 'height']) expect([side, Number.isInteger(floating[0].props[side])]).toEqual([side, true])
    expect([card.left >= 0, card.top >= 0, card.right < raster.columns, card.bottom < raster.rows]).toEqual([true, true, true, true])
  })

test('F10 the card is drawn after the graph, so over it, and has a ground that hides it; above the list it has none', async ($, on) => {
  ui(on)
  seedState(on, { graph: several, selected: 'src/b.ts' })
  await start($)
  const pane = await mount($, 'terminal', 72, 34)
  expect((await pane.find({ key: 'card' })).props).not.toHaveProperty('backgroundColor')
  await pane.press({ key: 'view-graph' })
  expect((await pane.find({ key: 'stage' })).children.filter(Boolean).map((c: any) => c.children[0].type)).toEqual(['Raster', 'Text']) // the graph, then the card's first line
  expect((await pane.find({ key: 'card' })).props.backgroundColor).toBe('userMessageBackground')
})
