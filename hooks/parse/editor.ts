/** F14-R4: what an empty setting means; the manifest's default. */
const DEFAULT = 'code -g {path}:{line}'

/**
 * F11-R6, NFR-S4: the argument list that opens `path` at `line`. `command` is split on whitespace first and filled in second, so a path never becomes an extra argument;
 * in one pass, so a path that holds `{line}` or `$&` stays as it is; and after the program, so a file is never what runs. F14-R4: a command without `{path}` gets the path last.
 */
export function editorArgs(command: string, path: string, line: number): string[] {
  const [program, ...args] = (command.trim() || DEFAULT).split(/\s+/)
  if (!args.some(a => a.includes('{path}'))) args.push('{path}')
  return [program!, ...args.map(arg => arg.replace(/\{(path|line)\}/g, (_, name) => (name === 'path' ? path : String(line))))]
}

/** F11-R7: why the editor did not open, in one line: the first one of `said` that has text, else `otherwise`. */
export const editorFailure = (said: string, otherwise = ''): string => said.split('\n').map(l => l.trim()).find(Boolean) ?? otherwise
