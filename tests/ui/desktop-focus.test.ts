// F10: the picture over the graph: what stays bright while a file is selected or under the pointer.
import { expect, test } from 'claude-code/testing'
import { liveView } from '../../hooks/model/timeline'
import { overSource } from '../../hooks/render/over'
import { pictureOf } from '../../hooks/render/picture'
import { GOLDEN } from './kit'

const picture = pictureOf(liveView(GOLDEN), {}, 87, 34, new Map())
const over = (selected: string | null, hovered: string | null = null) => overSource(picture, selected, '', new Map(), [], hovered)

/** The veil of a picture: how much it hides, and the files it has a hole for. */
function veil(source: string) {
  const [, part, d] = /<path fill="var\(--ground\)" fill-opacity="([\d.]+)" fill-rule="evenodd" d="([^"]+)"/.exec(source) ?? []
  if (!d) return null
  const holes = d.split('M').slice(2).map(h => h.split(/[ h]/).map(Number) as [number, number]) // where each begins: 3 pixels above its box, right of the corner
  const files = [...picture.shapes].filter(([, r]) => holes.some(([x, y]) => Math.abs(y - (r.y - 3)) < 0.2 && x > r.x && x < r.x + r.w)).map(([path]) => path)
  return { part: Number(part), files: files.sort(), holes: holes.length }
}

test('F10 a selected file veils all but itself and the files an import away', () => {
  expect(veil(over(null))).toBeNull()
  const near = ['src/api/users.ts', 'src/auth/login.ts', 'src/auth/password.ts', 'src/auth/sessions.ts', 'src/middleware/rateLimit.ts', 'src/routes/index.ts', 'test/login.test.ts']
  expect(veil(over('src/auth/login.ts'))).toMatchObject({ files: near, holes: near.length })
  expect(veil(over('package.json'))!.files).toEqual(['package.json']) // nothing imports it
})

test('F10 the file under the pointer has a veil too, a thinner one', () => {
  const [selected, hovered] = [veil(over('src/db/redis.ts'))!, veil(over(null, 'src/db/redis.ts'))!]
  expect(hovered.files).toEqual(selected.files)
  expect(hovered.part).toBeLessThan(selected.part)
  expect(veil(over('src/db/redis.ts', 'test/helpers.ts'))!.files).toEqual(['src/auth/sessions.ts', 'src/config.ts', 'src/db/redis.ts', 'test/helpers.ts', 'test/login.test.ts'])
})
