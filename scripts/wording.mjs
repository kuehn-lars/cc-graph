// GLOSSARY.md: the words its `_Avoid_:` lines rule out, where `sources` use them, as `file:line: word, which the glossary calls term`. Pure, so check-calls.mjs and a test share it.
export function avoided(glossary, sources) {
  const words = [...glossary.matchAll(/^\*\*(.+)\*\*:\n(?:(?!\*\*).*\n)*?_Avoid_: (.+)$/gm)].flatMap(([, term, list]) => list.split(', ').map(word => ({ term, word })))
  return sources.flatMap(({ file, src }) => src.split('\n').flatMap((line, i) =>
    words.filter(({ word }) => line.toLowerCase().includes(word.toLowerCase())).map(({ term, word }) => `${file}:${i + 1}: ${word}, which the glossary calls ${term}`)))
}
