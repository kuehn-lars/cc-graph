import reference from '../../fixtures/sessions/reference'
import { expect, mock, test } from 'claude-code/testing'
import { expectUnder } from '../bench/best'
import { decode, lines, mount, node, paneFor, run, start, ui, viewLaidOut } from './kit'

// F09-R27: the frames of the light, as `$.ui.blit` is handed them.
const FRAME_MS = 60
const read = reference.events.find(c => c.event === 'tool.call' && c.process === 1 && c.step === 1)!

/** The graph of `nodes` and `edges` in a mounted pane whose raster is `columns × rows`; `frames` are the cells of each blit, `at` the time of the last one. */
async function drawn($: any, on: any, nodes: ReturnType<typeof node>[], edges: [string, string][], columns: number, rows: number) {
  const clock = mock.clock(on), seen = { frames: [] as string[], at: 0 }
  ui(on)
  viewLaidOut(on, nodes, edges, {})
  on('tool.call', () => read.result)
  on('process.run', () => ({ value: { exitCode: 128, stdout: '', stderr: '' } }) as any)
  on('ui.blit', (_$: any, e: any) => (seen.frames.push(e.cells), (seen.at = performance.now()), { value: {} }))
  await start($)
  await mount($, 'terminal', columns, paneFor(rows) + 1) // the note that there is no repository takes a row
  return { clock, seen }
}

test('F09-R27 light runs along a line from the importer to the file it imports, up a line that closes a cycle', async ($, on) => {
  const nodes = ['p/a.ts', 'q/b.ts', 'r/c.ts'].map((path, i) => node(path, i + 1, { tokens: null }))
  const { clock, seen } = await drawn($, on, nodes, [['p/a.ts', 'q/b.ts'], ['q/b.ts', 'r/c.ts'], ['r/c.ts', 'p/a.ts']], 40, 24)
  await $.tool.call(read.input as any) // of another file: the lines of the now node, `c`, are the ones lit
  await clock.advance(1000)
  const frames = seen.frames.map(cells => decode({ props: { cells } }))
  expect(frames).toHaveLength(10)
  // The line of the cycle goes up in a column of its own, right of the frame of `q`.
  const plain = lines(frames.at(-1)!, 40), column = plain[13]!.lastIndexOf('│')
  expect(plain[13]!.slice(column - 1)).toMatch(/^╯│ +$/)
  const brightness = (fg: number) => (fg >> 16) + ((fg >> 8) & 255) + (fg & 255)
  const brightest = frames.slice(0, -1).flatMap(cells => {
    const lit = Array.from({ length: 13 }, (_, i) => 5 + i).filter(y => cells[y * 40 + column]!.fg !== frames.at(-1)![y * 40 + column]!.fg)
    return lit.length ? [lit.reduce((a, y) => (brightness(cells[y * 40 + column]!.fg) > brightness(cells[a * 40 + column]!.fg) ? y : a))] : []
  })
  expect(brightest).toEqual([...brightest].sort((a, b) => b - a))
  expect(brightest[0]! - brightest.at(-1)!).toBeGreaterThan(8) // from near its lower end to near its upper one
})

test('NFR-P3 each frame of the light over 60 nodes and 120 edges is made in under 50 ms', { timeoutMs: 90_000 }, async ($, on) => {
  const nodes = Array.from({ length: 60 }, (_, i) => node(`src/d${i % 6}/f${i}.ts`, i + 1))
  const edges = Array.from({ length: 120 }, (_, i) => [nodes[i % 60]!.path, nodes[(i * 7 + 1) % 60]!.path] as [string, string])
  const { clock, seen } = await drawn($, on, nodes, edges, 120, 60)
  await expectUnder(50, async () => {
    seen.frames.length = 0
    await run($) // a band of light over the whole graph
    let slowest = 0
    for (let k = 0; k < 20; k++) {
      const before = seen.frames.length, t = performance.now()
      await clock.advance(FRAME_MS)
      if (seen.frames.length > before) slowest = Math.max(slowest, seen.at - t)
    }
    expect(seen.frames).toHaveLength(14)
    return slowest
  }, 'ms for the slowest frame')
})
