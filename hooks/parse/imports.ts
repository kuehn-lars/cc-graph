import type { ImportTarget } from '../model/imports'
import { isAbs, normalize } from './path'

// Pure: F06. The imports of a text Claude's own tool result carried, one entry per language (F06 Implementation decisions).
type Language = {
  extensions: string[]
  /** Every module specifier the text names, in order, bare ones included. */
  specifiers: (text: string) => string[]
  /** Ordered candidate paths for one specifier, as node paths (I4); none for a specifier the language does not link. */
  candidatesFor: (specifier: string, importer: string, workingDir: string) => string[]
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

/** `rel` against `folder` (`src/auth/`, or `` for the working directory), as a node path (I4): relative inside the working directory, absolute outside. */
const at = (folder: string, rel: string, workingDir: string) => (isAbs(folder) || /(^|\/)\.\.?(\/|$)/.test(rel) ? normalize(`${isAbs(folder) ? '' : workingDir + '/'}${folder}${rel}`, workingDir) : folder + rel)

/** F06-R5: the folders a path that names none may start from: the `src` the importer is in, then each folder above the importer's own and its `src`, the nearest first, so a package of a monorepo finds its own files; the importer's own last. Which one an alias means is in a configuration the mod doesn't read, so only a file that exists counts. */
function rootsOf(importer: string): string[] {
  const above: string[] = []
  for (let d = dirOf(importer); d && d !== '/'; d = dirOf(d.slice(0, -1))) above.push(d)
  if (!isAbs(importer)) above.push('')
  const src = above.find(d => /(^|\/)src\/$/.test(d))
  const [own, ...others] = above
  return [...new Set([...(src ? [src] : []), ...[...others, own!].flatMap(d => [d, `${d}src/`])])]
}

// A comment, which may stand inside a list of names or before the path of a dynamic import.
const COMMENT = String.raw`\/\/[^\n]*|\/\*[\s\S]*?\*\/`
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

/** The paths a specifier's own path may stand for, in the order TypeScript, or for a JavaScript importer Node, tries them. */
function moduleFiles(path: string, ts: boolean): string[] {
  const written = extOf(path)
  if (CODE.includes(written)) return [...(ts ? TWINS[written] ?? [] : []).map(t => path.slice(0, -written.length) + t), path]
  const exts = [...(ts ? CODE : [...JS_FAMILY, ...TS_FAMILY]), '.d.ts'], index = exts.map(x => `${path.replace(/\/$/, '')}/index${x}`)
  return /(^|\/)\.\.?\/?$|\/$/.test(path) ? index : [...(written ? [path] : []), ...exts.map(x => path + x), ...index] // `.`, `..` and `x/` name a folder
}

const typescript: Language = {
  extensions: CODE,
  specifiers: text => [...text.matchAll(TS_TOKENS)].flatMap(m => m[2] ?? m[4] ?? m[6] ?? []).filter(s => !s.includes('${')),
  candidatesFor(spec, importer, workingDir) {
    const path = bare(spec), rest = RELATIVE.test(path) ? path : unaliased(path)
    if (rest === null || path.includes(':')) return [] // F06-R5: packages, `node:`
    const names = moduleFiles(rest, TS_FAMILY.includes(extOf(importer)))
    return (rest === path && RELATIVE.test(path) ? [dirOf(importer)] : rootsOf(importer)).flatMap(root => names.map(n => at(root, n, workingDir)))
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
  extensions: ['.py'],
  // `from . import x` names the module `.x`. `from .a import x` names `.a`, and `.a:x`: x may be a module in the package a.
  specifiers: text => [...text.matchAll(PY_TOKENS)].flatMap(m => {
    if (m[1] === undefined) return pyNames(m[4] ?? '')
    const names = pyNames(m[2] ?? m[3] ?? '')
    return /^\.+$/.test(m[1]) ? names.map(n => m[1] + n) : [m[1], ...names.map(n => `${m[1]}:${n}`)]
  }),
  candidatesFor(spec, importer, workingDir) {
    const dots = /^\.*/.exec(spec)![0].length
    const module = spec.slice(dots).replace(/[.:]/g, '/')
    // F06-R4: an absolute module starts at the working directory or a package root above the importer. One word is looked for at the top alone: `import logging` beside a `logging.py` means Python's own.
    const roots = dots ? [dirOf(importer)] : module.includes('/') ? rootsOf(importer) : ['', 'src/']
    return roots.flatMap(root => ['.py', '/__init__.py'].map(x => at(root, (dots ? '../'.repeat(dots - 1) : '') + module + x, workingDir)))
  },
  existingOnly: spec => !spec.startsWith('.') || spec.includes(':'),
}

const languages: Language[] = [typescript, python]
const MAX_CHARS = 200_000 // F06-R9

const languageOf = (path: string) => languages.find(l => l.extensions.includes(extOf(path)))

/** F06-R2, R11: the specifiers the text of `path` names, none for a file of no known language. */
export const importsIn = (text: string, path: string): string[] =>
  text.length > MAX_CHARS ? [] : languageOf(path)?.specifiers(text) ?? []

/** F06-R3, R5: ordered candidate paths for one specifier of `importer`. */
export const candidatesFor = (specifier: string, importer: string, workingDir: string): string[] =>
  languageOf(importer)?.candidatesFor(specifier, importer, workingDir) ?? []

/** The candidates of every linkable import in `text`, one entry per specifier; undefined where the text can't say: it is too long, or in no known language. */
export function importCandidates(text: string, importer: string, workingDir: string): ImportTarget[] | undefined {
  const lang = languageOf(importer)
  if (!lang || text.length > MAX_CHARS) return undefined
  return [...new Set(importsIn(text, importer))].flatMap(s => {
    const candidates = lang.candidatesFor(s, importer, workingDir)
    return candidates.length ? [{ candidates, ...(lang.existingOnly(s) && { existing: true }) }] : []
  })
}

/** A path without its extension and without `/index` or `/__init__`: what an import calls it. */
const moduleName = (path: string) => path.replace(/(\.d)?\.[^./]+$/, '').replace(/\/(index|__init__)$/, '')

/** F06-R6: whether an import that could mean `a` could mean `b` as well: `db.ts` and `db/index.ts`, not `db.css`. */
export const isSameModule = (a: string, b: string) => languageOf(a) !== undefined && languageOf(a) === languageOf(b) && moduleName(a) === moduleName(b)

// What nobody imports to read: linked once Claude opens it, not looked up.
const ASSET = /\.(avif|eot|gif|ico|jpe?g|mp[34]|otf|pdf|png|svg|ttf|wav|web[mp]|woff2?)$/i
const literal = (path: string) => path.replace(/[\\*?[\]]/g, '\\$&')

/** F06-R6: the `git ls-files` arguments that list every file these imports could mean, seen from `workingDir` inside the repository `root`; one for all extensions of a name, so a path outside the repository has none. */
export function pathspecs(imports: ImportTarget[], root: string, workingDir: string): string[] {
  const depth = workingDir === root ? 0 : workingDir.slice(root.length + 1).split('/').length
  const within = (path: string) => (!isAbs(path) ? path : path.startsWith(`${root}/`) ? '../'.repeat(depth) + path.slice(root.length + 1) : null)
  const names = imports.filter(i => !ASSET.test(i.candidates[0] ?? '')).flatMap(i => i.candidates).flatMap(c => within(c) ?? [])
  return [...new Set(names.map(n => `:(glob)${literal(n.replace(/(\.d)?\.[^./]+$/, ''))}.*`))]
}

/** The node paths (I4) `git ls-files -z` printed in `workingDir`. */
export const listedFiles = (stdout: string, workingDir: string) => stdout.split('\0').filter(Boolean).map(f => normalize(`${workingDir}/${f}`, workingDir))
