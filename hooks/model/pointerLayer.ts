// Pure: the pointer layer as the pane drew it last (F10): what its posts may ask for, and whether it has the keyboard.
import type { Act } from '../parse/post'

type Press = () => Promise<unknown>
/**
 * `files`: the ones drawn under it. `presses`: what the keys of the header do, by their hotkey; `cardPress` what a key does on the card of a file, whether that card is drawn yet or not.
 * `hovered`: the file under the pointer, whose import lines the second picture lights. `tellsKeys`: the pane says who has the keyboard; where its keys are buttons to click nothing of it depends on that.
 */
export type PointerLayer = { files: Set<string>; presses: Map<string, Press>; cardPress: (path: string, key: string) => Press | undefined; tellsKeys: boolean; hasKeys: boolean; hovered: string | null }

/**
 * The layer the pane draws now, after the one `before`, null where there was none. It has the keyboard only while the pane says that it hasn't (`isFocused`), and since a post of its own.
 * Escape gives the keyboard back to the prompt and tells nobody, so the next sign of that counts (see `withKeys`); a pane that takes the keyboard, or draws no layer, ends it here.
 */
export const layerAfter = (before: PointerLayer | null, drawn: Omit<PointerLayer, 'hasKeys' | 'hovered'>, isFocused: boolean): PointerLayer =>
  ({ ...drawn, hasKeys: !isFocused && !!before?.hasKeys, hovered: before?.hovered && drawn.files.has(before.hovered) ? before.hovered : null })

/** The layer with the pointer on the file a post names: the same object where that changes nothing, or names a file that isn't drawn under it. */
export const withHover = (layer: PointerLayer | null, path: string | null) =>
  (layer && layer.hovered !== path && (path === null || layer.files.has(path)) ? { ...layer, hovered: path } : layer)

/** The layer once something says who has the keyboard: the same object where that is known already, or changes nothing. */
export const withKeys = (layer: PointerLayer | null, hasKeys: boolean) => (layer?.tellsKeys && layer.hasKeys !== hasKeys ? { ...layer, hasKeys } : layer)

/** What an act asks for, with the file `selected` as it is then and not as the pane drew it last: a key right after a click means the file that was clicked. Undefined for anything the pane doesn't offer. */
export const askedFor = (layer: PointerLayer | null, act: Act, selected: string | null, select: (path: string | null) => Promise<unknown>): Press | undefined =>
  !layer ? undefined
    : 'key' in act ? layer.presses.get(act.key) ?? (selected === null ? undefined : layer.cardPress(selected, act.key))
      : act.select === null || layer.files.has(act.select) ? () => select(act.select) : undefined
