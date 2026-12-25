// Pure: F07-R2, R3. The `git grep` that finds the files importing a changed one, and the confirmation of its hits.
import { targetOf, type ImportTarget } from '../model/imports'
import { importCandidates } from './imports'
import { normalize, worktreeOf } from './path'

export const PATHSPECS = ['*.ts', '*.tsx', '*.mts', '*.cts', '*.js', '*.jsx', '*.mjs', '*.cjs', '*.py']

const escape = (s: string) => s.replace(/[.^$*+?()[\]{}|\\]/g, '\\$&')

/**
 * An extended regular expression for the lines that import a file named like `path` without its extension (a changed `index` or `__init__` is named by its folder): a JavaScript or TypeScript import line (F06-R2) whose quoted specifier ends in `/name`, or a Python `from`/`import` line that holds the name.
 * Deliberately loose: `importersOf` confirms each hit. ponytail: one line at a time, so the names on the earlier lines of a multi-line import are not read.
 */
export function importPattern(path: string): string {
  const [, folder, base = ''] = /(?:([^/]+)\/)?([^/]+?)(?:\.[^./]+)?$/.exec(path)!
  const index = folder !== undefined && (base === 'index' || base === '__init__')
  const name = escape(index ? folder! : base)
  return `(import|export|require|from)[^'"]*['"][^'"]*/${name}${index ? `(/${base})?` : ''}(\\.[A-Za-z]+)?['"]|^[[:space:]]*(from|import)([[:space:]].*)?[^[:alnum:]_]${name}([^[:alnum:]_]|$)`
}

/** The hits of `git grep -n`: `file:line:text`. */
export const grepHits = (stdout: string) =>
  stdout.split('\n').flatMap(l => {
    const m = /^(.+?):\d+:(.*)$/.exec(l)
    return m ? [{ file: m[1]!, text: m[2]! }] : []
  })

/**
 * F07-R3: the hits that may import `changed`: the node path (I4) of each file, with the imports of its line that could mean it. `git grep` runs in `root`, so its paths are relative to it.
 * A file of an agent's worktree is skipped (F07-R15).
 */
export function importersOf(stdout: string, changed: string, root: string, cwd: string): [from: string, imports: ImportTarget[]][] {
  const out = new Map<string, ImportTarget[]>()
  for (const { file, text } of grepHits(stdout)) {
    const abs = `${root}/${file}`
    const path = normalize(abs, cwd)
    if (worktreeOf(abs, cwd) || path === changed) continue
    const imports = (importCandidates(/^\s*}/.test(text) ? `import ${text}` : text, path, cwd) ?? []).filter(i => targetOf(i, p => p === changed))
    if (imports.length) out.set(path, [...(out.get(path) ?? []), ...imports])
  }
  return [...out]
}

/** Whether another file, if it exists, comes before `changed` for one of these imports: `./x` means `x.ts` before `x.js`, and `@/lib/x` the package's own file before the top one's. */
export const isDoubtful = (importers: [string, ImportTarget[]][], changed: string) => importers.some(([, imports]) => imports.some(i => targetOf(i, () => true) !== changed))
