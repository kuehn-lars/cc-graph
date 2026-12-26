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
// By name, so that it also works in a fork, which has no issues of its own.
const issues = path => {
  try {
    const out = execFileSync('gh', ['api', '--paginate', '--slurp', `repos/kuehn-lars/cc-graph/issues/${path}`], { encoding: 'utf8', maxBuffer: 1 << 26 })
    return JSON.parse(out).flat()
  } catch (err) {
    console.error(`trace: can't read issue ${path.split('/')[0]} from GitHub. It needs \`gh\`, signed in.\n${err.stderr || err.message}`)
    process.exit(1)
  }
}

/** The criteria an issue defines: list items `- **F11-AC1** …`, or a plain list `…: F01-AC1, F01-AC2.` An ID mentioned elsewhere isn't one. */
function criteria(body) {
  // An edit in the browser saves CRLF line ends.
  const section = (body ?? '').replaceAll('\r\n', '\n').match(/^## +(?:testing decisions|acceptance criteria)[ \t]*\n([\s\S]*?)(?=^## |$(?![\s\S]))/im)?.[1] ?? ''
  const range = section.match(/F\d+-AC\d+`?\s*(?:\.\.|–|to )\s*`?(?:F\d+-)?(?:AC)?\d+/)
  if (range) throw new Error(`write out each ID instead of the range "${range[0]}"`)
  const items = [...section.matchAll(/^[-*] (?:\[[ x]\] )?\*\*(F\d+-AC\d+)\*\*/gm)].map(m => m[1])
  const lists = [...section.matchAll(/: (F\d+-AC\d+(?:, F\d+-AC\d+)*)\./g)].flatMap(m => m[1].split(', '))
  return new Set([...items, ...lists])
}

if (process.argv.includes('--test')) {
  const ids = body => [...criteria(body)].join()
  const same = (got, want) => { if (got !== want) throw new Error(`expected ${want}, got ${got}`) }
  same(ids('## Testing Decisions\n\nx\n\n- **F11-AC1** like F13-AC2\n- [ ] **F11-AC2** y\n- ~~**F11-AC3**~~\n\n## Out\n- **F11-AC9** z'), 'F11-AC1,F11-AC2')
  same(ids('## testing decisions  \r\nproves: F01-AC1, F01-AC2.\r\n'), 'F01-AC1,F01-AC2')
  same(ids('## Acceptance criteria\n- **F11-AC1** x'), 'F11-AC1')
  same(ids('## Notes\n- **F11-AC1** x'), '')
  let refused = false
  try { criteria('## Testing Decisions\nF11-AC1..AC9 each have a test') } catch { refused = true }
  if (!refused) throw new Error('a range should be refused')
  console.log('ok')
  process.exit()
}

const tested = new Set()
for (const f of files('tests', /\.test\.tsx?$/))
  for (const [, id] of readFileSync(f, 'utf8').matchAll(/\b(?:test|it)\(\s*['"`]((?:F\d+-AC|NFR-[A-Z]|RS-)\d+)\b/g))
    tested.add(id)
// An NFR no test can run is traced by the check that names it: a script's problem message or a CI workflow comment.
for (const f of [...files('scripts', /\.(mjs|py)$/), ...files('.github/workflows', /\.ya?ml$/)])
  for (const [, id] of readFileSync(f, 'utf8').matchAll(/(?:[`'"]|# )(NFR-[A-Z]\d+):/g)) tested.add(id)

const required = []
const pending = []
const add = (id, where, isRequired) => tested.has(id) || (isRequired ? required : pending).push(`${id}  (${where})`)

const specs = issues('18/sub_issues?per_page=100')
const shipped = specs.filter(i => i.state === 'closed' && i.state_reason === 'completed')
if (!shipped.length) throw new Error('issue #18 has no closed specs, so there is nothing to check')
const closing = process.argv.slice(2).filter(a => /^\d+$/.test(a)).flatMap(n => issues(n))
for (const [number, body] of new Map([...shipped, ...closing].map(i => [i.number, i.body]))) {
  const ids = criteria(body)
  // A ticket may have none; a spec without any would pass unchecked.
  if (!ids.size && specs.some(s => s.number === number)) throw new Error(`#${number} is a spec, but its Testing Decisions list no criteria`)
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
