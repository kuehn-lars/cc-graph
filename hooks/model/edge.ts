// Pure: the edges of the graph.
import type { Edge } from '../../types'

/** What tells one edge from another: there is one per pair, in each direction. */
export const edgeKey = (e: Edge) => `${e.from}\0${e.to}`
