import { read, update, type CoreEngineInterface, type Register, type RenderSurface, type StateDollar } from 'claude-code'
import type { FileNode, Graph } from '../types'
import { layout, reshaped } from './layout'
import { emptyGraph, reduce, type Action, type FileAction } from './model'
import type { Commanded } from './model/commanded'
import { together } from './model/batch'
import { evict } from './model/evict'
import { asked, noted, relinked, targetOf, type ImportTarget, type Linked } from './model/imports'
import { loaded, refreshed, sized } from './model/memory'
import { worktreeName } from './model/node'
import { withCapNote, withHiddenNote } from './model/notes'
import { askedFor, layerAfter, unheard, withHover, withKeys, type PointerLayer } from './model/pointerLayer'
import { EMPTY_BLOCK, addChunk, thinkingNote, type Block } from './model/thinking'
import { amended, back, earlierView, emptyTimeline, forward, liveView, withSnapshot, type Ended, type Pressed } from './model/timeline'
import { pendingWhy, settledWhy, stoppedWhy, whyPrompt } from './model/why'
import { editAction, notebookEditAction } from './parse/fileEdited'
import { externalAction, reattachedAction } from './parse/attachment'
import { editorArgs, editorFailure } from './parse/editor'
import { PATHSPECS, importPattern, importersOf, isDoubtful } from './parse/grep'
import { fileQuery } from './parse/imports'
import { readAction } from './parse/fileRead'
import { writeAction } from './parse/fileWritten'
import { mentionAction } from './parse/mention'
import { listed, memoryNote, nestedSize } from './parse/memory'
import { absolute, normalize, worktreeDir, worktreeOf } from './parse/path'
import { postOf, type Act } from './parse/post'
import { searchAction } from './parse/search'
import { shellReads } from './parse/shellReads'
import { moves, namedPaths, removals, stashes, writes } from './parse/shell'
import { linesOf, nameStatusOf, outsideChanges, shellChanges, statusOf, type ShellChange } from './parse/status'
import { cardOf, renderCard, type Facts } from './render/card'
import { MAX_ROWS, PULSE_STEPS, encode, light, paint, type Pulse } from './render/cells'
import { besideCard, bringing, within, type Placed, type Placings } from './render/place'
import { BAND, play, stillPlaying } from './render/motion'
import { POINTER, graphColumns, graphRoom, renderGraph } from './render/graph'
import { withDrawable } from './render/drawable'
import { headerOf, renderHeader } from './render/header'
import type { Key } from './render/keys'
import { renderList } from './render/list'
import { pictureOf, type Pictures } from './render/picture'
import { appCardOf, renderAppCard, type Opened } from './render/appCard'
import { MIN_ROWS, PICTURE_ROWS, POINTER_OFF, shownOn } from './render/shown'
import { summarize } from './render/summary'
import { renderToolbar, toolbarRows } from './render/toolbar'
import { renderPicture } from './render/vector'
import { renderWelcome } from './render/welcome'

const GRAPH = { plugin: 'cc-graph', key: 'graph' } as const
const PANE = 'cc-graph'
const MARGIN_FROM = 56 // the pane's columns from which its text keeps a column free at each side
const TURN = { plugin: 'cc-graph', key: 'turn' } as const
const VIEW = { plugin: 'cc-graph', key: 'view' } as const
const FILL = { plugin: 'cc-graph', key: 'fill' } as const
const SELECTED = { plugin: 'cc-graph', key: 'selected' } as const
const AGENTS = { plugin: 'cc-graph', key: 'agents' } as const
const MEMORY = { plugin: 'cc-graph', key: 'memory' } as const
const NOTES = { plugin: 'cc-graph', key: 'notes' } as const
const LAYOUT = { plugin: 'cc-graph', key: 'layout' } as const
const THINKING = { plugin: 'cc-graph', key: 'thinking' } as const
const WHY = { plugin: 'cc-graph', key: 'why' } as const
const TIMELINE = { plugin: 'cc-graph', key: 'timeline' } as const
const VIEW_TURN = { plugin: 'cc-graph', key: 'viewTurn' } as const
const FIRST_ROW = { plugin: 'cc-graph', key: 'firstRow' } as const

/** Runs what it is given one at a time, in the order it came. One that fails doesn't keep the next from running. */
function oneAtATime() {
  let last: Promise<unknown> = Promise.resolve()
  return <T,>(run: () => Promise<T>): Promise<T> => {
    const mine = last.then(run)
    last = mine.catch(() => {})
    return mine
  }
}

// F13: how many conversations a reset has ended, counted before anything is awaited: what was begun before it finds out that its own is over.
let resets = 0

// F03-R7: every key but `view` back to its empty value; each later feature adds its key here (the scan wants literal refs, so no table).
const resetState = ($: StateDollar) => {
  resets++
  waiting = []
  pickedInList = null
  cards.clear()
  layers.clear() // here and not below: the first write draws the pane anew, and with it what the new conversation offers
  return settle(async () => {
    await update($, GRAPH, () => emptyGraph)
    await update($, TURN, () => 0)
    await update($, SELECTED, () => null)
    await update($, FILL, () => null)
    await update($, AGENTS, () => ({}))
    await update($, MEMORY, () => [])
    await update($, NOTES, () => [])
    await update($, LAYOUT, () => ({}))
    await update($, THINKING, () => []) // F05-R11
    asking = null
    await update($, WHY, () => null)
    await update($, TIMELINE, () => emptyTimeline)
    await update($, VIEW_TURN, () => null)
    await update($, FIRST_ROW, () => null)
    placings.clear()
    pressed = null
    named.clear()
    searched.clear()
    importsOf.clear()
    toLink.clear()
    touched.clear()
    pictures.clear()
    for (const record of playing.values()) record.clear()
    turnCommands.length = 0
  })
}

// F13: what the presses leave for the render. Kept here, because a press may write only `viewTurn`.
let pressed: Pressed | null = null

// The keys that move the view take effect in the order they were pressed: `0` has less to read than a `p` before it, and would be overwritten.
const inOrder = oneAtATime()

/** F13: `p` (`back`) and `n` (`forward`) write `viewTurn` alone; Claude's work keeps landing in the live graph. */
const stepTurn = ($: StateDollar, to: typeof back) => {
  const mine = resets
  return inOrder(async () => {
    const before = await readViewTurn($), next = to(await readTimeline($), before, await readTurn($))
    const live = await readGraph($), layout = await readLayout($)
    if (resets !== mine || next === before) return // a press that leads nowhere moves no box either
    pressed = { left: (before !== null && pressed?.left) || live, live, layout }
    await update($, VIEW_TURN, viewTurn => (resets === mine ? next : viewTurn ?? null))
  })
}

/** F17: a graph as a render drew it in the terminal: on how many rows, the first one in view, the most that can be, where each file is, and the one whose card was open. */
type Scrolled = { rows: number; first: number; last: number; placed: Map<string, Placed>; selected: string | null }
/** Where such a graph is by now, if `first` was written since, so that of two moves at once neither is lost. */
const nowAt = (first: number | null | undefined, { rows, first: before, last, placed, selected }: Scrolled) => within(besideCard(within(first ?? before, last), placed.get(selected ?? ''), rows), last)
/** F17: moves the graph drawn as `at` by `by`, as far as it goes, and on past the places where the card has no room beside its file. */
const scroll = ($: StateDollar, by: number, at: Scrolled) => {
  pickedInList = null
  return update($, FIRST_ROW, first => within(besideCard(within(nowAt(first, at) + by, at.last), at.placed.get(at.selected ?? ''), at.rows, by), at.last))
}
/** F17: moves the graph drawn as `at` where a clicked file's card has no room beside it. That counts as scrolling, so the graph stays there while Claude works. */
async function makeRoom($: StateDollar, path: string, at: Scrolled) {
  const move = (first: number | null | undefined) => besideCard(nowAt(first, at), at.placed.get(path), at.rows), before = await readFirstRow($)
  if (move(before) !== nowAt(before, at)) await update($, FIRST_ROW, first => within(move(first), at.last)) // a click that moves nothing writes nothing
}
/** A page of a graph on `rows` rows: one less, so that no row is skipped. */
const pageOf = (rows: number) => rows - 1

/** `0`. */
const goLive = ($: StateDollar) => inOrder(() => update($, VIEW_TURN, () => null))

/** One line more in the footer; one that is there already isn't said twice. */
const addNote = ($: StateDollar, note: string) => update($, NOTES, ns => ((ns ?? []).includes(note) ? ns ?? [] : [...(ns ?? []), note]))

const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err))
/** Why something was dropped or failed, where only a debug log shows it. */
const debug = ($: Pick<CoreEngineInterface, 'ui'>, what: string, err: unknown) => $.ui.log(`${what}: ${messageOf(err)}`, { to: 'debug' })

const setView = ($: StateDollar, view: 'list' | 'graph') => update($, VIEW, () => view)
/** F08-R10: the view the person picked last; the graph until they pick one. */
const readView = async ($: StateDollar) => (await read($, VIEW)) ?? 'graph'

// F11: the press of `w` whose answer is still wanted, set before anything is awaited, so that a second press finds it. A move, `x` or a reset empties it, and the answer is dropped when it comes.
// `update` runs its function again after another write got in between, so each write of `why` asks there whose turn it is.
let asking: object | null = null

/** `w`, pressed in the pane or in the pointer layer: asks Claude, outside the conversation, why it touched a file. The only model call there is (NFR-S6). */
async function askWhy($: StateDollar & Pick<CoreEngineInterface, 'model' | 'ui'>, file: FileNode) {
  if (asking) return
  const mine = (asking = {})
  try {
    await update($, WHY, now => (asking === mine ? pendingWhy(file.path) : now ?? null))
    if (asking !== mine) return
    let result = null
    try {
      result = await $.model.fork({ prompt: whyPrompt(file) })
    } catch (err) {
      debug($, 'ask why failed', err)
    }
    // No longer pending on this file: a reload put a new copy of the module in place, and that copy has given this answer up.
    if (asking === mine) await update($, WHY, now => (asking === mine && now?.pending && now.path === file.path ? settledWhy(file.path, result) : now ?? null))
  } finally {
    if (asking === mine) asking = null
  }
}

/** Picks a file, or closes the card (null). A side answer belongs to one pick, so a move drops it, there or on its way; the same file picked again is no move. */
async function select($: StateDollar, path: string | null) {
  let before: string | null = null
  hasPicked ||= path !== null
  await update($, SELECTED, now => ((before = now ?? null), path))
  if (before === path) return
  const wasAsking = asking !== null // its first write may not have landed, so `why` can't tell
  asking = null
  if (wasAsking || (await read($, WHY))) await update($, WHY, now => (asking ? now ?? null : null)) // a press since then has `why`
}

// F17: the file picked in the list, until the person goes back to the graph, scrolls it or opens the pane anew.
let pickedInList: string | null = null
/** F17: puts a file in view in the terminal's graph as it was drawn, if that scrolls. It counts as scrolling, so the graph stays there while Claude works. */
type BringIn = (path: string) => Promise<void>

async function pickInList($: StateDollar, path: string, bringIn: BringIn) {
  await select($, path)
  pickedInList = path
  await bringIn(path)
}

/** `g`. Claude's work may have moved a file picked in the list since, so it is brought in once more. */
async function showGraph($: StateDollar, bringIn: BringIn) {
  const path = pickedInList
  pickedInList = null
  if (path !== null && path === (await read($, SELECTED))) await bringIn(path)
  await setView($, 'graph')
}

// F11-R2: the path goes in at the prompt's cursor; the person sends it.
async function mention($: Pick<CoreEngineInterface, 'prompt' | 'ui'>, path: string) {
  const isFilled = await $.prompt.fill({ text: ` @${path} `, mode: 'insert' })
    .then(r => r.isFilled, (err: unknown) => (debug($, 'mention failed', err), false))
  if (!isFilled) $.ui.toast("Couldn't add the file to the prompt.")
}

// F11-R6, R7: `o` runs the person's editor command on the file, at the line of its latest change. The run rejects when the program can't start or is stopped at the timeout.
async function openInEditor($: Pick<CoreEngineInterface, 'process' | 'ui'>, file: FileNode) {
  const failure = await $.process.run(editorArgs(editorCommand, absolute(file.path, cwd, worktreeName(file)), file.line ?? 1), { timeoutMs: 10_000 })
    .then(r => (r.exitCode === 0 ? null : editorFailure(r.stderr, `exit code ${r.exitCode}`)), (err: unknown) => editorFailure(messageOf(err)))
  if (failure !== null) $.ui.toast(`Couldn't open the editor: ${failure}`)
}

/** The keys of the card of `file`. */
const cardKeys = ($: StateDollar & Pick<CoreEngineInterface, 'prompt' | 'process' | 'model' | 'ui'>, file: FileNode): Key[] => [
  { key: 'card-m', hotkey: 'm', label: 'Mention', press: () => mention($, file.path) },
  { key: 'card-w', hotkey: 'w', label: 'Ask why (1 model call)', press: () => askWhy($, file) },
  { key: 'card-o', hotkey: 'o', label: 'Open', press: () => openInEditor($, file) },
  { key: 'card-x', hotkey: 'x', label: 'Close', press: () => select($, null) },
]

// ADR 0004: slow work runs off the hook's return path. Hooks enqueue; one coalesced `$.clock.after` callback drains the queue, one job at a time, and a failing job is dropped, its reason in the debug log. F07 adds its jobs here.
const QUEUE_DELAY_MS = 20
const jobs: { run: () => Promise<void>; conversation: number }[] = []
let conversation = 0 // the `resets` of the job that runs: another number since means that a reset has ended the conversation it was queued in
let draining = false // true from the first enqueue until the queue is empty: a job enqueued meanwhile joins the drain, so jobs never overlap
function enqueue($: Pick<CoreEngineInterface, 'clock' | 'ui'>, job: () => Promise<void>) {
  jobs.push({ run: job, conversation: resets })
  if (draining) return
  draining = true
  $.clock.after(QUEUE_DELAY_MS, async () => {
    for (let next = jobs.shift(); next; next = jobs.shift()) conversation = next.conversation, await next.run().catch((err: unknown) => debug($, 'queued job dropped', err))
    draining = false
  })
}

// F07-R9: a `git` job that fails or runs past its timeout is dropped; the reason goes to the debug log and the footer says so once.
const TIMED_OUT = 'Blind-spot search timed out'
const gitJob = ($: StateDollar & Pick<CoreEngineInterface, 'ui'>, job: () => Promise<void>) => async () => {
  await job().catch(async (err: unknown) => {
    debug($, 'git job dropped', err)
    await addNote($, TIMED_OUT)
  })
}

// F09-R4: at most one layout pass waits in the queue; it reads the graph when it runs, so it lays out the latest. A graph that changed shape while the pass ran (a Read, or /clear) queues the next.
let layoutQueued = false
const queueLayout = ($: StateDollar & Pick<CoreEngineInterface, 'clock' | 'ui'>) => {
  if (layoutQueued) return
  layoutQueued = true
  enqueue($, async () => {
    layoutQueued = false
    const graph = await readGraph($)
    await update($, LAYOUT, previous => layout(previous ?? {}, graph))
    if (reshaped(graph, await readGraph($))) queueLayout($)
  })
}

// F13: the turns that have ended while work they queued is still waiting. What it finds belongs to them, so it goes into what they left as well.
let waiting: (Omit<Ended, 'graph'> & { graph: Graph | null })[] = []
// Reading what a turn leaves, writing its snapshot, landing what a job found and a reset wait for each other: a find that lands in between would be missed, or counted twice.
const settle = oneAtATime()

/** F13: what the turn that ends now leaves. Its marker is queued before anything is awaited, so the jobs ahead of the marker are the ones of this turn and of earlier ones. */
async function turnEnded($: StateDollar & Pick<CoreEngineInterface, 'clock' | 'ui'>) {
  const ended: (typeof waiting)[number] = { turn: 0, at: 0, graph: null }
  waiting.push(ended)
  enqueue($, async () => { waiting = waiting.filter(w => w !== ended) })
  return settle(async () => {
    ended.turn = await readTurn($)
    ended.at = await $.clock.now()
    ended.graph = await readGraph($)
    return ended as Ended
  })
}

/** What a queued job found: into the live graph, and into what each turn left that ended after the job was queued, by that turn's number. */
const land = ($: StateDollar & Pick<CoreEngineInterface, 'clock' | 'ui'>, action: Action | (() => Action)) => settle(async () => {
  if (conversation !== resets) return
  await apply($, action)
  const late = waiting.filter((w): w is Ended => w.graph !== null)
  for (const w of late) w.graph = reduced(w.graph, typeof action === 'function' ? action() : action, w.turn)
  const timeline = await readTimeline($) // a turn whose end a hook beneath holds up isn't in it yet: it brings what it left itself
  if (amended(timeline, late) !== timeline) await update($, TIMELINE, t => amended(t ?? emptyTimeline, late))
})

// F10: where the last pictures put everything, so that no line is worked out again while nothing moves.
const pictures: Pictures = new Map()
// F10: when what the pictures of each surface may still have to play happened: each touched file, and the pane's opening.
const playing = new Map((['desktop', 'vscode', 'mobile'] as const).map((surface): [RenderSurface, Map<string, number>] => [surface, new Map()]))
/** The clock, null where it can't be read: that costs what plays, never a node or the pane. */
const timeOf = ($: Pick<CoreEngineInterface, 'clock'>) => $.clock.now().catch(() => null)

// F09-R27: the size of the raster the terminal's last render drew (null: the list, or nothing), which a blit must carry, and what a move of the graph starts from, with `last` 0 for one that doesn't scroll (F17). Such a render and each pulse take a new `pulses` number, so a render ends the pulse running, and a newer pulse keeps an older one from going on.
let drawn: ({ columns: number } & Scrolled) | null = null
// F17: where the last graphs were placed in the terminal.
const placings: Placings = new Map()
let pulses = 0
const PULSE_MS = 60 // between two frames

// F10: the pointer layer of the last render on each surface that drew one: the pane may be on several at once, and each layer answers for its own.
const layers = new Map<RenderSurface, PointerLayer>()
/** Takes what a layer has become, and draws the pane anew when that changed something: none of it is in `$.state`, so no write does (NFR-P4). */
function layersNow($: Pick<CoreEngineInterface, 'ui'>, surfaces: Iterable<RenderSurface>, become: (layer: PointerLayer) => PointerLayer) {
  let isNew = false
  for (const surface of surfaces) {
    const layer = layers.get(surface), now = layer && become(layer)
    if (now && now !== layer) { layers.set(surface, now); isNew = true }
  }
  if (isNew) redraw($)
}
const redraw = ($: Pick<CoreEngineInterface, 'ui'>) => $.ui.invalidate('ui.render')
/** The keyboard is with the prompt on these surfaces. */
const keysToPrompt = ($: Pick<CoreEngineInterface, 'ui'>, surfaces: Iterable<RenderSurface>) => layersNow($, surfaces, layer => withKeys(layer, false))

// F10: how many times their own size the pictures of a surface are shown, for the app's text size.
const scales = new Map<RenderSurface, number>()

// F10: where the card over the pictures stood in the last render on each surface.
const cards = new Map<RenderSurface, Opened>()
/** What a render drew on a surface, or that it drew none. */
const keep = <T,>(drawn: Map<RenderSurface, T>, surface: RenderSurface, now: T | null) => (now === null ? drawn.delete(surface) : drawn.set(surface, now))
// F10: whether a file was ever picked: from then on nobody has to be told that they can be.
let hasPicked = false

// F10: what each pointer layer was heard doing last. A post brings what came before it along, as one that another overtook is never delivered.
const heard = new Map<string, number>()
/** One act after the other: a key right after a click acts on the file that was clicked. */
const inTurn = oneAtATime()
async function doAct($: StateDollar & Pick<CoreEngineInterface, 'ui'>, surface: RenderSurface, act: Act) {
  const press = askedFor(layers.get(surface), act, (await read($, SELECTED)) ?? null, async path => {
    const at = surface === 'terminal' ? drawn : null
    await select($, path)
    if (at && path !== null) await makeRoom($, path, at)
  })
  if (!press) return
  layersNow($, [surface], layer => withKeys(layer, true))
  const done = press()
  if ('select' in act) return done
  done.catch((err: unknown) => debug($, 'a key of the pointer layer failed', err)) // not awaited: the answer to `w` takes its time
}

// The files whose pulse waits, for one at a time: files touched at once flash at once.
const touched = new Set<string>()
let pulseQueued = false // apart from `touched`, which a reset empties while the job waits: two jobs that each wait for the other would never end
/** The pulse starts once the queue has placed the nodes and looked up their imports. The redraw their write asks for lands after the job returns, not in it, so the pulse waits one more delay, or the redraw wipes it. */
function queuePulse($: StateDollar & Pick<CoreEngineInterface, 'clock' | 'ui'>, paths: string[]) {
  for (const p of paths) touched.add(p)
  if (pulseQueued) return
  pulseQueued = true
  enqueue($, async function start() {
    if (jobs.length) return enqueue($, start) // whatever is queued after it will draw the pane again
    pulseQueued = false
    const mine = [...touched]
    touched.clear()
    if (mine.length) pulse($, 'touch', mine)
  })
}

/** Runs the light over the graph as it is drawn now: one frame made whole, and each step a light on it. A denied blit is ignored. */
function pulse($: StateDollar & Pick<CoreEngineInterface, 'clock' | 'ui'>, kind: Pulse['kind'], paths: string[] = []) {
  $.clock.after(QUEUE_DELAY_MS, async () => {
    const size = drawn
    if (!size) return
    const mine = ++pulses
    // F13: a frame shows the live graph, so it may not land on an earlier turn.
    const isWanted = async () => (await readViewTurn($)) === null && pulses === mine
    if (!(await isWanted())) return
    const { columns, rows } = size
    const scene = paint(liveView(await readGraph($)), await readLayout($), { columns, rows, selected: (await read($, SELECTED)) ?? null, first: await readFirstRow($) }, placings) // anything that changes it draws the pane again, which ends the pulse
    const drawFrame = async (step: number): Promise<void> => {
      if (!(await isWanted())) return // `p` may have been pressed, and the pane drawn, since the last one
      await $.ui.blit({ requestId: PANE, key: 'graph', columns, rows, cells: encode(light(scene, { kind, paths, step })) }).catch(() => ({}))
      if (step < PULSE_STEPS[kind] - 1) $.clock.after(PULSE_MS, () => drawFrame(step + 1))
    }
    await drawFrame(0)
  })
}

const readGraph = async ($: StateDollar) => (await read($, GRAPH)) ?? emptyGraph
// F04-R1, R2: the memory files the summary breakdown lists (never 'full', which costs a request per file). No breakdown, or no answer, no change; a throw here would run the handlers beneath twice (the hook's .catch).
async function refreshMemory($: Pick<CoreEngineInterface, 'state' | 'session'>) {
  const files = (await $.session.usage({ breakdown: 'summary' }).catch(() => undefined))?.context.breakdown?.memoryFiles
  if (files) await update($, MEMORY, notes => refreshed(notes ?? [], listed(files, cwd)))
}

const readMemory = async ($: StateDollar) => (await read($, MEMORY)) ?? []
const readLayout = async ($: StateDollar) => (await read($, LAYOUT)) ?? {}
const readTurn = async ($: StateDollar) => (await read($, TURN)) ?? 0
const readTimeline = async ($: StateDollar) => (await read($, TIMELINE)) ?? emptyTimeline
const readViewTurn = async ($: StateDollar) => (await read($, VIEW_TURN)) ?? null
const readFirstRow = async ($: StateDollar) => (await read($, FIRST_ROW)) ?? null
const readFill = async ($: StateDollar) => (await read($, FILL)) ?? null

// I4: the working directory is kept here; the state contract has no key for it. A reload refills it (session.start fires again).
let cwd = ''
// F15-R4: agent ids already asked for, marked before the list is awaited so parallel calls ask once. A reload asks again, and keeps a name already stored (the list forgets ended agents).
const named = new Set<string>()

// The name is written by its own update, outside the call that writes `graph` (I9). An id the list does not name is "agent".
async function nameAgent($: Pick<CoreEngineInterface, 'state' | 'agent'>, id: string) {
  if (named.has(id)) return
  named.add(id)
  const row = (await $.agent.list().catch(() => [])).find(a => a.id === id)
  await update($, AGENTS, as => ({ ...as, [id]: as?.[id] ?? { id, type: row?.type ?? 'agent', description: row?.description ?? id.slice(0, 8) } }))
}

// F15-R1: an action of a call that names an agent carries its id, and a touched node asks for the agent's name (R4).
async function record($: Pick<CoreEngineInterface, 'state' | 'agent' | 'clock' | 'ui'>, action: FileAction, agentId?: string) {
  await apply($, agentId ? { ...action, agentId } : action)
  if (agentId) await nameAgent($, agentId)
}

// F06-R6: what each file's newest text imports, noted before the graph takes the text in.
const importsOf = new Map<string, ImportTarget[]>()

// I5: the cap is held in the same write, and so are the edges to a file this one opens (F06-R6).
const reduced = (g: Graph | undefined, action: Action, turn: number) => evict(relinked(g ?? emptyGraph, reduce(g, action, turn), importsOf, turn), maxNodes)

// One action -> one update of `graph` (I9). The turn is read first; reducers stay pure.
async function apply($: StateDollar & Pick<CoreEngineInterface, 'clock' | 'ui'>, action: Action | (() => Action)) {
  const turn = await readTurn($)
  const at = await timeOf($)
  let before = emptyGraph, now: string[] = []
  const graph = await update($, GRAPH, g => {
    const after = reduced((before = g ?? emptyGraph), typeof action === 'function' ? action() : action, turn)
    now = Object.values(after.files).filter(n => n.touched > before.seq && n.state !== 'ghost').map(n => n.path)
    if (at !== null) for (const record of playing.values()) play(record, now, at) // before the write, which draws the pane
    return after
  })
  if (reshaped(before, graph)) queueLayout($)
  if (now.length) queuePulse($, now)
  // I5: what could not be evicted is said in the footer. A write of `notes` only when the note changes.
  const files = Object.keys(graph.files).length
  const notes = (await read($, NOTES)) ?? []
  if (withCapNote(notes, files, maxNodes) !== notes) await update($, NOTES, ns => withCapNote(ns ?? [], files, maxNodes))
}

// F15-R9: a change made in a worktree carries its name.
const inWorktree = <A extends FileAction | null>(a: A, path: string): A => {
  const worktree = worktreeOf(path, cwd)
  return a && worktree ? { ...a, worktree } : a
}

// The observed tools: each turns its call and result into one action (F01-R11: the path is the call's own input).
const parsers: Record<'Read' | 'Edit' | 'Write' | 'NotebookEdit' | 'Bash', (e: any, result: any, text?: string, start?: string) => FileAction | null> = {
  Read: (e, r) => readAction(normalize(e.file_path, cwd), e.tool_use_id, r, cwd, importEdges),
  Edit: (e, r) => inWorktree(editAction(normalize(e.file_path, cwd), r, cwd, importEdges), e.file_path),
  Write: (e, r) => inWorktree(writeAction(normalize(e.file_path, cwd), r, cwd, importEdges), e.file_path),
  NotebookEdit: (e, r) => inWorktree(notebookEditAction(normalize(e.notebook_path, cwd), r), e.notebook_path),
  Bash: (e, r, text, start) => together([searchAction(e.command, e.tool_use_id, r, cwd, text, start), ...shellReads(e.command, e.tool_use_id, r, cwd, text, importEdges, start), commandedAction(e.command, start)]), // F02: the hits of a search; F07-R19: the files it prints; R21, R22: what git cannot see
}

// F07-R21: what an `rm` removed last; R22: with no git (`root` null), the files a command writes. Only paths with a node change.
function commandedAction(command: string, start?: string): Commanded | null {
  const deleted = removals(command, cwd, start), edited = root ? [] : writes(command, cwd, start)
  return deleted.length || edited.length ? { type: 'commanded', command, deleted, edited } : null
}

// F07-R7: the main loop's Bash commands this turn, to tell Claude's own edit from an outside one when Claude Code shows it.
const turnCommands: { command: string; named: (path: string) => boolean }[] = []

// F07-R1, R5, R6: what shell commands do to files, from git's status around each Bash call, off the hook's path (R8). `root` is null outside a repository.
let root: string | null = null
type Snap = { status: Map<string, string>; head: string | null }
// F07-R16: one baseline per tree, by folder: the working tree (`cwd`) and each agent worktree.
const bases = new Map<string, Snap>()
const NO_GIT = 'Shell changes need git'
const GIT = { timeoutMs: 5000, env: { GIT_OPTIONAL_LOCKS: '0' } } // NFR-S5: never the index lock
// F07-R14: each status takes `HEAD` with it (none in a repository without commits).
async function status($: Pick<CoreEngineInterface, 'process'>, dir = cwd): Promise<Snap | null> {
  const r = await $.process.run(['git', 'status', '--porcelain=v1', '-z', '--untracked-files=all'], { cwd: dir, ...GIT })
  if (r.exitCode !== 0) return null
  const h = await $.process.run(['git', 'rev-parse', 'HEAD'], { cwd: dir, ...GIT })
  return { status: statusOf(r.stdout), head: h.exitCode === 0 ? h.stdout.trim() : null }
}
async function headDiff($: Pick<CoreEngineInterface, 'process'>, dir: string, from: string, to: string) {
  const r = await $.process.run(['git', 'diff', '--name-status', '-z', '--no-renames', from, to], { cwd: dir, ...GIT })
  return r.exitCode === 0 ? nameStatusOf(r.stdout) : undefined
}
// F07-R23: the lines of a file a command created (against /dev/null), or of a tracked edit the baseline did not hold (against the index), run where git's paths start (`top`: the root, or a worktree's folder).
// The model keeps an untracked edit's count only on a node that is `created`. A failed run counts nothing, and its reason goes to the debug log (R9).
// ponytail: at most 20 counts per call, one git process each; one `git diff --numstat` over all of them if commands that write many files matter.
const MAX_COUNTS = 20
async function withLines($: Pick<CoreEngineInterface, 'process' | 'ui'>, top: string, changes: ShellChange[]) {
  let n = 0
  const out: ShellChange[] = []
  for (const c of changes) {
    if (!c.count || (c.change !== 'created' && c.change !== 'edited') || n++ >= MAX_COUNTS) { out.push(c); continue }
    const against = c.count.untracked ? ['--no-index', '--', '/dev/null'] : ['--']
    const r = await $.process.run(['git', 'diff', '--numstat', ...against, c.count.path], { cwd: top, ...GIT }).catch((err: unknown) => (debug($, 'git count dropped', err), null))
    const lines = r ? linesOf(r.stdout) : null // --no-index exits 1 when the file is not empty
    out.push(lines ? { ...c, ...lines } : c)
  }
  return out
}
// Takes a tree's baseline anew (the working tree's, or a worktree's folder); a failing `git` keeps the old one.
async function rebase($: Pick<CoreEngineInterface, 'process'>, dir = cwd) {
  const now = await status($, dir)
  if (now) bases.set(dir, now)
}
async function findRoot($: StateDollar & Pick<CoreEngineInterface, 'process'>) {
  const r = await $.process.run(['git', 'rev-parse', '--show-toplevel'], { cwd, ...GIT }).catch(() => null)
  root = r?.exitCode === 0 ? r.stdout.trim() : null
  bases.clear()
  if (root) await rebase($)
  else await addNote($, NO_GIT)
}

// F07-R13: Claude's own change goes into the baseline, so a later command that removes the file is seen. One refresh waits at a time; it reads `git` when it runs, so it takes the latest.
// A file under a worktree refreshes that worktree's baseline (R16); a worktree `git` cannot run in is dropped by the queue. ponytail: a Set of folders waiting. A refresh that runs after a command's effects absorbs them (an Edit and a Bash call within one queue delay), so that command's change goes unseen; order refresh and command jobs if it matters.
const refreshQueued = new Set<string>()
function queueRefresh($: StateDollar & Pick<CoreEngineInterface, 'clock' | 'process' | 'ui'>, path: string) {
  const worktree = worktreeOf(path, cwd)
  const dir = worktree ? worktreeDir(worktree, cwd) : cwd
  if (!root || refreshQueued.has(dir)) return
  refreshQueued.add(dir)
  enqueue($, gitJob($, async () => {
    refreshQueued.delete(dir)
    await rebase($, dir)
  }))
}

// F06-R6: the files that exist of those these imports could mean, by their names alone: git lists them, tracked or not, and nothing is read (ADR 0002). Null when it can't say.
// From some hundred names on it lists all files that aren't ignored: that takes git less time, and a command line holds only so much.
const MAX_PATHSPECS = 500
async function existing($: Pick<CoreEngineInterface, 'process'>, importers: Linked['importers']): Promise<Pick<Linked, 'exists' | 'settled'> | null> {
  const query = fileQuery(importers, root!, cwd)
  if (!query?.pathspecs.length) return null
  const r = await $.process.run(['git', 'ls-files', '-z', '-t', '--cached', '--others', '--deleted', ...(query.pathspecs.length > MAX_PATHSPECS ? ['--exclude-standard'] : ['--', ...query.pathspecs])], { cwd: root!, ...GIT })
  if (r.exitCode !== 0) throw new Error(r.stderr || `git ls-files: exit code ${r.exitCode}`)
  return r.isStdoutTruncated ? null : query.answer(r.stdout)
}
/** The same where a failure costs nothing but certainty: the reason goes to the debug log. */
const existingOrNull = ($: Pick<CoreEngineInterface, 'process' | 'ui'>, importers: Linked['importers']) => existing($, importers).catch((err: unknown) => (debug($, 'git ls-files dropped', err), null))

// F06-R6: what the imports of a text lead to, asked of git once for all the files read or changed since the last time. When it can't say, the guesses are all there is.
const toLink = new Set<string>()
let linksQueued = false
function queueLinks($: StateDollar & Pick<CoreEngineInterface, 'clock' | 'process' | 'ui'>, action: FileAction) {
  if (action.type === 'batch') return action.actions.forEach(a => queueLinks($, a))
  if (!('imports' in action) || !action.imports?.length) return
  toLink.add(action.path)
  if (linksQueued) return
  linksQueued = true
  enqueue($, async () => {
    linksQueued = false
    const files = [...toLink]
    toLink.clear()
    if (!root) return // no git; looked up by the job before this one when a file was read right at the start
    const graph = await readGraph($), isOpen = (path: string) => (graph.files[path]?.state ?? 'ghost') !== 'ghost'
    const importers = files.map(from => [from, importsOf.get(from) ?? []] as Linked['importers'][number])
    if (!importers.some(([, imports]) => imports.some(i => !isOpen(targetOf(i, () => true)!)))) return // each leads to an opened file already
    const found = await existingOrNull($, importers), sent = new Set(importers.flatMap(([, imports]) => imports))
    // Read as it lands: a text that came while git was asked may have dropped an import, and has asked for its own.
    await land($, () => ({ type: 'linked', importers: files.map(from => [from, (importsOf.get(from) ?? []).filter(i => sent.has(i))]), ...(found ?? { exists: new Set<string>(), settled: new Set<ImportTarget>() }) }))
  })
}

// F07-R2, R3, R4: the files that import a path Claude changed and were never opened, found by `git grep` and confirmed with F06's rules. `grep` exits 1 when nothing matches.
const searched = new Set<string>() // paths searched this main-loop turn, cleared at `turn.start`
function importersJob($: StateDollar & Pick<CoreEngineInterface, 'process' | 'clock' | 'ui'>, path: string): (() => Promise<void>) | null {
  if (!root || searched.has(path)) return null
  searched.add(path)
  return gitJob($, async () => {
    const r = await $.process.run(['git', 'grep', '-n', '-I', '--untracked', '-E', '-e', importPattern(path), '--', ...PATHSPECS], { cwd: root!, ...GIT })
    const hits = r.exitCode === 0 ? importersOf(r.stdout, path, root!, cwd) : []
    const exists = new Set(isDoubtful(hits, path) ? (await existingOrNull($, hits))?.exists : null).add(path)
    const importers = hits.filter(([, imports]) => imports.some(i => targetOf(i, p => exists.has(p)) === path)).map(([from]) => from)
    if (importers.length) await land($, { type: 'importers', path, importers, onlyBlind: !importEdges })
  })
}

// F07-R6, R14, R16: what one `Bash` call did. An agent's call looks in its worktree first, and in the working tree if `git` cannot run there.
async function shellJob($: StateDollar & Pick<CoreEngineInterface, 'process' | 'clock' | 'ui' | 'agent'>, e: { command: string; agentId?: string }, start?: string) {
  const wt = e.agentId ? worktreeDir(`agent-${e.agentId}`, cwd) : null
  const inWt = wt ? await status($, wt).catch(() => null) : null
  const dir = inWt ? wt! : cwd
  const now = inWt ?? (await status($))
  const before = bases.get(dir) ?? (inWt ? { status: new Map<string, string>(), head: null } : undefined) // a new worktree is clean
  if (!now || !before) return
  const diff = !now.head || before.head === now.head ? undefined : before.head ? await headDiff($, dir, before.head, now.head) : 'first' // F07-R14
  const reverts = !stashes(e.command) && (before.head === now.head || diff !== undefined) // F07-R6: `git stash pop` brings a stashed change back; a failed diff cannot tell a commit
  const moved = moves(e.command, cwd, start) // F07-R17: a mv's new path takes what Claude had of the old one
  const found = shellChanges(before.status, now.status, root!, cwd, diff, namedPaths(e.command, cwd, start), reverts, new Set(writes(e.command, cwd, start))).map(c => (c.change === 'created' && moved.has(c.path) ? { ...c, from: moved.get(c.path) } : c))
  bases.set(dir, now)
  if (conversation !== resets) return // the baseline outlives the conversation the command ran in, what it changed doesn't
  const changes = await withLines($, inWt ? dir : root!, found)
  if (changes.length) await land($, { type: 'shellChanged', command: e.command, changes, ...(inWt ? { worktree: `agent-${e.agentId}` } : {}), ...(e.agentId ? { agentId: e.agentId } : {}) }) // F15-R1
  if (changes.length && e.agentId) await nameAgent($, e.agentId)
  for (const c of changes) if (c.named) await importersJob($, c.path)?.() // F07-R2: a change the command named is Claude's own. Searched here, not queued: the end of the turn (F13) may be waiting right behind this job
}

// F14-R3: the clamped `maxNodes` (I5). The engine already refuses a value outside 20 to 200 (F14-Q1); the clamp is for a build that does not.
let maxNodes = 60
// F06-R12, F14-R2: read once; off means no import is parsed.
let importEdges = true
// F07-R12, F14-R2: read once; off, `root` stays null, so no git job is ever queued, and the list has no Blind spots section. Shell reads need no git.
let blindSpots = true
// F05-R5, F14-R2: read once; off, no `turn.step` hook and no Thinking section.
let captureThinking = true
// F14-R2, R4: read once; empty means the default.
let editorCommand = ''
// F05-R4: the newest notes kept.
const MAX_THINKING = 20

/** F05-R6, R9: the footer's hidden-thinking note on or off; `notes` is written only when that changes. */
async function hiddenNote($: StateDollar, hidden: boolean) {
  const notes = (await read($, NOTES)) ?? []
  if (withHiddenNote(notes, hidden) !== notes) await update($, NOTES, ns => withHiddenNote(ns ?? [], hidden))
}

export const register: Register = (on, options) => {
  maxNodes = Math.min(200, Math.max(20, Number(options.maxNodes ?? 60)))
  importEdges = options.importEdges !== false
  blindSpots = options.blindSpots !== false
  captureThinking = options.captureThinking !== false
  editorCommand = String(options.editorCommand ?? '')

  // F05-R1, R5, R7, R10, F14-R2: off, no hook at all. On, every chunk passes as it came and the stream's result is returned;
  // a stream that rejects or is closed passes that on, and stores nothing. Recording sits in a `try`, so it never costs a chunk.
  // F05-R2, R4, NFR-P2: a main-loop step keeps per block its first 400 code points, its length and whether it is all whitespace; one write of `thinking` after the result.
  if (captureThinking) on('turn.step', async function* ($, e, next) {
    if (e.agentId) return yield* next(e) // F05-R7: a subagent's step is forwarded and costs nothing
    const stream = next(e)
    const blocks = new Map<number, Block>()
    let failed: unknown = null
    for await (const chunk of stream) {
      try {
        if (chunk.kind === 'thinking' && !failed) blocks.set(chunk.index, addChunk(blocks.get(chunk.index) ?? EMPTY_BLOCK, chunk.text))
      } catch (err) {
        failed = err
      }
      yield chunk
    }
    const result = await stream.result
    try {
      if (failed) throw failed
      const note = thinkingNote(blocks.values(), result.toolUses, cwd, await readTurn($), e.index)
      // F05-R6, R9: after a step with thinking chunks, the footer names the setting while no note is held.
      if (blocks.size) {
        const held = note ? await update($, THINKING, ts => [...(ts ?? []), note].slice(-MAX_THINKING)) : await read($, THINKING)
        await hiddenNote($, !held?.length)
      }
    } catch (err) {
      debug($, 'thinking note dropped', err)
    }
    return result
  })
  on('session.start', async ($, e, next) => {
    const out = await next(e)
    cwd = out.cwd
    // F11: a reload while an answer was on its way leaves `why` pending, and no press in this copy waits for it.
    if (!asking && (await read($, WHY))?.pending) await update($, WHY, now => (!asking && now?.pending ? stoppedWhy(now.path) : now ?? null))
    // F13: a reload while an earlier turn is shown: this copy doesn't know what live was when the person left it, so it counts from here.
    if (!pressed && (await readViewTurn($)) !== null) {
      const live = await readGraph($)
      pressed = { left: live, live, layout: await readLayout($) }
    }
    // F05-R5: state outlives the reload that switched capture off, so what it held goes; each key written only if it holds something.
    if (!captureThinking) {
      if ((await read($, THINKING))?.length) await update($, THINKING, () => [])
      await hiddenNote($, false)
    }
    await $.command.register({
      name: 'graph', description: 'Show what Claude read, searched and changed', argumentHint: '[list|graph]', immediate: true,
    })
    await refreshMemory($)
    if (blindSpots) enqueue($, () => findRoot($))
    return out
  }).catch(($, e, next) => next(e))

  on('classic.SessionStart', async ($, e, next) => {
    const out = await next(e)
    if (e.source === 'clear' || e.source === 'resume' || e.source === 'fork') await resetState($)
    return out
  }).catch(($, e, next) => next(e))

  on('turn.start', async ($, e, next) => {
    const out = await next(e)
    if (e.agentId) return out // F15-R10: a subagent's run is no main-loop turn
    await update($, TURN, n => (n ?? 0) + 1)
    searched.clear()
    turnCommands.length = 0
    // F07-R5, R20: what changed between turns is not the next command's doing; it was changed outside Claude.
    if (root) enqueue($, gitJob($, async () => {
      const before = bases.get(cwd)
      await rebase($)
      const now = bases.get(cwd)
      const changes = before && now && now !== before ? outsideChanges(before.status, now.status, root!, cwd) : []
      if (changes.length) await land($, { type: 'outside', changes })
    }))
    return out
  }).catch(($, e, next) => next(e))

  on('tool.call', { tool: /^(Read|Edit|Write|NotebookEdit|Bash)$/ }, async ($, e: any, next) => {
    // F02-R8: where a command starts, read before it runs: the Bash tool keeps a `cd` from one call for the next.
    const start = e.tool === 'Bash' ? await $.session.cwd().then(d => (d === cwd ? undefined : d), () => undefined) : undefined
    const out = await next(e)
    if (e.tool === 'Bash' && !out.deny && !e.agentId) turnCommands.push({ command: e.command, named: namedPaths(e.command, cwd, start) })
    if (!out.deny && !out.isError && out.result) {
      const action = parsers[e.tool as keyof typeof parsers](e, out.result, out.text, start)
      if (action) {
        noted(importsOf, action)
        await record($, root ? asked(action) : action, e.agentId)
        queueLinks($, action)
      }
    }
    if (!out.deny && !out.isError && /^(Edit|Write|NotebookEdit)$/.test(e.tool)) queueRefresh($, e.file_path ?? e.notebook_path)
    const search = !out.deny && !out.isError && /^(Edit|Write)$/.test(e.tool) ? importersJob($, normalize(e.file_path, cwd)) : null // F07-R2
    if (search) enqueue($, search)
    // F07-R6: a command that ran, even one that failed, may have created, deleted or changed files.
    // F07-R18: a call the engine held read-only changed no file.
    if (e.tool === 'Bash' && !out.deny && !out.isReadOnly && root) enqueue($, gitJob($, () => shellJob($, e, start)))
    return out
  }).catch(($, e, next) => next(e))

  on('prompt.mention', async ($, e, next) => {
    const out = await next(e)
    if (!out.deny) {
      const action = mentionAction(normalize(e.path, cwd), e, out.type ?? null)
      if (action) await record($, action, e.agentId)
    }
    return out
  }).catch(($, e, next) => next(e))

  // F13: a main-loop turn is over, however it ended. What a subagent did lands in the main loop's next snapshot. A snapshot is bounded by `maxNodes` and 50 turns, so it is taken here, not queued (ADR 0004).
  on('turn.complete', async ($, e, next) => {
    if (e.agentId) return next(e)
    const mine = resets, ended = await turnEnded($)
    const out = await next(e)
    // Turn 0: a reset came in the middle of the turn.
    if (ended.turn && resets === mine) await settle(() => update($, TIMELINE, t => (resets === mine ? withSnapshot(t ?? emptyTimeline, ended) : t ?? emptyTimeline)))
    return out
  }).catch(($, e, next) => next(e))

  // F03-R4: the window's real fill, stored as reported.
  on('session.measure', async ($, e, next) => {
    const out = await next(e)
    if (e.changed.includes('context')) {
      await update($, FILL, () => ({ tokens: e.context.tokens ?? null, window: e.context.window, percent: e.context.percent ?? null }))
      await refreshMemory($)
    }
    return out
  }).catch(($, e, next) => next(e))

  // F03-R1, R8: a compaction that stands, of the main loop. A subagent's (agentId), a skip and a precompute change nothing.
  on('session.compact', async ($, e, next) => {
    const out = await next(e)
    if (out.messages && !e.agentId && e.trigger !== 'precompute') {
      const keptIds = out.messages.flatMap(m => m.toolUses.map(t => t.tool_use_id))
      await apply($, { type: 'compacted', keptIds, trigger: e.trigger, tokensBefore: out.tokensBefore ?? null, tokensAfter: out.tokensAfter ?? null })
    }
    return out
  }).catch(($, e, next) => next(e))

  // F03-R3: a file Claude Code re-attached after a compaction. The reducer skips every node but a compacted one.
  on('prompt.attachment', { type: 'file' }, async ($, e, next) => {
    const out = await next(e)
    const action = e.agentId ? null : reattachedAction(e.text, cwd)
    if (action) await apply($, action)
    return out
  }).catch(($, e, next) => next(e))

  // F07-R7: a main-loop file changed outside Claude that Claude Code showed it. Not a blind spot. Needs no git.
  on('prompt.attachment', { type: 'edited_text_file' }, async ($, e, next) => {
    const out = await next(e)
    const action = e.agentId ? null : externalAction(e.text, cwd)
    const own = action?.path ? turnCommands.findLast(c => c.named(action.path!)) : undefined
    if (own) await apply($, { type: 'commanded', command: own.command, deleted: [], edited: [action!.path!] }) // Claude's own edit, shown back to it
    else if (action) await apply($, action)
    return out
  }).catch(($, e, next) => next(e))

  // F04-R3: a memory file Claude Code loads, noted at once. Its size waits for the usage breakdown (ticket 03).
  on('classic.InstructionsLoaded', async ($, e, next) => {
    const out = await next(e)
    await update($, MEMORY, notes => loaded(notes ?? [], memoryNote(e, cwd)))
    return out
  }).catch(($, e, next) => next(e))

  // F04-R6: the size of a nested file, from the text Claude Code put in the window. A subagent's attachment (agentId) is not the main loop's.
  on('prompt.attachment', { type: 'nested_memory' }, async ($, e, next) => {
    const out = await next(e)
    const size = e.agentId ? null : nestedSize(e.text, cwd)
    if (size) await update($, MEMORY, notes => sized(notes ?? [], size.path, size.tokens))
    return out
  }).catch(($, e, next) => next(e))

  on('command.run', { command: 'graph' }, async ($, e) => {
    const arg = e.args.trim()
    if (arg === 'list' || arg === 'graph') await setView($, arg) // F08-R2: also where nothing draws
    // F08-R4 / NFR-C3: where nothing draws, answer in text and open nothing.
    if ((await $.session.surfaces()).length === 0) return { text: summarize(await readGraph($), await readFill($)) }
    pickedInList = null
    await update($, FIRST_ROW, () => null) // F17: opened anew, a graph that scrolls shows the file Claude is on
    const since = await timeOf($)
    if (since !== null) for (const record of playing.values()) play(record, [BAND], since) // before the pane is first drawn
    const opened = await $.ui.open({ id: PANE, title: 'CC Graph', focus: true, closeOnEscape: true, columns: 72, rows: 34 }) // rows: a pane above the prompt is a third of the terminal else, too short for the graph
    if (!opened.isPlaced) $.ui.toast(`CC Graph is waiting for room: ${opened.reason}`)
    else enqueue($, async () => pulse($, 'open')) // F09-R27
    return { text: 'CC Graph opened. Esc closes it.' }
  }).catch(($, e, next) => next(e))

  // F10: the prompt has the keyboard when Enter is pressed in it, and when a button is clicked. Both are true as they are heard, whatever comes of them, and what comes of them takes its time: the settings hooks of a prompt, the answer to `w`. So neither is awaited.
  // A prompt may start its turn much later, and one of another origin was no key pressed here.
  on('prompt.submit', { origin: { kind: 'composer' } }, async ($, e, next) => {
    const out = next(e)
    keysToPrompt($, layers.keys())
    return out
  }).catch(($, e, next) => next(e))
  on('ui.press', { requestId: PANE }, async ($, e, next) => {
    const out = next(e)
    keysToPrompt($, [e.surface])
    return out
  }).catch(($, e, next) => next(e))

  // F17: a graph that scrolls moves its own rows, under a header that stays. Claude Code scrolls the list, and a pane whose tree is higher than its body, as the desktop app's can be.
  on('ui.scroll', { component: 'Pane', requestId: PANE }, async ($, e, next) => {
    if (!drawn?.last || e.contentRows > e.bodyRows) return next(e)
    // Without a pointer it was a key, which asks for the rows of the whole pane.
    await scroll($, e.pointer ? e.by : Math.sign(e.by) * Math.min(Math.abs(e.by), pageOf(drawn.rows)), drawn)
    return {}
  }).catch(($, e, next) => next(e))

  // F10: a click on the graph, or a key pressed after one. A key does what its button in the pane does.
  on('ui.message', { requestId: PANE, element: POINTER }, async ($, e, next) => {
    const out = await next(e)
    const post = postOf(e.data)
    if (!post) return out
    const { hover, scale } = post
    if (scale !== undefined && scale !== (scales.get(e.surface) ?? 1)) { scales.set(e.surface, scale); redraw($) }
    if (hover !== undefined) layersNow($, [e.surface], layer => withHover(layer, hover)) // a pointer at rest doesn't have the keyboard
    for (const act of unheard(heard, post)) void inTurn(() => doAct($, e.surface, act)).catch((err: unknown) => debug($, 'a post of the pointer layer failed', err))
    return out
  }).catch(($, e, next) => next(e))

  // F10-AC3: Claude Code draws the pane again after this, then without the layer.
  on('ui.fault', { requestId: PANE, element: POINTER }, async ($, e, next) => {
    const out = await next(e)
    debug($, `the pointer layer failed (${e.phase})`, e.reason)
    await addNote($, POINTER_OFF)
    return out
  }).catch(($, e, next) => next(e))

  // NFR-R4: only this plugin's pane. Reads state, never writes.
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    if (e.surface === 'terminal') pulses++
    const table = withDrawable($.ui.resolve(e))
    const { Box } = table
    const notes = (await read($, NOTES)) ?? []
    const selected = (await read($, SELECTED)) ?? null
    const live = await readGraph($), viewTurn = await readViewTurn($)
    // F13: the timeline and the turn are read only for an earlier turn: at live, a write of theirs would draw the pane again and end its pulse.
    const view = viewTurn === null ? liveView(live) : earlierView(await readTimeline($), viewTurn, await readTurn($), live, pressed)
    const fill = view.earlier ? null : await readFill($) // the window has no history, and today's figure beside an earlier turn's files would mislead
    // Read only where it is drawn: a graph that read it without a card would be drawn again after each step, and end its pulse.
    const readThinking = async () => (captureThinking ? (await read($, THINKING)) ?? [] : null)
    const margin = e.props.bodyColumns >= MARGIN_FROM ? 1 : 0, columns = e.props.bodyColumns - 2 * margin
    const file = selected === null ? undefined : view.graph.files[selected]
    const card: Facts | null = file ? {
      graph: view.graph, file, agents: (await read($, AGENTS)) ?? {}, thinking: (await readThinking()) ?? [], why: (await read($, WHY)) ?? null, columns,
      keys: cardKeys($, file),
    } : null
    // F08-R10: the renderer follows the table (Raster on terminal: F09, else Svg: F10, else the list), then `view`.
    const vector = e.surface !== 'terminal' && 'Svg' in table ? table : null
    const raster = e.surface === 'terminal' && 'Raster' in table ? table : null
    const hasGraph = vector !== null || raster !== null, wanted = hasGraph ? await readView($) : 'list'
    const { bodyColumns, scroll: { bodyRows } } = e.props, isGrid = e.surface === 'terminal', isFocused = e.props.isFocused !== false
    const [isLive, isFirst] = [view.earlier === null, view.earlier?.turn === 1 || view.earlier?.isEarliest]
    const bringIn: BringIn = async path => {
      const to = raster && bringing(path, view, layout, graphColumns(bodyColumns), Math.max(room.rows, MIN_ROWS), MAX_ROWS, placings)
      if (to) await update($, FIRST_ROW, first => to(first ?? null))
    }
    const viewKeys: Key[] = [
      { key: 'view-graph', hotkey: 'g', label: 'Graph', press: () => showGraph($, bringIn), isOn: wanted === 'graph', isIdle: !hasGraph },
      { key: 'view-list', hotkey: 'l', label: 'List', press: () => setView($, 'list'), isOn: wanted === 'list' },
      { key: 'view-back', hotkey: 'p', label: 'Back', press: () => stepTurn($, back), isIdle: isFirst, isApart: true },
      { key: 'view-forward', hotkey: 'n', label: 'Forward', press: () => stepTurn($, forward), isIdle: isLive },
      { key: 'view-live', hotkey: '0', label: 'Live', press: () => goLive($), isIdle: isLive },
    ]
    const header = isGrid ? headerOf(viewKeys, view.earlier, columns) : null
    const room = graphRoom(bodyRows, header?.rows ?? toolbarRows(columns), notes)
    const { draws, hasPointer, mayPlay, hint, warning } = shownOn({
      surface: e.surface, graph: raster ? 'raster' : vector ? 'pictures' : null, hasClient: 'Client' in table, isFullscreen: e.viewport?.isFullscreen === true, columns, rows: room.rows,
      view: wanted, hasFiles: Object.keys(view.graph.files).length > 0, isEarlier: view.earlier !== null, hasPicked: hasPicked || selected !== null, notes,
    })
    const layout = view.layout ?? (await readLayout($))
    const size = draws === 'raster' ? { columns: graphColumns(bodyColumns), rows: room.rows } : null
    const scale = scales.get(e.surface) ?? 1
    const picture = draws === 'pictures' ? pictureOf(view, layout, graphColumns(bodyColumns), Math.max(room.rows, PICTURE_ROWS), pictures, scale) : null
    const scene = size && paint(view, layout, { ...size, selected, first: await readFirstRow($) }, placings)
    if (isGrid) drawn = size && scene && { ...size, first: scene.first, last: scene.last, placed: scene.placed, selected }
    // F17: after a click the pointer layer has the keyboard, and Claude Code raises no `ui.scroll` for a page key.
    const at = drawn
    const pageKeys = scene?.last && at ? ([['pageup', -1], ['pagedown', 1]] as const).map(([key, way]) => [key, () => scroll($, way * pageOf(at.rows), at)] as const) : []
    const record = playing.get(e.surface)
    if (!mayPlay) record?.clear()
    const under = scene?.boxes ?? picture?.placed
    const layer = under && hasPointer ? layerAfter(layers.get(e.surface), {
      files: new Set(under.keys()), presses: new Map([...viewKeys.map(k => [k.hotkey, k.press] as const), ...pageKeys]), tellsKeys: isGrid,
      cardPress: (path, key) => { const file = view.graph.files[path]; return file && cardKeys($, file).find(k => k.hotkey === key)?.press },
    }, isFocused) : null
    keep(layers, e.surface, layer)
    const isInLayer = !!layer?.hasKeys, isAwake = !isGrid || isFocused || isInLayer // elsewhere the keys are buttons to click
    const pick = (path: string) => select($, path), shared = { fill, memory: await readMemory($), notes, columns, selected, showBlind: blindSpots, isAwake }
    const stage = vector && picture && renderPicture(vector, {
      view, picture, card, opened: cards.get(e.surface) ?? null, select: pick, selected, hasPointer, scale, notes, margin, showBlind: blindSpots, hovered: layer?.hovered ?? null, playing: record?.size ? stillPlaying(record, (await timeOf($)) ?? Infinity) : new Map(),
    })
    keep(cards, e.surface, stage ? stage.opened : null)
    return (
      <Box flexDirection="column">
        <Box key="top" flexDirection="column" paddingX={margin}>
          {header ? renderHeader(table, header, columns, { isAwake, isInLayer })
            : renderToolbar(table, { keys: viewKeys, earlier: view.earlier, turn: await readTurn($), graph: view.graph, fill, showBlind: blindSpots, hint, columns })}
          {card && draws === 'list' && (isGrid ? renderCard(table, cardOf(card), isAwake) : renderAppCard(table, appCardOf(card, Infinity), pick))}
        </Box>
        {raster && scene ? renderGraph(raster, { ...shared, graph: view.graph, scene, margin, room, card, hasPointer })
          : stage ? stage.tree
          : vector && draws === 'welcome' ? renderWelcome(vector, { isEarlier: view.earlier !== null, canPoint: hasPointer, rows: room.rows }, pictures)
          : <Box key="list" paddingX={margin}>{renderList(table, { ...shared, graph: view.graph, select: path => pickInList($, path, bringIn), thinking: await readThinking(), warning, isGrid })}</Box>}
      </Box>
    )
  })
}
