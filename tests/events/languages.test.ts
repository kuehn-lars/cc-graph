import { expect, test } from 'claude-code/testing'
import { languages } from '../../scripts/languages.mjs'

// `check-calls.mjs` runs this over the README and the language entries themselves.
const entries = "const typescript: Language = {\n  names: ['TypeScript', 'JavaScript'],\n}\nconst python: Language = {\n  names: ['Python'],\n}\n"
const readme = (list: string) => `Import lines and blind spots (files nobody opened) work in ${list}. All else works in C# too.`

test('F19-AC1 the README lists exactly the languages the code knows, and a difference either way is named', () => {
  expect(languages(readme('TypeScript, JavaScript and Python'), entries)).toEqual([])
  expect(languages(readme('TypeScript and JavaScript'), entries)).toEqual(['README.md leaves out Python, which the code knows'])
  expect(languages(readme('TypeScript, JavaScript, Python and Go'), entries)).toEqual(["README.md lists Go, which the code doesn't know"])
  expect(languages(readme('TypeScript, JavaScript and Python'), entries.replace("'Python'", "'Python', 'C++'"))).toEqual(['README.md leaves out C++, which the code knows'])
})

test('F19-AC1 a README without the list fails, and so do entries without names', () => {
  expect(languages('Works everywhere.', entries)).toEqual(['README.md: "Import lines and blind spots (…) work in …" is missing'])
  expect(languages(readme('Python'), '')).toEqual(['hooks/parse/imports.ts: no language entry has `names`'])
})
