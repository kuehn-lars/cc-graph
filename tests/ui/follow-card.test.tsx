import { expect, test } from 'claude-code/testing'
import type { FileNode, Graph } from '../../types'
import { CARD_KEYS, TALL, cardCells, cardKeys, graphOf, imports, mountFullscreen, node, run, seedState, shown, start, targets, ui, writes } from './kit'

// F17: Claude works on while a card is open and nobody has scrolled. Over many graphs, as what a review found was wrong in nearly every one of them.

/** Numbers from 0 up to `below`, the same ones for the same `seed`. */
const numbers = (seed: number) => (below: number) => (seed = (seed * 48271) % 2147483647) % below

/** Files in folders, some changed and some never opened, and imports among them. */
function made(seed: number, folders: number, files: number): Graph {
  const pick = numbers(seed), paths = Array.from({ length: files }, (_, i) => `p${pick(folders)}/f${i}${'x'.repeat(pick(8))}.ts`)
  const nodes = paths.map((path, i): FileNode => (pick(6) ? node(path, i + 1, pick(4) ? {} : { change: 'edited', added: 3, removed: 1 }) : node(path, i + 1, { state: 'ghost', tokens: null, seen: '' })))
  return graphOf(nodes, Array.from({ length: pick(2 * files) }, () => [pick(files), pick(files)] as const).filter(([a, b]) => a !== b).map(([a, b]) => imports(paths[a]!, paths[b]!)))
}
/** Seven layers of folders, each with one of files never opened that is high enough for the files beside it to keep their boxes. */
const BOXES = graphOf(
  Array.from({ length: 7 }, (_, i) => [node(`a${i}/a${i}.ts`, 3 * i + 1), node(`b${i}/b${i}.ts`, 3 * i + 2), ...['k', 'l', 'm'].map(n => node(`lib${i}/${n}.ts`, 1, { state: 'ghost', tokens: null, seen: '' }))]).flat(),
  Array.from({ length: 7 }, (_, i) => [...(i ? [`a${i}/a${i}.ts`, `b${i}/b${i}.ts`, `lib${i}/k.ts`].map(to => imports(`a${i - 1}/a${i - 1}.ts`, to)) : []), imports(`lib${i}/k.ts`, `lib${i}/l.ts`), imports(`lib${i}/l.ts`, `lib${i}/m.ts`)]).flat(),
)
const GRAPHS = [TALL, BOXES, made(1, 12, 16), made(2, 6, 24), made(6, 4, 40)]

/** Every `step`th of `all`, about `count` of them. */
const some = <T,>(all: T[], count: number) => all.filter((_, i) => i % Math.ceil(all.length / count) === 0)
/** The characters of the graph on the screen, but for its last row, whose words lie over it. */
const graphRows = async (pane: any) => (await shown(pane)).rows.slice(0, -1)

for (const rows of [6, 7, 11, 30])
  for (const columns of [40, 100])
    test(`F17-AC8 in ${rows} rows, ${columns} columns wide, with a card open the file Claude reads is whole in view beside it, and closing the card or clicking another file moves nothing`, { timeoutMs: 90_000 }, async ($, on) => {
      const values: Record<string, unknown> = {}, wrong: string[] = []
      let read = 0, wasOut = 0
      ui(on)
      on('ui.scroll', () => ({}))
      seedState(on, values)
      const all = writes(on)
      await start($)
      for (const [g, graph] of GRAPHS.entries()) {
        values.graph = graph
        let pane = await mountFullscreen($, columns, rows + 3)
        await pane.press({ key: 'view-graph' })
        for (let more = 4; (await pane.find({ type: 'Raster' }))?.props.rows !== rows; more++) { await pane.unmount(); pane = await mountFullscreen($, columns, rows + more) }
        if (!/↑|↓/.test((await shown(pane)).says)) { await pane.unmount(); continue } // it fits, so it neither scrolls nor follows
        const reads = async (path: string) => { const now = values.graph as Graph; values.graph = { ...now, seq: now.seq + 1, files: { ...now.files, [path]: { ...now.files[path]!, touched: now.seq + 1 } } }; await pane.redraw() }
        const opened = Object.values(graph.files).filter(n => n.state !== 'ghost').map(n => n.path), high = new Map<string, number>()
        const at = async (path: string) => (await targets(pane)).find(f => f.path === path)
        const click = async (path: string) => { const { left, top } = (await at(path))!; await pane.pointer({ type: 'down', x: left, y: top, button: 'left' }) }
        for (const path of opened) { await reads(path); high.set(path, (await at(path))!.rows) }
        const hasRoom = (f: { top: number; rows: number }) => Math.max(f.top, rows - f.top - f.rows) >= 3 // or the click moves the graph, which counts as scrolling
        for (const now of some(opened, 4)) for (const other of some(opened.filter(path => path !== now), 5)) {
          if (await pane.find({ key: 'card' })) await pane.key({ key: 'x' })
          await run($) // nobody has scrolled again
          await reads(now)
          const near = (await targets(pane)).filter(f => high.has(f.path) && f.path !== other && hasRoom(f)).sort((a, b) => b.rows - a.rows), picked = near[read % Math.min(near.length, 3)]?.path
          if (!picked) continue
          const before = await graphRows(pane)
          await click(picked)
          const where = `graph ${g}: ${now}, a click on ${picked}, then ${other}`, was = await at(other)
          if ((await graphRows(pane)).join() !== before.join()) wrong.push(`${where}: the click moved the graph`)
          read++
          if (was?.rows !== high.get(other)) wasOut++
          await reads(other)
          const card = (await cardCells(pane))!, file = await at(other), own = await at(picked), hides = (f: typeof file) => !!f && f.top <= card.bottom && f.top + f.rows > card.top
          if (file?.rows !== high.get(other) || hides(file)) wrong.push(`${where}: the card is over the file Claude reads`)
          if (hides(own)) wrong.push(`${where}: the card is over its own file`)
          if (card.top < 0 || card.bottom >= rows || (await cardKeys(pane)).join() !== CARD_KEYS.join()) wrong.push(`${where}: the card is not whole`)
          let stands = await graphRows(pane)
          const same = async (what: string) => { if ((await graphRows(pane)).join('\n') !== stands.join('\n')) wrong.push(`${where}: ${what} moved the graph`) }
          await pane.redraw()
          await same('drawing it once more')
          await reads(other)
          await same('reading the file in view')
          if (read % 2) {
            const next = (await targets(pane)).find(f => f.path !== picked && !hides(f) && hasRoom(f))
            if (next) { await click(next.path); await same(`clicking ${next.path}`) }
          } else {
            await reads(picked)
            const over = (await cardCells(pane))!, again = await at(picked)
            if (!again || again.rows !== high.get(picked) || (again.top <= over.bottom && again.top + again.rows > over.top)) wrong.push(`${where}, then its own file again: the card is over it`)
            stands = await graphRows(pane)
          }
          await pane.key({ key: 'x' })
          await same('closing the card')
        }
        await pane.unmount()
      }
      expect(wrong).toEqual([])
      expect(all.filter(w => w.key === 'firstRow' && w.value !== null)).toEqual([])
      expect([read > 30, wasOut > 10]).toEqual([true, true]) // or it has proved nothing
    })
