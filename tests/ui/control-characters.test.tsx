import { expect, mock, test } from 'claude-code/testing'
import { SURFACES, graphOf, imports, mount, mountFullscreen, node, seedState, start, textRows, ui, writes } from './kit'

// A file name may hold any character but `/`, a command and Claude's thinking any at all. Claude Code refuses a whole pane for one control character in a text, and in a Raster for one that is not a cell wide.

const ODD = 'src/o\u0001d/a\u001b[31m\u009bb\nc\u202e\u00ad\ud800🎉.ts'
const GRAPH = graphOf([
  node(ODD, 3, { change: 'blind', reason: 'changed by `printf "\u0007\n"`', state: 'unread', agents: ['a1'] }), node('src/b.ts', 2), node('src/o\u0001d/ghost\u007f.ts', 1, { state: 'ghost', tokens: null }),
], [imports(ODD, 'src/b.ts'), imports('src/o\u0001d/ghost\u007f.ts', ODD, { blind: true })])
const STATE = {
  graph: GRAPH, notes: ['a note\u0001'], agents: { a1: { id: 'a1', type: 'Explore\u0001', description: 'Find\u0002 it' } },
  thinking: [{ turn: 1, step: 0, text: 'Look at\u0003 it.', chars: 12, files: [ODD] }], why: { path: ODD, pending: false, text: 'Because\u0004 of it.', failure: null },
  memory: [{ path: 'CLAUDE\u0001.md', type: 'Project', reason: null, tokens: 10 }],
}
const REFUSED = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/

/** What the drawn tree says: its texts, and the labels and summaries a screen reader gets. */
const said = (el: any): string[] => (typeof el === 'string' ? [el] : [el?.props?.label, el?.props?.alt, ...(el?.children ?? []).flatMap(said)].filter((t): t is string => typeof t === 'string'))

for (const surface of SURFACES)
  for (const view of ['graph', 'list'] as const)
    for (const selected of [null, ODD])
      test(`F10 F08 the ${view} on ${surface} is drawn with control characters in names, commands and thoughts, ${selected ? 'with such a file selected' : 'with none selected'}`, async ($, on) => {
        mock.clock(on)
        ui(on, { isPlaced: true }, [surface], null)
        seedState(on, { ...STATE, view, selected })
        await start($)
        const pane = await mount($, surface, 100, 44), all = said(await pane.drawn())
        expect(all.filter(t => REFUSED.test(t))).toEqual([])
        if (view === 'list' || selected) expect(all.join('')).toContain('.ts')
        expect(await pane.find({ type: view === 'list' ? 'Button' : surface === 'terminal' ? 'Raster' : 'Svg' })).toBeDefined()
      })

for (const surface of ['terminal', 'desktop'] as const)
  test(`F10 on ${surface} a file with control characters in its name has a label under the pointer, and a click and m use its real path`, async ($, on) => {
    const filled: string[] = []
    on('prompt.fill', (_$: any, e: any) => (filled.push(e.text), { isFilled: true }))
    mock.clock(on)
    ui(on, { isPlaced: true }, [surface], null)
    seedState(on, { graph: GRAPH })
    const set = writes(on)
    await start($)
    const pane = surface === 'terminal' ? await mountFullscreen($, 100, 44) : await mount($, surface, 100, 44)
    const { left, top, columns, rows } = (await pane.find({ type: 'Client' })).props.props.files.find((f: any) => f.path === ODD)
    const at = { x: left + (columns >> 1), y: top + (rows >> 1) }
    await pane.pointer({ type: 'move', ...at })
    const label = textRows(await pane.drawn({ in: 'pointer' })).join(' ')
    expect(label).toContain('changed unseen')
    expect(REFUSED.test(label)).toBe(false)
    await pane.pointer({ type: 'down', ...at, button: 'left' })
    await pane.key({ key: 'm' })
    expect(set.filter(w => w.key === 'selected').map(w => w.value)).toEqual([ODD])
    expect(filled).toEqual([` @${ODD} `])
    expect(await pane.find({ type: 'Client' })).toBeDefined()
  })
