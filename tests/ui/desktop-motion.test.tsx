import reference from '../../fixtures/sessions/reference'
import { expect, mock, test } from 'claude-code/testing'
import { complete, observe, turn } from '../events/kit'
import { graphOf, imports, mount, node, run, seedState, start, ui } from './kit'

/** The recorded Reads of the first turn: `src/routes/index.ts`, which imports `src/auth/login.ts`, then that one, which imports two files. */
const [index, login] = reference.events.filter(c => c.event === 'tool.call' && c.process === 1 && c.input?.tool === 'Read') as any[]

/** The test's hooks beneath the mod for a desktop pane with the graph shown, and the mocked clock: a `tool.call` answers with the recording's result for the file it names. */
function desktop(on: any) {
  const clock = mock.clock(on)
  ui(on, { isPlaced: true }, ['desktop'], null)
  on('tool.call', (_$: any, e: any) => [index, login].find(c => c.input.file_path === e.file_path).result)
  observe(on)
  on('turn.start', (_$: any, e: any) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('process.run', (_$: any, e: any) => ({ value: { exitCode: 0, stdout: e.argv[1] === 'rev-parse' ? '/w\n' : '', stderr: '' } }) as any)
  return { clock, read: ($: any, file = index) => $.tool.call(file.input) }
}

/** The sources of the two pictures of a mounted pane: the graph, and what changes over it. */
async function sources(pane: any): Promise<[graph: string, over: string]> {
  const [graph, over] = await pane.findAll({ type: 'Svg' })
  return [graph.props.source, over.props.source]
}

const count = (source: string, what: RegExp) => source.match(what)?.length ?? 0

test('F10-AC14 after a Read the second picture animates the box of the file and its import lines, the first one nothing, and after l and g nothing is animated', async ($, on) => {
  const b = desktop(on)
  await start($)
  const pane = await mount($, 'desktop', 89, 40)
  await b.read($)
  await b.clock.advance(100) // the layout pass
  const [graph, over] = await sources(pane)
  expect(graph).not.toContain('animation')
  expect(count(over, /class="flash"/g)).toBe(1)
  expect(count(over, /class="ring"/g)).toBe(1)
  expect(count(over, /class="comet"/g)).toBe(1) // index.ts imports one file
  expect(count(over, /class="reach"/g)).toBe(1) // and the light arrives at it
  expect(over).toContain('animation:')
  await pane.press({ key: 'view-list' })
  await pane.press({ key: 'view-graph' })
  const [, after] = await sources(pane)
  expect(after).not.toContain('animation')
  expect(count(after, /class="(flash|ring|comet|glow|reach|band)"/g)).toBe(0)
})

test('F10 files touched at once flash in the same source, each with the light running to what it imports and none to what imports it', async ($, on) => {
  const b = desktop(on)
  await start($)
  const pane = await mount($, 'desktop', 89, 40)
  await Promise.all([b.read($, index), b.read($, login)])
  await b.clock.advance(100)
  const [, over] = await sources(pane)
  expect(count(over, /class="flash"/g)).toBe(2)
  expect(count(over, /class="comet"/g)).toBe(3) // one from index.ts, two from login.ts: the line between the two only once
})

test('F10 a picture drawn again goes on where the last one was, it starts nothing over, and once all has played it rests', async ($, on) => {
  const b = desktop(on)
  await start($)
  const first = await mount($, 'desktop', 89, 40)
  await b.read($)
  await b.clock.advance(100)
  await first.unmount()
  const delays = async () => {
    const pane = await mount($, 'desktop', 89, 40)
    const [, over] = await sources(pane)
    await pane.unmount()
    return { over, flash: /class="flash"[^>]*animation-delay:(-?\d+)ms/.exec(over)?.[1] }
  }
  expect((await delays()).flash).toBe('-100')
  await b.clock.advance(300)
  expect((await delays()).flash).toBe('-400')
  await b.clock.advance(1600)
  expect((await delays()).over).not.toContain('animation')
})

test('F10-AC15 every animation is in a block that reduced motion keeps out, and each starts from and ends in the look at rest', async ($, on) => {
  const b = desktop(on)
  await start($)
  const pane = await mount($, 'desktop', 89, 40)
  await b.read($)
  const [, over] = await sources(pane)
  const moving = over.slice(over.indexOf('@media (prefers-reduced-motion:no-preference){'), over.indexOf('}</style>', over.indexOf('@media (prefers-reduced-motion')))
  expect(moving).toContain('animation:')
  expect(over.replace(moving, '')).not.toMatch(/animation:|@keyframes|<animate|<set /)
  // Unseen at rest, and each run of keyframes ends unseen.
  expect(over).toContain('.flash,.ring,.comet,.glow,.reach,.band{opacity:0}')
  for (const [, end] of moving.matchAll(/@keyframes \w+\{(?:[^{}]*\{[^}]*\})*?(?:to|100%)\{([^}]*)\}\}/g)) expect(end).toContain('opacity:0')
  expect(count(moving, /@keyframes/g)).toBe(4)
})

test('F10 opening the pane plays one band of light, and a later redraw plays none', async ($, on) => {
  const b = desktop(on)
  seedState(on, { graph: graphOf([node('src/a.ts', 1)]) })
  await start($)
  await run($)
  const pane = await mount($, 'desktop', 89, 40)
  const band = async () => count((await sources(pane))[1], /class="band"/g)
  expect(await band()).toBe(1)
  await b.clock.advance(2000)
  await pane.unmount()
  const [, later] = await sources(await mount($, 'desktop', 89, 40))
  expect(later).not.toContain('animation')
})

test('F10 what Claude touched while the list was shown does not flash when the graph is back', async ($, on) => {
  const b = desktop(on)
  await start($)
  const pane = await mount($, 'desktop', 89, 40)
  await pane.press({ key: 'view-list' })
  await b.read($)
  await pane.press({ key: 'view-graph' })
  expect((await sources(pane))[1]).not.toContain('animation')
})

test('F10 on an earlier turn nothing moves, also while Claude works', async ($, on) => {
  const b = desktop(on)
  await start($)
  await turn($)
  await b.read($, index)
  await complete($)
  await turn($, 't2')
  await b.clock.advance(2000)
  const pane = await mount($, 'desktop', 89, 40)
  await pane.press({ key: 'view-back' })
  await b.read($, login)
  await run($)
  expect((await sources(pane))[1]).not.toContain('animation')
  await pane.press({ key: 'view-live' })
  expect((await sources(pane))[1]).not.toContain('animation')
})

test('F10 a clock that can not be read costs what moves, not the file', async ($, on) => {
  ui(on, { isPlaced: true }, ['desktop'], null)
  on('tool.call', () => index.result)
  observe(on)
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '' } }) as any)
  on('clock.after', () => ({ value: undefined }) as any)
  await start($)
  await $.tool.call(index.input)
  const pane = await mount($, 'desktop', 89, 40)
  const [graph, over] = await sources(pane)
  expect(graph).toContain('>index.ts<')
  expect(over).not.toContain('animation')
})

/** The file the first Read reads, importing `n` files that Claude never opened, which are drawn as small tags. It has a change, so none of them leaves the graph. */
const hub = (n: number) => {
  const files = Array.from({ length: n }, (_, i) => node(`src/part${i % 8}/f${i}.ts`, i + 1, { state: 'ghost', tokens: null }))
  return graphOf([node(index.input.file_path, n + 1, { change: 'edited' }), ...files], files.map(f => imports(index.input.file_path, f.path)))
}

// How many of them have a line: what plays is all there, then without the light along the lines.
for (const [n, lights] of [[100, true], [250, false]] as const)
  test(`F10 with ${n} import lines from the touched and selected file the second picture stays within 131,072 characters and ${lights ? 'has' : 'leaves out'} the light along them`, { timeoutMs: 90_000 }, async ($, on) => {
    const clock = mock.clock(on)
    ui(on, { isPlaced: true }, ['desktop'], null)
    let isSeeded = false // the graph once, then what the mod wrote over it
    on('state.get', async (_$, e: any, next) => {
      if (e.key === 'selected') return { value: { value: index.input.file_path, version: 0 } } as any
      if (e.key !== 'graph' || isSeeded) return next(e)
      isSeeded = true
      return { value: { value: hub(n), version: 0 } } as any
    })
    // DERIVED from the type: a subagent's Read of a file that is as it was touches it and leaves its imports alone.
    on('tool.call', () => ({ ref: 0, result: { type: 'file_unchanged', file: { filePath: index.input.file_path } }, text: '' }) as any)
    await start($)
    await $.tool.call({ ...index.input, agentId: 'a1' })
    await clock.advance(100)
    const [, over] = await sources(await mount($, 'desktop', 122, 40))
    expect(over.length).toBeLessThanOrEqual(131_072)
    expect(count(over, /class="comet"/g)).toBe(lights ? n : 0)
    expect(count(over, /class="flash"/g)).toBe(1)
  })

/** The file the first Read reads, importing ten files never opened, beside so many changed files that a picture has no room for those ten. */
const crowded = () => {
  const never = Array.from({ length: 10 }, (_, i) => node(`src/never/f${i}.ts`, i + 1, { state: 'ghost', tokens: null }))
  const changed = Array.from({ length: 150 }, (_, i) => node(`src/part${i % 8}/changed-file-number-${i}.ts`, i + 11, { change: 'edited', added: 120, removed: 45 }))
  return graphOf([node(index.input.file_path, 200, { change: 'edited' }), ...never, ...changed], [...never.map(f => imports(index.input.file_path, f.path)), ...changed.flatMap((f, i) => [1, 7].map(k => imports(f.path, changed[(i + k) % changed.length]!.path)))])
}

test('F10 the light runs only along lines the graph has: where a big graph has left files and their lines out, none runs there', { timeoutMs: 90_000 }, async ($, on) => {
  const clock = mock.clock(on)
  ui(on, { isPlaced: true }, ['desktop'], null)
  let isSeeded = false // the graph once, then what the mod wrote over it
  on('state.get', async (_$, e: any, next) => {
    if (e.key !== 'graph' || isSeeded) return next(e)
    isSeeded = true
    return { value: { value: crowded(), version: 0 } } as any
  })
  // DERIVED from the type: a subagent's Read of a file that is as it was touches it and leaves its imports alone.
  on('tool.call', () => ({ ref: 0, result: { type: 'file_unchanged', file: { filePath: index.input.file_path } }, text: '' }) as any)
  await start($)
  await $.tool.call({ ...index.input, agentId: 'a1' })
  await clock.advance(100)
  const [graph, over] = await sources(await mount($, 'desktop', 122, 40))
  expect(graph).not.toContain('>f0.ts<')
  expect(count(over, /class="flash"/g)).toBe(1)
  expect(count(over, /class="comet"/g)).toBe(0)
})
