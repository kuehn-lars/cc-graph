// Pure: rows of keys, in the header, on the card and under the graph. How many rows they take is known before they are drawn, because the graph gets what is left.
import type { Elements } from 'claude-code'
import { TONE } from './palette'
import { cols, cutSegs } from './width'

/** A Button named `key`, drawn as `x: Close`. `isOn`: the one of several that is chosen, drawn as a pill. `isIdle`: it leads nowhere just now, so it is dimmed. `isApart`: the first of a group, with a line before it. */
export type Key = { key: string; hotkey: string; label: string; press: () => Promise<unknown>; isOn?: boolean; isIdle?: boolean; isApart?: boolean }

export const KEY_GAP = 2
const HOTKEY_COLUMNS = 3 // a plain Button draws "x: " before its label

/** A label in at most `columns`, "x: " before it included. */
const cutLabel = (label: string, columns: number) => cutSegs([{ text: label }], columns - HOTKEY_COLUMNS).map(s => s.text).join('')
const pill = (k: Pick<Key, 'label' | 'isOn'>) => (k.isOn ? ` ${k.label} ` : k.label)

/** The keys in their order, as many to a row as `columns` hold; a label wider than the pane is cut. The first row has `taken` columns less, for what stands before its keys. */
export function keyRows(keys: Key[], columns: number, taken = 0): Key[][] {
  const rows: Key[][] = taken ? [[]] : []
  let room = columns - taken
  for (const k of keys) {
    const isOn = k.isOn && HOTKEY_COLUMNS + cols(pill(k)) <= columns
    const label = cutLabel(k.label, columns)
    const width = HOTKEY_COLUMNS + cols(isOn ? pill(k) : label), before = KEY_GAP + (k.isApart ? 1 + KEY_GAP : 0)
    const fits = rows.length > 0 && room >= before + width
    if (fits) room -= before + width
    else { rows.push([]); room = columns - width }
    rows.at(-1)!.push({ ...k, label, isOn, isApart: k.isApart && fits })
  }
  return rows
}

/** The keys with their labels cut so that at least two stand in a row of `columns`: for a place too low for the whole ones. */
export const inPairs = (keys: Key[], columns: number) => keys.map(k => ({ ...k, label: cutLabel(k.label, (columns - KEY_GAP) >> 1) }))

/** `isAwake` false: the pane doesn't have the keyboard, so no key works and all are dimmed. */
export const buttons = ({ Button, Text }: Pick<Elements['terminal'], 'Button' | 'Text'>, row: Key[], isAwake = true) =>
  row.flatMap(k => [
    ...(k.isApart ? [<Text key={`before-${k.key}`} color={TONE.subtle.key}>│</Text>] : []),
    <Button plain key={k.key} hotkey={k.hotkey} label={k.label} dimColor={!isAwake || k.isIdle} onPress={k.press}>
      {k.isOn ? <Text bold color="inverseText" backgroundColor={isAwake ? 'suggestion' : 'inactive'}>{pill(k)}</Text> : k.label}
    </Button>,
  ])
