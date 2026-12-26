// Pure: texts as Claude Code draws them. It refuses a whole pane for one control character in a text, a label or a summary, and a file name, a command or Claude's thinking may hold any.
import type { Elements } from 'claude-code'
import { cols } from './width'

// Control characters, halves of a surrogate pair, and the marks that turn the direction of what follows, with which a name can pass for another.
const ODD = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]|\p{Surrogate}/gu
/** `s` with "�" for each character that can't be drawn and a space for one that breaks a line: as many characters as before, so what was measured fits. */
export const drawable = (s: string) => s.replace(ODD, c => (/\s/.test(c) ? ' ' : '�'))

type Drawn = { children?: unknown; label?: unknown; alt?: unknown }
const clean = (v: unknown): unknown => (typeof v === 'string' ? drawable(v) : Array.isArray(v) ? v.map(clean) : v)

/** The table with every text made drawable that goes into one of its elements. All that this mod draws goes through here, but the markup of the pictures and the cells of a Raster. */
export function withDrawable<T extends Partial<Pick<Elements['desktop'], 'Text' | 'Button' | 'Svg'>>>(table: T): T {
  const through = <P,>(element: (props: P) => unknown) => (props: P & Drawn) => element({
    ...props, children: clean(props.children), ...('label' in props && { label: clean(props.label) }), ...('alt' in props && { alt: clean(props.alt) }),
  })
  const out: Record<string, unknown> = { ...table }
  for (const name of ['Text', 'Button', 'Svg'] as const) if (table[name]) out[name] = through(table[name] as (props: object) => unknown)
  return out as T
}

/** A character as a cell of a Raster takes it: one column wide and one code unit long, "?" for any other. */
export const cellChar = (c: string) => (c >= ' ' && c <= '~' ? c : cols(c) === 1 && c.length === 1 && c === drawable(c) && c !== '\u00ad' && c !== '\ufeff' ? c : '?')
