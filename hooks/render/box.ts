// Pure: a file in the pictures of the graph (F10), as markup: a box for one that was opened, a tag for one that wasn't or for one of a graph too big for boxes.
import type { FileNode, NodeState } from '../../types'
import { n1, type Rect } from '../layout/curves'
import { fileName } from '../layout/seed'
import { STATE_WORD } from './legend'
import { count } from './meter'
import { TONE, changeParts, solid } from './palette'
import type { Placed } from './place'
import { cut, esc, rect, text, textWidth, type Ink } from './svg'

/** A column and a row of the pane in the desktop app, in CSS pixels (measured there, F10). */
export const COLUMN_PX = 8.8, ROW_PX = 20

const INSET = 4 // between a box and the cells it has, on every side, for room between it and what is around it
const TAG_INSET = 1 // the same above and below a tag, which has only a row
/** The rows a file leaves free above and below it in its cells. */
export const insetOf = ({ boxed }: Placed) => (boxed ? INSET : TAG_INSET) / ROW_PX

export type Shape = Rect & { rx: number }
/** The pixels a file takes. */
export function shapeOf({ left, top, w, h, boxed }: Placed): Shape {
  const inset = boxed ? INSET : TAG_INSET
  return { x: left * COLUMN_PX + INSET, y: top * ROW_PX + inset, w: w * COLUMN_PX - 2 * INSET, h: h * ROW_PX - 2 * inset, rx: boxed ? 10 : 9 }
}

/** The picture's colour for the theme key a change is told in. */
const VAR: Record<string, Ink> = { [TONE.edited.key]: 'amber', [TONE.created.key]: 'green', [TONE.blind.key]: 'red', [TONE.inactive.key]: 'soft', [TONE.text.key]: 'soft', [TONE.claude.key]: 'claude' }

/** The change in the words the terminal's box has, each in its colour, and how wide they are. */
function change(n: FileNode, size: number) {
  const parts = changeParts(n)
  return { words: parts.map(([t, tone]) => `<tspan fill="var(--${VAR[tone.key]})">${esc(t)}</tspan>`).join(''), width: textWidth(parts.map(([t]) => t).join(''), size, true), ink: n.change === 'edited' ? 'amber' : parts[0] ? VAR[parts[0][1].key]! : 'soft' } as const
}

const NAME = 13, WORDS = 10.5 // the sizes of the file name, and of the change and the line of words
const NAME_X = 27, END = 8 // pixels before the name, where the sign is, and after the last thing in a row
const CHIP = 12 // pixels of a chip beside its words
const MIN_COLUMNS = 18, MAX_COLUMNS = 32 // of a box: wide enough for "search hits only · ≈60", and not wider for one long name

/** The columns a file's box needs for its name, and for its change beside it. */
export function boxColumns(n: FileNode): { name: number; both: number } {
  const [name, both] = [0, n.change ? change(n, WORDS).width + CHIP + END : 0].map(more => Math.min(MAX_COLUMNS, Math.max(MIN_COLUMNS, Math.ceil((2 * INSET + NAME_X + textWidth(fileName(n.path), NAME, true) + more + END) / COLUMN_PX)))) as [number, number]
  return { name, both }
}

/** The sign of a state, told by its shape and not by its colour (NFR-A1), around `x, y`; `ink` in place of its colour. */
function sign(state: NodeState, x: number, y: number, ink?: Ink) {
  const at = `cx="${n1(x)}" cy="${n1(y)}"`, context = `var(--${ink ?? 'context'})`
  switch (state) {
    case 'read': return `<circle ${at} r="5" fill="${context}"/>`
    case 'partial': return `<circle ${at} r="4.3" fill="none" stroke="${context}" stroke-width="1.5"/><path d="M${n1(x)} ${n1(y - 5)}a5 5 0 0 0 0 10z" fill="${context}"/>`
    case 'search': return `<circle ${at} r="4.5" fill="none" stroke="var(--${ink ?? 'search'})" stroke-width="2" stroke-dasharray="0.1 4" stroke-linecap="round"/>`
    case 'compacted': return `<circle ${at} r="4.3" fill="none" stroke="var(--faint)" stroke-width="1.5"/>`
    case 'unread': return `<circle ${at} r="5" fill="none" stroke="var(--red)" stroke-width="1.4"/><path d="M${n1(x)} ${n1(y - 2.5)}v3M${n1(x)} ${n1(y + 2.4)}v.1" stroke="var(--red)" stroke-width="1.7" stroke-linecap="round"/>`
    default: return [-4, 0, 4].map(dx => `<circle cx="${n1(x + dx)}" cy="${n1(y)}" r="1.25" fill="var(--faint)"/>`).join('')
  }
}

/** What the boxes of a picture share: the file Claude is working on and what is said of it, the most tokens a file has, and the files that import a changed one unseen. */
export type Told = { now: string | null; nowWords: string; biggest: number; blind: ReadonlySet<string> }
/** How much of a file is written: all of it, only what a changed file or a blind spot can't be without, or no words at all. */
export type Words = 'all' | 'brief' | 'none'

export const fileSvg = (n: FileNode, p: Placed, told: Told, words: Words = 'all') => (p.boxed ? box(n, shapeOf(p), p.isLow ?? false, told, words) : tag(n, shapeOf(p), told, words))

/** One row: a file never opened, dashed, red where it imports a changed file; or an opened one of a graph too big for boxes. */
function tag(n: FileNode, { x, y, w, h, rx }: Shape, { now, blind }: Told, words: Words) {
  const isNow = n.path === now, isSolid = solid(n.state), isBlind = blind.has(n.path), then = change(n, 11)
  const name = cut(fileName(n.path), 11.5, w - 24 - END - (n.change ? then.width + END : 0)), badge = n.change ? `<tspan dx="8" font-size="11" font-weight="600">${then.words}</tspan>` : ''
  return rect(x, y, w, h, rx, `fill="${isNow ? 'url(#now)' : isSolid ? 'url(#box)' : 'var(--panel)'}" stroke="var(--${isNow ? 'claude' : isBlind ? 'red' : 'edge'})"${isSolid ? '' : ' stroke-dasharray="3 3"'}`)
    + sign(n.state, x + 13, y + h / 2, isNow ? 'ink' : undefined)
    + (words === 'none' ? '' : text(x + 24, y + h / 2 + 4, 11.5, isBlind ? 'red' : isNow || isSolid ? 'ink' : 'faint', esc(name) + badge))
}

/** An opened file: filled where it is in context, a dashed outline where not, its state's sign, its name, its change on a chip, a line of words and its size as a bar. */
function box(n: FileNode, { x, y, w, h, rx }: Shape, isLow: boolean, { now, nowWords, biggest }: Told, words: Words) {
  const isNow = n.path === now, isSolid = solid(n.state), then = change(n, WORDS), out: string[] = []
  if (isSolid && words !== 'brief') out.push(rect(x, y + h - 13, w, 18, 9.5, 'fill="url(#shade)"'))
  // F15: only subagents have it.
  if (!n.mainLoop && n.agents.length) out.push(rect(x - 3, y - 3, w + 6, h + 6, rx + 3, 'fill="none" stroke="var(--search)" stroke-width="1.5" stroke-dasharray="1 4" stroke-linecap="round"'))
  const stroke = isNow ? 'var(--claude)' : n.change ? `var(--${then.ink})` : n.state === 'search' ? 'var(--search)' : isSolid ? 'url(#rim)' : 'var(--faint)'
  const dashes = !isSolid ? ' stroke-dasharray="4 4"' : n.state === 'search' ? ' stroke-dasharray="0.1 4" stroke-linecap="round"' : ''
  out.push(rect(x, y, w, h, rx, `fill="${isNow ? 'url(#now)' : isSolid ? 'url(#box)' : 'var(--ground)'}" stroke="${stroke}"${isNow ? ' stroke-width="1.6"' : n.state === 'search' ? ' stroke-width="1.8"' : ''}${n.change && !isNow ? ' stroke-opacity=".75"' : ''}${dashes}`))
  out.push(sign(n.state, x + 15, y + 17, isNow ? 'ink' : undefined))
  const chip = n.change ? then.width + CHIP : 0, wide = w - NAME_X - END, beside = chip && chip + END, name = fileName(n.path)
  if (words !== 'none') out.push(text(x + NAME_X, y + 21.5, NAME, isNow || isSolid ? 'ink' : 'soft', esc(cut(name, NAME, isLow ? wide : wide - beside, true)), ` font-weight="600"${n.change === 'deleted' ? ' text-decoration="line-through"' : ''}`))
  if (chip) out.push(rect(x + w - END - chip, y + (isLow ? 24 : 8.5), chip, 17, 6, `fill="var(--${then.ink})" fill-opacity=".16"`) + text(x + w - END - chip / 2, y + (isLow ? 36.1 : 20.6), WORDS, then.ink, then.words, ' text-anchor="middle" font-weight="600"'))
  const word = isNow ? nowWords : STATE_WORD[n.state], line = n.tokens === null ? word : `${word} · ≈${count(n.tokens)}`, room = isLow ? wide - beside : wide
  if (words === 'all') out.push(text(x + NAME_X, y + 36, WORDS, isNow ? 'ink' : 'faint', esc(cut(textWidth(line, WORDS) <= room ? line : word, WORDS, room))))
  if (words !== 'brief' && n.tokens !== null) {
    const track = w - 23, at = `M${n1(x + 11.5)} ${n1(y + h - 6.5)}h`
    out.push(`<path class="track" d="${at}${n1(track)}"/><path class="size" d="${at}${n1(Math.max(3, track * Math.sqrt(n.tokens / biggest)))}" stroke="var(--${isNow ? 'ink' : n.state === 'search' ? 'search' : isSolid ? 'context' : 'faint'})"/>`)
  }
  return out.join('')
}

const fade = (id: string, top: Ink, low: Ink) => `<linearGradient id="${id}" x2="0" y2="1"><stop stop-color="var(--${top})"/><stop offset="1" stop-color="var(--${low})"/></linearGradient>`
/** What the markup of a file refers to. */
export const BOX_DEFS = `<style>.track,.size{fill:none;stroke-width:3;stroke-linecap:round}.track{stroke:var(--ink);stroke-opacity:.09}</style><linearGradient id="shade" x2="0" y2="1"><stop offset=".65" stop-color="var(--shade)" stop-opacity=".24"/><stop offset="1" stop-color="var(--shade)" stop-opacity="0"/></linearGradient>${fade('box', 'boxTop', 'boxLow')}${fade('rim', 'rimTop', 'rimLow')}${fade('now', 'nowTop', 'nowLow')}`
