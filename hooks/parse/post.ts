// Pure: what the pointer layer posts (F10). Code sends it and not the person, so nothing of it is taken for granted.
/** What the person did. `select`: the file that was clicked, null for a click where none is. `key`: a key pressed while the layer had the keyboard. `n`: its number among those of its layer. */
export type Act = ({ select: string | null } | { key: string }) & { n?: number }
/** `hover`: the file the pointer is on now, null where it is on none; only the layer over the pictures says it. `layer`: which instance of one posts. `scale`: how many times its first size the pictures should have, for the app's text size. */
export type Post = { layer?: string; hover?: string | null; scale?: number; acts: Act[] }

// No text size the app has is further from the first one.
export const isScale = (v: unknown): v is number => typeof v === 'number' && v >= 0.5 && v <= 2.5
const isPath = (v: unknown): v is string | null => typeof v === 'string' || v === null

function actOf(data: unknown): Act | null {
  const { n, ...act } = Object(data) as Record<string, unknown>, [[name, value] = [], ...more] = Object.entries(act)
  if (more.length || (n !== undefined && typeof n !== 'number')) return null
  return name === 'select' && isPath(value) ? { select: value, n } : name === 'key' && typeof value === 'string' ? { key: value, n } : null
}

/** An act alone, a hover alone, or any of what a post holds; null for any other shape. */
export function postOf(data: unknown): Post | null {
  const { layer, hover, scale, acts, ...rest } = Object(data) as Record<string, unknown>
  if ([layer, hover, scale, acts].every(v => v === undefined)) {
    const act = actOf(rest)
    return act && { acts: [act] }
  }
  if (Object.keys(rest).length || (layer !== undefined && typeof layer !== 'string') || (hover !== undefined && !isPath(hover)) || (scale !== undefined && !isScale(scale)) || (acts !== undefined && !Array.isArray(acts))) return null
  const all = (acts ?? []).map(actOf)
  return all.includes(null) ? null : { layer, hover, scale, acts: all as Act[] }
}
