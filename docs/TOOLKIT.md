# The file reader toolkit

Reader as a library to build on: messy files into typed rows, each value with its unit, basis, printed words, page and file. TypeScript, run as it is (no build step), Node 22.13 or newer. Every example below runs with no key and makes no call.

Each run starts with Node's notice `ExperimentalWarning: SQLite is an experimental feature`: Reader keeps its rows in Node's built-in `node:sqlite`, which Node 22 still marks experimental. The notice is only a notice; the examples still work and their output follows it.

```bash
npx tsx examples/toolkit/1-read-a-sheet.ts
```

```bash
npx tsx examples/toolkit/2-your-own-schema.ts
```

```bash
npx tsx examples/toolkit/3-your-own-model.ts
```

## The pieces

| You want to | Use |
|---|---|
| Open a store and read files | `openReader({ dataDir?, model? })`, then `reader.read({ file, schema, map?, sourceKind? })` |
| Say what rows you want | `parseSchema({...})`, or `loadSchema("price_list")` for a starter |
| Read a sheet, CSV or text table with no model | `map` on `read`, a `ColumnMap` (see the README's column map section) |
| Read PDFs and anything else | a key in `.env`, or your own `Model` (example 3) |
| The table, an export, the history | `reader.rows`, `reader.export(schema, "csv" | "json")`, `reader.history`, `reader.series`, `reader.diff` |
| Put right what was read wrong | `reader.correct`, `confirm`, `settle`, `undo`, `comment` |
| Clean a table without a schema | `reader clean` at the command, or `cleanTable` in `src/clean.ts` |
| Score reads against your own answer keys | `score` in `src/score.ts`, `reader compare` |

`src/index.ts` is the whole surface. Anything not exported from it may change.

## The rules your code can rely on

- A value the file does not state is `null` with `raw` "Not stated". A value of the wrong type is `null` with its printed words kept, and a flag.
- `read` does not throw for a file it cannot read: the result says why, in one sentence, and nothing of it is stored.
- One transaction per file. A file read again replaces its own earlier rows and keeps the earlier readings on record.
- Your own `Model` is two functions, `sandbox` and `page`. What it hands back goes through the same checks as the vendor's.

## What is not promised yet

There has been no release, so the surface may change before 1.0 (`VERSIONS.md`). It is not published to npm. Use it from a checkout.
