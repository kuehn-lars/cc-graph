// A render only reads, and records what it drew: what a `ui.render` hook of `sources` changes of the module's variables, as `name: file:line`, but for the ones below. Pure, so check-calls.mjs and a test share it.
// A variable is changed where it is assigned, where a method that changes it is called on it or on what was got from it, and where it is handed to a function, which may do either.
const ALLOWED = {
  pulses: 'a render ends the light that runs over the frame before it',
  drawn: 'the size of the raster it drew, which a frame of the light must have',
  stood: 'how it drew the graph in the terminal, so that the next render leaves it and its card there',
  layers: 'the pointer layer it drew, which says what a post of that layer may ask for',
  cards: 'where it drew the card, so that the next render leaves it there',
  playing: 'what nobody can see happen is not played later, and what has played out goes',
  pictures: 'a cache of what a picture was placed on',
  placings: 'a cache of where a graph was placed',
}
const CHANGES = 'set|clear|delete|add|push|pop|shift|unshift|splice|sort|reverse|fill'

export function renderWrites(sources) {
  return sources.flatMap(({ file, src }) => {
    const lets = [...src.matchAll(/^let (\w+)/gm)].map(m => m[1]), holders = [...src.matchAll(/^const (\w+)(?:: [^=]+)? = (?:new (?:Map|Set)\b|\[|\{)(?!.* as const$)/gm)].map(m => m[1])
    return [...src.matchAll(/^  on\('ui\.render'[\s\S]*?^  \}\)/gm)].flatMap(hook => {
      const found = new Map() // by its place in the hook, as one place can be a change in two ways
      const look = (name, as, how) => { for (const m of hook[0].matchAll(new RegExp(`(?<![\\w.'])${as}${how}`, 'g'))) found.set(m.index, name) }
      for (const name of lets.filter(n => !(n in ALLOWED))) look(name, name, '(?:\\+\\+|--| (?:[-+*/|&?]|\\|\\||&&|\\?\\?)?= )')
      for (const name of [...lets, ...holders].filter(n => !(n in ALLOWED))) {
        const aliases = [...hook[0].matchAll(new RegExp(`(\\w+) = ${name}\\.get\\(`, 'g'))].map(m => m[1])
        for (const as of [name, ...aliases]) look(name, as, `(?:\\.get\\([^)]*\\))?\\??\\.(?:${CHANGES})\\(`)
      }
      for (const name of holders.filter(n => !(n in ALLOWED))) look(name, name, '(?=[,)])')
      return [...found].sort(([a], [b]) => a - b).map(([at, name]) => `${name}: ${file}:${src.slice(0, hook.index + at).split('\n').length}`)
    })
  })
}
