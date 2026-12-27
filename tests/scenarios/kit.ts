// Shared setup for the scenarios: the reference session, as it ran.
import out from '../../fixtures/output/outputs'
import reference from '../../fixtures/sessions/reference'
import { mock } from 'claude-code/testing'
import { observe, replayTurns, turn } from '../events/kit'
import { ui } from '../ui/kit'

// Step by step, with the queue drained after each call. `git` answers what each step left on disk: the statuses are the captures (fixtures/output), those after steps 8 and 10 join them (DERIVED: no
// capture holds the Write and the Edit together, or the second turn), `grep` answers the captured importers of login.ts, and `ls-files` the sample app's files and the two that Claude wrote.
const cwd = (reference.events[0]!.input as any).cwd as string
const npmInstall = out['git-status-after-npm-install'].stdout
const disk: Record<number, string> = {
  6: '?? src/middleware/rateLimit.ts\0', 8: '?? src/middleware/rateLimit.ts\0 M src/auth/login.ts\0', 9: `${npmInstall} M src/auth/login.ts\0`, 10: `${npmInstall} M src/auth/login.ts\0?? test/login.test.ts\0`,
}
const files = [...out['rg-files'].stdout.trim().split('\n'), 'src/middleware/rateLimit.ts', 'test/login.test.ts'].map(path => `H ${path}\0`).join('')

/** The test's `git` beneath the mod; what it returns puts what a step left on the disk. */
function git(on: any) {
  let status = ''
  on('process.run', (_$: any, e: any) => {
    const [, sub, arg] = e.argv
    const stdout = sub === 'rev-parse' ? (arg === 'HEAD' ? `${'a'.repeat(40)}\n` : `${cwd}\n`) : sub === 'grep' ? out['git-grep-importers-login'].stdout : sub === 'ls-files' ? files : status
    return { value: { exitCode: sub === 'grep' && !e.argv.some((a: string) => a.includes('login')) ? 1 : 0, stdout, stderr: '' } }
  })
  return (step: number | undefined) => void (status = disk[step ?? 0] ?? status)
}

/** The whole session, both turns completed. */
export async function wholeSession($: any, on: any) {
  const clock = mock.clock(on)
  ui(on)
  const left = git(on)
  await replayTurns($, on, async row => { left('step' in row ? row.step : undefined); await clock.advance(50) })
}

/** Steps 1 to `last` of the first turn; the clock is the test's from here on. */
export async function upTo($: any, on: any, last: number) {
  const clock = mock.clock(on)
  ui(on)
  observe(on)
  const left = git(on)
  let answer: any // each call answered with its own recorded result, nothing left over from the one before
  on('turn.start', (_$: any, e: any) => ({ turnId: e.turnId }))
  on('tool.call', () => answer)
  await $.session.start({ ...(reference.events[0]!.input as any) }); await clock.advance(50)
  await turn($); await clock.advance(50)
  for (const c of reference.events)
    if (c.event === 'tool.call' && c.process === 1 && c.step! <= last) {
      left(c.step)
      answer = c.result
      await $.tool.call(c.input); await clock.advance(50)
    }
  return clock
}
