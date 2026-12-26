// Pure: what the pointer layer posts (F10). Code sends it and not the person, so nothing of it is taken for granted.
/** `select`: the file that was clicked, null for a click where none is. `key`: a key pressed while the layer had the keyboard. */
export type Post = { select: string | null } | { key: string }

/** null for any other shape. */
export function postOf(data: unknown): Post | null {
  const [[name, value] = [], ...more] = Object.entries(data ?? {})
  if (more.length) return null
  if (name === 'select' && (typeof value === 'string' || value === null)) return { select: value }
  return name === 'key' && typeof value === 'string' ? { key: value } : null
}
