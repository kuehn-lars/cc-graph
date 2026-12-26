// Pure: what the pictures of the graph are written with (F10): their colours, text and shapes as markup, and the document around them.
import { cols } from './width'

// The picked look: warm greys like the app's, one orange for what Claude works on, and few others that each mean one thing. Dark, and light where the viewer is.
const DARK = { ground: '#262624', panel: '#2d2d2b', hair: '#3b3b38', ink: '#f5f4ee', soft: '#b8b5a9', faint: '#8f8c81', wire: '#8a877b', edge: '#4b4b48', rimTop: '#5c5c57', rimLow: '#42423f', boxTop: '#41413e', boxLow: '#363634', nowTop: '#a55a40', nowLow: '#7d4230', claude: '#e08a6b', context: '#a9b1f7', search: '#63bcae', amber: '#f0b429', green: '#63c77c', red: '#ff7a85', flash: '#ffffff', shade: '#000000' }
const LIGHT: typeof DARK = { ground: '#faf9f5', panel: '#f3f1ea', hair: '#e6e2d6', ink: '#1f1e1b', soft: '#5f5c52', faint: '#6f6b60', wire: '#928e80', edge: '#d8d4c7', rimTop: '#e4e0d4', rimLow: '#cdc8b9', boxTop: '#ffffff', boxLow: '#fdfcf9', nowTop: '#fbe6dc', nowLow: '#f6d6c7', claude: '#c4603d', context: '#4f5bd5', search: '#1d8577', amber: '#94600a', green: '#1f7436', red: '#c02c39', flash: '#e08a6b', shade: '#6b6553' }
export type Ink = keyof typeof DARK
const vars = (tones: typeof DARK) => Object.entries(tones).map(([k, v]) => `--${k}:${v}`).join(';')
const COLOURS = `svg{${vars(DARK)}}@media (prefers-color-scheme:light){svg{${vars(LIGHT)}}}`
const FONT = `-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif`

/** The whole document, of the picture's own pixels: the app takes no height from the markup, so the `Svg` is told the same numbers. */
export const svg = ({ width, height }: { width: number; height: number }, defs: string, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="${FONT}"><style>${COLOURS}</style><defs>${defs}</defs>${body}</svg>`

/** A number with one decimal: what a pixel needs, and no more characters. */
export const n1 = (v: number) => String(Math.round(v * 10) / 10)
/** A text as it stands in markup: what XML reads as markup is escaped, and what it refuses altogether (most control characters, half a surrogate pair) is shown as "�". */
export const esc = (s: string) => s.replace(/[^\t\n\r\x20-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '�').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export const text = (x: number, y: number, size: number, ink: Ink, words: string, more = '') => `<text x="${n1(x)}" y="${n1(y)}" font-size="${size}" fill="var(--${ink})"${more}>${words}</text>`
export const rect = (x: number, y: number, w: number, h: number, rx: number, more: string) => `<rect x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${n1(h)}" rx="${n1(rx)}" ${more}/>`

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
