import { expect, mock, test } from 'claude-code/testing'
import { graphOf, imports, mount, mountFullscreen, node, paneProps, seedState, start, textRows, ui } from './kit'

// F10: what the person does in the pointer layer reaches the mod, all of it and once. A surface delivers one post of a layer per frame, the last one, so a click, a key and a move that come together are a case of their own.

const GRAPH = graphOf([node('src/a.ts', 3), node('src/b.ts', 2), node('lib/c.ts', 1)], [imports('src/a.ts', 'src/b.ts'), imports('src/b.ts', 'lib/c.ts')])
const DRAWN = ['terminal', 'desktop'] as const

async function open($: any, on: any, surface: (typeof DRAWN)[number], state: Record<string, unknown> = {}) {
  const clock = mock.clock(on)
  ui(on, { isPlaced: true }, [surface], null)
  seedState(on, { graph: GRAPH, ...state })
  const filled: string[] = [], forked: string[] = [], selected: unknown[] = [], redraws: string[] = []
  on('prompt.fill', (_$: any, e: any) => (filled.push(e.text), { isFilled: true }))
  on('model.fork', (_$: any, e: any) => (forked.push(e.prompt), { value: { isAnswered: true, text: 'Because.', usage: {} as any } }))
  on('state.set', { key: 'selected' } as any, (_$: any, e: any, next: any) => (selected.push(e.value), next(e)))
  on('ui.invalidate', (_$: any, e: any, next: any) => (redraws.push(e.event ?? ''), next(e)))
  await start($)
  const pane = surface === 'terminal' ? await mountFullscreen($, 72, 34, false) : await mount($, surface, 89, 34)
  return { pane, clock, filled, forked, selected, redraws }
}

/** The pointer in the middle of the file at `path`, or with null in a corner where none is. */
async function at(pane: any, path: string | null, type: 'move' | 'down' = 'move') {
  const file = (await pane.find({ type: 'Client' })).props.props.files.find((f: any) => f.path === path)
  const [x, y] = file ? [file.left + (file.columns >> 1), file.top + (file.rows >> 1)] : [0, 0]
  return () => pane.pointer({ type, x, y, ...(type === 'down' && { button: 'left' }) })
}

for (const surface of DRAWN) {
  test(`F10-AC10 on ${surface} a click, a key and a move that come in one frame are all heard, in their order`, async ($, on) => {
    const { pane, filled, forked, selected } = await open($, on, surface)
    const [click, move] = [await at(pane, 'src/b.ts', 'down'), await at(pane, null)]
    await Promise.all([click(), pane.key({ key: 'm' }), pane.key({ key: 'w' }), move()])
    expect(selected).toEqual(['src/b.ts'])
    expect(filled).toEqual([' @src/b.ts '])
    expect(forked).toHaveLength(1)
  })

  test(`F10-AC10 on ${surface} what was heard once does nothing again when it comes along with the next post`, async ($, on) => {
    const { pane, filled, forked } = await open($, on, surface)
    await (await at(pane, 'src/a.ts', 'down'))()
    for (const key of ['m', 'w', 'm']) await pane.key({ key })
    await (await at(pane, 'lib/c.ts'))()
    expect([filled, forked.length]).toEqual([[' @src/a.ts ', ' @src/a.ts '], 1])
  })
}

test('F10-AC10 a key pressed right after a click means the file that was clicked, also while the write of the selection is under way and another card is open', async ($, on) => {
  let land = () => {}, holds = false
  on('state.set', { key: 'selected' } as any, async (_$: any, e: any, next: any) => {
    if (holds) await new Promise<void>(resolve => { land = resolve })
    return next(e)
  })
  const { pane, clock, filled } = await open($, on, 'desktop')
  await (await at(pane, 'src/b.ts', 'down'))()
  const { files, card } = (await pane.find({ type: 'Client' })).props.props, free = files.find((f: any) => f.path !== 'src/b.ts' && (f.top >= card.top + card.rows || f.top + f.rows <= card.top || f.left >= card.left + card.columns || f.left + f.columns <= card.left))
  holds = true
  const click = (await at(pane, free.path, 'down'))(), key = pane.key({ key: 'm' })
  await clock.settle()
  land()
  await Promise.all([click, key])
  await clock.settle()
  expect(filled).toEqual([` @${free.path} `])
})

/** What the layer over the pictures draws: the cells of its frame, whether that is doubled for a press, and the words of its label. */
async function lit(pane: any) {
  const boxes: any[] = (await pane.drawn({ in: 'pointer' })).children ?? [], box = boxes.find(b => b.props.key === 'box'), label = boxes.find(b => b.props.key === 'label')
  return { frame: box && { left: box.props.left, top: box.props.top, columns: box.props.width, rows: box.props.height }, isPressed: !!box?.children?.length, label: label && { ...label.props, words: textRows(label) } }
}
const targets = async (pane: any): Promise<any[]> => (await pane.find({ type: 'Client' })).props.props.files
const spotOf = async (pane: any, path: string) => { const { left, top, columns, rows } = (await targets(pane)).find(f => f.path === path); return { left, top, columns, rows } }

test('F10 on its way from one file to the next the pointer crosses a gap, and neither the frame nor the lines go out in between: one redraw', async ($, on) => {
  const { pane, redraws } = await open($, on, 'desktop')
  await (await at(pane, 'src/a.ts'))()
  const before = redraws.length
  await (await at(pane, null))()
  expect((await lit(pane)).frame).toEqual(await spotOf(pane, 'src/a.ts'))
  await (await at(pane, 'src/b.ts'))()
  expect((await lit(pane)).frame).toEqual(await spotOf(pane, 'src/b.ts')) // at once
  await pane.advance(200)
  expect(redraws.length - before).toBe(1)
  await (await at(pane, null))()
  await pane.advance(200)
  expect(await lit(pane)).toEqual({ frame: undefined, isPressed: false, label: undefined })
  expect(redraws.length - before).toBe(2)
})

test('F10 what is lit follows the graph under a pointer at rest: when files move, the one that is under it now has the frame and the lines', async ($, on) => {
  const state: Record<string, unknown> = {}
  const { pane } = await open($, on, 'desktop', state)
  await (await at(pane, 'src/a.ts'))()
  const [x, y] = await (async () => { const s = await spotOf(pane, 'src/a.ts'); return [s.left + 2, s.top + 1] })()
  await pane.redraw(paneProps(140, 34))
  const now = (await targets(pane)).find(f => x >= f.left && x < f.left + f.columns && y >= f.top && y < f.top + f.rows)?.path ?? null
  expect(now).not.toBe('src/a.ts') // the wider pane has moved it away
  await pane.advance(200)
  const { frame } = await lit(pane)
  expect(frame).toEqual(now ? await spotOf(pane, now) : undefined)
})

test('F10 a click on the desktop draws the pane again for the card and for nothing else', async ($, on) => {
  const { pane, redraws } = await open($, on, 'desktop')
  await pane.redraw({ ...paneProps(89, 34), isFocused: false }) // the person was typing in the prompt
  await (await at(pane, 'src/a.ts'))()
  const before = redraws.length
  await (await at(pane, 'src/a.ts', 'down'))()
  await pane.key({ key: 'm' })
  await pane.press({ key: 'card-m' })
  expect(redraws.length - before).toBe(0) // the write of `selected` draws it; who has the keyboard is nothing the pane says there
})

test('F10 the frame doubles and the label goes as the button goes down, before the card is there', async ($, on) => {
  let land = () => {}
  on('state.set', { key: 'selected' } as any, async (_$: any, e: any, next: any) => { await new Promise<void>(resolve => { land = resolve }); return next(e) })
  const clock = mock.clock(on)
  ui(on, { isPlaced: true }, ['desktop'], null)
  seedState(on, { graph: GRAPH })
  await start($)
  const pane = await mount($, 'desktop', 89, 34)
  await (await at(pane, 'src/a.ts'))()
  expect((await lit(pane)).label.words).toEqual(['src/a.ts', '● in context'])
  const click = (await at(pane, 'src/a.ts', 'down'))()
  await clock.settle()
  expect(await lit(pane)).toMatchObject({ isPressed: true, label: undefined })
  land()
  await click
  expect((await lit(pane)).frame).toBeUndefined() // its halo and its card say it now
})

test('F10-AC12 the label is a tooltip: framed, on a ground of its own, never over its file or the open card, and inside the pane, at every width', async ($, on) => {
  const long = `src/${'deep/'.repeat(12)}component.tsx`
  const graph = graphOf([...Object.values(GRAPH.files), node(long, 5, { change: 'created', added: 7 }), node('lib/ghost.ts', 4, { state: 'ghost', tokens: null })], GRAPH.edges)
  const { pane } = await open($, on, 'desktop', { graph, selected: 'src/b.ts' })
  const hits = (a: any, b: any) => a.left < b.left + b.columns && b.left < a.left + a.columns && a.top < b.top + b.rows && b.top < a.top + a.rows
  let seen = 0
  for (const columns of [57, 89, 122]) {
    await pane.redraw(paneProps(columns, 34))
    const layer = (await pane.find({ type: 'Client' })).props
    for (const file of layer.props.files) {
      if (file.path === 'src/b.ts') continue
      await (await at(pane, file.path))()
      const { frame, label } = await lit(pane)
      if (!label) continue // the pointer is on the card
      seen++
      const spot = { left: label.left, top: label.top, columns: label.width, rows: label.height }
      expect([hits(spot, frame), hits(spot, layer.props.card)]).toEqual([false, false])
      expect(spot.left >= 0 && spot.top >= 0 && spot.left + spot.columns <= layer.props.columns && spot.top + spot.rows <= layer.height).toBe(true)
      expect((await pane.drawn({ in: 'pointer' })).children.at(-1).children[0].props).toMatchObject({ borderStyle: 'round', backgroundColor: 'userMessageBackground' })
    }
  }
  expect(seen).toBeGreaterThan(6)
})

for (const surface of DRAWN)
  test(`F10-AC2 on ${surface} a click counts whatever layer was heard before: one whose clock ran ahead, one that heard more, and more of them than anybody keeps in mind`, async ($, on) => {
    const { pane, selected } = await open($, on, surface)
    await pane.post({ layer: 'ahead', acts: [{ select: 'src/b.ts', n: 4_000_000_000_000 }] })
    await pane.unmount()
    const expected: unknown[] = ['src/b.ts']
    for (let i = 0; i < 12; i++) {
      const next = surface === 'terminal' ? await mountFullscreen($, 72, 34, false) : await mount($, surface, 89, 34)
      for (const path of i ? ['src/a.ts'] : ['src/a.ts', null, 'src/a.ts', null]) { await (await at(next, path, 'down'))(); expected.push(path) }
      await (await at(next, null, 'down'))()
      expected.push(null)
      await next.unmount()
    }
    expect(selected).toEqual(expected)
  })

test('F10 a pane that was closed with the pointer on a file opens with no line lit', async ($, on) => {
  const { pane } = await open($, on, 'desktop'), over = async (p: any) => (await p.findAll({ type: 'Svg' }))[1].props.source
  const plain = await over(pane)
  await (await at(pane, 'src/b.ts'))()
  expect(await over(pane)).not.toBe(plain)
  await pane.unmount()
  expect(await over(await mount($, 'desktop', 89, 34))).toBe(plain)
})

test('F10 a click comes along with later posts for half a second at most: then a mod that has forgotten the layer does not do it again', async ($, on) => {
  const { pane, selected } = await open($, on, 'desktop')
  /** The mod remembers the layers heard last, as one that is loaded anew remembers none. */
  const forget = async () => { for (let i = 0; i < 20; i++) await pane.post({ layer: `other-${i}`, acts: [] }) }
  await (await at(pane, 'src/a.ts', 'down'))()
  await forget()
  await pane.key({ key: '1' })
  expect(selected).toEqual(['src/a.ts', 'src/a.ts']) // it did come along
  await pane.advance(1000)
  await forget()
  await pane.key({ key: '1' })
  expect(selected).toHaveLength(2)
})
