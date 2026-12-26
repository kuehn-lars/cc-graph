// Shared by the tests of the desktop's pictures: the pane as a session draws it, and what is in the markup of a picture.
import { mock } from 'claude-code/testing'
import type { Graph } from '../../types'
import { mount, paneProps, seedState, start, ui } from './kit'

/** The most characters the source of an `Svg` may have. */
export const LIMIT = 131_072

/** A desktop pane over `state`, which `show` changes. `drawn` is the source of the graph and of what lies over it, with the pixels they are told, and `missing` how many files the footer counts that the graph has no room for. */
export async function open($: any, on: any, state: Record<string, unknown>, columns = 89, rows = 34) {
  mock.clock(on)
  ui(on, { isPlaced: true }, ['desktop'], null)
  seedState(on, state)
  await start($)
  const pane = await mount($, 'desktop', columns, rows)
  const drawn = async () => {
    const [graph, over] = (await pane.findAll({ type: 'Svg' })).map((s: any) => s.props), notes = await pane.find({ key: 'below' })
    return { graph: graph.source as string, over: over.source as string, width: graph.width as number, height: graph.height as number, missing: Number(/\+(\d+) more in the list/.exec(JSON.stringify(notes))?.[1] ?? 0) }
  }
  const show = async (now: Record<string, unknown>, to = columns) => {
    Object.assign(state, now)
    await pane.redraw(paneProps(to, rows))
    return drawn()
  }
  return { pane, drawn, show }
}
/** The pictures of a graph, drawn once. */
export const draw = async ($: any, on: any, graph: Graph, columns = 89, rows = 34) => (await open($, on, { graph }, columns, rows)).drawn()

export type Rect = { x: number; y: number; w: number; h: number }
const RECT = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" rx="([\d.]+)"/g
const rects = (source: string, ...rx: string[]) => [...source.matchAll(RECT)].filter(m => rx.includes(m[5]!)).map(m => { const [x, y, w, h] = m.slice(1, 5).map(Number) as [number, number, number, number]; return { at: m.index, isBox: m[5] === '10', x, y, w, h } })

/** The files a picture has a box or a tag for, each with what is written in it, the name first, and that name, "" for none. */
export function filesIn(source: string): (Rect & { name: string; says: string[]; isBox: boolean })[] {
  const all = rects(source, '10', '9')
  return all.map(({ at, ...r }, i) => {
    const says = [...source.slice(at, all[i + 1]?.at).matchAll(/<text [^>]*>(.*?)<\/text>/g)].flatMap(([, words]) => { const [first, ...more] = words!.split(/<[^>]*>/).filter(w => w.trim()); return first === undefined ? [] : words!.startsWith('<') ? [[first, ...more].join(' ')] : [first, ...(more.length ? [more.join(' ')] : [])] })
    return { ...r, name: says[0] ?? '', says }
  })
}
/** The panels of its folders. */
export const foldersIn = (source: string): Rect[] => rects(source, '13').map(({ x, y, w, h }) => ({ x, y, w, h }))
/** Its import lines, each the path it runs along. */
export const linesIn = (source: string) => [...source.matchAll(/<path d="(M[^"]+)"( stroke-dasharray="5 4")?\/>/g)].map(m => ({ d: m[1]!, isBlind: !!m[2] }))
/** Whether a file is written in it. */
export const isWritten = (source: string, name: string) => source.includes(`>${name}<`)
