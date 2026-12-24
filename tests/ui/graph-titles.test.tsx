import { expect, test } from 'claude-code/testing'
import { boxOf, decode, lines, mount, node, start, ui, viewLaidOut } from './kit'

const DEEP = 'packages/platform/services/authentication/src/internal/strategies'
const BILLING = 'packages/platform/services/billing/src/internal/adapters'

/** The 84 × 24 graph of `paths`, and each frame's title, row and width, from the top. */
async function draw($: any, on: any, ...paths: string[]) {
  ui(on)
  viewLaidOut(on, paths.map((p, i) => node(p, i + 1)), [], {})
  await start($)
  const cells = decode(await (await mount($, 'terminal', 84, 29)).find({ type: 'Raster' })) // 5 rows go to the lines around the graph
  const frames = lines(cells, 84).flatMap((row, top) => [...row.matchAll(/╭─ (\S+) ─*╮/g)].map(m => ({ title: m[1], top, width: m[0].length })))
  return { cells, frames }
}

test('F16-AC1 a deep folder\'s title keeps its last folders, whole, in 24 columns', async ($, on) => {
  const { frames } = await draw($, on, `${DEEP}/oauth.ts`)
  expect(frames.map(f => [f.title, f.width])).toEqual([['…/internal/strategies/', 29]])
})

test('F16-AC2 two deep folders sit side by side, their files in boxes', async ($, on) => {
  const { cells, frames } = await draw($, on, `${DEEP}/oauth.ts`, `${BILLING}/pay.ts`)
  expect(frames.map(f => f.title).sort()).toEqual(['…/internal/strategies/', '…/src/internal/adapters/'])
  expect(frames[0]!.top).toBe(frames[1]!.top)
  expect(['oauth.ts', 'pay.ts'].map(n => boxOf(cells, 84, n)?.boxed)).toEqual([true, true])
})

test('F16-AC3 a title uses the width its folder\'s boxes take anyway', async ($, on) => {
  const { frames } = await draw($, on, `${DEEP}/authentication-strategy-registry.test.ts`)
  expect(frames.map(f => [f.title, f.width])).toEqual([['…/authentication/src/internal/strategies/', 50]])
})

test('F16-AC4 a last folder too long for the title is cut from its start', async ($, on) => {
  const { frames } = await draw($, on, 'src/a-very-long-generated-client-folder/a.ts')
  expect(frames.map(f => f.title)).toEqual(['…enerated-client-folder/'])
})

test('F16-AC5 a short path is the whole title', async ($, on) => {
  const { frames } = await draw($, on, 'src/auth/login.ts')
  expect(frames.map(f => f.title)).toEqual(['src/auth/'])
})

test('F16-AC6 the now line holds the full path of a selected file whose title is cut', async ($, on) => {
  ui(on)
  viewLaidOut(on, [node(`${DEEP}/oauth.ts`, 1)], [], {}, [], `${DEEP}/oauth.ts`)
  await start($)
  const now = await (await mount($, 'terminal', 120, 29)).find({ type: 'Text', text: /^⏺ selected/ })
  expect(now.text).toContain(`${DEEP}/oauth.ts`)
})
