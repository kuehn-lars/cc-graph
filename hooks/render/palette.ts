// Pure: what the views draw a node with: its glyph, Claude Code's colours, its change word, and which node is now.
import type { Change, FileNode, Graph, NodeState } from '../../types'

// docs/data-model.md: the glyph of each state, in the list and in the graph's boxes. No state is told by color alone (NFR-A1).
export const GLYPH: Record<NodeState, string> = { read: '●', partial: '◐', search: '◌', compacted: '○', unread: '!', ghost: '⋯' }

/** A theme key for a `Text`, and its value in Claude Code's dark theme for a `Raster` cell. */
export type Tone = { key: string; rgb: number }

/**
 * F09-R29: Claude Code's own colours, by theme key. A `Text` names the key, so it follows the person's theme; a `Raster` cell takes a raw colour, so it paints the key's value in Claude Code's dark theme.
 */
const tone = (key: string, rgb: number): Tone => ({ key, rgb })
/** A Raster's colour as a `Text` takes it. */
export const hex = (rgb: number) => `#${rgb.toString(16).padStart(6, '0')}`
export const TONE = {
  claude: tone('claude', 0xd77757), inContext: tone('suggestion', 0xb1b9f9), search: tone('planMode', 0x48968c),
  inactive: tone('inactive', 0x999999), border: tone('promptBorder', 0x888888), subtle: tone('subtle', 0x505050), wire: tone('subtle', 0x6c7086), title: tone('text', 0xc8c8d0), text: tone('text', 0xffffff),
  edited: tone('warning', 0xffc107), created: tone('success', 0x4eba65), blind: tone('error', 0xff6b80),
}

/** `0x01000000`: a Raster's word for the terminal's own color. */
export const DEFAULT = 0x01000000

/** `a` with `part` (0 to 1) of `b`, in 8 steps: a Raster paints 1,024 pairs of colours at once. */
export function mix(a: number, b: number, part: number) {
  const k = Math.round(Math.min(1, Math.max(0, part)) * 8) / 8
  const channel = (s: number) => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k) << s
  return channel(16) | channel(8) | channel(0)
}

/** A ground in its own hue, brighter: the box under the pointer (F10). */
export const brighter = (c: number) => [16, 8, 0].reduce((out, s) => out | (Math.min(255, Math.round(((c >> s) & 255) * 1.4)) << s), 0)

/** F09-R24: the name of a file that is in context: bright on the fill of its box, in a light terminal as in a dark one. */
export const NAME = 0xffffff

/** F09-R24: what a box is filled with: a file in context by its state, one that changed by its change, the focus in Claude's colour. Dark enough for `NAME`. */
export const FILL = { read: 0x343a63, partial: 0x2b2f4a, search: 0x1f4541, edited: 0x5a4710, created: 0x1f5130, deleted: 0x5c2430, external: 0x444444, blind: 0x5c2430, focus: 0x8a4a33 }

/** The colour of each state's glyph and size bar (F09-R24). */
export const STATE_TONE: Record<NodeState, Tone> = { read: TONE.inContext, partial: TONE.inContext, search: TONE.search, compacted: TONE.inactive, unread: TONE.inactive, ghost: TONE.inactive }

/** The colour of each change: its box's border and its word (F09-R24). */
export const CHANGE_TONE: Record<Change, Tone> = { edited: TONE.edited, created: TONE.created, deleted: TONE.blind, external: TONE.inactive, blind: TONE.blind }

/** F09-R24: a solid box: the states that are in context (by state alone; `inContext` of the model also asks for the main loop). */
export const solid = (s: NodeState) => s === 'read' || s === 'partial' || s === 'search'

/** The files Claude touched, the newest touch first; a ghost is none. */
export const touchedFiles = (graph: Graph) => Object.values(graph.files).filter(n => n.state !== 'ghost').sort((a, b) => b.touched - a.touched)
/** F09-R18: the now node, the one touched last. */
export const nowNode = (graph: Graph): FileNode | null => touchedFiles(graph)[0] ?? null

/** F09-R24: what a change says, in its colours: an edit's added lines in the created colour and its removed lines in the deleted one, as a diff does; every other change in its own. */
export function changeParts(n: FileNode): [string, Tone][] {
  switch (n.change) {
    case 'edited': return !n.added && !n.removed ? [['edited', TONE.edited]] : [[`+${n.added}`, TONE.created], [' ', TONE.text], [`−${n.removed}`, TONE.blind]]
    case 'created': return [[n.added ? `+${n.added} new` : 'new', TONE.created]] // F07-R23: a binary file a command created has no counted lines
    case 'deleted': return [['deleted', TONE.blind]]
    case 'external': return [['changed', TONE.inactive]]
    case 'blind': return [['changed unseen', TONE.blind]]
    default: return []
  }
}
