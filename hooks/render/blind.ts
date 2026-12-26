// Pure: F07-R10. The blind spots, for the section of the list and the count in the meter.
import type { FileNode, Graph } from '../../types'
import { fileName } from '../layout/seed'

/** The blind spots, newest first: a ghost that imports a changed file, "imports login.ts, never opened", and a file a command changed unseen, with its reason. */
export function blindSpots(graph: Graph): { file: FileNode; reason: string }[] {
  const spots = Object.values(graph.files).flatMap(file => {
    const edge = file.state === 'ghost' ? graph.edges.find(e => e.from === file.path && e.blind) : undefined
    const reason = edge ? `imports ${fileName(edge.to)}, never opened` : file.change === 'blind' ? file.reason : null
    return reason ? [{ file, reason }] : []
  })
  return spots.reverse().sort((a, b) => b.file.touched - a.file.touched) // reversed first: of equal age, the one added later is newer
}

/** Whether a file is a blind spot by what it imports or by its own change: the last to leave a picture without room for all. */
export function isUnseenIn(graph: Graph): (file: FileNode) => boolean {
  const importers = new Set(graph.edges.filter(e => e.blind).map(e => e.from))
  return file => file.change === 'blind' || importers.has(file.path)
}
