// The suite runs its files in parallel, so a measurement carries the other files' load, on a busy CI machine until they are done.
const PATIENCE_MS = 60_000

/** Measures until a result is under the limit, and throws with what it saw when the patience runs out. Only what is always too slow fails. */
export async function expectUnder(limit: number, measure: () => number | Promise<number>, what = 'the best run', patience = PATIENCE_MS): Promise<void> {
  const begin = performance.now()
  const all: number[] = []
  do {
    all.push(await measure())
    if (all.at(-1)! < limit) return
  } while (performance.now() - begin < patience)
  all.sort((a, b) => a - b)
  const [best, median, slowest] = [all[0]!, all[all.length >> 1]!, all.at(-1)!].map(n => Number(n.toPrecision(4)))
  throw new Error(`${what} took ${best}, and the limit is ${limit}. ${all.length} runs: median ${median}, slowest ${slowest}. Close together, the code is slow: compare the Claude Code versions in CI. Far apart, the machine is busy.`)
}
