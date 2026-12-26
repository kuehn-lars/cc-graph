import { expect, test } from 'claude-code/testing'
import { BAND, play, stillPlaying } from '../../hooks/render/motion'

test('F10 the record of what is still to play holds only that, also while no pane is drawn that reads it', () => {
  const record = new Map<string, number>()
  for (let i = 0; i < 500; i++) play(record, [`src/f${i}.ts`], i * 1000)
  expect(record.size).toBeLessThanOrEqual(2)
  play(record, [BAND], 500_000)
  expect([...stillPlaying(record, 500_100)]).toEqual([['src/f499.ts', 1100], [BAND, 100]])
})
