# The mod never reads files

Reading files would cost the person privacy and time, and would show knowledge Claude doesn't have. So import edges come only from text that Claude's own tool results carried, and the reverse direction comes from `git grep`. The mod never calls `$.fs`.

Which file an import names is asked of git, by name alone: `git ls-files` lists the files that exist, and no content is read. So `./db` leads to `db/index.ts` where that is the file, and an alias such as `@/lib/x` to the nearest `lib/x` above the importer. The configuration that defines an alias is not read.

The price is guessing where git can't answer: without a repository, with `blindSpots` off, for a file outside the repository and in a submodule. A relative import's extension is then unconfirmed (`guessed`), and an alias has no edge, until Claude opens the file. Symbolic links are not resolved.
