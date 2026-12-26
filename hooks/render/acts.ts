// Pure: what a pointer layer still tells the mod of what the person did (F10).
import type { Act } from '../parse/post'

// A surface delivers one post of a layer per frame, the last, so each post carries what was done in the time before it as well; the mod knows by `at` what it has heard. Far longer than a frame takes.
const KEPT_MS = 500

/** The acts to post once the person did `act` at `now`. Two never have the same time. */
export const withAct = (acts: Act[], act: Act, now: number): Act[] => [...recent(acts, now), { ...act, at: Math.max(now, (acts.at(-1)?.at ?? 0) + 1) }]

export const recent = (acts: Act[], now: number) => acts.filter(a => now - a.at! < KEPT_MS)
