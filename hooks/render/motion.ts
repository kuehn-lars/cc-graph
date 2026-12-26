// Pure: what plays once over the graph where the surface draws vectors (F10): the flash of a touched file, the light along its imports, and the band over a graph just opened.
// Every animation starts as long ago as what it shows, so a picture drawn again goes on where the last one was instead of playing it again, and each ends as the graph rests.

import type { Shape } from './box'
import { rect } from './svg'

/** What has something left to play: a touched file's path, or `BAND`. The value is the time it happened in a record, its age in milliseconds in a picture. */
export type Playing = ReadonlyMap<string, number>
/** The band over the whole graph; no path is empty. */
export const BAND = ''
// Each a little more than the animations below take.
const TOUCH_MS = 1900, BAND_MS = 1300

/** The age of each entry of `record` that hasn't played out at `now`; the others leave the record. */
export function stillPlaying(record: Map<string, number>, now: number): Playing {
  const ages = new Map<string, number>()
  for (const [key, at] of record) {
    const age = Math.max(0, now - at)
    if (age < (key === BAND ? BAND_MS : TOUCH_MS)) ages.set(key, age)
    else record.delete(key)
  }
  return ages
}

/** Notes in `record` that each of `keys` has something to play since `at`. What has played out leaves it, as nobody else may come by while no pane is drawn. */
export function play(record: Map<string, number>, keys: string[], at: number) {
  stillPlaying(record, at)
  for (const key of keys) record.set(key, at)
}

// The look at rest shows none of what plays, so where the person wants less motion, or the image never plays, nothing is lost.
const RULES = `.flash,.ring,.comet,.glow,.reach,.band{opacity:0}.flash{fill:var(--flash)}.ring,.reach{fill:none;stroke:var(--claude);stroke-width:2}.ring{transform-box:fill-box;transform-origin:center}.comet,.glow{fill:none;stroke-linecap:round;stroke-dasharray:.16 2;stroke-dashoffset:.17}.comet{stroke:var(--flash);stroke-width:2.6}.glow{stroke:var(--claude);stroke-width:9;stroke-opacity:.45}`
const MOVES = `@keyframes flash{from{opacity:.7}to{opacity:0}}@keyframes ring{from{opacity:.9}to{opacity:0;transform:var(--out)}}@keyframes run{0%{stroke-dashoffset:.17;opacity:1}85%{opacity:1}100%{stroke-dashoffset:-1;opacity:0}}@keyframes reach{0%{opacity:0}25%{opacity:.9}100%{opacity:0}}
.flash{animation:flash 1.1s cubic-bezier(.2,.7,.3,1) both}.ring{animation:ring 1s cubic-bezier(.2,.7,.3,1) both}.comet,.glow{animation:run 1s cubic-bezier(.45,.05,.35,1) both}.reach{animation:reach .8s ease-out both}`
const RUN_AFTER_MS = 120, REACH_AFTER_MS = 950 // the light leaves with the flash, and arrives when it has run
const RING = 14 // pixels the ring grows on each side

/** A touched file: its box, how long ago, the way of each of its import lines, from it to what it imports, and the boxes at their ends. */
export type Touched = { box: Shape; age: number; ways: string[]; reached: Shape[] }

const n2 = (v: number) => Math.round(v * 100) / 100
const late = (ms: number, more = '') => `style="animation-delay:${Math.round(ms)}ms${more}"`

/** The markup that plays: `under` lies beneath the files, `over` on top of them. `band` is the band over a graph just opened: how long ago, and the paths it lights, the lines and the outlines of the boxes; null without one. */
export function motion(width: number, height: number, files: Touched[], band: { age: number; lines: string; boxes: string } | null) {
  const box = (kind: string, { x, y, w, h, rx }: Shape, style: string) => rect(x, y, w, h, rx, `class="${kind}" ${style}`)
  const under = files.flatMap(f => f.ways.flatMap(d => ['glow', 'comet'].map(kind => `<path class="${kind}" pathLength="1" d="${d}" ${late(RUN_AFTER_MS - f.age)}/>`))).join('')
  let over = files.map(({ box: at, age, reached }) => box('flash', at, late(-age)) + box('ring', at, late(-age, `;--out:scale(${n2(1 + 2 * RING / at.w)},${n2(1 + 2 * RING / at.h)})`)) + reached.map(r => box('reach', r, late(REACH_AFTER_MS - age))).join('')).join('')
  let moves = MOVES, defs = ''
  if (band) {
    // Down the picture, the way the imports go. It is a mask over the bright graph, so that it lights the files and the lines and not the ground between them.
    const high = Math.round(Math.min(height, 700) * 0.6)
    defs = `<linearGradient id="band" x2="0" y2="1"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".65" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><mask id="sweep" maskUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}">${rect(0, -high, width, high, 0, `class="band" fill="url(#band)" ${late(-band.age)}`)}</mask>`
    moves += `@keyframes band{0%{transform:translateY(0);opacity:1}85%{opacity:1}100%{transform:translateY(${height + high}px);opacity:0}}.band{animation:band 1.2s cubic-bezier(.4,0,.6,1) both}`
    over += `<g mask="url(#sweep)"><path d="${band.lines}" fill="none" stroke="var(--flash)" stroke-width="1.8"/><path d="${band.boxes}" fill="var(--flash)" fill-opacity=".22" stroke="var(--flash)" stroke-opacity=".8"/></g>`
  }
  if (!under && !over) return { defs: '', under, over }
  return { defs: `<style>${RULES}@media (prefers-reduced-motion:no-preference){${moves}}</style>${defs}`, under, over }
}
