# Contributing

Thank you for looking. Reader is small on purpose. A good change keeps it that way.

## Set up

```bash
sh setup.sh
```

Then, before you send anything:

```bash
npm run check
```

```bash
npm test
```

```bash
npm run scan
```

The tests need no key and make no network call. `npm run ci` runs everything CI runs: the type check, the linter, the format check, the rule checks (`npm run rules`) and the tests. Read `ARCHITECTURE.md` first; it is one page.

## Your first change

1. Read `ARCHITECTURE.md` (one page) and the current version in `VERSIONS.md`. Work outside the current version waits, unless it fixes a bug.
2. Open an issue first for anything larger than a small fix. Never attach a real file.
3. Make the change with a test that fails without it. A test checks what is stored, exported or shown, not which function was called.
4. Run `npm run ci`. If a rule check names a new catch, delete or text match, read it and add it to `quality/reviewed.json` or `quality/word-decisions.json` with a reason. If it names a new README line, add its proof to `quality/CLAIMS.md`.
5. Add a line to `CHANGELOG.md`, then open a pull request; its template is the checklist.

## The rules the code keeps

1. **Never guess.** A value the file does not state is `null` with raw "Not stated". A value of the wrong type is `null` with the printed words kept, and a flag. No default, no carry-over, no arithmetic to fill a gap.
2. **Code does not read words to decide what a value means.** The model types each value; code checks the type, converts units by the table, and saves. If you find yourself writing a regular expression that looks for a word in a document, it belongs in the instruction to the model, not in the check. (The stand-in model is the one exception: it is a stand-in.)
3. **Nothing refuses a whole file because of one bad line.** Flag it and go on. Only a read that hands back nothing at all fails.
4. **One transaction per document.** A document's rows are all saved or none are.
5. **Every value keeps where it came from.** Raw words, page, file. A change that drops one of them is a bug.
6. **Disagreements are recorded, never settled silently.**
7. **The model is behind two functions.** `sandbox` and `page` in `src/model/`. Nothing else may call a model.
8. **No real data in the repository.** Example files are made by `examples/make.ts` from invented names and figures. No real company, person, address, phone number or document, ever, including in tests and comments.

## Where things are

| File | What it does |
|---|---|
| `src/schema.ts` | The schema the user defines, checked |
| `src/text.ts`, `src/pages.ts` | A file's text, its pages, its layout fingerprint |
| `src/prompt.ts` | The instruction to the model, built from the schema |
| `src/extract.ts` | The loop: cache, one sandbox call, the cap, the page fallback |
| `src/handback.ts` | The check of what the model hands back |
| `src/units.ts` | The unit table and conversions |
| `src/store.ts`, `src/store/`, `src/trust.ts` | The local store, the save, corrections, forgetting, which reading shows |
| `src/read.ts` | One file through all of it |
| `src/model/` | The real model and the stand-in |
| `src/cli.ts`, `src/web/`, `src/index.ts` | The command, the web screen, the library entry |
| `src/settings.ts`, `src/log.ts`, `src/stopGuard.ts` | Every setting, the log, a run never left unfinished |

## Adding a file kind, a unit, a starter schema

- **A file kind:** add it to `src/text.ts` (`fileText`), give it a test in `test/pipeline.test.ts`, and say in `KNOWN_ISSUES.md` what it does not handle.
- **A unit:** add one line to `UNIT_TABLE` in `src/units.ts` with its measure and its size in the base unit, and a line to the units test. Cite where the factor comes from in your pull request.
- **A starter schema:** a JSON file in `schemas/`. Say in the pull request which real kind of file you read with it and how it went. A schema nobody has read against is listed as unproven in `KNOWN_ISSUES.md`.

## Writing

Plain words. Short sentences. No invented numbers: if it was not measured, do not give a figure. Say what does not work.

## Licence

By contributing you agree that your work is under the MIT licence of this repository.
