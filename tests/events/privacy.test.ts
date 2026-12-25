import reference from '../../fixtures/sessions/reference'
import thinking from '../../fixtures/sessions/thinking'
import { expect, mock, test } from 'claude-code/testing'
import { mount, rowButtons, ui } from '../ui/kit'
import { complete, replay, written } from './kit'

// What the test raises itself. It does so in the mod's name, and the mod may call none of these (NFR-S1).
const RAISED = ['session.start', 'turn.start', 'turn.complete', 'turn.step', 'tool.call', 'session.compact', 'prompt.attachment']
const step = thinking.shown.find(r => r.event === 'turn.step' && !(r.input as any).agentId) as any

test('NFR-S2 thinking is written to the state key `thinking` only, at most 400 characters a note, and no line of a file anywhere, whatever is pressed (DERIVED: the recorded thinking, repeated)', async ($, on) => {
  const calls: { to: string; what: string }[] = []
  on('*', (_$, e: any, next) => {
    if (next.origin.plugin !== 'engine' && !RAISED.includes(next.event)) calls.push({ to: next.event === 'state.set' ? `state.set ${e.key}` : next.event, what: JSON.stringify(e) })
    return next(e)
  })
  const clock = mock.clock(on)
  const thought = step.chunks.filter((c: any) => c.kind === 'thinking').map((c: any) => c.text).join('').trim()
  on('turn.step', async function* () {
    for (let i = 0; i < 20; i++) yield { kind: 'thinking', index: 0, text: `${thought} ` }
    return step.result
  } as any)
  on('prompt.fill', () => ({ isFilled: true }))
  on('model.fork', () => ({ value: { isAnswered: true, text: 'To add the limiter.', usage: {} } }) as any)
  on('process.run', () => ({ value: { exitCode: 0, stdout: '', stderr: '' } }) as any)
  ui(on)
  await replay($, on, 9, true)
  for await (const _ of $.turn.step(step.input) as any);
  await complete($)
  await clock.advance(1000)
  const pane = await mount($, 'terminal', 100)
  for (const { key } of await rowButtons(pane)) {
    await pane.press({ key })
    for (const action of ['m', 'w', 'o', 'x']) await pane.press({ key: `card-${action}` })
  }
  for (const to of ['back', 'forward', 'live']) await pane.press({ key: `view-${to}` })

  const sentTo = (text: string) => [...new Set(calls.filter(c => c.what.includes(JSON.stringify(text).slice(1, -1))).map(c => c.to))]
  expect([...new Set(calls.map(c => c.to))]).toEqual(expect.arrayContaining(['state.set graph', 'state.set thinking', 'state.set why', 'state.set timeline', 'state.set viewTurn', 'prompt.fill', 'model.fork', 'process.run'])) // the calls are seen at all
  expect(sentTo(thought.slice(0, 40))).toEqual(['state.set thinking'])
  expect(written.thinking.map((n: any) => [...n.text].length)).toEqual([400])

  const texts = reference.events.flatMap((r: any) => (r.event === 'tool.call' ? [r.result.result.file?.content, r.result.result.content, r.result.result.newString] : []))
  const lines = texts.filter(t => typeof t === 'string').flatMap(t => t.split('\n')).map(l => l.trim()).filter(l => l.length > 20)
  expect(lines.length).toBeGreaterThan(100)
  expect(lines.filter(l => sentTo(l).length)).toEqual([])
})
