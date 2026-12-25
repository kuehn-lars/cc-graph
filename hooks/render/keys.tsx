// Pure: rows of keys, in the header and on the card. How many rows they take is known before they are drawn, because the graph gets what is left.
import type { Elements } from 'claude-code'
import { fit } from './list'
import { cols } from './width'

/** A Button named `key`, drawn as `x: Close`. */
export type Key = { key: string; hotkey: string; label: string; press: () => Promise<unknown> }

export const KEY_GAP = 2
const HOTKEY_COLUMNS = 3 // a plain Button draws "x: " before its label

/** The keys in their order, as many to a row as `columns` hold; a label wider than the pane is cut. The first row has `taken` columns less, for what stands before its keys. */
export function keyRows(keys: Key[], columns: number, taken = 0): Key[][] {
  const rows: Key[][] = taken ? [[]] : []
  let room = columns - taken
  for (const k of keys) {
    const label = fit(k.label, columns - HOTKEY_COLUMNS), width = HOTKEY_COLUMNS + cols(label)
    if (rows.length && room >= KEY_GAP + width) room -= KEY_GAP + width
    else { rows.push([]); room = columns - width }
    rows.at(-1)!.push({ ...k, label })
  }
  return rows
}

export const buttons = ({ Button }: Pick<Elements['terminal'], 'Button'>, row: Key[]) =>
  row.map(k => <Button plain key={k.key} hotkey={k.hotkey} onPress={k.press}>{k.label}</Button>)
