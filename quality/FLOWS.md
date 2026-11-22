# The main flows and the outcome that proves each

For each flow the README names: the test, and what it asserts about the **result a user cares about** (what is stored, exported or shown), not about which functions were called. `scripts/check-claims.mjs` fails if a test named here is gone.

| Flow | Test | The outcome asserted |
|---|---|---|
| Read files with a model (the stand-in plays it) | `test/pipeline.test.ts`: "the four example files, read with the stand-in model" | The rows stored, value by value, with kept words, conflicts and the kept parser |
| Read a sheet with no model | `test/mapread.test.ts`: "the golden sheets, CSVs and text tables read by their maps" | The scored values of 24 documents: none wrong, missed or invented |
| A failed read | `test/pipeline.test.ts`: "a save that fails part way stores nothing of the document" | Nothing of the document is in the store |
| A read held for review | `test/pipeline.test.ts`: "a read held for review saves nothing until it is released" | No rows until released, then the rows |
| Export | `test/mapread.test.ts`: "a value read from a sheet or a CSV carries its cell" | The CSV and JSON carry the value and its cell |
| Correct, confirm, undo | `test/corrections.test.ts`: "a person's correction shows over every file" | The row shown, the record kept, the readings unchanged |
| Settle a disagreement | `test/corrections.test.ts`: "a disagreement is settled by choosing which file's value shows" | The chosen value shows and stays across re-reads |
| Repeated reports | `test/series.test.ts`: "a made-up year of monthly lists" | The series, gaps and changes of a year |
| A watched folder | `test/watch.test.ts`: "files put in a folder are read and moved" | Files in done/ or failed/, rows stored, nothing read twice |
| Forget a file | `test/corrections.test.ts`: "a file is forgotten with everything read from it" | Nothing of it in the store or on disk |
| Back up and restore | `test/corrections.test.ts`: "a backup is a whole copy" | The restored store holds the same rows |
| Upgrade an old store | `test/quality.test.ts`: "the documented upgrade" | Old rows readable; the backup gives the old store back |
| The web screen | `test/web.test.ts`: "the web screen: this machine only" | A file in, its rows out, refusals from elsewhere |
