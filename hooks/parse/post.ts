// Pure: what the pointer layer posts (F10). Code sends it and not the person, so nothing of it is taken for granted.
/** What the person did. `select`: the file that was clicked, null for a click where none is. `key`: a key pressed while the layer had the keyboard. `at` tells one from the next, and grows. */
export type Act = ({ select: string | null } | { key: string }) & { at?: number }
/** `hover`: the file the pointer is on now, null where it is on none; only the layer over the pictures says it. */
export type Post = { hover?: string | null; acts: Act[] }

const isPath = (v: unknown): v is string | null => typeof v === 'string' || v === null

function actOf(data: unknown): Act | null {
  const { at, ...act } = Object(data) as Record<string, unknown>, [[name, value] = [], ...more] = Object.entries(act)
  if (more.length || (at !== undefined && typeof at !== 'number')) return null
  return name === 'select' && isPath(value) ? { select: value, at } : name === 'key' && typeof value === 'string' ? { key: value, at } : null
}

/** An act alone, a hover alone, or `{ hover, acts }`; null for any other shape. */
export function postOf(data: unknown): Post | null {
  const { hover, acts, ...rest } = Object(data) as Record<string, unknown>
  if (hover === undefined && acts === undefined) {
    const act = actOf(rest)
    return act && { acts: [act] }
  }
  if (Object.keys(rest).length || (hover !== undefined && !isPath(hover)) || (acts !== undefined && !Array.isArray(acts))) return null
  const all = (acts ?? []).map(actOf)
  return all.includes(null) ? null : { hover, acts: all as Act[] }
}
