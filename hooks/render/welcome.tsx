// Pure: what the graph says before Claude has touched a file (F08-R7), where the surface draws vectors: in words, and as an example drawn as the graph will be.
import type { Elements } from 'claude-code'
import type { FileNode, Graph } from '../../types'
import { liveView } from '../model/timeline'
import { NO_FILES, WELCOME } from './cells'
import { graphSource, pictureOf, type Pictures } from './picture'
import { TONE } from './palette'

const file = (path: string, touched: number, over: Partial<FileNode>): FileNode => ({
  path, state: 'read', change: null, reason: null, tokens: 900, seen: '', hits: 0, added: 0, removed: 0, line: null, readId: null, agents: [], mainLoop: true, firstTurn: 1, lastTurn: 1, touched, ...over,
})
const EXAMPLE: Graph = {
  seq: 4, decisions: [], compactions: [],
  files: Object.fromEntries([
    file('src/app.ts', 2, { change: 'edited', added: 12, removed: 3, tokens: 2400 }), file('src/login.ts', 4, { tokens: 1300 }), file('src/session.ts', 1, { state: 'ghost', tokens: null }),
  ].map(n => [n.path, n])),
  edges: [['src/app.ts', 'src/login.ts'], ['src/login.ts', 'src/session.ts']].map(([from, to]) => ({ from: from!, to: to!, kind: 'import', blind: false, guessed: false })),
}
const PLACES = { 'src/app.ts': { x: 50, y: 10 }, 'src/login.ts': { x: 50, y: 30 }, 'src/session.ts': { x: 50, y: 50 } } // one under the other
const COLUMNS = 40, ROWS = 11

/** `isEarlier`: a turn that has ended without a file, about which there is nothing more to say. `canPoint`: a file in the graph hears a click. The rows are the least it takes. */
export function renderWelcome({ Box, Text, Svg }: Pick<Elements['desktop'], 'Box' | 'Text' | 'Svg'>, { isEarlier, canPoint, rows }: { isEarlier: boolean; canPoint: boolean; rows: number }, pictures: Pictures) {
  const [title, ...words] = (isEarlier ? NO_FILES : WELCOME).map(([line]) => line).filter(line => line.length > 1)
  const view = liveView(EXAMPLE), picture = isEarlier ? null : pictureOf(view, PLACES, COLUMNS, ROWS, pictures)
  return (
    <Box key="welcome" flexDirection="column" alignItems="center" justifyContent="center" minHeight={rows} rowGap={1}>
      <Box key="words" flexDirection="column" alignItems="center">
        <Text key="title" size="heading" weight="semibold">{title}</Text>
        {words.map((line, i) => <Text key={`line-${i}`} color={TONE.inactive.key}>{line}</Text>)}
      </Box>
      {picture && <Svg key="example" source={graphSource(picture, view).source} alt="An example: app.ts, which Claude edited, imports login.ts, which Claude is working on, and that imports session.ts, which Claude never opened." width={picture.width} height={picture.height} />}
      {picture && <Text key="hint" size="footnote" color={TONE.inactive.key}>{canPoint ? 'An example. Click a file to see what it imports and to ask Claude why it changed.' : 'An example'}</Text>}
    </Box>
  )
}
