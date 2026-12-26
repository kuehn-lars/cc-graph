// Pure: how much room a string takes: in columns of the terminal, and in pixels of the desktop app's font.
// ponytail: wide = CJK, Hangul, fullwidth forms, emoji blocks and what is drawn as an emoji, by itself (✅) or by the selector U+FE0F after it (⚠️), but for the letters of a flag, one column each; zero = combining marks and joiners. No full East Asian Width table; add one if a path shows a gap.
const WIDE = /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹯＀-｠￠-￦\u{1f300}-\u{1f64f}\u{1f900}-\u{1f9ff}\u{20000}-\u{3fffd}]|(?![\u{1f1e6}-\u{1f1ff}])\p{Emoji_Presentation}|[^]\ufe0f/u
const ZERO = /[̀-ͯ​-‏︀-️\u20d0-\u20f0]/

/** The characters of `s`, each with the emoji selector that follows it. */
const charsOf = (s: string): string[] => s.match(/[^]\ufe0f?/gu) ?? []

export const cols = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s.length : charsOf(s).reduce((w, c) => w + (WIDE.test(c) ? 2 : ZERO.test(c) ? 0 : 1), 0)) // printable ASCII: one column each

/** The longest end of `s` that takes at most `max` columns. */
export function tail(s: string, max: number) {
  const chars = charsOf(s)
  let i = chars.length
  for (let w = 0; i > 0 && (w += cols(chars[i - 1]!)) <= max; i--);
  return chars.slice(i).join('')
}

/** A column and a row of the pane in the desktop app, in CSS pixels (measured there, F10). */
export const COLUMN_PX = 8.8, ROW_PX = 20

// ponytail: the width of a letter in the app's font by its class, as nothing can measure it; too wide rather than too narrow.
const letterWidth = (c: string) => (/[ilj.,:;'|!]/.test(c) ? 0.27 : /[frt()\-/ ]/.test(c) ? 0.36 : /[mwMW@]/.test(c) ? 0.86 : cols(c) > 1 ? 1.2 : /[A-Z≈+−]/.test(c) ? 0.67 : 0.56)
const LETTERS = Object.fromEntries(Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).map(c => [c, letterWidth(c)])) // once: a picture asks for thousands
export function textWidth(s: string, size: number, isBold = false) {
  let w = 0
  for (const c of s) w += LETTERS[c] ?? letterWidth(c)
  return w * size * (isBold ? 1.05 : 1)
}
/** `s` in at most `room` pixels, its end cut off and closed by "…". */
export function cut(s: string, size: number, room: number, isBold = false) {
  if (textWidth(s, size, isBold) <= room) return s
  const chars = [...s]
  while (chars.length > 1 && textWidth(`${chars.join('')}…`, size, isBold) > room) chars.pop()
  return `${chars.join('')}…`
}

/** A run of a line in one colour (a theme key, `undefined` for the text colour), on `bg`, dimmed, bold or underlined. */
export type Seg = { text: string; color?: string; bg?: string; dim?: boolean; bold?: boolean; underline?: boolean }
export const dim = (text: string): Seg => ({ text, dim: true })
/** The pixels a line takes in the app's own text size. */
export const segWidth = (segs: Seg[], size = 14) => segs.reduce((w, s) => w + textWidth(s.text, size, s.bold), 0)
export const segCols = (segs: Seg[]) => segs.reduce((w, s) => w + cols(s.text), 0)

/** F09-R21: the segments of a line cut from its end to `columns` and closed by a dimmed "…"; a memory path may hold wide characters, so each counts its columns. */
export function cutSegs(segs: Seg[], columns: number): Seg[] {
  if (segCols(segs) <= columns) return segs
  const out: Seg[] = []
  let room = columns - 1
  for (const s of segs) {
    let text = ''
    for (const c of charsOf(s.text)) if ((room -= cols(c)) >= 0) text += c; else break
    if (text) out.push({ ...s, text })
    if (room <= 0) break
  }
  return [...out, { text: '…', dim: true }]
}

/** A text of any length as lines of at most `columns`, so that the rows it takes are known before it is drawn: broken at a space where the line has one, else inside the word. A newline or a tab counts as a space. */
export function wrapSegs(segs: Seg[], columns: number): Seg[][] {
  const chars = segs.flatMap(s => charsOf(s.text.replace(/\s/g, ' ')).map(text => ({ ...s, text })))
  const lines: Seg[][] = []
  for (let start = 0; start < chars.length;) {
    let end = start, space = -1
    for (let w = 0; end < chars.length && (w += cols(chars[end]!.text)) <= columns; end++) if (chars[end]!.text === ' ') space = end
    if (end < chars.length && chars[end]!.text !== ' ' && space > start) end = space
    end = Math.max(end, start + 1) // a pane narrower than one character still gets on
    const line: Seg[] = []
    for (const c of chars.slice(start, end)) {
      const last = line.at(-1)
      if (last && last.color === c.color && last.bg === c.bg && last.dim === c.dim && last.bold === c.bold) last.text += c.text
      else line.push({ ...c })
    }
    lines.push(line)
    for (start = end; chars[start]?.text === ' ';) start++
  }
  return lines
}
