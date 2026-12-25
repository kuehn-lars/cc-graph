import { expect, test } from 'claude-code/testing'
import { nodeOf, graphOf } from '../events/kit'
import { mount } from '../ui/kit'
import { upTo } from './kit'

// RS-2, RS-3: the reference session's first process, step by step, with the queue drained after each call.

test('RS-2 after step 8 and its queued work, api/users.ts is a ghost with a blind edge to login.ts, named in the footer; routes/index.ts has no blind mark', async ($, on) => {
  await upTo($, on, 8)
  expect(await nodeOf('src/api/users.ts')).toMatchObject({ state: 'ghost' })
  const edges = (await graphOf())!.edges
  expect(edges).toContainEqual(expect.objectContaining({ from: 'src/api/users.ts', to: 'src/auth/login.ts', blind: true }))
  expect(edges.filter(e => e.from === 'src/routes/index.ts' && e.blind)).toEqual([])
  const pane = await mount($, 'terminal', 120)
  expect((await pane.findAll({ type: 'Text', text: /^src\/.*never opened$/ })).map((t: any) => t.text)).toEqual(['src/api/users.ts  imports login.ts, never opened'])
})

test('RS-3 after step 9, package.json and package-lock.json are unread and blind, naming the command; login.ts and rateLimit.ts carry no blind mark', async ($, on) => {
  await upTo($, on, 9)
  for (const p of ['package.json', 'package-lock.json'])
    expect(await nodeOf(p)).toMatchObject({ state: 'unread', change: 'blind', reason: 'changed by `npm install rate-limiter-flexible`' })
  expect(await nodeOf('src/auth/login.ts')).toMatchObject({ change: 'edited' })
  expect(await nodeOf('src/middleware/rateLimit.ts')).toMatchObject({ change: 'created' })
})
