import reference from '../../fixtures/sessions/reference'
import { expect, mock, test } from 'claude-code/testing'
import { mount, rowButtons, ui } from '../ui/kit'
import { SILENT, complete, engine, git, replay, start, turn } from './kit'

// What the test raises itself. It does so in the mod's name, and the mod may call none of these (NFR-S1).
const RAISED = ['session.start', 'turn.start', 'turn.complete', 'tool.call', 'session.compact', 'prompt.attachment']

/** Every call the mod makes, and `sentTo`, which of them hold a text. */
function watch(on: any) {
  const calls: { to: string; what: string }[] = []
  on('*', (_$: any, e: any, next: any) => {
    if (next.origin.plugin !== 'engine' && !RAISED.includes(next.event)) calls.push({ to: next.event === 'state.set' ? `state.set ${e.key}` : next.event, what: JSON.stringify(e) })
    return next(e)
  })
  return { calls, sentTo: (text: string) => [...new Set(calls.filter(c => c.what.includes(JSON.stringify(text).slice(1, -1))).map(c => c.to))] }
}

test('NFR-S2 no line of a file Claude read or wrote is kept or sent anywhere, whatever is pressed, and the side answer is kept in `why` alone', async ($, on) => {
  const { calls, sentTo } = watch(on)
  const clock = mock.clock(on)
  on('prompt.fill', () => ({ isFilled: true }))
  on('model.fork', () => ({ value: { isAnswered: true, text: 'To add the limiter.', usage: {} } }) as any)
  on('process.run', () => ({ value: { exitCode: 0, stdout: '', stderr: '' } }) as any)
  ui(on)
  await replay($, on, 9, true)
  await complete($)
  await clock.advance(1000)
  const pane = await mount($, 'terminal', 100)
  for (const { key } of await rowButtons(pane)) {
    await pane.press({ key })
    for (const action of ['m', 'w', 'o', 'x']) await pane.press({ key: `card-${action}` })
  }
  for (const to of ['back', 'forward', 'live']) await pane.press({ key: `view-${to}` })

  expect([...new Set(calls.map(c => c.to))]).toEqual(expect.arrayContaining(['state.set graph', 'state.set why', 'state.set timeline', 'state.set viewTurn', 'prompt.fill', 'model.fork', 'process.run'])) // the calls are seen at all

  const texts = reference.events.flatMap((r: any) => (r.event === 'tool.call' ? [r.result.result.file?.content, r.result.result.content, r.result.result.newString] : []))
  const lines = texts.filter(t => typeof t === 'string').flatMap(t => t.split('\n')).map(l => l.trim()).filter(l => l.length > 20)
  expect(lines.length).toBeGreaterThan(100)
  expect(lines.filter(l => sentTo(l).length)).toEqual([])
  expect(sentTo('To add the limiter.')).toEqual(['state.set why'])
})

test('NFR-S2 of a command that changed a file the first 59 characters are kept, with the file, and nothing after them', async ($, on) => {
  const { sentTo } = watch(on)
  const clock = mock.clock(on)
  let status = ''
  engine(on, { tool: 'Bash', tool_use_id: 'x', input: {}, result: SILENT })
  git(on, () => status)
  await start($); await clock.advance(50)
  await turn($); await clock.advance(50)
  const command = `printf 'host=localhost\\nport=8080\\nuser=limiter\\ntoken=abc123\\n' > src/config.ini`
  status = ' M src/config.ini\0'
  await $.tool.call({ tool: 'Bash', command }); await clock.advance(50)
  await complete($); await clock.advance(50)
  expect(sentTo(command.slice(0, 59))).toEqual(['state.set graph', 'state.set timeline'])
  expect(sentTo(command.slice(0, 60))).toEqual([])
  expect(sentTo('token=abc123')).toEqual([])
})
