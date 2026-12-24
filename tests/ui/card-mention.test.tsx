// F11: `m` puts the selected file into the prompt.
import type { On, PromptFillResult } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { mount, node, seed, start, ui } from './kit'

/** The prompt box beneath the mod: records what is put in it, or refuses it with `answer`, and every prompt submitted. */
function promptBox(on: On, answer: PromptFillResult = { isFilled: true }) {
  const filled: { text: string; mode: string }[] = [], submitted: unknown[] = []
  on('prompt.fill', (_$, e) => (filled.push({ text: e.text, mode: e.mode }), answer))
  on('prompt.submit', (_$, e, next) => (submitted.push(e), next(e)))
  return { filled, submitted }
}

for (const surface of ['terminal', 'desktop'] as const)
  test(`F11-AC2 pressing m on src/a.ts inserts " @src/a.ts " at the prompt's cursor once and submits nothing, on ${surface}; m is drawn only with a file selected`, async ($, on) => {
    const { toasts } = ui(on)
    const { filled, submitted } = promptBox(on)
    seed(on, node('src/a.ts', 1))
    await start($)
    const pane = await mount($, surface)
    expect(await pane.find({ key: 'card-m' })).toBeUndefined()
    await pane.press({ key: 'src/a.ts' })
    expect((await pane.find({ key: 'card-m' }))!.props).toMatchObject({ hotkey: 'm', label: 'Mention' })
    expect(filled).toEqual([])
    await pane.press({ key: 'card-m' })
    expect(filled).toEqual([{ text: ' @src/a.ts ', mode: 'insert' }])
    expect([submitted, toasts]).toEqual([[], []])
  })

for (const surface of ['terminal', 'desktop'] as const)
  test(`F11-R2 when m filled nothing because a dialog is open, a toast says so, on ${surface}`, async ($, on) => {
    const { toasts } = ui(on)
    const { filled } = promptBox(on, { isFilled: false, refusal: 'dialog' })
    seed(on, node('src/a.ts', 1))
    await start($)
    const pane = await mount($, surface)
    await pane.press({ key: 'src/a.ts' })
    await pane.press({ key: 'card-m' })
    expect(filled).toHaveLength(1)
    expect(toasts).toEqual(["Couldn't add the file to the prompt."])
  })

// No hook beneath answers `prompt.fill`, so the call rejects.
for (const surface of ['terminal', 'desktop'] as const)
  test(`F11-R2 when the fill of m rejects, the same toast says so and the reason goes to the debug log, on ${surface}`, async ($, on) => {
    const { toasts } = ui(on)
    const logs: { text: string; to?: string }[] = []
    on('ui.log', (_$, e) => (logs.push({ text: e.text, to: e.to }), { value: undefined }))
    seed(on, node('src/a.ts', 1))
    await start($)
    const pane = await mount($, surface)
    await pane.press({ key: 'src/a.ts' })
    await pane.press({ key: 'card-m' })
    expect(toasts).toEqual(["Couldn't add the file to the prompt."])
    expect(logs).toEqual([{ text: expect.stringMatching(/^mention failed: ./), to: 'debug' }])
  })
