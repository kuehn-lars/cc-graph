// Pure: what stands above the graph and the list where the surface draws app UI: the view switch and the turn, how full the context window is, and what Claude is on. The terminal's is in `header.tsx`, `meter.ts` and `graph.tsx`.
import type { Elements } from 'claude-code'
import type { Fill, Graph } from '../../types'
import { fileName } from '../layout/seed'
import type { EarlierTurn } from '../model/timeline'
import { plural } from '../parse/measure'
import { blindSpots } from './blind'
import { turnWords } from './header'
import type { Key } from './keys'
import { QUIET, segTexts } from './line'
import { badgeSegs } from './list'
import { count, held } from './meter'
import { CHANGE_TONE, TONE, nowNode } from './palette'

type Table = Pick<Elements['desktop'], 'Box' | 'Text' | 'Button'>

const NARROW = 62 // columns
/** The rows it takes in a pane of `columns`, for the least the graph gets. The app wraps it by itself where it is narrower. */
export const toolbarRows = (columns: number) => (columns < NARROW ? 6 : 5)

/** One of two views. The one that is shown stands on a ground of its own, its name bold, and its label says so where only that is drawn. */
function view({ Box, Text, Button }: Table, k: Key) {
  const isOn = !!k.isOn
  return (
    <Button plain key={k.key} hotkey={k.hotkey} label={isOn ? `${k.label}, shown` : k.label} onPress={k.press}>
      <Box key={`${k.key}-box`} paddingX={1} borderStyle="round" borderColor={isOn ? 'promptBorder' : TONE.subtle.key} backgroundColor={isOn ? 'userMessageBackground' : undefined} hover={isOn ? undefined : { borderColor: 'promptBorder' }}>
        <Text weight={isOn ? 'semibold' : 'regular'} color={isOn ? TONE.text.key : TONE.inactive.key} hover={isOn ? undefined : { color: TONE.text.key }}>{k.label}</Text>
      </Box>
    </Button>
  )
}

const NEARLY_FULL = 85 // the percent from which a compaction is near

type Shown = { keys: Key[]; earlier: EarlierTurn | null; turn: number; graph: Graph; fill: Fill | null; showBlind: boolean; hint: string | null; columns: number }

/** `turn`: the turn under way, 0 before the first. `fill` is null on an earlier turn. `hint`: what a person who hasn't used the graph yet should know. */
export function renderToolbar(table: Table, { keys, earlier, turn, graph, fill, showBlind, hint, columns }: Shown) {
  const isNarrow = columns < NARROW
  const { Box, Text, Button } = table
  const by = (hotkey: string) => keys.find(k => k.hotkey === hotkey)!, [now, ...notes] = earlier ? turnWords(earlier).split(' · ') : []
  const { files, tokens, unknown } = held(graph), compacted = Object.values(graph.files).filter(n => n.state === 'compacted').length, blind = showBlind ? blindSpots(graph).length : 0
  const step = (k: Key, words: string) => <Button key={k.key} hotkey={k.hotkey} label={k.label} dimColor={k.isIdle} onPress={k.press}>{words}</Button>
  return (
    <Box key="header" flexDirection="column" rowGap={0.4} paddingBottom={0.4}>
      <Box key="bar" flexWrap="wrap" alignItems="center" columnGap={3} rowGap={0.3}>
        <Box key="views" alignItems="center" gap={0.5}>{view(table, by('g'))}{view(table, by('l'))}</Box>
        <Box key="turns" alignItems="center" gap={1}>
          {step(by('p'), '‹ Back')}
          {step(by('n'), 'Forward ›')}
          <Box key="where" alignItems="center" gap={1}>
            <Text key="turn" weight="semibold" tabular>{now ? `T${now.slice(1)}` : 'Live'}</Text>
            {!earlier && turn > 0 && <Text key="of" {...QUIET} tabular>{`turn ${turn}`}</Text>}
            {notes.length > 0 && <Text key="notes" {...QUIET}>{notes.join(' · ')}</Text>}
          </Box>
          {earlier && <Button key={by('0').key} hotkey="0" label={by('0').label} variant="primary" onPress={by('0').press}>Back to live</Button>}
        </Box>
      </Box>
      <Box key="meter" flexWrap="wrap" alignItems="center" columnGap={2}>
        {fill && fill.percent !== null && (
          <Box key="window" alignItems="center" gap={1}>
            <Box key="track" width={isNarrow ? 7 : 12} height={0.3} backgroundColor={TONE.subtle.key}>
              <Box width={`${Math.min(100, Math.max(1, Math.round(fill.percent)))}%`} height={0.3} backgroundColor={fill.percent < NEARLY_FULL ? TONE.inContext.key : TONE.blind.key} />
            </Box>
            <Text key="percent" tabular><Text weight="semibold">{`${fill.percent}%`}</Text><Text color={TONE.inactive.key}>{` of ${count(fill.window)} context`}</Text></Text>
          </Box>
        )}
        {files + unknown > 0 && <Text key="held" {...QUIET}>{`≈${count(tokens)} in ${plural(files, 'file')}${unknown ? ` (+${unknown} unknown)` : ''}`}</Text>}
        {blind > 0 && <Text key="blind" size="footnote" weight="medium" color={CHANGE_TONE.blind.key}>{plural(blind, 'blind spot')}</Text>}
        {compacted > 0 && <Text key="compacted" {...QUIET}>{`${compacted} compacted`}</Text>}
      </Box>
      {nowLine(table, graph, earlier !== null, hint)}
    </Box>
  )
}

/** One row whatever it says, or the graph under it would move when the hint goes. F09-R18: `● Claude is on login.ts  src/auth/  edited +2 −0 · 49 lines`: the file Claude touched last, and why it changed or what Claude saw of it. */
function nowLine({ Box, Text }: Table, graph: Graph, isEarlier: boolean, hint: string | null) {
  const n = nowNode(graph)
  if (!n) return null
  const name = fileName(n.path), change = badgeSegs(n)
  return (
    <Box key="now-line" justifyContent="space-between" alignItems="center" columnGap={3}>
      <Text key="now" wrap="truncate-end">
        <Text color={TONE.claude.key}>● </Text><Text color={TONE.inactive.key}>{isEarlier ? 'Last touched ' : 'Claude is on '}</Text><Text weight="semibold">{name}</Text>
        <Text {...QUIET}>{`  ${n.path.slice(0, -name.length)}`}</Text>
        {change.length > 0 && <Text>  </Text>}{segTexts({ Text }, change)}
        <Text {...QUIET}>{[n.reason, n.seen].filter(Boolean).map(w => `  ${w}`).join(' ·')}</Text>
      </Text>
      {hint && <Box flexShrink={0}><Text key="hint" {...QUIET} wrap="truncate-end">{hint}</Text></Box>}
    </Box>
  )
}
