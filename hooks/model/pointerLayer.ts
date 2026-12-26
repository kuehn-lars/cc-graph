// Pure: the pointer layer as the pane drew it last (F10): what its posts may ask for, and whether it has the keyboard.
import type { Post } from '../parse/post'

type Press = () => Promise<unknown>
/** `files`: the ones drawn under it. `presses`: what the pane's keys do, by their hotkey. `hovered`: the file under the pointer, whose import lines the second picture lights. */
export type PointerLayer = { files: Set<string>; presses: Map<string, Press>; hasKeys: boolean; hovered: string | null }

/**
 * The layer the pane draws now, after the one `before`, null where there was none. It has the keyboard only while the pane says that it hasn't (`isFocused`), and since a post of its own.
 * Escape gives the keyboard back to the prompt and tells nobody, so the next sign of that counts (see `withKeys`); a pane that takes the keyboard, or draws no layer, ends it here.
 */
export const layerAfter = (before: PointerLayer | null, drawn: Pick<PointerLayer, 'files' | 'presses'>, isFocused: boolean): PointerLayer =>
  ({ ...drawn, hasKeys: !isFocused && !!before?.hasKeys, hovered: before?.hovered && drawn.files.has(before.hovered) ? before.hovered : null })

/** The layer with the pointer on the file a post names: the same object where that changes nothing, or names a file that isn't drawn under it. */
export const withHover = (layer: PointerLayer | null, path: string | null) =>
  (layer && layer.hovered !== path && (path === null || layer.files.has(path)) ? { ...layer, hovered: path } : layer)

/** The layer once something says who has the keyboard: the same object where that is known already. */
export const withKeys = (layer: PointerLayer | null, hasKeys: boolean) => (layer && layer.hasKeys !== hasKeys ? { ...layer, hasKeys } : layer)

/** What a post asks for; undefined for anything the pane doesn't offer just now. */
export const askedFor = (layer: PointerLayer | null, post: Post | null, select: (path: string | null) => Promise<unknown>): Press | undefined =>
  !post || !layer || 'hover' in post ? undefined
    : 'key' in post ? layer.presses.get(post.key)
      : post.select === null || layer.files.has(post.select) ? () => select(post.select) : undefined
