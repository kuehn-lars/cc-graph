// What a pointer layer tells the mod of what the person did (F10). A surface delivers one post of a layer per frame, the last, so each post brings along what was done just before it as well. The mod knows by the layer and the number of an act what it has done already.
import type { ClientSurface } from 'claude-code'
import type { Act, Post } from '../parse/post'

/** `layer`: a name no other instance has, as each counts its acts from 1. `acts`: the last ones. */
export type Outbox = { layer: string; count: number; acts: Act[]; isAging: boolean }
export const outbox = (): Outbox => ({ layer: Math.random().toString(36), count: 0, acts: [], isAging: false })

// Far longer than a frame, and short, because a mod that is loaded anew does what still comes along a second time. No clock tells the age: it can be set, and another device has another.
const AGE_MS = 250

/** Hands every key to `tell` but those held with Ctrl or Cmd, which are the app's or the terminal's own. Listening is what gives a layer the keyboard on a click, also when the person was typing in the prompt. */
export const hearKeys = (surface: Pick<ClientSurface, 'onKey'>, tell: (act: Act) => void) => surface.onKey(({ key, ctrl, meta }) => {
  if (!ctrl && !meta) tell({ key })
})

/** Posts `what` and the last acts, with `act` as the newest. An act leaves at the second turn of the timer that finds it. */
export function send(surface: Pick<ClientSurface, 'post' | 'every'>, box: Outbox, what: Pick<Post, 'hover' | 'scale'>, act?: Act) {
  if (act) box.acts = [...box.acts, { ...act, n: ++box.count }]
  if (act && !box.isAging) {
    box.isAging = true
    let found = 0
    const stop = surface.every(AGE_MS, () => {
      box.acts = box.acts.filter(a => a.n! > found)
      found = box.count
      if (box.acts.length) return
      stop()
      box.isAging = false
    })
  }
  surface.post({ layer: box.layer, ...what, acts: box.acts } satisfies Post)
}
