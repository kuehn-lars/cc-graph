// Pure: the counting every parser shares, so one rule holds everywhere.
export type Hunk = { newStart: number; lines: string[] }

/** F01-R6: the lines of a text. "" has none, and one trailing newline does not start another. */
export const countLines = (s = '') => (s === '' ? 0 : s.split('\n').length - (s.endsWith('\n') ? 1 : 0))

/** The `+` or `-` lines of a patch. */
export const count = (hunks: Hunk[], sign: '+' | '-') => hunks.reduce((n, h) => n + h.lines.filter(l => l[0] === sign).length, 0)

/** F11-R6: the first added or removed line, counted in the new file: a hunk's `newStart` counts the unchanged lines before it. Of lines removed from the end of the file, the last one left; null for an empty patch. */
export function changedLine([first]: Hunk[]): number | null {
  if (!first) return null
  const before = first.lines.findIndex(l => l[0] === '+' || l[0] === '-')
  const last = first.newStart + first.lines.filter(l => l[0] !== '-' && l[0] !== '\\').length - 1 // `\ No newline at end of file` is no line
  return Math.max(1, Math.min(first.newStart + before, last))
}

/** F01-R1: the pane's size estimate. */
export const estimateTokens = (s: string) => Math.ceil(s.length / 4)

/** "1 line", "2 lines". */
export const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`
