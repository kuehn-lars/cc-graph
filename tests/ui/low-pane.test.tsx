import { expect, test } from 'claude-code/testing'
import type { Graph } from '../../types'
import { TALL, cardCells, cardRows, height, mountFullscreen, seedState, shown, start, ui, wheel, writes } from './kit'

// F17: the graph and the card in a pane that has only a few rows for them.

type Target = { path: string; left: number; top: number; columns: number; rows: number }
/** The files in view, each with the cells of the part of its box or tag that is. */
const targets = async (pane: any): Promise<Target[]> => (await pane.find({ type: 'Client' })).props.props.files
const click = (pane: any, { left, top }: Pick<Target, 'left' | 'top'>) => pane.pointer({ type: 'down', x: left, y: top, button: 'left' })
const rowsAbove = async (pane: any) => Number(/↑ (\d+)/.exec((await shown(pane)).says)?.[1] ?? 0)
const cardKeys = async (pane: any) => (await pane.findAll({ type: 'Button' })).map((b: any) => b.key).filter((k: string) => k.startsWith('card-'))
const KEYS = ['card-m', 'card-w', 'card-o', 'card-x']

/** `graph` in a fullscreen pane that has `rows` for it. */
async function open($: any, on: any, graph: Graph, { columns = 72, rows = 6 } = {}) {
  const values: Record<string, unknown> = { graph }
  ui(on)
  on('ui.scroll', () => ({}))
  seedState(on, values)
  const all = writes(on)
  await start($)
  let pane = await mountFullscreen($, columns, rows + 3)
  await pane.press({ key: 'view-graph' })
  for (let more = 4; (await pane.find({ type: 'Raster' }))?.props.rows !== rows; more++) { // in a narrow pane the header is higher
    await pane.unmount()
    pane = await mountFullscreen($, columns, rows + more)
  }
  return { pane, all, values }
}

/** Looks at the card of the file at `path` in a graph on `rows` rows: whole within them, with all its keys, and beside what is in view of the file, which it returns. */
async function lookAt(pane: any, path: string, columns: number, rows: number, where: string) {
  const card = (await cardCells(pane))!, file = (await targets(pane)).find(f => f.path === path)
  expect([where, (await shown(pane)).rows.length, card.top >= 0, card.bottom < rows]).toEqual([where, rows, true, true])
  expect([where, height(await pane.find({ key: 'card' }), columns - (columns >= 56 ? 2 : 0))]).toEqual([where, card.bottom - card.top + 1])
  expect([where, await cardKeys(pane)]).toEqual([where, KEYS])
  if (columns >= 56) expect([where, (await cardRows(pane))![0]]).toEqual([where, path])
  if (file) expect([where, file.top > card.bottom || file.top + file.rows <= card.top]).toEqual([where, true])
  return { card, file }
}

/** Scrolls `TALL` until the box of `src/a.ts` starts in row `top` of those in view, and clicks it; how many rows are above then. */
async function clickBox($: any, pane: any, top: number) {
  await wheel($, -300)
  await wheel($, 29 - top)
  const file = (await targets(pane)).find(f => f.path === 'src/a.ts')!
  expect([file.top, file.rows]).toEqual([top, 3])
  await click(pane, file)
  return rowsAbove(pane)
}

for (const rows of [11])
  for (const [way, side] of [[1, 'bottom'], [-1, 'top']] as const)
    test(`F17 in ${rows} rows a tick ${way > 0 ? 'down' : 'up'} at a time scrolls the box of a selected file out of view: the card is beside it on the way, then stays at the ${side}, and its keys still work`, { timeoutMs: 60_000 }, async ($, on) => {
      const filled: string[] = []
      on('prompt.fill', (_$: any, e: any) => (filled.push(e.text), { isFilled: true }))
      const { pane } = await open($, on, TALL, { columns: 96, rows })
      let at = await clickBox($, pane, way > 0 ? rows - 3 : 0), before = await lookAt(pane, 'src/a.ts', 96, rows, 'clicked'), gone = 0
      expect(before.card.top).toBe(way > 0 ? 0 : rows - before.card.bottom + before.card.top - 1)
      for (let tick = 1; ; tick++) {
        await wheel($, way)
        const now = await rowsAbove(pane), { card, file } = await lookAt(pane, 'src/a.ts', 96, rows, `tick ${tick}`)
        if (now === at) break // the end of the graph
        expect([tick, Math.sign(now - at)]).toEqual([tick, way])
        if (!file) {
          expect([tick, card]).toEqual([tick, before.card])
          expect([tick, side === 'top' ? card.top : card.bottom]).toEqual([tick, side === 'top' ? 0 : rows - 1])
          gone++
        }
        before = { card, file }
        at = now
      }
      expect(gone).toBeGreaterThan(10)
      await pane.key({ key: 'm' })
      expect(filled).toEqual([' @src/a.ts '])
      const { says } = await shown(pane)
      await pane.key({ key: 'x' })
      expect(await cardRows(pane)).toBeNull()
      expect((await shown(pane)).says).toBe(says)
    })
