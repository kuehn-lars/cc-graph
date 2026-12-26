import { expect, test, tier } from 'claude-code/testing'
import { boxOf, cardRows, decode, graphOf, mount, mountFullscreen, pickInList, node, paneProps, seedState, start, textRows, ui } from './kit'

// F10: when the pointer layer fails, it goes and the graph stays.
const OFF = 'Pointer selection is off'

// A plugin above the mod makes the layer fail in its own code: once the pane is titled "spoiled", the layer gets files it can't look through, and a click makes it look.
tier('append')
const plugins = [{
  name: 'spoiler',
  register: (on: any) => {
    const spoil = (el: any): any => (!el?.type ? el : { ...el, props: el.type === 'Client' ? { ...el.props, props: { files: null, card: null } } : el.props, children: el.children?.map(spoil) })
    on('ui.render', { component: 'Pane' }, async (_$: any, e: any, next: any) => (e.props.title === 'spoiled' ? spoil(await next(e)) : next(e)))
  },
}]

const SURFACES = ['terminal', 'desktop'] as const

/** A pane whose layer has failed, over the graph of src/a.ts, and what was heard of it. */
async function failed($: any, on: any, surface: (typeof SURFACES)[number]) {
  const logged: string[] = [], rows: string[] = []
  on('ui.log', (_$: any, e: any) => (logged.push(e.to), { value: undefined }))
  on('session.append', (_$: any, e: any, next: any) => (rows.push(next.origin.plugin), next(e)))
  on('classic.SessionStart', () => ({}))
  ui(on, { isPlaced: true }, [surface])
  seedState(on, { graph: graphOf([node('src/a.ts', 1)]) })
  await start($)
  const pane = surface === 'terminal' ? await mountFullscreen($) : await mount($, surface, 72, 34)
  await pane.press({ key: 'view-graph' })
  expect(await pane.find({ type: 'Client' })).toBeDefined()
  await pane.redraw({ ...paneProps(72, 34), title: 'spoiled' })
  await pane.pointer({ type: 'down', x: 0, y: 0, button: 'left' })
  await pane.redraw(paneProps(72, 34))
  return { pane, logged, rows, footer: async () => textRows(await pane.drawn()).filter(r => r === OFF) }
}

for (const surface of SURFACES) test(`F10-AC3 on ${surface} when the layer fails it goes, the graph stays, the footer says "${OFF}" once, and the mod puts nothing in the transcript`, { plugins }, async ($, on) => {
  const { pane, logged, rows, footer } = await failed($, on, surface)
  expect(await pane.find({ type: 'Client' })).toBeUndefined()
  if (surface === 'terminal') expect(boxOf(decode(await pane.find({ type: 'Raster' })), 72, 'a.ts')).toBeDefined()
  else expect((await pane.find({ type: 'Svg' })).props.source).toContain('>a.ts<')
  expect(await footer()).toEqual([OFF])
  expect([logged.filter(to => to !== 'debug'), rows.filter(from => from === 'cc-graph')]).toEqual([[], []])
})

for (const surface of SURFACES) test(`F10-AC3 on ${surface} after a fault the keys and the list go on, and the layer stays away for the rest of the conversation`, { plugins }, async ($, on) => {
  const { pane, footer } = await failed($, on, surface)
  await pickInList(pane, 'src/a.ts')
  expect((await cardRows(pane))![0]).toBe('src/a.ts')
  await pane.press({ key: 'card-x' })
  expect(await pane.find({ type: 'Client' })).toBeUndefined()
  expect(await footer()).toEqual([OFF])
})

for (const [command, source] of [['/clear', 'clear'], ['/resume', 'resume'], ['/branch', 'fork']] as const)
  for (const surface of SURFACES) test(`F10 on ${surface} after a fault ${command} brings the layer back, and the note goes`, { plugins }, async ($, on) => {
    const { pane, footer } = await failed($, on, surface)
    expect(await pane.find({ type: 'Client' })).toBeUndefined()
    await $.classic.SessionStart({ source })
    expect(await pane.find({ type: 'Client' })).toBeDefined()
    expect(await footer()).toEqual([])
  })
