declare const console: { log(line: string): void } // the engine has it, the types of a mod don't

// The suite runs its files in parallel, so a measurement carries the other files' load, on a busy CI machine until they are done.
const PATIENCE_MS = 60_000
const CLOSE_MS = 10_000

/** Measures until a result is under the limit, and throws with what it saw when the patience runs out. Only what is always too slow fails; what passes late warns. */
export async function expectUnder(limit: number, measure: () => number | Promise<number>, what = 'the best run', now = () => performance.now(), say = (line: string) => console.log(line)): Promise<void> {
  const begin = now()
  const all: number[] = []
  do {
    all.push(await measure())
    if (all.at(-1)! < limit) {
      const took = now() - begin
      // GitHub shows such a line on the run and the pull request. A speed test that needed this long is red on the next slow machine.
      if (took > CLOSE_MS) say(`::warning title=A speed test is close to its limit::${what} took ${Number(all.at(-1)!.toPrecision(4))} after ${Math.round(took / 1000)} s and ${all.length} runs, and the limit is ${limit}.`)
      return
    }
  } while (now() - begin < PATIENCE_MS)
  all.sort((a, b) => a - b)
  const [best, median, slowest] = [all[0]!, all[all.length >> 1]!, all.at(-1)!].map(n => Number(n.toPrecision(4)))
  throw new Error(`${what} took ${best}, and the limit is ${limit}. ${all.length} runs: median ${median}, slowest ${slowest}. Close together, the code is slow: compare the Claude Code versions in CI. Far apart, the machine is busy.`)
}
