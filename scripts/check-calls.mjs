#!/usr/bin/env node
// Static privacy and robustness checks; the rules are in docs/non-functional-requirements.md.
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { callSites } from './call-sites.mjs'
import { copies, helperCopies } from './copies.mjs'
import { fullBreakdowns } from './full-breakdown.mjs'
import { upward, wiringMath } from './layers.mjs'
import { languages } from './languages.mjs'
import { leftovers } from './leftovers.mjs'
import { oldestFiles, oldestVersion } from './oldest.mjs'
import { ownAnswers } from './own-answers.mjs'
import { constantParameters } from './parameters.mjs'
import { refusedRuns } from './process-runs.mjs'
import { rawElements } from './raw-elements.mjs'
import { renderWrites } from './render-writes.mjs'
import { sharedTypeNames } from './type-names.mjs'
import { avoided } from './wording.mjs'

const root = resolve(process.argv[2] ?? '.')
const ALLOWED = new Set([
  '$.agent.list', '$.clock.after', '$.clock.now', '$.command.register', '$.model.fork', '$.process.run',
  '$.prompt.fill', '$.session.cwd', '$.session.surfaces', '$.session.usage', '$.state.get', '$.state.set',
  '$.ui.blit', '$.ui.invalidate', '$.ui.log', '$.ui.open', '$.ui.resolve', '$.ui.toast',
])
const problems = []

const run = spawnSync('claude', ['plugin', 'validate', '--json', root], { encoding: 'utf8' })
let report
try {
  report = JSON.parse(run.stdout)
} catch {
  console.error(`claude plugin validate --json gave no report:\n${run.stderr || run.stdout}`)
  process.exit(1)
}

for (const entry of [report.manifest, ...report.contents]) {
  for (const e of entry.errors) problems.push(`error: ${entry.file}: ${e.path}: ${e.message}`)
  for (const w of entry.warnings) problems.push(`warning: ${entry.file}: ${w.path}: ${w.message}`)
  for (const g of entry.gatingHooks)
    if (!g.hasCatch) problems.push(`NFR-R1: gating hook without .catch: ${g.module} ${g.hook}`)
  for (const note of entry.notes) {
    const calls = note.match(/ calls: (\$.*)$/)?.[1].split(/, (?=\$)/).map(c => c.replace(/ \(via .*\)$/, '')) ?? []
    for (const call of calls) if (!ALLOWED.has(call)) problems.push(`NFR-S1: ${call} is not on the allowlist`)
    if (/ hooks: .*\btelemetry\.| hooks telemetry for: /.test(note)) problems.push(`NFR-S3: ${note}`)
  }
}

// ponytail: regex scan, not a parser.
const hooksDir = join(root, 'hooks')
const sources = existsSync(hooksDir)
  ? readdirSync(hooksDir, { recursive: true }).filter(f => /\.[mc]?[jt]sx?$/.test(f)).map(f => join(hooksDir, f)).map(file => ({ file, src: readFileSync(file, 'utf8') }))
  : []
for (const { file, src } of sources) {
  const at = i => `${file}:${src.slice(0, i).split('\n').length}`
  for (const m of src.matchAll(/\[\s*['"`]git['"`]\s*,\s*['"`]([^'"`]+)['"`](\s*,\s*['"`]--(name-status|numstat)['"`])?/g))
    if (!['rev-parse', 'status', 'grep', 'ls-files'].includes(m[1]) && !(m[1] === 'diff' && m[2])) problems.push(`NFR-S5: ${at(m.index)}: git ${m[1]} is not read-only`)
  if (/['"`]git['"`]/.test(src) && !/GIT_OPTIONAL_LOCKS\s*:\s*['"`]0['"`]/.test(src))
    problems.push(`NFR-S5: ${file}: git runs without GIT_OPTIONAL_LOCKS: '0'`)
  for (const i of fullBreakdowns(src)) problems.push(`NFR-S6: ${at(i)}: $.session.usage with breakdown 'full'`)
}
for (const at of refusedRuns(sources)) problems.push(`NFR-S4: ${at}: process.run takes a git list written out at the call, or editorArgs(…)`)
const forks = callSites(sources, 'model', 'fork')
if (forks.length > 1) problems.push(`NFR-S6: $.model.fork has ${forks.length} call sites (only the "Ask why" press may call it): ${forks.join(', ')}`)
const redraws = callSites(sources, 'ui', 'invalidate')
if (redraws.length > 1) problems.push(`NFR-P4: $.ui.invalidate has ${redraws.length} call sites (only a change of what the pointer layer holds may call it: who has the keyboard, which file is under the pointer, how large the app's text is; a write of $.state draws by itself): ${redraws.join(', ')}`)
for (const w of renderWrites(sources)) problems.push(`ui.render only reads; it writes no module variable but the record of what it drew: ${w}`)
for (const at of rawElements(sources)) problems.push(`a control character in a text costs the whole pane, so an element table goes through withDrawable: ${at}`)
for (const c of copies(sources)) problems.push(`written more than once in hooks/, share it: ${c}`)
for (const u of upward(sources)) problems.push(`the model and the parsers import from no layer above them, and a render lays nothing out (NFR-P4): ${u}`)
for (const at of wiringMath(sources)) problems.push(`register.tsx works nothing out, give what needs Math to the layer it is about: ${at}`)
for (const a of ownAnswers(sources)) problems.push(`ADR 0001: a hook returns what next(e) resolved to: ${a}`)
for (const p of constantParameters(sources)) problems.push(`every caller gives this parameter the same constant, drop it: ${p}`)
for (const t of sharedTypeNames(sources)) problems.push(`an exported type has a name of its own in its folder: ${t}`)
for (const l of leftovers(sources)) problems.push(`ADR 0003: resetState leaves this as it is, though it may hold the old conversation: ${l}`)

// A speed test with its own number of runs fails at random under the suite's load; `expectUnder` outlasts it.
const testsDir = join(root, 'tests')
const uiTests = existsSync(join(testsDir, 'ui')) ? readdirSync(join(testsDir, 'ui')).filter(f => /\.tsx?$/.test(f)).map(f => join(testsDir, 'ui', f)).map(file => ({ file, src: readFileSync(file, 'utf8') })) : []
for (const c of helperCopies(uiTests)) problems.push(`written more than once in tests/ui/, share it in kit.ts: ${c}`)
// What nothing in the kit can see: that a record doesn't grow while no pane is drawn.
const BESIDE_THE_KIT = ['render/motion.test.ts']
for (const f of existsSync(testsDir) ? readdirSync(testsDir, { recursive: true }).filter(f => /\.test\.tsx?$/.test(f)) : []) {
  const src = readFileSync(join(testsDir, f), 'utf8')
  if (/on\('command\.register', \(_\$[^)]*\) => \(\{ value/.test(src)) problems.push(`${join(testsDir, f)}: answers command.register itself, use \`commands(on)\` (tests/events/kit.ts)`)
  for (const [line] of src.matchAll(/^.*\bstdout: .*\binterrupted: .*$/gm)) if (!/DERIVED/.test(line)) problems.push(`${join(testsDir, f)}: a Bash result typed by hand, use SILENT (tests/events/kit.ts) or say what it is DERIVED from: ${line.trim()}`)
  if (/^const \w+ = \(.*\bblind\b.*\bguessed: /m.test(src)) problems.push(`${join(testsDir, f)}: builds import edges itself, use \`imports\` (tests/ui/kit.ts)`)
  if (/from '(?:\.\.\/)+hooks\/(?:model|render)\//.test(src) && !BESIDE_THE_KIT.includes(f.replaceAll('\\', '/'))) problems.push(`ADR 0005: ${join(testsDir, f)} imports model or render: a test goes through the engine's kit`)
  if (/\b(performance|Date)\.now\(/.test(src) && !/\bexpectUnder\(/.test(src)) problems.push(`${join(testsDir, f)}: measures time without expectUnder (tests/bench/best.ts)`)
}

// One word per concept, in the code, its tests and what people read.
const glossary = join(root, 'GLOSSARY.md')
if (existsSync(glossary)) {
  const texts = ['hooks', 'tests', 'docs', 'types'].filter(d => existsSync(join(root, d))).flatMap(d => readdirSync(join(root, d), { recursive: true }).filter(f => /\.(md|tsx?)$/.test(f)).map(f => join(d, f)))
  const read = [...texts, 'README.md', 'CHANGELOG.md'].filter(f => existsSync(join(root, f))).map(file => ({ file, src: readFileSync(join(root, file), 'utf8') }))
  problems.push(...avoided(readFileSync(glossary, 'utf8'), read))
}

for (const p of oldestVersion(Object.fromEntries(oldestFiles.map(f => [f, readFileSync(join(root, f), 'utf8')])))) problems.push(`NFR-C1: ${p}`)
for (const p of languages(readFileSync(join(root, 'README.md'), 'utf8'), readFileSync(join(root, 'hooks/parse/imports.ts'), 'utf8'))) problems.push(`F19-AC1: ${p}`)

for (const p of problems) console.error(p)
console.log(`check-calls: ${problems.length} problem${problems.length === 1 ? '' : 's'}`)
process.exit(problems.length ? 1 : 0)
