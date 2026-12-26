// Pure: what plays once over the graph where the surface draws vectors (F10): the flash of a touched file, the light along its imports, and the band over a graph just opened.
// Every animation starts as long ago as what it shows, so a picture drawn again goes on where the last one was instead of playing it again, and each ends as the graph rests.

/** What has something left to play: a touched file's path, or `BAND`. The value is the time it happened in a record, its age in milliseconds in a picture. */
export type Playing = ReadonlyMap<string, number>
/** The band over the whole graph; no path is empty. */
export const BAND = ''
// Each a little more than the animations below take.
const TOUCH_MS = 1200, BAND_MS = 1000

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
const RULES = `.flash,.ring,.comet,.glow,.band{opacity:0}.flash{fill:var(--flash)}.ring{fill:none;stroke:var(--claude);stroke-width:2;transform-box:fill-box;transform-origin:center}.comet,.glow{fill:none;stroke-linecap:round;stroke-dasharray:.14 2;stroke-dashoffset:.15}.comet{stroke:var(--flash);stroke-width:2.4}.glow{stroke:var(--claude);stroke-width:8;stroke-opacity:.45}`
const MOVES = `@keyframes flash{from{opacity:.75}to{opacity:0}}@keyframes ring{from{opacity:.9}to{opacity:0;transform:scale(1.16,1.5)}}@keyframes run{0%{stroke-dashoffset:.15;opacity:1}85%{opacity:1}100%{stroke-dashoffset:-1;opacity:0}}
.flash{animation:flash 1.1s cubic-bezier(.2,.7,.3,1) both}.ring{animation:ring .9s cubic-bezier(.2,.7,.3,1) both}.comet,.glow{animation:run 1s cubic-bezier(.45,.05,.35,1) both}`
const RUN_AFTER_MS = 120

type Shape = { x: number; y: number; w: number; h: number; rx: number }
/** A touched file: its box, how long ago, and the way of each of its import lines, from it to what it imports. */
export type Touched = { box: Shape; age: number; ways: string[] }

const late = (ms: number) => `style="animation-delay:${Math.round(ms)}ms"`

/** The markup that plays: `under` lies beneath the files, `over` on top of them. `band` is the band's age, null without one. */
export function motion(width: number, height: number, files: Touched[], band: number | null) {
  const n = (v: number) => Math.round(v * 10) / 10
  const under = files.flatMap(f => f.ways.flatMap(d => ['glow', 'comet'].map(kind => `<path class="${kind}" pathLength="1" d="${d}" ${late(RUN_AFTER_MS - f.age)}/>`))).join('')
  let over = files.map(({ box: { x, y, w, h, rx }, age }) => ['flash', 'ring'].map(kind => `<rect class="${kind}" x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${n(rx)}" ${late(-age)}/>`).join('')).join('')
  let moves = MOVES, defs = ''
  if (band !== null) {
    const wide = Math.round(width * 0.4)
    defs = `<linearGradient id="band"><stop stop-color="var(--flash)" stop-opacity="0"/><stop offset=".5" stop-color="var(--flash)" stop-opacity=".22"/><stop offset="1" stop-color="var(--flash)" stop-opacity="0"/></linearGradient>`
    moves += `@keyframes band{0%{transform:translateX(0);opacity:1}85%{opacity:1}100%{transform:translateX(${width + wide}px);opacity:0}}.band{animation:band .9s cubic-bezier(.4,0,.6,1) both}`
    over += `<rect class="band" x="${-wide}" y="0" width="${wide}" height="${height}" fill="url(#band)" ${late(-band)}/>`
  }
  if (!under && !over) return { defs: '', under, over }
  return { defs: `<style>${RULES}@media (prefers-reduced-motion:no-preference){${moves}}</style>${defs}`, under, over }
}
