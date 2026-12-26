import { expect, test } from 'claude-code/testing'
import type { Post } from '../../hooks/parse/post'
import { outbox, send } from '../../hooks/render/acts'

test('F10 an act comes along with later posts for half a second at most, so that a mod loaded anew does nothing a second time, and no timer runs on', () => {
  const posts: Post[] = [], timers = new Set<() => void>(), box = outbox('a')
  const surface = { post: (data: unknown) => { posts.push(data as Post) }, every: (_ms: number, fn: () => void) => { timers.add(fn); return () => { timers.delete(fn) } } }
  const tick = () => { for (const fn of timers) fn() }, told = () => posts.at(-1)!.acts.map(a => a.n)
  send(surface, box, {}, { select: 'src/a.ts' })
  tick()
  send(surface, box, {}, { key: 'm' })
  expect(told()).toEqual([1, 2])
  tick()
  send(surface, box, { hover: null })
  expect(told()).toEqual([2])
  tick()
  send(surface, box, { hover: null })
  expect([told(), timers.size]).toEqual([[], 0])
  send(surface, box, {}, { key: 'm' })
  expect([told(), timers.size]).toEqual([[3], 1])
})
