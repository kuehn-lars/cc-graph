import { expect, test } from 'claude-code/testing'
import { oldestVersion } from '../../scripts/oldest.mjs'

// `check-calls.mjs` runs this scan over the files themselves.
const texts = {
  '.claude-plugin/plugin.json': '{ "name": "cc-graph", "engines": { "claude-code": ">=2.1.352" } }',
  'README.md': '[![Claude Code](https://img.shields.io/badge/Claude_Code-%E2%89%A5_2.1.352-D97757)](x)\nNeeds Claude Code v2.1.352 or later, in the terminal.\nscripts/check.sh 2.1.352  # the same on the oldest\n',
  'docs/non-functional-requirements.md': '| NFR-C1 | Works on Claude Code v2.1.352 or later. | CI matrix | v0.1 |\n',
  'docs/architecture.md': '- CC Graph needs Claude Code v2.1.352.\n',
  '.github/workflows/ci.yml': "        claude: ['2.1.352', 'latest'] # NFR-C1\n",
}
type File = keyof typeof texts
const withText = (file: File, from: string, to: string) => ({ ...texts, [file]: texts[file].replace(from, to) })

test('F18-AC1 the manifest, the badge and the text of the README, NFR-C1, the architecture and CI name the same oldest version, and a different one in any of them fails', () => {
  expect(oldestVersion(texts)).toEqual([])
  const other = (file: File, from: string) => oldestVersion(withText(file, from, from.replace('2.1.352', '2.1.295')))
  expect(other('README.md', '_2.1.352-')).toEqual(['README.md names 2.1.295, and the manifest 2.1.352'])
  expect(other('README.md', 'v2.1.352')).toEqual(['README.md names 2.1.295, and the manifest 2.1.352'])
  expect(other('README.md', 'check.sh 2.1.352')).toEqual(['README.md names 2.1.295, and the manifest 2.1.352'])
  expect(other('docs/non-functional-requirements.md', 'v2.1.352')).toEqual(['docs/non-functional-requirements.md names 2.1.295, and the manifest 2.1.352'])
  expect(other('docs/architecture.md', 'v2.1.352')).toEqual(['docs/architecture.md names 2.1.295, and the manifest 2.1.352'])
  expect(other('.github/workflows/ci.yml', "'2.1.352'")).toEqual(['.github/workflows/ci.yml names 2.1.295, and the manifest 2.1.352'])
  expect(other('.claude-plugin/plugin.json', '>=2.1.352').length).toBe(6)
  const later = Object.fromEntries(Object.entries(texts).map(([file, text]) => [file, text.replaceAll('2.1.352', '3.0.1')]))
  expect(oldestVersion(later)).toEqual([])
  expect(oldestVersion({ ...later, 'docs/architecture.md': '- CC Graph needs Claude Code v3.0.0.\n' })).toEqual(['docs/architecture.md names 3.0.0, and the manifest 3.0.1'])
})

test('F18-AC1 a place that names no version fails too, and so does a manifest without a range', () => {
  expect(oldestVersion(withText('README.md', '_2.1.352-', '_newest-'))).toEqual(['README.md: the badge names no version'])
  expect(oldestVersion(withText('README.md', 'v2.1.352 or later', 'a new version'))).toEqual(['README.md: the text names no version'])
  expect(oldestVersion(withText('docs/non-functional-requirements.md', 'v2.1.352 or later', 'the newest'))).toEqual(['docs/non-functional-requirements.md: NFR-C1 names no version'])
  expect(oldestVersion(withText('.github/workflows/ci.yml', "'2.1.352', ", ''))).toEqual(['.github/workflows/ci.yml: the matrix names no version'])
  expect(oldestVersion(withText('.claude-plugin/plugin.json', '>=2.1.352', '*'))).toEqual(['.claude-plugin/plugin.json: engines["claude-code"] is not ">=" and a version'])
})
