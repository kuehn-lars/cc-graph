#!/usr/bin/env node
// Finds relative links in the tracked Markdown files whose target is not in the repository.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))

const problems = []
for (const file of execFileSync('git', ['ls-files', '-z', '*.md'], { encoding: 'utf8' }).split('\0').filter(Boolean))
  for (const m of readFileSync(file, 'utf8').matchAll(/\]\(([^)\s]+)\)|(?:src|srcset|href)="([^"\s]+)"/g)) {
    const link = m[1] ?? m[2]
    if (/^([a-z][a-z+.-]*:|#)/i.test(link)) continue
    if (!existsSync(join(dirname(file), decodeURI(link.split('#')[0])))) problems.push(`${file}: ${link}`)
  }
console.log([...problems, `check-links: ${problems.length} problems`].join('\n'))
process.exit(problems.length ? 1 : 0)
