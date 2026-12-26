// Pure: the import lines in the pictures of the graph (F10), as markup.
import { HEAD, type Curve } from '../layout/curves'
import type { Ink } from './svg'

/** A line in the ink of its group; a blind one is dashed (NFR-A1). */
export const wire = ({ d, blind }: Curve, width?: number) => `<path d="${d}"${width ? ` stroke-width="${width}"` : ''}${blind ? ' stroke-dasharray="5 4"' : ''}/>`
/** Lines of one ink, each with a head at the end that is imported. Their opacity is the group's, so that where lines cross they are no brighter. */
export const wireGroup = (ink: WireInk, width: number | null, opacity: number, wires: string[]) => (wires.length ? `<g fill="none" stroke="var(--${ink})"${width ? ` stroke-width="${width}"` : ''} stroke-linecap="round" marker-end="url(#to-${ink})"${opacity < 1 ? ` opacity="${Math.round(opacity * 100) / 100}"` : ''}>${wires.join('')}</g>` : '')

const INKS = ['wire', 'red', 'claude'] as const satisfies Ink[]
export type WireInk = (typeof INKS)[number]
/** What the markup of the lines refers to: the heads. */
export const WIRE_DEFS = INKS.map(ink => `<marker id="to-${ink}" viewBox="0 0 7 8" refX="1" refY="4" markerWidth="${HEAD}" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L7 4L0 8z" fill="var(--${ink})"${ink === 'wire' ? ' fill-opacity=".8"' : ''}/></marker>`).join('')
