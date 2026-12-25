// Pure: what the pointer layer posts (F10). Code sends it and not the person, so nothing of it is taken for granted.
/** `select`: the file that was clicked, null for a click where none is. */
export type Post = { select: string | null }

/** null for any other shape. */
export function postOf(data: unknown): Post | null {
  const [[name, value] = [], ...more] = Object.entries(data ?? {})
  return !more.length && name === 'select' && (typeof value === 'string' || value === null) ? { select: value } : null
}
