// node scripts/record-memory-session.mjs <out.ts> <probe-log.json>
// Turns the log the memory probe wrote (fixtures/sessions/memory-probe) into fixtures/sessions/memory.ts.
// Every input, result and usage is kept exactly as the hook saw it, after `redact` (the repository is public). See fixtures/sessions/README.md.
import { readFileSync, writeFileSync } from 'node:fs'
import { redact } from './redact.mjs'

const [out, log] = process.argv.slice(2)
const events = JSON.parse(redact(readFileSync(log, 'utf8')))
const names = events.map(e => e.event).join()
if (names !== 'session.start,session.measure,classic.InstructionsLoaded,session.measure') throw new Error(`unexpected events ${names}`)
writeFileSync(out, 'export default ' + JSON.stringify({ claudeCode: '2.1.296', events }, null, 1) + '\n')
