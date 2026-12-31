import type { ImportTarget, Linked } from '../model/imports'
import { isAbs, normalize } from './path'

// Pure: F06. The imports of a text Claude's own tool result carried, one entry per language (F06 Implementation decisions).
type Language = {
  /** What the README calls it: `scripts/languages.mjs` compares the two (F19-AC1). */
  names: string[]
  extensions: string[]
  /** Every module specifier the text names, in order, bare ones included. */
  specifiers: (text: string) => string[]
  /** What one specifier can mean, as node paths (I4), in the order the language tries them; null for a specifier it does not link. `from` is the file that names it. */
  targetFor: (specifier: string, from: Importer) => ImportTarget | null
  /** True for a specifier that may only link to a file something vouches for: an opened node, or git (F06-R3, R4, R5). */
  existingOnly: (specifier: string) => boolean
}

const TS_FAMILY = ['.ts', '.tsx', '.mts', '.cts']
const JS_FAMILY = ['.js', '.jsx', '.mjs', '.cjs']
const CODE = [...TS_FAMILY, ...JS_FAMILY]
// `./util.js` in a TypeScript file names `util.ts` or `util.tsx`, as TypeScript resolves it.
const TWINS: Record<string, string[]> = { '.js': ['.ts', '.tsx'], '.jsx': ['.tsx'], '.mjs': ['.mts'], '.cjs': ['.cts'] }
const extOf = (path: string) => /\.[^./]+$/.exec(path)?.[0] ?? ''
const dirOf = (path: string) => path.slice(0, path.lastIndexOf('/') + 1)

/** The `folders` with `below` under each (`../ui/`), as node paths (I4): relative inside the working directory, absolute outside. */
const under = (folders: string[], below: string, workingDir: string) =>
  folders.map(f => (/(^|\/)\.\.?\//.test(below) || isAbs(f) ? normalize(`${isAbs(f) ? '' : workingDir + '/'}${f}${below}x`, workingDir).slice(0, -1) : f + below))
/** The file whose imports are read: the `folders` with `below` under them, its own `beside` it or its `roots`. Each list is worked out once, because a file names many imports of one folder and the hook waits for all of them (NFR-P1). */
type Importer = { path: string; beside: (below: string) => string[]; roots: (below: string) => string[] }
function importerOf(path: string, workingDir: string): Importer {
  const once = (starts: () => string[]) => {
    const known = new Map<string, string[]>()
    let folders: string[] | undefined
    return (below: string) => {
      const found = known.get(below) ?? under(folders ??= starts(), below, workingDir)
      known.set(below, found)
      return found
    }
  }
  return { path, beside: once(() => [dirOf(path)]), roots: once(() => rootsOf(path)) }
}
/** `../ui/button` in its two parts, `../ui/` and `button`; a path that names a folder (`..`, `x/`) has no second. */
const split = (path: string) => { const p = /(^|\/)\.\.?$/.test(path) ? `${path}/` : path; return [dirOf(p), p.slice(dirOf(p).length)] as const }

/** F06-R5: the folders a path that names none may start from: the `src` the importer is in, then each folder above the importer's own and its `src`, the nearest first, so a package of a monorepo finds its own files; the importer's own last. Which one an alias means is in a configuration the mod doesn't read, so only a file that exists counts. */
function rootsOf(importer: string): string[] {
  const above: string[] = [] // the importer's own folder first
  for (let d = dirOf(importer); d && d !== '/'; d = dirOf(d.slice(0, -1))) above.push(d)
  if (!isAbs(importer)) above.push('')
  const src = above.find(d => /(^|\/)src\/$/.test(d))
  return [...new Set([...(src ? [src] : []), ...[...above.slice(1), ...above.slice(0, 1)].flatMap(d => [d, `${d}src/`])])]
}

// A comment, which may stand inside a list of names or before the path of a dynamic import. It matches in one way only: where a shorter one would do too, a list of commented members takes exponential time, and the engine gives up on the rest of the text.
const COMMENT = String.raw`\/\/[^\n]*(?![^\n])|\/\*(?:[^*]|\*(?!\/))*\*\/`
// Left to right, so a comment or string that starts earlier swallows what looks like an import inside it.
// ponytail: a regex literal or a `${}` holding a quote can still confuse this; a real tokenizer if a recording shows it.
const TS_TOKENS = new RegExp([
  COMMENT,
  String.raw`\b(?:import|export)\b(?:[^'"` + '`' + String.raw`;=()\/]|${COMMENT})*?\bfrom\s*(['"])(.+?)\1`,
  String.raw`\bimport\s*(['"])(.+?)\3`,
  String.raw`(?<![.\w$])(?:require|import)\s*\(\s*(?:(?:${COMMENT})\s*)*(['"` + '`' + String.raw`])(.+?)\5\s*[,)]`,
  String.raw`'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|` + '`(?:\\\\.|[^`\\\\])*`',
].join('|'), 'g')

const RELATIVE = /^\.\.?(\/|$)/
/** F06-R5: what an alias leaves to look for: `lib/x` of `@/lib/x`, `~/lib/x`, `#lib/x`, `$lib/x` and of `lib/x` itself (a `baseUrl`), null for a package's plain name. */
const unaliased = (spec: string) => /^(?:~~|[@~#$])?\/?((?:[^/]+\/)+[^/]+|(?<=\/)[^/]+)$/.exec(spec)?.[1] ?? null
/** `./logo.svg?react` names `./logo.svg` (Vite). */
const bare = (spec: string) => spec.replace(/\?.*$/, '')

/** The endings to try, for a TypeScript importer and for a JavaScript one: of a name, and of a folder's index. */
const endings = (exts: string[]) => ({ files: exts, all: [...exts, ...exts.map(x => `/index${x}`)] })
const TS_ENDINGS = endings([...CODE, '.d.ts']), JS_ENDINGS = endings([...JS_FAMILY, ...TS_FAMILY, '.d.ts'])

/** The files a name may stand for beside each other, in the order TypeScript, or for a JavaScript importer Node, tries them; no name is the folder itself. */
function moduleFiles(name: string, ts: boolean): string[] {
  const written = extOf(name), { files, all } = ts ? TS_ENDINGS : JS_ENDINGS
  if (CODE.includes(written)) return [...(ts ? TWINS[written] ?? [] : []).map(t => name.slice(0, -written.length) + t), name]
  if (!name) return files.map(x => `index${x}`)
  const tried = all.map(x => name + x)
  return written ? [name, ...tried] : tried
}

const typescript: Language = {
  names: ['TypeScript', 'JavaScript'],
  extensions: CODE,
  specifiers: text => [...text.matchAll(TS_TOKENS)].flatMap(m => m[2] ?? m[4] ?? m[6] ?? []).filter(s => !s.includes('${')),
  targetFor(spec, from) {
    const path = bare(spec), isRelative = RELATIVE.test(path), rest = isRelative ? path : unaliased(path)
    if (rest === null || path.includes(':')) return null // F06-R5: packages, `node:`
    const [below, name] = split(rest)
    return { folders: isRelative ? from.beside(below) : from.roots(below), names: moduleFiles(name, TS_FAMILY.includes(extOf(from.path))) }
  },
  // `./styles.css` may be a stylesheet and `./user.service` may be `user.service.ts`: only a file that exists tells them apart.
  existingOnly: spec => !RELATIVE.test(spec) || (extOf(bare(spec)) !== '' && !CODE.includes(extOf(bare(spec)))),
}

// ponytail: a statement after `;` or `:` (`if TYPE_CHECKING: import x`), a line continuation (`\`) or a `)` inside a string in a parenthesised list can still confuse this; a real tokenizer if a recording shows it.
// Left to right like TS_TOKENS; statements start a line, after the number `cat -n` puts there. Groups: 1 `from` module, 2|3 its names, 4 `import` list.
const PY_TOKENS = new RegExp([
  String.raw`#[^\n]*`,
  String.raw`"""[\s\S]*?"""|'''[\s\S]*?'''`,
  String.raw`"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'`,
  String.raw`^(?: *\d+\t)?[ \t]*from[ \t]+(\.*[A-Za-z_][\w.]*|\.+)[ \t]+import[ \t]*(?:\(([^)]*)\)|([^\n#;]*))`,
  String.raw`^(?: *\d+\t)?[ \t]*import[ \t]+([^\n#;]*)`,
].join('|'), 'gm')

/** The first word of each comma-separated item (`a as b, c` gives `a`, `c`), comments dropped; `*` gives none. */
const pyNames = (list: string) =>
  list.replace(/#[^\n]*/g, '').split(',').flatMap(i => /^\s*([A-Za-z_][\w.]*)/.exec(i)?.[1] ?? [])

const python: Language = {
  names: ['Python'],
  extensions: ['.py'],
  // `from . import x` names the module `.x`. `from .a import x` names `.a`, and `.a:x`: x may be a module in the package a.
  specifiers: text => [...text.matchAll(PY_TOKENS)].flatMap(m => {
    if (m[1] === undefined) return pyNames(m[4] ?? '')
    const names = pyNames(m[2] ?? m[3] ?? '')
    return /^\.+$/.test(m[1]) ? names.map(n => m[1] + n) : [m[1], ...names.map(n => `${m[1]}:${n}`)]
  }),
  targetFor(spec, from) {
    const dots = /^\.*/.exec(spec)![0].length
    const [below, name] = split(spec.slice(dots).replace(/[.:]/g, '/'))
    // F06-R4: an absolute module starts at the working directory or a package root above the importer. One word is looked for at the top alone: `import logging` beside a `logging.py` means Python's own.
    const folders = dots ? from.beside('../'.repeat(dots - 1) + below) : below ? from.roots(below) : ['', 'src/']
    return { folders, names: [`${name}.py`, `${name}/__init__.py`] }
  },
  existingOnly: spec => !spec.startsWith('.') || spec.includes(':'),
}

const languages: Language[] = [typescript, python]
const MAX_CHARS = 200_000 // F06-R9

const languageOf = (path: string) => languages.find(l => l.extensions.includes(extOf(path)))

/** F06-R2, R11: the specifiers the text of `path` names, none for a file of no known language. */
export const importsIn = (text: string, path: string): string[] =>
  text.length > MAX_CHARS ? [] : languageOf(path)?.specifiers(text) ?? []

/** What the linkable imports in `text` can mean, one entry per specifier; undefined where the text can't say: it is too long, or in no known language. */
export function importCandidates(text: string, importer: string, workingDir: string): ImportTarget[] | undefined {
  const lang = languageOf(importer)
  if (!lang || text.length > MAX_CHARS) return undefined
  const from = importerOf(importer, workingDir)
  return [...new Set(importsIn(text, importer))].flatMap(s => {
    const target = lang.targetFor(s, from)
    return target ? [{ ...target, ...(lang.existingOnly(s) && { existing: true }) }] : []
  })
}

// What nobody imports to read: linked once Claude opens it, not looked up.
const ASSET = /\.(avif|eot|gif|ico|jpe?g|mp[34]|otf|pdf|png|svg|ttf|wav|web[mp]|woff2?)$/i
const literal = (path: string) => path.replace(/[\\*?[\]]/g, '\\$&')

/** What to ask `git ls-files` at the top of a repository, and how to read its answer. */
export type FileQuery = { pathspecs: string[]; answer: (stdout: string) => Pick<Linked, 'exists' | 'settled'> }

/**
 * F06-R6: which of the files these imports can mean exist. One pathspec for all extensions of a name. `answer` reads what `ls-files -z -t` printed in `root`, for these pathspecs or for all files: a letter and a path each, `R` for a tracked file that is gone from the disk.
 * An import is `settled` when git lists its importer and could list its file: it can't say what is outside the repository or in a submodule.
 * Null when `workingDir` isn't in `root` as they are written: git's names then say nothing about the graph's.
 */
export function fileQuery(importers: Linked['importers'], root: string, workingDir: string): FileQuery | null {
  const [top, dir] = [root, workingDir].map(d => `${normalize(d, '').replace(/\/$/, '')}/`) as [string, string]
  if (!dir.startsWith(top)) return null
  /** Git's name for a node path, null outside the repository; a folder's prefix works as well. */
  const named = (path: string) => { const full = isAbs(path) ? path : dir + path; return full.startsWith(top) ? full.slice(top.length) : null }
  const names = new Map<string, string>() // by git's name for a file, its node path
  const lookedUp: [importer: string, target: ImportTarget][] = [], specs = new Set<string>()
  const add = (folder: string, name: string) => {
    const at = named(folder)
    if (at === null) return false
    names.set(at + name, folder + name)
    specs.add(`:(glob)${literal((at + name).replace(/(\.d)?\.[^./]+$/, ''))}.*`)
    return true
  }
  for (const [from, imports] of importers) {
    if (!add('', from)) continue
    for (const i of imports) if (!ASSET.test(i.names[0]!) && i.folders.filter(f => i.names.filter(n => add(f, n)).length).length) lookedUp.push([from, i])
  }
  return {
    pathspecs: lookedUp.length ? [...specs] : [],
    answer(stdout) {
      const lines = stdout.split('\0'), gone = new Set(lines.flatMap(l => (l[0] === 'R' ? [l.slice(2)] : [])))
      const exists = new Set(lines.flatMap(l => (gone.has(l.slice(2)) ? [] : names.get(l.slice(2)) ?? [])))
      return { exists, settled: new Set(lookedUp.flatMap(([from, i]) => (exists.has(from) ? [i] : []))) }
    },
  }
}
