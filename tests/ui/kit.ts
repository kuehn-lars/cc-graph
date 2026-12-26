// Shared setup for UI tests: the Pane props the engine would hand the hook, and the test's own hooks beneath.
import type { On, RenderSurface } from 'claude-code'
import { expect } from 'claude-code/testing'
import type { Edge, FileNode, Graph, MemoryNote } from '../../types'
import { upTo } from '../scenarios/kit'

export const PANE_ID = 'cc-graph'
export const SURFACES = ['terminal', 'desktop', 'vscode', 'mobile'] as const satisfies readonly RenderSurface[]

export const paneProps = (bodyColumns = 64, bodyRows = 30) => ({
  title: 'CC Graph', isFocused: true, bodyColumns, placement: 'dock' as const,
  scroll: { offset: 0, bodyRows }, view: {},
})

export const start = ($: any) => $.session.start({ cwd: '/w', surface: null, isInteractive: false })

/** The Pane of this plugin drawn on `surface`, `bodyColumns` wide. */
export const mount = ($: any, surface: RenderSurface, bodyColumns = 64, bodyRows = 30) =>
  $.ui.mount({ plugin: 'cc-graph', surface, component: 'Pane', requestId: PANE_ID, props: paneProps(bodyColumns, bodyRows) })

/** The same pane in a fullscreen terminal, where the pointer layer lies over the graph; `isFocused`: whether the pane has the keyboard. */
export const mountFullscreen = ($: any, bodyColumns = 72, bodyRows = 34, isFocused = true) =>
  $.ui.mount({ plugin: 'cc-graph', surface: 'terminal', component: 'Pane', requestId: PANE_ID, viewport: { columns: 160, rows: 50, isFullscreen: true }, props: { ...paneProps(bodyColumns, bodyRows), isFocused } })

/** The graph at the end of the first turn of the reference session, in a fullscreen pane. */
export async function firstTurn($: any, on: On, columns: number, bodyRows: number) {
  await upTo($, on, 99)
  const pane = await mountFullscreen($, columns, bodyRows)
  await pane.press({ key: 'view-graph' })
  return pane
}

/** Claude Code raising `ui.scroll` over a pane whose tree is as high as its body: the wheel, `by` rows. */
export const wheel = ($: any, by: number, over: object = {}) =>
  $.ui.scroll({ component: 'Pane', requestId: PANE_ID, offset: 0, by, bodyRows: 34, contentRows: 34, origin: { kind: 'person' }, pointer: { column: 3, row: 8 }, ...over })
/** Page Down (`way` 1) or Page Up (-1) in the pane: Claude Code asks for as many rows as the whole pane has, and names no pointer. */
export const pageKey = ($: any, way: 1 | -1, bodyRows = 34) => wheel($, way * bodyRows, { bodyRows, contentRows: bodyRows, pointer: undefined })

/** The rows of a pane whose graph has `rasterRows` of them: less the header's two, the meter and the now line, and the two legend lines from 14 rows on. */
export const paneFor = (rasterRows: number) => rasterRows + 4 + (rasterRows >= 14 ? 2 : 0)

/** The person typing `/graph` (or `/graph <args>`) in the composer of a 160-column fullscreen terminal. */
export const run = ($: any, args = '') =>
  $.command.run({ command: 'graph', args, origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 160 } })

/** The bottom hooks for `/graph`: `ui.open` answers `placed` and records its calls, `ui.toast` records its text, `command.register` records the command. Until a test or a press picks a view it is the `list`, as most tests read rows; with `view` null it is what a new session has. */
export function ui(on: On, placed: { isPlaced: true } | { isPlaced: false; reason: string } = { isPlaced: true }, surfaces: readonly RenderSurface[] = ['terminal'], view: 'list' | null = 'list') {
  const opened: any[] = []
  const toasts: string[] = []
  const registered: any[] = []
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('session.surfaces', () => ({ value: surfaces }))
  on('command.register', (_$, e) => (registered.push(e), { value: { command: e.name } }))
  on('ui.open', (_$, e) => (opened.push(e), { value: placed }))
  on('ui.toast', (_$, e) => (toasts.push(e.text), { value: undefined }))
  if (view) listByDefault(on)
  return { opened, toasts, registered }
}

/** Beneath the mod: the `list` is the view until a test or a press picks one. */
export const listByDefault = (on: On) => on('state.get', { key: 'view' } as any, async (_$: any, e: any, next: any) => {
  const read = await next(e)
  return read.value?.value === undefined ? { value: { ...read.value, value: 'list' } } : read
})

/** A file node with the fields a test does not care about filled in. `touched` orders the list. */
export const node = (path: string, touched: number, over: Partial<FileNode> = {}): FileNode => ({
  path, state: 'read', change: null, reason: null, tokens: 100, seen: '10 lines', hits: 0, added: 0, removed: 0, line: null,
  readId: null, agents: [], mainLoop: true, firstTurn: 1, lastTurn: 1, touched, ...over,
})

/** The import of the file `to` in the file `from`. */
export const imports = (from: string, to: string, over: Partial<Edge> = {}): Edge => ({ from, to, kind: 'import', blind: false, guessed: false, ...over })

/** The graph that holds these nodes and edges. */
export const graphOf = (nodes: FileNode[], edges: Edge[] = []): Graph =>
  ({ seq: Math.max(0, ...nodes.map(n => n.touched)), files: Object.fromEntries(nodes.map(n => [n.path, n])), edges, decisions: [], compactions: [] })

const chain = Array.from({ length: 14 }, (_, i) => `d${String(i + 1).padStart(2, '0')}/f${i + 1}.ts`)
/** Fourteen folders in a row of imports, one below the other, a tag in each. The eighth stands beside `lib`, which is high enough for the box of `src/a.ts` beside it to stay a box. That takes 58 rows. */
export const TALL = graphOf(
  [...chain.map((path, i) => node(path, i + 1)), node('src/a.ts', 15), ...['g', 'h', 'i', 'j'].map(n => node(`lib/${n}.ts`, 1, { state: 'ghost', tokens: null, seen: '' })), node('d01/f1.ts', 20)],
  [...chain.slice(1).map((path, i) => imports(chain[i]!, path)), ...['src/a.ts', 'lib/g.ts', 'lib/h.ts', 'lib/i.ts', 'lib/j.ts'].map(to => imports('d07/f7.ts', to)), imports('src/a.ts', 'd09/f9.ts')],
)

/** The graph of docs/reference-session.md ("The golden graph"), decisions off. */
export const GOLDEN = graphOf([
  node('src/routes/index.ts', 1, { state: 'compacted' }),
  node('src/auth/login.ts', 2, { change: 'edited', added: 2 }),
  node('src/auth/password.ts', 3, { state: 'compacted' }),
  node('src/auth/sessions.ts', 4),
  node('src/db/redis.ts', 5),
  node('src/config.ts', 6),
  node('src/middleware/rateLimit.ts', 7, { change: 'created', added: 12 }),
  node('src/api/users.ts', 7, { state: 'ghost', tokens: null }),
  node('package.json', 8, { state: 'unread', tokens: null, change: 'blind', reason: 'changed by `npm install`' }),
  node('package-lock.json', 9, { state: 'unread', tokens: null, change: 'blind', reason: 'changed by `npm install`' }),
  node('test/login.test.ts', 10, { change: 'created', added: 7 }),
  node('test/helpers.ts', 11),
], [
  imports('src/routes/index.ts', 'src/auth/login.ts'), imports('src/auth/login.ts', 'src/auth/password.ts'), imports('src/auth/login.ts', 'src/auth/sessions.ts'),
  imports('src/auth/sessions.ts', 'src/db/redis.ts'), imports('src/db/redis.ts', 'src/config.ts'), imports('src/auth/login.ts', 'src/middleware/rateLimit.ts'),
  imports('src/api/users.ts', 'src/auth/login.ts', { blind: true }), imports('test/login.test.ts', 'src/auth/login.ts'), imports('test/login.test.ts', 'test/helpers.ts'),
])

/** The test's own `state.get` hook beneath the mod: every read of `graph` answers a graph holding these nodes. */
export const seed = (on: On, ...nodes: FileNode[]) => seedState(on, { graph: graphOf(nodes) })

/** The test's own `state.get` hook beneath the mod: every read of a key in `values` answers its value; every other read passes on. */
export function seedState(on: On, values: Record<string, unknown>) {
  on('state.get', async (_$, e: any, next) => (e.key in values ? ({ value: { value: values[e.key], version: 0 } } as any) : next(e)))
}

/** What the mod wrote to state: every `state.set`, by key (the test `$` has no `state` noun). */
export function writes(on: On) {
  const seen: { key: string; value: unknown }[] = []
  on('state.set', (_$, e: any, next) => (seen.push({ key: e.key, value: e.value }), next(e)))
  return seen
}

/** The file row Buttons, in drawn order: the ones keyed neither `view-*` nor `card-*`. */
export const rowButtons = async (pane: any): Promise<any[]> => (await pane.findAll({ type: 'Button' })).filter((b: any) => !/^(view|card)-/.test(b.key))

/** Picks a file as a person without a mouse does while the graph is shown: in the list, and back. */
export async function pickInList(pane: any, path: string) {
  for (const key of ['view-list', path, 'view-graph']) await pane.press({ key })
}

const text = (el: any): string => (typeof el === 'string' ? el : el.children.map(text).join(''))

/** What the header says of the turn shown: "live", or "turn 1 of 2 · compacted". */
export const turnShown = async (pane: any): Promise<string> => text((await pane.find({ key: 'header' })).children.at(-1).children[0])

/** The card's rows of text, top to bottom, without its keys; null where no card is drawn. */
export async function cardRows(pane: any): Promise<string[] | null> {
  const card = await pane.find({ key: 'card' })
  if (!card) return null
  return (await pane.find({ key: 'card-body' })) ? appCardRows(pane) : card.children.filter((c: any) => c.type === 'Text').map(text)
}

/** What the card says where the surface draws app UI, in the rows the terminal's card has, so that one test reads both. */
async function appCardRows(pane: any): Promise<string[]> {
  const at = (key: string) => pane.find({ key }), [name, folder = ''] = textRows(await at('card-what')), rows = [`${folder}${name}`]
  rows.push(...textRows(await at('card-facts')).map(r => r.replace(/^\S+ /, sign => (/^[●◐◌○!⋯] $/.test(sign) ? '' : sign))))
  const answer = await at('card-answer')
  if (answer) { const [heading, words] = textRows(answer); rows.push(heading!, `  ${words}`) }
  for (const part of (await at('card-body')).children.filter((c: any) => c.props.key.startsWith('card-links-')).flatMap((c: any) => c.children)) {
    const [title] = textRows(part)
    rows.push(title!.replace(/ \d+$/, ''))
    for (const row of part.children.slice(1)) {
      const [words, aside = ''] = textRows(row), parts = aside.split(' · '), folder = parts.at(-1)!.endsWith('/') ? parts.pop()! : ''
      rows.push(`  ${row.type === 'Button' ? `${folder}${words}${parts.filter(Boolean).map(m => ` (${m})`).join('')}` : title === 'Thinking' || /^Thinking \d/.test(title!) ? `${parts[0]}  ${words}${parts[1] ? ` of ${parts[1]}` : ''}` : aside ? `${words}: ${aside}` : words}`)
    }
  }
  return rows
}

/** The keys the card has, in drawn order, and the ones it should have. */
export const cardKeys = async (pane: any): Promise<string[]> => (await pane.findAll({ type: 'Button' })).map((b: any) => b.key).filter((k: string) => k.startsWith('card-'))
export const CARD_KEYS = ['card-m', 'card-w', 'card-o', 'card-x']

/** The rows and columns of the graph the card covers, the last ones included; null where no card floats over it. Where the card is as high as what it holds, they are the ones the pointer layer is told. */
export async function cardCells(pane: any) {
  const over = (await pane.find({ key: 'card-stand' })) && (await pane.find({ type: 'Client' }))?.props.props.card
  if (over) return { left: over.left, top: over.top, right: over.left + over.columns - 1, bottom: over.top + over.rows - 1 }
  const props = (await pane.find({ key: 'card' }))?.props
  return props?.position === 'absolute' ? { left: props.left, top: props.top, right: props.left + props.width - 1, bottom: props.top + props.height - 1 } : null
}

/** Whether the card over the graph covers a cell of the box or tag of the file called `name`; false for one without a place there. */
export async function cardCovers(pane: any, name: string) {
  const raster = await pane.find({ type: 'Raster' }), box = boxOf(decode(raster), raster.props.columns, name), card = await cardCells(pane)
  return !!box && !!card && card.top <= box.bottom && card.bottom >= box.top && card.left <= box.right && card.right >= box.left
}

/** The test's own `state.get` hook beneath the mod: `view` is `graph`, `notes` are seeded, and with `nodes` so is the graph; every other read passes on. */
export function viewGraph(on: On, notes: string[] = [], ...nodes: FileNode[]) {
  const values: Record<string, unknown> = { view: 'graph', ...(notes.length ? { notes } : {}) }
  if (nodes.length) values.graph = graphOf(nodes)
  seedState(on, values)
}

/** The cells of a mounted `Raster`, row-major: its glyph, foreground and background. */
export function decode(raster: any): { char: string; fg: number; bg: number }[] {
  const words = new Uint32Array(Uint8Array.from(atob(raster.props.cells), c => c.charCodeAt(0)).buffer)
  return Array.from({ length: words.length / 3 }, (_, i) => ({ char: String.fromCodePoint(words[i * 3]!), fg: words[i * 3 + 1]!, bg: words[i * 3 + 2]! }))
}

/** The test's own `state.get` hook beneath the mod: `view` is `graph`, and `graph`, `layout` and (when given) `memory` hold these. */
export function viewLaidOut(on: On, nodes: FileNode[], edges: [string, string][], layout: Record<string, { x: number; y: number }>, memory: MemoryNote[] = [], selected: string | null = null) {
  const graph = graphOf(nodes, edges.map(([from, to]) => imports(from, to)))
  const values: Record<string, unknown> = { view: 'graph', graph, layout, ...(memory.length ? { memory } : {}), ...(selected ? { selected } : {}) }
  seedState(on, values)
}

type Decoded = { char: string; fg: number; bg: number }

/** The decoded cells as lines of text, `columns` wide. */
export const lines = (cells: Decoded[], columns: number) => Array.from({ length: cells.length / columns }, (_, r) => cells.slice(r * columns, (r + 1) * columns).map(c => c.char).join(''))

/**
 * The box whose middle row holds `name` after its glyph, filled (`▗▄▖`) or an outline (`╭┄╮`), or the tag (`boxed: false`, one row, from its glyph to the name's end) that does:
 * its rows of text, the cell at `(x, y)` of it, and where it sits.
 */
export function boxOf(cells: Decoded[], columns: number, name: string) {
  const rows = lines(cells, columns)
  const row = rows.findIndex(r => r.includes(` ${name}`))
  if (row < 0) return undefined
  const at = rows[row]!.indexOf(` ${name}`) + 1
  const boxed = '▗╭'.includes(rows[row - 1]?.[at - 4] ?? 'x') && rows[row - 1]?.[at - 2] !== ' ' // a folder's frame has its title there
  const left = boxed ? at - 4 : at - 2
  let right = at + name.length - 1
  if (boxed) for (right = left + 1; !'▖╮'.includes(rows[row - 1]![right]!); right++);
  const top = boxed ? row - 1 : row
  return {
    boxed, left, right, top, bottom: boxed ? row + 1 : row,
    rows: rows.slice(top, boxed ? row + 2 : row + 1).map(r => r.slice(left, right + 1)),
    cell: (x: number, y: number) => cells[(top + y) * columns + left + x]!,
  }
}

/** The rows of the graph that are on the screen, and what the last one says at its end. */
export async function shown(pane: any) {
  const raster = await pane.find({ type: 'Raster' }), { columns } = raster.props, cells = decode(raster), rows = lines(cells, columns)
  return { columns, cells, rows, says: /(?: \+\d+ more in the list(?: ·)?)?(?: ↑ \d+(?: rows?)?(?: ·)?)?(?: ↓ \d+ rows?)? $/.exec(rows.at(-1)!)![0].trim() }
}

type Target = { path: string; left: number; top: number; columns: number; rows: number }
/** The files the pointer layer has under it, each with the cells of the part of its box or tag that is in view. */
export const targets = async (pane: any): Promise<Target[]> => (await pane.find({ type: 'Client' })).props.props.files

/** How many rows of the graph are above the ones that are on the screen, as the last of them says. */
export const rowsAbove = async (pane: any) => Number(/↑ (\d+)/.exec((await shown(pane)).says)?.[1] ?? 0)

/** And how many are below them. */
export const rowsBelow = async (pane: any) => Number(/↓ (\d+)/.exec((await shown(pane)).says)?.[1] ?? 0)

/** Of the files called `names`, those whose tag, or box from its upper side to its lower one, is in the first `rows` rows of the graph that are on the screen; all of them unless told otherwise. */
export async function whole(pane: any, names: string[], rows = Infinity) {
  const { cells, columns } = await shown(pane)
  return names.filter(name => {
    const box = boxOf(cells, columns, name)
    return box && box.bottom < rows && (box.boxed ? /^[▝╰]/.test(box.rows[2] ?? '') : !/^[▝╰]/.test(lines(cells, columns)[box.bottom + 1]?.slice(box.left - 2) ?? ''))
  })
}

/** A cell the pointer layer draws; `char` is a space where it draws only the ground. */
type LayerCell = { char: string; color?: string; bg?: string; bold: boolean; underline: boolean }

/**
 * What the pointer layer draws over the graph: its cells by `x,y`, the last one drawn where two are, so that a cell not in it shows the graph; and of its label the rows of text and where it lies, null without one.
 * Refuses a Box that isn't placed by whole cells, one or a text outside the layer, and a text wider or longer than its Box.
 */
export async function layerDraws(pane: any) {
  const { width, height } = (await pane.find({ type: 'Client' })).props, cells = new Map<string, LayerCell>()
  let label: string[] | null = null, spot: { left: number; top: number; right: number; bottom: number } | null = null
  for (const box of (await pane.drawn({ in: 'pointer' })).children ?? []) {
    const { left, top, width: w, height: h, backgroundColor: ground } = box.props
    for (const n of [left, top, w, h]) if (!Number.isInteger(n)) throw new Error(`not placed by whole cells: ${JSON.stringify(box.props)}`)
    if (left < 0 || top < 0 || left + w > width || top + h > height) throw new Error(`outside ${width} × ${height}: ${JSON.stringify(box.props)}`)
    const rows: LayerCell[][] = Array.from({ length: h }, () => [])
    const write = (el: any, style: any, y: number): number => {
      if (typeof el !== 'string') return el.children.reduce((at: number, c: any) => write(c, { ...style, ...el.props }, at), y)
      for (const char of el) {
        if (char === '\n') { y++; continue }
        if (y >= h || rows[y]!.length + cols(char) > w) throw new Error(`${JSON.stringify(el)} is too long for ${JSON.stringify(box.props)}`)
        const cell = { char, color: style.color, bg: style.backgroundColor ?? ground, bold: !!style.bold, underline: !!style.underline }
        rows[y]!.push(cell, ...(cols(char) > 1 ? [{ ...cell, char: '' }] : []))
      }
      return y
    }
    ;(box.children ?? []).reduce((y: number, line: any) => write(line, {}, y) + 1, 0)
    const blank = { char: ' ', bg: ground, bold: false, underline: false }
    const drawn = rows.map(r => [...r, ...(ground ? Array(w - r.length).fill(blank) : [])] as LayerCell[])
    drawn.forEach((r, y) => r.forEach((c, x) => cells.set(`${left + x},${top + y}`, c)))
    if (box.props.key === 'label') { label = drawn.map(r => r.map(c => c.char).join('')); spot = { left, top, right: left + w - 1, bottom: top + h - 1 } }
  }
  return { cells, size: cells.size, label, spot }
}

/** What each Text whose words match has to say. */
export const texts = async (pane: any, text: RegExp): Promise<string[]> => (await pane.findAll({ type: 'Text', text })).map((t: any) => t.text)
/** The props of each picture. */
export const pictures = async (pane: any): Promise<any[]> => (await pane.findAll({ type: 'Svg' })).map((s: any) => s.props)

/** The rows of text drawn in `el`, top to bottom: every Text that is in no other. */
export function textRows(el: any): string[] {
  if (!el || typeof el === 'string') return []
  return el.type === 'Text' ? [text(el)] : (el.children ?? []).flatMap(textRows)
}

/** Terminal columns of a string: 2 for CJK, fullwidth and emoji, 1 otherwise. Written apart from the code under test, which knows fewer emoji. */
export const cols = (s: string) => [...s].reduce((w, c) => w + (/[ᄀ-ᅟ⺀-꓏가-힣＀-｠]|\p{Emoji_Presentation}/u.test(c) ? 2 : 1), 0)
/** The rows a drawn tree takes in a pane `columns` wide: a Text wraps unless it says it is cut, a row Box is as high as its highest child and may not be wider than the pane, and what floats in it takes none. */
export function height(el: any, columns: number): number {
  if (typeof el === 'string') return 1
  if (el.type === 'Raster') return el.props.rows
  const text = (x: any): string => (typeof x === 'string' ? x : x.type === 'Button' ? `${x.props.hotkey ? `${x.props.hotkey}: ` : ''}${x.children?.map(text).join('') ?? x.props.label}` : x.children.map(text).join(''))
  if (el.type !== 'Box') return /^truncate/.test(el.props?.wrap ?? '') ? 1 : Math.max(1, Math.ceil(cols(text(el)) / columns))
  const border = el.props.borderStyle ? 1 : 0, inside = columns - 2 * (border + (el.props.paddingX ?? 0)) // a frame and a margin take room from what they hold
  const rows = el.children.filter((c: any) => c && c.props?.position !== 'absolute').map((c: any) => height(c, inside))
  if (el.props.flexDirection === 'column') return rows.reduce((a: number, b: number) => a + b, 2 * border)
  expect(el.children.filter(Boolean).reduce((w: number, c: any) => w + cols(text(c)), (el.props.gap ?? 0) * (rows.length - 1))).toBeLessThanOrEqual(inside)
  return Math.max(...rows) + 2 * border
}
