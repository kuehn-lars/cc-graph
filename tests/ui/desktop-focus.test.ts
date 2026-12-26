// F10: the picture over the graph: what stays bright while a file is selected or under the pointer.
import { expect, test } from 'claude-code/testing'
import { GOLDEN } from './kit'
import { filesIn, open } from './pictures'

/** The golden graph in the pane, and the veil over it for a selected file and one under the pointer: how much it hides, and the files it has a hole for. */
async function veils($: any, on: any) {
  const { pane, drawn, show } = await open($, on, { graph: GOLDEN, selected: null }, 87)
  return async (selected: string | null, hovered: string | null = null) => {
    await show({ selected })
    await pane.post({ hover: hovered })
    const { graph, over } = await drawn(), [, part, d] = /<path fill="var\(--ground\)" fill-opacity="([\d.]+)" fill-rule="evenodd" d="([^"]+)"/.exec(over) ?? []
    if (!d) return null
    const holes = d.split('M').slice(2).map(h => h.split(/[ h]/).map(Number) as [number, number]) // where each begins: 3 pixels above its box, right of the corner
    return { part: Number(part), holes: holes.length, files: filesIn(graph).filter(r => holes.some(([x, y]) => Math.abs(y - (r.y - 3)) < 0.2 && x > r.x && x < r.x + r.w)).map(f => f.name).sort() }
  }
}

test('F10 a selected file veils all but itself and the files an import away', async ($, on) => {
  const veil = await veils($, on), near = ['index.ts', 'login.test.ts', 'login.ts', 'password.ts', 'rateLimit.ts', 'sessions.ts', 'users.ts']
  expect(await veil(null)).toBeNull()
  expect(await veil('src/auth/login.ts')).toMatchObject({ files: near, holes: near.length })
  expect((await veil('package.json'))!.files).toEqual(['package.json']) // nothing imports it
})

test('F10 the file under the pointer has a veil too, a thinner one', async ($, on) => {
  const veil = await veils($, on), selected = (await veil('src/db/redis.ts'))!, hovered = (await veil(null, 'src/db/redis.ts'))!
  expect(hovered.files).toEqual(selected.files)
  expect(hovered.part).toBeLessThan(selected.part)
  expect((await veil('src/db/redis.ts', 'test/helpers.ts'))!.files).toEqual(['config.ts', 'helpers.ts', 'login.test.ts', 'redis.ts', 'sessions.ts'])
})
