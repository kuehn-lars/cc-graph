// Pure: the meter line (F03-R5): how full the context window is, and what the files in it take. In words for the text summary, with a bar in the pane.
import type { Fill, Graph } from '../../types'
import { inContext } from '../model/compacted'
import { plural } from '../parse/measure'
import { blindSpots } from './blind'
import { CHANGE_TONE, STATE_TONE, TONE } from './palette'
import { dim, type Seg } from './width'

/** F03-R5a: "850", "12.4k", "200k"; a million or more as "1M" (F09-R21). */
export const count = (n: number) => (n < 1000 ? String(n) : n < 1e6 ? `${Math.round(n / 100) / 10}k` : `${Math.round(n / 1e5) / 10}M`)

/** F03-R5: the files the main conversation holds: how many have a known size, their tokens, and how many have none. */
function held(graph: Graph) {
  const nodes = Object.values(graph.files).filter(inContext), known = nodes.filter(n => n.tokens !== null)
  return { files: known.length, tokens: known.reduce((s, n) => s + n.tokens!, 0), unknown: nodes.length - known.length }
}

/** `≈12.4k in 7 files (+2 unknown) · window 41% of 200k`; "window –" until the fill carries a percent (F03-R6). */
export function meterLine(graph: Graph, fill: Fill | null): string {
  const { files, tokens, unknown } = held(graph)
  const window = fill && fill.percent !== null ? `window ${fill.percent}% of ${count(fill.window)}` : 'window –'
  return `≈${count(tokens)} in ${plural(files, 'file')}${unknown ? ` (+${unknown} unknown)` : ''} · ${window}`
}

const BAR = 14
const EIGHTHS = ' ▏▎▍▌▋▊▉'
// The bar's colour by how far it reaches: the fuller the window, the nearer a compaction.
const HEAT: [upTo: number, color: string][] = [[0.4, 'suggestion'], [0.65, 'autoAccept'], [0.85, 'claude'], [1, 'error']]
/** The bar for `percent`: whole and eighth blocks on a track. */
function bar(percent: number): Seg[] {
  const filled = Math.max(1, Math.round((Math.min(100, percent) / 100) * BAR * 8)), whole = Math.floor(filled / 8)
  const segs: Seg[] = []
  for (let k = 0; k < Math.ceil(filled / 8); k++) {
    const text = k < whole ? '█' : EIGHTHS[filled % 8]!, color = HEAT.find(([upTo]) => (k + 1) / BAR <= upTo)![1]
    const last = segs.at(-1)
    if (last?.color === color) last.text += text
    else segs.push({ text, color, bg: 'userMessageBackground' })
  }
  return [...segs, { text: ' '.repeat(BAR - Math.ceil(filled / 8)), bg: 'userMessageBackground' }]
}

const num = (text: string): Seg => ({ text, color: TONE.text.key, bold: true })

/** F09-R21: `████▊          34% of 200k context · ≈5.4k in 10 files · 3 blind spots · 1 compacted`, the bar warmer the fuller it is, numbers bright, words dimmed, the blind spots red; without a percent (F03-R6) only what the files take. */
export function meterSegs(graph: Graph, fill: Fill | null, showBlind: boolean, hasBar = true): Seg[] {
  const { files, tokens, unknown } = held(graph)
  const compacted = Object.values(graph.files).filter(n => n.state === 'compacted').length, blind = showBlind ? blindSpots(graph).length : 0
  return [
    ...(fill && fill.percent !== null ? [...(hasBar ? [...bar(fill.percent), { text: ' ' }] : []), num(`${fill.percent}%`), dim(` of ${count(fill.window)} context · `)] : []),
    { ...num(`≈${count(tokens)}`), color: STATE_TONE.read.key }, dim(` in ${plural(files, 'file')}${unknown ? ` (+${unknown} unknown)` : ''}`),
    ...(blind ? [dim(' · '), { text: plural(blind, 'blind spot'), color: CHANGE_TONE.blind.key, bold: true }] : []),
    ...(compacted ? [dim(' · '), num(String(compacted)), dim(' compacted')] : []),
  ]
}
