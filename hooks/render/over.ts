// Pure: the picture that lies over the graph where the surface draws vectors (F10): all that changes without the graph, so that the graph stays as it was.
import { n1, type Curve } from '../layout/curves'
import { BOX_DEFS, type Shape } from './box'
import { BAND, motion, type Playing } from './motion'
import { MAX_SOURCE, type Picture } from './picture'
import { rect, svg } from './svg'
import { WIRE_DEFS, wire, wireGroup } from './wire'

// How much of the graph the veil takes away while a file is selected, and while the pointer is on one.
const VEIL = 0.6, THIN_VEIL = 0.35
const LIT = 2.4 // pixels: a lit line

/** The outline of a box as a path, `out` pixels further out, for what has a hole in the form of a box. */
const outline = ({ x, y, w, h, rx }: Shape, out: number) => {
  const r = rx + out, wide = w + 2 * out - 2 * r, high = h + 2 * out - 2 * r
  return `M${n1(x - out + r)} ${n1(y - out)}h${n1(wide)}a${r} ${r} 0 0 1 ${r} ${r}v${n1(high)}a${r} ${r} 0 0 1 ${-r} ${r}h${n1(-wide)}a${r} ${r} 0 0 1 ${-r} ${-r}v${n1(-high)}a${r} ${r} 0 0 1 ${r} ${-r}z`
}

/** What the selected file has to do with stays as it was: over all the rest lies a veil, with a hole for the file and for each one an import away. */
const veil = ({ width, height, shapes }: Picture, near: Set<string>, part: number) =>
  `<path fill="var(--ground)" fill-opacity="${part}" fill-rule="evenodd" d="M0 0H${width}V${height}H0z${[...near].map(path => outline(shapes.get(path)!, 3)).join('')}"/>`

/** The ring around the selected file, and the light it throws on what is around it. */
const halo = (at: Shape) => {
  const { x, y, w, h, rx } = at, far = 30
  return {
    defs: `<filter id="soft" x="-40%" y="-80%" width="180%" height="260%"><feGaussianBlur stdDeviation="6"/></filter><clipPath id="around"><path clip-rule="evenodd" d="M${n1(x - far)} ${n1(y - far)}h${n1(w + 2 * far)}v${n1(h + 2 * far)}h${n1(-w - 2 * far)}z${outline(at, 0)}"/></clipPath>`,
    glow: `<g clip-path="url(#around)">${rect(x - 4, y - 4, w + 8, h + 8, rx + 4, 'fill="var(--claude)" fill-opacity=".5" filter="url(#soft)"')}</g>`,
    ring: rect(x - 3, y - 3, w + 6, h + 6, rx + 3, 'fill="none" stroke="var(--claude)" stroke-width="2"'),
  }
}

/** `full`: the selected file with all its words, where the graph has not the room for that. `drawn`: the lines the graph has, along which the light runs. */
export type Over = { selected: string | null; hovered: string | null; full: string; playing: Playing; drawn: Curve[] }

/**
 * The veil around the selected file, its lines and those of the file under the pointer, lit, its halo, and what plays once.
 * This source has the same limit as the graph's: of the lines of a file with very many, the blind ones come first. What plays takes only the room that leaves: all of it, or without the light along the lines, or nothing.
 */
export function overSource(picture: Picture, { selected, hovered, full, playing, drawn }: Over): string {
  const { shapes, lines, width, height } = picture
  const at = selected === null ? undefined : shapes.get(selected), light = at && halo(at)
  const isEnd = (l: Curve, path: string | null) => l.from === path || l.to === path
  const ends = lines.filter(l => (at && isEnd(l, selected)) || isEnd(l, hovered)).sort((a, b) => Number(b.blind) - Number(a.blind))
  const near = new Set([selected, hovered, ...ends.flatMap(l => [l.from, l.to])].filter(path => path !== null && shapes.has(path)) as string[]), holes = near.size ? veil(picture, near, at ? VEIL : THIN_VEIL) : ''
  const shade = holes.length < MAX_SOURCE / 2 ? holes : '' // the lines tell more than the veil
  const whole = (lit: string, plays = motion(width, height, [], null)) =>
    svg(picture, (ends.length ? WIRE_DEFS : '') + (light?.defs ?? '') + (full && BOX_DEFS) + plays.defs, shade + (light?.glow ?? '') + lit + plays.under + full + (light?.ring ?? '') + plays.over)

  const wires = { claude: [] as string[], red: [] as string[] }, lit = () => wireGroup('claude', LIT, 1, wires.claude) + wireGroup('red', LIT, 1, wires.red)
  let room = MAX_SOURCE - whole(wireGroup('claude', LIT, 1, [' ']) + wireGroup('red', LIT, 1, [' '])).length
  for (const l of ends) {
    const markup = wire(l)
    if (markup.length <= room) { wires[l.blind ? 'red' : 'claude'].push(markup); room -= markup.length }
  }
  const touched = [...playing].flatMap(([path, age]) => {
    const box = shapes.get(path), ways = drawn.filter(l => l.from === path)
    return box ? [{ box, age, ways: ways.map(l => l.d), reached: ways.flatMap(l => shapes.get(l.to) ?? []) }] : []
  })
  const opened = playing.get(BAND), boxes = opened === undefined ? '' : [...shapes.values()].map(s => outline(s, 0)).join('')
  const band = (ways: Curve[]) => (opened === undefined ? null : { age: opened, lines: ways.map(l => l.d).join(''), boxes })
  for (const plays of [motion(width, height, touched, band(drawn)), motion(width, height, touched.map(f => ({ ...f, ways: [], reached: [] })), band([]))]) {
    const out = whole(lit(), plays)
    if (out.length <= MAX_SOURCE) return out
  }
  return whole(lit())
}
