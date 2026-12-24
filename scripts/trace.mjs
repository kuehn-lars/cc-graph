#!/usr/bin/env node
// node scripts/trace.mjs [--check] [issue number…]
// Finds criteria without a test. Required are those of every closed spec (the sub-issues of #18, read through `gh`),
// of the issues given as arguments (CI passes the ones a pull request closes), and the NFR-* and RS-* in docs/ up to this version.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))

const files = (dir, re) =>
  existsSync(dir) ? readdirSync(dir, { recursive: true }).map(f => join(dir, f)).filter(f => re.test(f)) : []
const milestone = v => v.replace(/^v/, '').split('.').slice(0, 2).reduce((a, n) => a * 1000 + Number(n), 0)
const current = milestone(JSON.parse(readFileSync('.claude-plugin/plugin.json', 'utf8')).version)
const issues = path =>
  JSON.parse(execFileSync('gh', ['api', '--paginate', '--slurp', `repos/{owner}/{repo}/issues/${path}`], { encoding: 'utf8', maxBuffer: 1 << 26 })).flat()

const tested = new Set()
for (const f of files('tests', /\.test\.tsx?$/))
  for (const [, id] of readFileSync(f, 'utf8').matchAll(/\b(?:test|it)\(\s*['"`]((?:F\d+-AC|NFR-[A-Z]|RS-)\d+)\b/g))
    tested.add(id)
// An NFR no test can run is traced by the check that names it: a script's problem message or a CI workflow comment.
for (const f of [...files('scripts', /\.mjs$/), ...files('.github/workflows', /\.ya?ml$/)])
  for (const [, id] of readFileSync(f, 'utf8').matchAll(/(?:[`'"]|# )(NFR-[A-Z]\d+):/g)) tested.add(id)

const required = []
const pending = []
const add = (id, where, isRequired) => tested.has(id) || (isRequired ? required : pending).push(`${id}  (${where})`)

const shipped = issues('18/sub_issues?per_page=100').filter(i => i.state === 'closed' && i.state_reason === 'completed')
if (!shipped.length) throw new Error('issue #18 has no closed specs, so there is nothing to check')
const closing = process.argv.slice(2).filter(a => /^\d+$/.test(a)).flatMap(n => issues(n))
const seen = new Set()
for (const { number, body } of [...shipped, ...closing]) {
  if (seen.has(number)) continue
  seen.add(number)
  // An edit in the browser saves CRLF line ends.
  const section = (body ?? '').replaceAll('\r\n', '\n').match(/^## (?:Testing Decisions|Acceptance criteria)\n([\s\S]*?)(?=^## |$(?![\s\S]))/m)?.[1] ?? ''
  const ids = new Set(section.match(/\bF\d+-AC\d+\b/g))
  if (!ids.size && shipped.some(s => s.number === number)) throw new Error(`#${number} is a closed spec without criteria`)
  for (const id of ids) add(id, `#${number}`, true)
}

const nfr = 'docs/non-functional-requirements.md'
for (const [, id, from] of readFileSync(nfr, 'utf8').matchAll(/^\| (NFR-[A-Z]\d+) \|.*\| (v\d+\.\d+) \|$/gm)) add(id, nfr, milestone(from) <= current)
const story = 'docs/reference-session.md'
const text = readFileSync(story, 'utf8')
const rsFrom = {}
for (const [, ids, from] of text.matchAll(/(RS-\d+(?: and RS-\d+)*) from (v\d+\.\d+)/g))
  for (const [id] of ids.matchAll(/RS-\d+/g)) rsFrom[id] = milestone(from)
for (const [, id] of text.matchAll(/^- \*\*(RS-\d+)\*\*/gm)) add(id, story, (rsFrom[id] ?? milestone('v1.0')) <= current)

if (pending.length) console.log(`pending (for a later version):\n  ${pending.join('\n  ')}`)
if (required.length) console.log(`missing (required, no test):\n  ${required.join('\n  ')}`)
console.log(`trace: ${tested.size} tested, ${required.length} missing, ${pending.length} pending`)
if (process.argv.includes('--check') && required.length) process.exit(1)
