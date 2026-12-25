// Shared setup for the scenarios: the reference session's first turn, as it ran.
import out from '../../fixtures/output/outputs'
import reference from '../../fixtures/sessions/reference'
import { mock } from 'claude-code/testing'
import { observe, turn } from '../events/kit'
import { ui } from '../ui/kit'

// Step by step, with the queue drained after each call. `git` answers what each step left on disk: the statuses are the captures (fixtures/output), the one after step 8 joins them (DERIVED: no
// capture holds the Write and the Edit together), and `grep` answers the captured importers of login.ts.
const cwd = (reference.events[0]!.input as any).cwd as string
const npmInstall = out['git-status-after-npm-install'].stdout
const disk: Record<number, string> = { 6: '?? src/middleware/rateLimit.ts\0', 8: '?? src/middleware/rateLimit.ts\0 M src/auth/login.ts\0', 9: `${npmInstall} M src/auth/login.ts\0` }

/** Steps 1 to `last` of the first turn; the clock is the test's from here on. */
export async function upTo($: any, on: any, last: number) {
  const clock = mock.clock(on)
  ui(on)
  observe(on)
  let status = ''
  on('process.run', (_$: any, e: any) => {
    const [, sub, arg] = e.argv
    const stdout = sub === 'rev-parse' ? (arg === 'HEAD' ? `${'a'.repeat(40)}\n` : `${cwd}\n`) : sub === 'grep' ? out['git-grep-importers-login'].stdout : status
    return { value: { exitCode: sub === 'grep' && !e.argv.some((a: string) => a.includes('login')) ? 1 : 0, stdout, stderr: '' } }
  })
  let answer: any // each call answered with its own recorded result, nothing left over from the one before
  on('turn.start', (_$: any, e: any) => ({ turnId: e.turnId }))
  on('tool.call', () => answer)
  await $.session.start({ ...(reference.events[0]!.input as any) }); await clock.advance(50)
  await turn($); await clock.advance(50)
  for (const c of reference.events)
    if (c.event === 'tool.call' && c.process === 1 && c.step! <= last) {
      status = disk[c.step!] ?? status
      answer = c.result
      await $.tool.call(c.input); await clock.advance(50)
    }
  return clock
}
