// Pure: an Edit's or NotebookEdit's result becomes a `fileEdited` action, or null when nothing was written.
import type { FileEdited } from '../model/fileEdited'
import { importCandidates } from './imports'
import { changedLine, count, countLines, type Hunk } from './measure'

type EditResult = { oldString?: string; newString: string; originalFile?: string | null; replaceAll?: boolean; structuredPatch: Hunk[]; staged?: boolean }
type NotebookResult = { new_source: string; old_source?: string; error?: string }

/** F06-R7: the whole file after the edit, from the text it had before; null when the result doesn't carry that, or the old string isn't in it as written (Claude Code matches curly quotes too). */
function editedText({ originalFile, oldString, newString, replaceAll }: EditResult): string | null {
  if (!originalFile || !oldString || !originalFile.includes(oldString)) return null
  return replaceAll ? originalFile.replaceAll(oldString, () => newString) : originalFile.replace(oldString, () => newString)
}

export function editAction(path: string, r: EditResult, cwd: string, importEdges: boolean): FileEdited | null {
  if (r.staged) return null
  const text = importEdges ? editedText(r) : null, whole = text === null ? undefined : importCandidates(text, path, cwd)
  return {
    type: 'fileEdited', path, added: count(r.structuredPatch, '+'), removed: count(r.structuredPatch, '-'), line: changedLine(r.structuredPatch),
    ...(whole && { isWhole: true }), imports: whole ?? (importEdges ? importCandidates(r.newString, path, cwd) : undefined), // a file too long to read whole still has a new string
  }
}

// A notebook has no patch, so `line` stays as it was.
export function notebookEditAction(path: string, r: NotebookResult): FileEdited | null {
  if (r.error) return null
  return { type: 'fileEdited', path, added: countLines(r.new_source), removed: countLines(r.old_source), line: null }
}
