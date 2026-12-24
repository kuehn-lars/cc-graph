// Pure: the side answer to "Ask why" (F11).
import type { ModelForkResult } from 'claude-code'
import type { FileNode, Why } from '../../types'

/** What `w` asks about a file. A node keeps only its first and last turn, so the turns between them are a range. */
export const whyPrompt = ({ path, firstTurn, lastTurn }: FileNode) =>
  `In one short paragraph, why did you read or change ${path} in this conversation? It was touched ${firstTurn === lastTurn ? `in turn ${lastTurn}` : `between turns ${firstTurn} and ${lastTurn}`}. Answer from what you remember; do not plan further work.`

/** The side answer on its way. */
export const pendingWhy = (path: string): Why => ({ path, pending: true, text: null, failure: null })

const EMPTY = 'The answer was empty.'
const STOPPED = 'The request was stopped.'
const FAILURE: Record<string, string> = {
  'nothing-to-fork': 'Nothing to ask yet: the conversation has no answer so far.',
  'empty-reply': EMPTY,
  aborted: STOPPED,
}

/** Why there is no answer, in words; null when there is one. */
function failureOf(r: ModelForkResult | null) {
  if (r?.isAnswered) return r.text.trim() ? null : EMPTY
  if (r?.reason === 'api-error') return `The request failed (${r.status === null ? 'no response' : `HTTP ${r.status}`}).`
  return FAILURE[r?.reason ?? ''] ?? 'The request failed.' // it rejected, or gave a reason of a later Claude Code
}

/** The side answer a fork leaves: its text, or the words for why there is none; `r` is null for a fork that rejected. */
export function settledWhy(path: string, r: ModelForkResult | null): Why {
  const failure = failureOf(r)
  return { path, pending: false, text: r?.isAnswered && !failure ? r.text.trim() : null, failure }
}

/** The side answer nobody waits for any more. */
export const stoppedWhy = (path: string): Why => ({ path, pending: false, text: null, failure: STOPPED })
