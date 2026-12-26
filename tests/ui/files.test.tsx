import { expect, test } from 'claude-code/testing'
import { replay } from '../events/kit'
import { SURFACES, graphOf, height, mount, node, rowButtons, seed, seedState, start, textRows, ui, writes } from './kit'

/** The file rows: Text elements that begin with a state glyph, without the line that says what Claude is on. */
const rows = async (pane: any): Promise<string[]> =>
  (await pane.findAll({ type: 'Text', text: /^[●◐◌○!⋯] (?!Claude is on|$)/ })).map((r: any) => r.text)

for (const surface of SURFACES) {
  test(`F08-AC2 after steps 1 to 6 the Files section lists the rows newest first on ${surface}`, async ($, on) => {
    ui(on)
    await replay($, on, 6)
    // 80 columns: the recorded rateLimit.ts row ("created +12  ≈85 · written by Claude") does not fit the 64 that
    // F08-R2 asks for, and F08-R6 would cut its path; this test is about the order, so it is drawn wide enough.
    const got = (await rows(await mount($, surface, 80))).map(r => r.split('  ')[0])
    expect(got).toEqual([
      '● src/middleware/rateLimit.ts', '● src/config.ts', '● src/db/redis.ts', '● src/auth/sessions.ts',
      '◌ src/auth/password.ts', '● src/auth/login.ts', '◐ src/routes/index.ts',
    ])
  })
}

test('NFR-A1 each of the six states shows its glyph and each of the five changes its badge word', async ($, on) => {
  ui(on)
  seed(on,
    node('a/ghost', 1, { state: 'ghost' }),
    node('a/search', 2, { state: 'search' }),
    node('a/partial', 3, { state: 'partial' }),
    node('a/read', 4),
    node('a/compacted', 5, { state: 'compacted' }),
    node('a/unread', 6, { state: 'unread' }),
    node('b/edited', 7, { change: 'edited', added: 3, removed: 1 }),
    node('b/shell', 12, { change: 'edited' }),
    node('b/created', 8, { change: 'created', added: 12 }),
    node('b/external', 9, { change: 'external' }),
    node('b/blind', 10, { change: 'blind' }),
    node('b/deleted', 11, { change: 'deleted' }),
  )
  await start($)
  const got = await rows(await mount($, 'terminal'))
  const row = (p: string) => got.find(r => r.includes(` ${p}`))
  for (const [p, glyph] of [['ghost', '⋯'], ['search', '◌'], ['partial', '◐'], ['read', '●'], ['compacted', '○'], ['unread', '!']])
    expect(row(`a/${p}`)?.startsWith(`${glyph} `)).toBe(true)
  expect(row('b/edited')).toContain('edited +3 −1')
  expect(row('b/shell')).toMatch(/≈100  edited  10 lines$/) // F07-R17: no counted lines, no counts
  expect(row('b/created')).toContain('created +12')
  expect(row('b/external')).toContain('  changed  ')
  expect(row('b/blind')).toContain('changed unseen') // the words of the graph and the card
  expect(row('b/deleted')).toContain('deleted')
})

test('F08-R5 a row reads "≈tokens  seen", and "≈?" when tokens is null', async ($, on) => {
  ui(on)
  seed(on, node('a.ts', 1, { tokens: 414, seen: '49 lines' }), node('b.png', 2, { tokens: null, seen: 'image' }))
  await start($)
  const [b, a] = await rows(await mount($, 'terminal'))
  expect(b).toContain('b.png')
  expect(b).toContain('≈?  image')
  expect(a).toContain('a.ts')
  expect(a).toContain('≈414  49 lines')
})

/** Terminal columns of a string: 2 for CJK and fullwidth, 1 otherwise. Written apart from the code under test. */
const cols = (s: string) => [...s].reduce((w, c) => w + (/[ᄀ-ᅟ⺀-꓏가-힣＀-｠]/.test(c) ? 2 : 1), 0)
const drawn = async (pane: any): Promise<string[]> => (await pane.findAll({ type: 'Text' })).map((r: any) => r.text)

/** The file rows' widths as drawn: a Button with a hotkey draws "N: " (3 columns) before its text. */
const rowWidths = async (pane: any) => {
  const buttons = await rowButtons(pane)
  return (await rows(pane)).map((r, i) => cols(r) + (buttons[i].props.hotkey ? 3 : 0))
}

test('F08-AC3 at bodyColumns 40, no drawn row is wider than 40 columns, its "N: " label counted', async ($, on) => {
  ui(on)
  seed(on,
    node('src/middleware/rateLimit.ts', 1, { change: 'created', added: 12 }),
    node('src/auth/a-very-long-directory-name/sessions.ts', 2, { change: 'edited', added: 3, removed: 1 }),
    node('docs/日本語のドキュメント/設計書.md', 3, { tokens: null, seen: 'image' }),
    node('a.ts', 4),
    ...Array.from({ length: 7 }, (_, i) => node(`src/some/deep/folder/file-number-${i}.ts`, 5 + i, { change: 'edited', added: 30, removed: 10 })),
  )
  await start($)
  const pane = await mount($, 'terminal', 40)
  const widths = await rowWidths(pane)
  expect(widths).toHaveLength(11)
  for (const w of widths) expect(w).toBeLessThanOrEqual(40)
})

for (const bodyColumns of [20, 30, 40]) {
  test(`F08-R6 at bodyColumns ${bodyColumns} the header (its keys, "Files", "Nothing read yet.") is not wider than the pane`, async ($, on) => {
    ui(on)
    await start($)
    const pane = await mount($, 'terminal', bodyColumns)
    height(await pane.find({ key: 'header' }), bodyColumns) // fails on a row of keys wider than the pane
    for (const t of await drawn(pane)) expect(cols(t)).toBeLessThanOrEqual(bodyColumns)
  })
}

test('F08-AC10 at bodyColumns 30, rateLimit.ts shows a path that starts with "…" and ends with rateLimit.ts', async ($, on) => {
  ui(on)
  seed(on, node('src/middleware/rateLimit.ts', 1, { change: 'created', added: 12 }))
  await start($)
  const r = (await rows(await mount($, 'terminal', 30)))[0] ?? ''
  expect(r.slice(2).split('  ')[0]).toMatch(/^….*rateLimit\.ts$/)
  expect(cols(r)).toBeLessThanOrEqual(30)
})

test('F08-AC6 pressing 3 sets selected to the third file row path', async ($, on) => {
  ui(on)
  seed(on, node('a.ts', 1), node('b.ts', 2), node('c.ts', 3), node('d.ts', 4))
  const seen = writes(on)
  await start($)
  const pane = await mount($, 'terminal')
  const third = (await rowButtons(pane)).find((b: any) => b.props.hotkey === '3')
  expect(third?.key).toBe('b.ts')
  await pane.press({ key: third.key })
  expect(seen).toEqual([{ key: 'selected', value: 'b.ts' }])
})

test('F08-AC9 pressing the row Button keyed src/auth/login.ts sets selected to src/auth/login.ts', async ($, on) => {
  ui(on)
  seed(on, node('src/auth/login.ts', 1), node('src/config.ts', 2))
  const seen = writes(on)
  await start($)
  const pane = await mount($, 'terminal')
  await pane.press({ key: 'src/auth/login.ts' })
  // CODING_STANDARDS, Hooks: the press writes `selected` and nothing else, `graph` least of all.
  expect(seen).toEqual([{ key: 'selected', value: 'src/auth/login.ts' }])
})

test('NFR-A2 each of 1 to 9 is pressed by a UI test; only the first nine rows carry a hotkey', async ($, on) => {
  ui(on)
  seed(on, ...Array.from({ length: 11 }, (_, i) => node(`f${i + 1}.ts`, i + 1)))
  const seen = writes(on)
  await start($)
  const pane = await mount($, 'terminal')
  const buttons = await rowButtons(pane)
  expect(buttons.map((b: any) => b.props.hotkey)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', undefined, undefined])
  for (const k of '123456789') await pane.press({ key: buttons.find((b: any) => b.props.hotkey === k).key })
  expect(seen.map(w => w.value)).toEqual(['f11.ts', 'f10.ts', 'f9.ts', 'f8.ts', 'f7.ts', 'f6.ts', 'f5.ts', 'f4.ts', 'f3.ts'])
})

test('F08-R8 each row is a plain Button, and a hotkey row still fits bodyColumns with its "1: " label', async ($, on) => {
  ui(on)
  seed(on, node('src/auth/a-very-long-directory-name/sessions.ts', 1, { change: 'edited', added: 3, removed: 1 }))
  await start($)
  const pane = await mount($, 'terminal', 30)
  const [b] = await rowButtons(pane)
  expect(b?.props.plain).toBe(true)
  // A plain Button draws "1: " before its text, so the text gets 3 columns less.
  for (const r of await rows(pane)) expect(cols(r) + 3).toBeLessThanOrEqual(30)
})

/** The marker slot at the front of each file row: "▸ " on the selected one, two spaces on the rest. */
const slots = async (pane: any): Promise<string[]> =>
  (await rowButtons(pane)).map((b: any) => (typeof b.children[0] === 'string' ? b.children[0] : b.children[0].children[0]))

test('F08-AC11 after pressing 3 only the third row begins with the marker; pressing 1 moves it to the first', async ($, on) => {
  ui(on)
  seed(on, node('a.ts', 1), node('b.ts', 2), node('c.ts', 3), node('d.ts', 4))
  await start($)
  const pane = await mount($, 'terminal')
  expect(await slots(pane)).toEqual(['  ', '  ', '  ', '  '])
  const press = async (hotkey: string) =>
    pane.press({ key: (await rowButtons(pane)).find((b: any) => b.props.hotkey === hotkey).key })
  await press('3')
  expect(await slots(pane)).toEqual(['  ', '  ', '▸ ', '  '])
  await press('1')
  expect(await slots(pane)).toEqual(['▸ ', '  ', '  ', '  '])
})

test('F15-R2 a subagent only row says "agent"; a main loop row does not', async ($, on) => {
  ui(on)
  seed(on, node('a/main', 1), node('a/sub', 2, { mainLoop: false, agents: ['ag1'] }))
  await start($)
  const got = await rows(await mount($, 'terminal'))
  expect(got.find(r => r.includes(' a/sub'))).toMatch(/\bagent\b/)
  expect(got.find(r => r.includes(' a/main'))).not.toMatch(/\bagent\b/)
})

test('F15-R2 a ghost no agent touched is not subagent only: its row says "never opened", not "agent"', async ($, on) => {
  ui(on)
  seed(on, node('src/api/users.ts', 1, { state: 'ghost', tokens: null, seen: '', mainLoop: false }))
  await start($)
  const [row] = await rows(await mount($, 'terminal'))
  expect(row).toBe('⋯ src/api/users.ts  ≈?  never opened')
})

test('F15-AC10 a shell change made in a worktree says "worktree" too: its reason ends "in worktree agent-<id>"', async ($, on) => {
  ui(on)
  seed(on, node('src/routes/index.ts', 1, { state: 'unread', change: 'deleted', reason: 'deleted by `rm src/routes/index.ts` in worktree agent-a1' }))
  await start($)
  const [row] = await rows(await mount($, 'terminal', 120))
  expect(row).toMatch(/deleted  worktree  /)
})

test('F15-AC10 a row whose reason names a worktree says "worktree"; one without does not', async ($, on) => {
  ui(on)
  seed(on, node('a/plain', 1, { change: 'edited' }), node('a/wt', 2, { change: 'edited', reason: 'in worktree agent-a1', mainLoop: false, agents: ['ag1'] }))
  await start($)
  const got = await rows(await mount($, 'terminal'))
  expect(got.find(r => r.includes(' a/wt'))).toMatch(/\bworktree\b/)
  expect(got.find(r => r.includes(' a/plain'))).not.toMatch(/\bworktree\b/)
})

test('F15-AC10 a row whose change came from a command that only spells "in worktree" does not say "worktree"', async ($, on) => {
  ui(on)
  seed(on, node('src/a.ts', 1, { change: 'edited', reason: 'changed by `echo in worktree agent-a1`' }))
  await start($)
  const row = (await rows(await mount($, 'terminal', 100)))[0]
  expect(row).toMatch(/\bedited\b/)
  expect(row).not.toMatch(/\bworktree\b/)
})

test('F08-R5 the rows are a table: the sizes end in one column, and what follows them starts in one, also below the ninth row, which has no key', async ($, on) => {
  ui(on)
  seed(on, ...Array.from({ length: 11 }, (_, i) => node(`src/${'x'.repeat(i + 1)}.ts`, i + 1, { tokens: 10 ** (i % 5), change: i % 2 ? 'edited' : null })))
  await start($)
  const pane = await mount($, 'terminal', 100)
  const got = await rows(pane)
  expect(new Set(got.map(r => /≈\S+/.exec(r)!.index + /≈\S+/.exec(r)![0].length)).size).toBe(1)
  const drawn = async (b: any) => (b.props.hotkey ? 3 : 0) + b.children.slice(0, -1).reduce((w: number, c: any) => w + c.children[0].length, 0)
  expect(new Set(await Promise.all((await rowButtons(pane)).map(drawn))).size).toBe(1) // where the glyph stands
})

test('F08-R5 NFR-C2 off the terminal, where the font is proportional, nothing is lined up with spaces or drawn with characters', async ($, on) => {
  ui(on, { isPlaced: true }, SURFACES)
  seedState(on, { graph: graphOf([node('src/a.ts', 1, { change: 'edited', added: 3, removed: 1 }), node('src/a-longer-name.ts', 2), ...Array.from({ length: 9 }, (_, i) => node(`f${i}.ts`, i + 3))]), fill: { tokens: 82000, window: 200000, percent: 41 } })
  await start($)
  for (const surface of SURFACES.filter(s => s !== 'terminal')) {
    const pane = await mount($, surface, 100), all = textRows(await pane.drawn())
    for (const words of ['41% of 200k context', '≈1.1k in 11 files', 'Live']) expect(all).toContain(words)
    expect(all.filter(t => /[━─●█▏▎▍▌▋▊▉] *[━─█]|^[^●].* {3}/.test(t))).toEqual([])
    expect((await rows(pane)).at(-1)).toBe('● src/a.ts  ≈100  edited +3 −1  10 lines')
    await pane.unmount()
  }
})

for (const [what, long] of [['path', 'packages/server/src/modules/authentication/controllers/login.controller.ts'], ['file name', '2024_01_01_000000_create_users_and_organizations_and_teams_table.php']] as const)
  test(`F08-R6 one long ${what} costs no other row its change, and itself only what does not fit`, async ($, on) => {
    ui(on)
    seed(on, node('src/a.ts', 1, { change: 'edited', added: 3, removed: 1 }), node('src/b.ts', 2, { change: 'blind' }), node(long, 3, { change: 'edited', added: 3, removed: 1 }), node('src/c.ts', 4, { mainLoop: false, agents: ['a1'] }))
    await start($)
    const got = await rows(await mount($, 'terminal', 72))
    const row = (p: string) => got.find(r => r.includes(p))!
    expect(row('a.ts')).toMatch(/≈100 {2}edited \+3 −1/)
    expect(row('b.ts')).toMatch(/≈100 {2}changed unseen/)
    expect(row('src/c.ts')).toMatch(/≈100 {2}agent/)
    expect(row(long.slice(-12))).toMatch(what === 'path' ? /^● ….*login\.controller\.ts +≈100 {2}edited \+3 −1/ : /_table\.php/)
  })
