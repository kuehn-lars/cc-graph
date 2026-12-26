import { expect, test } from 'claude-code/testing'
import { ownAnswers } from '../../scripts/own-answers.mjs'

// `check-calls.mjs` runs this scan over hooks/. ADR 0001 names the only hooks it lets through.
const hook = (event: string, body: string) => ownAnswers([{ file: 'hooks/register.tsx', src: `\n  on('${event}', async ($, e, next) => {\n    ${body}\n    return out\n  }).catch(($, e, next) => next(e))\n` }])

test('F17 the scan names a hook that answers with an object of its own or never calls next(e), and leaves alone the three that ADR 0001 names', () => {
  expect(hook('tool.call', 'const out = await next(e)')).toEqual([])
  expect(hook('tool.call', 'if (isMine) return {}\n    const out = await next(e)')).toEqual(['tool.call: hooks/register.tsx:2'])
  expect(hook('ui.press', 'const out = {}')).toEqual(['ui.press: hooks/register.tsx:2'])
  for (const event of ['ui.scroll', 'command.run', 'ui.render']) expect([event, hook(event, 'return {}')]).toEqual([event, []])
})
