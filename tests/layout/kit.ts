// Shared by the tests of the import lines: a path as the points it passes.
export type Point = [x: number, y: number]

/** The points of a path of `M`, `L`, `V`, `H`, `C` and `Q`, about two pixels apart. */
export function sampled(d: string): Point[] {
  const out: Point[] = []
  let [x, y] = [0, 0]
  for (const [, command, numbers] of d.matchAll(/([MLVHCQ])([^MLVHCQ]*)/g)) {
    const n = numbers!.trim().split(/[ ,]+/).map(Number)
    const [ax, ay, bx, by, tx, ty] = command === 'Q' ? [(x + 2 * n[0]!) / 3, (y + 2 * n[1]!) / 3, (n[2]! + 2 * n[0]!) / 3, (n[3]! + 2 * n[1]!) / 3, n[2]!, n[3]!] as const : command === 'C' ? n as [number, number, number, number, number, number] : command === 'V' ? [x, y, x, n[0]!, x, n[0]!] as const : command === 'H' ? [x, y, n[0]!, y, n[0]!, y] as const : [x, y, n[0]!, n[1]!, n[0]!, n[1]!] as const
    const steps = command === 'M' ? 1 : Math.max(1, Math.ceil((Math.abs(tx - x) + Math.abs(ty - y)) / 2))
    for (let i = 1; i <= steps; i++) {
      const t = i / steps, u = 1 - t, at = (a: number, b: number, c: number, e: number) => u ** 3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t ** 3 * e
      out.push([at(x, ax, bx, tx), at(y, ay, by, ty)])
    }
    ;[x, y] = [tx, ty]
  }
  return out
}
